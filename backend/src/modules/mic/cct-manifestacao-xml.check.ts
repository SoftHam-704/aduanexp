// Testes do builder da manifestação CCT (MIC/DTA pré-ACD) — roda com:
//   npx tsx src/modules/mic/cct-manifestacao-xml.check.ts
// 1) GOLDEN: alimentado com os dados dos exemplos oficiais, gera o mesmo XML (menos os 3 elementos
//    que os exemplos trazem violando o XSD — ver comentário no builder).
// 2) XSD: valida a saída contra o XSD oficial com python+lxml (pula com aviso se não houver lxml).
// 3) Recusas: dado que o XSD recusaria vira CctXmlError em português, antes de transmitir.
// Dados FICTÍCIOS no caso Ponta Porã (nada de número real de MIC/CRT/NF-e/CPF).
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { spawnSync } from 'child_process';
import { create } from 'xmlbuilder2';
import { buildCctManifestacaoXml, CctManifestacaoInput, CctCarga, CctXmlError, licenca } from './cct-manifestacao-xml';

const RAIZ = join(__dirname, '../../../..');
const EXEMPLOS = join(RAIZ, 'docs/due/exemplos');
const XSD = join(RAIZ, 'docs/due/oficial-2026-11/cct/xsd/xsd/manifesto/ManifestacaoExportacaoPreACDMic.xsd');
let falhas = 0;
const ok = (nome: string, cond: boolean, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${nome}${cond || !extra ? '' : ` — ${extra}`}`); if (!cond) falhas++; };

function normalizar(xml: string): string {
  const limpo = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?xml[\s\S]*?\?>/, '').replace(/>\s+</g, '><').trim();
  return create(limpo).end({ prettyPrint: true, headless: true });
}
/** Exemplo oficial sem os 3 elementos fora do XSD (condutor/tipoDocumento junto do CPF, proprietario/codigoPais
 *  junto do CPF, remetente/registroFiscal junto do CNPJ). */
function exemploCorrigido(arq: string): string {
  return readFileSync(join(EXEMPLOS, arq), 'utf8')
    .replace(/(<numeroCpf>\d+<\/numeroCpf>\s*)<tipoDocumento>CPF<\/tipoDocumento>/, '$1')
    .replace(/(<proprietario>\s*<numeroCpf>\d+<\/numeroCpf>\s*)<codigoPais>BR<\/codigoPais>/, '$1')
    .replace(/(<numeroCnpj>\d+<\/numeroCnpj>\s*)<registroFiscal>\d+<\/registroFiscal>/g, '$1');
}
function compara(nome: string, gerado: string, esperado: string): void {
  const a = normalizar(gerado).split('\n'); const b = normalizar(esperado).split('\n');
  // Tag raiz: a ordem dos atributos (xmlns × xsi:schemaLocation) não tem significado em XML.
  const attrs = (l: string) => (l.match(/\s[\w:]+="[^"]*"/g) || []).map((s) => s.trim()).sort().join(' ');
  if (attrs(a[0] ?? '') === attrs(b[0] ?? '')) { a[0] = b[0] = ''; }
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? '') !== (b[i] ?? '')) { ok(nome, false, `linha ${i + 1}\n   gerado:   ${a[i]}\n   esperado: ${b[i]}`); return; }
  }
  ok(nome, true);
}
function validaXsd(nome: string, xml: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'cct-'));
  const arq = join(dir, 'm.xml'); writeFileSync(arq, xml);
  const py = `import sys\nfrom lxml import etree\ns=etree.XMLSchema(etree.parse(sys.argv[1]))\nd=etree.parse(sys.argv[2])\nif s.validate(d): print('OK')\nelse:\n  [print(e.line, e.message) for e in list(s.error_log)[:5]]\n  sys.exit(1)\n`;
  const r = spawnSync('python', ['-P', '-c', py, XSD, arq], { encoding: 'utf8', cwd: dir });
  if (r.error || /No module named 'lxml'/.test(r.stderr || '')) { console.log(`… ${nome}: XSD não validado (python/lxml ausente)`); return; }
  ok(nome, r.status === 0, (r.stdout + r.stderr).trim());
}

// ── 1) dados dos exemplos oficiais ─────────────────────────────────────────────────────────
const comum = {
  manifestador: { cnpj: '27657485000147' }, paisDestino: 'AR', cidadeDestino: 'BUENOS AIRES', transitoAduaneiroInternacional: true,
  docTransporte: { numero: 'BR337862839', dataEmissao: '2019-07-18' }, localSaida: { urf: '0717700', ra: '7911101' },
  observacoes: 'Teste via SOAP UI XML MIC/DTA Pre-ACD',
  veiculo: {
    chassi: 'ABDA333030030303300', anoFabricacao: 2018, marca: 'Mercedes', capacidadeTracaoT: '9.0',
    truck: { placa: '758i1rn', taraKg: '500', lacres: ['ATT122000', 'ATT122001', 'ATT122002', 'ATT122003'] },
    condutor: { cpf: '07937471719' }, proprietario: { cpf: '07937471719' }, observacoes: 'Veiculo informado via SOAP UI',
  },
  transportador: { apoliceSeguro: { numero: '3454098542', vencimento: '2030-04-30' }, dados: { tipo: 'brasileiroProprio', licencaTNTI: '1234/17', vencimentoLicenca: '2030-12-31' } },
  rota: {
    tempoPercursoHoras: 100, descricao: 'Teste Descrição', cidadePartida: 'BRRIO', cidadeSaida: 'BRRIO', cidadeEntrada: 'ARAOL',
    aduanaEntrada: '003', lugarOperativoEntrada: '60001', cidadeDestino: 'ARAOL', aduanaDestino: '003', lugarOperativoDestino: '60001',
    passagens: [{ pais: 'AR', cidadeEntrada: 'ARAOL', aduanaEntrada: '003', lugarOperativoEntrada: '60001', cidadeSaida: 'ARAOL', aduanaSaida: '003', lugarOperativoSaida: '60001', ordem: 1 }],
  },
} as const;
const cargaEx = (consignatario: CctCarga['consignatario'], nfes: CctCarga['nfes']): CctCarga => ({
  consignatario, remetente: { cnpj: '00000000000272' }, destinatario: { cnpj: '00000000000191' },
  codigoAduanaDestino: '1234567', nomeAduanaDestino: 'Buenos Aires Aduana', paisOrigem: 'BR', valorFOT: '20000', moedaFOT: '220',
  valorSeguro: 1000, moedaSeguro: '220', codigoTipoVolume: '01', qtdVolumes: 100, pesoBrutoKg: '10000.0000',
  descricao: 'Caixa de papel', documentosAnexos: 'Certificado de Origem', nfes,
});
const ex3: CctManifestacaoInput = {
  ...(comum as any), identificacao: 'wSNUuslX',
  carga: cargaEx({ aOrdem: false, nome: 'Jorge Luiz', endereco: 'Rua B, casa 3', idEstrangeiro: 'ABC123456789' },
    [{ chave: '35190700000000002720550900015877031000000001' }, { chave: '35190700000000002720550900015877021000000004' }]),
};
const cont = (numero: string, lacres: string[]) => ({ numero, taraKg: '1243.852', lacres, medida: '40', condicao: 'NA', quantidadeVolumeGraneis: '12.04' });
const ex1: CctManifestacaoInput = {
  ...(comum as any), identificacao: (readFileSync(join(EXEMPLOS, 'cct_pre_acd_exemplo1.xml'), 'utf8').match(/<identificacaoManifestacao>(.*?)</) || [])[1] || '',
  conhecimentos: [{
    numero: 'BR033245559', dataEmissao: '2019-07-18', frete: { moeda: '220', formaPagamento: 'prepaid', valor: 1000 },
    carga: cargaEx({ aOrdem: false, pais: 'AR', nome: 'Jorge Luiz', endereco: 'Rua B, casa 3', idEstrangeiro: 'ABC123456789' }, [
      { chave: '35190700000000002720550900015877031000000001', conteineres: [cont('zqBuhg1fND', ['uYoR9LO9h0Iut', '2Oj6v4GtKfHsP', 'PrcKw2UskgmFl', 'w2rEvz3byXfQZ'])] },
      { chave: '35190700000000002720550900015877021000000004', conteineres: [cont('aBIY28ZU66', ['NAOSEAPLICA'])] },
    ]),
  }],
};
// Os lacres dos exemplos têm 13 caracteres com minúsculas; o builder põe em MAIÚSCULAS (placas/lacres
// são impressos assim). Para o golden, comparar sem diferenciar caixa nesses dois campos.
const semCaixa = (x: string) => x.replace(/<(placa|lacre)>([^<]*)</g, (_m, t, v) => `<${t}>${String(v).toUpperCase()}<`);
compara('golden exemplo 3 (carga própria, sem contêiner)', semCaixa(buildCctManifestacaoXml([ex3])), semCaixa(exemploCorrigido('cct_pre_acd_exemplo3.xml')));
compara('golden exemplo 1 (com conhecimento + contêiner)', semCaixa(buildCctManifestacaoXml([ex1])), semCaixa(exemploCorrigido('cct_pre_acd_exemplo1.xml')));
validaXsd('XSD: exemplo 3 gerado', buildCctManifestacaoXml([ex3]));
validaXsd('XSD: exemplo 1 gerado', buildCctManifestacaoXml([ex1]));

// ── 2) caso no formato de Ponta Porã → Pedro Juan Caballero (FICTÍCIO) ─────────────────────
const pp = (n: number): CctManifestacaoInput => ({
  identificacao: `BR63000000${n}`,
  manifestador: { cpf: '11144477735' },
  paisDestino: 'PY', cidadeDestino: 'PEDRO JUAN CABALLERO', transitoAduaneiroInternacional: false,
  docTransporte: { numero: `BR63000000${n}`, dataEmissao: '2026-11-24' },
  localSaida: { urf: '147800', ra: '1941902' },
  veiculo: {
    chassi: '9BSXXXXXXXXXXXXX1', anoFabricacao: 1987, marca: 'SCANIA', capacidadeTracaoT: '40.00',
    cavalo: { placa: 'abc-1d23', taraKg: '7900.0000' }, reboques: [{ placa: 'XYZ9876', taraKg: 7040 }],
    condutor: { nome: 'CONDUTOR FICTICIO', documento: '1234567', tipoDocumento: 'RG' },
  },
  transportador: { dados: { tipo: 'brasileiroRegular', licencaTNTI: '123456' } },
  conhecimentos: [{
    numero: `BR63000000${n}`, dataEmissao: '2026-11-24', frete: { moeda: '220', formaPagamento: 'collect', valor: '167.00' },
    carga: {
      consignatario: { aOrdem: true, pais: 'PY' }, remetente: { cnpj: '11.222.333/0001-81' },
      destinatario: { nome: 'IMPORTADORA FICTICIA S/A', endereco: 'CALLE FICTICIA 100' },
      nomeAduanaDestino: 'PEDRO JUAN CABALLERO', paisOrigem: 'BR', valorFOT: '32934.65', moedaFOT: '790',
      codigoTipoVolume: '99', qtdVolumes: 1381, pesoBrutoKg: '32358.0440',
      descricao: '1381 VOLUMES/CAIXAS CONFORME NFS EM ANEXO', documentosAnexos: 'DUE: 26BR000000000-0 FATURA COMERCIAL: 1/2026',
      nfes: [{ chave: '50261111222333000181550010000000011000000011' }, { chave: '50261111222333000181550010000000021000000029' }],
    },
  }],
  rota: {
    tempoPercursoHoras: 24, descricao: 'PONTA PORA-MS BRASIL A PEDRO JUAN CABALLERO AMAMBAY PARAGUAY',
    cidadePartida: 'BRPPA', cidadeSaida: 'BRPPA', cidadeEntrada: 'PYPJC', aduanaEntrada: '010', lugarOperativoEntrada: 'ADM4686',
    cidadeDestino: 'PYPJC', aduanaDestino: '010', lugarOperativoDestino: 'ADM4686',
  },
});
const loteXml = buildCctManifestacaoXml([pp(1), pp(2)], { prettyPrint: true });
validaXsd('XSD: lote de 2 carretas Ponta Porã (cavalo+reboque, condutor estrangeiro, CRT)', loteXml);
ok('licença "630019" vira "6300/19"', licenca('630019', 't') === '6300/19');
ok('URF de 6 dígitos ganha zero à esquerda', loteXml.includes('<codigoURF>0147800</codigoURF>'));
ok('placa normalizada (sem hífen, maiúscula)', loteXml.includes('<placa>ABC1D23</placa>'));
ok('frete Collect = 2', loteXml.includes('<formaPagamento>2</formaPagamento>'));
ok('peso com 3 casas', loteXml.includes('<pesoBruto>32358.044</pesoBruto>'));
ok('capacidade com 1 casa', loteXml.includes('<capacidadeTracao>40.0</capacidadeTracao>'));

// ── 3) recusas antes de transmitir ─────────────────────────────────────────────────────────
const recusa = (nome: string, mut: (m: any) => void, trecho: RegExp) => {
  const m: any = JSON.parse(JSON.stringify(pp(1))); mut(m);
  try { buildCctManifestacaoXml([m]); ok(nome, false, 'não recusou'); }
  catch (e: any) { ok(nome, e instanceof CctXmlError && trecho.test(e.message), e.message); }
};
recusa('sem chassi', (m) => { m.veiculo.chassi = ''; }, /chassi: obrigatório/);
recusa('licença em formato errado', (m) => { m.transportador.dados.licencaTNTI = '12345'; }, /licença/);
recusa('truck e cavalo ao mesmo tempo', (m) => { m.veiculo.truck = { placa: 'AAA1111', taraKg: 1 }; }, /truck OU cavalo/);
recusa('cavalo sem reboque', (m) => { m.veiculo.reboques = []; }, /1 a 3 reboques/);
recusa('5 lacres', (m) => { m.veiculo.reboques[0].lacres = ['A', 'B', 'C', 'D', 'E']; }, /4 lacres/);
recusa('NF-e repetida', (m) => { m.conhecimentos[0].carga.nfes.push({ ...m.conhecimentos[0].carga.nfes[0] }); }, /repetida/);
recusa('sem NF-e', (m) => { m.conhecimentos[0].carga.nfes = []; }, /ao menos 1 NF-e/);
recusa('CRT com número inválido', (m) => { m.conhecimentos[0].numero = 'BR123'; }, /conhecimento \(CRT\) inválido/);
recusa('conhecimentos E carga', (m) => { m.carga = m.conhecimentos[0].carga; }, /exatamente um/);
recusa('peso zero', (m) => { m.conhecimentos[0].carga.pesoBrutoKg = 0; }, /peso bruto/);
recusa('capacidade em kg por engano', (m) => { m.veiculo.capacidadeTracaoT = 40000; }, /toneladas/);
recusa('descrição acima de 1000', (m) => { m.conhecimentos[0].carga.descricao = 'X'.repeat(1001); }, /1000/);
try { buildCctManifestacaoXml([pp(1), pp(1)]); ok('identificação repetida no lote', false); } catch (e: any) { ok('identificação repetida no lote', /repetida/.test(e.message)); }

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTodos os testes passaram.');
process.exit(falhas ? 1 : 0);
