/**
 * Diagnóstico de "por que a NF-e de exportação não emite".
 *
 * Roda as MESMAS checagens do `emitirNfe` (processos.controller) contra um processo real e diz
 * qual delas está barrando. Existe porque a tela mostra "0/6 obrigatórios" sem dizer o que
 * falta — e ficar clicando em Emitir para descobrir custa uma ida à SEFAZ por tentativa.
 *
 * Uso:  node scripts/diag-emissao.cjs <schema> <numero-do-processo>
 * Ex.:  node scripts/diag-emissao.cjs colorado 17379
 * SOMENTE LEITURA — não grava, não transmite.
 */
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const [, , schema, numero] = process.argv;
if (!schema || !numero) {
  console.error('uso: node scripts/diag-emissao.cjs <schema> <numero-do-processo>');
  process.exit(2);
}

(async () => {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false,
  });
  await c.connect();
  await c.query(`SET search_path TO "${schema}", public`);

  const proc = (await c.query(`SELECT id, numero, numero_nota FROM processos WHERE numero = $1`, [numero])).rows[0];
  if (!proc) { console.error(`processo ${numero} não encontrado no schema ${schema}`); process.exit(1); }
  const id = proc.id;
  console.log(`processo ${proc.numero}  (numero_nota: ${proc.numero_nota ?? '—'})  id=${id}\n`);

  const ce = (await c.query(
    `SELECT cnpj, ambiente, certificado_enviado_em, producao_liberada, limite_peso_liquido_kg
       FROM config_emitente LIMIT 1`)).rows[0] || {};
  const cfgNfe = (await c.query(`SELECT cfop_export_padrao FROM config_nfe LIMIT 1`)).rows[0] || {};

  // Mesma query do emitirNfe.
  const p = (await c.query(`
    SELECT p.cliente_id, p.total_nota, p.numero, p.numero_nota, p.aduana_despacho, p.aduana_saida,
           COALESCE(p.pais_destino_id, cl.pais_id) AS pais_id,
           (SELECT pa.codigo_bacen FROM public.paises pa WHERE pa.id = COALESCE(p.pais_destino_id, cl.pais_id)) AS pais_cod,
           (SELECT pa.nome_pt FROM public.paises pa WHERE pa.id = COALESCE(p.pais_destino_id, cl.pais_id)) AS pais_nome,
           cl.documento AS cliente_documento, cl.endereco AS cliente_endereco, cl.cidade AS cliente_cidade,
           cl.razao_social AS cliente_nome,
           (SELECT count(*) FROM consumo_entrada ce
              JOIN itens_processo ip2 ON ip2.id=ce.item_processo_id AND ip2.processo_id=p.id
              JOIN notas_entrada_itens nei2 ON nei2.id=ce.nota_entrada_item_id
              JOIN notas_entrada ne2 ON ne2.id=nei2.nota_entrada_id
             WHERE ce.origem='EXPORT' AND ne2.chave IS NOT NULL)::int AS tem_chave_fab,
           (SELECT count(*) FROM itens_processo WHERE processo_id = p.id)::int AS itens,
           (SELECT count(*) FROM nfes_saida WHERE processo_id = p.id AND tipo='EXPORTACAO'
             AND status IN ('AUTORIZADA','PROCESSANDO'))::int AS ja_emitida,
           (SELECT COALESCE(SUM(peso_liquido),0) FROM itens_processo WHERE processo_id = p.id) AS peso_itens,
           (SELECT peso_liquido FROM processo_volumes WHERE processo_id = p.id) AS peso_volumes
      FROM processos p LEFT JOIN clientes cl ON cl.id = p.cliente_id WHERE p.id = $1`, [id])).rows[0];

  const amb = Number(ce.ambiente) === 1 ? 'producao' : 'homologacao';
  const numeroNfe = p.numero_nota || p.numero;
  const CFOP_OK = ['7501', '7102'];
  const cfopCfg = String(cfgNfe.cfop_export_padrao || '').trim();

  const faltando = [];
  if (amb === 'producao' && ce.producao_liberada !== true) faltando.push('Emissão em PRODUÇÃO não liberada (config_emitente.producao_liberada).');
  if (!p.itens) faltando.push('Processo sem itens.');
  if (!p.cliente_id) faltando.push('Sem importador (destinatário).');
  if (!p.pais_id) faltando.push('Importador sem PAÍS de destino.');
  if (p.pais_id && !String(p.pais_cod || '').trim()) faltando.push('País do importador sem código BACEN (cPais).');
  const doc = String(p.cliente_documento || '').trim();
  if (!doc || /^legado/i.test(doc)) faltando.push(`Importador sem documento/RUC válido (atual: "${doc || 'vazio'}").`);
  if (!String(p.cliente_endereco || '').trim() || !String(p.cliente_cidade || '').trim()) faltando.push('Importador sem endereço/cidade.');
  if (!String(p.aduana_despacho || '').trim() || !String(p.aduana_saida || '').trim()) faltando.push('Aduana de despacho/saída não informada.');
  if (Number(p.total_nota) <= 0) faltando.push('Total da nota zerado.');
  if (!ce.certificado_enviado_em) faltando.push('Certificado A1 não enviado ao ACBr.');
  if (p.ja_emitida) faltando.push('NF-e já emitida para este processo.');
  if (!Number.isInteger(Number(numeroNfe))) faltando.push('Número da NF-e inválido (não numérico).');
  if (!p.tem_chave_fab) faltando.push('Itens sem a chave da NF-e do fabricante (exportação indireta, rejeição 701).');

  const linha = (ok, txt) => console.log(`  ${ok ? '✓' : '✗'} ${txt}`);
  console.log('== DADOS ==');
  console.log(`  ambiente ................. ${amb}${amb === 'producao' ? (ce.producao_liberada === true ? ' (liberada)' : ' (NÃO liberada)') : ''}`);
  console.log(`  CFOP configurado ......... ${cfopCfg || '(vazio)'} ${CFOP_OK.includes(cfopCfg) ? '' : '→ cai para 7501'}`);
  console.log(`  nº da NF-e a emitir ...... ${numeroNfe}`);
  console.log(`  importador ............... ${p.cliente_nome || '—'}`);
  console.log(`  documento/RUC ............ ${doc || '(vazio)'}`);
  console.log(`  país ..................... ${p.pais_nome || '—'} (cPais ${p.pais_cod || '—'})`);
  console.log(`  endereço / cidade ........ ${p.cliente_endereco || '(vazio)'} / ${p.cliente_cidade || '(vazio)'}`);
  console.log(`  aduana despacho / saída .. ${p.aduana_despacho || '(vazio)'} / ${p.aduana_saida || '(vazio)'}`);
  console.log(`  itens .................... ${p.itens}`);
  console.log(`  itens c/ chave fabricante  ${p.tem_chave_fab}`);
  console.log(`  total .................... ${p.total_nota}`);
  console.log(`  peso itens / volumes ..... ${p.peso_itens} / ${p.peso_volumes ?? '(sem volumes)'}`);
  console.log(`  NF-e ativa? .............. ${p.ja_emitida ? 'SIM' : 'não'}`);

  // Detalhe dos vínculos: é aqui que mora a causa mais comum (item digitado à mão,
  // sem consumo_entrada, logo sem chave do fabricante → rejeição 701 na exportação indireta).
  const vinc = (await c.query(`
    SELECT ip.sequencia, ip.descricao, ip.quantidade,
           (SELECT count(*) FROM consumo_entrada ce WHERE ce.item_processo_id = ip.id)::int AS consumos,
           (SELECT count(*) FROM consumo_entrada ce
              JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
              JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
             WHERE ce.item_processo_id = ip.id AND ne.chave IS NOT NULL)::int AS com_chave
      FROM itens_processo ip WHERE ip.processo_id = $1 ORDER BY ip.sequencia`, [id])).rows;
  console.log('\n== ITENS × VÍNCULO COM NOTA DE ENTRADA ==');
  for (const v of vinc) {
    linha(v.com_chave > 0, `seq ${v.sequencia} · ${String(v.descricao || '').slice(0, 40)} · consumos=${v.consumos} com_chave=${v.com_chave}`);
  }

  console.log('\n== VEREDITO ==');
  if (!faltando.length) {
    console.log('  ✓ Nada bloqueia. A emissão deve passar do pré-check e ir à SEFAZ.');
  } else {
    console.log(`  ✗ ${faltando.length} bloqueio(s):`);
    for (const f of faltando) console.log(`     · ${f}`);
  }
  await c.end();
})();
