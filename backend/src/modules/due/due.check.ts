import { readFileSync } from 'fs';
import { join } from 'path';
// Aceite da Fase E (DU-E rotas/controller/estados) — DUE_BLUEPRINT.md §7 Fase E.
// Roda no tenant DEV softhamdev (NUNCA colorado/cosmos) com o cliente mockado:
//   DUE_MOCK=1 npx tsx src/modules/due/due.check.ts
// Semeia um cenário mínimo idempotente (processo + NF-e 7501 AUTORIZADA + itens +
// consumo_entrada) e verifica os 5 aceites chamando os handlers reais.
import { pool, createTenantDB, TenantDB } from '../../config/database';
import { ratearPeso } from './due-rateio';
import { env } from '../../config/env';
import { createDue, registrarDue, consultarDue, getDueXmlPreview, aplicarConsultaDue, itensDoPortal, procurarDueNoPortal, consultarDuePorNota, alertasDoPortal, listDue, getDue, crtsElegiveis, conflitoDeViva, espelharNumeroDue, updateDue, retificarDue } from './due.controller';

const TENANT = 'softhamdev';
// Chaves 44 fixas do cenário (fixture — dígitos quaisquer, só formato):
const CHAVE_ENTRADA = '50260611222333000181550010000012341000012345';
const CHAVE_SAIDA = '50260699887766000155550010009999011000099901';
const CHAVE_SAIDA2 = '50260699887766000155550010009999021000099902'; // 2ª NF-e (processo 999902) do mesmo CRT

let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}

function fakeRes() {
  return {
    statusCode: 200, body: null as any,
    status(c: number) { this.statusCode = c; return this; },
    json(b: any) { this.body = b; return this; },
  };
}
async function call(handler: any, db: TenantDB, req: Partial<{ params: any; body: any; query: any }>) {
  const res = fakeRes();
  let err: any = null;
  await handler({ db, params: {}, body: {}, query: {}, ...req } as any, res as any, (e: any) => { err = e; });
  if (err) { // erros lançados vão ao errorHandler → aqui viram resposta equivalente
    res.statusCode = err.status || 500;
    res.body = { success: false, message: err.message };
  }
  return res;
}

async function semear(db: TenantDB): Promise<{ procId: string; proc2Id: string; crtId: string; nfe1: string; nfe2: string }> {
  return db.transaction(async (c) => {
    const one = async (sql: string, args: any[] = []) => (await c.query(sql, args)).rows[0];
    // fornecedor / cliente / memorando / processo (fixture idempotente por chaves naturais)
    let forn = await one(`SELECT id FROM fornecedores WHERE cnpj = '11222333000181'`);
    if (!forn) forn = await one(`INSERT INTO fornecedores (cnpj, nome, uf) VALUES ('11222333000181','DUE CHECK FORNECEDOR LTDA','MS') RETURNING id`);
    let cli = await one(`SELECT id FROM clientes WHERE documento = 'DUE-CHECK-IMP'`);
    if (!cli) cli = await one(`INSERT INTO clientes (tipo, documento, razao_social, pais_id) VALUES ('IMPORTADOR','DUE-CHECK-IMP','DUE CHECK IMPORTADOR SA', 586) RETURNING id`);
    let mem = await one(`SELECT id FROM memorandos WHERE numero = 999901 AND ano = 2026`);
    if (!mem) mem = await one(`INSERT INTO memorandos (numero, ano, referencia, data, fornecedor_id) VALUES (999901, 2026, 'DUECHK/2026', now(), $1) RETURNING id`, [forn.id]);
    const usd = (await one(`SELECT id FROM public.moedas WHERE codigo = 'USD'`))?.id;
    const inc = (await one(`SELECT id FROM public.incoterms WHERE codigo = 'FOB'`))?.id
      ?? (await one(`SELECT id FROM public.incoterms ORDER BY id LIMIT 1`))?.id;
    let proc = await one(`SELECT id FROM processos WHERE memorando_id = $1 AND numero = 999901`, [mem.id]);
    if (!proc) proc = await one(`
      INSERT INTO processos (memorando_id, numero, data, cliente_id, moeda_id, incoterm_id, pais_destino_id, total_produtos, total_nota)
      VALUES ($1, 999901, now(), $2, $3, $4, 586, 1500, 1500) RETURNING id`, [mem.id, cli.id, usd, inc]);

    // itens do processo (2 itens)
    const itens = (await c.query(`/*NO LOAD BALANCE*/ SELECT id, sequencia FROM itens_processo WHERE processo_id = $1 ORDER BY sequencia`, [proc.id])).rows;
    if (!itens.length) {
      itens.push(await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,1,'DUE-CHK-1','PECA DUE CHECK 1','87089990',10,'UN',100,1000,50) RETURNING id, sequencia`, [proc.id]));
      itens.push(await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,2,'DUE-CHK-2','PECA DUE CHECK 2','87089990',5,'UN',100,500,25) RETURNING id, sequencia`, [proc.id]));
    }

    // nota de entrada (remessa do produtor) + itens + consumo EXPORT (10 e 5)
    let ne = await one(`SELECT id FROM notas_entrada WHERE chave = $1`, [CHAVE_ENTRADA]);
    if (!ne) ne = await one(`INSERT INTO notas_entrada (chave, numero, serie, fornecedor_id, data_emissao) VALUES ($1,'1234','1',$2, now()) RETURNING id`, [CHAVE_ENTRADA, forn.id]);
    const neis = (await c.query(`/*NO LOAD BALANCE*/ SELECT id, numero_item FROM notas_entrada_itens WHERE nota_entrada_id = $1 ORDER BY numero_item`, [ne.id])).rows;
    if (!neis.length) {
      neis.push(await one(`INSERT INTO notas_entrada_itens (nota_entrada_id, numero_item, descricao, ncm, quantidade) VALUES ($1,1,'PECA 1','87089990',100) RETURNING id, numero_item`, [ne.id]));
      neis.push(await one(`INSERT INTO notas_entrada_itens (nota_entrada_id, numero_item, descricao, ncm, quantidade) VALUES ($1,2,'PECA 2','87089990',100) RETURNING id, numero_item`, [ne.id]));
    }
    for (let i = 0; i < 2; i++) {
      await c.query(`
        INSERT INTO consumo_entrada (origem, nota_entrada_item_id, item_processo_id, quantidade)
        VALUES ('EXPORT', $1, $2, $3)
        ON CONFLICT (nota_entrada_item_id, item_processo_id) WHERE origem = 'EXPORT' DO NOTHING`,
        [neis[i].id, itens[i].id, i === 0 ? 10 : 5]);
    }

    // NF-e 7501 AUTORIZADA (snapshot mínimo de fixture)
    const nfe = await one(`SELECT id FROM nfes_saida WHERE processo_id = $1 AND tipo='EXPORTACAO' AND status='AUTORIZADA'`, [proc.id]);
    if (!nfe) await c.query(`
      INSERT INTO nfes_saida (processo_id, tipo, status, chave_acesso, numero, acbr_environment)
      VALUES ($1,'EXPORTACAO','AUTORIZADA',$2, 999901, 'homologacao')`, [proc.id, CHAVE_SAIDA]);

    // 2º processo (999902) do MESMO memorando/cliente: 1 item, NF-e 7501 AUTORIZADA própria, consumo da mesma nota de entrada
    let proc2 = await one(`SELECT id FROM processos WHERE memorando_id = $1 AND numero = 999902`, [mem.id]);
    if (!proc2) proc2 = await one(`
      INSERT INTO processos (memorando_id, numero, data, cliente_id, moeda_id, incoterm_id, pais_destino_id, total_produtos, total_nota)
      VALUES ($1, 999902, now(), $2, $3, $4, 586, 800, 800) RETURNING id`, [mem.id, cli.id, usd, inc]);
    let it2 = await one(`SELECT id FROM itens_processo WHERE processo_id = $1 ORDER BY sequencia LIMIT 1`, [proc2.id]);
    if (!it2) it2 = await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,1,'DUE-CHK-3','PECA DUE CHECK 3','87089990',8,'UN',100,800,40) RETURNING id`, [proc2.id]);
    // 2º item com BURACO na sequencia (1 e 3): invoice_line tem de ser 1 e 2 (nItem transmitido), não 1 e 3
    let it3 = await one(`SELECT id FROM itens_processo WHERE processo_id = $1 AND sequencia = 3`, [proc2.id]);
    if (!it3) it3 = await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,3,'DUE-CHK-4','PECA DUE CHECK 4','87089990',2,'UN',100,200,10) RETURNING id`, [proc2.id]);
    await c.query(`
      INSERT INTO consumo_entrada (origem, nota_entrada_item_id, item_processo_id, quantidade)
      VALUES ('EXPORT', $1, $2, 2)
      ON CONFLICT (nota_entrada_item_id, item_processo_id) WHERE origem = 'EXPORT' DO NOTHING`, [neis[1].id, it3.id]);
    await c.query(`
      INSERT INTO consumo_entrada (origem, nota_entrada_item_id, item_processo_id, quantidade)
      VALUES ('EXPORT', $1, $2, 3)
      ON CONFLICT (nota_entrada_item_id, item_processo_id) WHERE origem = 'EXPORT' DO NOTHING`, [neis[0].id, it2.id]);
    const nfe2 = await one(`SELECT id FROM nfes_saida WHERE processo_id = $1 AND tipo='EXPORTACAO' AND status='AUTORIZADA'`, [proc2.id])
      ?? await one(`INSERT INTO nfes_saida (processo_id, tipo, status, chave_acesso, numero, acbr_environment)
                    VALUES ($1,'EXPORTACAO','AUTORIZADA',$2, 999902, 'homologacao') RETURNING id`, [proc2.id, CHAVE_SAIDA2]);
    const nfe1 = await one(`SELECT id FROM nfes_saida WHERE processo_id = $1 AND tipo='EXPORTACAO' AND status='AUTORIZADA'`, [proc.id]);

    // CRT + MIC ligando as 2 NF-e (nfes_saida → mic_nfes_saida → mic → crt) — o agrupamento "por CRT"
    let crt = await one(`SELECT id FROM crt WHERE numero = 'DUECHK-CRT'`);
    if (!crt) crt = await one(`INSERT INTO crt (numero) VALUES ('DUECHK-CRT') RETURNING id`);
    let mic = await one(`SELECT id FROM mic WHERE numero = 'DUECHK-MIC'`);
    if (!mic) mic = await one(`INSERT INTO mic (numero, crt_id) VALUES ('DUECHK-MIC', $1) RETURNING id`, [crt.id]);
    await c.query(`UPDATE mic SET crt_id = $1 WHERE id = $2`, [crt.id, mic.id]);
    for (const n of [nfe1.id, nfe2.id]) {
      await c.query(`INSERT INTO mic_nfes_saida (mic_id, nfe_saida_id) SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM mic_nfes_saida WHERE mic_id = $1 AND nfe_saida_id = $2)`, [mic.id, n]);
    }

    // config_emitente/config_due prontos p/ o XML (só preenche o que estiver vazio)
    const emit = await one(`SELECT id FROM config_emitente WHERE singleton = true`);
    if (!emit) await c.query(`INSERT INTO config_emitente (razao_social, cnpj) VALUES ('DUE CHECK EMITENTE LTDA','00000000000191')`);
    else await c.query(`UPDATE config_emitente SET cnpj = COALESCE(NULLIF(cnpj,''), '00000000000191') WHERE singleton = true`);
    await c.query(`
      UPDATE config_due SET
        urf_despacho = COALESCE(urf_despacho, '0717700'), recinto_despacho = COALESCE(recinto_despacho, '7911101'),
        urf_embarque = COALESCE(urf_embarque, '0717700'), recinto_embarque = COALESCE(recinto_embarque, '7911101'),
        via_transporte_especial = COALESCE(via_transporte_especial, '4001'),
        registro_habilitado = false, atualizado_em = now()
      WHERE singleton = true`);

    // limpa DU-Es de execuções anteriores do check (cascade em itens/refs/eventos)
    await c.query(`DELETE FROM due WHERE processo_id = ANY($1::uuid[]) OR id IN (SELECT due_id FROM due_nfes WHERE processo_id = ANY($1::uuid[]))`, [[proc.id, proc2.id]]);
    await c.query(`UPDATE processos SET chave_due = NULL, numero_due = NULL WHERE id = ANY($1::uuid[])`, [[proc.id, proc2.id]]);
    return { procId: proc.id as string, proc2Id: proc2.id as string, crtId: crt.id as string, nfe1: nfe1.id as string, nfe2: nfe2.id as string };
  });
}

(async () => {
  if (process.env.DUE_MOCK !== '1') { console.error('Rode com DUE_MOCK=1 (o check não toca o Portal).'); process.exit(1); }
  const db = createTenantDB(TENANT);
  const { procId, proc2Id, crtId, nfe1, nfe2 } = await semear(db);
  console.log(`— cenário semeado no ${TENANT} (processos ${procId}, ${proc2Id}; CRT ${crtId})
`);

  // ── Aceite 0: lista de elegíveis AGRUPADA por CRT ────────────────────────────────
  const r0 = await call(crtsElegiveis, db, {});
  const g0 = (r0.body?.data || []).find((g: any) => g.crt_id === crtId);
  check('0. GET /crts-elegiveis agrupa as 2 NF-e do CRT (compatível, 2 processos, país único)',
    r0.statusCode === 200 && g0?.qtd_nfes === 2 && g0.compativel === true && g0.processos.length === 2,
    JSON.stringify(g0 && { ...g0, nfes: undefined }));

  // ── Aceite 0b (B4): NCM do item diferente da NCM da remessa → 422 ER0166, e nada gravado ───────
  await db.query(`UPDATE notas_entrada_itens SET ncm = '11111111' WHERE nota_entrada_id = (SELECT id FROM notas_entrada WHERE chave = $1) AND numero_item = 1`, [CHAVE_ENTRADA]);
  const r0b = await call(createDue, db, { body: { crt_id: crtId } });
  await db.query(`UPDATE notas_entrada_itens SET ncm = '87089990' WHERE nota_entrada_id = (SELECT id FROM notas_entrada WHERE chave = $1) AND numero_item = 1`, [CHAVE_ENTRADA]);
  const n0b = Number((await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) c FROM due WHERE crt_id = $1`, [crtId])).rows[0].c);
  check('0b. NCM item ≠ NCM remessa → 422 (ER0166) e nenhuma DU-E criada', r0b.statusCode === 422 && /ER0166/.test(r0b.body?.message || '') && n0b === 0, `status ${r0b.statusCode} ${r0b.body?.message} n=${n0b}`);

  // ── Aceite 1: POST { crt_id } cria rascunho com N NF-e e filhos corretos ─────────
  const r1 = await call(createDue, db, { body: { crt_id: crtId } });
  check('1a. POST { crt_id } → 201 RASCUNHO', r1.statusCode === 201 && r1.body?.data?.status === 'RASCUNHO', `status ${r1.statusCode} ${JSON.stringify(r1.body).slice(0, 300)}`);
  const dueId = r1.body?.data?.id;
  const itens = r1.body?.data?.itens || [];
  const refs = r1.body?.data?.notas_ref || [];
  const cab = (await db.query(`/*NO LOAD BALANCE*/ SELECT processo_id, nfe_saida_id, crt_id, viva FROM due WHERE id = $1`, [dueId])).rows[0];
  check('1b. due: processo_id/nfe_saida_id NULL (legado), crt_id = CRT, viva', cab?.processo_id === null && cab?.nfe_saida_id === null && cab?.crt_id === crtId && cab?.viva === true, JSON.stringify(cab));
  const dn = (await db.query(`/*NO LOAD BALANCE*/ SELECT nfe_saida_id, processo_id, viva FROM due_nfes WHERE due_id = $1`, [dueId])).rows;
  check('1c. due_nfes: 2 linhas (as 2 NF-e / 2 processos), viva derivada pelo trigger',
    dn.length === 2 && dn.every((r: any) => r.viva === true) && new Set(dn.map((r: any) => r.nfe_saida_id)).size === 2
    && dn.some((r: any) => r.nfe_saida_id === nfe1 && r.processo_id === procId) && dn.some((r: any) => r.nfe_saida_id === nfe2 && r.processo_id === proc2Id));
  check('1d. due_itens = 4, sequencia CONTÍNUA 1..4; invoice_line = nItem TRANSMITIDO (1,2,1,2 — buraco 1,3 do processo 2 vira 1,2); nfe_saida_id por item',
    itens.length === 4 && itens.map((x: any) => x.sequencia).join() === '1,2,3,4' && itens.map((x: any) => x.invoice_line).join() === '1,2,1,2'
    && itens[0].nfe_saida_id === nfe1 && itens[1].nfe_saida_id === nfe1 && itens[2].nfe_saida_id === nfe2 && itens[3].nfe_saida_id === nfe2,
    JSON.stringify(itens.map((x: any) => [x.sequencia, x.invoice_line, x.nfe_saida_id])));
  const exportRefs = refs.filter((r: any) => r.tipo === 'EXPORT');
  const remNota = refs.filter((r: any) => r.tipo === 'REMESSA' && !r.due_item_id);
  const remItem = refs.filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id);
  check('1e. notas_ref: NENHUMA EXPORT; 1 REMESSA nível-nota (dedup da mesma chave) + 4 nível-item',
    exportRefs.length === 0 && remNota.length === 1 && remNota[0].chave === CHAVE_ENTRADA && remNota[0].emitente_documento === '11222333000181' && remItem.length === 4,
    JSON.stringify({ exportRefs: exportRefs.length, remNota: remNota.length, remItem: remItem.length }));
  const qts = remItem.map((r: any) => `${r.item_nota}:${Number(r.quantidade)}`).sort().join(',');
  check('1f. nível-item espelha consumo_entrada de AMBOS os processos (numero_item + quantidade)', qts === '1:10,1:3,2:2,2:5', qts);
  check('1g. resposta traz crt_numero, qtd_nfes=2 e as NF-e', r1.body?.data?.crt_numero === 'DUECHK-CRT' && r1.body?.data?.qtd_nfes === 2 && (r1.body?.data?.nfes || []).length === 2);
  const rXml = await call(getDueXmlPreview, db, { params: { id: dueId } });
  const xmlTxt = String(rXml.body?.xml || '');
  const gs = xmlTxt.match(/<GoodsShipment>[\s\S]*?<\/GoodsShipment>/g) || [];
  const seqsXml = [...xmlTxt.matchAll(/<SequenceNumeric>(\d{4})<\/SequenceNumeric>/g)].map((m) => m[1]).join();
  check('1h. GET /:id/xml: 1 GoodsShipment por NF-e (chave de nfes_saida), sequência contínua 0001..0004, sem UCR',
    rXml.statusCode === 200 && gs.length === 2 && gs[0].includes(CHAVE_SAIDA) && gs[1].includes(CHAVE_SAIDA2)
    && seqsXml === '0001,0002,0003,0004' && xmlTxt.includes('<ReferencedInvoiceLine>') && !xmlTxt.includes('<UCR>'),
    `status ${rXml.statusCode} gs=${gs.length} seqs=${seqsXml} ${rXml.body?.message || ''}`);

  // ── Aceite 1r: rateio do peso por nota (o SQL contra o banco; a regra está em due-rateio.check.ts) ──
  {
    const antes = (await db.query(`/*NO LOAD BALANCE*/ SELECT id, peso_liquido FROM due_itens WHERE due_id = $1`, [dueId])).rows;
    const payloadAntes = (await db.query(`/*NO LOAD BALANCE*/ SELECT payload FROM nfes_saida WHERE id = $1`, [nfe1])).rows[0]?.payload ?? null;
    await db.query(`UPDATE nfes_saida SET payload = $2::jsonb WHERE id = $1`, [nfe1, JSON.stringify({ infNFe: { transp: { vol: [{ pesoL: 90 }] } } })]);
    await db.query(`UPDATE nfes_saida SET payload = payload WHERE id = $1`, [nfe2]);
    await db.query(`INSERT INTO processo_volumes (processo_id, peso_liquido) SELECT $1, 50 WHERE NOT EXISTS (SELECT 1 FROM processo_volumes WHERE processo_id = $1)`, [proc2Id]);
    const rr = await call(ratearPeso, db, { params: { id: dueId } });
    const dep = (await db.query(`/*NO LOAD BALANCE*/ SELECT nfe_saida_id, SUM(peso_liquido)::float AS s FROM due_itens WHERE due_id = $1 GROUP BY 1`, [dueId])).rows;
    check('1r. ratear-peso: soma de cada nota = pesoL do payload (ou peso do processo sem payload)',
      rr.statusCode === 200 && dep.find((x: any) => x.nfe_saida_id === nfe1)?.s === 90 && dep.find((x: any) => x.nfe_saida_id === nfe2)?.s > 0,
      `status ${rr.statusCode} ${rr.body?.message || ''} ${JSON.stringify(dep)}`);
    await db.query(`UPDATE nfes_saida SET payload = $2::jsonb WHERE id = $1`, [nfe1, payloadAntes ? JSON.stringify(payloadAntes) : null]);
    for (const x of antes) await db.query(`UPDATE due_itens SET peso_liquido = $2 WHERE id = $1`, [x.id, x.peso_liquido]);
  }

  // ── Aceite 1s: DU-E criada antes do CRT (due.crt_id NULL) mostra o CRT da cadeia NF-e → MIC → CRT ──
  {
    await db.query(`UPDATE due SET crt_id = NULL WHERE id = $1`, [dueId]);
    const l = (await call(listDue, db, {})).body?.data?.find((x: any) => x.id === dueId);
    const g = (await call(getDue, db, { params: { id: dueId } })).body?.data;
    const e = (await call(crtsElegiveis, db, {})).body?.data?.find((x: any) => x.crt_id === crtId);
    check('1s. sem crt_id gravado: lista, tela e elegíveis mostram o CRT dos MICs',
      l?.crt_numero === 'DUECHK-CRT' && l.crt_id === crtId && g?.crt_numero === 'DUECHK-CRT' && e?.dues_vivas?.some((v: any) => v.id === dueId),
      JSON.stringify({ l: l?.crt_numero, g: g?.crt_numero, e: e?.dues_vivas }));
    await db.query(`UPDATE due SET crt_id = $2 WHERE id = $1`, [dueId, crtId]);
  }

  // ── Aceite 2: TRAVA POR AMBIENTE (contrato reescrito em 07/08/2026) ─────────────
  //   validacao → basta a chave do tenant
  //   producao  → tenant + DUE_REGISTRO_HABILITADO no servidor
  // O aceite antigo exigia as duas chaves para qualquer registro; ele passava, e mesmo assim o
  // desenho estava errado — a trava impedia TESTAR, e quem abrisse as duas para testar deixava
  // a produção a um seletor de tela de distância. O teste acompanha o contrato novo.
  const r2 = await call(registrarDue, db, { params: { id: dueId } });
  check('2a. tenant sem registro_habilitado → 409', r2.statusCode === 409 && /desabilitado/i.test(r2.body?.message || ''), `status ${r2.statusCode}: ${r2.body?.message}`);
  const st2a = (await db.query(`/*NO LOAD BALANCE*/ SELECT status FROM due WHERE id = $1`, [dueId])).rows[0]?.status;
  check('2b. trava não altera o estado (segue RASCUNHO)', st2a === 'RASCUNHO', st2a);

  // ── Aceite 1b: validações do montarXmlInput (transação DESFEITA — o rascunho não é alterado) ──
  class Desfaz extends Error {}
  async function emTx(mut: (c: any) => Promise<void>) {
    let r: any = null;
    await db.transaction(async (c) => {
      await mut(c);
      const wrap: any = { query: (t: string, p?: any[]) => c.query(t, p), transaction: () => { throw new Error('n/a'); } };
      r = await call(getDueXmlPreview, wrap, { params: { id: dueId } });
      throw new Desfaz();
    }).catch((e: any) => { if (!(e instanceof Desfaz)) throw e; });
    return r;
  }
  const rEr = await emTx(async (c) => { await c.query(`UPDATE due_itens SET quantidade_estatistica = 1 WHERE due_id = $1 AND sequencia = 1`, [dueId]); });
  check('1i. ER0365: soma das remessas (10) > qtd estatística editada (1) → 422 antes de transmitir', rEr.statusCode === 422 && /ER0365/.test(rEr.body?.message || ''), `status ${rEr.statusCode} ${rEr.body?.message}`);
  const rInd = await emTx(async (c) => { await c.query(`DELETE FROM due_notas_ref WHERE due_id = $1 AND due_item_id IN (SELECT id FROM due_itens WHERE due_id = $1 AND nfe_saida_id = $2)`, [dueId, nfe2]); });
  check('1j. INDIRETA sem nenhuma remessa na nota (rascunho antigo) → 422 claro no montarXmlInput', rInd.statusCode === 422 && /INDIRETA/.test(rInd.body?.message || ''), `status ${rInd.statusCode} ${rInd.body?.message}`);

  // A1 — o portão usa o ambiente DA DU-E (o mesmo da transmissão), não só o da config:
  // config em PRODUÇÃO com DU-E criada em VALIDAÇÃO → recusa (AMBIENTE_DIVERGENTE), nada transmite.
  await db.query(`UPDATE config_due SET registro_habilitado = true, ambiente = 'producao' WHERE singleton = true`);
  const r2e = await call(registrarDue, db, { params: { id: dueId } });
  check('2c. config PRODUÇÃO + DU-E de VALIDAÇÃO → 409 AMBIENTE_DIVERGENTE', r2e.statusCode === 409 && r2e.body?.error === 'AMBIENTE_DIVERGENTE' && /criada para VALIDAÇÃO/.test(r2e.body?.message || ''), `status ${r2e.statusCode}: ${r2e.body?.message}`);
  // DU-E de PRODUÇÃO com config em VALIDAÇÃO (a brecha): também recusa
  await db.query(`UPDATE config_due SET ambiente = 'validacao' WHERE singleton = true`);
  await db.query(`UPDATE due SET ambiente = 'producao' WHERE id = $1`, [dueId]);
  const r2f = await call(registrarDue, db, { params: { id: dueId } });
  check('2c2. DU-E de PRODUÇÃO + config em VALIDAÇÃO → 409 (não passa só com a chave do tenant)', r2f.statusCode === 409 && r2f.body?.error === 'AMBIENTE_DIVERGENTE', `status ${r2f.statusCode}: ${r2f.body?.message}`);
  // Ambos em PRODUÇÃO, sem a chave do servidor → 409 REGISTRO_TRAVADO
  await db.query(`UPDATE config_due SET ambiente = 'producao' WHERE singleton = true`);
  const r2c = await call(registrarDue, db, { params: { id: dueId } });
  check('2c3. PRODUÇÃO (DU-E e config) sem a chave do servidor → 409 REGISTRO_TRAVADO', r2c.statusCode === 409 && r2c.body?.error === 'REGISTRO_TRAVADO' && /PRODUÇÃO/.test(r2c.body?.message || ''), `status ${r2c.statusCode}: ${r2c.body?.message}`);
  const st2c = (await db.query(`/*NO LOAD BALANCE*/ SELECT status FROM due WHERE id = $1`, [dueId])).rows[0]?.status;
  check('2d. portões não alteram o estado (segue RASCUNHO)', st2c === 'RASCUNHO', st2c);
  await db.query(`UPDATE due SET ambiente = 'validacao' WHERE id = $1`, [dueId]);

  // ── Aceite 3: validação só com a chave do tenant + mock → REGISTRADA ─────────────
  await db.query(`UPDATE config_due SET ambiente = 'validacao' WHERE singleton = true`);
  const r3 = await call(registrarDue, db, { params: { id: dueId } });
  const d3 = (await db.query(`/*NO LOAD BALANCE*/ SELECT status, numero, ruc, xml_enviado, json_retorno FROM due WHERE id = $1`, [dueId])).rows[0];
  const esp = (await db.query(`/*NO LOAD BALANCE*/ SELECT string_agg(numero_due, ',') AS nd, count(chave_due) AS chaves FROM processos WHERE id = ANY($1::uuid[])`, [[procId, proc2Id]])).rows[0];
  check('3a. VALIDAÇÃO só com a chave do tenant (mock) → 200 REGISTRADA', r3.statusCode === 200 && d3?.status === 'REGISTRADA', `status ${r3.statusCode}/${d3?.status}`);
  check('3b. numero/ruc do PucomexReturn gravados', d3?.numero === '26BR0000000001' && !!d3?.ruc, `${d3?.numero}/${d3?.ruc}`);
  check('3c. xml_enviado (SNAPSHOT) não-nulo e é o XML gerado', !!d3?.xml_enviado && String(d3.xml_enviado).includes('<DeclarationNFe>') && !!d3?.json_retorno);
  check('3d. em VALIDAÇÃO o número NÃO é espelhado nos processos (nem numero_due nem chave_due)', !esp?.nd && Number(esp?.chaves) === 0, JSON.stringify(esp));
  // Espelho em PRODUÇÃO (função usada por registrar/consultar/informar): número → numero_due de TODOS os processos; chave_due intacta.
  await espelharNumeroDue(db, dueId, '26BR0000000001');
  const esp2 = (await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) FILTER (WHERE numero_due = '26BR0000000001') AS nd, count(chave_due) AS chaves FROM processos WHERE id = ANY($1::uuid[])`, [[procId, proc2Id]])).rows[0];
  check('3e. espelharNumeroDue grava numero_due nos 2 processos da DU-E e NÃO toca chave_due', Number(esp2?.nd) === 2 && Number(esp2?.chaves) === 0, JSON.stringify(esp2));
  await db.query(`UPDATE processos SET numero_due = NULL WHERE id = ANY($1::uuid[])`, [[procId, proc2Id]]);

  // ── Aceite 4: 2ª DU-E com a MESMA NF-e/processo → 409 (pré-checagem + índice único de due_nfes) ───
  const r4 = await call(createDue, db, { body: { processo_id: procId } });
  check('4a. POST { processo_id } de processo já em DU-E viva → 409 "A NF-e X já está na DU-E Y"',
    r4.statusCode === 409 && r4.body?.error === 'DUE_ATIVA_EXISTENTE' && /A NF-e 999901 .* já está na DU-E/.test(r4.body?.message || ''), `status ${r4.statusCode} ${JSON.stringify(r4.body).slice(0, 250)}`);
  const r4b = await call(createDue, db, { body: { nfe_saida_ids: [nfe2] } });
  check('4b. POST { nfe_saida_ids } com NF-e já em DU-E viva → 409', r4b.statusCode === 409 && r4b.body?.error === 'DUE_ATIVA_EXISTENTE', `status ${r4b.statusCode} ${JSON.stringify(r4b.body).slice(0, 200)}`);
  const r4c = await call(createDue, db, { body: { crt_id: crtId } });
  check('4c. POST { crt_id } sem NF-e livre (todas em DU-E viva) → 409', r4c.statusCode === 409 && r4c.body?.error === 'DUE_ATIVA_EXISTENTE', `status ${r4c.statusCode} ${JSON.stringify(r4c.body).slice(0, 200)}`);
  // Corrida simulada: ignora a pré-checagem e deixa o ÍNDICE decidir (unq_due_nfes_nfe_viva → 23505 → mensagem em português)
  try {
    await db.transaction(async (c) => {
      const d2 = (await c.query(`INSERT INTO due (status, ambiente) VALUES ('RASCUNHO','validacao') RETURNING id`)).rows[0].id;
      await c.query(`INSERT INTO due_nfes (due_id, nfe_saida_id, processo_id) VALUES ($1,$2,$3)`, [d2, nfe1, procId]);
    });
    check('4d. índice único parcial barra a NF-e em 2ª DU-E viva (23505)', false, 'INSERT passou — índice ausente?');
  } catch (e: any) {
    check('4d. índice único parcial barra a NF-e em 2ª DU-E viva (23505 unq_due_nfes_nfe_viva) com mensagem PT', e?.code === '23505' && e?.constraint === 'unq_due_nfes_nfe_viva' && /A NF-e 999901/.test(await conflitoDeViva(db, e) || ''), `${e?.code} ${e?.constraint}`);
  }

  // ── Aceite 4i: unicidade POR AMBIENTE — mesma NF-e em validação E produção é permitido; 2 no mesmo ambiente = 409 ───
  await db.query(`UPDATE config_due SET ambiente = 'producao' WHERE singleton = true`);
  const rP1 = await call(createDue, db, { body: { crt_id: crtId } });
  check('4i. mesma NF-e em DU-E de PRODUÇÃO com a de VALIDAÇÃO viva → permitido (201, ambiente producao)', rP1.statusCode === 201 && rP1.body?.data?.ambiente === 'producao', `status ${rP1.statusCode} ${JSON.stringify(rP1.body).slice(0, 200)}`);
  const rP2 = await call(createDue, db, { body: { processo_id: procId } });
  const idP = String(rP1.body?.data?.id || '').slice(0, 8);
  check('4j. 2ª DU-E de PRODUÇÃO com a mesma NF-e → 409 citando a DU-E de PRODUÇÃO (não a de validação)', rP2.statusCode === 409 && rP2.body?.message?.includes(idP) && !rP2.body.message.includes(String(dueId).slice(0, 8)), `status ${rP2.statusCode} ${rP2.body?.message}`);
  const rEleg = await call(crtsElegiveis, db, {});
  const gP = (rEleg.body?.data || []).find((g: any) => g.crt_id === crtId);
  check('4k. elegíveis em PRODUÇÃO: CRT sem notas livres e com a DU-E viva de produção', gP?.qtd_nfes === 0 && gP.dues_vivas?.length === 1 && gP.dues_vivas[0].id === rP1.body?.data?.id, JSON.stringify(gP && { ...gP, nfes: undefined }));
  await db.query(`UPDATE config_due SET ambiente = 'validacao' WHERE singleton = true`);
  if (rP1.body?.data?.id) await db.query(`DELETE FROM due WHERE id = $1`, [rP1.body.data.id]);

  // ── Aceite 4e: DU-E LEGADA (modelo 1 processo = 1 NF-e) continua listando e abrindo ─────────────
  const rl = await call(listDue, db, {});
  const novaNaLista = (rl.body?.data || []).find((x: any) => x.id === dueId);
  check('4e. GET / lista a DU-E nova com CRT e qtd_nfes=2 (processos "999901, 999902")', rl.statusCode === 200 && novaNaLista?.crt_numero === 'DUECHK-CRT' && novaNaLista?.qtd_nfes === 2 && novaNaLista?.processo === '999901, 999902', JSON.stringify(novaNaLista));
  const legada = (await db.query(`/*NO LOAD BALANCE*/ SELECT id FROM due WHERE processo_id IS NOT NULL AND id <> $1 ORDER BY criado_em LIMIT 1`, [dueId])).rows[0];
  if (legada) {
    const noLista = (rl.body?.data || []).find((x: any) => x.id === legada.id);
    check('4f. DU-E legada aparece na lista (processo, qtd_nfes>=1)', !!noLista && noLista.processo && noLista.qtd_nfes >= 1, JSON.stringify(noLista));
    const rg = await call(getDue, db, { params: { id: legada.id } });
    check('4g. DU-E legada abre (nfes preenchidas por due_nfes)', rg.statusCode === 200 && (rg.body?.data?.nfes || []).length >= 1 && !!rg.body?.data?.processo, `status ${rg.statusCode}`);
    // Fallback: sem linhas em due_nfes (simulado numa transação que é DESFEITA) a DU-E legada continua abrindo/listando
    class Desfaz extends Error {}
    let fb: any = null;
    await db.transaction(async (c) => {
      await c.query(`DELETE FROM due_nfes WHERE due_id = $1`, [legada.id]);
      const wrap: any = { query: (t: string, p?: any[]) => c.query(t, p), transaction: () => { throw new Error('n/a'); } };
      const g = await call(getDue, wrap, { params: { id: legada.id } });
      const l = await call(listDue, wrap, {});
      fb = { get: g, lista: (l.body?.data || []).find((x: any) => x.id === legada.id) };
      throw new Desfaz();
    }).catch((e: any) => { if (!(e instanceof Desfaz)) throw e; });
    check('4h. FALLBACK legado: sem due_nfes, getDue/listDue usam d.processo_id (nfes=1, qtd_nfes=1)',
      fb?.get?.statusCode === 200 && fb.get.body.data.nfes.length === 1 && fb.get.body.data.nfes[0].processo_id && fb.lista?.qtd_nfes === 1 && !!fb.lista?.processo, JSON.stringify(fb?.lista));
  } else console.log('(sem DU-E legada no tenant — 4f/4g/4h puladas)');

  // ── Aceite 5: consultar + upsert idempotente de eventos ─────────────────────────
  const r5 = await call(consultarDue, db, { params: { id: dueId } }); // mock devolve PucomexReturn (sem eventos) → 200, json_consulta gravado
  const jc = (await db.query(`/*NO LOAD BALANCE*/ SELECT json_consulta FROM due WHERE id = $1`, [dueId])).rows[0]?.json_consulta;
  check('5a. POST /:id/consultar (mock) → 200 e json_consulta gravado', r5.statusCode === 200 && !!jc, `status ${r5.statusCode}`);
  // O mock do cliente devolve sempre PucomexReturn (sem eventosDoHistorico) — a idempotência
  // do upsert é verificada aplicando 2× um payload de consulta. Desde 26/11/2026 o payload é a FORMA REAL
  // do Portal (DU-E averbada em produção, identificadores trocados): situação textual, canal "VERDE",
  // eventos com nome humano e as datas oficiais no DTO.
  const payload = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'due-consulta-averbada.json'), 'utf8'));
  await aplicarConsultaDue(db, dueId, payload);
  const n1 = Number((await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) c FROM due_eventos WHERE due_id = $1 AND origem='CONSULTA'`, [dueId])).rows[0].c);
  await aplicarConsultaDue(db, dueId, payload); // repetição — UNIQUE deve ignorar
  const n2 = Number((await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) c FROM due_eventos WHERE due_id = $1 AND origem='CONSULTA'`, [dueId])).rows[0].c);
  const d5 = (await db.query(`/*NO LOAD BALANCE*/ SELECT status, canal, data_desembaraco, data_averbacao FROM due WHERE id = $1`, [dueId])).rows[0];
  const nEv = payload.eventosDoHistorico.length;
  check(`5b. upsert de eventos reais: ${nEv} na 1ª aplicação, ${nEv} após repetir (sem duplicar)`, n1 === nEv && n2 === nEv, `${n1}/${n2}`);
  check('5c. status ← situação textual; canal VERDE gravado', d5?.status === 'AVERBADA_SEM_DIVERGENCIA' && d5?.canal === 'VERDE', JSON.stringify(d5));
  check('5d. data de DESEMBARAÇO = dataDoDesembaraco do Portal (antes ficava nula)',
    !!d5?.data_desembaraco && new Date(d5.data_desembaraco).getTime() === Date.parse('2026-11-19T16:06:17.000-03:00'), String(d5?.data_desembaraco));
  check('5e. data de AVERBAÇÃO = dataDaAverbacao do Portal (não a do último evento)',
    !!d5?.data_averbacao && new Date(d5.data_averbacao).getTime() === Date.parse('2026-11-19T16:34:33.000-03:00'), String(d5?.data_averbacao));

  // 26/11/2026 — itens COMO REGISTRADOS NO PORTAL (DU-E registrada fora): ordem, peso, valor e ligação com a NF-e local.
  const ip = itensDoPortal(payload, [{ nfe_saida_id: 'nfe-local-1', chave_acesso: '50000000000000000000550010000000011000000011' }]);
  check('5f. itensDoPortal: 2 itens em ordem, peso/valor do Portal e NF-e ligada pela chave',
    !!ip && ip.length === 2 && ip[0].sequencia === 1 && ip[0].peso_liquido === 35.1108 && ip[1].valor_local_embarque === 639.05
      && ip[0].nfe_saida_id === 'nfe-local-1' && ip[0].ncm === '73083000' && ip[0].descricao_complementar === 'JANELA DE TESTE A', JSON.stringify(ip));
  check('5g. itensDoPortal: consulta sem itens → null (tela usa os itens locais)', itensDoPortal({ itens: [] }, []) === null && itensDoPortal(null, []) === null);

  check('5h. alertasDoPortal: DU-E real averbada sem alerta → []; os 3 sinais viram texto, mais grave primeiro',
    alertasDoPortal(payload).length === 0 && alertasDoPortal(null).length === 0
    && alertasDoPortal({ exigenciaAtiva: true, bloqueio: true, impedidoDeEmbarque: true }).map((x) => x.codigo).join() === 'IMPEDIDO_EMBARQUE,BLOQUEIO,EXIGENCIA');
  {
    const rL = await call(listDue, db, {});
    const linha = (rL.body?.data || []).find((x: any) => x.id === dueId);
    check('5i. listDue traz os 3 sinais (falsos na DU-E de teste)', linha && linha.alerta_exigencia === false && linha.alerta_bloqueio === false && linha.alerta_impedido === false, JSON.stringify(linha && { e: linha.alerta_exigencia, b: linha.alerta_bloqueio, i: linha.alerta_impedido }));
  }

  // ── Aceite 6: retificação (25/11/2026) — editar DU-E registrada fica PENDENTE até o envio com motivo ──
  const snapAntes = (await db.query(`/*NO LOAD BALANCE*/ SELECT xml_enviado FROM due WHERE id = $1`, [dueId])).rows[0]?.xml_enviado;
  const itemR = (await db.query(`/*NO LOAD BALANCE*/ SELECT id, peso_liquido FROM due_itens WHERE due_id = $1 ORDER BY sequencia LIMIT 1`, [dueId])).rows[0];
  const nAlt = async () => Number((await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) c FROM due_eventos WHERE due_id = $1 AND evento = 'ALTERACAO_PARA_RETIFICACAO'`, [dueId])).rows[0].c);
  const r6z = await call(updateDue, db, { params: { id: dueId }, body: { itens: [{ id: itemR.id, peso_liquido: itemR.peso_liquido }] } });
  check('6a0. Salvar SEM mudança não abre pendência (nenhum evento de alteração)', r6z.statusCode === 200 && r6z.body?.data?.retificacao?.pendente === false && (await nAlt()) === 0, `status ${r6z.statusCode} alt=${await nAlt()}`);
  const r6a = await call(updateDue, db, { params: { id: dueId }, body: { itens: [{ id: itemR.id, peso_liquido: '123.4567' }] } });
  check('6a. DU-E registrada aceita edição para retificação e marca PENDENTE', r6a.statusCode === 200 && r6a.body?.data?.retificacao?.pendente === true && (await nAlt()) === 1,
    `status ${r6a.statusCode} ${JSON.stringify(r6a.body?.data?.retificacao ?? r6a.body)}`);
  await call(updateDue, db, { params: { id: dueId }, body: { itens: [{ id: itemR.id, peso_liquido: '123.4568' }] } });
  check('6b. 2ª edição antes do envio NÃO duplica o evento de alteração', (await nAlt()) === 1, String(await nAlt()));
  const r6c = await call(retificarDue, db, { params: { id: dueId }, body: { motivo: 'ajuste' } });
  check('6c. motivo curto/genérico → 400 MOTIVO_INVALIDO', r6c.statusCode === 400 && r6c.body?.error === 'MOTIVO_INVALIDO', `status ${r6c.statusCode}`);
  await db.query(`UPDATE config_due SET registro_habilitado = false WHERE singleton = true`);
  const r6d = await call(retificarDue, db, { params: { id: dueId }, body: { motivo: 'Correção do peso líquido do item 0001 conforme romaneio' } });
  check('6d. retificação sem a chave do tenant → 409 REGISTRO_TRAVADO (mesma trava do registro)', r6d.statusCode === 409 && r6d.body?.error === 'REGISTRO_TRAVADO', `status ${r6d.statusCode}: ${r6d.body?.message}`);
  await db.query(`UPDATE config_due SET registro_habilitado = true WHERE singleton = true`);
  const r6e = await call(retificarDue, db, { params: { id: dueId }, body: { motivo: 'Correção do peso líquido do item 0001 conforme romaneio' } });
  const evE = (await db.query(`/*NO LOAD BALANCE*/ SELECT motivo, informacoes_adicionais, payload FROM due_eventos WHERE due_id = $1 AND evento = 'RETIFICACAO_ENVIADA' ORDER BY data_evento DESC LIMIT 1`, [dueId])).rows[0];
  const xmlRet = String(evE?.payload?.xml_enviado || '').replace(/\n\s*/g, '');
  check('6e. VALIDAÇÃO só com a chave do tenant (mock) → 200 e evento RETIFICACAO_ENVIADA com o motivo', r6e.statusCode === 200 && /romaneio/.test(evE?.informacoes_adicionais || ''), `status ${r6e.statusCode}: ${r6e.body?.message}`);
  check('6f. XML da retificação leva DEF (motivo) + UCR (RUC) e o peso NOVO', /<StatementTypeCode>DEF<\/StatementTypeCode>/.test(xmlRet) && /<UCR><TraderAssignedReferenceID>/.test(xmlRet) && /123\.4568/.test(xmlRet), xmlRet.slice(0, 200));
  const d6 = (await db.query(`/*NO LOAD BALANCE*/ SELECT xml_enviado FROM due WHERE id = $1`, [dueId])).rows[0];
  const rG6 = await call(getDue, db, { params: { id: dueId } });
  check('6g. após o envio: pendência fechada e snapshot do REGISTRO intocado', rG6.body?.data?.retificacao?.pendente === false && d6?.xml_enviado === snapAntes, JSON.stringify(rG6.body?.data?.retificacao));
  await call(updateDue, db, { params: { id: dueId }, body: { itens: [{ id: itemR.id, peso_liquido: itemR.peso_liquido }] } });
  const rG6b = await call(getDue, db, { params: { id: dueId } });
  check('6h. nova edição depois do envio reabre a pendência', rG6b.body?.data?.retificacao?.pendente === true && (await nAlt()) === 2, JSON.stringify(rG6b.body?.data?.retificacao));
  // DU-E registrada FORA do AduanExp (informada; sem xml_enviado): não edita nem retifica — sobrescreveria o despachante.
  await db.query(`UPDATE due SET xml_enviado = NULL WHERE id = $1`, [dueId]);
  const r6k = await call(updateDue, db, { params: { id: dueId }, body: { itens: [{ id: itemR.id, peso_liquido: '1.0000' }] } });
  const r6l = await call(retificarDue, db, { params: { id: dueId }, body: { motivo: 'Correção do peso líquido do item 0001 conforme romaneio' } });
  const rG6k = await call(getDue, db, { params: { id: dueId } });
  check('6j. DU-E registrada fora do AduanExp: não edita, não retifica e a tela não oferece Retificar', r6k.statusCode === 409 && r6l.statusCode === 409 && r6l.body?.error === 'NAO_RETIFICAVEL' && rG6k.body?.data?.retificacao?.pode === false,
    `${r6k.statusCode}/${r6l.statusCode}/${rG6k.body?.data?.retificacao?.pode}`);
  // Mas a que SAIU DAQUI, ficou em dúvida e o operador confirmou o número (resolver-duvida) é nossa: pode retificar.
  await db.query(`INSERT INTO due_eventos (due_id, evento, data_evento, origem) VALUES ($1, 'RESOLUCAO_DUVIDA_REGISTRADA', now(), 'SISTEMA')`, [dueId]);
  const rG6j2 = await call(getDue, db, { params: { id: dueId } });
  check('6j2. sem XML guardado mas transmitida daqui (resolução de dúvida) → pode retificar', rG6j2.body?.data?.retificacao?.pode === true, JSON.stringify(rG6j2.body?.data?.retificacao));
  await db.query(`DELETE FROM due_eventos WHERE due_id = $1 AND evento = 'RESOLUCAO_DUVIDA_REGISTRADA'`, [dueId]);
  await db.query(`UPDATE due SET xml_enviado = $2 WHERE id = $1`, [dueId, snapAntes]);
  const stOrig = (await db.query(`/*NO LOAD BALANCE*/ SELECT status FROM due WHERE id = $1`, [dueId])).rows[0].status;
  await db.query(`UPDATE due SET status = 'CANCELADA_PELO_EXPORTADOR' WHERE id = $1`, [dueId]);
  const r6i = await call(updateDue, db, { params: { id: dueId }, body: { itens: [] } });
  const r6j = await call(retificarDue, db, { params: { id: dueId }, body: { motivo: 'Correção do peso líquido do item 0001 conforme romaneio' } });
  check('6i. DU-E cancelada: não edita nem retifica (409)', r6i.statusCode === 409 && r6j.statusCode === 409 && r6j.body?.error === 'NAO_RETIFICAVEL', `${r6i.statusCode}/${r6j.statusCode}`);
  await db.query(`UPDATE due SET status = $2 WHERE id = $1`, [dueId, stOrig]);

  // ── Aceite 7: LPCO por NCM (25/11/2026) — grava, rejeita NCM de fora, entra no XML e é idempotente ──
  {
    const st7 = (await db.query(`/*NO LOAD BALANCE*/ SELECT status FROM due WHERE id = $1`, [dueId])).rows[0].status;
    await db.query(`UPDATE due SET status = 'RASCUNHO' WHERE id = $1`, [dueId]);
    const ncm7 = String((await db.query(`/*NO LOAD BALANCE*/ SELECT trim(ncm) AS ncm FROM due_itens WHERE due_id = $1 AND ncm IS NOT NULL ORDER BY sequencia LIMIT 1`, [dueId])).rows[0]?.ncm || '');
    const rL1 = await call(updateDue, db, { params: { id: dueId }, body: { lpcos: [{ ncm: ncm7, numero: ' e1800000067 ' }, { ncm: ncm7, numero: 'E1700000028' }] } });
    const gravados = (await db.query(`/*NO LOAD BALANCE*/ SELECT numero FROM due_lpco WHERE due_id = $1 ORDER BY numero`, [dueId])).rows.map((x: any) => x.numero).join(',');
    check('7a. LPCO gravado por NCM (maiúsculas, trim)', rL1.statusCode === 200 && gravados === 'E1700000028,E1800000067', `${rL1.statusCode} ${gravados}`);
    const rL2 = await call(updateDue, db, { params: { id: dueId }, body: { lpcos: [{ ncm: '99999999', numero: 'E1800000067' }] } });
    check('7b. LPCO de NCM que não está na DU-E → 422', rL2.statusCode === 422, String(rL2.statusCode));
    const rL3 = await call(updateDue, db, { params: { id: dueId }, body: { lpcos: [{ ncm: ncm7, numero: 'LPCO COM ESPACO' }] } });
    check('7c. número de LPCO inválido → 422', rL3.statusCode === 422, String(rL3.statusCode));
    const rXml7 = await call(getDueXmlPreview, db, { params: { id: dueId } });
    const xml7 = String(rXml7.body?.data?.xml ?? rXml7.body?.xml ?? rXml7.body ?? '');
    check('7d. XML leva AdditionalDocument LPCO nos itens da NCM', /<CategoryCode>LPCO<\/CategoryCode>\s*<ID>E1800000067<\/ID>/.test(xml7), xml7.slice(0, 120));
    const rD = await call(getDue, db, { params: { id: dueId } });
    check('7e. getDue devolve os LPCO', (rD.body?.data?.lpcos || []).length === 2, JSON.stringify(rD.body?.data?.lpcos));
    await call(updateDue, db, { params: { id: dueId }, body: { lpcos: [] } });
    const resto = Number((await db.query(`/*NO LOAD BALANCE*/ SELECT count(*) c FROM due_lpco WHERE due_id = $1`, [dueId])).rows[0].c);
    check('7f. conjunto vazio remove os LPCO', resto === 0, String(resto));
    await db.query(`UPDATE due SET status = $2 WHERE id = $1`, [dueId, st7]);
  }

  // ── Aceite 8: "Procurar no Portal" (26/11/2026, plano 3.1) — Portal SIMULADO; cada cenário numa transação desfeita ──
  {
    class Desfaz8 extends Error {}
    const NUM = '26BR0000000099';
    const itemDe = (chave: string, n: number) => ({ numero: n, pesoLiquidoTotal: 10 * n, valorDaMercadoriaNoLocalDeEmbarque: 100 * n,
      ncm: { codigo: '87089990' }, itemDaNotaFiscalDeExportacao: { numeroDoItem: n, notaFiscal: { chaveDeAcesso: chave, numeroDoDocumento: n } } });
    const dtoOk = { situacao: 'DESEMBARACADA', canal: 'VERDE', ruc: '6BR000000000000000000000000000PROC',
      dataDoDesembaraco: '2026-11-26T10:00:00.000-0300',
      eventosDoHistorico: [{ evento: 'Registro', dataEHoraDoEvento: '2026-11-26T08:15:00.000-0300', responsavel: '***000000**' },
                           { evento: 'Desembaraço', dataEHoraDoEvento: '2026-11-26T10:00:01.000-0300', responsavel: 'Automático' }],
      itens: [itemDe(CHAVE_SAIDA, 1), itemDe(CHAVE_SAIDA, 2), itemDe(CHAVE_SAIDA2, 3), itemDe(CHAVE_SAIDA2, 4)] };
    const portal = (links: any, dto: any) => {
      const chamadas: string[] = [];
      const fn = async (_m: 'GET', path: string) => {
        chamadas.push(path);
        if (path.includes('nota-fiscal=')) return links === 204 ? { status: 204, json: null } : { status: 200, json: links };
        return { status: 200, json: dto };
      };
      return { fn, chamadas };
    };
    const link = (n: string) => ({ href: `https://portalunico.siscomex.gov.br/due/api/ext/due/numero-da-due/${n}`, rel: 'self', method: 'GET' });
    async function cenario(nome: string, links: any, dto: any, depois?: (c: any, r: any, chamadas: string[]) => Promise<void>) {
      await db.transaction(async (c: any) => {
        const wrap: any = { query: (t: string, p?: any[]) => c.query(t, p), transaction: (fn: any) => fn(c) };
        await c.query(`UPDATE due SET numero = NULL, ruc = NULL, status = 'RASCUNHO', json_retorno = NULL WHERE id = $1`, [dueId]);
        const pt = portal(links, dto);
        let r: any = null; let err: any = null;
        try { r = await procurarDueNoPortal(wrap, dueId, pt.fn as any); } catch (e) { err = e; }
        if (depois) await depois(wrap, r ?? err, pt.chamadas);
        throw new Desfaz8();
      }).catch((e: any) => { if (!(e instanceof Desfaz8)) { check(`8. ${nome} — erro inesperado`, false, String(e?.message || e)); } });
    }
    const numeroAgora = async (q: any) => (await q.query(`/*NO LOAD BALANCE*/ SELECT numero, status FROM due WHERE id = $1`, [dueId])).rows[0];

    await cenario('nenhuma', 204, null, async (q, r, ch) => {
      const row = await numeroAgora(q);
      check('8a. Portal sem DU-E para a NF-e → nao_encontrada, 1 chamada, nada gravado', r?.resultado === 'nao_encontrada' && ch.length === 1 && !row.numero && row.status === 'RASCUNHO', JSON.stringify(r));
    });
    await cenario('várias', [link(NUM), link('26BR0000000088')], dtoOk, async (q, r, ch) => {
      check('8b. duas DU-E com a mesma NF-e → varias, NÃO consulta nem grava', r?.resultado === 'varias' && r.numeros.length === 2 && ch.length === 1 && !(await numeroAgora(q)).numero, JSON.stringify(r));
    });
    await cenario('divergente', [link(NUM)], { ...dtoOk, itens: [itemDe(CHAVE_SAIDA, 1)] }, async (q, r) => {
      check('8c. DU-E do Portal só com 1 das 2 NF-e → divergente (aponta a que falta) e nada gravado',
        r?.resultado === 'divergente' && r.so_aqui.length === 1 && r.so_aqui[0] === CHAVE_SAIDA2 && !(await numeroAgora(q)).numero, JSON.stringify(r));
    });
    await cenario('cancelada', [link(NUM)], { ...dtoOk, situacao: 'CANCELADA_PELO_EXPORTADOR' }, async (q, r) => {
      check('8d. DU-E cancelada no Portal → cancelada e nada gravado', r?.resultado === 'cancelada' && !(await numeroAgora(q)).numero, JSON.stringify(r));
    });
    await cenario('adotada', [link(NUM)], dtoOk, async (q, r, ch) => {
      const row = (await q.query(`/*NO LOAD BALANCE*/ SELECT numero, status, ruc, canal, data_registro, data_desembaraco, json_retorno->>'origem' AS origem FROM due WHERE id = $1`, [dueId])).rows[0];
      const det = await call(getDue, q, { params: { id: dueId } });
      check('8e. NF-e batem → adotada: número, RUC, status do Portal, origem DESCOBERTA_NO_PORTAL, 2 chamadas',
        r?.resultado === 'adotada' && row.numero === NUM && row.ruc === dtoOk.ruc && row.status === 'DESEMBARACADA' && row.origem === 'DESCOBERTA_NO_PORTAL' && ch.length === 2, JSON.stringify({ r, row, ch }));
      check('8f. data de registro = evento "Registro" do Portal; desembaraço = data oficial',
        new Date(row.data_registro).getTime() === Date.parse('2026-11-26T08:15:00.000-03:00') && new Date(row.data_desembaraco).getTime() === Date.parse('2026-11-26T10:00:00.000-03:00'), JSON.stringify(row));
      check('8g. DU-E adotada NÃO conta como transmitida daqui e mostra os itens do Portal',
        det.body?.data?.transmitida_aqui === false && (det.body?.data?.itens_portal || []).length === 4, JSON.stringify({ t: det.body?.data?.transmitida_aqui, n: (det.body?.data?.itens_portal || []).length }));
    });
    // Revisão 26/11/2026 (A8): formato inesperado NÃO vira "não encontrada"; número com hífen é aceito.
    await cenario('objeto em vez de lista', { links: [link(NUM)] }, dtoOk, async (q, r, ch) => {
      check('8i. busca devolve objeto (não lista) → nao_reconhecida/busca, 1 chamada, nada gravado',
        r?.resultado === 'nao_reconhecida' && r.etapa === 'busca' && ch.length === 1 && !(await numeroAgora(q)).numero, JSON.stringify(r));
    });
    await cenario('link sem número', [{ href: 'https://portalunico.siscomex.gov.br/due/api/ext/due/xyz', rel: 'self' }], dtoOk, async (q, r) => {
      check('8j. link sem número reconhecível → nao_reconhecida (não "não encontrada")', r?.resultado === 'nao_reconhecida' && r.etapa === 'busca', JSON.stringify(r));
    });
    await cenario('número com hífen', [{ href: 'https://portalunico.siscomex.gov.br/due/api/ext/due/numero-da-due/26BR000000009-9', rel: 'self' }], dtoOk, async (q, r) => {
      check('8k. href com hífen antes do DV (26BR000000009-9) → acha 26BR0000000099 e adota', r?.resultado === 'adotada' && r.numero === NUM, JSON.stringify(r));
    });
    await cenario('consulta vazia', [link(NUM)], {}, async (q, r) => {
      check('8l. 2ª consulta sem itens → nao_reconhecida/consulta (não "divergente")', r?.resultado === 'nao_reconhecida' && r.etapa === 'consulta' && !(await numeroAgora(q)).numero, JSON.stringify(r));
    });

    await db.transaction(async (c: any) => {
      const wrap: any = { query: (t: string, p?: any[]) => c.query(t, p), transaction: (fn: any) => fn(c) };
      await c.query(`UPDATE due SET numero = '26BR0000000077', status = 'REGISTRADA' WHERE id = $1`, [dueId]);
      let err: any = null;
      try { await procurarDueNoPortal(wrap, dueId, portal([link(NUM)], dtoOk).fn as any); } catch (e) { err = e; }
      check('8h. DU-E que já tem número → 409, sem chamar o Portal', err?.status === 409, String(err?.message));
      throw new Desfaz8();
    }).catch((e: any) => { if (!(e instanceof Desfaz8)) check('8h. erro inesperado', false, String(e?.message || e)); });

    // ── 8m (F1 do war game 30/11/2026): `consultarDuePorNota` é PURA — nenhum SQL de escrita (espião em pool.query/connect) ──
    {
      const escritas: string[] = [];
      const reEscrita = /^\s*(UPDATE|INSERT|DELETE|CREATE|ALTER|DROP|TRUNCATE)\b/i;
      const espiaQ = (orig: any) => function (this: any, t: any, ...r: any[]) { const sql = String(t?.text ?? t); if (reEscrita.test(sql)) escritas.push(sql.slice(0, 60)); return orig.call(this, t, ...r); };
      const origPoolQuery = (pool as any).query, origConnect = (pool as any).connect;
      (pool as any).query = espiaQ(origPoolQuery);
      (pool as any).connect = async function (...a: any[]) { const cl = await origConnect.apply(this, a); const oq = cl.query; cl.query = espiaQ(oq).bind(cl); return cl; };
      const ctxFalso: any = {};
      const rodar = async (links: any, dto: any, chaves = [CHAVE_SAIDA, CHAVE_SAIDA2]) => {
        const pt = portal(links, dto);
        return { r: await consultarDuePorNota(ctxFalso, chaves, pt.fn as any), ch: pt.chamadas };
      };
      try {
        const m1 = await rodar(204, null);
        const m2 = await rodar({ links: [link(NUM)] }, dtoOk);
        const m3 = await rodar([link(NUM), link('26BR0000000088')], dtoOk);
        const m4 = await rodar([link(NUM)], { ...dtoOk, situacao: 'CANCELADA_PELO_EXPORTADOR' });
        const m5 = await rodar([link(NUM)], { ...dtoOk, itens: [itemDe(CHAVE_SAIDA, 1)] });
        const m6 = await rodar([link(NUM)], dtoOk);
        check('8m. consultarDuePorNota (pura) dá o mesmo veredito dos cenários 8a-8d/8i e o caso exato',
          m1.r.resultado === 'nao_encontrada' && (m1.r as any).nota === CHAVE_SAIDA && m1.ch.length === 1 &&
          m2.r.resultado === 'nao_reconhecida' && (m2.r as any).etapa === 'busca' &&
          m3.r.resultado === 'varias' && (m3.r as any).numeros.length === 2 && m3.ch.length === 1 &&
          m4.r.resultado === 'cancelada' && (m4.r as any).numero === NUM &&
          m5.r.resultado === 'divergente' && (m5.r as any).so_aqui[0] === CHAVE_SAIDA2 &&
          m6.r.resultado === 'achada' && (m6.r as any).numero === NUM && m6.ch.length === 2,
          JSON.stringify([m1.r, m2.r, m3.r, m4.r, m5.r, m6.r]).slice(0, 400));
      } finally { (pool as any).query = origPoolQuery; (pool as any).connect = origConnect; }
      check('8n. consultarDuePorNota não emitiu nenhum UPDATE/INSERT/DELETE/CREATE/ALTER', escritas.length === 0, escritas.join(' | '));
    }
  }

  // Restaura a trava do tenant (o fixture continua no softhamdev p/ inspeção)
  await db.query(`UPDATE config_due SET registro_habilitado = false WHERE singleton = true`);
  await pool.end();
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS ACEITES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch(async (e) => { console.error('ERRO FATAL:', e); try { await pool.end(); } catch { /* já fechado */ } process.exit(1); });
