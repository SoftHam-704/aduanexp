// Testes do builder/validador do MDF-e SEM DADO INVENTADO (27/11/2026) — roda com:
//   npx tsx src/modules/mdfe/mdfe-payload.check.ts
// Dados FICTÍCIOS (CNPJs/CPFs com DV válido gerados para teste; nenhuma chave real).
import { buildMdfePayload, MdfeInput, MdfePayloadError, codigoRodado, codigoCarroceria, normalizarCiot } from './mdfe-payload';
import { validarMdfe, cnpjValido } from './mdfe.validator';

let falhas = 0;
const ok = (n: string, c: boolean, x = '') => { console.log(`${c ? '✓' : '✗'} ${n}${c ? '' : ` — ${x}`}`); if (!c) falhas++; };

// Chave de NF-e com DV válido (módulo 11) a partir de 43 dígitos.
function chave(base43: string): string {
  let soma = 0; let peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(base43[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11; return base43 + String(r < 2 ? 0 : 11 - r);
}
const EMIT_CNPJ = '11222333000181';        // DV válido
const TRANSP_CNPJ = '45997418000153';      // DV válido (terceiro, dono do cavalo e da carreta)
const SEG_CNPJ = '33065699000127';         // DV válido (seguradora fictícia)

const base = (): MdfeInput => ({
  ambiente: 'homologacao',
  cab: {
    serie: 1, numero: 150, tipo_emitente: 2, uf_inicio: 'SP', uf_fim: 'MS',
    municipio_carga_ibge: '3550308', municipio_carga_nome: 'SAO PAULO',
    municipio_descarga_ibge: '5006606', municipio_descarga_nome: 'PONTA PORA',
    municipio_carga_uf: 'SP', municipio_descarga_uf: 'MS',
    produto_predominante: 'MERCADORIAS DIVERSAS', tipo_carga: '05', ncm_predominante: '22021000', cep_carrega: '01001000', cep_descarrega: '79906072',
    valor_carga: 100000, peso_carga: 29920, unidade_peso: 1,
    seguro: { resp: 2, resp_doc: TRANSP_CNPJ, seguradora_nome: 'SEGUROS FICTICIOS S/A', seguradora_cnpj: SEG_CNPJ, apolice: '123456', averbacoes: ['AVB0001'] },
    ciot: { numero: '520.050.255.088/1234', doc: TRANSP_CNPJ },
    pagamento: { doc: TRANSP_CNPJ, nome: 'TRANSPORTADORA FICTICIA LTDA', valor_frete: 4500, valor_contrato: 4500, ind: 0, banco: '237', agencia: '1234' },
  },
  emitente: { razao_social: 'EXPORTADORA FICTICIA LTDA', cnpj: EMIT_CNPJ, inscricao_estadual: '283586010', endereco: 'RUA A', numero: '751', bairro: 'CENTRO', cidade_nome: 'PONTA PORA', cidade_ibge: '5006606', cep: '79906072', uf: 'MS' },
  veiculo: { placa: 'atx-7758', uf: 'MS', tara_kg: 7900, tipo_rodado: 'CAMINHAO TRATOR', tipo_carroceria: null,
    proprietario_nome: 'TRANSPORTADORA FICTICIA LTDA', proprietario_doc: TRANSP_CNPJ, proprietario_rntrc: '12345678', proprietario_tipo: 'ETC' },
  reboques: [{ placa: 'HTS5897', uf: 'MS', tara_kg: 7040, capacidade_kg: 33000, tipo_carroceria: 'C. ABERTA',
    proprietario_nome: 'TRANSPORTADORA FICTICIA LTDA', proprietario_doc: TRANSP_CNPJ, proprietario_rntrc: '12345678', proprietario_tipo: 'ETC' }],
  condutores: [{ nome: 'CONDUTOR FICTICIO', cpf: '11144477735' }],
  documentos: [{ tipo: 'NFE', chave: chave('3526115532598900010355000003422149154133742'), peso: 29920 }],
});

ok('CNPJs de teste têm DV válido', [EMIT_CNPJ, TRANSP_CNPJ, SEG_CNPJ].every(cnpjValido));
ok('CIOT com máscara e verificação vira 12 dígitos', normalizarCiot('520.050.255.088/1234') === '520050255088');
ok('"CAMINHAO TRATOR" = tpRod 03', codigoRodado('CAMINHAO TRATOR') === '03');
ok('cavalo sem carroceria = tpCar 00 (não aplicável)', codigoCarroceria(null, '03') === '00');
ok('"C. ABERTA" = tpCar 01', codigoCarroceria('C. ABERTA') === '01');
ok('cartões do cadastro de veículo viram código (Cavalo mecânico/Truck/Toco/VAN/Utilitário/Outros)', codigoRodado('Cavalo mecânico') === '03' && codigoRodado('Truck') === '01' && codigoRodado('Toco') === '02' && codigoRodado('VAN') === '04' && codigoRodado('Utilitário') === '05' && codigoRodado('Outros') === '06');
ok('cartões de carroceria viram código', codigoCarroceria('Não aplicável') === '00' && codigoCarroceria('Aberta') === '01' && codigoCarroceria('Fechada/Baú') === '02' && codigoCarroceria('Granelera') === '03' && codigoCarroceria('Porta-contêiner') === '04' && codigoCarroceria('Sider') === '05');
ok('carroceria "0" do legado = NÃO informada (reboque → null; cavalo → 00 pelo fato)', codigoCarroceria('0') === null && codigoCarroceria('0', '03') === '00' && codigoCarroceria('00') === '00');
ok('texto desconhecido NÃO vira código', codigoRodado('XYZ') === null && codigoCarroceria('XYZ') === null);

const inp = base();
ok('caso completo: sem pendências', validarMdfe(inp).length === 0, JSON.stringify(validarMdfe(inp)));
const p: any = buildMdfePayload(inp);
const txt = JSON.stringify(p);
const rodo = p.infMDFe.infModal.rodo;
ok('nenhum dado fictício (Bradesco/0000000000/NAO INFORMADO/9999999/ISENTO)', !/BRADESCO|0000000000|NAO INFORMADO|9999999|ISENTO/.test(txt));
ok('seguro REAL vai no XML', p.infMDFe.seg?.[0]?.infSeg?.CNPJ === SEG_CNPJ && p.infMDFe.seg[0].nApol === '123456' && p.infMDFe.seg[0].nAver[0] === 'AVB0001' && p.infMDFe.seg[0].infResp.respSeg === 2 && p.infMDFe.seg[0].infResp.CNPJ === TRANSP_CNPJ);
ok('CIOT em infANTT.infCIOT com 12 dígitos', rodo.infANTT?.infCIOT?.[0]?.CIOT === '520050255088' && rodo.infANTT.infCIOT[0].CNPJ === TRANSP_CNPJ);
ok('sem contratante inventado (carga própria)', !rodo.infANTT?.infContratante);
ok('reboque presente com tara/capKG/tpCar', rodo.veicReboque?.[0]?.placa === 'HTS5897' && rodo.veicReboque[0].tara === 7040 && rodo.veicReboque[0].capKG === 33000 && rodo.veicReboque[0].tpCar === '01');
ok('tração: tara do cadastro, tpRod 03, tpCar 00, placa sem hífen', rodo.veicTracao.tara === 7900 && rodo.veicTracao.tpRod === '03' && rodo.veicTracao.tpCar === '00' && rodo.veicTracao.placa === 'ATX7758');
ok('prop do terceiro com RNTRC', rodo.veicTracao.prop?.CNPJ === TRANSP_CNPJ && rodo.veicTracao.prop.RNTRC === '12345678' && rodo.veicTracao.prop.tpProp === 2);
ok('descarga = Ponta Porã (não o município de carga)', p.infMDFe.infDoc.infMunDescarga[0].cMunDescarga === '5006606');

ok('prodPred com tpCarga/xProd/NCM e lotação (1 documento)', p.infMDFe.prodPred?.tpCarga === '05' && p.infMDFe.prodPred.xProd === 'MERCADORIAS DIVERSAS' && p.infMDFe.prodPred.NCM === '22021000' && p.infMDFe.prodPred.infLotacao?.infLocalCarrega?.CEP === '01001000' && p.infMDFe.prodPred.infLotacao.infLocalDescarrega.CEP === '79906072');
ok('sem data de início informada: dhIniViagem omitido (não presume)', p.infMDFe.ide.dhIniViagem === undefined);
ok('ETC = tpProp 2 (empresa)', rodo.veicTracao.prop.tpProp === 2);
{ const t = base(); t.cab.unidade_peso = 2; ok('TON converte kg→t (29920 kg = 29.92 t)', (buildMdfePayload(t) as any).infMDFe.tot.qCarga === 29.92); }
{ const t = base(); t.documentos.push({ tipo: 'NFE', chave: chave('3526115532598900010355000003422149154133743'), peso: 100 }); ok('2 documentos: sem infLotacao', !(buildMdfePayload(t) as any).infMDFe.prodPred.infLotacao); }

// infPag / NCM na carga lotação (NT 2025.001, rejeições 301 e 302)
{ const ip = (rodo.infANTT as any)?.infPag?.[0];
  ok('lotação: infPag com CNPJ, Comp tpComp 04, vContrato, indPag e infBanc', ip?.CNPJ === TRANSP_CNPJ && ip.Comp?.[0]?.tpComp === '04' && ip.Comp[0].vComp === 4500 && ip.vContrato === 4500 && ip.indPag === 0 && ip.infBanc?.codBanco === '237' && ip.infBanc.codAgencia === '1234'); }
{ const t = base(); t.documentos.push({ tipo: 'NFE', chave: chave('3526115532598900010355000003422149154133743'), peso: 100 }); t.cab.pagamento = null;
  ok('2 documentos: infPag não é exigido', !(buildMdfePayload(t) as any).infMDFe.infModal.rodo.infANTT?.infPag); }
{ const t = base(); t.cab.pagamento!.pix = 'chave@pix.com'; t.cab.pagamento!.banco = ''; t.cab.pagamento!.agencia = '';
  ok('PIX vai em infBanc/PIX', (buildMdfePayload(t) as any).infMDFe.infModal.rodo.infANTT.infPag[0].infBanc.PIX === 'chave@pix.com'); }
{ const t = base(); t.cab.pagamento = null; let barrou = false; try { buildMdfePayload(t); } catch (e) { barrou = e instanceof MdfePayloadError; } ok('lotação sem pagamento: payload recusa (302)', barrou); }
{ const t = base(); t.cab.ncm_predominante = null; let barrou = false; try { buildMdfePayload(t); } catch (e) { barrou = e instanceof MdfePayloadError; } ok('lotação sem NCM: payload recusa (301)', barrou); }

// Sem seguro em carga própria: simplesmente não vai (nada de fallback).
const semSeg = base(); semSeg.cab.seguro = null;
ok('carga própria sem seguro: sem grupo seg', !(buildMdfePayload(semSeg) as any).infMDFe.seg);

// Pendências (o que antes era inventado agora é barrado)
const pend = (mut: (x: MdfeInput) => void, re: RegExp, nome: string) => {
  const x = base(); mut(x);
  const e = validarMdfe(x).map((m) => m.mensagem).join(' | ');
  ok(nome, re.test(e), e || '(nenhuma pendência)');
};
pend((x) => { x.cab.pagamento = null; }, /Pagamento do frete: informe o CPF\/CNPJ/, 'lotação sem pagamento → barra (302)');
pend((x) => { x.cab.pagamento!.valor_frete = 0; }, /valor do frete/, 'lotação sem valor do frete → barra');
pend((x) => { x.cab.pagamento!.ind = null; }, /à vista ou a prazo/, 'lotação sem forma de pagamento → barra');
pend((x) => { x.cab.pagamento!.pix = 'x@y.com'; }, /UMA forma/, 'PIX + banco ao mesmo tempo → barra');
pend((x) => { x.cab.ncm_predominante = null; }, /NCM do produto predominante \(rejeição 301\)|exige o NCM/, 'lotação sem NCM → barra (301)');
pend((x) => { x.veiculo.tara_kg = null; }, /TARA em kg/, 'sem tara → barra (antes: 1.000 kg inventados)');
pend((x) => { x.veiculo.tara_kg = 17; }, /TARA em kg/, 'tara "17" → barra (antes: virava 17.000 kg por palpite)');
pend((x) => { x.veiculo.tipo_rodado = null; }, /tipo de rodado/, 'sem tipo de rodado → barra (antes: Truck)');
pend((x) => { x.reboques[0].tipo_carroceria = null; }, /carroceria/, 'reboque sem carroceria → barra (antes: Aberta)');
pend((x) => { x.reboques[0].capacidade_kg = null; }, /CAPACIDADE/, 'reboque sem capacidade → barra');
pend((x) => { x.cab.municipio_descarga_ibge = null; }, /DESCARREGAMENTO/, 'sem município de descarga → barra (antes: copiava o de carga)');
pend((x) => { x.emitente.inscricao_estadual = ''; }, /Inscrição estadual/, 'sem IE → barra (antes: "ISENTO")');
pend((x) => { x.emitente.bairro = ''; }, /Bairro/, 'sem bairro → barra (antes: "NAO INFORMADO")');
pend((x) => { x.veiculo.proprietario_rntrc = ''; }, /RNTRC do proprietário/, 'terceiro sem RNTRC → barra');
pend((x) => { x.cab.seguro!.seguradora_nome = 'NOME DE SEGURADORA COM MAIS DE TRINTA CARACTERES'; }, /até 30/, 'nome da seguradora > 30 → barra (não corta sozinho)');
pend((x) => { x.cab.seguro!.seguradora_cnpj = '11111111111111'; }, /CNPJ da seguradora/, 'CNPJ de seguradora inválido → barra');
pend((x) => { x.cab.ciot = { numero: '123', doc: TRANSP_CNPJ }; }, /12 dígitos/, 'CIOT curto → barra');
pend((x) => { x.cab.tipo_emitente = 1; x.cab.rntrc = '12345678'; }, /CONTRATANTE real/, 'prestador sem contratante → barra (antes: o próprio emitente)');
pend((x) => { x.cab.tipo_emitente = 1; }, /CT-e, não NF-e/, 'prestador com NF-e → barra (638)');
pend((x) => { x.veiculo.proprietario_tipo = 'TAC'; }, /agregado, TAC independente/, '"TAC" sem qualificação → barra (antes: virava "Outros")');
pend((x) => { x.documentos[0].peso = null; }, /sem peso bruto/, 'documento sem peso → barra (antes: somava zero)');
pend((x) => { x.cab.municipio_carga_uf = 'MS'; }, /não é da UF de início/, 'município de carga de outra UF → barra');
pend((x) => { x.cab.tipo_carga = null; }, /tipo de carga/, 'sem tipo de carga → barra');
pend((x) => { x.cab.cep_descarrega = ''; }, /DESCARREGAMENTO/, '1 documento sem CEP de descarga → barra');
pend((x) => { x.veiculo.proprietario_rntrc = '046276758'; }, /8 dígitos/, 'RNTRC com 9 dígitos → barra');

// O builder também recusa (defesa em profundidade), nunca preenche
try { const x = base(); x.veiculo.tara_kg = null; buildMdfePayload(x); ok('builder recusa sem tara', false); }
catch (e) { ok('builder recusa sem tara (MdfePayloadError)', e instanceof MdfePayloadError); }

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTodos os testes passaram.');
process.exit(falhas ? 1 : 0);
