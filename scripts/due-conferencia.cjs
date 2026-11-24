/**
 * FOLHA DE CONFERÊNCIA DA DU-E — para comparar campo a campo com outro sistema.
 *
 * Imprime exatamente o que o AduanExp vai DECLARAR ao Portal Único, no vocabulário da DU-E,
 * para pôr lado a lado com a DU-E feita em outra ferramenta (o caso: processo 17324, já
 * registrado no Fazcomex).
 *
 * Por que existe: comparar dois sistemas olhando duas telas diferentes é como conferir tradução
 * lendo os dois idiomas ao mesmo tempo. Aqui os números saem numa lista só, na ordem em que a
 * DU-E os declara.
 *
 * Uso:  node scripts/due-conferencia.cjs <schema> <numero-do-processo>
 * SOMENTE LEITURA — não grava, não transmite, não consome numeração.
 */
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const [, , schema, processo] = process.argv;
if (!schema || !processo) {
  console.error('uso: node scripts/due-conferencia.cjs <schema> <numero-do-processo>');
  process.exit(2);
}

const n = (v) => Number(v || 0);
const brl = (v) => n(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const q4 = (v) => n(v).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const r4 = (v) => Number(v.toFixed(4));
const linha = (r, v) => console.log('  ' + String(r).padEnd(30) + (v ?? '—'));

(async () => {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false,
  });
  await c.connect();
  await c.query(`SET search_path TO "${schema}", public`);

  const d = (await c.query(`
    SELECT d.id, d.status, d.numero, d.ambiente, d.moeda, d.declarante_cnpj,
           p.id AS processo_id, p.numero AS processo, to_char(p.data,'DD/MM/YYYY') AS data,
           p.total_nota, p.aduana_despacho, p.aduana_saida,
           cl.razao_social AS importador, cl.documento AS importador_doc,
           pa.nome_pt AS pais, pa.codigo_bacen,
           (SELECT peso_liquido FROM processo_volumes v WHERE v.processo_id = p.id) AS peso_processo,
           (SELECT x.numero FROM nfes_saida x WHERE x.processo_id = p.id AND x.tipo='EXPORTACAO'
             AND x.status='AUTORIZADA' ORDER BY x.criado_em DESC LIMIT 1) AS nfe_numero,
           (SELECT x.chave_acesso FROM nfes_saida x WHERE x.processo_id = p.id AND x.tipo='EXPORTACAO'
             AND x.status='AUTORIZADA' ORDER BY x.criado_em DESC LIMIT 1) AS nfe_chave
      FROM due d
      JOIN processos p ON (p.id = d.processo_id OR p.id IN (SELECT processo_id FROM due_nfes WHERE due_id = d.id))   -- DU-E por CRT: via due_nfes; legado: processo_id
      JOIN clientes cl ON cl.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = COALESCE(p.pais_destino_id, cl.pais_id)
     WHERE p.numero = $1 ORDER BY d.criado_em DESC`, [processo])).rows[0];

  if (!d) { console.error(`Nenhuma DU-E para o processo ${processo} no schema ${schema}.`); process.exit(1); }

  const cfg = (await c.query(`SELECT * FROM config_due WHERE singleton = true LIMIT 1`)).rows[0] || {};

  console.log('═'.repeat(74));
  console.log(`  FOLHA DE CONFERÊNCIA DA DU-E · processo ${d.processo} · ${schema}`);
  console.log(`  status ${d.status}${d.numero ? ' · nº ' + d.numero : ''} · ambiente ${d.ambiente}`);
  console.log('═'.repeat(74));

  console.log('\n── CABEÇALHO ' + '─'.repeat(60));
  linha('Declarante (CNPJ)', d.declarante_cnpj);
  linha('Importador', d.importador);
  linha('Documento do importador', d.importador_doc);
  linha('País de destino', `${d.pais} (BACEN ${d.codigo_bacen})`);
  linha('Moeda', d.moeda || 'BRL');
  linha('NF-e de exportação', `${d.nfe_numero} · chave ${d.nfe_chave}`);
  linha('URF despacho', cfg.urf_despacho);
  linha('Recinto despacho', cfg.recinto_despacho);
  linha('URF embarque', cfg.urf_embarque);
  linha('Recinto embarque', cfg.recinto_embarque);
  linha('Forma de exportação', cfg.forma_exportacao);
  linha('Aduana (processo)', `${d.aduana_despacho} / ${d.aduana_saida}`);

  const itens = (await c.query(`
    SELECT id, sequencia, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda,
           peso_liquido, quantidade_estatistica, enquadramentos
      FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [d.id])).rows;

  // Peso projetado: mostra o que o botão "Usar o peso do processo" VAI gravar, sem gravar.
  const pesoProc = n(d.peso_processo);
  const semPeso = itens.filter((i) => !(n(i.peso_liquido) > 0));
  const comPeso = itens.filter((i) => n(i.peso_liquido) > 0);
  const projetado = new Map();
  if (semPeso.length && pesoProc > 0) {
    const ja = comPeso.reduce((a, i) => a + n(i.peso_liquido), 0);
    const dist = r4(pesoProc - ja);
    const somaVal = semPeso.reduce((a, i) => a + n(i.valor_local_embarque), 0);
    let acc = 0;
    semPeso.forEach((it, i) => {
      const p = i === semPeso.length - 1
        ? r4(dist - acc)
        : r4(dist * (somaVal > 0 ? n(it.valor_local_embarque) / somaVal : 1 / semPeso.length));
      if (i < semPeso.length - 1) acc = r4(acc + p);
      projetado.set(it.id, p);
    });
  }

  console.log('\n── ITENS ' + '─'.repeat(64));
  for (const it of itens) {
    const peso = n(it.peso_liquido) > 0 ? n(it.peso_liquido) : projetado.get(it.id);
    const marca = n(it.peso_liquido) > 0 ? '' : '  ← será preenchido';
    console.log(`\n  ITEM ${it.sequencia}`);
    linha('  NCM', it.ncm);
    linha('  Descrição', String(it.descricao_complementar || '').slice(0, 40));
    linha('  Valor no embarque', brl(it.valor_local_embarque));
    linha('  Valor cond. de venda', brl(it.valor_condicao_venda));
    linha('  Peso líquido (kg)', (peso != null ? q4(peso) : '—') + marca);
    linha('  Quantidade estatística', q4(it.quantidade_estatistica));
    linha('  Enquadramento', (it.enquadramentos || []).join(', '));

    const rem = (await c.query(`
      SELECT chave, item_nota AS numero_item, quantidade FROM due_notas_ref
       WHERE due_id = $1 AND tipo = 'REMESSA' AND due_item_id = $2 ORDER BY item_nota`, [d.id, it.id])).rows;
    if (rem.length) {
      console.log('    notas de remessa do produtor (5501/6501):');
      for (const r of rem) console.log(`      ${r.chave} · item ${r.numero_item} · ${q4(r.quantidade)}`);
    }
  }

  const somaPeso = itens.reduce((a, i) => a + (n(i.peso_liquido) > 0 ? n(i.peso_liquido) : n(projetado.get(i.id))), 0);
  const somaValor = itens.reduce((a, i) => a + n(i.valor_local_embarque), 0);

  console.log('\n── TOTAIS ' + '─'.repeat(63));
  linha('Itens', itens.length);
  linha('Valor total declarado', brl(somaValor));
  linha('Peso líquido total', q4(somaPeso) + ' kg');
  linha('Peso do processo (Volumes)', q4(pesoProc) + ' kg');
  const bate = Math.abs(somaPeso - pesoProc) < 0.0001;
  linha('Peso bate com o processo', bate ? '✓ sim' : '✗ NÃO — diferença ' + q4(somaPeso - pesoProc));
  const valorBate = Math.abs(somaValor - n(d.total_nota)) < 0.02;
  linha('Valor bate com a NF-e', valorBate ? '✓ sim' : `✗ NÃO — NF-e ${brl(d.total_nota)}`);

  console.log('\n' + '═'.repeat(74));
  console.log('  Compare linha a linha com a DU-E do outro sistema.');
  console.log('  Divergência aqui é melhor que divergência no Portal.');
  console.log('═'.repeat(74));
  await c.end();
})();
