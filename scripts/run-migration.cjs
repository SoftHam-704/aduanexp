/**
 * Runner de migration por tenant. Segue a regra 6 da casa: idempotente, DEV antes de produção.
 *
 * Uso:  node scripts/run-migration.cjs <arquivo.sql> <schema> [--commit]
 *   sem --commit  → roda tudo dentro de transação e dá ROLLBACK (ensaio, não grava)
 *   com --commit  → grava
 *
 * Sempre mede o saldo ANTES e DEPOIS: numa migration aditiva o total tem que ficar IDÊNTICO.
 * Qualquer diferença aborta com rollback — é o critério de saída da Fase 1 do war game.
 */
const path = require('path');
const fs = require('fs');

const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const [, , arquivo, schema, ...flags] = process.argv;
const COMMIT = flags.includes('--commit');
if (!arquivo || !schema) {
  console.error('uso: node scripts/run-migration.cjs <arquivo.sql> <schema> [--commit]');
  process.exit(2);
}
const sql = fs.readFileSync(arquivo, 'utf8');

(async () => {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    ssl: false,
  });
  await c.connect();
  console.log(`banco ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);
  console.log(`schema ${schema} · modo ${COMMIT ? 'COMMIT' : 'ENSAIO (rollback ao final)'}\n`);

  const saldo = async () => {
    const r = await c.query(
      `SELECT count(*)::int AS linhas, COALESCE(SUM(qtd_em_estoque),0)::numeric AS total FROM v_saldo_entrada`);
    return r.rows[0];
  };

  try {
    await c.query(`SET search_path TO "${schema}", public`);
    const antes = await saldo();
    console.log(`saldo ANTES:  ${antes.linhas} linhas · total ${antes.total}`);

    await c.query('BEGIN');
    // Executa STATEMENT A STATEMENT, nunca o arquivo inteiro numa query só.
    // Motivo (descoberto em 17/08/2026): mandar as 13 sentenças num único `query()` e consultar
    // o catálogo logo depois devolvia resultado VAZIO de forma intermitente — o driver resolve a
    // promessa do lote e a consulta seguinte corria junto. Todas as sentenças rodavam, mas a
    // verificação mentia. Relatório de validação que mente é pior que validação nenhuma.
    // Como bônus, erro passa a apontar a sentença exata.
    const stmts = dividirSQL(sql);
    for (const [i, st] of stmts.entries()) {
      try { await c.query(st); }
      catch (e) {
        throw new Error(`sentença ${i + 1}/${stmts.length} falhou: ${e.message}\n  → ${st.slice(0, 120)}`);
      }
    }
    console.log(`statements executados: ${stmts.length}`);

    const depois = await saldo();
    console.log(`saldo DEPOIS: ${depois.linhas} linhas · total ${depois.total}`);

    const mudou = antes.linhas !== depois.linhas || String(antes.total) !== String(depois.total);
    if (mudou) {
      await c.query('ROLLBACK');
      console.error('\n✗ ABORTADO: a migration mexeu no saldo. Migration aditiva não pode mudar nada.');
      process.exit(1);
    }

    // ⚠️ O TESTE NEGATIVO NÃO PODE RODAR AQUI. Descoberto em 17/08/2026, depois de perseguir
    // um resultado que alternava entre certo e vazio a cada execução:
    //   provocar um erro dentro da transação e fazer `ROLLBACK TO SAVEPOINT` faz as consultas
    //   SEGUINTES enxergarem o catálogo ANTERIOR ao DDL — as colunas voltavam de 15 para 10.
    // Ou seja, o teste destruía justamente o que as verificações depois iam conferir, e o
    // relatório mentia conforme a ordem. Pior: em modo --commit, ele desfaria parte da migration
    // ANTES do COMMIT, gravando migration pela metade.
    // Por isso: aqui só VERIFICAÇÃO (leitura). O teste negativo roda em transação própria,
    // depois do COMMIT, na função `provarCheck()`.

    // `information_schema.columns.table_schema` é sql_identifier (domínio sobre `name`);
    // comparar com parâmetro de texto sem cast devolve vazio silenciosamente.
    const cols = await c.query(`
      SELECT column_name::text AS column_name FROM information_schema.columns
       WHERE table_schema::text = $1 AND table_name::text = 'vendas_locais'
         AND column_name::text IN ('finalidade','chave_referenciada','xml_origem','destinatario_snapshot','numero_nfe')
       ORDER BY 1`, [schema]);
    console.log(`colunas novas: ${cols.rows.map((r) => r.column_name).join(', ')}`);

    const num = await c.query(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='NFE_SAIDA_LOCAL'`);
    console.log(`série NFE_SAIDA_LOCAL: próximo nº ${num.rows[0] ? num.rows[0].proximo_numero : '(ausente)'}`);

    const faltam = 5 - cols.rowCount;
    if (faltam > 0) {
      await c.query('ROLLBACK');
      console.error(`\n✗ ABORTADO: ${faltam} coluna(s) esperada(s) não foram criadas.`);
      process.exit(1);
    }

    if (COMMIT) {
      await c.query('COMMIT');
      console.log('\n✓ COMMIT — migration aplicada.');
      // Agora sim, em transação PRÓPRIA: prova que o CHECK recusa devolução sem chave — e
      // recusa PELO MOTIVO CERTO (se a coluna não existisse o INSERT também falharia, e o
      // teste passaria declarando válido um banco onde a migration não pegou).
      await c.query('BEGIN');
      let motivo = '';
      try { await c.query(`INSERT INTO vendas_locais (finalidade) VALUES ('DEVOLUCAO')`); }
      catch (e) { motivo = String(e.constraint || e.message); }
      await c.query('ROLLBACK');
      const ok = motivo.includes('chk_vendas_locais_devolucao_ref');
      console.log(`teste negativo (devolução sem chave): ${ok ? '✓ recusada pelo CHECK certo' : `✗ ${motivo || 'ACEITOU — CHECK não está valendo'}`}`);
      if (!ok) process.exit(1);
    } else {
      await c.query('ROLLBACK');
      console.log('\n✓ ENSAIO OK — nada gravado. Repita com --commit para aplicar.');
      console.log('  (o teste negativo do CHECK só roda em modo --commit: ele precisa das colunas gravadas)');
    }
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch { /* */ }
    console.error('\n✗ ERRO:', e.message);
    process.exit(1);
  } finally { await c.end(); }
})();
module.exports = { dividirSQL };

/**
 * Divide um arquivo SQL em sentenças. Respeita dollar-quoting ($$ … $$, usado pelos blocos DO),
 * literais entre aspas simples e comentários de linha (--). Sem isso, um `;` dentro de um bloco
 * DO partiria a sentença ao meio.
 */
function dividirSQL(texto) {
  const out = [];
  let buf = '', i = 0, dolar = null, aspas = false, comentario = false;
  while (i < texto.length) {
    const ch = texto[i], prox2 = texto.slice(i, i + 2);
    if (comentario) { if (ch === '\n') comentario = false; buf += ch; i++; continue; }
    if (dolar) {
      if (texto.startsWith(dolar, i)) { buf += dolar; i += dolar.length; dolar = null; continue; }
      buf += ch; i++; continue;
    }
    if (aspas) { if (ch === "'") aspas = false; buf += ch; i++; continue; }
    if (prox2 === '--') { comentario = true; buf += ch; i++; continue; }
    if (ch === "'") { aspas = true; buf += ch; i++; continue; }
    const m = texto.slice(i).match(/^\$[A-Za-z_]*\$/);
    if (m) { dolar = m[0]; buf += dolar; i += dolar.length; continue; }
    if (ch === ';') { if (buf.trim()) out.push(buf.trim()); buf = ''; i++; continue; }
    buf += ch; i++;
  }
  if (buf.trim()) out.push(buf.trim());
  // Descarta pedaços que são só comentário (não têm SQL executável).
  return out.filter((s) => s.split('\n').some((l) => l.trim() && !l.trim().startsWith('--')));
}
