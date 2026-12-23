// Payload da entrada de devolução de exportação (CFOP 3503): espelha a NF-e de saída gravada (Regra 4,
// snapshot fiscal) e segue a estrutura da NF 10158 do sistema antigo, autorizada em produção.
// Devolução TOTAL (D-01). IBS/CBS repete o da nota original até o contador definir outro (D-03).
import { buildDhEmi } from '../processos/nfe-export-payload';

export function buildEntradaDevolucaoPayload(o: {
  original: any; chaveOriginal: string; numeroOriginal: number; dataOriginal: string; numero: number; motivo: string;
}): any {
  // `exporta` (local de saída do país) só existe na exportação: a SEFAZ rejeita na entrada (356).
  const { exporta: _exporta, ...ori } = o.original.infNFe;
  const { dhSaiEnt: _saida, NFref: _ref, ...ide } = ori.ide;
  const zerado = (cst: string, p: 'PIS' | 'COFINS') => ({ CST: cst, vBC: 0, [`p${p}`]: 0, [`v${p}`]: 0 });
  const det = ori.det.map((d: any) => ({
    ...d,
    prod: { ...d.prod, CFOP: '3503' },
    imposto: {
      ICMS: d.imposto.ICMS,
      IPI: { cEnq: '999', IPITrib: { CST: '99', vBC: 0, pIPI: 0, vIPI: 0 } },
      II: { vBC: 0, vDespAdu: 0, vII: 0, vIOF: 0 },
      PIS: { PISOutr: zerado('49', 'PIS') },
      COFINS: { COFINSOutr: zerado('49', 'COFINS') },
      ...(d.imposto.IBSCBS ? { IBSCBS: d.imposto.IBSCBS } : {}),
    },
    impostoDevol: { pDevol: 0, IPI: { vIPIDevol: 0 } },
  }));

  const dia = o.dataOriginal.split('-').reverse().join('/');
  return {
    ...o.original,
    infNFe: {
      ...ori,
      ide: {
        ...ide,
        natOp: 'DEVOLUCAO MERCADORIA EXPORTADA',
        cNF: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
        nNF: o.numero,
        dhEmi: buildDhEmi(ori.emit?.enderEmit?.UF || 'MS'),
        tpNF: 0, finNFe: 4, indPres: 1, indIntermed: 0, cDV: 0,
        // Só a nota devolvida: com a do fornecedor junto a SEFAZ rejeita (255, homologação 18/12/2026).
        // A chave do fornecedor segue em cada item, no detExport.
        NFref: [{ refNFe: o.chaveOriginal }],
      },
      det,
      pag: { detPag: [{ tPag: '90', vPag: 0 }] },
      infAdic: {
        infCpl: `REF NF ${o.numeroOriginal} EMITIDA EM ${dia} CHAVE DE ACESSO ${o.chaveOriginal}. ${o.motivo}`
          .replace(/\s+/g, ' ').replace(/[^\x20-\xFF]/g, '').trim().slice(0, 2000),
      },
    },
  };
}
