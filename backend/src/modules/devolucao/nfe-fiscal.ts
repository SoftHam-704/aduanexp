/**
 * EXTRATOR FISCAL da NF-e de entrada — a base do ESPELHO da devolução.
 *
 * Por que existe (war game 17/08/2026, achado F2): `notas_entrada_itens` guarda só
 * `bc_icms`, `valor_icms` e `valor_ipi`. Não guarda CST, `orig`, alíquota, NADA de
 * Substituição Tributária, PIS/COFINS nem IBS/CBS. Uma devolução precisa ESPELHAR o imposto
 * da origem item a item — logo, a fonte é o XML, não o banco. Isso também honra a Regra 4:
 * o XML é o snapshot fiscal, preservado como emitido.
 *
 * ⚠️ REGRA DE OURO: este módulo NUNCA inventa imposto. Se encontra um grupo que não conhece,
 * ele FALHA COM NOME. O modo de falha que se quer evitar acima de todos é cair num default
 * silencioso e emitir uma devolução com imposto plausível e errado — erro que só aparece na
 * fiscalização, meses depois.
 *
 * Não substitui `compras/nfe-xml.ts` (importação de compra, em produção). Reusa os helpers
 * dele e acrescenta a camada fiscal que só a devolução precisa.
 */

import { tag, block, blocks } from '../compras/nfe-xml';

const n = (v: string): number | null => (v === '' || v == null ? null : Number(v));

/** Grupos de ICMS que sabemos espelhar. Fora desta lista → erro explícito, nunca default. */
const ICMS_SUPORTADOS = [
  'ICMS00', 'ICMS10', 'ICMS20', 'ICMS30', 'ICMS40', 'ICMS51', 'ICMS60', 'ICMS70', 'ICMS90',
  'ICMSSN101', 'ICMSSN102', 'ICMSSN201', 'ICMSSN202', 'ICMSSN500', 'ICMSSN900',
] as const;

/** Campos escalares de um grupo, na ordem em que aparecem. Genérico de propósito: o que o
 *  XML declarou é o que sai — sem lista fixa que silenciosamente descarta campo novo. */
function camposDoGrupo(escopo: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /<([A-Za-z][\w]*)>([^<]*)<\/\1>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(escopo))) out[m[1]] = m[2].trim();
  return out;
}

/** Nome do subgrupo dentro de um contêiner (ex.: <ICMS><ICMS10>…</ICMS10></ICMS> → 'ICMS10'). */
function nomeDoSubgrupo(container: string): string | null {
  const m = container.match(/<([A-Za-z][\w]*)>/);
  return m ? m[1] : null;
}

export interface ItemFiscal {
  numero_item: number;
  // ── produto (o que descreve a mercadoria) ────────────────────────────────
  cProd: string; cEAN: string; xProd: string; NCM: string; CEST: string; CFOP: string;
  uCom: string; qCom: number; vUnCom: number | null; vProd: number | null;
  uTrib: string; qTrib: number; vUnTrib: number | null;
  vDesc: number | null; vFrete: number | null; vSeg: number | null; vOutro: number | null;
  indTot: string;
  // ── impostos (o que a devolução espelha) ─────────────────────────────────
  /** Nome do grupo ICMS da origem — é ele que decide o grupo da devolução. */
  icms_grupo: string;
  /** Todos os campos do grupo, como vieram (orig, CST/CSOSN, vBC, pICMS, vICMS, vBCST, …). */
  icms: Record<string, string>;
  ipi_grupo: string | null;  ipi: Record<string, string> | null;  ipi_cEnq: string;
  pis_grupo: string | null;  pis: Record<string, string> | null;
  cofins_grupo: string | null; cofins: Record<string, string> | null;
  /** Reforma tributária (NT 2025.002-RTC). Ausente em nota antiga — null, não erro. */
  ibscbs: Record<string, string> | null;
}

export interface NotaFiscalCompleta {
  chave: string; numero: string; serie: string; modelo: string;
  dhEmi: string; natOp: string; tpNF: string; idDest: string; finNFe: string;
  // Campos escalares e endereço em chaves separadas: `Record<string,string>` tem index
  // signature, então não aceita interseção com um objeto aninhado (TS2322).
  emit: Record<string, string>; emit_ender: Record<string, string>;
  dest: Record<string, string>; dest_ender: Record<string, string>;
  itens: ItemFiscal[];
  /** ICMSTot como veio — é a régua do golden test (soma dos itens tem que bater). */
  totais: Record<string, string>;
  /** Grupo <vol> do transporte (qVol, esp, marca, pesoL, pesoB). Na devolução serve só de
   *  SUGESTÃO: o que volta é o que foi separado, não o que veio. Pode ser null. */
  vol: Record<string, string> | null;
  /** Grupo <transporta> da origem (quem TROUXE). Sugestão para a coleta reversa: costuma ser
   *  a mesma transportadora que volta buscar. Pode ser null — e é editável na tela. */
  transporta: Record<string, string> | null;
}

/**
 * Lê o XML de uma NF-e e devolve TUDO que o espelho da devolução precisa.
 * @throws se a chave não for válida ou se algum item usar grupo de ICMS não suportado.
 */
export function parseNotaFiscalCompleta(xml: string): NotaFiscalCompleta {
  // mesma normalização de namespace do parser de compras (<ns2:emit> → <emit>)
  xml = xml.replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1');
  const idm = xml.match(/<infNFe[^>]*\bId=["']?(?:NFe)?(\d{44})/i);
  if (!idm) throw new Error('XML não é uma NF-e modelo 55 válida (chave de 44 dígitos não encontrada).');

  const ide = block(xml, 'ide');
  const emitB = block(xml, 'emit');
  const destB = block(xml, 'dest');
  const icmsTot = block(block(xml, 'total'), 'ICMSTot');

  const naoSuportados: string[] = [];

  const itens: ItemFiscal[] = blocks(xml, 'det').map((det, i) => {
    const prod = block(det, 'prod');
    const imposto = block(det, 'imposto');
    const numero_item = i + 1;

    // ICMS: contêiner <ICMS> com UM subgrupo dentro. É o campo que decide o espelho.
    const icmsCont = block(imposto, 'ICMS');
    const icmsGrupo = nomeDoSubgrupo(icmsCont) || '';
    if (!icmsGrupo || !(ICMS_SUPORTADOS as readonly string[]).includes(icmsGrupo)) {
      naoSuportados.push(`item ${numero_item}: ${icmsGrupo || 'sem grupo ICMS'}`);
    }
    const icms = camposDoGrupo(block(icmsCont, icmsGrupo || 'ICMS00'));

    const ipiCont = block(imposto, 'IPI');
    const ipiGrupo = ipiCont ? nomeDoSubgrupo(ipiCont.replace(/<cEnq>[^<]*<\/cEnq>/, '')) : null;
    const pisCont = block(imposto, 'PIS');
    const pisGrupo = pisCont ? nomeDoSubgrupo(pisCont) : null;
    const cofinsCont = block(imposto, 'COFINS');
    const cofinsGrupo = cofinsCont ? nomeDoSubgrupo(cofinsCont) : null;
    const ibsCont = block(imposto, 'IBSCBS');

    return {
      numero_item,
      cProd: tag(prod, 'cProd'), cEAN: tag(prod, 'cEAN'), xProd: tag(prod, 'xProd'),
      NCM: tag(prod, 'NCM'), CEST: tag(prod, 'CEST'), CFOP: tag(prod, 'CFOP'),
      uCom: tag(prod, 'uCom'), qCom: Number(tag(prod, 'qCom')) || 0,
      vUnCom: n(tag(prod, 'vUnCom')), vProd: n(tag(prod, 'vProd')),
      uTrib: tag(prod, 'uTrib'), qTrib: Number(tag(prod, 'qTrib')) || 0,
      vUnTrib: n(tag(prod, 'vUnTrib')),
      vDesc: n(tag(prod, 'vDesc')), vFrete: n(tag(prod, 'vFrete')),
      vSeg: n(tag(prod, 'vSeg')), vOutro: n(tag(prod, 'vOutro')),
      indTot: tag(prod, 'indTot'),
      icms_grupo: icmsGrupo, icms,
      ipi_grupo: ipiGrupo, ipi: ipiGrupo ? camposDoGrupo(block(ipiCont, ipiGrupo)) : null,
      ipi_cEnq: tag(ipiCont, 'cEnq'),
      pis_grupo: pisGrupo, pis: pisGrupo ? camposDoGrupo(block(pisCont, pisGrupo)) : null,
      cofins_grupo: cofinsGrupo, cofins: cofinsGrupo ? camposDoGrupo(block(cofinsCont, cofinsGrupo)) : null,
      ibscbs: ibsCont ? camposDoGrupo(ibsCont) : null,
    };
  });

  // Falha ÚNICA no fim, listando todos os itens problemáticos — o operador vê o conjunto,
  // não descobre um por vez a cada tentativa.
  if (naoSuportados.length) {
    throw new Error(
      `Grupo de ICMS não suportado pelo espelho de devolução (${naoSuportados.join('; ')}). `
      + `Suportados: ${ICMS_SUPORTADOS.join(', ')}. Esta nota precisa de devolução manual — `
      + `o sistema NÃO vai adivinhar o imposto.`);
  }

  return {
    chave: idm[1],
    numero: tag(ide, 'nNF'), serie: tag(ide, 'serie'), modelo: tag(ide, 'mod'),
    dhEmi: tag(ide, 'dhEmi'), natOp: tag(ide, 'natOp'), tpNF: tag(ide, 'tpNF'),
    idDest: tag(ide, 'idDest'), finNFe: tag(ide, 'finNFe'),
    emit: camposDoGrupo(emitB), emit_ender: camposDoGrupo(block(emitB, 'enderEmit')),
    dest: camposDoGrupo(destB), dest_ender: camposDoGrupo(block(destB, 'enderDest')),
    itens,
    totais: camposDoGrupo(icmsTot),
    vol: (() => {
      const v = block(block(xml, 'transp'), 'vol');
      return v ? camposDoGrupo(v) : null;
    })(),
    transporta: (() => {
      const t = block(block(xml, 'transp'), 'transporta');
      return t ? camposDoGrupo(t) : null;
    })(),
  };
}

/** Soma um campo numérico ao longo dos itens, arredondando ao centavo no fim (nunca antes:
 *  arredondar item a item acumula erro e é o que faz a soma não bater com o ICMSTot). */
export function somaItens(itens: ItemFiscal[], pega: (it: ItemFiscal) => number | null | undefined): number {
  return Number(itens.reduce((a, it) => a + (Number(pega(it)) || 0), 0).toFixed(2));
}

/**
 * CONFERÊNCIA: a soma dos itens bate com o ICMSTot declarado?
 * É o teste que prova que o extrator leu certo — e a mesma checagem serve depois para provar
 * que o payload da devolução espelha a origem. Devolve as divergências (vazio = tudo certo).
 */
export function conferirContraTotais(nf: NotaFiscalCompleta): { campo: string; itens: number; total: number; dif: number }[] {
  const t = (k: string) => Number(nf.totais[k] || 0);
  const checks: { campo: string; itens: number; total: number }[] = [
    { campo: 'vProd', itens: somaItens(nf.itens, (i) => i.vProd), total: t('vProd') },
    { campo: 'vICMS', itens: somaItens(nf.itens, (i) => Number(i.icms.vICMS || 0)), total: t('vICMS') },
    { campo: 'vBC', itens: somaItens(nf.itens, (i) => Number(i.icms.vBC || 0)), total: t('vBC') },
    { campo: 'vST', itens: somaItens(nf.itens, (i) => Number(i.icms.vICMSST || 0)), total: t('vST') },
    { campo: 'vBCST', itens: somaItens(nf.itens, (i) => Number(i.icms.vBCST || 0)), total: t('vBCST') },
    { campo: 'vIPI', itens: somaItens(nf.itens, (i) => Number(i.ipi?.vIPI || 0)), total: t('vIPI') },
    { campo: 'vPIS', itens: somaItens(nf.itens, (i) => Number(i.pis?.vPIS || 0)), total: t('vPIS') },
    { campo: 'vCOFINS', itens: somaItens(nf.itens, (i) => Number(i.cofins?.vCOFINS || 0)), total: t('vCOFINS') },
  ];
  return checks
    .map((c) => ({ ...c, dif: Number((c.itens - c.total).toFixed(2)) }))
    .filter((c) => Math.abs(c.dif) > 0.001);
}
