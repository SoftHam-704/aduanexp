// Aceite da Fase E (DU-E rotas/controller/estados) — DUE_BLUEPRINT.md §7 Fase E.
// Roda no tenant DEV softhamdev (NUNCA colorado/cosmos) com o cliente mockado:
//   DUE_MOCK=1 npx tsx src/modules/due/due.check.ts
// Semeia um cenário mínimo idempotente (processo + NF-e 7501 AUTORIZADA + itens +
// consumo_entrada) e verifica os 5 aceites chamando os handlers reais.
import { pool, createTenantDB, TenantDB } from '../../config/database';
import { env } from '../../config/env';
import { createDue, registrarDue, consultarDue, getDueXmlPreview, aplicarConsultaDue } from './due.controller';

const TENANT = 'softhamdev';
// Chaves 44 fixas do cenário (fixture — dígitos quaisquer, só formato):
const CHAVE_ENTRADA = '50260611222333000181550010000012341000012345';
const CHAVE_SAIDA = '50260699887766000155550010009999011000099901';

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

async function semear(db: TenantDB): Promise<string> {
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
    const itens = (await c.query(`SELECT id, sequencia FROM itens_processo WHERE processo_id = $1 ORDER BY sequencia`, [proc.id])).rows;
    if (!itens.length) {
      itens.push(await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,1,'DUE-CHK-1','PECA DUE CHECK 1','87089990',10,'UN',100,1000,50) RETURNING id, sequencia`, [proc.id]));
      itens.push(await one(`INSERT INTO itens_processo (processo_id, sequencia, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, peso_liquido) VALUES ($1,2,'DUE-CHK-2','PECA DUE CHECK 2','87089990',5,'UN',100,500,25) RETURNING id, sequencia`, [proc.id]));
    }

    // nota de entrada (remessa do produtor) + itens + consumo EXPORT (10 e 5)
    let ne = await one(`SELECT id FROM notas_entrada WHERE chave = $1`, [CHAVE_ENTRADA]);
    if (!ne) ne = await one(`INSERT INTO notas_entrada (chave, numero, serie, fornecedor_id, data_emissao) VALUES ($1,'1234','1',$2, now()) RETURNING id`, [CHAVE_ENTRADA, forn.id]);
    const neis = (await c.query(`SELECT id, numero_item FROM notas_entrada_itens WHERE nota_entrada_id = $1 ORDER BY numero_item`, [ne.id])).rows;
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
    await c.query(`DELETE FROM due WHERE processo_id = $1`, [proc.id]);
    await c.query(`UPDATE processos SET chave_due = NULL WHERE id = $1`, [proc.id]);
    return proc.id as string;
  });
}

(async () => {
  if (process.env.DUE_MOCK !== '1') { console.error('Rode com DUE_MOCK=1 (o check não toca o Portal).'); process.exit(1); }
  const db = createTenantDB(TENANT);
  const procId = await semear(db);
  console.log(`— cenário semeado no ${TENANT} (processo ${procId})\n`);

  // ── Aceite 1: POST / cria rascunho com filhos corretos vs consumo_entrada ────────
  const r1 = await call(createDue, db, { body: { processo_id: procId } });
  check('1a. POST / → 201 RASCUNHO', r1.statusCode === 201 && r1.body?.data?.status === 'RASCUNHO', `status ${r1.statusCode} ${JSON.stringify(r1.body).slice(0, 300)}`);
  const dueId = r1.body?.data?.id;
  const itens = r1.body?.data?.itens || [];
  const refs = r1.body?.data?.notas_ref || [];
  check('1b. due_itens = 2 (de itens_processo, invoice_line=sequencia)',
    itens.length === 2 && Number(itens[0].invoice_line) === 1 && Number(itens[1].invoice_line) === 2);
  const exportRefs = refs.filter((r: any) => r.tipo === 'EXPORT');
  const remNota = refs.filter((r: any) => r.tipo === 'REMESSA' && !r.due_item_id);
  const remItem = refs.filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id);
  check('1c. notas_ref: 1 EXPORT (chave da 7501) + 1 REMESSA nível-nota + 2 nível-item',
    exportRefs.length === 1 && exportRefs[0].chave === CHAVE_SAIDA && remNota.length === 1
    && remNota[0].chave === CHAVE_ENTRADA && remNota[0].emitente_documento === '11222333000181' && remItem.length === 2,
    JSON.stringify({ exportRefs: exportRefs.length, remNota: remNota.length, remItem: remItem.length }));
  const qts = remItem.map((r: any) => `${r.item_nota}:${Number(r.quantidade)}`).sort().join(',');
  check('1d. nível-item espelha consumo_entrada (numero_item + quantidade)', qts === '1:10,2:5', qts);
  const rXml = await call(getDueXmlPreview, db, { params: { id: dueId } });
  check('1e. GET /:id/xml gera preview com ReferencedInvoiceLine (sem transmitir)',
    rXml.statusCode === 200 && String(rXml.body?.xml || '').includes('<DeclarationNFe>')
    && String(rXml.body?.xml).includes('<ReferencedInvoiceLine>') && !String(rXml.body?.xml).includes('<UCR>'));

  // ── Aceite 2: TRAVA POR AMBIENTE (contrato reescrito em 07/08/2026) ─────────────
  //   validacao → basta a chave do tenant
  //   producao  → tenant + DUE_REGISTRO_HABILITADO no servidor
  // O aceite antigo exigia as duas chaves para qualquer registro; ele passava, e mesmo assim o
  // desenho estava errado — a trava impedia TESTAR, e quem abrisse as duas para testar deixava
  // a produção a um seletor de tela de distância. O teste acompanha o contrato novo.
  const r2 = await call(registrarDue, db, { params: { id: dueId } });
  check('2a. tenant sem registro_habilitado → 409', r2.statusCode === 409 && /desabilitado/i.test(r2.body?.message || ''), `status ${r2.statusCode}: ${r2.body?.message}`);
  const st2a = (await db.query(`SELECT status FROM due WHERE id = $1`, [dueId])).rows[0]?.status;
  check('2b. trava não altera o estado (segue RASCUNHO)', st2a === 'RASCUNHO', st2a);

  // Produção com a chave do servidor fechada → 409, mesmo com o tenant habilitado.
  await db.query(`UPDATE config_due SET registro_habilitado = true, ambiente = 'producao' WHERE singleton = true`);
  const r2c = await call(registrarDue, db, { params: { id: dueId } });
  check('2c. PRODUÇÃO sem a chave do servidor → 409', r2c.statusCode === 409 && /PRODUÇÃO/.test(r2c.body?.message || ''), `status ${r2c.statusCode}: ${r2c.body?.message}`);
  const st2c = (await db.query(`SELECT status FROM due WHERE id = $1`, [dueId])).rows[0]?.status;
  check('2d. produção travada não altera o estado', st2c === 'RASCUNHO', st2c);

  // ── Aceite 3: validação só com a chave do tenant + mock → REGISTRADA ─────────────
  await db.query(`UPDATE config_due SET ambiente = 'validacao' WHERE singleton = true`);
  const r3 = await call(registrarDue, db, { params: { id: dueId } });
  const d3 = (await db.query(`SELECT status, numero, ruc, xml_enviado, json_retorno FROM due WHERE id = $1`, [dueId])).rows[0];
  const esp = (await db.query(`SELECT chave_due FROM processos WHERE id = $1`, [procId])).rows[0];
  check('3a. VALIDAÇÃO só com a chave do tenant (mock) → 200 REGISTRADA', r3.statusCode === 200 && d3?.status === 'REGISTRADA', `status ${r3.statusCode}/${d3?.status}`);
  check('3b. numero/ruc do PucomexReturn gravados', d3?.numero === '26BR0000000001' && !!d3?.ruc, `${d3?.numero}/${d3?.ruc}`);
  check('3c. xml_enviado (SNAPSHOT) não-nulo e é o XML gerado', !!d3?.xml_enviado && String(d3.xml_enviado).includes('<DeclarationNFe>') && !!d3?.json_retorno);
  check('3d. espelho processos.chave_due = nº da DU-E', esp?.chave_due === '26BR0000000001', esp?.chave_due);

  // ── Aceite 4: 2ª DU-E do mesmo processo → barrada pelo índice (23505→409) ────────
  const r4 = await call(createDue, db, { body: { processo_id: procId } });
  check('4. 2º POST / do mesmo processo → 409 (unq_due_processo_viva)', r4.statusCode === 409 && r4.body?.error === 'DUE_ATIVA_EXISTENTE', `status ${r4.statusCode} ${JSON.stringify(r4.body).slice(0, 200)}`);

  // ── Aceite 5: consultar + upsert idempotente de eventos ─────────────────────────
  const r5 = await call(consultarDue, db, { params: { id: dueId } }); // mock devolve PucomexReturn (sem eventos) → 200, json_consulta gravado
  const jc = (await db.query(`SELECT json_consulta FROM due WHERE id = $1`, [dueId])).rows[0]?.json_consulta;
  check('5a. POST /:id/consultar (mock) → 200 e json_consulta gravado', r5.statusCode === 200 && !!jc, `status ${r5.statusCode}`);
  // O mock do cliente devolve sempre PucomexReturn (sem eventosDoHistorico) — a idempotência
  // do upsert é verificada aplicando 2× um payload real de consulta (mesmo caminho de código).
  const payload = {
    situacao: 70, canal: 'verde',
    eventosDoHistorico: [
      { evento: 'REGISTRADA', dataEHoraDoEvento: '2026-07-19T10:00:00Z', responsavel: 'SISCOMEX' },
      { evento: 'AVERBADA_SEM_DIVERGENCIA', dataEHoraDoEvento: '2026-07-19T12:00:00Z', responsavel: 'SISCOMEX' },
    ],
  };
  await aplicarConsultaDue(db, dueId, payload);
  const n1 = Number((await db.query(`SELECT count(*) c FROM due_eventos WHERE due_id = $1 AND origem='CONSULTA'`, [dueId])).rows[0].c);
  await aplicarConsultaDue(db, dueId, payload); // repetição — UNIQUE deve ignorar
  const n2 = Number((await db.query(`SELECT count(*) c FROM due_eventos WHERE due_id = $1 AND origem='CONSULTA'`, [dueId])).rows[0].c);
  const d5 = (await db.query(`SELECT status, situacao_siscomex, canal, data_averbacao FROM due WHERE id = $1`, [dueId])).rows[0];
  check('5b. upsert de eventos: 2 na 1ª aplicação, 2 após repetir (sem duplicar)', n1 === 2 && n2 === 2, `${n1}/${n2}`);
  check('5c. status ← último evento verbatim + situação/canal/data_averbacao', d5?.status === 'AVERBADA_SEM_DIVERGENCIA' && Number(d5?.situacao_siscomex) === 70 && d5?.canal === 'verde' && !!d5?.data_averbacao, JSON.stringify(d5));

  // Restaura a trava do tenant (o fixture continua no softhamdev p/ inspeção)
  await db.query(`UPDATE config_due SET registro_habilitado = false WHERE singleton = true`);
  await pool.end();
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS ACEITES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch(async (e) => { console.error('ERRO FATAL:', e); try { await pool.end(); } catch { /* já fechado */ } process.exit(1); });
