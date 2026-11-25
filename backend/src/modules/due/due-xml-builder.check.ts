// Golden tests do builder DU-E — roda com: npx tsx src/modules/due/due-xml-builder.check.ts
// Compara a SAÍDA do builder (alimentado com os DADOS dos exemplos oficiais) contra
// docs/due/exemplos/*.xml, normalizando whitespace e removendo comentários/declaração.
// Exit 0 = tudo bate; exit 1 = imprime o primeiro diff encontrado.
import { readFileSync } from 'fs';
import { join } from 'path';
import { create } from 'xmlbuilder2';
import { buildDueXml, DueXmlInput } from './due-xml-builder';

const EXEMPLOS = join(__dirname, '../../../../docs/due/exemplos');
let falhas = 0;

/** Normaliza XML p/ diff: remove comentários/declaração, colapsa whitespace entre tags
 *  e reserializa via xmlbuilder2 (indentação canônica linha a linha). */
function normalizar(xml: string): string {
  const limpo = xml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml[\s\S]*?\?>/, '')
    .replace(/>\s+</g, '><')
    .trim();
  return create(limpo).end({ prettyPrint: true, headless: true });
}

/** Compara dois XMLs normalizados; imprime o primeiro diff linha a linha. */
function diff(nome: string, gerado: string, esperado: string): void {
  const a = normalizar(gerado).split('\n');
  const b = normalizar(esperado).split('\n');
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if ((a[i] ?? '') !== (b[i] ?? '')) {
      falhas++;
      console.error(`✗ ${nome} — primeiro diff na linha ${i + 1}:`);
      console.error(`  gerado:   ${(a[i] ?? '(fim)').trim()}`);
      console.error(`  esperado: ${(b[i] ?? '(fim)').trim()}`);
      return;
    }
  }
  console.log(`✓ ${nome}`);
}

/** Extrai sub-árvores <tag>...</tag> de um fragmento golden (que contém "..." e não parseia inteiro). */
function extrair(xml: string, tag: string): string[] {
  return xml.match(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g')) ?? [];
}

// ── 1) registro_1_nfe.xml — input reconstruído a partir dos DADOS do golden ─────────
const inputRegistro: DueXmlInput = {
  declaranteCnpj: '00000000000191',
  ulDespacho: { codigo: '0717700', recinto: '7911101', tipoRecinto: '281' },
  ulEmbarque: { codigo: '0717700', recinto: '7911101', tipoRecinto: '281' },
  formaExportacao: '1001',
  viaTransporte: '4001',
  observacoes: 'Observações gerais',
  moeda: 'USD',
  incoterm: 'DDP',
  notas: [{
    chave44: '35180600000000002720550900011741681000000000',
    itens: [{
      sequencia: 1,
      valorLocalEmbarque: '2000.0',
      valorCondicaoVenda: '2000.1',
      pesoLiquido: '49.1',
      paisDestino: 'US',
      quantidadeEstatistica: '1',
      invoiceLine: 1,
      descricaoComplementar: 'Descrição complementar',
      prioridadeCarga: { codigo: '5001', descricao: 'p:StatementDescription' },
      enquadramentos: ['80000'],
    }],
  }],
};
const xmlRegistro = buildDueXml(inputRegistro);
const goldenRegistro = readFileSync(join(EXEMPLOS, 'registro_1_nfe.xml'), 'utf-8');
diff('registro_1_nfe.xml (documento completo)', xmlRegistro, goldenRegistro);

// ── 2) notas_referenciadas_remessa.fragmento.xml — sub-árvore das referenciadas ─────
// O fragmento contém "..." (não parseia inteiro): compara-se as sub-árvores completas
// de <InvoiceLine> (com ReferencedInvoiceLine) e cada <ReferencedInvoice>.
const inputRemessa: DueXmlInput = {
  ...inputRegistro,
  notas: [{
    chave44: '35180700000000002720550900012418781000000006',
    itens: [{
      sequencia: 1,
      valorLocalEmbarque: '2000.0',
      valorCondicaoVenda: '2000.1',
      pesoLiquido: '49.1',
      paisDestino: 'US',
      quantidadeEstatistica: '1',
      invoiceLine: 1,
      enquadramentos: ['80000'],
      referenciadas: [
        { chave: 'FSP18070000000000019101222115327274', submitterCnpj: '00000000000191', itemNota: 1, quantidade: '0.5' },
        { chave: 'FSP18070000000000019101222193051112', submitterCnpj: '00000000000191', itemNota: 1, quantidade: '0.5' },
      ],
    }],
  }],
};
const xmlRemessa = buildDueXml(inputRemessa);
const goldenRemessa = readFileSync(join(EXEMPLOS, 'notas_referenciadas_remessa.fragmento.xml'), 'utf-8');

const linhaGerada = extrair(xmlRemessa, 'InvoiceLine');
const linhaGolden = extrair(goldenRemessa, 'InvoiceLine');
if (linhaGerada.length !== 1 || linhaGolden.length !== 1) {
  falhas++;
  console.error(`✗ notas_referenciadas — esperado 1 <InvoiceLine> em cada lado (gerado=${linhaGerada.length}, golden=${linhaGolden.length})`);
} else {
  diff('notas_referenciadas — InvoiceLine (ReferencedInvoiceLine)', linhaGerada[0], linhaGolden[0]);
}
const refGeradas = extrair(xmlRemessa, 'ReferencedInvoice');
const refGolden = extrair(goldenRemessa, 'ReferencedInvoice');
if (refGeradas.length !== refGolden.length) {
  falhas++;
  console.error(`✗ notas_referenciadas — qtd de <ReferencedInvoice> difere (gerado=${refGeradas.length}, golden=${refGolden.length})`);
} else {
  refGolden.forEach((g, i) => diff(`notas_referenciadas — ReferencedInvoice #${i + 1}`, refGeradas[i], g));
}

// ── 3) Round-trip: parsear a saída com xmlbuilder2 sem erro/perda ───────────────────
try {
  const reserializado = create(xmlRegistro.replace(/>\s+</g, '><')).end({ prettyPrint: true });
  diff('round-trip (parse + reserialize = saída original)', reserializado, xmlRegistro);
} catch (e) {
  falhas++;
  console.error(`✗ round-trip — erro ao parsear a saída do builder: ${(e as Error).message}`);
}

// ── 4) UCR: retificação INCLUI <UCR>; registro NÃO inclui ───────────────────────────
const RUC = '8BR00000000100000000000000000024234';
const MOTIVO = 'Correção do peso líquido do item 0003 conforme romaneio de carga';
const xmlRetif = buildDueXml({ ...inputRegistro, ruc: RUC }, { retificacao: true, motivo: MOTIVO });
// Motivo (DEF) logo após <DeclarationOffice> — exemplo oficial "Retificar DUE com NFE pós ACD".
if (!/<\/DeclarationOffice><AdditionalInformation><StatementDescription languageID="">Correção do peso líquido do item 0003 conforme romaneio de carga<\/StatementDescription><StatementTypeCode>DEF<\/StatementTypeCode><\/AdditionalInformation>/
  .test(xmlRetif.replace(/\n\s*/g, ''))) {
  falhas++;
  console.error('✗ retificação — <AdditionalInformation> DEF (motivo) ausente ou fora do lugar');
} else {
  console.log('✓ retificação inclui o motivo (DEF) após DeclarationOffice');
}
if (xmlRegistro.includes('<StatementTypeCode>DEF</StatementTypeCode>')) {
  falhas++;
  console.error('✗ registro — NÃO deveria conter motivo de retificação (DEF)');
}
try {
  buildDueXml({ ...inputRegistro, ruc: RUC }, { retificacao: true });
  falhas++;
  console.error('✗ retificação sem motivo deveria lançar erro');
} catch {
  console.log('✓ retificação sem motivo lança erro');
}
const ucrEsperado = `<UCR><TraderAssignedReferenceID>${RUC}</TraderAssignedReferenceID></UCR>`;
if (!normalizar(xmlRetif).replace(/\s+/g, '').includes(ucrEsperado)) {
  falhas++;
  console.error('✗ retificação — <UCR> ausente ou fora do formato do retificacao_ucr.fragmento.xml');
} else if (!/<\/GoodsShipment>\s*<UCR>/.test(xmlRetif.replace(/\n\s*/g, ''))) {
  falhas++;
  console.error('✗ retificação — <UCR> não está imediatamente após o último <GoodsShipment>');
} else {
  console.log('✓ retificação inclui <UCR> após GoodsShipment');
}
if (xmlRegistro.includes('<UCR>')) {
  falhas++;
  console.error('✗ registro — NÃO deveria conter <UCR>');
} else {
  console.log('✓ registro não inclui <UCR>');
}
// Retificação sem RUC deve falhar cedo
try {
  buildDueXml(inputRegistro, { retificacao: true, motivo: MOTIVO });
  falhas++;
  console.error('✗ retificação sem RUC deveria lançar erro');
} catch {
  console.log('✓ retificação sem RUC lança erro');
}

// ── 5) N NF-e (DU-E por CRT): 1 <GoodsShipment> por nota, sequência contínua, incoterm por nota ──
// registro_varias_nfe.fragmento.xml: o item da 2ª nota é 0002 e o invoice_line é o nItem DENTRO da nota.
{
  const itemBase = inputRegistro.notas[0].itens[0];
  const input2: DueXmlInput = {
    ...inputRegistro,
    notas: [
      { chave44: '35180600000000002720550900011741681000000000', incoterm: 'DDP',
        itens: [{ ...itemBase, sequencia: 1, invoiceLine: 1 }] },
      { chave44: '35180600000000002720550900011764551000000007', incoterm: 'FCA',
        itens: [{ ...itemBase, sequencia: 2, invoiceLine: 1 }, { ...itemBase, sequencia: 3, invoiceLine: 2 }] },
    ],
  };
  const xml2 = buildDueXml(input2);
  const gs = extrair(xml2, 'GoodsShipment');
  const seqs = [...xml2.matchAll(/<SequenceNumeric>(\d{4})<\/SequenceNumeric>/g)].map((m) => m[1]);
  const ok2 = gs.length === 2
    && /<ID schemeID="token">35180600000000002720550900011741681000000000<\/ID>/.test(gs[0])
    && /<ID schemeID="token">35180600000000002720550900011764551000000007<\/ID>/.test(gs[1])
    && (gs[1].match(/<GovernmentAgencyGoodsItem>/g) ?? []).length === 2
    && /<ConditionCode>DDP<\/ConditionCode>/.test(gs[0]) && /<ConditionCode>FCA<\/ConditionCode>/.test(gs[1])
    && seqs.join(',') === '0001,0002,0003';
  if (!ok2) { falhas++; console.error('✗ 2 NF-e — esperado 2 GoodsShipment, itens 0001/0002/0003 contínuos, incoterm por nota', seqs.join(',')); }
  else console.log('✓ 2 NF-e: 2 GoodsShipment, sequência contínua 0001..0003, incoterm por nota');
  // Round-trip do XML de N notas
  try {
    const re = create(xml2.replace(/>\s+</g, '><')).end({ prettyPrint: true });
    diff('2 NF-e — round-trip', re, xml2);
  } catch (e) { falhas++; console.error(`✗ 2 NF-e round-trip: ${(e as Error).message}`); }
}

// ── LPCO por item (AdditionalDocument LPCO) ─────────────────────────────────────────
{
  const comLpco = buildDueXml({
    ...inputRegistro,
    notas: inputRegistro.notas.map((n) => ({ ...n, itens: n.itens.map((it, i) => (i === 0 ? { ...it, lpcos: ['E1800000067', 'E1700000028'] } : it)) })),
  });
  const ids = [...comLpco.matchAll(/<AdditionalDocument>\s*<CategoryCode>LPCO<\/CategoryCode>\s*<ID>([^<]+)<\/ID>\s*<\/AdditionalDocument>/g)].map((m) => m[1]);
  const ok = ids.join(',') === 'E1800000067,E1700000028' && comLpco.indexOf('<AdditionalDocument>') < comLpco.indexOf('<Commodity>');
  if (!ok) { falhas++; console.error('✗ LPCO — esperado 2 AdditionalDocument LPCO antes do Commodity', ids.join(',')); }
  else console.log('✓ LPCO: 2 AdditionalDocument (CategoryCode=LPCO) no item, antes do Commodity');
  const semLpco = buildDueXml(inputRegistro);
  if (semLpco.includes('AdditionalDocument')) { falhas++; console.error('✗ LPCO — sem licença não pode gerar AdditionalDocument'); }
  else console.log('✓ LPCO: sem licença, nenhum AdditionalDocument (XML dos golden intacto)');
}

// ── Resultado ───────────────────────────────────────────────────────────────────────
if (falhas > 0) {
  console.error(`\n${falhas} falha(s).`);
  process.exit(1);
}
console.log('\nTodos os golden tests passaram.');
