/**
 * Check da Fase C — cliente Siscomex (siscomex.client.ts), SEM rede.
 * Roda com: npx tsx src/modules/due/siscomex.client.check.ts   (exit 0 = todos os cenários ok)
 *
 * Cenários (aceite do blueprint §7 Fase C):
 *  1. 1ª chamada autentica; as 2 seguintes reusam a sessão (NÃO reautenticam).
 *  2. set-token/x-csrf-token de CADA resposta substituem os da sessão (rolling).
 *  3. 401 dispara reautenticação única + retry; 401 persistente propaga (sem loop).
 *  4. Corpo 422 de exemplo vira mensagem amigável com o bruto preservado.
 *  5. DUE_MOCK=1 devolve PucomexReturn fake sem tocar no transporte nem exigir cert.
 *  6. (26/11/2026) Sessão e trava de 60 s são da PESSOA (chave de acesso), não do CNPJ: a mesma chave em
 *     duas empresas reaproveita a sessão (1 auth, sem PLAT-ER2033); chaves diferentes e certificados
 *     de empresas diferentes seguem independentes.
 */
import {
  autenticar, chamar, limparSessoes, parse422, invalidarSessoesDoCnpj, chaveDaCredencial,
  SiscomexError, SiscomexCtx, Transport, RespostaHttp,
} from './siscomex.client';

let falhas = 0;
function check(nome: string, cond: boolean, detalhe = ''): void {
  if (cond) console.log(`  ✔ ${nome}`);
  else { falhas++; console.error(`  ✘ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}

const ctx: SiscomexCtx = {
  cnpj: '11222333000144',
  ambiente: 'validacao',
  cert: { pfx: Buffer.from('pfx-fake'), passphrase: 'senha-fake' },
  roleType: 'IMPEXP',
};

interface Registro { metodo: string; url: string; headers: Record<string, string>; body?: string }

/** Transporte fake: autenticação emite jwt/csrf sequenciais; API rola o token a cada resposta. */
function criarTransporte(opts: { api401?: 'primeira' | 'sempre'; api422?: string } = {}) {
  const chamadas: Registro[] = [];
  let auths = 0;
  let apis = 0;
  const transport: Transport = async (req): Promise<RespostaHttp> => {
    chamadas.push({ metodo: req.metodo, url: req.url, headers: req.headers, body: req.body });
    if (req.url.endsWith('/portal/api/autenticar') || req.url.endsWith('/portal/api/autenticar/chave-acesso')) {
      auths++;
      return {
        status: 200,
        headers: {
          'Set-Token': `jwt-auth-${auths}`, // caixa mista de propósito (lookup case-insensitive)
          'x-csrf-token': `csrf-auth-${auths}`,
          'x-csrf-expiration': String(Date.now() + 3_600_000),
        },
        body: '',
      };
    }
    apis++;
    if (opts.api401 === 'sempre' || (opts.api401 === 'primeira' && apis === 1)) {
      return { status: 401, headers: {}, body: '' };
    }
    if (opts.api422) return { status: 422, headers: {}, body: opts.api422 };
    return {
      status: 200,
      headers: { 'set-token': `jwt-roll-${apis}`, 'x-csrf-token': `csrf-roll-${apis}`, 'x-csrf-expiration': String(Date.now() + 3_600_000) },
      body: JSON.stringify({ ok: apis }),
    };
  };
  return { transport, chamadas, getAuths: () => auths, getApis: () => apis };
}

async function main(): Promise<void> {
  delete process.env.DUE_MOCK;

  // ── 1. Sessão reusada: 1 auth para 3 chamadas ─────────────────────────────
  console.log('1) sessão reusada (1 auth p/ 3 chamadas)');
  limparSessoes();
  const t1 = criarTransporte();
  await chamar('GET', '/due/api/ext/due/numero-da-due/26BR0000000001', undefined, ctx, t1.transport);
  await chamar('GET', '/due/api/ext/due', undefined, ctx, t1.transport);
  await chamar('POST', '/due/api/ext/due', '<Declaration/>', ctx, t1.transport);
  check('autenticou exatamente 1×', t1.getAuths() === 1, `auths=${t1.getAuths()}`);
  check('3 chamadas de API', t1.getApis() === 3, `apis=${t1.getApis()}`);

  // ── 2. Token rolling: cada chamada envia o token da resposta ANTERIOR ─────
  console.log('2) token rolling substitui jwt/csrf da sessão');
  const api = t1.chamadas.filter((c) => !c.url.endsWith('/portal/api/autenticar'));
  check('1ª chamada usa jwt da autenticação', api[0].headers.Authorization === 'jwt-auth-1', `viu ${api[0].headers.Authorization}`);
  check('2ª chamada usa jwt rolado da 1ª resposta', api[1].headers.Authorization === 'jwt-roll-1', `viu ${api[1].headers.Authorization}`);
  check('3ª chamada usa jwt rolado da 2ª resposta', api[2].headers.Authorization === 'jwt-roll-2', `viu ${api[2].headers.Authorization}`);
  check('csrf também rola', api[2].headers['X-CSRF-Token'] === 'csrf-roll-2', `viu ${api[2].headers['X-CSRF-Token']}`);
  check('POST XML leva Content-Type application/xml', api[2].headers['Content-Type'] === 'application/xml');
  check('GET não leva Content-Type', api[0].headers['Content-Type'] === undefined);

  // ── 3. 401 → reautenticação única + retry ────────────────────────────────
  console.log('3) 401 reautentica 1× e repete');
  limparSessoes();
  const t3 = criarTransporte({ api401: 'primeira' });
  const r3 = await chamar('GET', '/due/api/ext/due', undefined, ctx, t3.transport);
  check('resposta final 200', r3.status === 200);
  check('2 autenticações (inicial + pós-401)', t3.getAuths() === 2, `auths=${t3.getAuths()}`);
  check('2 tentativas de API (original + retry)', t3.getApis() === 2, `apis=${t3.getApis()}`);
  const api3 = t3.chamadas.filter((c) => !c.url.endsWith('/portal/api/autenticar'));
  check('retry usa o jwt da 2ª autenticação', api3[1].headers.Authorization === 'jwt-auth-2', `viu ${api3[1].headers.Authorization}`);

  limparSessoes();
  const t3b = criarTransporte({ api401: 'sempre' });
  let erro3: unknown = null;
  try { await chamar('GET', '/due/api/ext/due', undefined, ctx, t3b.transport); } catch (e) { erro3 = e; }
  check('401 persistente propaga SiscomexError 401', erro3 instanceof SiscomexError && erro3.status === 401);
  check('sem loop: exatamente 2 tentativas e 2 auths', t3b.getApis() === 2 && t3b.getAuths() === 2, `apis=${t3b.getApis()} auths=${t3b.getAuths()}`);

  // ── 4. 422 → mensagem amigável + bruto preservado ────────────────────────
  console.log('4) parse de 422');
  const corpo422 = JSON.stringify({
    message: [
      { code: 'DUEX-ER0027', message: 'Não é permitido informar atributos de NCM com valores nulos.' },
      { code: 'DUEX-ER0101', message: 'A nota fiscal informada não foi localizada.' },
    ],
  });
  const p = parse422(corpo422);
  check('mensagem cita os 2 erros com código', p.mensagem.includes('DUEX-ER0027: Não é permitido') && p.mensagem.includes('DUEX-ER0101'), p.mensagem);
  check('bruto preservado idêntico', p.bruto === corpo422);

  limparSessoes();
  const t4 = criarTransporte({ api422: corpo422 });
  let erro4: unknown = null;
  try { await chamar('POST', '/due/api/ext/due', '<Declaration/>', ctx, t4.transport); } catch (e) { erro4 = e; }
  check('chamar() lança SiscomexError 422 amigável', erro4 instanceof SiscomexError && erro4.status === 422 && erro4.message.includes('atributos de NCM'), erro4 instanceof Error ? erro4.message : String(erro4));
  check('erro carrega o corpo bruto', erro4 instanceof SiscomexError && erro4.bruto === corpo422);

  // ── 5. DUE_MOCK=1 → PucomexReturn fake sem rede/cert ─────────────────────
  console.log('5) DUE_MOCK=1 curto-circuita');
  limparSessoes();
  process.env.DUE_MOCK = '1';
  let transporteTocado = false;
  const tMock: Transport = async () => { transporteTocado = true; throw new Error('transporte não deveria ser chamado no mock'); };
  const ctxSemCert: SiscomexCtx = { cnpj: '11222333000144', ambiente: 'validacao', roleType: 'IMPEXP' }; // sem cert
  const rMock = await chamar('POST', '/due/api/ext/due', '<Declaration/>', ctxSemCert, tMock);
  check('devolve PucomexReturn fake', rMock.json?.due === '26BR0000000001' && rMock.json?.ruc === '6BR12345678201MOCK', JSON.stringify(rMock.json));
  check('transporte NUNCA foi tocado', !transporteTocado);
  const sMock = await autenticar(ctxSemCert, tMock);
  check('autenticar() em mock também não toca rede', !transporteTocado && sMock.jwt === 'mock-jwt');
  delete process.env.DUE_MOCK;

  // ── 6. Sessão por PESSOA (chave de acesso), não por CNPJ ───────────────────
  console.log('6) mesma pessoa em duas empresas compartilha a sessão');
  limparSessoes();
  const chaveJoao = { clientId: 'client-joao', clientSecret: 'segredo-fake' };
  const empA: SiscomexCtx = { cnpj: '11111111000111', ambiente: 'producao', chave: chaveJoao, roleType: 'IMPEXP' };
  const empB: SiscomexCtx = { cnpj: '22222222000122', ambiente: 'producao', chave: chaveJoao, roleType: 'IMPEXP' };
  const t6 = criarTransporte();
  let erro6: unknown = null;
  try {
    await chamar('GET', '/due/api/ext/due/numero-da-due/A', undefined, empA, t6.transport);
    await chamar('GET', '/due/api/ext/due/numero-da-due/B', undefined, empB, t6.transport); // logo em seguida: antes levava 429/PLAT-ER2033
  } catch (e) { erro6 = e; }
  check('a 2ª empresa da mesma pessoa NÃO esbarra na trava de 60 s', erro6 === null, erro6 instanceof Error ? erro6.message : String(erro6));
  check('1 autenticação para as duas empresas', t6.getAuths() === 1, `auths=${t6.getAuths()}`);
  check('chave da sessão não tem CNPJ nem segredo', chaveDaCredencial(empA) === 'pessoa:producao:client-joao' && chaveDaCredencial(empA) === chaveDaCredencial(empB) && !chaveDaCredencial(empA).includes('segredo'));
  check('a mesma pessoa em ambientes diferentes são sessões diferentes', chaveDaCredencial(empA) !== chaveDaCredencial({ ...empA, ambiente: 'validacao' }));

  limparSessoes();
  const t6b = criarTransporte();
  const empC: SiscomexCtx = { ...empB, chave: { clientId: 'client-maria', clientSecret: 'outro-fake' } };
  await chamar('GET', '/due/api/ext/due', undefined, empA, t6b.transport);
  await chamar('GET', '/due/api/ext/due', undefined, empC, t6b.transport);
  check('pessoas diferentes: 2 autenticações independentes', t6b.getAuths() === 2, `auths=${t6b.getAuths()}`);

  limparSessoes();
  const t6c = criarTransporte();
  await chamar('GET', '/due/api/ext/due', undefined, ctx, t6c.transport);
  await chamar('GET', '/due/api/ext/due', undefined, { ...ctx, cnpj: '99888777000166' }, t6c.transport);
  check('certificado: empresas diferentes seguem com sessões próprias', t6c.getAuths() === 2, `auths=${t6c.getAuths()}`);

  // Trocar a credencial na empresa B derruba a sessão compartilhada (B a usou) — e a trava da pessoa continua valendo.
  limparSessoes();
  const t6d = criarTransporte();
  await chamar('GET', '/due/api/ext/due', undefined, empA, t6d.transport);
  await chamar('GET', '/due/api/ext/due', undefined, empB, t6d.transport);
  invalidarSessoesDoCnpj(empB.cnpj);
  let erro6d: unknown = null;
  try { await chamar('GET', '/due/api/ext/due', undefined, empA, t6d.transport); } catch (e) { erro6d = e; }
  check('invalidar pelo CNPJ de quem usou derruba a sessão compartilhada; a trava de 60 s da pessoa segue (429 local)', erro6d instanceof SiscomexError && erro6d.status === 429, erro6d instanceof Error ? erro6d.message : String(erro6d));

  // Revisão 26/11/2026 (achado 2): conhecer o Client-Id NÃO basta para usar a sessão da pessoa — precisa do mesmo segredo.
  limparSessoes();
  const t6e = criarTransporte();
  await chamar('GET', '/due/api/ext/due', undefined, empA, t6e.transport);
  const empIntrusa: SiscomexCtx = { ...empB, chave: { clientId: 'client-joao', clientSecret: 'segredo-ERRADO' } };
  let erro6e: unknown = null; let resp6e: any = null;
  try { resp6e = await chamar('GET', '/due/api/ext/due', undefined, empIntrusa, t6e.transport); } catch (e) { erro6e = e; }
  check('mesmo Client-Id com segredo DIFERENTE não reaproveita a sessão (tem de autenticar — aqui, barrado pela trava de 60 s)',
    resp6e === null && erro6e instanceof SiscomexError && erro6e.status === 429, `resp=${JSON.stringify(resp6e?.json)} erro=${erro6e instanceof Error ? erro6e.message : String(erro6e)}`);

  console.log(falhas === 0 ? '\nTODOS OS CENÁRIOS OK' : `\n${falhas} FALHA(S)`);
  process.exit(falhas === 0 ? 0 : 1);
}

main().catch((e) => { console.error('Erro inesperado no check:', e); process.exit(1); });
