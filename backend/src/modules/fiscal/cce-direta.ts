/**
 * Carta de Correção DIRETA à SEFAZ (sem a ACBr API) — montagem e assinatura do evento 110110.
 *
 * Por que existe: em 03/12/2026 a ACBr API passou a entregar a CC-e de uma NF-e de MS à SVRS
 * (rejeição 582), enquanto a autorização ia corretamente à SEFAZ-MS.
 *
 * Só montagem PURA: não lê certificado, não grava e não transmite.
 *
 * O XML sai já na forma canônica (C14N 1.0) — sem espaços entre tags, namespace antes dos
 * atributos, elementos vazios expandidos no SignedInfo —, então o digest é calculado sobre a
 * própria string. Prova: cce-direta.check.ts reproduz o digest e valida a assinatura de um XML real.
 */
import { createHash, createSign } from 'crypto';

export const NS_NFE = 'http://www.portalfiscal.inf.br/nfe';
const NS_DS = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

export const COND_USO_CCE =
  'A Carta de Correção é disciplinada pelo § 1º-A do art. 7º do Convênio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularização de erro ocorrido na emissão de documento fiscal, desde que o erro não esteja relacionado com: I - as variáveis que determinam o valor do imposto tais como: base de cálculo, alíquota, diferença de preço, quantidade, valor da operação ou da prestação; II - a correção de dados cadastrais que implique mudança do remetente ou do destinatário; III - a data de emissão ou de saída.';

export interface CceDireta {
  chave: string;
  correcao: string;
  sequencia: number;      // 1..20
  dhEvento: string;       // AAAA-MM-DDThh:mm:ss-04:00
  tpAmb: 1 | 2;
}

const texto = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** infEvento SEM o xmlns (como vai dentro de <evento>). */
export function montarInfEvento(e: CceDireta): { id: string; xml: string } {
  if (!/^\d{44}$/.test(e.chave)) throw new Error('Chave de acesso precisa ter 44 dígitos.');
  const correcao = e.correcao.trim();
  if (correcao.length < 15 || correcao.length > 1000) throw new Error('A correção precisa ter de 15 a 1000 caracteres.');
  if (/[\r\n\t]/.test(correcao)) throw new Error('A correção não pode ter quebra de linha nem tabulação.');
  if (!Number.isInteger(e.sequencia) || e.sequencia < 1 || e.sequencia > 20) throw new Error('Sequência do evento deve ser de 1 a 20.');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:00$/.test(e.dhEvento)) throw new Error('Data do evento fora do formato AAAA-MM-DDThh:mm:ss-04:00.');
  const id = `ID110110${e.chave}${String(e.sequencia).padStart(2, '0')}`;
  const xml = `<infEvento Id="${id}"><cOrgao>${e.chave.slice(0, 2)}</cOrgao><tpAmb>${e.tpAmb}</tpAmb>`
    + `<CNPJ>${e.chave.slice(6, 20)}</CNPJ><chNFe>${e.chave}</chNFe><dhEvento>${e.dhEvento}</dhEvento>`
    + `<tpEvento>110110</tpEvento><nSeqEvento>${e.sequencia}</nSeqEvento><verEvento>1.00</verEvento>`
    + `<detEvento versao="1.00"><descEvento>Carta de Correção</descEvento><xCorrecao>${texto(correcao)}</xCorrecao>`
    + `<xCondUso>${COND_USO_CCE}</xCondUso></detEvento></infEvento>`;
  return { id, xml };
}

export function digestInfEvento(infEvento: string): string {
  const canonico = infEvento.replace('<infEvento ', `<infEvento xmlns="${NS_NFE}" `);
  return createHash('sha1').update(canonico, 'utf8').digest('base64');
}

/** SignedInfo na forma canônica (é exatamente o que se assina). */
export function signedInfoCanonico(id: string, digest: string): string {
  const alg = (tag: string, uri: string) => `<${tag} Algorithm="${uri}"></${tag}>`;
  return `<SignedInfo xmlns="${NS_DS}">${alg('CanonicalizationMethod', C14N)}${alg('SignatureMethod', `${NS_DS}rsa-sha1`)}`
    + `<Reference URI="#${id}"><Transforms>${alg('Transform', `${NS_DS}enveloped-signature`)}${alg('Transform', C14N)}</Transforms>`
    + `${alg('DigestMethod', `${NS_DS}sha1`)}<DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
}

/** <evento> assinado (RSA-SHA1, enveloped — padrão do leiaute da NF-e). */
export function montarEventoAssinado(e: CceDireta, chavePrivadaPem: string, certificadoBase64: string): string {
  const inf = montarInfEvento(e);
  const si = signedInfoCanonico(inf.id, digestInfEvento(inf.xml));
  const assinatura = createSign('RSA-SHA1').update(si, 'utf8').sign(chavePrivadaPem, 'base64');
  return `<evento xmlns="${NS_NFE}" versao="1.00">${inf.xml}<Signature xmlns="${NS_DS}">`
    + si.replace(` xmlns="${NS_DS}"`, '')
    + `<SignatureValue>${assinatura}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certificadoBase64}</X509Certificate></X509Data></KeyInfo></Signature></evento>`;
}

/** Envelope SOAP 1.2 do NFeRecepcaoEvento4. */
export function montarEnvelope(eventoAssinado: string, idLote: string): string {
  return '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>'
    + '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">'
    + `<envEvento xmlns="${NS_NFE}" versao="1.00"><idLote>${idLote}</idLote>${eventoAssinado}</envEvento>`
    + '</nfeDadosMsg></soap12:Body></soap12:Envelope>';
}
