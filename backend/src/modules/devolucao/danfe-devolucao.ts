import type { DanfeDados, DanfeItem } from '../processos/danfe-dados';

/**
 * DANFE da DEVOLUÇÃO montado a partir do PAYLOAD, não do XML.
 *
 * Por que assim: o `extrairDanfe` do módulo de processos lê o XML autorizado — que só existe
 * DEPOIS de transmitir. Aqui a conferência tem que acontecer ANTES, que é o ponto todo: erro
 * pego na prévia não vira nota cancelada (cancelamento tem prazo, justificativa e desgaste
 * com o fornecedor).
 *
 * Regra de ouro do WYSIWYG fiscal: a prévia é montada do MESMO objeto que será transmitido.
 * Nada é recalculado aqui — se a prévia e a nota divergissem, a conferência não valeria nada.
 */
export function danfeDaDevolucao(payload: any, extras?: { protocolo?: string; chave?: string; logo?: string }): DanfeDados & { logo?: string; ambiente?: string } {
  const inf = payload?.infNFe || {};
  const ide = inf.ide || {};
  const emit = inf.emit || {};
  const eEnd = emit.enderEmit || {};
  const dest = inf.dest || {};
  const dEnd = dest.enderDest || {};
  const tot = inf.total?.ICMSTot || {};
  const t = inf.transp?.transporta || {};
  const v = inf.transp?.veicTransp || {};
  const vl = (inf.transp?.vol || [])[0] || {};
  const n = (x: any) => Number(x || 0);

  const itens: DanfeItem[] = (inf.det || []).map((d: any) => {
    const p = d.prod || {};
    // O grupo de ICMS tem nome variável (ICMS00, ICMS10, ICMSSN102…). Pega o único que existe.
    const gICMS = d.imposto?.ICMS || {};
    const nomeG = Object.keys(gICMS)[0] || '';
    const icms = gICMS[nomeG] || {};
    return {
      nItem: d.nItem, cProd: p.cProd || '', xProd: p.xProd || '', ncm: p.NCM || '', cfop: p.CFOP || '',
      origem: String(icms.orig ?? ''), cst: String(icms.CST || icms.CSOSN || ''),
      uCom: p.uCom || '', qCom: n(p.qCom), vUnCom: n(p.vUnCom),
      uTrib: p.uTrib || '', qTrib: n(p.qTrib), vUnTrib: n(p.vUnTrib),
      vDesc: n(p.vDesc), vProd: n(p.vProd),
      vBC: n(icms.vBC), vICMS: n(icms.vICMS), pICMS: n(icms.pICMS),
      // O IPI da devolução mora no grupo `impostoDevol` — é ele que o conferente precisa ver.
      vIPI: n(d.impostoDevol?.IPI?.vIPIDevol), pIPI: 0,
      infAdProd: d.impostoDevol ? `IPI devolvido: ${n(d.impostoDevol.IPI?.vIPIDevol).toFixed(2)} (${n(d.impostoDevol.pDevol)}%)` : '',
    };
  });

  return {
    chave: extras?.chave || '',
    nNF: String(ide.nNF ?? ''), serie: String(ide.serie ?? ''),
    tpNF: String(ide.tpNF ?? '1'), natOp: ide.natOp || 'DEVOLUCAO DE COMPRA',
    dhEmi: hoje(), dhSaiEnt: hoje(),
    protocolo: extras?.protocolo || '', protocoloData: '',
    emit: {
      nome: emit.xNome || '', cnpj: emit.CNPJ || '', ie: emit.IE || '', im: '', iest: '',
      endereco: [eEnd.xLgr, eEnd.nro].filter(Boolean).join(', '),
      bairro: eEnd.xBairro || '', cep: eEnd.CEP || '',
      municipio: eEnd.xMun || '', uf: eEnd.UF || '', fone: eEnd.fone || '',
    },
    dest: {
      nome: dest.xNome || '', cnpj: dest.CNPJ || '', ie: dest.IE || '',
      endereco: [dEnd.xLgr, dEnd.nro].filter(Boolean).join(', '),
      bairro: dEnd.xBairro || '', cep: dEnd.CEP || '',
      municipio: dEnd.xMun || '', uf: dEnd.UF || '', fone: '',
      pais: dEnd.xPais || 'BRASIL', paisCod: dEnd.cPais || '1058',
    },
    total: {
      vBC: n(tot.vBC), vICMS: n(tot.vICMS), vBCST: n(tot.vBCST), vST: n(tot.vST),
      vProd: n(tot.vProd), vFrete: n(tot.vFrete), vSeg: n(tot.vSeg), vDesc: n(tot.vDesc),
      // O DANFE não tem faixa para "IPI devolvido"; ele entra onde o conferente procura o IPI.
      vIPI: n(tot.vIPIDevol), vOutro: n(tot.vOutro), vNF: n(tot.vNF),
      vII: 0, vPIS: n(tot.vPIS), vCOFINS: n(tot.vCOFINS), vTotTrib: 0,
      vICMSUFDest: 0, vICMSUFRemet: 0, vFCP: 0,
    },
    // ── TRANSPORTE E VOLUMES (31/08) ────────────────────────────────────────────────────
    // Até aqui esta faixa saía em branco: o payload já trazia transportadora, veículo e
    // volumes, e o espelho jogava tudo fora na hora de montar. O João manda este espelho
    // para o fornecedor — faixa vazia num documento que circula gera telefonema, e foi
    // exatamente por transporte em branco que a ASTRA pediu carta de correção em agosto.
    transp: {
      modFrete: String(inf.transp?.modFrete ?? '0'),
      nome: t.xNome || '',
      cnpj: t.CNPJ || t.CPF || '',
      ie: t.IE || '',
      endereco: t.xEnder || '',
      municipio: t.xMun || '',
      uf: t.UF || '',
      placa: v.placa || '',
      placaUF: v.UF || '',
      rntrc: v.RNTC || '',
    },
    // `nVol` (numeração dos volumes) não é coletado na devolução — o operador informa quantas
    // caixas voltam, não a numeração delas. Campo vazio é honesto; inventar seria pior.
    vol: {
      qVol: vl.qVol != null ? String(vl.qVol) : '',
      esp: vl.esp || '', marca: vl.marca || '', nVol: '',
      pesoL: vl.pesoL != null ? String(vl.pesoL) : '',
      pesoB: vl.pesoB != null ? String(vl.pesoB) : '',
    },
    itens,
    // As observações do operador vivem em `infCpl` — a caixa que o destinatário lê.
    infCpl: inf.infAdic?.infCpl || '',
    infAdFisco: inf.infAdic?.infAdFisco || '',
    logo: extras?.logo,
    ambiente: payload?.ambiente,
  };
}

function hoje(): string {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
