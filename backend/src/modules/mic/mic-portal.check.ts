/**
 * Check da "Situação do MIC no Portal" (mic-portal.ts) — SEM rede e SEM banco.
 * Roda com: npx tsx src/modules/mic/mic-portal.check.ts   (exit 0 = tudo ok)
 *
 * A resposta usada tem a FORMA REAL devolvida pelo Portal em 26/11/2026 (consulta do MIC de uma viagem da
 * Colorado, produção), com número, placas, condutor e CNPJ trocados por valores fictícios.
 */
import { caminhoConsultaMic, compararMic, interpretarRespostaMic, naoComparados, NossoMic } from './mic-portal';

let falhas = 0;
function check(nome: string, cond: boolean, detalhe = ''): void {
  if (cond) console.log(`  ✔ ${nome}`);
  else { falhas++; console.error(`  ✘ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}

const respostaReal = {
  documentosTransporte: [{
    numeroDocumentoTransporte: 'BR000000123',
    tipoDocumentoTransporte: 'MIC_DTA',
    numeroRUT: '26BR000000T',
    viaTransporte: { codigo: '07', nome: 'RODOVIARIA' },
    situacaoAtual: 'Concluído',
    dataEmissao: '2026-11-19',
    cpfCnpjTransportador: '11222333000181',
    localOrigem: { responsavel: { codigo: '00394460006930', descricao: 'MINISTERIO DA FAZENDA' } },
    veiculoRodoviario: {
      cpjCnpjResponsavel: '11222333000181',
      veiculo: { nomeCondutor: 'CONDUTOR DE TESTE', documentoCondutor: '1234567', placa: 'AAA1A11', tara: 7900 },
      reboques: [{ placa: 'BBB2B22', tara: 7040 }],
    },
    cargas: [],
  }],
};

const nosso: NossoMic = {
  numero: 'BR000000123', data: '2026-11-19', cavalo: 'aaa-1a11', reboques: ['BBB2B22'],
  condutorDocumentos: ['1.234.567'], transportadorCnpj: '11.222.333/0001-81',
};

console.log('1) caminho da consulta');
check('documentos = NUMERO,DD-MM-AAAA (vírgula codificada)',
  caminhoConsultaMic('br000000123', '2026-11-19') === '/cct/api/ext/documento-transporte/mic?documentos=BR000000123%2C19-11-2026',
  caminhoConsultaMic('br000000123', '2026-11-19'));

console.log('2) resposta real, tudo igual');
const r = interpretarRespostaMic(nosso, respostaReal);
check('encontrado, situação "Concluído", RUT e placas lidos', r.encontrado === true && r.situacao === 'Concluído' && r.rut === '26BR000000T'
  && r.cavalo === 'AAA1A11' && r.reboques.join() === 'BBB2B22', JSON.stringify(r));
check('sem divergência quando só muda pontuação/caixa (placa com hífen, documento e CNPJ com pontos)', r.encontrado === true && r.divergencias.length === 0, JSON.stringify(r.encontrado && r.divergencias));

console.log('3) divergências');
const dCavalo = compararMic({ ...nosso, cavalo: 'ZZZ9Z99' }, respostaReal.documentosTransporte[0]);
check('placa do cavalo diferente → 1 divergência', dCavalo.length === 1 && dCavalo[0].campo === 'Placa do cavalo' && dCavalo[0].portal === 'AAA1A11', JSON.stringify(dCavalo));
const dReb = compararMic({ ...nosso, reboques: [] }, respostaReal.documentosTransporte[0]);
check('reboque no Portal e não aqui → divergência', dReb.length === 1 && dReb[0].campo.startsWith('Reboque') && dReb[0].aqui === '—', JSON.stringify(dReb));
const dCond = compararMic({ ...nosso, condutorDocumentos: ['7654321'] }, respostaReal.documentosTransporte[0]);
check('condutor diferente → divergência', dCond.length === 1 && dCond[0].campo === 'Documento do condutor', JSON.stringify(dCond));
const dTr = compararMic({ ...nosso, transportadorCnpj: '99888777000166' }, respostaReal.documentosTransporte[0]);
check('transportador diferente → divergência', dTr.length === 1 && dTr[0].campo === 'CNPJ do transportador', JSON.stringify(dTr));
const dVazio = compararMic({ ...nosso, cavalo: null, condutorDocumentos: [], transportadorCnpj: null, reboques: ['BBB2B22'] }, respostaReal.documentosTransporte[0]);
check('dado que falta AQUI não vira divergência inventada (só o que dá para comparar)', dVazio.length === 0, JSON.stringify(dVazio));
const nc = naoComparados({ ...nosso, cavalo: null, condutorDocumentos: [], transportadorCnpj: null, reboques: ['BBB2B22'] }, respostaReal.documentosTransporte[0]);
check('…e a tela é avisada do que NÃO foi comparado (não diz "tudo confere")', nc.join() === 'placa do cavalo,documento do condutor,CNPJ do transportador', nc.join());
check('tudo preenchido → nada fica sem comparar', naoComparados(nosso, respostaReal.documentosTransporte[0]).length === 0);

console.log('3b) revisão 26/11/2026 — achado 5');
const dCpfECedula = compararMic({ ...nosso, condutorDocumentos: ['123.456.789-01', '1.234.567'] }, respostaReal.documentosTransporte[0]);
check('MIC com CPF e cadastro com a cédula: Portal com a cédula NÃO acusa divergência', dCpfECedula.length === 0, JSON.stringify(dCpfECedula));
const dSubst = compararMic({ ...nosso, cavalo: 'ZZZ9Z99', substituto: 'AAA1A11' }, respostaReal.documentosTransporte[0]);
check('viagem saiu com o caminhão SUBSTITUTO: não acusa a placa do cavalo', dSubst.length === 0, JSON.stringify(dSubst));

console.log('4) MIC que o Portal não tem');
const nao = interpretarRespostaMic(nosso, { documentosTransporte: [], mensagens: [{ codigo: 'CCTR-ER0000', mensagem: 'Documento não encontrado.' }] });
check('não encontrado, com a mensagem do Portal', nao.encontrado === false && nao.mensagens[0] === 'CCTR-ER0000 — Documento não encontrado.', JSON.stringify(nao));
const outro = interpretarRespostaMic(nosso, { documentosTransporte: [{ ...respostaReal.documentosTransporte[0], numeroDocumentoTransporte: 'BR999999999' }] });
check('documento de OUTRO número na resposta não é confundido com o nosso', outro.encontrado === false);
check('resposta vazia/nula não quebra', interpretarRespostaMic(nosso, null).encontrado === false);

console.log(falhas === 0 ? '\nTODOS OS CENÁRIOS OK' : `\n${falhas} FALHA(S)`);
process.exit(falhas === 0 ? 0 : 1);
