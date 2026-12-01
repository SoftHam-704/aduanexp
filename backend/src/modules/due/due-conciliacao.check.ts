import { readFileSync } from 'fs';
import { spawnSync } from 'child_process';
import { join } from 'path';
// Aceite da Fase 3a do war game "conciliação da DU-E com o Portal" (docs/war-game/conciliacao-due) — testes 1–24, 27 e 28.
// Roda SOMENTE no tenant DEV softhamdev, com o Portal SEMPRE injetado (ChamarPortal falso: 0 chamada real) e SEM DUE_MOCK
// (a conciliação RECUSA DUE_MOCK — D-08; o teste 16 liga a variável de propósito e desliga em seguida):
//   npx tsx src/modules/due/due-conciliacao.check.ts
// Fixtures sem dado pessoal, derivadas de fixtures/due-consulta-averbada.json; os números/chaves são fictícios.
// F3b (script de lote, reversão e LIMITE no consultar-dues): testes 18e (consultar-dues), 25, 26 e os modos do script — no fim do bloco try.
import { pool, createTenantDB, TenantDB } from '../../config/database';
import { encryptSecret } from '../../shared/utils/crypto';
import { SiscomexError } from './siscomex.client';
import { ChamarPortal, retificarDue, SQL_NFES_BASE, sqlNfeLivre } from './due.controller';
import { consultarConciliacao, adotarConciliacao, pessoaHashDoTenant, reverterLote } from './due-conciliacao';
import { lerArgumentos, numerosDoTexto, ensaioLote, adotarLote, rotina, imprimirResumo, imprimirReversao, ORCAMENTO_LOTE, INTERVALO_LOTE_MS, ORCAMENTO_ROTINA, INTERVALO_ROTINA_MS } from './due-conciliacao-lote';
import { deleteCrt } from '../crt/crt.controller';
import router from './due.routes';

const TENANT = 'softhamdev';
if (TENANT !== 'softhamdev') { console.error('Só no tenant DEV softhamdev.'); process.exit(1); }

let falhas = 0; let verdes = 0;
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) { verdes++; console.log(`✓ ${nome}`); }
  else { falhas++; console.error(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── dados fictícios ──────────────────────────────────────────────────────────────────────────────
const mkChave = (n: number) => '50260699887766000155550010' + String(n).padStart(9, '0') + '1' + String(n).padStart(8, '0');
const CH1 = mkChave(999911); const CH2 = mkChave(999912);
const N1 = '26BR0000000501'; const N2 = '26BR0000000502'; const NV = '26BR0000000601';
const PREFIXOS = ['26BR00000005%', '26BR00000006%'];
const fx = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'due-consulta-averbada.json'), 'utf8'));
const itemTpl = fx.itens[0];
const itemDe = (chave: string, n: number) => ({ ...itemTpl, numero: n,
  itemDaNotaFiscalDeExportacao: { ...itemTpl.itemDaNotaFiscalDeExportacao, numeroDoItem: n, notaFiscal: { ...itemTpl.itemDaNotaFiscalDeExportacao.notaFiscal, chaveDeAcesso: chave } } });
const dtoDe = (numero: string, chaves: string[], over: any = {}) => {
  const { _origem, ...base } = fx;
  return { ...base, numero, ruc: '6BR00000000000000000000000000TEST', itens: chaves.map((c, i) => itemDe(c, i + 1)), ...over };
};
const link = (n: string) => ({ href: `https://portalunico.siscomex.gov.br/due/api/ext/due/numero-da-due/${n}`, rel: 'self', method: 'GET' });

function portalFalso(o: { porNota?: Record<string, any>; dtos?: Record<string, any>; falhar?: (path: string, n: number) => any }) {
  const chamadas: string[] = []; const ctxs: any[] = [];
  const fn: ChamarPortal = async (_m, path, ctx) => {
    chamadas.push(path); ctxs.push(ctx);
    const f = o.falhar?.(path, chamadas.length); if (f) throw f;
    if (path.includes('nota-fiscal=')) {
      const ch = decodeURIComponent(path.split('nota-fiscal=')[1]); const v = o.porNota?.[ch];
      return v === undefined || v === 204 ? { status: 204, json: null } : { status: 200, json: v };
    }
    const n = decodeURIComponent(path.split('numero-da-due/')[1]); const d = o.dtos?.[n];
    if (!d) throw new SiscomexError('[Siscomex 404] DU-E nao encontrada', 404, '');
    return { status: 200, json: d };
  };
  return { fn, chamadas, ctxs };
}

function fakeRes() {
  return { statusCode: 200, body: null as any, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
}
async function call(handler: any, db: TenantDB, req: Partial<{ params: any; body: any; query: any }>) {
  const res = fakeRes(); let err: any = null;
  await handler({ db, params: {}, body: {}, query: {}, ...req } as any, res as any, (e: any) => { err = e; });
  if (err) { res.statusCode = err.status || 500; res.body = { success: false, message: err.message }; }
  return res;
}

(async () => {
  if (process.env.DUE_MOCK === '1') { console.error('Rode SEM DUE_MOCK (a conciliação recusa o mock).'); process.exit(1); }
  // O :12998 é pgpool com balanceamento: leitura logo após escrita pode cair na réplica com atraso → SELECTs do teste vão ao primário.
  const dbBase = createTenantDB(TENANT);
  const db: TenantDB = { query: (t, p) => dbBase.query(/^\s*SELECT/i.test(t) ? '/*NO LOAD BALANCE*/ ' + t : t, p), transaction: (fn) => dbBase.transaction(fn) };
  const one = async (sql: string, args: any[] = []) => (await db.query(sql, args)).rows[0];
  const t0 = (await one(`SELECT now() AS t`)).t;
  const SQL_NFES_BASE_TESTE = `${SQL_NFES_BASE} ${sqlNfeLivre(1)}`;
  const cfg0 = await one(`SELECT ambiente, chave_client_id, chave_secret_cifrado, conciliacao_modo FROM config_due WHERE singleton = true`);

  // ── fixtures idempotentes: 2 processos (999911/999912), 2 NF-e 7501 AUTORIZADAS, 1 CRT/MIC, fatura ─────────
  const fixt = await db.transaction(async (c) => {
    const q = async (sql: string, a: any[] = []) => (await c.query(sql, a)).rows[0];
    let forn = await q(`SELECT id FROM fornecedores WHERE cnpj = '11222333000181'`);
    if (!forn) forn = await q(`INSERT INTO fornecedores (cnpj, nome, uf) VALUES ('11222333000181','DUE CHECK FORNECEDOR LTDA','MS') RETURNING id`);
    let cli = await q(`SELECT id FROM clientes WHERE documento = 'DUE-CHECK-IMP'`);
    if (!cli) cli = await q(`INSERT INTO clientes (tipo, documento, razao_social, pais_id) VALUES ('IMPORTADOR','DUE-CHECK-IMP','DUE CHECK IMPORTADOR SA', 586) RETURNING id`);
    let mem = await q(`SELECT id FROM memorandos WHERE numero = 999911 AND ano = 2026`);
    if (!mem) mem = await q(`INSERT INTO memorandos (numero, ano, referencia, data, fornecedor_id) VALUES (999911, 2026, 'DUECONC/2026', now(), $1) RETURNING id`, [forn.id]);
    const usd = (await q(`SELECT id FROM public.moedas WHERE codigo = 'USD'`))?.id;
    const inc = (await q(`SELECT id FROM public.incoterms WHERE codigo = 'FOB'`))?.id ?? (await q(`SELECT id FROM public.incoterms ORDER BY id LIMIT 1`))?.id;
    const procs: string[] = []; const nfes: string[] = [];
    for (const [num, chave] of [[999911, CH1], [999912, CH2]] as [number, string][]) {
      let p = await q(`SELECT id FROM processos WHERE memorando_id = $1 AND numero = $2`, [mem.id, num]);
      if (!p) p = await q(`INSERT INTO processos (memorando_id, numero, data, cliente_id, moeda_id, incoterm_id, pais_destino_id, total_produtos, total_nota)
                           VALUES ($1,$2,now(),$3,$4,$5,586,1000,1000) RETURNING id`, [mem.id, num, cli.id, usd, inc]);
      let n = await q(`SELECT id FROM nfes_saida WHERE processo_id = $1 AND tipo='EXPORTACAO' ORDER BY criado_em DESC LIMIT 1`, [p.id]);
      if (!n) n = await q(`INSERT INTO nfes_saida (processo_id, tipo, status, chave_acesso, numero, acbr_environment) VALUES ($1,'EXPORTACAO','AUTORIZADA',$2,$3,'homologacao') RETURNING id`, [p.id, chave, num]);
      procs.push(p.id); nfes.push(n.id);
    }
    let crt = await q(`SELECT id FROM crt WHERE numero = 'DUECONC-CRT'`);
    if (!crt) crt = await q(`INSERT INTO crt (numero) VALUES ('DUECONC-CRT') RETURNING id`);
    let mic = await q(`SELECT id FROM mic WHERE numero = 'DUECONC-MIC'`);
    if (!mic) mic = await q(`INSERT INTO mic (numero, crt_id) VALUES ('DUECONC-MIC', $1) RETURNING id`, [crt.id]);
    await c.query(`UPDATE mic SET crt_id = $1 WHERE id = $2`, [crt.id, mic.id]);
    for (const n of nfes) await c.query(`INSERT INTO mic_nfes_saida (mic_id, nfe_saida_id) SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM mic_nfes_saida WHERE mic_id = $1 AND nfe_saida_id = $2)`, [mic.id, n]);
    let fat = await q(`SELECT id FROM faturas_agregadas WHERE numero = 'DUECONC/2026'`);
    if (!fat) fat = await q(`INSERT INTO faturas_agregadas (numero) VALUES ('DUECONC/2026') RETURNING id`);
    const emit = await q(`SELECT id FROM config_emitente WHERE singleton = true`);
    if (!emit) await c.query(`INSERT INTO config_emitente (razao_social, cnpj) VALUES ('DUE CHECK EMITENTE LTDA','00000000000191')`);
    else await c.query(`UPDATE config_emitente SET cnpj = COALESCE(NULLIF(cnpj,''), '00000000000191') WHERE singleton = true`);
    return { procs, nfes, crtId: crt.id as string, fatId: fat.id as string };
  });
  const [P1, P2] = fixt.procs; const [NF1, NF2] = fixt.nfes;
  console.log(`— cenário semeado no ${TENANT} (processos ${P1}, ${P2}; CRT ${fixt.crtId})`);
  const idxAdotada = await one(`SELECT 1 AS ok FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'uq_due_conciliacao_adotada_numero'`);
  console.log(`— índice único de ADOTADA por número: ${idxAdotada ? 'PRESENTE' : 'AUSENTE'} (o código deve passar nos dois casos)\n`);

  async function setChave(ligada: boolean) {
    if (ligada) await db.query(`UPDATE config_due SET chave_client_id = 'CHAVE-TESTE-CONCILIACAO', chave_secret_cifrado = $1 WHERE singleton = true`, [encryptSecret('segredo-de-teste-nao-vai-a-lugar-nenhum')]);
    else await db.query(`UPDATE config_due SET chave_client_id = NULL, chave_secret_cifrado = NULL WHERE singleton = true`);
  }
  async function reset() {
    await db.query(`UPDATE nfes_saida SET status = 'AUTORIZADA' WHERE id = ANY($1::uuid[])`, [fixt.nfes]);
    await db.query(`DELETE FROM due WHERE numero LIKE ANY($2::text[]) OR id IN (SELECT due_id FROM due_nfes WHERE processo_id = ANY($1::uuid[]))`, [fixt.procs, PREFIXOS]);
    await db.query(`DELETE FROM due_conciliacao WHERE numero_portal LIKE ANY($2::text[]) OR nfe_saida_id = ANY($1::uuid[]) OR pessoa_hash = $3`, [fixt.nfes, PREFIXOS, await pessoaHashDoTenant(db).catch(() => 'x')]);
    await db.query(`UPDATE processos SET numero_due = NULL, chave_due = NULL, fatura_agregada_id = NULL WHERE id = ANY($1::uuid[])`, [fixt.procs]);
  }
  const consultaNum = async (numeros: string[], dtos: Record<string, any>, max = 10, extra: any = {}) => {
    const p = portalFalso({ dtos, ...extra });
    const r = await consultarConciliacao(db, { modo: 'POR_NUMERO', numeros, origem: 'BACKFILL', lote: 'TESTE-F3A' }, p.fn, { max });
    return { r, p, l: r.linhas[0] };
  };
  const proporOk = async (numero = N1, chaves = [CH1, CH2], over: any = {}) => consultaNum([numero], { [numero]: dtoDe(numero, chaves, over) });
  const linha = async (id: string) => one(`SELECT * FROM due_conciliacao WHERE id = $1`, [id]);
  const dueDe = (numero: string) => one(`SELECT * FROM due WHERE numero = $1`, [numero]);
  const procsNum = async () => (await db.query(`SELECT id, numero_due, atualizado_em FROM processos WHERE id = ANY($1::uuid[]) ORDER BY numero`, [fixt.procs])).rows;
  const adotar = (id: string) => adotarConciliacao(db, id, 'teste-f3a');
  const criarRascunho = async (nfeIds: string[], procIds: string[], ambiente = 'producao') => {
    const id = (await one(`INSERT INTO due (crt_id, ambiente, status, declarante_cnpj, moeda) VALUES ($1,$2,'RASCUNHO','00000000000191','USD') RETURNING id`, [fixt.crtId, ambiente])).id;
    await db.query(`INSERT INTO due_nfes (due_id, nfe_saida_id, processo_id) SELECT $1, t.n, t.p FROM unnest($2::uuid[], $3::uuid[]) AS t(n, p)`, [id, nfeIds, procIds]);
    return id as string;
  };

  try {
    await setChave(true);

    // ── 1. Conjunto exato → ADOTADA (NOVA) — e o contrato do que a adoção grava ─────────────────────────
    await reset();
    const a1 = await proporOk();
    check('1a. POR_NUMERO: Portal com as 2 NF-e daqui → PROPOSTA, 1 chamada, tipo previsto NOVA, ambiente producao',
      a1.l.resultado === 'PROPOSTA' && a1.p.chamadas.length === 1 && a1.l.tipo_previsto === 'NOVA' && (await linha(a1.l.id!)).ambiente === 'producao', JSON.stringify(a1.l));
    check('1b. a consulta NÃO grava due nem mexe em processos (só due_conciliacao)', !(await dueDe(N1)) && (await procsNum()).every((p: any) => p.numero_due === null));
    const r1 = await adotar(a1.l.id!);
    const d1 = await dueDe(N1);
    const ns1 = (await db.query(`SELECT count(*)::int AS n, bool_and(viva) AS viva FROM due_nfes WHERE due_id = $1`, [d1?.id])).rows[0];
    const ps1 = await procsNum(); const L1 = await linha(a1.l.id!);
    const ev1 = await one(`SELECT criado_em, responsavel, origem FROM due_eventos WHERE due_id = $1 AND evento = 'ADOTADA_POR_CONCILIACAO'`, [d1?.id]);
    const it1 = await one(`SELECT count(*)::int AS n FROM due_itens WHERE due_id = $1`, [d1?.id]);
    check('1c. adotar → ADOTADA/NOVA; due de PRODUÇÃO com número, RUC, CRT comum, moeda única, origem CONCILIACAO e status do Portal',
      r1.ok && r1.resultado === 'ADOTADA' && r1.tipo_adocao === 'NOVA' && d1?.ambiente === 'producao' && d1.numero === N1 && d1.ruc === '6BR00000000000000000000000000TEST'
      && d1.crt_id === fixt.crtId && d1.moeda === 'USD' && d1.status === 'AVERBADA_SEM_DIVERGENCIA' && d1.json_retorno?.origem === 'CONCILIACAO' && d1.json_retorno?.conciliacao_id === a1.l.id
      && d1.xml_enviado === null, JSON.stringify({ r1, d1: { s: d1?.status, c: d1?.crt_id, m: d1?.moeda } }));
    check('1d. due_nfes com as 2 NF-e (viva), numero_due nos 2 processos, NENHUM due_itens sintético, data_registro = evento "Registro"',
      ns1.n === 2 && ns1.viva === true && ps1.every((p: any) => p.numero_due === N1) && it1.n === 0
      && new Date(d1.data_registro).getTime() === Date.parse('2026-11-18T10:57:15.849-03:00'));
    check('1e. adotada_em = processos.atualizado_em = due_eventos.criado_em (mesmo now() da transação); evento origem SISTEMA com o usuário',
      new Date(L1.adotada_em).getTime() === new Date(ps1[0].atualizado_em).getTime() && new Date(L1.adotada_em).getTime() === new Date(ev1.criado_em).getTime()
      && ev1.origem === 'SISTEMA' && ev1.responsavel === 'teste-f3a');
    check('1f. linha ADOTADA com due_id, numero_due_anterior (2 processos) e tipo; contexto do Portal = produção com a chave (sem segredo no ctx logado)',
      L1.resultado === 'ADOTADA' && L1.due_id === d1.id && Array.isArray(L1.numero_due_anterior) && L1.numero_due_anterior.length === 2 && L1.tipo_adocao === 'NOVA'
      && a1.p.ctxs[0].ambiente === 'producao' && a1.p.ctxs[0].chave?.clientId === 'CHAVE-TESTE-CONCILIACAO');
    const g1 = await call((await import('./due.controller')).getDue, db, { params: { id: d1.id } });
    check('1g. detalhe da DU-E adotada funciona com due_itens vazio (itens_portal do Portal, não "transmitida daqui")',
      g1.statusCode === 200 && g1.body?.data?.transmitida_aqui === false && (g1.body?.data?.itens_portal || []).length === 2 && (g1.body?.data?.itens || []).length === 0, JSON.stringify(g1.body).slice(0, 200));
    const lst = await call((await import('./due.controller')).listDue, db, {});
    const rowLst = (lst.body?.data || []).find((x: any) => x.numero === N1);
    check('1h. lista: valor lido do Portal quando due_itens está vazio (fallback só de leitura)', rowLst && Number(rowLst.valor) > 0, JSON.stringify(rowLst?.valor));

    // POR_NOTA por fatura: cobertura (2 sementes, 1 DU-E cobre as duas → 2 chamadas, não 4)
    await reset();
    await db.query(`UPDATE processos SET fatura_agregada_id = $1 WHERE id = ANY($2::uuid[])`, [fixt.fatId, fixt.procs]);
    const pn = portalFalso({ porNota: { [CH1]: [link(N1)], [CH2]: [link(N1)] }, dtos: { [N1]: dtoDe(N1, [CH1, CH2]) } });
    const rn = await consultarConciliacao(db, { modo: 'POR_NOTA', fatura_id: fixt.fatId, origem: 'ROTINA' }, pn.fn, { max: 10 });
    check('1i. POR_NOTA por fatura: cobertura pela DU-E do Portal — 2 NF-e, 1 DU-E, 2 chamadas e UMA linha PROPOSTA',
      rn.linhas.length === 1 && rn.linhas[0].resultado === 'PROPOSTA' && pn.chamadas.length === 2 && rn.chamadas === 2, JSON.stringify({ l: rn.linhas, c: pn.chamadas.length }));

    // ── 2. Nota que não é nossa → DIVERGENTE ────────────────────────────────────────────────────────
    await reset();
    const a2 = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, mkChave(1)]) });
    check('2. DU-E do Portal com uma NF-e que não é nossa → DIVERGENTE (nada adotado)', a2.l.resultado === 'DIVERGENTE' && !(await dueDe(N1)), JSON.stringify(a2.l));

    // ── 3. Várias DU-E ─────────────────────────────────────────────────────────────────────────────
    await reset();
    const p3 = portalFalso({ porNota: { [CH1]: [link(N1), link(N2)] } });
    const r3 = await consultarConciliacao(db, { modo: 'POR_NOTA', nfe_saida_id: NF1 }, p3.fn, { max: 10 });
    check('3. Portal com 2 DU-E para a NF-e → VARIAS, 1 chamada', r3.linhas[0]?.resultado === 'VARIAS' && p3.chamadas.length === 1, JSON.stringify(r3.linhas));

    // ── 4. Cancelada ───────────────────────────────────────────────────────────────────────────────
    const a4 = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2], { situacao: 'CANCELADA_PELO_EXPORTADOR' }) });
    check('4. DU-E cancelada no Portal → CANCELADA', a4.l.resultado === 'CANCELADA' && !(await dueDe(N1)), JSON.stringify(a4.l));

    // ── 5. 204 / não encontrada ─────────────────────────────────────────────────────────────────────
    const p5 = portalFalso({});
    const r5 = await consultarConciliacao(db, { modo: 'POR_NOTA', nfe_saida_id: NF1 }, p5.fn, { max: 10 });
    const a5 = await consultaNum([N2], {});
    check('5. Portal responde 204 (por nota) e 404 (por número) → NAO_ENCONTRADA', r5.linhas[0]?.resultado === 'NAO_ENCONTRADA' && p5.chamadas.length === 1 && a5.l.resultado === 'NAO_ENCONTRADA', JSON.stringify([r5.linhas, a5.l]));

    // ── 6. Formato desconhecido ────────────────────────────────────────────────────────────────────
    const p6 = portalFalso({ porNota: { [CH1]: { links: [link(N1)] } } });
    const r6 = await consultarConciliacao(db, { modo: 'POR_NOTA', nfe_saida_id: NF1 }, p6.fn, { max: 10 });
    const a6 = await consultaNum(['26BR99'], {});
    const p6b = portalFalso({ porNota: { [CH1]: [link(N1)] }, dtos: { [N1]: { situacao: 'REGISTRADA' } } });
    const r6b = await consultarConciliacao(db, { modo: 'POR_NOTA', nfe_saida_id: NF1 }, p6b.fn, { max: 10 });
    check('6. busca que não é lista / número inválido / consulta sem itens → NAO_RECONHECIDA (não "não encontrada")',
      r6.linhas[0]?.resultado === 'NAO_RECONHECIDA' && a6.l.resultado === 'NAO_RECONHECIDA' && a6.p.chamadas.length === 0 && r6b.linhas[0]?.resultado === 'NAO_RECONHECIDA', JSON.stringify([r6.linhas, a6.l, r6b.linhas]));

    // ── 7 e 8. numero_due já preenchido ─────────────────────────────────────────────────────────────
    await reset();
    await db.query(`UPDATE processos SET numero_due = '26BR000000050-1' WHERE id = $1`, [P1]);
    const a7 = await proporOk(); const r7 = await adotar(a7.l.id!);
    const ps7 = await procsNum();
    check('7. numero_due com hífen igual ao do Portal (normalizado) → sem conflito, adota e grava o número normalizado', r7.ok && ps7.every((p: any) => p.numero_due === N1), JSON.stringify(r7));
    await reset();
    await db.query(`UPDATE processos SET numero_due = '26BR0000000999' WHERE id = $1`, [P2]);
    const a8 = await proporOk(); const r8 = await adotar(a8.l.id!);
    const ps8 = await procsNum();
    check('8. numero_due diferente → CONFLITO_NUMERO, nada gravado (número digitado preservado, nenhuma DU-E criada)',
      !r8.ok && r8.resultado === 'CONFLITO_NUMERO' && !(await dueDe(N1)) && ps8.some((p: any) => p.numero_due === '26BR0000000999') && ps8.some((p: any) => p.numero_due === null) && (await linha(a8.l.id!)).resultado === 'CONFLITO_NUMERO', JSON.stringify(r8));

    // ── 9 e 10. rascunho de produção ───────────────────────────────────────────────────────────────
    await reset();
    const rasc9 = await criarRascunho([NF1, NF2], [P1, P2]);
    const a9 = await proporOk();
    check('9a. rascunho de produção com as mesmas NF-e → PROPOSTA com tipo previsto RASCUNHO', a9.l.resultado === 'PROPOSTA' && a9.l.tipo_previsto === 'RASCUNHO', JSON.stringify(a9.l));
    const r9 = await adotar(a9.l.id!); const L9 = await linha(a9.l.id!); const d9 = await one(`SELECT * FROM due WHERE id = $1`, [rasc9]);
    const n9 = await one(`SELECT count(*)::int AS n FROM due WHERE id IN (SELECT due_id FROM due_nfes WHERE processo_id = $1)`, [P1]);
    check('9b. adoção no RASCUNHO: mesma linha due (nenhuma nova), estado anterior guardado, número espelhado',
      r9.ok && r9.tipo_adocao === 'RASCUNHO' && L9.due_id === rasc9 && L9.estado_anterior_due?.status === 'RASCUNHO' && L9.estado_anterior_due?.numero === null
      && d9.numero === N1 && d9.ambiente === 'producao' && n9.n === 1 && (await procsNum()).every((p: any) => p.numero_due === N1), JSON.stringify({ r9, n9 }));
    await reset();
    await criarRascunho([NF1], [P1]);
    const a10 = await proporOk();
    check('10a. rascunho de produção com só 1 das 2 NF-e → RASCUNHO_PARCIAL (na consulta)', a10.l.resultado === 'RASCUNHO_PARCIAL', JSON.stringify(a10.l));
    await reset();
    const a10b = await proporOk(); const rasc10 = await criarRascunho([NF1], [P1]);
    const r10 = await adotar(a10b.l.id!);
    check('10b. rascunho parcial criado ENTRE a consulta e a adoção → RASCUNHO_PARCIAL; rascunho intacto, nenhum número gravado',
      !r10.ok && r10.resultado === 'RASCUNHO_PARCIAL' && (await one(`SELECT numero, status FROM due WHERE id = $1`, [rasc10])).numero === null && !(await dueDe(N1)), JSON.stringify(r10));

    // ── 11. Segunda linha do mesmo número ──────────────────────────────────────────────────────────
    await reset();
    const a11 = await proporOk(); const b11 = await proporOk();
    const r11a = await adotar(a11.l.id!); const r11b = await adotar(b11.l.id!);
    const cnt11 = await one(`SELECT count(*)::int AS n FROM due WHERE numero = $1`, [N1]);
    check('11. 2ª linha PROPOSTA do mesmo número → JA_ADOTADA com prova (due viva de produção, mesmas NF-e); 1ª segue ADOTADA; 1 DU-E só',
      r11a.resultado === 'ADOTADA' && r11b.ok && r11b.resultado === 'JA_ADOTADA' && (await linha(a11.l.id!)).resultado === 'ADOTADA' && (await linha(b11.l.id!)).resultado === 'JA_ADOTADA' && cnt11.n === 1, JSON.stringify([r11a, r11b]));

    // ── 12. Corrida (23505) → CONFLITO_INDICE ──────────────────────────────────────────────────────
    await reset();
    const a12 = await proporOk();
    let competidor = false;
    const dbCorrida: TenantDB = {
      query: (t, p) => db.query(t, p),
      transaction: async (fn) => {
        try {
          return await db.transaction(async (c) => {
            const px: any = new Proxy(c as any, { get(t: any, k: string) {
              if (k === 'query') return (text: any, ...rest: any[]) => {
                if (!competidor && typeof text === 'string' && /INSERT INTO due_nfes/.test(text)) { const e: any = new Error('duplicate key unq_due_nfes_nfe_viva'); e.code = '23505'; e.constraint = 'unq_due_nfes_nfe_viva'; throw e; }
                return t.query(text, ...rest);
              };
              return t[k];
            } });
            return fn(px);
          });
        } catch (e: any) {
          if (e?.code === '23505' && !competidor) { competidor = true; await criarRascunho([NF1, NF2], [P1, P2]); }   // o "createDue" que ganhou a corrida (só vale após o ROLLBACK)
          throw e;
        }
      },
    };
    const r12 = await adotarConciliacao(dbCorrida, a12.l.id!, 'teste-f3a');
    check('12. corrida com createDue: 23505 → ROLLBACK, nova transação relê e marca CONFLITO_INDICE (sem JA_ADOTADA sem prova); nada gravado',
      !r12.ok && r12.resultado === 'CONFLITO_INDICE' && (await linha(a12.l.id!)).resultado === 'CONFLITO_INDICE' && !(await dueDe(N1)) && (await procsNum()).every((p: any) => p.numero_due === null), JSON.stringify(r12));

    // ── 13. Número já existe local ─────────────────────────────────────────────────────────────────
    await reset();
    await criarRascunho([NF1, NF2], [P1, P2]);
    await db.query(`UPDATE due SET numero = $1, status = 'REGISTRADA' WHERE id IN (SELECT due_id FROM due_nfes WHERE processo_id = $2)`, [N1, P1]);
    const a13 = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    check('13. número que já existe local → NUMERO_JA_LOCAL, 0 chamadas ao Portal', a13.l.resultado === 'NUMERO_JA_LOCAL' && a13.p.chamadas.length === 0, JSON.stringify(a13.l));

    // ── 14 e 27. validação viva / rascunho de validação nos mesmos processos → adoção NOVA ──────────
    await reset();
    const val14 = await criarRascunho([NF1, NF2], [P1, P2], 'validacao');
    await db.query(`UPDATE due SET numero = $1, status = 'REGISTRADA' WHERE id = $2`, [NV, val14]);
    const a14 = await proporOk(); const r14 = await adotar(a14.l.id!);
    const v14 = await one(`SELECT numero, ambiente, status FROM due WHERE id = $1`, [val14]);
    check('14. DU-E de VALIDAÇÃO viva nos mesmos processos: adota NOVA de produção; a de validação segue TESTE e o número de validação não vai aos processos',
      r14.ok && r14.tipo_adocao === 'NOVA' && v14.numero === NV && v14.ambiente === 'validacao' && (await procsNum()).every((p: any) => p.numero_due === N1), JSON.stringify({ r14, v14 }));
    await reset();
    const val27 = await criarRascunho([NF1, NF2], [P1, P2], 'validacao');
    const a27 = await proporOk(); const r27 = await adotar(a27.l.id!);
    const v27 = await one(`SELECT numero, ambiente, status FROM due WHERE id = $1`, [val27]);
    check('27. RASCUNHO de validação nos mesmos processos → adoção NOVA (índice por ambiente); o rascunho de validação fica como está',
      a27.l.tipo_previsto === 'NOVA' && r27.ok && r27.tipo_adocao === 'NOVA' && v27.status === 'RASCUNHO' && v27.numero === null && v27.ambiente === 'validacao', JSON.stringify({ a: a27.l, r27, v27 }));

    // ── 15. config_due.ambiente = validacao NÃO muda nada ─────────────────────────────────────────
    await reset();
    await db.query(`UPDATE config_due SET ambiente = 'validacao' WHERE singleton = true`);
    const a15 = await proporOk(); const r15 = await adotar(a15.l.id!); const d15 = await dueDe(N1);
    await db.query(`UPDATE config_due SET ambiente = $1 WHERE singleton = true`, [cfg0.ambiente]);
    check('15. config_due.ambiente=validacao: a consulta continua em PRODUÇÃO (ctx e linha) e a adoção grava due de produção',
      a15.p.ctxs.every((x: any) => x.ambiente === 'producao') && (await linha(a15.l.id!)).ambiente === 'producao' && r15.ok && d15?.ambiente === 'producao' && (await procsNum()).every((p: any) => p.numero_due === N1));

    // ── 16. DUE_MOCK ───────────────────────────────────────────────────────────────────────────────
    await reset();
    const antes16 = await one(`SELECT count(*)::int AS n FROM due_conciliacao`);
    const a16ok = await proporOk();
    process.env.DUE_MOCK = '1';
    const p16 = portalFalso({ dtos: { [N2]: dtoDe(N2, [CH1, CH2]) } });
    let e16: any = null; let e16b: any = null;
    try { await consultarConciliacao(db, { modo: 'POR_NUMERO', numeros: [N2] }, p16.fn, { max: 5 }); } catch (e) { e16 = e; }
    try { await adotarConciliacao(db, a16ok.l.id!, 'x'); } catch (e) { e16b = e; }
    delete process.env.DUE_MOCK;
    const depois16 = await one(`SELECT count(*)::int AS n FROM due_conciliacao`);
    check('16. DUE_MOCK=1: consultar e adotar RECUSAM (409 DUE_MOCK_ATIVO), 0 chamadas, nada gravado',
      e16?.errorCode === 'DUE_MOCK_ATIVO' && e16b?.errorCode === 'DUE_MOCK_ATIVO' && p16.chamadas.length === 0 && depois16.n === antes16.n + 1 && (await linha(a16ok.l.id!)).resultado === 'PROPOSTA', JSON.stringify([e16?.message, depois16.n, antes16.n]));

    // ── 17. Tenant sem chave ───────────────────────────────────────────────────────────────────────
    await reset();
    await setChave(false);
    const a17 = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    await setChave(true);
    check('17. tenant sem chave de produção → SEM_CREDENCIAL, 0 chamadas, motivo gravado', a17.l.resultado === 'SEM_CREDENCIAL' && a17.p.chamadas.length === 0 && (await linha(a17.l.id!)).resultado === 'SEM_CREDENCIAL', JSON.stringify(a17.l));

    // ── 18. LIMITE persistido (a parte do consultar-dues é da F3b) ─────────────────────────────────
    await reset();
    const hash = await pessoaHashDoTenant(db);
    await db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, pessoa_hash, bloqueado_ate, chamadas) VALUES ('BOTAO','POR_NUMERO','LIMITE',$1, now() + interval '1 hour', 0)`, [hash]);
    const a18 = await consultaNum([N1, N2], { [N1]: dtoDe(N1, [CH1, CH2]), [N2]: dtoDe(N2, [CH1]) });
    check('18a. LIMITE vigente da pessoa → 0 chamadas, parado=LIMITE, nada de PROPOSTA', a18.p.chamadas.length === 0 && a18.r.parado === 'LIMITE' && a18.r.linhas.every((x) => x.resultado === 'LIMITE'), JSON.stringify(a18.r));
    await reset();
    const lim = new SiscomexError('[Siscomex 429] PUCX-ER1001 - Foi atingido o limite de 60 acessos por hora', 429, '');
    const a18b = await consultaNum([N1, N2, '26BR0000000503'], { [N1]: dtoDe(N1, [CH1, CH2]) }, 10, { falhar: () => lim });
    const lrow = await one(`SELECT resultado, pessoa_hash, bloqueado_ate, chamadas, erro FROM due_conciliacao WHERE resultado = 'LIMITE' AND pessoa_hash = $1`, [hash]);
    check('18b. PUCX-ER1001 na 1ª chamada → PARA (1 chamada, 2 puladas), LIMITE persistido com hash (nunca o Client-Id nem o segredo) e bloqueado_ate no futuro',
      a18b.p.chamadas.length === 1 && a18b.r.parado === 'LIMITE' && a18b.r.puladas.length === 2 && lrow && new Date(lrow.bloqueado_ate).getTime() > Date.now() && lrow.pessoa_hash === hash
      && !hash.includes('CHAVE-TESTE') && !String(lrow.erro).includes('segredo'), JSON.stringify(a18b.r));
    const a18c = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    check('18c. nova consulta logo depois → 0 chamadas (o LIMITE persistido vale entre execuções)', a18c.p.chamadas.length === 0 && a18c.r.parado === 'LIMITE');
    await reset();
    const a18d = await consultaNum([N1, N2], { [N1]: dtoDe(N1, [CH1, CH2]), [N2]: dtoDe(N2, [CH1]) }, 1);
    check('18d. orçamento da execução: max=1 → 1 chamada, a outra fica "pulada" (parado=ORCAMENTO)', a18d.p.chamadas.length === 1 && a18d.r.parado === 'ORCAMENTO' && a18d.r.puladas.length === 1, JSON.stringify(a18d.r));

    // ── 19. DTO vencido (D-20) ────────────────────────────────────────────────────────────────────
    await reset();
    const a19 = await proporOk();
    await db.query(`UPDATE due_conciliacao SET consultado_em = now() - interval '25 hours' WHERE id = $1`, [a19.l.id]);
    const r19 = await adotar(a19.l.id!); const r19b = await adotar(a19.l.id!);
    check('19a. AVERBADA consultada há 25 h → EXPIRADA (24 h); nada gravado; EXPIRADA exige nova consulta', !r19.ok && r19.resultado === 'EXPIRADA' && !(await dueDe(N1)) && (await linha(a19.l.id!)).resultado === 'EXPIRADA' && !r19b.ok && r19b.resultado === 'EXPIRADA');
    await reset();
    const a19c = await proporOk(N1, [CH1, CH2], { situacao: 'REGISTRADA' });
    await db.query(`UPDATE due_conciliacao SET consultado_em = now() - interval '31 minutes' WHERE id = $1`, [a19c.l.id]);
    const r19c = await adotar(a19c.l.id!);
    check('19b. situação não-averbada consultada há 31 min → EXPIRADA (30 min)', !r19c.ok && r19c.resultado === 'EXPIRADA' && !(await dueDe(N1)));
    await reset();
    const a19d = await proporOk();
    await db.query(`UPDATE due_conciliacao SET consultado_em = now() - interval '23 hours' WHERE id = $1`, [a19d.l.id]);
    const r19d = await adotar(a19d.l.id!);
    check('19c. AVERBADA consultada há 23 h ainda vale (revalidação local) → ADOTADA', r19d.ok && r19d.resultado === 'ADOTADA');

    // ── 20. Rotas sem colisão ──────────────────────────────────────────────────────────────────────
    const camadas: any[] = (router as any).stack.filter((l: any) => l.route && l.route.methods.post);
    const primeira = (url: string) => camadas.findIndex((l: any) => l.match(url));
    const iCons = primeira('/conciliacao/consultar'); const iAdot = primeira('/conciliacao/adotar');
    const iId = camadas.findIndex((l: any) => l.route.path === '/:id/consultar');
    check('20. POST /conciliacao/consultar e /conciliacao/adotar são resolvidos pelas rotas NOVAS, antes de qualquer /:id (e /:id/consultar continua existindo)',
      iCons >= 0 && camadas[iCons].route.path === '/conciliacao/consultar' && iAdot >= 0 && camadas[iAdot].route.path === '/conciliacao/adotar' && iId > iCons && iId > iAdot, JSON.stringify({ iCons, iAdot, iId }));

    // ── 21. Retificar DU-E adotada → 409 ───────────────────────────────────────────────────────────
    await reset();
    const a21 = await proporOk(); await adotar(a21.l.id!);
    const d21 = await dueDe(N1);
    const r21 = await call(retificarDue, db, { params: { id: d21.id }, body: { motivo: 'Correção do peso líquido do item 0001 conforme romaneio' } });
    check('21. retificar DU-E adotada (xml_enviado NULL, origem CONCILIACAO) → 409 NAO_RETIFICAVEL, sem tocar no Portal', r21.statusCode === 409 && r21.body?.error === 'NAO_RETIFICAVEL', JSON.stringify(r21.body));

    // ── 22. Adotar 2× (duplo clique e retry) ───────────────────────────────────────────────────────
    await reset();
    const a22 = await proporOk();
    const [x, y] = await Promise.all([adotar(a22.l.id!), adotar(a22.l.id!)]);
    const L22 = await linha(a22.l.id!);
    const z = await adotar(a22.l.id!); const L22b = await linha(a22.l.id!);
    const cnt22 = await one(`SELECT count(*)::int AS n FROM due WHERE numero = $1`, [N1]);
    const ev22 = await one(`SELECT count(*)::int AS n FROM due_eventos WHERE due_id = $1 AND evento = 'ADOTADA_POR_CONCILIACAO'`, [L22.due_id]);
    check('22. adotar 2× (concorrente e depois): exatamente 1 grava, a outra responde sucesso idempotente SEM gravar; linha segue ADOTADA com due_id; 1 DU-E, 1 evento',
      x.ok && y.ok && [x, y].filter((r) => r.idempotente).length === 1 && z.ok && z.idempotente === true && L22.resultado === 'ADOTADA' && L22.due_id && L22b.due_id === L22.due_id
      && new Date(L22b.adotada_em).getTime() === new Date(L22.adotada_em).getTime() && cnt22.n === 1 && ev22.n === 1, JSON.stringify([x, y, z]));

    // ── 23. NF-e deixa de ser a última AUTORIZADA ──────────────────────────────────────────────────
    await reset();
    const a23 = await proporOk();
    await db.query(`UPDATE nfes_saida SET status = 'CANCELADA' WHERE id = $1`, [NF1]);
    const r23 = await adotar(a23.l.id!);
    await db.query(`UPDATE nfes_saida SET status = 'AUTORIZADA' WHERE id = $1`, [NF1]);
    check('23. NF-e cancelada entre a consulta e a adoção → CONFLITO_NFE, nada gravado', !r23.ok && r23.resultado === 'CONFLITO_NFE' && !(await dueDe(N1)) && (await procsNum()).every((p: any) => p.numero_due === null) && (await linha(a23.l.id!)).resultado === 'CONFLITO_NFE', JSON.stringify(r23));

    // ── 24. Operador edita numero_due ao mesmo tempo ───────────────────────────────────────────────
    await reset();
    const a24 = await proporOk();
    const edicao = db.transaction(async (c) => { await c.query(`UPDATE processos SET numero_due = '26BR0000000998' WHERE id = $1`, [P1]); await sleep(1200); });
    await sleep(300);
    const t0 = Date.now();
    const [, r24] = await Promise.all([edicao, adotar(a24.l.id!)]);
    const ps24 = await procsNum();
    check('24. edição concorrente de numero_due: o FOR UPDATE serializa (a adoção espera) e acaba em CONFLITO_NUMERO; o número digitado fica',
      !r24.ok && r24.resultado === 'CONFLITO_NUMERO' && Date.now() - t0 >= 700 && ps24.some((p: any) => p.numero_due === '26BR0000000998') && !(await dueDe(N1)), JSON.stringify({ r24, ms: Date.now() - t0 }));

    // ── 28. deleteCrt de CRT com DU-E adotada ──────────────────────────────────────────────────────
    await reset();
    const a28 = await proporOk(); await adotar(a28.l.id!);
    const r28 = await call(deleteCrt, db, { params: { id: fixt.crtId } });
    check('28. deleteCrt de CRT com DU-E adotada → 409 CRT_COM_DUE (D-22); o CRT continua existindo', r28.statusCode === 409 && r28.body?.error === 'CRT_COM_DUE' && !!(await one(`SELECT 1 AS ok FROM crt WHERE id = $1`, [fixt.crtId])), JSON.stringify(r28.body));

    // ═══════════════════════════ F3b — reversão, script de lote, rotina, LIMITE no consultar-dues ═══════════════════════════
    const FORA = new Date('2026-11-30T12:00:00Z');   // fora das janelas 08/09 UTC, independente da hora em que o teste roda
    const LOTE = 'TESTE-F3A';                         // lote que consultaNum grava
    const procsTxt = async () => (await db.query(`SELECT id, numero_due, atualizado_em::text AS at FROM processos WHERE id = ANY($1::uuid[]) ORDER BY numero`, [fixt.procs])).rows;
    const mesmoEstado = (a: any[], b: any[]) => a.length === b.length && a.every((x, i) => x.numero_due === b[i].numero_due && x.at === b[i].at);
    const nEv = async (dueId: string) => (await one(`SELECT count(*)::int AS n FROM due_eventos WHERE due_id = $1`, [dueId])).n;
    const sleeps: number[] = [];
    const fakeSleep = async (ms: number) => { sleeps.push(ms); };

    // ── 25. Reversão NOVA ─────────────────────────────────────────────────────────────────────────────
    await reset();
    const ant25 = await procsTxt();
    const a25 = await proporOk(); await adotar(a25.l.id!);
    const due25 = (await dueDe(N1)).id as string;
    const dep25 = await procsTxt();
    check('25a. (pré) a adoção mudou numero_due E atualizado_em dos 2 processos', dep25.every((p: any, i: number) => p.numero_due === N1 && p.at !== ant25[i].at));
    const rv25 = await reverterLote(db, LOTE, undefined, { agora: FORA });
    const L25 = await linha(a25.l.id!);
    check('25b. reversão NOVA: DU-E criada apagada (due_nfes e eventos em cascata); numero_due E atualizado_em dos processos IDÊNTICOS ao de antes (microssegundos); linha REVERTIDA com due_id NULL',
      rv25.revertidas.length === 1 && rv25.revertidas[0].tipo === 'NOVA' && rv25.nao_revertidas.length === 0 && !(await dueDe(N1)) && (await nEv(due25)) === 0
      && (await one(`SELECT count(*)::int AS n FROM due_nfes WHERE due_id = $1`, [due25])).n === 0 && mesmoEstado(await procsTxt(), ant25) && L25.resultado === 'REVERTIDA' && L25.due_id === null, JSON.stringify(rv25));
    const rv25b = await reverterLote(db, LOTE, undefined, { agora: FORA });
    check('25c. reverter 2× é idempotente: nada a reverter, nada tocado, sem erro', rv25b.revertidas.length === 0 && rv25b.nao_revertidas.length === 0 && mesmoEstado(await procsTxt(), ant25) && (await linha(a25.l.id!)).resultado === 'REVERTIDA');
    const a25r = await proporOk(); const r25r = await adotar(a25r.l.id!);
    check('25d. REVERTIDA libera o índice único: nova consulta + adoção do mesmo número volta a ADOTADA', r25r.ok && r25r.resultado === 'ADOTADA' && !!(await dueDe(N1)));

    // editado depois: numero_due do P2 mudou → NÃO tocado e reportado; P1 restaurado
    await reset();
    const ant25e = await procsTxt();
    const a25e = await proporOk(); await adotar(a25e.l.id!);
    await db.query(`UPDATE processos SET numero_due = '26BR0000000997', atualizado_em = now() + interval '1 hour' WHERE id = $1`, [P2]);
    const dep25e = await procsTxt();
    const rv25e = await reverterLote(db, LOTE, undefined, { agora: FORA });
    const pos25e = await procsTxt();
    const iP1 = 0; const iP2 = 1;   // procsTxt ordena por processos.numero: P1 (999911) vem antes de P2 (999912)
    check('25e. processo EDITADO depois (numero_due outro): fica intacto (número e atualizado_em) e é REPORTADO; o outro é restaurado; a DU-E nossa é apagada',
      rv25e.revertidas.length === 1 && rv25e.avisos.length === 1 && /NÃO tocado/.test(rv25e.avisos[0])
      && pos25e[iP2].numero_due === '26BR0000000997' && pos25e[iP2].at === dep25e[iP2].at
      && pos25e[iP1].numero_due === ant25e[iP1].numero_due && pos25e[iP1].at === ant25e[iP1].at && !(await dueDe(N1)), JSON.stringify({ rv25e, pos25e, ant25e }));
    // outra edição depois (numero_due ainda é o N): numero_due volta, atualizado_em fica como está
    await reset();
    const a25f = await proporOk(); await adotar(a25f.l.id!);
    await db.query(`UPDATE processos SET atualizado_em = now() + interval '2 hours' WHERE id = $1`, [P1]);
    const dep25f = await procsTxt();
    const rv25f = await reverterLote(db, LOTE, undefined, { agora: FORA });
    const pos25f = await procsTxt();
    check('25f. edição posterior que não mexeu no número: numero_due restaurado, atualizado_em PRESERVADO (≠ adotada_em) e reportado',
      rv25f.revertidas.length === 1 && rv25f.avisos.length === 1 && pos25f.every((p: any) => p.numero_due === null)
      && pos25f.find((p: any) => p.id === P1).at === dep25f.find((p: any) => p.id === P1).at, JSON.stringify(rv25f));

    // reversão em lote PARCIAL (--numeros)
    await reset();
    const ant25p = await procsTxt();
    const c25 = await consultaNum([N1, N2], { [N1]: dtoDe(N1, [CH1]), [N2]: dtoDe(N2, [CH2]) });
    for (const l of c25.r.linhas) await adotar(l.id!);
    const rv25p = await reverterLote(db, LOTE, ['26BR000000050-2', '26BR0000000999', 'lixo'], { agora: FORA });
    const ps25p = await procsTxt();
    check('25g. reversão PARCIAL por número (com hífen): só N2 volta; N1 segue ADOTADA com DU-E e número; números sem linha ADOTADA e o formato inválido são "ignorados"',
      rv25p.revertidas.length === 1 && rv25p.revertidas[0].numero === N2 && rv25p.ignoradas.length === 2 && !!(await dueDe(N1)) && !(await dueDe(N2))
      && (await one(`SELECT resultado FROM due_conciliacao WHERE numero_portal = $1 ORDER BY criado_em DESC LIMIT 1`, [N1])).resultado === 'ADOTADA'
      && ps25p.filter((p: any) => p.numero_due === N1).length === 1 && ps25p.filter((p: any) => p.numero_due === null).length === 1, JSON.stringify({ rv25p, ps25p }));
    const rv25q = await reverterLote(db, LOTE, undefined, { agora: FORA });
    check('25h. depois a reversão do lote inteiro leva o que sobrou; os processos voltam ao estado original', rv25q.revertidas.length === 1 && rv25q.revertidas[0].numero === N1 && mesmoEstado(await procsTxt(), ant25p) && !(await dueDe(N1)));

    // janelas reservadas
    await reset();
    const a25j = await proporOk(); await adotar(a25j.l.id!);
    const rej: any[] = [];
    for (const h of ['2026-11-30T08:00:00Z', '2026-11-30T08:59:59Z', '2026-11-30T09:30:00Z', '2026-11-30T09:59:59Z']) { try { await reverterLote(db, LOTE, undefined, { agora: new Date(h) }); rej.push(null); } catch (e: any) { rej.push(e.errorCode); } }
    check('25i. reverter RECUSA nas janelas 08 e 09 UTC (JANELA_RESERVADA) e não toca em nada; a linha segue ADOTADA',
      rej.every((x) => x === 'JANELA_RESERVADA') && (await linha(a25j.l.id!)).resultado === 'ADOTADA' && !!(await dueDe(N1)));
    const fronteira = await import('./due-conciliacao').then((m) => [m.janelaReservada(new Date('2026-11-30T07:59:59Z')), m.janelaReservada(new Date('2026-11-30T10:00:00Z'))]);
    check('25j. fronteiras 07:59:59Z e 10:00:00Z NÃO são janela reservada', fronteira.every((x) => x === false));

    // ── 26. Reversão RASCUNHO ─────────────────────────────────────────────────────────────────────────
    await reset();
    const ant26 = await procsTxt();
    const rasc26 = await criarRascunho([NF1, NF2], [P1, P2]);
    await db.query(`INSERT INTO due_eventos (due_id, evento, motivo, responsavel, data_evento, origem, criado_em) VALUES ($1, 'RASCUNHO_PREEXISTENTE', 'evento anterior à adoção', 'teste', now() - interval '2 days', 'SISTEMA', now() - interval '2 days')`, [rasc26]);
    const estadoDe = async () => one(`SELECT status, numero, ruc, json_retorno, json_consulta, situacao_siscomex, canal, data_registro, data_desembaraco, data_averbacao, ambiente, motivo_rejeicao, atualizado_em::text AS at FROM due WHERE id = $1`, [rasc26]);
    const ant26d = await estadoDe();
    const a26 = await proporOk(); const r26 = await adotar(a26.l.id!);
    const L26 = await linha(a26.l.id!);
    const evAd = (await db.query(`SELECT evento FROM due_eventos WHERE due_id = $1 AND criado_em = $2::timestamptz`, [rasc26, (await one(`SELECT adotada_em::text AS t FROM due_conciliacao WHERE id = $1`, [a26.l.id])).t])).rows;
    check('26a. (pré) adoção no RASCUNHO: mesma linha due com número e eventos criados no instante adotada_em', r26.ok && r26.tipo_adocao === 'RASCUNHO' && (await estadoDe()).numero === N1 && evAd.length >= 2 && evAd.some((e: any) => e.evento === 'ADOTADA_POR_CONCILIACAO'), JSON.stringify(evAd));
    const rv26 = await reverterLote(db, LOTE, undefined, { agora: FORA });
    const dep26d = await estadoDe();
    check('26b. reversão RASCUNHO: a linha due CONTINUA (mesmo id, nunca DELETE) e volta ao estado anterior campo a campo',
      rv26.revertidas.length === 1 && rv26.revertidas[0].tipo === 'RASCUNHO' && !!dep26d && JSON.stringify(dep26d) === JSON.stringify(ant26d), JSON.stringify({ rv26, ant26d, dep26d }).slice(0, 600));
    const evRest = (await db.query(`SELECT evento FROM due_eventos WHERE due_id = $1`, [rasc26])).rows.map((e: any) => e.evento);
    check('26c. eventos com criado_em = adotada_em removidos; o evento ANTERIOR à adoção permanece; due_nfes e vínculo intactos',
      evRest.length === 1 && evRest[0] === 'RASCUNHO_PREEXISTENTE' && (await one(`SELECT count(*)::int AS n FROM due_nfes WHERE due_id = $1`, [rasc26])).n === 2, JSON.stringify(evRest));
    check('26d. numero_due e atualizado_em dos processos restaurados; linha REVERTIDA (due_id preservado, pois a DU-E existe)',
      mesmoEstado(await procsTxt(), ant26) && (await linha(a26.l.id!)).resultado === 'REVERTIDA' && (await linha(a26.l.id!)).due_id === rasc26);
    const rv26b = await reverterLote(db, LOTE, undefined, { agora: FORA });
    check('26e. reverter 2× o RASCUNHO: idempotente — nada reverte de novo, rascunho intacto', rv26b.revertidas.length === 0 && JSON.stringify(await estadoDe()) === JSON.stringify(ant26d) && (await nEv(rasc26)) === 1);
    // rascunho adotado que mudou de número depois: NÃO reverte (recusa) e NADA é desfeito
    await reset();
    const rasc26c = await criarRascunho([NF1, NF2], [P1, P2]);
    const a26c = await proporOk(); await adotar(a26c.l.id!);
    await db.query(`UPDATE due SET numero = '26BR0000000612' WHERE id = $1`, [rasc26c]);
    const rv26c = await reverterLote(db, LOTE, undefined, { agora: FORA });
    check('26f. DU-E adotada que mudou de número depois: reversão RECUSADA com motivo; linha segue ADOTADA; processos e eventos intocados (savepoint desfeito)',
      rv26c.revertidas.length === 0 && rv26c.nao_revertidas.length === 1 && (await linha(a26c.l.id!)).resultado === 'ADOTADA' && (await procsTxt()).every((p: any) => p.numero_due === N1) && (await nEv(rasc26c)) >= 2, JSON.stringify(rv26c));

    // ── 18e. LIMITE persistido vale também no consultar-dues (script real, https bloqueado, só softhamdev) ───────
    await reset();
    const rodar = (args: string[], env: any = {}) => spawnSync('npx', ['tsx', ...args], { cwd: join(__dirname, '..', '..', '..'), env: { ...process.env, ...env }, encoding: 'utf8', shell: true, timeout: 180000 });
    const dueCron = await criarRascunho([NF1], [P1]);
    await db.query(`UPDATE due SET status = 'REGISTRADA', numero = '26BR0000000611', data_registro = now() WHERE id = $1`, [dueCron]);
    const tent = (o: string) => Number((/HARNESS_HTTPS_TENTATIVAS=(\d+)/.exec(o) || [])[1] ?? NaN);
    const ctl = rodar(['src/modules/due/consultar-dues-limite.harness.ts']);
    const hashL = await pessoaHashDoTenant(db);
    await db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, pessoa_hash, bloqueado_ate, chamadas) VALUES ('BOTAO','POR_NUMERO','LIMITE',$1, now() + interval '1 hour', 0)`, [hashL]);
    const cLim = rodar(['src/modules/due/consultar-dues-limite.harness.ts']);
    await db.query(`UPDATE due_conciliacao SET bloqueado_ate = now() - interval '1 minute' WHERE resultado = 'LIMITE' AND pessoa_hash = $1`, [hashL]);
    const exp = rodar(['src/modules/due/consultar-dues-limite.harness.ts']);
    check('18e. consultar-dues: SEM LIMITE o script tenta chamar o Portal (controle positivo ≥ 1 tentativa, https bloqueado); COM LIMITE vigente gravado pela conciliação: 0 tentativas e o aviso aparece; LIMITE vencido volta a tentar',
      tent(ctl.stdout) >= 1 && tent(cLim.stdout) === 0 && /gravado pela conciliação/.test(cLim.stdout) && tent(exp.stdout) >= 1, JSON.stringify({ ctl: tent(ctl.stdout), lim: tent(cLim.stdout), exp: tent(exp.stdout), err: (ctl.stderr || '').slice(0, 300), out: (cLim.stdout || '').slice(-400) }));
    check('18f. nenhuma saída do consultar-dues/arnês traz o Client-Id nem o segredo de teste', ![ctl, cLim, exp].some((x) => /CHAVE-TESTE|segredo-de-teste/.test(x.stdout + x.stderr)));

    // ── script: --ensaio, --adotar, --reverter (Portal injetado) ──────────────────────────────────────
    await reset();
    const dtoMap = { [N1]: dtoDe(N1, [CH1]), [N2]: dtoDe(N2, [CH2]) };
    const pEns = portalFalso({ dtos: dtoMap });
    const antE = await procsTxt();
    const rEns = await ensaioLote(db, 'LOTE-F3B', [N1, N2], { chamarPortal: pEns.fn, sleep: fakeSleep });
    check('S1. --ensaio: 2 GET, intervalo de 9 s ENTRE as chamadas (1 espera), 2 PROPOSTA, contexto de produção; NENHUMA adoção (sem due, processos intocados)',
      rEns.chamadas === 2 && pEns.chamadas.length === 2 && sleeps.length === 1 && sleeps[0] === INTERVALO_LOTE_MS && INTERVALO_LOTE_MS === 9000 && rEns.porResultado.PROPOSTA === 2
      && pEns.ctxs.every((x: any) => x.ambiente === 'producao') && !(await dueDe(N1)) && !(await dueDe(N2)) && mesmoEstado(await procsTxt(), antE), JSON.stringify(rEns));
    // --adotar: 0 Portal
    const pAdo = portalFalso({ dtos: dtoMap });
    const rAdo = await adotarLote(db, 'LOTE-F3B');
    check('S2. --adotar: adota as PROPOSTA do lote (2 ADOTADA), ZERO chamadas ao Portal (https inalcançado), DU-E criadas e números nos processos',
      rAdo.porResultado.ADOTADA === 2 && rAdo.chamadas === 0 && pAdo.chamadas.length === 0 && !!(await dueDe(N1)) && !!(await dueDe(N2)) && (await procsTxt()).every((p: any) => !!p.numero_due), JSON.stringify(rAdo));
    const rAdo2 = await adotarLote(db, 'LOTE-F3B');
    check('S3. --adotar de novo: nada a adotar (idempotente)', Object.keys(rAdo2.porResultado).length === 0 && rAdo2.linhas.length === 0);
    // --reverter pelo script
    const rRev = await reverterLote(db, 'LOTE-F3B', undefined, { agora: FORA });
    check('S4. --reverter do lote desfaz as 2 adoções e devolve os processos ao estado de antes', rRev.revertidas.length === 2 && mesmoEstado(await procsTxt(), antE) && !(await dueDe(N1)) && !(await dueDe(N2)));
    // adoção aborta no 1º problema
    await reset();
    await ensaioLote(db, 'LOTE-F3B2', [N1, N2], { chamarPortal: portalFalso({ dtos: dtoMap }).fn, sleep: fakeSleep });
    await db.query(`UPDATE nfes_saida SET status = 'CANCELADA' WHERE id = $1`, [NF1]);
    const rAb = await adotarLote(db, 'LOTE-F3B2');
    await db.query(`UPDATE nfes_saida SET status = 'AUTORIZADA' WHERE id = $1`, [NF1]);
    check('S5. --adotar ABORTA no primeiro problema (N1 → CONFLITO_NFE) e não tenta o resto; N2 segue PROPOSTA',
      rAb.parado === 'PROBLEMA' && rAb.puladas === 1 && rAb.porResultado.CONFLITO_NFE === 1 && !(await dueDe(N2)) && (await one(`SELECT resultado FROM due_conciliacao WHERE numero_portal = $1 AND lote = 'LOTE-F3B2'`, [N2])).resultado === 'PROPOSTA', JSON.stringify(rAb));
    // --adotar com filtro de números
    await reset();
    await ensaioLote(db, 'LOTE-F3B3', [N1, N2], { chamarPortal: portalFalso({ dtos: dtoMap }).fn, sleep: fakeSleep });
    const rFil = await adotarLote(db, 'LOTE-F3B3', ['26BR000000050-2']);
    check('S6. --adotar --numeros adota SÓ o número pedido', rFil.porResultado.ADOTADA === 1 && !(await dueDe(N1)) && !!(await dueDe(N2)));
    // orçamento por janela de hora (36) descontando o que já foi gasto
    await reset();
    await db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, chamadas, lote, numero_portal) VALUES ('BACKFILL','POR_NUMERO','NAO_ENCONTRADA',$1,'LOTE-F3B4','26BR0000000690')`, [ORCAMENTO_LOTE - 1]);
    const pOrc = portalFalso({ dtos: dtoMap });
    const rOrc = await ensaioLote(db, 'LOTE-F3B4', [N1, N2], { chamarPortal: pOrc.fn, sleep: fakeSleep });
    const rOrc2 = await ensaioLote(db, 'LOTE-F3B4', [N1], { chamarPortal: pOrc.fn, sleep: fakeSleep });
    check('S7. teto de 36 chamadas POR JANELA de hora: com 35 já gastas só 1 sai (a outra fica "não tentada"); com 36 gastas, 0 chamadas',
      ORCAMENTO_LOTE === 36 && rOrc.chamadas === 1 && rOrc.parado === 'ORCAMENTO' && rOrc.puladas === 1 && rOrc2.chamadas === 0 && rOrc2.parado === 'ORCAMENTO' && pOrc.chamadas.length === 1, JSON.stringify([rOrc, rOrc2]));
    // PUCX-ER1001 no lote: para e persiste LIMITE
    await reset();
    const limE = new SiscomexError('[Siscomex 429] PUCX-ER1001 - Foi atingido o limite de 60 acessos por hora', 429, '');
    const pLim = portalFalso({ dtos: dtoMap, falhar: () => limE });
    const rLim = await ensaioLote(db, 'LOTE-F3B5', [N1, N2], { chamarPortal: pLim.fn, sleep: fakeSleep });
    check('S8. PUCX-ER1001 no 1º GET: PARA (1 chamada), N2 não tentada, LIMITE persistido; a execução seguinte faz 0 chamadas', rLim.parado === 'LIMITE' && pLim.chamadas.length === 1 && rLim.puladas === 1
      && (await ensaioLote(db, 'LOTE-F3B5', [N1], { chamarPortal: pLim.fn, sleep: fakeSleep })).chamadas === 0 && pLim.chamadas.length === 1, JSON.stringify(rLim));
    // saída sem chave de 44 dígitos
    await reset();
    const errChave = new SiscomexError(`[Siscomex 500] falha em /due?nota-fiscal=${CH1} mais texto`, 500, '');
    const rEc = await ensaioLote(db, 'LOTE-F3B6', [N1], { chamarPortal: portalFalso({ falhar: () => errChave }).fn, sleep: fakeSleep });
    const saida: string[] = []; imprimirResumo(rEc, (s) => saida.push(s)); imprimirReversao({ lote: 'x', revertidas: [], avisos: [`DU-E ${CH1}`], nao_revertidas: [], ignoradas: [] }, (s) => saida.push(s));
    check('S9. a saída impressa nunca traz chave de NF-e de 44 dígitos (mascarada) nem o Client-Id', rEc.porResultado.ERRO_PORTAL === 1 && saida.length >= 3 && !saida.some((l) => /\d{44}/.test(l) || /CHAVE-TESTE/.test(l)) && saida.some((l) => /\[chave\]/.test(l)), saida.join('|').slice(0, 300));
    // ── F3c: PROPOSTA superada por consulta mais nova + D-14 (mais de 3 não adotáveis) ───────────────────
    const insLinha = (lote: string, numero: string, resultado: string, seg: number) =>
      db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, chamadas, lote, numero_portal, consultado_em) VALUES ('BACKFILL','POR_NUMERO',$1,1,$2,$3, now() + ($4 || ' seconds')::interval)`, [resultado, lote, numero, String(seg)]);
    for (const [rot, nova] of [['C1', 'CANCELADA'], ['C2', 'DIVERGENTE']] as [string, string][]) {
      await reset();
      const antC = await procsTxt();
      const { l: lp } = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
      await db.query(`UPDATE due_conciliacao SET lote = 'LOTE-F3C' WHERE id = $1`, [lp.id!]);
      await insLinha('LOTE-F3C', N1, nova, 2);
      const rLC = await adotarLote(db, 'LOTE-F3C');
      const aposLote = (await linha(lp.id!)).resultado;
      const rDir = await adotarConciliacao(db, lp.id!, 'teste');
      check(`${rot}. PROPOSTA superada por ${nova} mais nova: o lote não adota (última linha não é PROPOSTA); adoção direta recusa, marca EXPIRADA e numero_due fica intocado`,
        !rLC.porResultado.ADOTADA && aposLote === 'PROPOSTA' && !rDir.ok && rDir.resultado === 'EXPIRADA' && (await linha(lp.id!)).resultado === 'EXPIRADA' && !(await dueDe(N1)) && mesmoEstado(await procsTxt(), antC), JSON.stringify([rLC, rDir]));
    }
    await reset();
    const { l: lVelha } = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    await db.query(`UPDATE due_conciliacao SET lote = 'LOTE-F3C', consultado_em = now() - interval '1 hour' WHERE id = $1`, [lVelha.id!]);
    const { l: lNova } = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    await db.query(`UPDATE due_conciliacao SET lote = 'LOTE-F3C' WHERE id = $1`, [lNova.id!]);
    const rC3 = await adotarLote(db, 'LOTE-F3C');
    check('C3. PROPOSTA superada por outra PROPOSTA mais nova: o lote adota só a mais nova; a antiga fica PROPOSTA (não adotada)',
      rC3.porResultado.ADOTADA === 1 && (await linha(lNova.id!)).resultado === 'ADOTADA' && (await linha(lVelha.id!)).resultado === 'PROPOSTA' && !!(await dueDe(N1)), JSON.stringify(rC3));
    await reset();
    const { l: lOk } = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
    await db.query(`UPDATE due_conciliacao SET lote = 'LOTE-F3C' WHERE id = $1`, [lOk.id!]);
    const rC4 = await adotarLote(db, 'LOTE-F3C');
    check('C4. caminho normal: uma PROPOSTA sem consulta mais nova continua sendo adotada', rC4.porResultado.ADOTADA === 1 && !!(await dueDe(N1)) && (await procsTxt()).every((p: any) => p.numero_due === N1), JSON.stringify(rC4));

    // D-14
    const NN = (i: number) => `26BR00000006${String(10 + i).padStart(2, '0')}`;
    const montaLote = async (lote: string, qtd: { CANCELADA?: number; NUMERO_JA_LOCAL?: number; JA_ADOTADA?: number }) => {
      await reset();
      const { l } = await consultaNum([N1], { [N1]: dtoDe(N1, [CH1, CH2]) });
      await db.query(`UPDATE due_conciliacao SET lote = $2 WHERE id = $1`, [l.id!, lote]);
      let k = 0;
      for (const [res, n] of Object.entries(qtd)) for (let i = 0; i < (n || 0); i++) await insLinha(lote, NN(k++), res, 0);
    };
    await montaLote('LOTE-F3C5', { CANCELADA: 4 });
    const rD4 = await adotarLote(db, 'LOTE-F3C5');
    check('D1. lote com 4 não adotáveis: RECUSADO (parado=RECUSADO, mensagem clara), nenhuma adoção', rD4.parado === 'RECUSADO' && !rD4.porResultado.ADOTADA && !(await dueDe(N1)) && rD4.avisos.some((a) => /RECUSADO.*4/.test(a)) && /--forcar-nao-adotaveis/.test(rD4.avisos.join(' ')), JSON.stringify(rD4));
    await montaLote('LOTE-F3C6', { CANCELADA: 3 });
    const rD3 = await adotarLote(db, 'LOTE-F3C6');
    check('D2. lote com 3 não adotáveis: adota a PROPOSTA', rD3.parado === null && rD3.porResultado.ADOTADA === 1 && !!(await dueDe(N1)), JSON.stringify(rD3));
    await montaLote('LOTE-F3C7', { CANCELADA: 4 });
    const rDf = await adotarLote(db, 'LOTE-F3C7', undefined, { forcar: true });
    check('D3. com --forcar-nao-adotaveis o lote de 4 não adotáveis é adotado', rDf.parado === null && rDf.porResultado.ADOTADA === 1 && !!(await dueDe(N1)), JSON.stringify(rDf));
    await montaLote('LOTE-F3C8', { NUMERO_JA_LOCAL: 3, JA_ADOTADA: 3, CANCELADA: 3 });
    const rDj = await adotarLote(db, 'LOTE-F3C8');
    check('D4. NUMERO_JA_LOCAL e JA_ADOTADA não contam como não adotáveis (3 + 3 + 3 CANCELADA ⇒ adota)', rDj.parado === null && rDj.porResultado.ADOTADA === 1 && !!(await dueDe(N1)), JSON.stringify(rDj));
    const ensN = await ensaioLote(db, 'LOTE-F3C9', [NN(0), NN(1), NN(2), NN(3)], { chamarPortal: portalFalso({ dtos: {} }).fn, sleep: fakeSleep });
    check('D5. no fim do --ensaio, mais de 3 não adotáveis gera AVISO e o resumo por resultado', (ensN.porResultado.NAO_ENCONTRADA ?? 0) === 4 && ensN.avisos.some((a) => /AVISO.*4.*não adotáveis/.test(a)), JSON.stringify(ensN));
    check('D6. flag --forcar-nao-adotaveis só vale com --adotar', lerArgumentos(['--tenant', 'x', '--lote', 'L', '--adotar', '--forcar-nao-adotaveis']).forcarNaoAdotaveis === true && (() => { try { lerArgumentos(['--tenant', 'x', '--lote', 'L', '--numeros', 'f', '--ensaio', '--forcar-nao-adotaveis']); return false; } catch { return true; } })());
    await reset();
    // flags e arquivo de números
    const bad = (a: string[]) => { try { lerArgumentos(a); return false; } catch { return true; } };
    check('S10. flags: tenant obrigatório; --ensaio exige --lote e --numeros; modos exclusivos; --lote sem modo e flag desconhecida recusados; rotina = só --tenant',
      bad([]) && bad(['--tenant', 'x', '--ensaio']) && bad(['--tenant', 'x', '--lote', 'L', '--ensaio']) && bad(['--tenant', 'x', '--lote', 'L', '--adotar', '--reverter']) && bad(['--tenant', 'x', '--lote', 'L'])
      && bad(['--tenant', 'x', '--foo']) && bad(['--tenant', 'a b', '--lote', 'L', '--adotar']) && bad(['--tenant', 'x', '--reverter'])
      && lerArgumentos(['--tenant', 'x']).modo === 'ROTINA' && lerArgumentos(['--tenant', 'x', '--lote', 'L', '--numeros', 'f.txt', '--ensaio']).modo === 'ENSAIO'
      && lerArgumentos(['--tenant', 'x', '--lote', 'L', '--reverter', '--numeros', 'f.txt']).modo === 'REVERTER');
    check('S11. arquivo de números: um por linha, normaliza hífen/caixa, ignora vazias e # comentários, sem duplicata', JSON.stringify(numerosDoTexto('26br000000050-1\r\n\n# nota\n26BR0000000501\n26BR0000000502\n')) === JSON.stringify([N1, N2]));
    // o script de verdade (processo): recusa DUE_MOCK; --adotar de lote vazio = 0 Portal
    const sMock = rodar(['scripts/conciliar-dues.ts', '--tenant', TENANT, '--lote', 'LOTE-VAZIO', '--adotar'], { DUE_MOCK: '1' });
    const sOk = rodar(['scripts/conciliar-dues.ts', '--tenant', TENANT, '--lote', 'LOTE-VAZIO', '--adotar']);
    const sRot = rodar(['scripts/conciliar-dues.ts', '--tenant', TENANT]);
    check('S12. script (processo real): DUE_MOCK=1 → recusa (exit 2) sem tocar em nada; --adotar de lote vazio → exit 0 e "chamadas ao Portal: 0"; rotina com conciliacao_modo=DESLIGADA → exit 0, nada feito',
      sMock.status === 2 && /RECUSADO/.test(sMock.stderr) && sOk.status === 0 && /chamadas ao Portal: 0/.test(sOk.stdout) && sRot.status === 0 && /DESLIGADA/.test(sRot.stdout)
      && !/CHAVE-TESTE|segredo-de-teste/.test(sMock.stdout + sMock.stderr + sOk.stdout + sOk.stderr + sRot.stdout + sRot.stderr),
      JSON.stringify({ m: [sMock.status, sMock.stderr.slice(0, 200)], o: [sOk.status, sOk.stdout.slice(-200), sOk.stderr.slice(0, 200)], r: [sRot.status, sRot.stdout.slice(-200), sRot.stderr.slice(0, 200)] }));

    // ── rotina (POR_NOTA, sem lote): DESLIGADA / ENSAIO / AUTOMATICA ──────────────────────────────────────
    await reset();
    await db.query(`UPDATE nfes_saida SET criado_em = now() - interval '2 days' WHERE id = ANY($1::uuid[])`, [fixt.nfes]);   // D+2: dentro da cadência
    // o tenant DEV tem outras NF-e autorizadas (de outros testes): marca-as como "já tentadas" para a rotina só enxergar as nossas
    await db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, chamadas, lote, nfe_saida_id)
      SELECT 'ROTINA','POR_NOTA','NAO_ENCONTRADA',0,'TESTE-F3B-EXCLUI', x.nfe_saida_id FROM (${SQL_NFES_BASE_TESTE}) x WHERE NOT (x.nfe_saida_id = ANY($2::uuid[]))`, ['producao', fixt.nfes]);
    const porNotaMap = { [CH1]: [link(N1)], [CH2]: [link(N1)] };
    const dtosRot = { [N1]: dtoDe(N1, [CH1, CH2]) };
    await db.query(`UPDATE config_due SET conciliacao_modo = 'DESLIGADA' WHERE singleton = true`);
    const pR0 = portalFalso({ porNota: porNotaMap, dtos: dtosRot });
    const rR0 = await rotina(db, { chamarPortal: pR0.fn, sleep: fakeSleep });
    check('R1. rotina com conciliacao_modo=DESLIGADA: 0 chamadas, 0 linhas gravadas', rR0.chamadas === 0 && pR0.chamadas.length === 0 && rR0.aviso_modo === 'DESLIGADA'
      && (await one(`SELECT count(*)::int AS n FROM due_conciliacao WHERE nfe_saida_id = ANY($1::uuid[])`, [fixt.nfes])).n === 0);
    await db.query(`UPDATE config_due SET conciliacao_modo = 'ENSAIO' WHERE singleton = true`);
    sleeps.length = 0;
    const pR1 = portalFalso({ porNota: porNotaMap, dtos: dtosRot });
    const rR1 = await rotina(db, { chamarPortal: pR1.fn, sleep: fakeSleep });
    check('R2. rotina ENSAIO: consulta e REGISTRA (1 PROPOSTA, 2 chamadas: a DU-E cobre as 2 NF-e), intervalo de 5 s, NENHUMA adoção',
      rR1.chamadas === 2 && pR1.chamadas.length === 2 && rR1.porResultado.PROPOSTA === 1 && sleeps.length === 1 && sleeps[0] === INTERVALO_ROTINA_MS && INTERVALO_ROTINA_MS === 5000 && !(await dueDe(N1)), JSON.stringify(rR1));
    const pR2 = portalFalso({ porNota: porNotaMap, dtos: dtosRot });
    const rR2 = await rotina(db, { chamarPortal: pR2.fn, sleep: fakeSleep });
    check('R3. cadência: logo depois (D+2, tentada há minutos) não reconsulta — 0 chamadas', rR2.chamadas === 0 && pR2.chamadas.length === 0);
    await db.query(`DELETE FROM due_conciliacao WHERE nfe_saida_id = ANY($1::uuid[]) OR numero_portal = $2`, [fixt.nfes, N1]);
    await db.query(`UPDATE config_due SET conciliacao_modo = 'AUTOMATICA' WHERE singleton = true`);
    const pR3 = portalFalso({ porNota: porNotaMap, dtos: dtosRot });
    const rR3 = await rotina(db, { chamarPortal: pR3.fn, sleep: fakeSleep });
    check('R4. rotina AUTOMATICA: consulta e ADOTA (DU-E criada, números nos processos)', rR3.porResultado.ADOTADA === 1 && !!(await dueDe(N1)) && (await procsTxt()).every((p: any) => p.numero_due === N1), JSON.stringify(rR3));
    await reset();
    await db.query(`UPDATE nfes_saida SET criado_em = now() - interval '2 days' WHERE id = ANY($1::uuid[])`, [fixt.nfes]);
    const pR4 = portalFalso({ porNota: porNotaMap, dtos: dtosRot, falhar: () => limE });
    const rR4 = await rotina(db, { chamarPortal: pR4.fn, sleep: fakeSleep });
    check('R5. rotina: PUCX-ER1001 PARA no 1º erro (1 chamada), LIMITE persistido', rR4.parado === 'LIMITE' && pR4.chamadas.length === 1 && (await one(`SELECT count(*)::int AS n FROM due_conciliacao WHERE resultado = 'LIMITE' AND pessoa_hash = $1`, [hashL])).n === 1, JSON.stringify(rR4));
    await reset();
    await db.query(`UPDATE nfes_saida SET criado_em = now() - interval '2 days' WHERE id = ANY($1::uuid[])`, [fixt.nfes]);
    await db.query(`INSERT INTO due_conciliacao (origem, modo, resultado, chamadas, nfe_saida_id) VALUES ('ROTINA','POR_NOTA','NAO_ENCONTRADA',$1,$2)`, [ORCAMENTO_ROTINA, NF1]);
    const pR5 = portalFalso({ porNota: porNotaMap, dtos: dtosRot });
    const rR5 = await rotina(db, { chamarPortal: pR5.fn, sleep: fakeSleep });
    check('R6. rotina: teto de 20 chamadas por hora já usado → 0 chamadas (parado=ORCAMENTO)', ORCAMENTO_ROTINA === 20 && rR5.parado === 'ORCAMENTO' && pR5.chamadas.length === 0);
  } finally {
    // restaura o tenant DEV como estava
    try { await reset(); await db.query(`DELETE FROM due_conciliacao WHERE origem = 'ROTINA' AND criado_em >= $1`, [t0]); } catch { /* melhor esforço */ }
    await db.query(`UPDATE config_due SET ambiente = $1, chave_client_id = $2, chave_secret_cifrado = $3, conciliacao_modo = $4 WHERE singleton = true`, [cfg0.ambiente, cfg0.chave_client_id, cfg0.chave_secret_cifrado, cfg0.conciliacao_modo]);
    await pool.end();
  }
  console.log(`\n${verdes} verdes · ${falhas} falha(s)`);
  console.log(falhas ? `${falhas} FALHA(S)` : 'TODOS OS ACEITES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch(async (e) => { console.error('ERRO FATAL:', e); try { await pool.end(); } catch { /* já fechado */ } process.exit(1); });
