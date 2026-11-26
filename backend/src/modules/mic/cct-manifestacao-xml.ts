import { create } from 'xmlbuilder2';
import type { XMLBuilder } from 'xmlbuilder2/lib/interfaces';

/**
 * Builder do XML da MANIFESTAÇÃO DE DADOS DE EMBARQUE de um MIC/DTA PRÉ-ACD no CCT (Portal Único) —
 * corpo do `POST {base}/cct/api/ext/carga/manifestacao-dados-embarque-pre-acd` (perfil TRANSPORT).
 *
 * Fonte da verdade: XSD oficial `docs/due/oficial-2026-11/cct/xsd/xsd/manifesto/ManifestacaoExportacaoPreACDMic.xsd`
 * (+ TipoSimples.xsd). A ORDEM dos elementos segue o XSD (`sequence`) — não reordenar.
 *
 * ⚠️ Os EXEMPLOS oficiais (docs/due/exemplos/cct_pre_acd_exemplo{1,3}.xml) NÃO passam no próprio XSD:
 * trazem condutor com CPF **e** tipoDocumento, proprietário com CPF **e** codigoPais, remetente com CNPJ
 * **e** registroFiscal — o XSD é `choice` (um OU outro). Este builder segue o XSD; o golden compara
 * contra os exemplos com esses 3 elementos removidos (ver cct-manifestacao-xml.check.ts).
 *
 * Levantamento do caso real (manifestação da Colorado Transportes, 24/11/2026) em
 * docs/due/CCT_MANIFESTACAO_2026-11-26.md. Função pura: não lê banco, não chama rede.
 */

const NS = 'http://www.pucomex.serpro.gov.br/cct';
const NS_XSI = 'http://www.w3.org/2001/XMLSchema-instance';

/** NUMERIC do pg chega como string — aceitar os dois. */
export type NumLike = number | string;

export class CctXmlError extends Error {}

/** Placa/tara (kg)/lacres de um truck ou reboque. Cavalo não tem lacre no XSD. */
export interface CctUnidade { placa: string; taraKg: NumLike; lacres?: string[] }

/** Condutor brasileiro → só CPF. Estrangeiro (ex.: paraguaio) → nome + documento + tipo (≤3, ex. "RG"). */
export type CctCondutor = { cpf: string } | { nome: string; documento: string; tipoDocumento: string };

/** Só quando o transportador NÃO é o proprietário do veículo. */
export type CctProprietario =
  | { cpf: string } | { cnpj: string }
  | { idFiscal: string; nome: string; endereco: string; pais: string };

/** As 6 variantes do XSD (nacionalidade × tipo de transporte). Datas em AAAA-MM-DD. */
export type CctTransportadorTipo =
  | { tipo: 'brasileiroRegular'; licencaTNTI: string }
  | { tipo: 'brasileiroProprio'; licencaTNTI: string; vencimentoLicenca?: string }
  | { tipo: 'brasileiroOcasional'; autorizacaoOcasional: string; vencimentoAutorizacao?: string; cpf?: string; cnpj?: string }
  | { tipo: 'estrangeiroRegular'; idFiscal: string; pais: string; licencaOriginaria?: string; vencimentoLicencaOriginaria?: string; endereco: string; licencaComplementarTETI: string }
  | { tipo: 'estrangeiroProprio'; idFiscal: string; pais: string; licencaOriginaria?: string; vencimentoLicencaOriginaria?: string; endereco: string; nome: string; licencaComplementarTETI: string }
  | { tipo: 'estrangeiroOcasional'; idFiscal: string; pais: string; licencaOriginaria?: string; endereco: string; nome: string; autorizacaoOcasional: string; vencimentoAutorizacao?: string };

export interface CctTransportador { apoliceSeguro?: { numero: string; vencimento?: string }; dados: CctTransportadorTipo }

export interface CctConteiner { numero: string; taraKg: NumLike; lacres?: string[]; medida: string; condicao: string; quantidadeVolumeGraneis: NumLike }

export interface CctCarga {
  consignatario: { aOrdem: boolean; pais?: string; nome?: string; endereco?: string; idEstrangeiro?: string };
  remetente: { cnpj: string } | { cpf: string } | { nome: string; endereco: string; registroFiscal: string };
  destinatario: { cnpj: string } | { nome: string; endereco: string };
  codigoAduanaDestino?: string;
  nomeAduanaDestino: string;
  /** ISO alfa-2 (BR). */
  paisOrigem: string;
  valorFOT: NumLike;
  /** Código Siscomex da moeda (790 = Real, 220 = Dólar dos EUA). */
  moedaFOT: string;
  valorSeguro?: NumLike;
  moedaSeguro?: string;
  /** Tabela "Tipo de Embalagem" (ex.: 99 = BULTOS / outros). */
  codigoTipoVolume: string;
  qtdVolumes?: number;
  pesoBrutoKg: NumLike;
  /** Marca, números dos volumes e descrição (≤1000). */
  descricao: string;
  /** Texto livre (≤400) — ex.: "DUE: 26BR… FATURA COMERCIAL: 86/2026". */
  documentosAnexos: string;
  /** Chaves das NF-e 7501 do caminhão (1..100). */
  nfes: { chave: string; conteineres?: CctConteiner[] }[];
}

export interface CctConhecimento {
  /** Nº do CRT (2 letras + 9 dígitos, ex.: BR630004126). */
  numero: string;
  dataEmissao: string;
  /** O XSD só aceita moeda em dólar no frete (MoedaDolarDosEUA). */
  frete: { moeda: string; formaPagamento: 'prepaid' | 'collect'; valor: NumLike };
  carga: CctCarga;
  /** tipo 1..3 (domínio do Portal). */
  documentosAnexo?: { numero: string; tipo: 1 | 2 | 3 }[];
}

export interface CctRota {
  tempoPercursoHoras: number;
  descricao: string;
  /** UN/LOCODE de 5 letras (BRPPA, PYPJC…). */
  cidadePartida: string; cidadeSaida: string; cidadeEntrada: string;
  aduanaEntrada: string; lugarOperativoEntrada: string;
  cidadeDestino: string; aduanaDestino: string; lugarOperativoDestino: string;
  passagens?: { pais: string; cidadeEntrada: string; aduanaEntrada: string; lugarOperativoEntrada: string; cidadeSaida: string; aduanaSaida: string; lugarOperativoSaida: string; ordem: number }[];
}

export interface CctManifestacaoInput {
  /** Identificação local de cada manifestação no lote (≤50; o Portal não guarda — usar o nº do MIC). */
  identificacao: string;
  manifestador: { cpf: string } | { cnpj: string };
  /** AR | BO | CL | PY | UY … (enumeração PaisDestinoMIC). */
  paisDestino: string;
  cidadeDestino: string;
  transitoAduaneiroInternacional: boolean;
  /** Nº e data do MIC/DTA. */
  docTransporte: { numero: string; dataEmissao: string };
  /** URF (7) + recinto alfandegado (7) de saída — fixo por corredor (Ponta Porã: 0147800 / 1941902). */
  localSaida: { urf: string; ra: string };
  /** Campo 40 do MIC (≤250). */
  observacoes?: string;
  veiculo: {
    chassi: string; anoFabricacao: number; marca: string;
    /** Toneladas, 1 casa (ex.: 40.0). */
    capacidadeTracaoT: NumLike;
    /** Truck (1 unidade) OU cavalo + 1..3 reboques. */
    truck?: CctUnidade;
    cavalo?: { placa: string; taraKg: NumLike };
    reboques?: CctUnidade[];
    condutor: CctCondutor;
    proprietario?: CctProprietario;
    observacoes?: string;
  };
  transportador: CctTransportador;
  /**
   * XSD: `choice` entre `conhecimentos` e `carga`. Pela tela do Portal ("O transportador é o exportador?"):
   * transportador ≠ exportador → há CRT → `conhecimentos` (caso da Colorado); transportador = exportador
   * (transporte próprio, sem CRT) → `carga`. Informar exatamente UM dos dois.
   */
  conhecimentos?: CctConhecimento[];
  carga?: CctCarga;
  rota: CctRota;
}

// ── formatação conforme TipoSimples.xsd ──────────────────────────────────────────────────────

function numero(v: NumLike, campo: string): number {
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) throw new CctXmlError(`${campo}: valor numérico inválido (${v}).`);
  return n;
}
/** Decimal com N casas fixas, sem separador de milhar. */
export function dec(v: NumLike, casas: number, campo: string): string {
  const n = numero(v, campo);
  if (n < 0) throw new CctXmlError(`${campo}: não pode ser negativo.`);
  return n.toFixed(casas);
}
const so = (s: string) => String(s ?? '').replace(/\D/g, '');
const txt = (s: string, max: number, campo: string) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!t) throw new CctXmlError(`${campo}: obrigatório.`);
  if (t.length > max) throw new CctXmlError(`${campo}: máximo ${max} caracteres (tem ${t.length}).`);
  return t;
};
const placa = (p: string, campo: string) => {
  const t = String(p ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!/^[0-9A-Z]{1,15}$/.test(t)) throw new CctXmlError(`${campo}: placa inválida (${p}).`);
  return t;
};
const data = (d: string, campo: string) => {
  const t = String(d ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) throw new CctXmlError(`${campo}: data no formato AAAA-MM-DD (${d}).`);
  return t;
};
/** Licença TNTI/TETI no formato NNNN/NN. Aceita "630019" (como o Portal exibe) e devolve "6300/19". */
export function licenca(l: string, campo: string): string {
  const d = so(l);
  if (d.length !== 6) throw new CctXmlError(`${campo}: licença deve ter 6 dígitos no formato NNNN/NN (${l}).`);
  return `${d.slice(0, 4)}/${d.slice(4)}`;
}
const cpf = (c: string, campo: string) => { const d = so(c); if (d.length !== 11) throw new CctXmlError(`${campo}: CPF inválido.`); return d; };
const cnpj = (c: string, campo: string) => { const d = so(c); if (d.length !== 14) throw new CctXmlError(`${campo}: CNPJ inválido.`); return d; };
const lacres = (el: XMLBuilder, ls: string[] | undefined, campo: string) => {
  const v = (ls || []).map((l) => String(l).toUpperCase().replace(/[^0-9A-Z]/g, '')).filter(Boolean);
  if (!v.length) return;
  if (v.length > 4) throw new CctXmlError(`${campo}: no máximo 4 lacres.`);
  const lc = el.ele('lacres');
  for (const l of v) lc.ele('lacre').txt(l.slice(0, 15));
};

// ── blocos ──────────────────────────────────────────────────────────────────────────────────

function carga(parent: XMLBuilder, c: CctCarga, ctx: string): void {
  const el = parent.ele('carga');
  const co = el.ele('consignatario');
  co.ele('indConsignadoAOrdem').txt(c.consignatario.aOrdem ? 'S' : 'N');
  if (c.consignatario.pais) co.ele('pais').txt(c.consignatario.pais.toUpperCase());
  if (c.consignatario.nome) co.ele('nome').txt(txt(c.consignatario.nome, 60, `${ctx} consignatário`));
  if (c.consignatario.endereco) co.ele('endereco').txt(txt(c.consignatario.endereco, 120, `${ctx} endereço do consignatário`));
  if (c.consignatario.idEstrangeiro) co.ele('idEstrangeiro').txt(c.consignatario.idEstrangeiro);

  const re = el.ele('remetente');
  if ('cnpj' in c.remetente) re.ele('numeroCnpj').txt(cnpj(c.remetente.cnpj, `${ctx} remetente`));
  else if ('cpf' in c.remetente) re.ele('numeroCpf').txt(cpf(c.remetente.cpf, `${ctx} remetente`));
  else {
    re.ele('nome').txt(txt(c.remetente.nome, 60, `${ctx} remetente`));
    re.ele('endereco').txt(txt(c.remetente.endereco, 120, `${ctx} endereço do remetente`));
    re.ele('registroFiscal').txt(txt(c.remetente.registroFiscal, 14, `${ctx} registro fiscal do remetente`));
  }

  const de = el.ele('destinatario');
  if ('cnpj' in c.destinatario) de.ele('numeroCnpj').txt(cnpj(c.destinatario.cnpj, `${ctx} destinatário`));
  else {
    de.ele('nome').txt(txt(c.destinatario.nome, 60, `${ctx} destinatário`));
    de.ele('endereco').txt(txt(c.destinatario.endereco, 120, `${ctx} endereço do destinatário`));
  }

  if (c.codigoAduanaDestino) el.ele('codigoAduanaDestino').txt(c.codigoAduanaDestino);
  el.ele('nomeAduanaDestino').txt(txt(c.nomeAduanaDestino, 60, `${ctx} aduana de destino`));
  el.ele('paisOrigemMercadorias').txt(c.paisOrigem.toUpperCase());
  el.ele('valorFOTMercadorias').txt(dec(c.valorFOT, 2, `${ctx} valor FOT`));
  el.ele('moedaValorFOT').txt(c.moedaFOT);
  if (c.valorSeguro != null && c.valorSeguro !== '') {
    el.ele('valorSeguro').txt(dec(c.valorSeguro, 2, `${ctx} valor do seguro`));
    if (c.moedaSeguro) el.ele('moedaValorSeguro').txt(c.moedaSeguro);
  }
  el.ele('codigoTiposVolumes').txt(c.codigoTipoVolume);
  if (c.qtdVolumes != null) {
    if (!Number.isInteger(c.qtdVolumes) || c.qtdVolumes < 1 || c.qtdVolumes > 999999) throw new CctXmlError(`${ctx} quantidade de volumes: 1 a 999999.`);
    el.ele('qtdeVolumes').txt(String(c.qtdVolumes));
  }
  if (numero(c.pesoBrutoKg, `${ctx} peso bruto`) < 0.001) throw new CctXmlError(`${ctx} peso bruto: obrigatório (> 0).`);
  el.ele('pesoBruto').txt(dec(c.pesoBrutoKg, 3, `${ctx} peso bruto`));
  el.ele('descricaoMercadorias').txt(txt(c.descricao, 1000, `${ctx} descrição das mercadorias`));
  el.ele('documentosAnexos').txt(txt(c.documentosAnexos, 400, `${ctx} documentos anexos`));

  if (!c.nfes?.length) throw new CctXmlError(`${ctx}: informe ao menos 1 NF-e.`);
  if (c.nfes.length > 100) throw new CctXmlError(`${ctx}: no máximo 100 NF-e por carga.`);
  const chaves = new Set<string>();
  const nf = el.ele('nfes');
  for (const n of c.nfes) {
    const ch = so(n.chave);
    if (ch.length !== 44) throw new CctXmlError(`${ctx}: chave de NF-e inválida (${n.chave}).`);
    if (chaves.has(ch)) throw new CctXmlError(`${ctx}: NF-e repetida (${ch}).`);
    chaves.add(ch);
    const ne = nf.ele('nfe');
    ne.ele('chaveAcesso').txt(ch);
    if (n.conteineres?.length) {
      const cs = ne.ele('conteineres');
      for (const k of n.conteineres) {
        const ke = cs.ele('conteiner');
        ke.ele('numero').txt(k.numero);
        ke.ele('tara').txt(dec(k.taraKg, 3, `${ctx} tara do contêiner`));
        lacres(ke, k.lacres, `${ctx} contêiner ${k.numero}`);
        ke.ele('medida').txt(k.medida);
        ke.ele('condicaoConteiner').txt(k.condicao);
        ke.ele('quantidadeVolumeGraneis').txt(String(numero(k.quantidadeVolumeGraneis, `${ctx} volume/granel do contêiner`)));
      }
    }
  }
}

function transportador(parent: XMLBuilder, t: CctTransportador): void {
  const el = parent.ele('transportador');
  if (t.apoliceSeguro?.numero) {
    el.ele('numeroApoliceSeguro').txt(txt(t.apoliceSeguro.numero, 20, 'apólice de seguro'));
    if (t.apoliceSeguro.vencimento) el.ele('dataVencimentoApolice').txt(data(t.apoliceSeguro.vencimento, 'vencimento da apólice'));
  }
  const d = t.dados;
  const b = el.ele(d.tipo);
  switch (d.tipo) {
    case 'brasileiroRegular':
      b.ele('licencaTNTI').txt(licenca(d.licencaTNTI, 'licença TNTI')); break;
    case 'brasileiroProprio':
      b.ele('licencaTNTI').txt(licenca(d.licencaTNTI, 'licença TNTI'));
      if (d.vencimentoLicenca) b.ele('dataVencimentoLicenca').txt(data(d.vencimentoLicenca, 'vencimento da licença'));
      break;
    case 'brasileiroOcasional':
      b.ele('autorizacaoOcasional').txt(d.autorizacaoOcasional);
      if (d.vencimentoAutorizacao) b.ele('dataVencimentoAutorizacao').txt(data(d.vencimentoAutorizacao, 'vencimento da autorização'));
      if (d.cpf) b.ele('numeroCpf').txt(cpf(d.cpf, 'transportador'));
      else if (d.cnpj) b.ele('numeroCnpj').txt(cnpj(d.cnpj, 'transportador'));
      break;
    default: {
      // estrangeiro*: idFiscal, pais, licencaOriginaria?, (vencimento?), endereco, (nome), licença TETI | autorização
      b.ele('idFiscal').txt(d.idFiscal);
      b.ele('pais').txt(d.pais.toUpperCase());
      if (d.licencaOriginaria) b.ele('licencaOriginaria').txt(d.licencaOriginaria);
      if (d.tipo !== 'estrangeiroOcasional' && d.vencimentoLicencaOriginaria) b.ele('dataVencimentoLicencaOriginaria').txt(data(d.vencimentoLicencaOriginaria, 'vencimento da licença originária'));
      b.ele('endereco').txt(txt(d.endereco, 120, 'endereço do transportador'));
      if (d.tipo !== 'estrangeiroRegular') b.ele('nome').txt(txt(d.nome, 60, 'nome do transportador'));
      if (d.tipo === 'estrangeiroOcasional') {
        b.ele('autorizacaoOcasional').txt(d.autorizacaoOcasional);
        if (d.vencimentoAutorizacao) b.ele('dataVencimentoAutorizacao').txt(data(d.vencimentoAutorizacao, 'vencimento da autorização'));
      } else {
        b.ele('licencaComplementarTETI').txt(licenca(d.licencaComplementarTETI, 'licença complementar TETI'));
      }
    }
  }
}

function manifestacao(root: XMLBuilder, m: CctManifestacaoInput): void {
  const ctx = `MIC ${m.docTransporte?.numero || m.identificacao}`;
  const el = root.ele('manifestacao');
  el.ele('identificacaoManifestacao').txt(txt(m.identificacao, 50, 'identificação da manifestação'));

  const ig = el.ele('infoGeral');
  if ('cpf' in m.manifestador) ig.ele('cpfManifestador').txt(cpf(m.manifestador.cpf, 'manifestador'));
  else ig.ele('cnpjManifestador').txt(cnpj(m.manifestador.cnpj, 'manifestador'));
  ig.ele('paisDestino').txt(m.paisDestino.toUpperCase());
  ig.ele('cidadeDestino').txt(txt(m.cidadeDestino, 60, `${ctx} cidade de destino`));
  ig.ele('indTransitoAduaneiroInternacional').txt(m.transitoAduaneiroInternacional ? 'S' : 'N');
  const dt = ig.ele('docTransporte');
  const nDoc = String(m.docTransporte.numero || '').toUpperCase().trim();
  if (!/^[0-9A-Z-]{5,25}$/.test(nDoc)) throw new CctXmlError(`${ctx}: número do documento de transporte inválido.`);
  dt.ele('numero').txt(nDoc);
  dt.ele('dataEmissao').txt(data(m.docTransporte.dataEmissao, `${ctx} data do MIC`));
  const ls = ig.ele('localSaida');
  ls.ele('codigoURF').txt(String(m.localSaida.urf).padStart(7, '0'));
  ls.ele('codigoRA').txt(m.localSaida.ra);
  if (m.observacoes?.trim()) ig.ele('observacoes').txt(txt(m.observacoes, 250, `${ctx} observações`));

  const v = m.veiculo;
  const ve = el.ele('veiculo');
  ve.ele('chassi').txt(txt(v.chassi, 20, `${ctx} chassi`));
  if (!Number.isInteger(v.anoFabricacao) || v.anoFabricacao < 1900 || v.anoFabricacao > 2099) throw new CctXmlError(`${ctx}: ano de fabricação inválido.`);
  ve.ele('anoFabricacao').txt(String(v.anoFabricacao));
  ve.ele('marca').txt(txt(v.marca, 20, `${ctx} marca do veículo`));
  const cap = numero(v.capacidadeTracaoT, `${ctx} capacidade de tração`);
  if (cap <= 0 || cap >= 100) throw new CctXmlError(`${ctx}: capacidade de tração em toneladas (0,1 a 99,9) — recebido ${v.capacidadeTracaoT}.`);
  ve.ele('capacidadeTracao').txt(cap.toFixed(1));
  if (!!v.truck === !!v.cavalo) throw new CctXmlError(`${ctx}: informe truck OU cavalo com reboque.`);
  if (v.truck) {
    const t = ve.ele('truck');
    t.ele('placa').txt(placa(v.truck.placa, `${ctx} placa`));
    t.ele('tara').txt(dec(v.truck.taraKg, 3, `${ctx} tara (kg)`));
    lacres(t, v.truck.lacres, `${ctx} lacres`);
  } else {
    if (!v.reboques?.length || v.reboques.length > 3) throw new CctXmlError(`${ctx}: cavalo exige de 1 a 3 reboques.`);
    const cr = ve.ele('cavaloComReboque');
    const ca = cr.ele('cavalo');
    ca.ele('placa').txt(placa(v.cavalo!.placa, `${ctx} placa do cavalo`));
    ca.ele('tara').txt(dec(v.cavalo!.taraKg, 3, `${ctx} tara do cavalo (kg)`));
    const rs = cr.ele('reboques');
    const vistos = new Set<string>();
    for (const r of v.reboques) {
      const p = placa(r.placa, `${ctx} placa do reboque`);
      if (vistos.has(p)) throw new CctXmlError(`${ctx}: reboque repetido (${p}).`);
      vistos.add(p);
      const re = rs.ele('reboque');
      re.ele('placa').txt(p);
      re.ele('tara').txt(dec(r.taraKg, 3, `${ctx} tara do reboque ${p} (kg)`));
      lacres(re, r.lacres, `${ctx} lacres do reboque ${p}`);
    }
  }
  const co = ve.ele('condutor');
  if ('cpf' in v.condutor) co.ele('numeroCpf').txt(cpf(v.condutor.cpf, `${ctx} condutor`));
  else {
    co.ele('nome').txt(txt(v.condutor.nome, 60, `${ctx} nome do condutor`));
    co.ele('numeroDocumento').txt(txt(v.condutor.documento, 20, `${ctx} documento do condutor`));
    co.ele('tipoDocumento').txt(txt(v.condutor.tipoDocumento, 3, `${ctx} tipo de documento do condutor`));
  }
  if (v.proprietario) {
    const p = ve.ele('proprietario');
    const pr = v.proprietario;
    if ('cpf' in pr) p.ele('numeroCpf').txt(cpf(pr.cpf, `${ctx} proprietário`));
    else if ('cnpj' in pr) p.ele('numeroCnpj').txt(cnpj(pr.cnpj, `${ctx} proprietário`));
    else {
      p.ele('idFiscal').txt(pr.idFiscal);
      p.ele('nome').txt(txt(pr.nome, 60, `${ctx} nome do proprietário`));
      p.ele('endereco').txt(txt(pr.endereco, 120, `${ctx} endereço do proprietário`));
      p.ele('codigoPais').txt(pr.pais.toUpperCase());
    }
  }
  if (v.observacoes?.trim()) ve.ele('observacoes').txt(txt(v.observacoes, 200, `${ctx} observações do veículo`));

  transportador(el, m.transportador);

  if (!!m.conhecimentos?.length === !!m.carga) throw new CctXmlError(`${ctx}: informe conhecimentos (CRT) OU carga própria — exatamente um.`);
  if (m.conhecimentos?.length) {
    const cs = el.ele('conhecimentos');
    const nums = new Set<string>();
    for (const k of m.conhecimentos) {
      const n = String(k.numero || '').toUpperCase().trim();
      if (!/^[A-Z]{2}[0-9]{9}$/.test(n)) throw new CctXmlError(`${ctx}: número do conhecimento (CRT) inválido (${k.numero}).`);
      if (nums.has(n)) throw new CctXmlError(`${ctx}: conhecimento repetido (${n}).`);
      nums.add(n);
      const ke = cs.ele('conhecimento');
      ke.ele('numero').txt(n);
      ke.ele('dataEmissao').txt(data(k.dataEmissao, `${ctx} data do CRT`));
      const fr = ke.ele('frete');
      fr.ele('moeda').txt(k.frete.moeda);
      fr.ele('formaPagamento').txt(k.frete.formaPagamento === 'prepaid' ? '1' : '2');
      fr.ele('valor').txt(dec(k.frete.valor, 2, `${ctx} valor do frete`));
      carga(ke, k.carga, `${ctx} CRT ${n}`);
      if (k.documentosAnexo?.length) {
        const da = ke.ele('documentosAnexo');
        for (const d of k.documentosAnexo) {
          const de = da.ele('documentoAnexo');
          de.ele('numero').txt(txt(d.numero, 39, `${ctx} documento anexo`));
          de.ele('tipo').txt(String(d.tipo));
        }
      }
    }
  } else {
    carga(el, m.carga!, ctx);
  }

  const r = m.rota;
  const ro = el.ele('rota');
  if (!Number.isInteger(r.tempoPercursoHoras) || r.tempoPercursoHoras < 0 || r.tempoPercursoHoras > 999) throw new CctXmlError(`${ctx}: tempo de percurso em horas (0 a 999).`);
  ro.ele('tempoPercurso').txt(String(r.tempoPercursoHoras));
  ro.ele('descricaoRota').txt(txt(r.descricao, 500, `${ctx} descrição da rota`));
  ro.ele('codigoCidadePartida').txt(r.cidadePartida);
  ro.ele('codigoCidadeSaida').txt(r.cidadeSaida);
  ro.ele('codigoCidadeEntrada').txt(r.cidadeEntrada);
  ro.ele('codigoAduanaEntrada').txt(r.aduanaEntrada);
  ro.ele('codigoLugarOperativoEntrada').txt(r.lugarOperativoEntrada);
  ro.ele('codigoCidadeDestino').txt(r.cidadeDestino);
  ro.ele('codigoAduanaDestino').txt(r.aduanaDestino);
  ro.ele('codigoLugarOperativoDestino').txt(r.lugarOperativoDestino);
  if (r.passagens?.length) {
    const ps = ro.ele('rotasPassagem');
    for (const p of r.passagens) {
      const pe = ps.ele('rotaPassagem');
      pe.ele('codigoPais').txt(p.pais.toUpperCase());
      pe.ele('codigoCidadeEntrada').txt(p.cidadeEntrada);
      pe.ele('codigoAduanaEntrada').txt(p.aduanaEntrada);
      pe.ele('codigoLugarOperativoEntrada').txt(p.lugarOperativoEntrada);
      pe.ele('codigoCidadeSaida').txt(p.cidadeSaida);
      pe.ele('codigoAduanaSaida').txt(p.aduanaSaida);
      pe.ele('codigoLugarOperativoSaida').txt(p.lugarOperativoSaida);
      pe.ele('ordemPrecedencia').txt(String(p.ordem));
    }
  }
}

/**
 * Monta o lote (1..N caminhões) num único XML. Lança `CctXmlError` com mensagem em português
 * no primeiro dado que o XSD recusaria — a tela mostra isso ANTES de transmitir.
 */
export function buildCctManifestacaoXml(lote: CctManifestacaoInput[], opts: { prettyPrint?: boolean } = {}): string {
  if (!lote.length) throw new CctXmlError('Nenhuma manifestação no lote.');
  const ids = new Set<string>();
  for (const m of lote) {
    if (ids.has(m.identificacao)) throw new CctXmlError(`Identificação repetida no lote: ${m.identificacao}.`);
    ids.add(m.identificacao);
  }
  const root = create({ version: '1.0', encoding: 'UTF-8' })
    .ele(NS, 'ManifestacoesExportacaoPreACDMicDTO', {
      'xmlns:xsi': NS_XSI,
      'xsi:schemaLocation': `${NS} ManifestacaoExportacaoPreACDMic.xsd`,
    });
  for (const m of lote) manifestacao(root, m);
  return root.end({ prettyPrint: !!opts.prettyPrint });
}
