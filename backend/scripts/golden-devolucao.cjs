/**
 * GOLDEN TEST do extrator fiscal (Fase 2 do war game de devolução).
 *
 * Prova que `parseNotaFiscalCompleta` leu o XML CERTO: a soma item a item tem que bater com o
 * <ICMSTot> declarado pelo emitente, AO CENTAVO. Se não bate, o espelho da devolução sairia
 * errado — e imposto errado só aparece na fiscalização.
 *
 * Nota de referência: ASTRA S/A → COLORADO, NF-e 2.344.729, 18 itens, dois regimes
 * (5x ICMS00 CST 00 + 13x ICMS10 CST 10 com ST).
 *
 * Uso:  node backend/scripts/golden-devolucao.cjs <caminho-do-xml>
 * Requer build antes:  npm --prefix backend run build
 */
const fs = require('fs');
const path = require('path');

const alvo = process.argv[2];
if (!alvo) { console.error('uso: node golden-devolucao.cjs <caminho-do-xml>'); process.exit(2); }

const mod = path.join(__dirname, '..', 'dist', 'src', 'modules', 'devolucao', 'nfe-fiscal.js');
if (!fs.existsSync(mod)) {
  console.error('dist ausente — rode antes:  npm --prefix backend run build');
  process.exit(2);
}
const { parseNotaFiscalCompleta, conferirContraTotais, somaItens } = require(mod);

const xml = fs.readFileSync(alvo, 'latin1').includes('encoding="UTF-8"')
  ? fs.readFileSync(alvo, 'utf8')
  : fs.readFileSync(alvo, 'latin1');

let nf;
try { nf = parseNotaFiscalCompleta(xml); }
catch (e) { console.error('✗ PARSER RECUSOU:', e.message); process.exit(1); }

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });

console.log('== NOTA ==');
console.log(`  ${nf.emit.xNome}  →  ${nf.dest.xNome}`);
console.log(`  NF-e ${nf.numero}/${nf.serie} · ${nf.natOp}`);
console.log(`  chave ${nf.chave}`);
console.log(`  finNFe ${nf.finNFe} · tpNF ${nf.tpNF} · idDest ${nf.idDest} · ${nf.itens.length} itens`);

const grupos = {};
for (const it of nf.itens) {
  const k = `${it.CFOP} / ${it.icms_grupo} CST ${it.icms.CST || it.icms.CSOSN || '?'}`;
  grupos[k] = (grupos[k] || 0) + 1;
}
console.log('\n== REGIMES ENCONTRADOS ==');
for (const [k, v] of Object.entries(grupos)) console.log(`  ${v}x  ${k}`);

console.log('\n== CONFERÊNCIA ITEM A ITEM vs ICMSTot ==');
const campos = ['vProd', 'vBC', 'vICMS', 'vBCST', 'vST', 'vIPI', 'vPIS', 'vCOFINS'];
const soma = {
  vProd: somaItens(nf.itens, (i) => i.vProd),
  vBC: somaItens(nf.itens, (i) => Number(i.icms.vBC || 0)),
  vICMS: somaItens(nf.itens, (i) => Number(i.icms.vICMS || 0)),
  vBCST: somaItens(nf.itens, (i) => Number(i.icms.vBCST || 0)),
  vST: somaItens(nf.itens, (i) => Number(i.icms.vICMSST || 0)),
  vIPI: somaItens(nf.itens, (i) => Number(i.ipi && i.ipi.vIPI || 0)),
  vPIS: somaItens(nf.itens, (i) => Number(i.pis && i.pis.vPIS || 0)),
  vCOFINS: somaItens(nf.itens, (i) => Number(i.cofins && i.cofins.vCOFINS || 0)),
};
for (const c of campos) {
  const dec = Number(nf.totais[c] || 0);
  const dif = Number((soma[c] - dec).toFixed(2));
  const ok = Math.abs(dif) < 0.005;
  console.log(`  ${ok ? '✓' : '✗'} ${c.padEnd(8)} itens ${brl(soma[c]).padStart(12)}   declarado ${brl(dec).padStart(12)}${ok ? '' : `   DIF ${brl(dif)}`}`);
}

console.log('\n== REFORMA TRIBUTÁRIA (IBS/CBS) ==');
const comIbs = nf.itens.filter((i) => i.ibscbs).length;
console.log(comIbs
  ? `  ${comIbs}/${nf.itens.length} itens com grupo IBSCBS · CST ${nf.itens[0].ibscbs.CST || '?'} · cClassTrib ${nf.itens[0].ibscbs.cClassTrib || '?'}`
  : '  ausente (nota anterior à obrigatoriedade) — a devolução precisará decidir o par CST/cClassTrib');

const falhas = conferirContraTotais(nf);
console.log('');
if (falhas.length) {
  console.log('✗ GOLDEN TEST FALHOU — divergências:');
  for (const f of falhas) console.log(`    ${f.campo}: itens ${brl(f.itens)} vs total ${brl(f.total)} (dif ${brl(f.dif)})`);
  process.exit(1);
}
console.log('✓ GOLDEN TEST PASSOU — soma dos itens bate com o ICMSTot ao centavo.');
console.log('  O extrator está fiel à origem. Espelho da devolução pode se apoiar nele.');
