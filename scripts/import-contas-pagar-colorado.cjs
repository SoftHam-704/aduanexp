/**
 * ============================================================================
 *  Importa o CONTAS A PAGAR da Colorado (legado tbsExport) → tenant `colorado`.
 *  ---------------------------------------------------------------------------
 *  Fonte: C:\tbsExport\colorado\contas pagar.json  (2.316 lançamentos, ~2026)
 *
 *  DECISÕES DE MODELAGEM (04/08/2026):
 *
 *  1) PLANO DE CONTAS. O legado usa `LAN_GRAU` com dois códigos — mas eles NÃO são
 *     categorias de despesa: a tabela CONTAS mostra `02.01.001 = ÓPERA` e
 *     `02.02.001 = CIMENTÃO`, as duas OPERAÇÕES da empresa (CON_EMPRESA 2 e 1).
 *     Casar por código jogaria 8,5 milhões em "Salários"/"Aluguel" do seed genérico.
 *     → tudo vai para uma conta nova de CUSTO DAS MERCADORIAS, e a separação por
 *       operação vira CENTRO DE CUSTO, que é o que ela sempre foi.
 *
 *  2) PARCELAS. `LAN_DOCTO` vem como `2225641/01`, `2225641/02` — mesmo título,
 *     parcelas diferentes. Agrupa por (fornecedor + documento base) → 1 conta com N
 *     parcelas, reconstruindo a duplicata em vez de despejar linhas soltas.
 *
 *  3) CONTAS JÁ PAGAS (1.714). Marca a parcela como PAGO com data/valor, mas NÃO
 *     gera baixa nem lançamento no Livro Caixa. Gerar 1.714 baixas inventaria um
 *     extrato de caixa que nunca passou por aqui — o histórico do contas a pagar
 *     fica fiel e o caixa começa limpo, do go-live em diante.
 *
 *  4) DATAS IMPOSSÍVEIS. Dois registros têm ano corrompido (`7202`, `0156`). Não se
 *     descarta o título — usa-se a outra data válida do próprio registro e anota-se
 *     em observações. Herdar data impossível quebra relatório; descartar título
 *     esconde dívida.
 *
 *  Uso:  node scripts/import-contas-pagar-colorado.cjs           → simula
 *        node scripts/import-contas-pagar-colorado.cjs --apply   → grava
 * ============================================================================
 */
const path = require('path');
const fs = require('fs');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const ARQUIVO = 'C:\\tbsExport\\colorado\\contas pagar.json';
const SCHEMA = 'colorado';
const APPLY = process.argv.includes('--apply');

const CENTROS = { '02.01.001': { codigo: 'OPERA', descricao: 'ÓPERA' },
                  '02.02.001': { codigo: 'CIMENTAO', descricao: 'CIMENTÃO' } };

const dt = (s) => {
  const m = String(s || '').match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  const [, d, mes, a] = m.map(Number);
  if (a < 2000 || a > 2035 || mes < 1 || mes > 12 || d < 1 || d > 31) return null;
  return `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
const nz = (v) => Number(String(v ?? '0').replace(',', '.')) || 0;
const br = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

(async () => {
  const linhas = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8')).RecordSet;

  // ── agrupa por (fornecedor + documento base) ────────────────────────────────
  const titulos = new Map();
  const avisos = [];
  for (const r of linhas) {
    const doc = String(r.LAN_DOCTO || '').trim();
    const base = doc.includes('/') ? doc.slice(0, doc.lastIndexOf('/')) : doc;
    const parcela = doc.includes('/') ? doc.slice(doc.lastIndexOf('/') + 1) : '1';
    const forn = String(r.LAN_CLIFORNOME || '').trim() || '(sem fornecedor)';
    const chave = forn + '|' + (base || 'S/N');

    let emissao = dt(r.LAN_DATA), venc = dt(r.LAN_VENCIMENTO);
    let nota = null;
    if (!emissao || !venc) {
      nota = `data corrompida no legado (emissão="${r.LAN_DATA}" venc="${r.LAN_VENCIMENTO}")`;
      avisos.push(`lançamento ${r.LAN_LANCTO} · ${forn} · ${nota}`);
      emissao = emissao || venc; venc = venc || emissao;   // usa a válida do próprio registro
    }
    if (!emissao || !venc) { avisos.push(`lançamento ${r.LAN_LANCTO} DESCARTADO — nenhuma data válida`); continue; }

    if (!titulos.has(chave)) titulos.set(chave, { forn, doc: base || 'S/N', grau: r.LAN_GRAU, emissao, parcelas: [], nota });
    const t = titulos.get(chave);
    if (emissao < t.emissao) t.emissao = emissao;
    if (nota && !t.nota) t.nota = nota;
    t.parcelas.push({
      numero: parcela, valor: nz(r.LAN_VALOR), venc,
      pago: nz(r.LAN_VALORPAGO), dataPago: dt(r.LAN_DATAPAGO), lancto: r.LAN_LANCTO,
    });
  }

  const hoje = new Date().toISOString().slice(0, 10);
  let totalGeral = 0, totalPago = 0, nParc = 0;
  for (const t of titulos.values()) {
    t.parcelas.sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
    t.valor = t.parcelas.reduce((s, p) => s + p.valor, 0);
    t.valorPago = t.parcelas.reduce((s, p) => s + p.pago, 0);
    t.status = t.valorPago >= t.valor - 0.01 ? 'PAGO'
             : (t.parcelas.some((p) => p.pago <= 0 && p.venc < hoje) ? 'VENCIDO' : 'ABERTO');
    totalGeral += t.valor; totalPago += t.valorPago; nParc += t.parcelas.length;
  }

  console.log(`\n=== CONTAS A PAGAR — COLORADO ===`);
  console.log(`  linhas no arquivo ... ${linhas.length}`);
  console.log(`  títulos (duplicatas) . ${titulos.size}`);
  console.log(`  parcelas ............. ${nParc}`);
  console.log(`  fornecedores ......... ${new Set([...titulos.values()].map((t) => t.forn)).size}`);
  console.log(`  total ................ R$ ${br(totalGeral)}`);
  console.log(`  já pago .............. R$ ${br(totalPago)}`);
  console.log(`  em aberto ............ R$ ${br(totalGeral - totalPago)}`);
  const porStatus = {};
  for (const t of titulos.values()) porStatus[t.status] = (porStatus[t.status] || 0) + 1;
  console.log(`  por status ...........`, porStatus);
  const porCentro = {};
  for (const t of titulos.values()) { const c = (CENTROS[t.grau] || {}).descricao || '(sem)'; porCentro[c] = (porCentro[c] || 0) + 1; }
  console.log(`  por centro de custo ..`, porCentro);
  if (avisos.length) { console.log(`\n  ⚠ ${avisos.length} aviso(s):`); avisos.forEach((a) => console.log('     ' + a)); }
  console.log('\n  --- amostra ---');
  console.table([...titulos.values()].slice(0, 6).map((t) => ({
    fornecedor: t.forn.slice(0, 30), doc: t.doc, parcelas: t.parcelas.length,
    valor: br(t.valor), status: t.status, centro: (CENTROS[t.grau] || {}).descricao || '—' })));

  if (!APPLY) { console.log('\n>>> SIMULACAO. Nada gravado. Use --apply.\n'); return; }

  const c = new Client({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME, connectionTimeoutMillis: 9000 });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SET LOCAL search_path TO ${SCHEMA}, public`);

    const jaTem = +(await c.query('SELECT count(*) n FROM fin_contas_pagar')).rows[0].n;
    if (jaTem > 0) throw new Error(`fin_contas_pagar já tem ${jaTem} registro(s) — abortado para não duplicar.`);

    // plano de contas: grupo + conta analítica de mercadoria (o seed genérico não tem)
    const pai = (await c.query(
      `INSERT INTO fin_plano_contas (codigo, descricao, tipo, nivel, id_pai, ativo)
       VALUES ('2.6','CUSTO DAS MERCADORIAS','D',2,(SELECT id FROM fin_plano_contas WHERE codigo='2'),true)
       ON CONFLICT DO NOTHING RETURNING id`)).rows[0]
      || (await c.query(`SELECT id FROM fin_plano_contas WHERE codigo='2.6'`)).rows[0];
    const conta = (await c.query(
      `INSERT INTO fin_plano_contas (codigo, descricao, tipo, nivel, id_pai, ativo)
       VALUES ('2.6.01','Fornecedores — mercadoria para exportação','D',3,$1,true)
       ON CONFLICT DO NOTHING RETURNING id`, [pai.id])).rows[0]
      || (await c.query(`SELECT id FROM fin_plano_contas WHERE codigo='2.6.01'`)).rows[0];

    // centros de custo reais (ÓPERA / CIMENTÃO)
    const idCentro = {};
    for (const [grau, cc] of Object.entries(CENTROS)) {
      const r = (await c.query(
        `INSERT INTO fin_centro_custo (codigo, descricao, ativo) VALUES ($1,$2,true)
         ON CONFLICT (codigo) DO UPDATE SET descricao=EXCLUDED.descricao RETURNING id`,
        [cc.codigo, cc.descricao])).rows[0];
      idCentro[grau] = r.id;
    }

    // fornecedores do financeiro — CNPJ vem do cadastro operacional quando o nome bate
    const nomes = [...new Set([...titulos.values()].map((t) => t.forn))];
    const idForn = {};
    for (const nome of nomes) {
      // casa pelo início do nome (o legado trunca em ~50 chars); a coluna é `nome`, não razao_social
      const m = (await c.query(
        `SELECT cnpj FROM fornecedores WHERE upper(nome) LIKE upper($1) || '%' AND cnpj IS NOT NULL LIMIT 1`,
        [nome.slice(0, 25)])).rows[0];
      const r = (await c.query(
        `INSERT INTO fin_fornecedores (tipo_pessoa, cpf_cnpj, nome_razao, ativo)
         VALUES ('J',$1,$2,true) RETURNING id`, [m?.cnpj || null, nome])).rows[0];
      idForn[nome] = r.id;
    }

    let nT = 0, nP = 0;
    for (const t of titulos.values()) {
      const obs = ['importado do legado tbsExport em 04/08/2026', t.nota].filter(Boolean).join(' · ');
      const dataPagto = t.status === 'PAGO'
        ? t.parcelas.map((p) => p.dataPago).filter(Boolean).sort().pop() || null : null;
      const cp = (await c.query(
        `INSERT INTO fin_contas_pagar (descricao, id_fornecedor, numero_documento, valor_total, valor_pago,
                                       data_emissao, data_vencimento, data_pagamento, status,
                                       id_plano_contas, id_centro_custo, observacoes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [`${t.forn} · doc ${t.doc}`, idForn[t.forn], t.doc, t.valor, t.valorPago,
         t.emissao, t.parcelas[0].venc, dataPagto, t.status,
         conta.id, idCentro[t.grau] || null, obs])).rows[0];
      nT++;
      for (let i = 0; i < t.parcelas.length; i++) {
        const p = t.parcelas[i];
        const st = p.pago >= p.valor - 0.01 ? 'PAGO' : (p.venc < hoje ? 'VENCIDO' : 'ABERTO');
        await c.query(
          `INSERT INTO fin_parcelas_pagar (id_conta_pagar, numero_parcela, valor, data_vencimento,
                                           data_pagamento, valor_pago, status, observacoes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [cp.id, i + 1, p.valor, p.venc, p.dataPago, p.pago, st, `legado lançamento ${p.lancto}`]);
        nP++;
      }
    }
    await c.query('COMMIT');
    console.log(`\n>>> GRAVADO: ${nT} títulos · ${nP} parcelas · ${nomes.length} fornecedores`);
    console.log(`    plano de contas 2.6.01 · centros de custo ÓPERA e CIMENTÃO\n`);
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('ERRO (rollback aplicado):', e.message);
    process.exitCode = 1;
  } finally { await c.end(); }
})().catch((e) => { console.error('ERRO:', e.message); process.exit(1); });
