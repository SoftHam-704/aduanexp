// Dados do DANFE, extraídos do XML AUTORIZADO.
//
// Por que do XML e não do banco: regra 4 do CLAUDE.md — o snapshot fiscal é preservado como foi
// emitido e NUNCA normalizado por JOIN. O DANFE é a representação da nota que a SEFAZ autorizou;
// se o cadastro do cliente mudar amanhã, o DANFE de hoje continua tendo de sair igual. É também o
// que a ACBr faz: o DANFE dela é montado sobre o XML, não sobre a base do ERP.
//
// Sem dependência externa: reaproveita os utilitários do parser de NF-e de compras, que já lida
// com o namespace default do layout.

import { blocks, block, tag } from '../compras/nfe-xml';

const n = (v: string): number => (v ? Number(v) : 0);

/** Reforma Tributária (NT 2026.010). `null` = o grupo não está no XML e, pela NT, não se imprime. */
export interface DanfeTributo { p: number; v: number }
export interface DanfeItemRtc {
  cClassTrib: string;
  ibsCbs: { vBC: number; uf: DanfeTributo; mun: DanfeTributo; cbs: DanfeTributo } | null;
  is: { vBC: number; p: number; v: number } | null;
}

export interface DanfeItem {
  nItem: number; cProd: string; xProd: string; ncm: string; cfop: string;
  origem: string; cst: string;
  uCom: string; qCom: number; vUnCom: number;
  uTrib: string; qTrib: number; vUnTrib: number;
  vDesc: number; vProd: number;
  vBC: number; vICMS: number; pICMS: number; vIPI: number; pIPI: number;
  rtc: DanfeItemRtc;
  infAdProd: string;
}

export interface DanfeDados {
  chave: string; nNF: string; serie: string; tpNF: string; natOp: string;
  dhEmi: string; dhSaiEnt: string;
  protocolo: string; protocoloData: string;
  emit: Record<string, string>;
  dest: Record<string, string>;
  total: Record<string, number>;
  transp: { modFrete: string; nome: string; cnpj: string; ie: string; endereco: string; municipio: string; uf: string; placa: string; placaUF: string; rntrc: string };
  vol: { qVol: string; esp: string; marca: string; nVol: string; pesoL: string; pesoB: string };
  itens: DanfeItem[];
  infCpl: string; infAdFisco: string;
}

/** Formata a data do XML (2026-08-10T14:32:00-04:00) para o padrão do DANFE. */
function dataBr(iso: string, comHora = false): string {
  const m = String(iso || '').match(/(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/);
  if (!m) return '';
  const d = `${m[3]}/${m[2]}/${m[1]}`;
  return comHora && m[4] ? `${d} ${m[4]}:${m[5]}:${m[6]}` : d;
}

/** Alíquota a imprimir: com redução (grupo gRed), vale a efetiva (NT 2026.010, item 4.3). */
function tributo(grupo: string, aliq: string, valor: string): DanfeTributo {
  return { p: n(tag(block(grupo, 'gRed'), 'pAliqEfet') || tag(grupo, aliq)), v: n(tag(grupo, valor)) };
}

function itemRtc(imposto: string): DanfeItemRtc {
  const ibs = block(imposto, 'IBSCBS');
  const g = block(ibs, 'gIBSCBS');
  const is = block(imposto, 'IS');
  return {
    cClassTrib: tag(ibs, 'cClassTrib'),
    ibsCbs: g ? {
      vBC: n(tag(g, 'vBC')),
      uf: tributo(block(g, 'gIBSUF'), 'pIBSUF', 'vIBSUF'),
      mun: tributo(block(g, 'gIBSMun'), 'pIBSMun', 'vIBSMun'),
      cbs: tributo(block(g, 'gCBS'), 'pCBS', 'vCBS'),
    } : null,
    is: is ? { vBC: n(tag(is, 'vBCIS')), p: n(tag(is, 'pIS')), v: n(tag(is, 'vIS')) } : null,
  };
}

/** Endereço numa linha, como o DANFE imprime. */
function endereco(e: string): string {
  return [tag(e, 'xLgr'), tag(e, 'nro') && `, ${tag(e, 'nro')}`, tag(e, 'xCpl') && ` ${tag(e, 'xCpl')}`]
    .filter(Boolean).join('').trim();
}

export function extrairDanfe(xmlBruto: string): DanfeDados {
  // tira prefixo de namespace (<ns2:emit> → <emit>), como o parser de compras faz
  const xml = String(xmlBruto || '').replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');

  const inf = block(xml, 'infNFe') || xml;
  const chave = (xml.match(/Id=["']NFe(\d{44})["']/i) || [])[1] || '';
  const ide = block(inf, 'ide');
  const emitB = block(inf, 'emit');
  const destB = block(inf, 'dest');
  const totB = block(block(inf, 'total'), 'ICMSTot');
  const rtcB = block(block(inf, 'total'), 'IBSCBSTot');
  const transpB = block(inf, 'transp');
  const transportaB = block(transpB, 'transporta');
  const veicB = block(transpB, 'veicTransp');
  const volB = block(transpB, 'vol');
  const infAdicB = block(inf, 'infAdic');
  // protNFe fica FORA de infNFe (é o carimbo da SEFAZ sobre a nota)
  const prot = block(xml, 'infProt');

  const eEnd = block(emitB, 'enderEmit');
  const dEnd = block(destB, 'enderDest');

  const itens: DanfeItem[] = blocks(inf, 'det').map((det, i) => {
    const prod = block(det, 'prod');
    const imp = block(det, 'imposto');
    const icms = block(imp, 'ICMS');
    const ipi = block(imp, 'IPI');
    // O CST vem dentro do grupo da situação (ICMS00, ICMS40, ICMSSN102…) — pegamos de onde estiver.
    const cst = tag(icms, 'CST') || tag(icms, 'CSOSN');
    return {
      // O nItem do XML é o que a SEFAZ conhece; não renumerar (lição do chaveamento).
      nItem: Number((det.match(/nItem=["'](\d+)["']/) || [])[1]) || i + 1,
      cProd: tag(prod, 'cProd'), xProd: tag(prod, 'xProd'),
      ncm: tag(prod, 'NCM'), cfop: tag(prod, 'CFOP'),
      origem: tag(icms, 'orig'), cst,
      uCom: tag(prod, 'uCom'), qCom: n(tag(prod, 'qCom')), vUnCom: n(tag(prod, 'vUnCom')),
      uTrib: tag(prod, 'uTrib'), qTrib: n(tag(prod, 'qTrib')), vUnTrib: n(tag(prod, 'vUnTrib')),
      vDesc: n(tag(prod, 'vDesc')), vProd: n(tag(prod, 'vProd')),
      vBC: n(tag(icms, 'vBC')), vICMS: n(tag(icms, 'vICMS')), pICMS: n(tag(icms, 'pICMS')),
      vIPI: n(tag(ipi, 'vIPI')), pIPI: n(tag(ipi, 'pIPI')),
      rtc: itemRtc(imp),
      infAdProd: tag(det, 'infAdProd'),
    };
  });

  return {
    chave, nNF: tag(ide, 'nNF'), serie: tag(ide, 'serie'), tpNF: tag(ide, 'tpNF'),
    natOp: tag(ide, 'natOp'),
    dhEmi: dataBr(tag(ide, 'dhEmi') || tag(ide, 'dEmi')),
    dhSaiEnt: dataBr(tag(ide, 'dhSaiEnt') || tag(ide, 'dSaiEnt')),
    protocolo: tag(prot, 'nProt'),
    protocoloData: dataBr(tag(prot, 'dhRecbto'), true),
    emit: {
      cnpj: tag(emitB, 'CNPJ') || tag(emitB, 'CPF'), nome: tag(emitB, 'xNome'), fantasia: tag(emitB, 'xFant'),
      ie: tag(emitB, 'IE'), iest: tag(emitB, 'IEST'), im: tag(emitB, 'IM'), crt: tag(emitB, 'CRT'),
      endereco: endereco(eEnd), bairro: tag(eEnd, 'xBairro'), cep: tag(eEnd, 'CEP'),
      municipio: tag(eEnd, 'xMun'), uf: tag(eEnd, 'UF'), fone: tag(eEnd, 'fone'),
    },
    dest: {
      cnpj: tag(destB, 'CNPJ') || tag(destB, 'CPF') || tag(destB, 'idEstrangeiro'),
      nome: tag(destB, 'xNome'), ie: tag(destB, 'IE'),
      endereco: endereco(dEnd), bairro: tag(dEnd, 'xBairro'), cep: tag(dEnd, 'CEP'),
      municipio: tag(dEnd, 'xMun'), uf: tag(dEnd, 'UF'), fone: tag(dEnd, 'fone'),
      pais: tag(dEnd, 'xPais'), paisCod: tag(dEnd, 'cPais'),
    },
    total: {
      vBC: n(tag(totB, 'vBC')), vICMS: n(tag(totB, 'vICMS')),
      vBCST: n(tag(totB, 'vBCST')), vST: n(tag(totB, 'vST')),
      vProd: n(tag(totB, 'vProd')), vFrete: n(tag(totB, 'vFrete')), vSeg: n(tag(totB, 'vSeg')),
      vDesc: n(tag(totB, 'vDesc')), vII: n(tag(totB, 'vII')), vIPI: n(tag(totB, 'vIPI')),
      vPIS: n(tag(totB, 'vPIS')), vCOFINS: n(tag(totB, 'vCOFINS')), vOutro: n(tag(totB, 'vOutro')),
      vNF: n(tag(totB, 'vNF')), vTotTrib: n(tag(totB, 'vTotTrib')), vFCP: n(tag(totB, 'vFCP')),
      vICMSUFRemet: n(tag(totB, 'vICMSUFRemet')), vICMSUFDest: n(tag(totB, 'vICMSUFDest')),
      vFCPST: n(tag(totB, 'vFCPST')), vFCPUFDest: n(tag(totB, 'vFCPUFDest')),
      qBCMono: n(tag(totB, 'qBCMono')), vICMSMono: n(tag(totB, 'vICMSMono')),
      qBCMonoReten: n(tag(totB, 'qBCMonoReten')), vICMSMonoReten: n(tag(totB, 'vICMSMonoReten')),
      // IBS / CBS / IS
      vCBS: n(tag(block(rtcB, 'gCBS'), 'vCBS')), vIBSUF: n(tag(block(rtcB, 'gIBSUF'), 'vIBSUF')),
      vIBSMun: n(tag(block(rtcB, 'gIBSMun'), 'vIBSMun')),
      vIS: n(tag(block(block(inf, 'total'), 'ISTot'), 'vIS')),
      vIBSMono: n(tag(block(rtcB, 'gMono'), 'vIBSMono')), vCBSMono: n(tag(block(rtcB, 'gMono'), 'vCBSMono')),
      vIBSMonoReten: n(tag(block(rtcB, 'gMono'), 'vIBSMonoReten')), vCBSMonoReten: n(tag(block(rtcB, 'gMono'), 'vCBSMonoReten')),
    },
    transp: {
      modFrete: tag(transpB, 'modFrete'),
      nome: tag(transportaB, 'xNome'), cnpj: tag(transportaB, 'CNPJ') || tag(transportaB, 'CPF'),
      ie: tag(transportaB, 'IE'), endereco: tag(transportaB, 'xEnder'),
      municipio: tag(transportaB, 'xMun'), uf: tag(transportaB, 'UF'),
      placa: tag(veicB, 'placa'), placaUF: tag(veicB, 'UF'), rntrc: tag(veicB, 'RNTRC'),
    },
    vol: {
      qVol: tag(volB, 'qVol'), esp: tag(volB, 'esp'), marca: tag(volB, 'marca'),
      nVol: tag(volB, 'nVol'), pesoL: tag(volB, 'pesoL'), pesoB: tag(volB, 'pesoB'),
    },
    itens,
    infCpl: tag(infAdicB, 'infCpl'), infAdFisco: tag(infAdicB, 'infAdFisco'),
  };
}
