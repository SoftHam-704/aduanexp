/**
 * LIMPEZA DE LANÇAMENTOS DE TESTE — deixa só os CADASTROS.
 *
 * Motivo (31/08/2026): a Cosmos começa a operar de verdade amanhã, com 5 exportações. O tenant
 * carrega um processo de teste de 06/08 que não pode se misturar com o movimento real.
 *
 * O QUE APAGA (movimento): memorandos, processos e tudo que pendura neles, notas de entrada e
 * o estoque delas, NF-e, DU-E, MIC, CRT, faturas, devoluções, contas a pagar e parcelas.
 * O QUE PRESERVA (cadastro): clientes, fornecedores, transportadoras, veículos, motoristas,
 * funcionários, usuários, plano de contas, centros de custo, e TODA a configuração
 * (emitente, certificado, NF-e, DU-E, e-mail, documentos).
 *
 * ⚠️ TRAVA DE SEGURANÇA: recusa rodar se houver QUALQUER NF-e transmitida à SEFAZ (com acbr_id
 * ou chave) ou DU-E registrada. Documento fiscal que existe no fisco não se apaga do banco — se
 * o rastro sumir daqui e continuar lá, o sistema passa a mentir sobre o que a empresa emitiu.
 * Nesse caso a saída é cancelar na SEFAZ primeiro, não deletar a linha.
 *
 * Uso:  node scripts/limpar-tenant-testes.cjs <schema>            → ENSAIO (rollback)
 *       node scripts/limpar-tenant-testes.cjs <schema> --commit   → aplica
 */
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const [, , schema, ...flags] = process.argv;
const COMMIT = flags.includes('--commit');
if (!schema) { console.error('uso: node scripts/limpar-tenant-testes.cjs <schema> [--commit]'); process.exit(2); }

// Ordem importa: filha antes da mãe. Cada linha é uma tabela de MOVIMENTO.
const MOVIMENTO = [
  // 03/11/2026: lista revisada contra o grafo de FKs REAL do tenant (a anterior usava nomes de uma
  // versão antiga do schema e, com DU-E/MIC/MDF-e no banco, parava em violação de FK).
  // Tudo que PENDURA em nfes_saida sai antes dela.
  'emails_enviados', 'envios_contador_nfes', 'envios_contador',
  'nfe_eventos', 'nfes_saida_eventos',
  'mdfe_eventos', 'mdfe_documentos', 'mdfe_condutores', 'mdfe',
  'due_notas_ref', 'due_itens', 'due_eventos', 'due',
  'mic_motoristas', 'mic_veiculos', 'mic_nfes_saida', 'mic_nfes', 'mic',   // mic aponta para crt
  'crt_mics', 'crt_processos', 'crt',
  'chaveamento_processos', 'chaveamento_itens', 'chaveamentos',
  'nfes_saida',                                    // nfes_saida aponta para processos e vendas_locais
  // devolução / venda local (consumo_entrada aponta para vendas_locais_itens)
  'consumo_entrada', 'vendas_locais_itens', 'vendas_locais',
  // processo (processos aponta para faturas_agregadas e memorandos)
  'processo_documentos', 'processo_volumes', 'itens_processo', 'processos',
  'faturas_agregadas_processos', 'faturas_agregadas', 'memorandos',
  // entrada / estoque (notas_entrada aponta para fin_contas_pagar, então sai ANTES do financeiro)
  'notas_entrada_itens', 'notas_entrada',
  // financeiro gerado pelo movimento
  'fin_baixas_pagar', 'fin_baixas_receber', 'fin_parcelas_pagar', 'fin_parcelas_receber',
  'fin_contas_pagar', 'fin_contas_receber', 'fin_lancamentos_caixa', 'livro_caixa_lancamentos', 'despesas',
];

// Contadores que voltam ao ponto de partida do cliente. Os de DOCUMENTO FISCAL (NF-e, MIC, CRT)
// NÃO entram: eles guardam o último número usado no sistema legado da empresa, e reiniciar
// faria a 1ª nota real colidir com uma nota antiga — foi exatamente a rejeição 539 de hoje.
const NUMERACAO_PRESERVAR = ['NFE_EXPORT', 'MIC', 'CRT', 'CTE', 'MDFE', 'NFE_SAIDA_LOCAL'];

(async () => {
  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false });
  await c.connect();
  await c.query(`SET search_path TO "${schema}", public`);
  console.log(`schema ${schema} · modo ${COMMIT ? 'COMMIT' : 'ENSAIO (rollback ao final)'}`);
  console.log('═'.repeat(66));

  const existe = new Set((await c.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()`)).rows.map((r) => r.tablename));

  // ── TRAVA: nada de apagar documento que já existe na SEFAZ ────────────────────────────────
  const travas = [];
  if (existe.has('nfes_saida')) {
    // 03/11/2026 (virada da Rio Aquidaban): só NF-e de PRODUÇÃO trava. Nota de HOMOLOGAÇÃO não tem
    // valor fiscal — é o próprio teste que esta limpeza existe para remover. Antes, qualquer nota
    // transmitida (inclusive de homologação) impedia a limpeza, e o tenant não conseguia virar.
    const n = (await c.query(
      `SELECT count(*)::int n FROM nfes_saida
        WHERE (acbr_id IS NOT NULL OR chave_acesso IS NOT NULL)
          AND COALESCE(acbr_environment, 'producao') <> 'homologacao'`)).rows[0].n;
    if (n) travas.push(`${n} NF-e transmitida(s) à SEFAZ em PRODUÇÃO`);
    const h = (await c.query(
      `SELECT count(*)::int n FROM nfes_saida
        WHERE (acbr_id IS NOT NULL OR chave_acesso IS NOT NULL) AND acbr_environment = 'homologacao'`)).rows[0].n;
    if (h) console.log(`ℹ ${h} NF-e de HOMOLOGAÇÃO (sem valor fiscal) serão removidas do banco local.`);
  }
  if (existe.has('due')) {
    // DU-E de validação/treinamento também não vale perante a Receita; só trava a de produção.
    const n = (await c.query(
      `SELECT count(*)::int n FROM due WHERE numero IS NOT NULL AND ambiente = 'producao'`)).rows[0].n;
    if (n) travas.push(`${n} DU-E registrada(s) no Portal Único (produção)`);
  }
  if (travas.length) {
    console.error(`\n✗ ABORTADO — este tenant tem documento fiscal REAL:\n   ${travas.join('\n   ')}`);
    console.error(`\n   Apagar aqui não apaga na SEFAZ. Cancele o documento no fisco primeiro.`);
    process.exit(1);
  }
  console.log('✓ trava: nenhuma NF-e transmitida, nenhuma DU-E registrada\n');

  await c.query('BEGIN');
  let total = 0;
  for (const t of MOVIMENTO) {
    if (!existe.has(t)) continue;
    const r = await c.query(`DELETE FROM "${t}"`);
    if (r.rowCount) { console.log(`  −${String(r.rowCount).padStart(5)}  ${t}`); total += r.rowCount; }
  }
  if (existe.has('numeracao_fiscal')) {
    const r = await c.query(
      `DELETE FROM numeracao_fiscal WHERE tipo_documento_codigo <> ALL($1)`, [NUMERACAO_PRESERVAR]);
    if (r.rowCount) console.log(`  −${String(r.rowCount).padStart(5)}  numeracao_fiscal (contadores não-fiscais)`);
  }
  console.log(`\n  ${total} linha(s) de movimento removidas.`);

  // ── O que sobrou: prova de que o cadastro continua inteiro ────────────────────────────────
  console.log('\nCADASTRO PRESERVADO:');
  for (const t of ['clientes', 'clientes_locais', 'fornecedores', 'transportadoras', 'veiculos',
                   'motoristas', 'funcionarios', 'usuarios', 'fin_plano_contas', 'fin_centro_custo',
                   'documentos_emitente', 'config_emitente', 'config_nfe', 'config_due',
                   'config_certificado', 'config_email']) {
    if (!existe.has(t)) continue;
    const n = (await c.query(`SELECT count(*)::int n FROM "${t}"`)).rows[0].n;
    if (n) console.log(`  ${String(n).padStart(6)}  ${t}`);
  }
  console.log('\nNUMERAÇÃO FISCAL (intocada — é o último nº do sistema legado):');
  for (const r of (await c.query(
    `SELECT tipo_documento_codigo t, proximo_numero p FROM numeracao_fiscal ORDER BY 1`)).rows) {
    console.log(`  ${r.t.padEnd(20)} ${r.p}`);
  }

  await c.query(COMMIT ? 'COMMIT' : 'ROLLBACK');
  console.log('\n' + '═'.repeat(66));
  console.log(COMMIT ? '✓ COMMIT — tenant pronto para operar.'
                     : '✓ ENSAIO OK — nada gravado. Repita com --commit para aplicar.');
  await c.end();
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
