/**
 * GOLDEN TEST do BUILDER da devolução (Fase 3 do war game).
 *
 * Prova que o payload ESPELHA a origem:
 *   · devolução TOTAL  → vProd, BC e ST iguais aos da origem; IPI em vIPIDevol
 *   · devolução PARCIAL → tudo rateado pela fração devolvida
 *   · invariantes fiscais: finNFe=4, NFref presente, tPag 90/vPag 0, ST nos campos de ST
 *
 * Uso:  node backend/scripts/golden-devolucao-payload.cjs <caminho-do-xml>
 */
const fs = require('fs');
const path = require('path');

const alvo = process.argv[2];
if (!alvo) { console.error('uso: node golden-devolucao-payload.cjs <xml>'); process.exit(2); }
const dist = path.join(__dirname, '..', 'dist', 'src', 'modules', 'devolucao');
const { parseNotaFiscalCompleta } = require(path.join(dist, 'nfe-fiscal.js'));
const { buildDevolucaoPayload, cfopDevolucao } = require(path.join(dist, 'devolucao-payload.js'));

const raw = fs.readFileSync(alvo, 'latin1');
const xml = raw.includes('encoding="UTF-8"') ? fs.readFileSync(alvo, 'utf8') : raw;
const nf = parseNotaFiscalCompleta(xml);

// Emitente fictício da Colorado só para o teste do builder (não toca banco).
// Emitente propositalmente SUJO (com máscara), como o cadastro real entrega.
const emit = {
  cnpj: '01.524.628/0001-59', razao_social: 'COML EXPT CIM COLORADO LTDA', ie: '28.231.507-1', crt: 3,
  endereco: 'R ALEXANDRE GUSMAO', numero: '177', bairro: 'CENTRO', uf: 'MS', cep: '79.904-726',
  municipio_ibge: '5006606', municipio_nome: 'PONTA PORA', fone: '(67) 3431-1234',
};

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
let falhas = 0;
const check = (ok, label, extra) => {
  console.log(`  ${ok ? '✓' : '✗'} ${label}${extra ? '   ' + extra : ''}`);
  if (!ok) falhas++;
};

console.log('== MAPA DE CFOP (origem → devolução, interestadual MS→SP) ==');
const vistos = [...new Set(nf.itens.map((i) => i.CFOP))];
for (const c of vistos) console.log(`  ${c}  →  ${cfopDevolucao(c, true) || '(sem mapa)'}`);

// ─────────────────────────── DEVOLUÇÃO TOTAL ───────────────────────────
console.log('\n== DEVOLUÇÃO TOTAL (18 itens) ==');
const total = buildDevolucaoPayload({
  nf, emit, numero: 1, ambiente: 'homologacao',
  sel: nf.itens.map((i) => ({ numero_item: i.numero_item, quantidade: i.qCom })),
  // Transporte propositalmente SUJO: placa com hífen, UF paraguaia, peso com 4 casas e um
  // RNTRC que a ACBr não aceita. A seção "CONTRATO DA ACBr" lá embaixo só tem o que verificar
  // se a entrada for a que o operador realmente digita.
  transporte: {
    modFrete: '1', qVol: 12, esp: 'CAIXA PAPELAO', marca: 'ASTRA', pesoB: 210.5678, pesoL: 198.4321,
    transportadora_nome: 'D. FERNANDES TRANSPORTES', transportadora_documento: '13.315.928/0001-07',
    transportadora_ie: '241028230117', transportadora_municipio: 'CAJAMAR', transportadora_uf: 'sp',
    veiculo_placa: 'abc-1d23', veiculo_uf: 'py', veiculo_rntrc: '12345678',
  },
  observacoes: 'Mercadoria avariada no transporte.',
});
const T = total.infNFe.total.ICMSTot;
const oProd = Number(nf.totais.vProd), oST = Number(nf.totais.vST), oIPI = Number(nf.totais.vIPI);
const oICMS = Number(nf.totais.vICMS), oBC = Number(nf.totais.vBC);

check(Math.abs(T.vProd - oProd) < 0.01, `vProd espelhado`, `${brl(T.vProd)} vs origem ${brl(oProd)}`);
check(Math.abs(T.vBC - oBC) < 0.01, `vBC espelhado`, `${brl(T.vBC)} vs origem ${brl(oBC)}`);
check(Math.abs(T.vICMS - oICMS) < 0.01, `vICMS espelhado`, `${brl(T.vICMS)} vs origem ${brl(oICMS)}`);
// ⚠️ 31/08: esta dupla de checagens afirmava o OPOSTO — que a ST ia para vOutro e que
// vBCST/vST ficavam zerados. Passava verde e a nota não saía: CST 10 EXIGE os campos de ST
// (a ACBr recusou 13 itens no ensaio), e a SEFAZ-SP (RC 26749/2022) manda usar CFOP 6411 +
// CST 10 justamente reproduzindo base e alíquota da operação original.
// Teste verde não é prova de regra certa — prova só que o código faz o que o teste diz.
check(Math.abs(T.vST - oST) < 0.02, 'ST reproduzida em vST (RC SEFAZ-SP 26749/2022)', `${brl(T.vST)} vs ST origem ${brl(oST)}`);
check(Math.abs(T.vBCST - Number(nf.totais.vBCST)) < 0.02, 'BC da ST reproduzida', brl(T.vBCST));
check(T.vOutro === 0, 'vOutro NÃO carrega a ST', brl(T.vOutro));
check(T.vFCP !== undefined && T.vFCPST !== undefined && T.vFCPSTRet !== undefined,
  'vFCP/vFCPST/vFCPSTRet presentes (obrigatórios na ACBr)');
check(Math.abs(T.vIPIDevol - oIPI) < 0.02, `IPI devolvido`, `${brl(T.vIPIDevol)} vs IPI origem ${brl(oIPI)}`);
check(Math.abs(T.vNF - (T.vProd + T.vST + T.vFCPST + T.vOutro + T.vIPIDevol)) < 0.01, 'vNF pela formula da SEFAZ (Rej.610)', brl(T.vNF));
const oNF = Number(nf.totais.vNF);
check(Math.abs(T.vNF - oNF) < 0.02, 'devolucao TOTAL bate com o vNF da origem', brl(T.vNF) + ' vs origem ' + brl(oNF));

console.log('\n== INVARIANTES FISCAIS ==');
const ide = total.infNFe.ide;
check(ide.finNFe === 4, 'finNFe = 4 (devolução)');
// A referência à origem migrou do cabeçalho para o item (NT 2025.002) — ver a seção do ensaio.
check(total.infNFe.det.every((d) => d.DFeReferenciado?.chaveAcesso === nf.chave), 'origem referenciada por item');
check(ide.tpNF === 1, 'tpNF = 1 (saída de quem devolve)');
check(ide.idDest === 2, 'idDest = 2 (interestadual MS→SP)');
const pag = total.infNFe.pag.detPag[0];
check(pag.tPag === '90' && pag.vPag === 0, 'pagamento sem fluxo financeiro (tPag 90 / vPag 0)');
check(total.infNFe.dest.CNPJ === nf.emit.CNPJ, 'destinatário = fornecedor da origem', nf.emit.xNome);
const comDevol = total.infNFe.det.filter((d) => d.impostoDevol).length;
check(comDevol > 0, `grupo impostoDevol presente`, `${comDevol} itens`);
const somaDevol = Number(total.infNFe.det.reduce((a, d) => a + (d.impostoDevol ? d.impostoDevol.IPI.vIPIDevol : 0), 0).toFixed(2));
check(Math.abs(somaDevol - T.vIPIDevol) < 0.01, 'soma vIPIDevol dos itens = total (evita Rejeição 863)', brl(somaDevol));
check(String(total.infNFe.infAdic.infAdFisco).includes('chave'), 'nota de origem referenciada em infAdFisco');
// CST 10 sem os campos de ST é 400 na ACBr — a checagem que faltava.
const st10 = total.infNFe.det.filter((d) => d.imposto.ICMS.ICMS10).map((d) => d.imposto.ICMS.ICMS10);
check(st10.length > 0 && st10.every((g) => g.modBCST != null && g.vBCST != null && g.pICMSST != null && g.vICMSST != null),
  `os ${st10.length} itens com CST 10 trazem o grupo de ST completo`);

// ─────────────────────────── DEVOLUÇÃO PARCIAL ───────────────────────────
console.log('\n== DEVOLUÇÃO PARCIAL (metade do item 1) ==');
const it1 = nf.itens[0];
const parcial = buildDevolucaoPayload({
  nf, emit, numero: 2, ambiente: 'homologacao',
  sel: [{ numero_item: it1.numero_item, quantidade: it1.qCom / 2 }],
});
const P = parcial.infNFe.total.ICMSTot;
const esperado = Number((Number(it1.vProd) / 2).toFixed(2));
check(Math.abs(P.vProd - esperado) < 0.02, 'vProd rateado pela metade', `${brl(P.vProd)} vs esperado ${brl(esperado)}`);
check(parcial.infNFe.det[0].impostoDevol ? parcial.infNFe.det[0].impostoDevol.pDevol === 50 : true, 'pDevol = 50%');
check(parcial.infNFe.det.length === 1, 'só o item selecionado entrou');

// ─────────────────────────── RECUSAS ───────────────────────────
console.log('\n== RECUSAS ESPERADAS (o builder não pode aceitar) ==');
try {
  buildDevolucaoPayload({ nf, emit, numero: 3, ambiente: 'homologacao',
    sel: [{ numero_item: it1.numero_item, quantidade: it1.qCom * 2 }] });
  check(false, 'devolver acima do comprado deveria falhar');
} catch (e) { check(true, 'recusa devolver acima do comprado', e.message.slice(0, 60)); }

// ─────────────────────────── CONTRATO DA ACBr ───────────────────────────
// Por que esta seção existe: em 31/08/2026 a 1ª emissão real do módulo morreu com
//   [ACBr 400] InvalidJson: Invalid Integer JSON value at $.infNFe.det[0].imposto.ICMS.ICMS00.orig
// O XML de origem entrega TUDO como texto, e o espelho repassava '0' onde a ACBr quer 0.
// Toda a matemática fiscal acima estava certa — e a nota não saía. Aritmética correta em campo
// de tipo errado não é nota emitida.
console.log('');
console.log('== CONTRATO DA ACBr (tipo, não valor) ==');
const inteiros = [];
const percorre = (o, caminho) => {
  for (const [k, v] of Object.entries(o || {})) {
    const p = `${caminho}.${k}`;
    if (v && typeof v === 'object') percorre(v, p);
    else if (INT.has(k)) inteiros.push([p, k, v]);
  }
};
// Campos que a ACBr desserializa como Integer — string aqui é 400 na hora.
const INT = new Set(['orig', 'modBC', 'cUF', 'mod', 'serie', 'nNF', 'tpNF', 'idDest', 'finNFe',
  'indFinal', 'indPres', 'indIntermed', 'procEmi', 'cDV', 'tpAmb', 'tpImp', 'tpEmis', 'indTot',
  'nItem', 'CRT', 'indIEDest', 'modFrete', 'qVol', 'indPag']);
percorre(total.infNFe, '$.infNFe');
const texto = inteiros.filter(([, , v]) => typeof v !== 'number');
check(texto.length === 0, `${inteiros.length} campos inteiros, todos numéricos`,
  texto.length ? texto.map(([p, , v]) => `${p}=${JSON.stringify(v)}`).join(' · ') : '');
check(Number.isInteger(total.infNFe.ide.cUF) && total.infNFe.ide.cUF > 0, 'cUF resolvido', total.infNFe.ide.cUF);
check(!!total.infNFe.ide.dhEmi, 'dhEmi presente', total.infNFe.ide.dhEmi);
// A ACBr não expõe RNTRC/RNTC no DTO TVeiculo — mandar devolve 400 InvalidJsonProperty (06/08).
const veic = total.infNFe.transp.veicTransp || {};
check(!('RNTC' in veic) && !('RNTRC' in veic), 'veicTransp sem RNTC/RNTRC (DTO da ACBr não tem)');
// Peso: no máximo 3 casas decimais.
const vols = total.infNFe.transp.vol || [];
const pesoOk = vols.every((v) => [v.pesoL, v.pesoB].every((x) => x == null || String(x).split('.')[1]?.length <= 3 || !String(x).includes('.')));
check(pesoOk, 'pesoL/pesoB com no máximo 3 casas decimais', `${vols[0]?.pesoB} / ${vols[0]?.pesoL}`);
check(veic.placa === 'ABC1D23', 'placa limpa sem perder caractere', veic.placa);
check(veic.UF === 'EX', 'UF de veículo estrangeiro vira EX (TUf não conhece PY)', veic.UF);
check(String(total.infNFe.infAdic.infCpl || '').includes('avariada'),
  'observação do operador em infCpl (a caixa que o fornecedor lê)');

// ── O que o ensaio em homologação de 31/08 arrancou, um cStat de cada vez ──────────────
// 972 → 321 → 1010 → 1119 → 100. Cada linha abaixo é uma rejeição que não volta.
console.log('');
console.log('== O QUE O ENSAIO EM HOMOLOGAÇÃO ENSINOU (cStat 100 em 31/08) ==');
const rt = total.infNFe.infRespTec || {};
check(!!rt.CNPJ && !!rt.xContato, 'infRespTec presente (rej. 972)', rt.xContato);
// A referência por item substitui a do cabeçalho — as duas juntas dão 1010.
check(!total.infNFe.ide.NFref, 'ide SEM NFref (rej. 1010 se vier junto com a por item)');
const refs = total.infNFe.det.map((d) => d.DFeReferenciado);
check(refs.every((r) => r && r.chaveAcesso === nf.chave), 'todo item traz DFeReferenciado (rej. 321)');
check(refs.every((r, i) => r.nItem === nf.itens[i].numero_item),
  'nItem aponta para o item da ORIGEM, não a posição nesta nota');
check(!!total.infNFe.total.IBSCBSTot, 'IBSCBSTot presente (rej. 1119)');
// Cadastro nunca vem limpo: CNPJ/IE/CEP com máscara reprovam na regex da ACBr.
const em = total.infNFe.emit;
check(/^[0-9]{14}$/.test(em.CNPJ), 'CNPJ do emitente só com dígitos', em.CNPJ);
check(/^([0-9]{2,14}|ISENTO)$/.test(em.IE), 'IE do emitente na regex da ACBr', em.IE);
check(/^[0-9]{8}$/.test(em.enderEmit.CEP), 'CEP do emitente só com dígitos', em.enderEmit.CEP);

console.log('');
if (falhas) { console.log(`✗ ${falhas} verificação(ões) falharam.`); process.exit(1); }
console.log('✓ BUILDER PASSOU — a devolução espelha a origem e respeita as regras pesquisadas.');
