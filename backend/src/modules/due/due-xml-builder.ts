import { create } from 'xmlbuilder2';
import type { XMLBuilder } from 'xmlbuilder2/lib/interfaces';

// Builder do XML WCO GoodsDeclaration (variante DeclarationNFe) — o corpo do
// POST/PUT {base}/due/api/ext/due do Portal Único (registro e retificação da DU-E).
// A ORDEM e os ATRIBUTOS dos elementos seguem os exemplos oficiais em
// docs/due/exemplos/ (registro_1_nfe.xml é o mestre) — não reordenar sem golden novo.
// Regras fixas: números com ponto decimal e SEM separador de milhar; chave 44 com
// schemeID="token"; <UCR> (RUC) entra SÓ na retificação.

const NS = 'urn:wco:datamodel:WCO:GoodsDeclaration:1';
const NS_DS = 'urn:wco:datamodel:WCO:GoodsDeclaration_DS:1';
const NS_XSI = 'http://www.w3.org/2001/XMLSchema-instance';
// Trailing space proposital: reproduz byte a byte o schemaLocation dos exemplos oficiais.
const SCHEMA_LOCATION = 'urn:wco:datamodel:WCO:GoodsDeclaration:1 GoodsDeclaration_1p0_DUE.xsd ';

/** Valor numérico: number ou string vinda do pg (NUMERIC chega como string). */
export type NumLike = number | string;

/** Unidade Local (URF) + recinto aduaneiro — DeclarationOffice / ExitOffice. */
export interface DueXmlOffice {
  /** Código da Unidade Local (ex.: 0717700) — vem de config_due. */
  codigo: string;
  /** Código do recinto aduaneiro (Warehouse/ID, ex.: 7911101). */
  recinto: string;
  /** Indicador: 281 = em recinto alfandegado; 22 = fora não domiciliar; 19 = fora domiciliar. */
  tipoRecinto: string;
}

/** Nota de remessa referenciada (produtor 5501/6501) consumida por um item da DU-E. */
export interface DueXmlNotaReferenciada {
  /** Chave da NF-e (44) ou NFF de remessa. */
  chave: string;
  /** CNPJ do emitente da remessa (fornecedores.cnpj) → ReferencedInvoice/Submitter. */
  submitterCnpj: string;
  /** Número do item DENTRO da nota referenciada (notas_entrada_itens.numero_item). */
  itemNota: number;
  /** Quantidade consumida do item (consumo_entrada.quantidade) → TariffQuantity. */
  quantidade: NumLike;
}

/** Item da DU-E (espelha due_itens / GovernmentAgencyGoodsItem). */
export interface DueXmlItem {
  /** Identificador do item de DU-E (SequenceNumeric, serializado com 4 dígitos: 0001). */
  sequencia: number;
  /** NCM do item (itens_processo.ncm). NÃO é serializado: nenhum golden oficial traz o
   *  elemento — o Siscomex deriva a classificação da própria NF-e. Mantido no shape p/
   *  validação/log e p/ quando o XSD formal for obtido (lacuna A1 do blueprint). */
  ncm?: string;
  /** Valor no local de embarque (CustomsValueAmount). */
  valorLocalEmbarque: NumLike;
  /** Valor da condição de venda (Commodity/ValueAmount). */
  valorCondicaoVenda: NumLike;
  /** Peso líquido total do item (NetNetWeightMeasure). */
  pesoLiquido: NumLike;
  /** País de destino ISO alfa-2 (Destination/CountryCode). */
  paisDestino: string;
  /** Quantidade na unidade estatística (Destination/GoodsMeasure/TariffQuantity). */
  quantidadeEstatistica: NumLike;
  /** nItem da NF-e 7501 (Commodity/InvoiceLine/SequenceNumeric = itens_processo.sequencia). */
  invoiceLine: number;
  /** Descrição complementar da mercadoria (Commodity/Description). */
  descricaoComplementar?: string;
  /** Prioridade de carga (AdditionalInformation PRI) — opcional. */
  prioridadeCarga?: { codigo: string; descricao: string };
  /** LPCO (licenças) da NCM do item → AdditionalDocument CategoryCode=LPCO, ID=número (até 11 caracteres). */
  lpcos?: string[];
  /** Atributos da NCM (ProductCharacteristics): codigo = TypeCode "ATT_...", valor = Description. */
  atributos?: { codigo: string; valor: string }[];
  /** Enquadramentos da operação (GovernmentProcedure/CurrentCode, ex.: 80000). */
  enquadramentos: string[];
  /** Notas de remessa consumidas pelo item (exportação indireta) → ReferencedInvoiceLine. */
  referenciadas?: DueXmlNotaReferenciada[];
}

/** Uma NF-e de exportação da DU-E → um bloco <GoodsShipment> (cf. registro_varias_nfe). */
export interface DueXmlNota {
  /** Chave de acesso (44) da NF-e 7501 AUTORIZADA (nfes_saida.chave_acesso). */
  chave44: string;
  /** Itens da DU-E cobertos por esta NF-e. */
  itens: DueXmlItem[];
  /** Incoterm DESTA nota (TradeTerms do GoodsShipment). Ausente = usa o incoterm global do input. */
  incoterm?: string;
}

/** Shape agregado de entrada do builder — espelha o mapa fonte→destino da §3 do blueprint. */
export interface DueXmlInput {
  /** CNPJ do declarante (config_emitente.cnpj). */
  declaranteCnpj: string;
  /** Unidade Local de Despacho (DeclarationOffice) — config_due. */
  ulDespacho: DueXmlOffice;
  /** Unidade Local de Embarque (ExitOffice) — config_due. */
  ulEmbarque: DueXmlOffice;
  /** Forma de exportação (AdditionalInformation CUS StatementCode, ex.: 1001) — config_due. */
  formaExportacao: string;
  /** Via especial de transporte (AdditionalInformation TRA StatementCode, ex.: 4001) — config_due.
   *  OPCIONAL: quando vazio, o bloco TRA é omitido (DU-E sem via especial, caso Colorado). */
  viaTransporte?: string;
  /** Observações gerais (AdditionalInformation AAI) — opcional. */
  observacoes?: string;
  /** Moeda de negociação ISO (processos.moeda → public.moedas, ex.: USD). */
  moeda: string;
  /** Incoterm padrão (TradeTerms/ConditionCode, ex.: DDP) — usado nas notas sem incoterm próprio
   *  (cada nota pode trazer o seu: o Portal tem TradeTerms por GoodsShipment). */
  incoterm: string;
  /** RUC da DU-E (UCR/TraderAssignedReferenceID) — OBRIGATÓRIO na retificação, ignorado no registro. */
  ruc?: string;
  /** NF-es de exportação (uma <GoodsShipment> por nota). */
  notas: DueXmlNota[];
}

export interface DueXmlOpts {
  /** true = retificação (PUT): inclui <UCR> com o RUC. Registro (POST) NÃO leva UCR. */
  retificacao?: boolean;
  /** Motivo da retificação (AdditionalInformation DEF) — OBRIGATÓRIO na retificação: sem ele o
   *  Portal recusa ("Não foi informado o motivo da retificação…", catálogo DUEX). Exemplo oficial
   *  "Retificar DUE com NFE pós ACD": logo após <DeclarationOffice>. */
  motivo?: string;
}

/** Número no formato do Siscomex: ponto decimal, sem separador de milhar.
 *  Strings (NUMERIC do pg) passam trim + vírgula→ponto; numbers viram String() direto. */
function num(v: NumLike): string {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`Valor numérico inválido no XML da DU-E: ${v}`);
    return String(v);
  }
  const s = String(v).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`Valor numérico inválido no XML da DU-E: "${v}"`);
  return s;
}

/** SequenceNumeric do item de DU-E: 4 dígitos com zero à esquerda (0001), como nos exemplos. */
function seq4(n: number): string {
  return String(n).padStart(4, '0');
}

/** <GovernmentAgencyGoodsItem> — um item da DU-E, na ordem exata do registro_1_nfe.xml. */
function buildItem(parent: XMLBuilder, item: DueXmlItem): void {
  const el = parent.ele('GovernmentAgencyGoodsItem');
  // Valor no local de embarque (languageID="" reproduz o exemplo oficial)
  el.ele('CustomsValueAmount', { languageID: '' }).txt(num(item.valorLocalEmbarque));
  el.ele('SequenceNumeric').txt(seq4(item.sequencia));
  // País de destino + quantidade estatística
  const dest = el.ele('Destination');
  dest.ele('CountryCode').txt(item.paisDestino);
  dest.ele('GoodsMeasure').ele('TariffQuantity').txt(num(item.quantidadeEstatistica));
  // LPCO (docs/due/oficial-2026-11, "DUE com LPCO"): um AdditionalDocument por licença, no nível do item.
  // ⚠️ A POSIÇÃO entre Destination e AdditionalInformation segue a ordem alfabética do WCO e não está num
  // golden completo — confirmar no 1º registro em VALIDAÇÃO antes de usar em produção. Sem LPCO, nada muda.
  for (const lp of item.lpcos ?? []) {
    const ad = el.ele('AdditionalDocument');
    ad.ele('CategoryCode').txt('LPCO');
    ad.ele('ID').txt(lp);
  }
  // Prioridade de carga (PRI) — opcional
  if (item.prioridadeCarga) {
    const pri = el.ele('AdditionalInformation');
    pri.ele('StatementCode').txt(item.prioridadeCarga.codigo);
    pri.ele('StatementDescription', { languageID: '' }).txt(item.prioridadeCarga.descricao);
    pri.ele('StatementTypeCode').txt('PRI');
  }
  const com = el.ele('Commodity');
  if (item.descricaoComplementar !== undefined) com.ele('Description').txt(item.descricaoComplementar);
  com.ele('ValueAmount', { schemeID: 'token' }).txt(num(item.valorCondicaoVenda));
  // Atributos da NCM (atributos_ncm.fragmento.xml) — multivalorado repete o TypeCode
  for (const att of item.atributos ?? []) {
    const pc = com.ele('ProductCharacteristics');
    pc.ele('TypeCode').txt(att.codigo);
    pc.ele('Description').txt(att.valor);
  }
  // Item da NF-e + consumo das remessas referenciadas (notas_referenciadas_remessa.fragmento.xml)
  const line = com.ele('InvoiceLine');
  line.ele('SequenceNumeric').txt(String(item.invoiceLine));
  for (const ref of item.referenciadas ?? []) {
    const ril = line.ele('ReferencedInvoiceLine');
    ril.ele('SequenceNumeric').txt(String(ref.itemNota));
    ril.ele('InvoiceIdentificationID').txt(ref.chave);
    ril.ele('GoodsMeasure').ele('TariffQuantity', { unitCode: '' }).txt(num(ref.quantidade));
  }
  // Peso líquido total do item
  el.ele('GoodsMeasure').ele('NetNetWeightMeasure').txt(num(item.pesoLiquido));
  // Enquadramentos (um GovernmentProcedure por código)
  for (const enq of item.enquadramentos) {
    el.ele('GovernmentProcedure').ele('CurrentCode').txt(enq);
  }
}

/** <GoodsShipment> de uma NF-e: itens, Invoice(388) + ReferencedInvoice(REM), TradeTerms. */
function buildGoodsShipment(parent: XMLBuilder, nota: DueXmlNota, incoterm: string): void {
  const gs = parent.ele('GoodsShipment');
  for (const item of nota.itens) buildItem(gs, item);
  const inv = gs.ele('Invoice');
  inv.ele('ID', { schemeID: 'token' }).txt(nota.chave44);
  inv.ele('TypeCode').txt('388');
  // ReferencedInvoice nível-nota: dedup das remessas citadas nos itens, na ordem de aparição
  const vistas = new Map<string, string>(); // chave → submitterCnpj
  for (const item of nota.itens) {
    for (const ref of item.referenciadas ?? []) {
      if (!vistas.has(ref.chave)) vistas.set(ref.chave, ref.submitterCnpj);
    }
  }
  for (const [chave, cnpj] of vistas) {
    const ri = inv.ele('ReferencedInvoice');
    ri.ele('ID').txt(chave);
    ri.ele('TypeCode').txt('REM');
    ri.ele('Submitter').ele('ID', { schemeID: 'token' }).txt(cnpj);
  }
  gs.ele('TradeTerms').ele('ConditionCode').txt(nota.incoterm || incoterm);
}

/** Gera o XML WCO GoodsDeclaration (DeclarationNFe) da DU-E.
 *  Registro (POST): sem <UCR>. Retificação (PUT, opts.retificacao=true): exige dados.ruc
 *  e inclui <UCR> após o último <GoodsShipment> (retificacao_ucr.fragmento.xml). */
export function buildDueXml(dados: DueXmlInput, opts?: DueXmlOpts): string {
  if (!dados.notas.length) throw new Error('DU-E sem NF-e: informe ao menos uma nota em dados.notas');
  if (opts?.retificacao && !dados.ruc) {
    throw new Error('Retificação de DU-E exige o RUC (dados.ruc) para o elemento <UCR>');
  }
  const motivo = String(opts?.motivo ?? '').trim();
  if (opts?.retificacao && !motivo) {
    throw new Error('Retificação de DU-E exige o motivo (opts.motivo) para o <AdditionalInformation> DEF');
  }

  const doc = create({ version: '1.0', encoding: 'UTF-8' });
  // Atributos na ordem exata do golden: ds primeiro, depois o xmlns default.
  const decl = doc.ele('Declaration', {
    'xmlns:ds': NS_DS,
    xmlns: NS,
    'xmlns:xsi': NS_XSI,
    'xsi:schemaLocation': SCHEMA_LOCATION,
  });
  const nfe = decl.ele('DeclarationNFe');

  // Local de despacho
  const dof = nfe.ele('DeclarationOffice');
  dof.ele('ID', { listID: 'token' }).txt(dados.ulDespacho.codigo);
  const dwh = dof.ele('Warehouse');
  dwh.ele('ID').txt(dados.ulDespacho.recinto);
  dwh.ele('TypeCode').txt(dados.ulDespacho.tipoRecinto);

  // Motivo da retificação (DEF) — só na retificação, logo após o local de despacho (exemplo oficial).
  if (opts?.retificacao) {
    const def = nfe.ele('AdditionalInformation');
    def.ele('StatementDescription', { languageID: '' }).txt(motivo);
    def.ele('StatementTypeCode').txt('DEF');
  }

  // Forma de exportação (CUS)
  const cus = nfe.ele('AdditionalInformation');
  cus.ele('StatementCode').txt(dados.formaExportacao);
  cus.ele('StatementTypeCode').txt('CUS');
  // Via especial de transporte (TRA) — OMITIDO quando vazio (DU-E sem via especial, caso Colorado).
  if (dados.viaTransporte) {
    const tra = nfe.ele('AdditionalInformation');
    tra.ele('StatementCode').txt(dados.viaTransporte);
    tra.ele('StatementTypeCode').txt('TRA');
  }
  // Observações gerais (AAI) — opcional
  if (dados.observacoes !== undefined) {
    const aai = nfe.ele('AdditionalInformation');
    aai.ele('StatementDescription', { languageID: '' }).txt(dados.observacoes);
    aai.ele('StatementTypeCode').txt('AAI');
  }

  // Moeda de negociação
  nfe.ele('CurrencyExchange').ele('CurrencyTypeCode').txt(dados.moeda);
  // Declarante
  nfe.ele('Declarant').ele('ID', { schemeID: 'token' }).txt(dados.declaranteCnpj);

  // Local de embarque
  const eof = nfe.ele('ExitOffice');
  eof.ele('ID').txt(dados.ulEmbarque.codigo);
  const ewh = eof.ele('Warehouse');
  ewh.ele('ID').txt(dados.ulEmbarque.recinto);
  ewh.ele('TypeCode').txt(dados.ulEmbarque.tipoRecinto);

  // Uma GoodsShipment por NF-e
  for (const nota of dados.notas) buildGoodsShipment(nfe, nota, dados.incoterm);

  // RUC — só na retificação
  if (opts?.retificacao) {
    nfe.ele('UCR').ele('TraderAssignedReferenceID').txt(dados.ruc!);
  }

  return doc.end({ prettyPrint: true });
}
