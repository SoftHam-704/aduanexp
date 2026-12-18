/**
 * ACBr API REST — OAuth2 (client_credentials), cache de token POR ambiente.
 * Homologação → hom.acbr.api.br · Produção → prod.acbr.api.br (credenciais distintas).
 * Baseado na implementação validada do SoftHam-emissor (skill nfe-routines).
 */
import { env } from '../config/env';

export type Ambiente = 'homologacao' | 'producao';

const AUTH_URL = 'https://auth.acbr.api.br/realms/ACBrAPI/protocol/openid-connect/token';
const SCOPES = 'empresa cep cnpj nfe nfce mdfe cte cteos nfcom dce distribuicao-nfe';

/**
 * Credencial é POR AMBIENTE — são dois clients distintos, e isso está PROVADO (03/08/2026).
 * Tentamos o par de homologação contra `prod.acbr.api.br` e tomamos 401. A causa está no
 * próprio token: o realm de auth é o mesmo, mas o JWT sai carimbado com
 * `"aud": "https://hom.acbr.api.br/"` — a audiência é fixada pelo CLIENT. Client de
 * homologação nunca emite token aceito em produção.
 *
 * ⚠️ NOMES — padrão da família SoftHam (emissor, salesspot, graficas, studio):
 *      ACBR_CLIENT_ID / ACBR_CLIENT_SECRET          → PRODUÇÃO  (sem sufixo)
 *      ACBR_CLIENT_ID_HOM / ACBR_CLIENT_SECRET_HOM  → homologação
 * O AduanExp lia `ACBR_CLIENT_ID_PROD`, nome que não existe em nenhum outro sistema da
 * casa — e por isso acusava "credenciais não configuradas" com a credencial de produção
 * presente no `.env` desde sempre. `_PROD` continua aceito como override explícito.
 */
function cfg(amb: Ambiente) {
  return amb === 'producao'
    ? {
        base: 'https://prod.acbr.api.br',
        id: env.ACBR_CLIENT_ID_PROD || env.ACBR_CLIENT_ID,
        secret: env.ACBR_CLIENT_SECRET_PROD || env.ACBR_CLIENT_SECRET,
      }
    : { base: 'https://hom.acbr.api.br', id: env.ACBR_CLIENT_ID_HOM, secret: env.ACBR_CLIENT_SECRET_HOM };
}

export class AcbrError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.name = 'AcbrError'; this.status = status; }
}

function extractErro(rawJson: any, fallback: string): string {
  if (!rawJson || typeof rawJson !== 'object') return fallback.slice(0, 400);
  const partes: string[] = [];
  const err = rawJson.error;
  if (typeof err === 'string') partes.push(err);
  else if (err && typeof err === 'object') {
    if (err.message) partes.push(err.code ? `${err.code}: ${err.message}` : err.message);
    if (Array.isArray(err.errors)) for (const s of err.errors) if (s?.message) partes.push(s.field ? `${s.field}: ${s.message}` : s.message);
  }
  for (const k of ['message', 'mensagem', 'motivo']) if (typeof rawJson[k] === 'string') partes.push(rawJson[k]);
  if (Array.isArray(rawJson.errors)) for (const s of rawJson.errors) if (s?.message) partes.push(s.message);
  const uniq = [...new Set(partes)];
  return uniq.length ? uniq.join(' · ') : fallback.slice(0, 400);
}

const tokens: Record<Ambiente, { access_token: string; expires_at: number } | null> = { homologacao: null, producao: null };

async function getToken(amb: Ambiente): Promise<string> {
  const c = cfg(amb);
  if (!c.id || !c.secret) throw new AcbrError(`Credenciais ACBr (${amb}) não configuradas no servidor (.env).`, 0);
  const cached = tokens[amb];
  if (cached && Date.now() < cached.expires_at - 30_000) return cached.access_token;
  const res = await fetch(AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.id, client_secret: c.secret, scope: SCOPES }),
  });
  if (!res.ok) throw new AcbrError(`[ACBr Auth ${res.status}] ${await res.text()}`, res.status);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  tokens[amb] = { access_token: json.access_token, expires_at: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

async function request(amb: Ambiente, method: string, path: string, body?: unknown): Promise<any> {
  const token = await getToken(amb);
  // 01/12/2026: sem timeout e sem embrulhar a falha de rede, um cancelamento/evento que caía na rede virava 500
  // genérico, sem rastro e sem dizer ao operador que o evento PODE ter sido registrado. Agora vira AcbrError com o
  // prefixo "[ACBr rede]" (quem chama decide a orientação: consultar antes de repetir).
  let res: Response;
  try {
    res = await fetch(`${cfg(amb).base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e: any) {
    throw new AcbrError(`[ACBr rede] sem resposta da ACBr (${e?.name === 'TimeoutError' ? 'tempo esgotado' : (e?.cause?.code || e?.message || 'falha de comunicação')}).`, 0);
  }
  const raw = await res.text();
  let json: any = null; try { json = raw ? JSON.parse(raw) : null; } catch { /* */ }
  if (res.status === 402) throw new AcbrError('[ACBr] Sem créditos. Recarregue a conta ACBr API.', 402);
  if (res.status === 429) throw new AcbrError('[ACBr] Limite de requisições. Aguarde e tente novamente.', 429);
  if (!res.ok) throw new AcbrError(`[ACBr ${res.status}] ${extractErro(json, raw)}`, res.status);
  return json ?? {};
}

async function putBinary(amb: Ambiente, path: string, buf: Buffer, contentType: string): Promise<void> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}${path}`, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType }, body: buf,
  });
  if (!res.ok) {
    const raw = await res.text(); let json: any = null; try { json = JSON.parse(raw); } catch { /* */ }
    throw new AcbrError(`[ACBr ${res.status}] ${extractErro(json, raw)}`, res.status);
  }
}

// ── Empresa / Certificado / Logo ─────────────────────────────────────────────
export function uploadCertificado(amb: Ambiente, cnpj: string, pfxBase64: string, senha: string) {
  // DTO atual da ACBr: { certificado: base64, password } — o campo da senha é `password`, não `senha`.
  return request(amb, 'PUT', `/empresas/${cnpj}/certificado`, { certificado: pfxBase64, password: senha });
}
export function configurarNfeEmpresa(amb: Ambiente, cnpj: string) {
  return request(amb, 'PUT', `/empresas/${cnpj}/nfe`, { ambiente: amb });
}
export function consultarEmpresa(amb: Ambiente, cnpj: string) {
  return request(amb, 'GET', `/empresas/${cnpj}`);
}
/**
 * Baixa o logotipo que JÁ está cadastrado na ACBr e devolve como data URL.
 *
 * Serve para não obrigar o operador a reenviar a imagem quando o DANFE próprio passou a precisar
 * dela: até 10/08/2026 o logo era enviado à ACBr e descartado aqui, então o arquivo só existia
 * lá. `null` quando não há logo cadastrado — o cabeçalho simplesmente sai sem marca.
 */
export async function baixarLogotipo(amb: Ambiente, cnpj: string): Promise<string | null> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}/empresas/${cnpj}/logotipo`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'image/*, */*' },
  });
  if (!res.ok) return null;
  const tipo = res.headers.get('content-type') || 'image/png';
  if (!/^image\//i.test(tipo)) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) return null;
  return `data:${tipo.split(';')[0]};base64,${bytes.toString('base64')}`;
}

/** Logo a partir de data URL (data:image/...;base64,...). Vai direto pro DANFE da ACBr. */
export async function uploadLogotipo(amb: Ambiente, cnpj: string, dataUrl: string): Promise<void> {
  const m = dataUrl.match(/^data:(image\/\w+);base64,(.+)$/);
  if (!m) throw new AcbrError('Logotipo precisa ser uma imagem (data URL base64).', 0);
  await putBinary(amb, `/empresas/${cnpj}/logotipo`, Buffer.from(m[2], 'base64'), m[1]);
}

// ── NF-e: emissão / consulta SEFAZ ────────────────────────────────────────────
/** POST /nfe — emite. Retorna { id, status:'registrado' } (status SEFAZ só na consulta). */
export function emitirNfe(amb: Ambiente, payload: Record<string, unknown>) {
  return request(amb, 'POST', '/nfe', payload);
}
/** GET /nfe/:id — consulta. Status SEFAZ em autorizacao.codigo_status (100=autorizada),
 *  autorizacao.motivo_status, autorizacao.chave_acesso. */
export function consultarNfe(amb: Ambiente, id: string) {
  return request(amb, 'GET', `/nfe/${id}`);
}
/** XML cru da NF-e emitida (para auditoria/conferência do que a ACBr montou). */
export function getNfeXml(amb: Ambiente, id: string) {
  return requestRaw(amb, 'GET', `/nfe/${id}/xml`);
}
/** Carta de Correção eletrônica (CC-e). `correcao` mínimo 15 caracteres. */
export function cartaCorrecaoNfe(amb: Ambiente, id: string, correcao: string) {
  return request(amb, 'POST', `/nfe/${id}/carta-correcao`, { correcao });
}
/** Cancelamento da NF-e. `justificativa` mínimo 15 caracteres. */
export function cancelarNfe(amb: Ambiente, id: string, justificativa: string) {
  return request(amb, 'POST', `/nfe/${id}/cancelamento`, { justificativa });
}
/** DANFE em PDF (com logo embarcado). Retorna o binário. */
export async function getNfePdf(amb: Ambiente, id: string): Promise<Buffer> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}/nfe/${id}/pdf?logotipo=true`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf, */*' } });
  if (!res.ok) { const raw = await res.text(); let j: any = null; try { j = JSON.parse(raw); } catch { /* */ } throw new AcbrError(`[ACBr ${res.status}] ${extractErro(j, raw)}`, res.status); }
  return Buffer.from(await res.arrayBuffer());
}

/** DACCe em PDF — o "espelho" impresso de um EVENTO (carta de correção / cancelamento).
 *  Endpoint distinto do DANFE: a chave aqui é o id do EVENTO, não o da NF-e. */
export async function getEventoPdf(amb: Ambiente, eventoId: string): Promise<Buffer> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}/nfe/eventos/${eventoId}/pdf?logotipo=true`, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf, */*' } });
  if (!res.ok) { const raw = await res.text(); let j: any = null; try { j = JSON.parse(raw); } catch { /* */ } throw new AcbrError(`[ACBr ${res.status}] ${extractErro(j, raw)}`, res.status); }
  return Buffer.from(await res.arrayBuffer());
}

/** Acha o id do evento no retorno da ACBr. O nome do campo não está documentado (o swagger
 *  não existe no host — ver memória [[uat_golive_2026-08-01]]), então tentamos os candidatos
 *  conhecidos em vez de fixar um palpite. A resposta crua fica gravada em `nfe_eventos.resposta`:
 *  se nenhum casar, o dado não se perde e o campo certo se descobre olhando o banco. */
export function extrairEventoId(r: any): string | null {
  if (!r || typeof r !== 'object') return null;
  const cand = [r.id, r.evento_id, r.eventoId, r.evento?.id, r.dados?.id, r.data?.id];
  for (const c of cand) if (c != null && String(c).trim()) return String(c).trim();
  return null;
}

// ── NF-e: inutilização de numeração ──────────────────────────────────────────
/** POST /nfe/inutilizacoes (contrato do swagger público da ACBr, `DfePedidoInutilizacao`). */
export async function inutilizarNfe(amb: Ambiente, pedido: {
  cnpj: string; ano: number; serie: number; numero_inicial: number; numero_final: number; justificativa: string;
}) {
  // Falha no login é certeza de que nada saiu: 424 (4xx) para quem chama não reservar a faixa.
  try { await getToken(amb); } catch (e: any) { throw new AcbrError(e?.message || 'Falha ao autenticar na ACBr.', 424); }
  return request(amb, 'POST', '/nfe/inutilizacoes', { ambiente: amb, ...pedido });
}
export function consultarInutilizacaoNfe(amb: Ambiente, id: string) {
  return request(amb, 'GET', `/nfe/inutilizacoes/${encodeURIComponent(id)}`);
}
export function getInutilizacaoXml(amb: Ambiente, id: string) {
  return requestRaw(amb, 'GET', `/nfe/inutilizacoes/${encodeURIComponent(id)}/xml`);
}
export async function getInutilizacaoPdf(amb: Ambiente, id: string): Promise<Buffer> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}/nfe/inutilizacoes/${encodeURIComponent(id)}/pdf`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf, */*' },
  });
  if (!res.ok) { const raw = await res.text(); let j: any = null; try { j = JSON.parse(raw); } catch { /* */ } throw new AcbrError(`[ACBr ${res.status}] ${extractErro(j, raw)}`, res.status); }
  return Buffer.from(await res.arrayBuffer());
}

// ── Distribuição DF-e (busca de NF-e contra o CNPJ / por chave) ───────────────
/** GET que devolve texto cru (XML do documento). */
async function requestRaw(amb: Ambiente, method: string, path: string): Promise<string> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/xml, text/xml, */*' } });
  const raw = await res.text();
  if (!res.ok) { let j: any = null; try { j = JSON.parse(raw); } catch { /* */ } throw new AcbrError(`[ACBr ${res.status}] ${extractErro(j, raw)}`, res.status); }
  return raw;
}
/** Habilita a distribuição DF-e da empresa (idempotente do lado ACBr). */
// ─────────────────────────────────────────────────────────────────────────────────────────
// MDF-e (modelo 58) — módulo DFe, 07/08/2026.
// Endpoints confirmados contra o `MeuDFe/backend/src/services/acbr.service.ts`, que tem MDF-e
// autorizado em SEFAZ-MS desde 30/05/2026. O escopo do token já incluía `mdfe` desde o início.
//
// ⚠️ ENCERRAMENTO NÃO É OPCIONAL: MDF-e autorizado e não encerrado fica pendente na SEFAZ e
// impede o próximo manifesto do mesmo emitente. É evento próprio, não "cancelamento leve".
// ─────────────────────────────────────────────────────────────────────────────────────────
/**
 * Habilita o MDF-e para o CNPJ na conta ACBr. Sem isto a emissão devolve:
 *   [ACBr 400] ConfigMdfeNotFound: Configuração de MDF-e da empresa não encontrada.
 * Descoberto na primeira transmissão de teste (07/08/2026). Cada documento (nfe, mdfe, distnfe)
 * tem a sua configuração por empresa — habilitar a NF-e não habilita os outros.
 */
export function configurarMdfeEmpresa(amb: Ambiente, cnpj: string) {
  return request(amb, 'PUT', `/empresas/${cnpj}/mdfe`, { ambiente: amb });
}

export function emitirMdfe(amb: Ambiente, payload: Record<string, unknown>) {
  return request(amb, 'POST', '/mdfe', payload);
}
export function consultarMdfe(amb: Ambiente, id: string) {
  return request(amb, 'GET', `/mdfe/${id}`);
}
export function encerrarMdfe(amb: Ambiente, id: string, dados: Record<string, unknown>) {
  return request(amb, 'POST', `/mdfe/${id}/encerramento`, dados);
}
/** Evento INCLUSÃO DE CONDUTOR (110114). Campos confirmados pelo MeuDFe (sondagem 12/09/2026). */
export function incluirCondutorMdfe(amb: Ambiente, id: string, dados: { cpf_condutor: string; nome_condutor: string }) {
  return request(amb, 'POST', `/mdfe/${id}/inclusao-condutor`, dados);
}
/** Evento INCLUSÃO DE DF-e (110115). Contrato do swagger público da ACBr (`MdfePedidoInclusaoDfe`, conferido
 *  27/11/2026): municípios como STRING e cada documento = { codigo_municipio_descarga, municipio_descarga,
 *  chave_acesso_nfe } — antes ia `{ chave }`, nome que o DTO não tem (nunca tinha sido exercitado). */
export function incluirDfeMdfe(
  amb: Ambiente, id: string,
  dados: {
    codigo_municipio_carrega: string; municipio_carrega: string; protocolo_autorizacao?: string;
    documentos: { codigo_municipio_descarga: string; municipio_descarga: string; chave_acesso_nfe: string }[];
  },
) {
  return request(amb, 'POST', `/mdfe/${id}/inclusao-dfe`, dados);
}
export function cancelarMdfe(amb: Ambiente, id: string, justificativa: string) {
  return request(amb, 'POST', `/mdfe/${id}/cancelamento`, { justificativa });
}
export function getMdfeXml(amb: Ambiente, id: string) {
  return requestRaw(amb, 'GET', `/mdfe/${id}/xml`);
}
export async function getMdfePdf(amb: Ambiente, id: string): Promise<Buffer> {
  const token = await getToken(amb);
  const res = await fetch(`${cfg(amb).base}/mdfe/${id}/pdf?logotipo=true`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/pdf, */*' },
  });
  if (!res.ok) throw new AcbrError(`ACBr MDF-e PDF ${res.status}`, res.status);
  return Buffer.from(await res.arrayBuffer());
}

export function configurarDistribuicao(amb: Ambiente, cnpj: string) {
  return request(amb, 'PUT', `/empresas/${cnpj}/distnfe`, { ambiente: amb });
}
/** POST /distribuicao/nfe — tipo_consulta: 'dist-nsu' | 'cons-nsu' | 'cons-chave'. */
export function distribuirNfe(amb: Ambiente, body: Record<string, any>) {
  return request(amb, 'POST', '/distribuicao/nfe', { ambiente: amb, ...body });
}
/** XML cru de um documento da distribuição. */
export function distribuicaoXml(amb: Ambiente, id: string | number) {
  return requestRaw(amb, 'GET', `/distribuicao/nfe/documentos/${id}/xml`);
}
