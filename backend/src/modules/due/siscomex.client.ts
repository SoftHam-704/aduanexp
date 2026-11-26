/**
 * Cliente Siscomex Portal Único — mTLS ICP-Brasil + sessão com token rolling.
 * Integração DIRETA (a DU-E não passa pela ACBr — skill due-routines / DUE_BLUEPRINT §4.2).
 *
 * Desacoplado de banco/crypto: o certificado (PFX + senha) entra por PARÂMETRO no ctx —
 * quem carrega/decifra é a Fase E. HTTP via `node:https` built-in (mTLS zero-dependência).
 *
 * Sessão: `POST /portal/api/autenticar` devolve `Set-Token` (JWT) + `X-CSRF-Token` +
 * `X-CSRF-Expiration` (ms epoch, ~60 min). Cada resposta subsequente PODE regenerar o par
 * (token rolling) — sempre usar o da última resposta, NUNCA reautenticar a cada chamada.
 * 401 → invalida sessão, reautentica 1× e repete (retry único; 2º 401 propaga).
 *
 * `DUE_MOCK=1` (env): curto-circuito ANTES de qualquer rede/certificado — devolve
 * PucomexReturn fake p/ dev/testes de ponta a ponta sem tocar no Portal.
 */
import https from 'node:https';
import crypto from 'node:crypto';

export type AmbienteDue = 'validacao' | 'producao';

export const BASES: Record<AmbienteDue, string> = {
  validacao: 'https://val.portalunico.siscomex.gov.br',
  producao: 'https://portalunico.siscomex.gov.br',
};

/** Retorno do registro/retificação de DU-E (spec DUEX — PucomexReturn). */
export interface PucomexReturn {
  due: string;   // NNAANNNNNNNNNN (14) ex.: 26BR0000000001
  ruc: string;   // até 35
  message?: string;
  date?: string;
  cpf?: string;
}

export interface CertificadoMtls { pfx: Buffer; passphrase: string }

/**
 * Chave de acesso do Portal Único (Release Paraná, produção 12/07/2026) — Client-Id + Client-Secret
 * gerados PELO PRÓPRIO USUÁRIO (pessoa física) em Portal → Perfil do Usuário → Chaves de acesso.
 * 24/11/2026: o perfil IMPEXP (registrar DU-E) só aceita e-CPF — o mTLS com e-CNPJ do tenant dá
 * PLAT-ER2008. A chave PF do responsável legal resolve sem guardar certificado de pessoa no servidor.
 * 🔴 Quem usa a chave age COMO o dono dela (a DU-E sai em nome dele). O segredo chega aqui já
 * decifrado pelo controller e NUNCA pode aparecer em log, mensagem de erro ou resposta de API.
 */
export interface ChaveAcesso { clientId: string; clientSecret: string }

/** Contexto por tenant. Fora do mock exige `chave` OU `cert` (a chave tem preferência). */
export interface SiscomexCtx {
  cnpj: string;
  ambiente: AmbienteDue;
  chave?: ChaveAcesso;
  cert?: CertificadoMtls;
  roleType: string; // interveniente privado: 'IMPEXP'
}

/** `cnpjs`: empresas (tenants) que usaram esta sessão — para invalidar pelo CNPJ ao trocar a credencial.
 *  `prova`: HMAC do segredo que AUTENTICOU a sessão (revisão 26/11/2026, achado 2) — outra empresa só reaproveita
 *  a sessão da pessoa se tiver o MESMO segredo, não basta conhecer o Client-Id. O segredo em si nunca é guardado. */
interface Sessao { jwt: string; csrf: string; expiraEm: number; agent: https.Agent | undefined; cnpjs: Set<string>; prova: string }
/** Chave do HMAC: aleatória por processo (só compara segredos dentro desta execução; nada é persistido). */
const CHAVE_PROVA = crypto.randomBytes(32);
const provaDe = (ctx: SiscomexCtx): string => crypto.createHmac('sha256', CHAVE_PROVA).update(ctx.chave?.clientSecret ? `chave:${ctx.chave.clientSecret}` : 'cert').digest('hex');
const sessoes = new Map<string, Sessao>(); // key = chaveDaCredencial(ctx) — ver lá
// O Portal exige ≥ 60 s entre autenticações do mesmo usuário (PLAT-ER2033, desde 24/08/2025).
// Guardamos a última TENTATIVA por credencial para recusar localmente, com mensagem clara, em vez
// de levar o erro do Portal (ex.: duplo clique em "Testar conexão").
const ultimaAutenticacao = new Map<string, number>();
const INTERVALO_MIN_AUTH_MS = 60_000;

export interface RespostaHttp {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export interface SiscomexResposta extends RespostaHttp {
  json: any | null;
}

/** Função de baixo nível que dispara a requisição — injetável p/ teste sem rede. */
export type Transport = (opts: {
  metodo: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  agent: https.Agent | undefined;
}) => Promise<RespostaHttp>;

export class SiscomexError extends Error {
  status: number;
  /** Corpo bruto da resposta (preservado p/ due.motivo_rejeicao / diagnóstico). */
  bruto: string;
  constructor(message: string, status = 0, bruto = '') {
    super(message); this.name = 'SiscomexError'; this.status = status; this.bruto = bruto;
  }
}

const mockAtivo = () => process.env.DUE_MOCK === '1';
const MOCK_RETURN: PucomexReturn = { due: '26BR0000000001', ruc: '6BR12345678201MOCK' };

/** Lookup case-insensitive de header (node baixa a caixa; transports fake podem não baixar). */
function header(headers: RespostaHttp['headers'], nome: string): string | undefined {
  const alvo = nome.toLowerCase();
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === alvo) {
      const v = headers[k];
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

// Teto de tempo por request ao Portal Único (conexão + resposta). Evita órfã REGISTRANDO por hang.
const SISCOMEX_TIMEOUT_MS = 30_000;

/** Transporte default: `https.request` com Agent mTLS (keepAlive). */
const httpsTransport: Transport = (opts) =>
  new Promise<RespostaHttp>((resolve, reject) => {
    const url = new URL(opts.url);
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.body != null) headers['Content-Length'] = String(Buffer.byteLength(opts.body));
    const req = https.request(
      {
        hostname: url.hostname,
        port: url.port ? Number(url.port) : 443,
        path: url.pathname + url.search,
        method: opts.metodo,
        headers,
        agent: opts.agent,
        timeout: SISCOMEX_TIMEOUT_MS, // conexão/idle
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        }));
      },
    );
    // Sem isto o request pendura indefinidamente se o Portal não responder → deixaria a DU-E presa
    // em REGISTRANDO (órfã). O timeout força um erro → o controller resolve para EM_DUVIDA.
    req.setTimeout(SISCOMEX_TIMEOUT_MS, () => req.destroy(new Error(`Timeout (${SISCOMEX_TIMEOUT_MS}ms) aguardando o Portal Único.`)));
    req.on('error', reject);
    if (opts.body != null) req.write(opts.body);
    req.end();
  });

/**
 * 422 (e erros em geral): extrai mensagem amigável do corpo, preservando o bruto —
 * mesmo espírito do extractErro da ACBr (acbr.service.ts). Formato oficial das páginas
 * mensagens-erro-due: `{"message":[{"code":"DUEX-ERxxxx","message":"..."}]}` — mas o
 * parser é liberal (string, array, objetos aninhados).
 */
export function parse422(body: string): { mensagem: string; bruto: string } {
  let json: any = null; try { json = body ? JSON.parse(body) : null; } catch { /* corpo não-JSON */ }
  const partes: string[] = [];
  const coletar = (v: any): void => {
    if (v == null) return;
    if (typeof v === 'string') { if (v.trim()) partes.push(v.trim()); return; }
    if (Array.isArray(v)) { for (const i of v) coletar(i); return; }
    if (typeof v === 'object') {
      const texto = [v.message, v.mensagem, v.motivo, v.descricao].find((t) => typeof t === 'string' && t.trim());
      if (texto) partes.push(v.code ? `${v.code}: ${texto.trim()}` : texto.trim());
      for (const k of ['message', 'mensagem', 'messages', 'erros', 'errors', 'lista']) {
        if (Array.isArray(v[k])) coletar(v[k]);
      }
    }
  };
  coletar(json);
  const uniq = [...new Set(partes)];
  return { mensagem: uniq.length ? uniq.join(' · ') : body.slice(0, 400), bruto: body };
}

/**
 * Identidade de QUEM autentica no Portal — chave da sessão, da trava de 60 s e do limite de acessos.
 * 26/11/2026 (plano DU-E, item 2.3): com CHAVE DE ACESSO quem autentica é a PESSOA dona da chave
 * (Client-Id), e o Portal aplica a trava de 60 s (PLAT-ER2033) e o limite por hora (PUCX-ER1001)
 * POR USUÁRIO. Antes a chave incluía o CNPJ do tenant: a mesma pessoa em duas empresas autenticava
 * duas vezes seguidas e a segunda levava PLAT-ER2033. Agora as empresas da mesma pessoa
 * compartilham a sessão — o JWT é da pessoa, que já representa todas elas no Portal.
 * Com CERTIFICADO o dono é a empresa → segue por CNPJ. Só o Client-Id entra — nunca o segredo.
 */
export function chaveDaCredencial(ctx: Pick<SiscomexCtx, 'cnpj' | 'ambiente' | 'chave'>): string {
  return ctx.chave?.clientId ? `pessoa:${ctx.ambiente}:${ctx.chave.clientId}` : `cert:${ctx.ambiente}:${ctx.cnpj}`;
}
const chaveSessao = (ctx: SiscomexCtx): string => chaveDaCredencial(ctx);

/** Descarta as sessões em cache usadas por um CNPJ (ao salvar/apagar a credencial do tenant).
 *  A trava de 60 s NÃO é limpa: ela é regra do Portal para a pessoa, vale mesmo após trocar a chave. */
export function invalidarSessoesDoCnpj(cnpj: string): void {
  for (const [k, s] of sessoes) {
    if (s.cnpjs.has(cnpj) || k === `cert:validacao:${cnpj}` || k === `cert:producao:${cnpj}`) { s.agent?.destroy(); sessoes.delete(k); }
  }
}

function invalidarSessao(ctx: SiscomexCtx): void {
  const s = sessoes.get(chaveSessao(ctx));
  if (s) { s.agent?.destroy(); sessoes.delete(chaveSessao(ctx)); }
}

/** Limpa todas as sessões em cache (uso em testes). */
export function limparSessoes(): void {
  for (const s of sessoes.values()) s.agent?.destroy();
  sessoes.clear();
  ultimaAutenticacao.clear();
}

/** Rolling: headers novos da resposta substituem os da sessão. */
function atualizarSessao(sessao: Sessao, res: RespostaHttp): void {
  const jwt = header(res.headers, 'set-token');
  const csrf = header(res.headers, 'x-csrf-token');
  const exp = header(res.headers, 'x-csrf-expiration');
  if (jwt) sessao.jwt = jwt;
  if (csrf) sessao.csrf = csrf;
  if (exp && !Number.isNaN(Number(exp))) sessao.expiraEm = Number(exp);
}

/**
 * Autentica no Portal (`POST {base}/portal/api/autenticar`) com Agent mTLS + `Role-Type`.
 * Grava e devolve a sessão. Em `DUE_MOCK=1` devolve sessão fake sem rede/cert.
 */
export async function autenticar(
  ctx: SiscomexCtx,
  transport: Transport = httpsTransport,
  opts: { ignorarIntervalo?: boolean } = {},
): Promise<Sessao> {
  if (mockAtivo()) {
    const fake: Sessao = { jwt: 'mock-jwt', csrf: 'mock-csrf', expiraEm: Date.now() + 3_600_000, agent: undefined, cnpjs: new Set([ctx.cnpj]), prova: provaDe(ctx) };
    sessoes.set(chaveSessao(ctx), fake);
    return fake;
  }
  const usaChave = !!(ctx.chave?.clientId && ctx.chave?.clientSecret);
  if (!usaChave && (!ctx.cert?.pfx?.length || ctx.cert.passphrase == null)) {
    throw new SiscomexError(`Credencial do Portal Único não configurada para o CNPJ ${ctx.cnpj}. Cadastre a chave de acesso em Configurações → DU-E.`, 0);
  }
  const k = chaveSessao(ctx);
  const ult = ultimaAutenticacao.get(k);
  // `ignorarIntervalo`: só a reautenticação após 401 dentro de `chamar` — ali quem decide é o
  // Portal (se recusar por PLAT-ER2033, o erro dele sobe com a mensagem original).
  if (!opts.ignorarIntervalo && ult && Date.now() - ult < INTERVALO_MIN_AUTH_MS) {
    const s = Math.ceil((INTERVALO_MIN_AUTH_MS - (Date.now() - ult)) / 1000);
    throw new SiscomexError(`O Portal Único exige 60 segundos entre autenticações. Aguarde ${s}s e tente de novo.`, 429);
  }
  ultimaAutenticacao.set(k, Date.now());

  // Chave de acesso: HTTPS comum (sem mTLS), credencial nos headers. Certificado: Agent mTLS.
  const agent = usaChave ? undefined : new https.Agent({ pfx: ctx.cert!.pfx, passphrase: ctx.cert!.passphrase, keepAlive: true });
  const res = await transport(usaChave
    ? {
      metodo: 'POST',
      url: `${BASES[ctx.ambiente]}/portal/api/autenticar/chave-acesso`,
      headers: { 'Client-Id': ctx.chave!.clientId, 'Client-Secret': ctx.chave!.clientSecret, 'Role-Type': ctx.roleType },
      agent: undefined,
    }
    : {
      metodo: 'POST',
      url: `${BASES[ctx.ambiente]}/portal/api/autenticar`,
      headers: { 'Role-Type': ctx.roleType },
      agent,
    });
  const jwt = header(res.headers, 'set-token');
  const csrf = header(res.headers, 'x-csrf-token');
  if (res.status !== 200 || !jwt || !csrf) {
    agent?.destroy();
    const { mensagem, bruto } = parse422(res.body);
    const dica = usaChave
      ? 'autenticação recusada (verifique a chave de acesso, a validade e o perfil IMPEXP no Portal).'
      : 'autenticação recusada (verifique certificado/Role-Type/habilitação no Portal).';
    throw new SiscomexError(`[Siscomex Auth ${res.status}] ${mensagem || dica}`, res.status, bruto);
  }
  const exp = header(res.headers, 'x-csrf-expiration');
  const sessao: Sessao = {
    jwt, csrf,
    expiraEm: exp && !Number.isNaN(Number(exp)) ? Number(exp) : Date.now() + 55 * 60_000,
    agent,
    cnpjs: new Set([ctx.cnpj]),
    prova: provaDe(ctx),
  };
  sessoes.set(chaveSessao(ctx), sessao);
  return sessao;
}

/** Dispara a chamada com os headers da sessão atual e aplica o rolling da resposta. */
async function executar(sessao: Sessao, metodo: string, url: string, body: string | undefined, transport: Transport): Promise<RespostaHttp> {
  const headers: Record<string, string> = { Authorization: sessao.jwt, 'X-CSRF-Token': sessao.csrf };
  if (body != null && (metodo === 'POST' || metodo === 'PUT')) headers['Content-Type'] = 'application/xml';
  // 24/11/2026: sem Accept o Portal pode responder em XML; as consultas são lidas como JSON.
  if (metodo === 'GET') headers['Accept'] = 'application/json';
  const res = await transport({ metodo, url, headers, body, agent: sessao.agent });
  atualizarSessao(sessao, res); // token rolling — NUNCA reautenticar por chamada
  return res;
}

/**
 * Chamada autenticada à API do Portal. Reusa a sessão em cache se faltar >60s p/ expirar;
 * senão (re)autentica. 401 → invalida sessão, reautentica 1× e repete (2º 401 propaga).
 * 4xx/5xx → SiscomexError com mensagem amigável + corpo bruto preservado.
 */
export async function chamar(
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: string | undefined,
  ctx: SiscomexCtx,
  transport: Transport = httpsTransport,
): Promise<SiscomexResposta> {
  if (mockAtivo()) {
    // Curto-circuito total: sem rede, sem cert, sem tocar no transporte.
    const bodyMock = JSON.stringify(MOCK_RETURN);
    return { status: 200, headers: {}, body: bodyMock, json: { ...MOCK_RETURN } };
  }
  const url = `${BASES[ctx.ambiente]}${path}`;
  let sessao = sessoes.get(chaveSessao(ctx));
  // Sessão da pessoa só é reaproveitada com o MESMO segredo; segredo diferente → autentica (e o Portal decide).
  if (!sessao || sessao.expiraEm - Date.now() <= 60_000 || sessao.prova !== provaDe(ctx)) sessao = await autenticar(ctx, transport);
  sessao.cnpjs.add(ctx.cnpj); // outra empresa da mesma pessoa reaproveitando a sessão

  let res = await executar(sessao, metodo, url, body, transport);
  if (res.status === 401) {
    // Sessão caducou no servidor: reautentica UMA vez e repete a chamada.
    invalidarSessao(ctx);
    sessao = await autenticar(ctx, transport, { ignorarIntervalo: true });
    res = await executar(sessao, metodo, url, body, transport);
  }
  let json: any = null; try { json = res.body ? JSON.parse(res.body) : null; } catch { /* corpo não-JSON (XML/vazio) */ }
  if (res.status >= 400) {
    const { mensagem, bruto } = parse422(res.body);
    throw new SiscomexError(`[Siscomex ${res.status}] ${mensagem}`, res.status, bruto);
  }
  return { ...res, json };
}
