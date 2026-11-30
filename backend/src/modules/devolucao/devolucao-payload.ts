/**
 * BUILDER DO PAYLOAD DA NF-e DE DEVOLUÇÃO DE COMPRA (modelo 55, finNFe=4).
 *
 * Espelha a nota de ORIGEM item a item, rateando pela quantidade devolvida (devolução parcial).
 * A fonte dos impostos é o XML da origem (ver `nfe-fiscal.ts` e o achado F2 do war game): o banco
 * não guarda CST, alíquota, ST, PIS/COFINS nem IBS/CBS.
 *
 * ─── FONTES DA REGRA FISCAL (pesquisadas em 17/08/2026, não presumidas) ────────────────────
 * 1. CFOP de devolução espelha COMO A ENTRADA FOI CLASSIFICADA, não o CFOP de saída do
 *    fornecedor. Tabela CFOP: Convênio S/Nº de 1970 (Anexo II do SINIEF) / Convênio ICMS 52/91.
 *      6101/6102 (venda) → entrada 2102 (compra p/ comercialização) → devolução **6202**
 *      6401/6403 (venda c/ ST) → entrada 2403 (compra p/ comerc. c/ ST) → devolução **6411**
 *    O 1º dígito acompanha o destino: 5 = mesma UF, 6 = interestadual.
 *
 * 2. ⚠️ ICMS-ST NA DEVOLUÇÃO — a regra que mais engana, e que ERRAMOS na 1ª versão:
 *      · O ICMS PRÓPRIO é reproduzido: mesma base de cálculo e mesma alíquota da operação
 *        própria do fornecedor.
 *      · O ICMS-ST retido é reproduzido **nos campos de ST** (modBCST/vBCST/pICMSST/vICMSST),
 *        com o CST da origem preservado. Fonte: SEFAZ-SP, Resposta à Consulta 26749/2022 —
 *        devolução de mercadoria adquirida com ST usa CFOP 6.411 e CST 10, reproduzindo base
 *        e alíquota da operação original. É assim que o fornecedor recupera o ST que recolheu.
 *
 *    ❌ A versão de 17/08 mandava a ST para `vOutro` e a declarava em texto no `infAdFisco`,
 *    citando o art. 127 §5º. Passou no golden test e a nota NÃO SAÍA: o layout exige os campos
 *    de ST no CST 10 (a ACBr recusou 13 itens no ensaio de 31/08). Não existe CST 10 sem ST
 *    destacada — ou a ST está nos campos dela, ou o CST está errado. Corrigido em 31/08/2026.
 *    O total não muda; muda a CLASSIFICAÇÃO, que é o que o fisco e a contabilidade leem.
 *
 * 3. IPI DEVOLVIDO (devolvente não é contribuinte de IPI — caso da comercial exportadora):
 *      · Grupo `impostoDevol` por item: `pDevol` (% devolvido, máx 100) + `IPI.vIPIDevol`.
 *      · `vIPIDevol` também no total. Soma dos itens tem que bater (senão Rejeição 863).
 *      · `impostoDevol` SÓ é aceito com finNFe=4 (senão Rejeição 354).
 *
 * 4. Pagamento sem fluxo financeiro: `indPag 0 · tPag 90 · vPag 0` (skill `nfe-routines`).
 *
 * ⚠️ VARIAÇÃO POR UF: a regra do ST acima é a de SP (destino desta devolução). Outros estados
 * podem divergir. Por isso `cfop_manual` e `cst_manual` existem por item — o operador tem a
 * palavra final e o sistema nunca sobrescreve escolha humana.
 */

import type { ItemFiscal, NotaFiscalCompleta } from './nfe-fiscal';
// Reuso deliberado do builder de exportação: cUF, fuso da emissão e o texto obrigatório de
// homologação são a MESMA verdade para qualquer NF-e do tenant. Duas cópias divergiriam.
import { UF_CODE, buildDhEmi, HOM_XPROD } from '../processos/nfe-export-payload';

/** Mapa CFOP-origem → CFOP-devolução. Só o miolo; o 1º dígito é ajustado por destino. */
export const CFOP_DEVOLUCAO: Record<string, string> = {
  '101': '202', '102': '202', '103': '202', '104': '202', // venda → devolução de compra p/ comerc.
  '401': '411', '402': '411', '403': '411', '404': '411', // venda c/ ST → devolução c/ ST
  '910': '911', '911': '910',                             // bonificação/brinde
  '116': '201', '117': '201',                             // venda p/ industrialização
  // 14/09/2026 (Colorado, caso real): a Fibracampo vendeu com CFOP 5501 — "Remessa de produção
  // do estabelecimento, com fim específico de exportação" — para a Colorado (trading). Devolução
  // dessa operação usa CFOP 503 (miolo), par oficial de 501/504/505 na família "fim específico de
  // exportação" da tabela CFOP (Convênio S/Nº 1970, Anexo II SINIEF / ajustes SINIEF 07/01 e
  // 19/07 que trataram exportação indireta). Não confundir com 123 (compra p/ industrialização
  // em outra empresa) — miolo diferente, família diferente.
  '501': '503', '504': '503', '505': '503',
};

/** CFOP de devolução a partir do CFOP da origem + se a devolução é interestadual. */
export function cfopDevolucao(cfopOrigem: string, interestadual: boolean): string | null {
  const miolo = String(cfopOrigem || '').slice(1);
  const alvo = CFOP_DEVOLUCAO[miolo];
  if (!alvo) return null;
  return (interestadual ? '6' : '5') + alvo;
}

/**
 * SÉRIE DA NF-e DE DEVOLUÇÃO — 2, e não 1.
 *
 * ⚠️ Descoberto na 1ª emissão em produção (31/08/2026), rejeição 539: «Duplicidade de NF-e com
 * diferença na Chave de Acesso». A chave do documento em conflito era
 * `50 1004 01524628000159 55 001 000000002 …` — uma nota da própria Colorado de **abril de
 * 2010**, série 1, número 2, emitida pelo sistema Delphi antigo.
 *
 * O erro de raciocínio anterior: o módulo tinha um CONTADOR próprio (`NFE_SAIDA_LOCAL`) e o
 * código afirmava, em comentário, que ele "nunca disputa com a exportação". Contador próprio
 * não é série própria. Para a SEFAZ o que identifica a nota é **CNPJ + modelo + SÉRIE + número**
 * — dois contadores na MESMA série 1 dividem o mesmo espaço, e a série 1 da Colorado carrega
 * 16 anos de notas do legado, mais a exportação, que já vai em 17.409.
 *
 * A série 2 dá à devolução um espaço de numeração de verdade. E preserva o que o dono validou:
 * o número da NF-e de exportação acompanha o número do processo — uma devolução consumindo
 * número da série 1 quebraria esse alinhamento.
 */
export const SERIE_DEVOLUCAO = 2;

export interface ItemDevolucao {
  numero_item: number;      // nItem na nota de ORIGEM
  quantidade: number;       // quanto está sendo devolvido (≤ qCom da origem)
  cfop_manual?: string;     // override do operador
  cst_manual?: string;      // override do operador
}

/** Transporte da devolução — informado pelo operador, não deduzido da origem. */
export interface TransporteDevolucao {
  modFrete?: number | string;   // 0=remetente 1=DESTINATARIO 2=terceiros 9=sem transporte
  qVol?: number;                 // quantidade de caixas que voltam
  esp?: string;                  // espécie (ex.: CAIXA PAPELAO)
  marca?: string;
  pesoL?: number;
  pesoB?: number;                // soma do peso das caixas devolvidas
  // Quem leva (31/08). Numa coleta reversa é a transportadora que o fornecedor manda — não
  // existe em cadastro nenhum do tenant, é digitada no documento.
  transportadora_nome?: string;
  transportadora_documento?: string;   // CNPJ ou CPF, só dígitos
  transportadora_ie?: string;
  transportadora_endereco?: string;
  transportadora_municipio?: string;
  transportadora_uf?: string;
  veiculo_placa?: string;
  veiculo_uf?: string;
  veiculo_rntrc?: string;              // código ANTT
}

/** Só emite <vol> se houver ALGUM dado real — grupo vazio é rejeitado pelo schema. */
function temVolume(t?: TransporteDevolucao): boolean {
  return !!t && (!!t.qVol || !!t.esp || !!t.pesoB || !!t.pesoL);
}

const txt = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

/** `2026-07-31T09:12:00-03:00` → `31/07/2026`. Data no formato de quem vai ler o papel. */
function dataBR(dh?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dh || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(dh || '').slice(0, 10);
}

/**
 * Grupo `transp` completo: modalidade + quem leva + o veículo + os volumes.
 *
 * ⚠️ modFrete 9 (SEM transporte) não admite transportadora nem veículo — a nota diria que
 * ninguém leva e no campo seguinte diria quem leva. Nesse caso só a modalidade sai.
 *
 * `transporta` e `veicTransp` são OPCIONAIS no layout, e só saem quando têm conteúdo real:
 * grupo declarado e vazio é rejeitado pelo schema.
 */
function montaTransporte(t?: TransporteDevolucao) {
  const modFrete = Number(t?.modFrete ?? 1);
  if (modFrete === 9) return { modFrete };

  const doc = digitos(t?.transportadora_documento);
  const nome = txt(t?.transportadora_nome, 60);
  const ie = txt(t?.transportadora_ie, 14);
  const ender = txt(t?.transportadora_endereco, 60);
  const mun = txt(t?.transportadora_municipio, 60);
  const uf = txt(t?.transportadora_uf, 2).toUpperCase();
  // Limpa ANTES de cortar: cortar em 7 primeiro engolia um caractere útil quando o operador
  // digitava com hífen ("ABC-1D23" virava "ABC1D2", placa que não existe).
  const placa = String(t?.veiculo_placa ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);

  const transporta = {
    ...(doc.length === 14 ? { CNPJ: doc } : doc.length === 11 ? { CPF: doc } : {}),
    ...(nome ? { xNome: nome } : {}),
    ...(ie ? { IE: ie } : {}),
    ...(ender ? { xEnder: ender } : {}),
    ...(mun ? { xMun: mun } : {}),
    ...(uf ? { UF: uf } : {}),
  };

  // ⚠️ SEM `RNTC`/`RNTRC`. O layout NF-e 4.00 tem o campo em veicTransp (X21), mas o DTO da
  // ACBr REST (`Nfe.Sefaz.DTO.TVeiculo`) não expõe a propriedade e devolve 400
  // InvalidJsonProperty. A exportação bateu nisso em 06/08/2026; a devolução não vai bater de
  // novo. O "Código ANTT" do DANFE fica vazio — layout ter o campo não garante que o
  // fornecedor implementou.
  const veicTransp = {
    ...(placa ? { placa } : {}),
    ...(ufVeiculo(t?.veiculo_uf) ? { UF: ufVeiculo(t?.veiculo_uf) } : {}),
  };

  return {
    modFrete,
    ...(Object.keys(transporta).length ? { transporta } : {}),
    ...(placa ? { veicTransp } : {}),   // sem placa não há veículo a declarar
    ...(temVolume(t) ? {
      vol: [{
        // qVol é INTEIRO (contagem de caixas); peso aceita no MÁXIMO 3 casas decimais — a ACBr
        // recusa antes da SEFAZ quando vêm 4 (lição de 01/08 na exportação).
        ...(t!.qVol ? { qVol: Math.round(Number(t!.qVol)) } : {}),
        ...(t!.esp ? { esp: txt(t!.esp, 60) } : {}),
        ...(t!.marca ? { marca: txt(t!.marca, 60) } : {}),
        ...(t!.pesoL ? { pesoL: r3(Number(t!.pesoL)) } : {}),
        ...(t!.pesoB ? { pesoB: r3(Number(t!.pesoB)) } : {}),
      }],
    } : {}),
  };
}

/** UF de veículo: 27 siglas brasileiras + 'EX' para estrangeiro. Sigla fora da tabela vira
 *  'EX' — o tipo TUf da SEFAZ não conhece 'PY', e caminhão paraguaio existe nesse corredor. */
const UF_BR = new Set(['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA',
  'PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']);
function ufVeiculo(uf?: string | null): string | null {
  const u = txt(uf, 2).toUpperCase();
  if (!u) return null;
  return UF_BR.has(u) ? u : 'EX';
}

export interface DadosEmitente {
  cnpj: string; razao_social: string; ie: string; crt: number;
  endereco: string; numero: string; bairro: string; uf: string; cep: string;
  municipio_ibge: string; municipio_nome: string; fone?: string;
}

const r2 = (v: number) => Number(v.toFixed(2));
const r3 = (v: number) => Number(v.toFixed(3));
const r4 = (v: number) => Number(v.toFixed(4));
const nz = (v: unknown) => Number(v || 0);

/**
 * Monta o payload da devolução.
 * @param nf     nota de origem já parseada (`parseNotaFiscalCompleta`)
 * @param sel    itens e quantidades a devolver
 * @param emit   a empresa que DEVOLVE (o tenant) — vira o emitente
 * @param numero número da NF-e de devolução
 */
export function buildDevolucaoPayload(opts: {
  nf: NotaFiscalCompleta;
  sel: ItemDevolucao[];
  emit: DadosEmitente;
  numero: number;
  ambiente: 'homologacao' | 'producao';
  serie?: number;
  transporte?: TransporteDevolucao;
  observacoes?: string;
  // 14/09/2026 — par CST/cClassTrib do IBS/CBS a usar quando o CFOP da devolução for da família
  // "fim específico de exportação" (miolo 503) — ver comentário grande em `espelhaIbsCbs`.
  // Vem de `config_nfe.ibscbs_cst_devolucao`/`ibscbs_cclasstrib_devolucao` (configurável, mesmo
  // padrão da exportação — a tabela oficial da SEFAZ tem gaps e muda). Default '410'/'410999'
  // aplicado pelo controller quando a config ainda não foi ajustada.
  ibscbsDevolucao?: { cst: string; cClassTrib: string };
}) {
  const { nf, sel, emit, numero, ambiente } = opts;
  const tpAmb = ambiente === 'producao' ? 1 : 2;

  // O destinatário da devolução é o EMITENTE da nota de origem (devolvemos a quem nos vendeu).
  const fornUF = nf.emit_ender.UF || '';
  const interestadual = !!fornUF && !!emit.uf && fornUF !== emit.uf;
  const idDest = interestadual ? 2 : 1;

  const porItem = new Map(nf.itens.map((i) => [i.numero_item, i]));
  let vProdTot = 0, vBCTot = 0, vICMSTot = 0, vIPIDevolTot = 0, vOutroTot = 0;
  let vBCSTTot = 0, vSTTot = 0, vFCPSTTot = 0;
  let ibsBCTot = 0, ibsUFTot = 0, ibsMunTot = 0, ibsTot = 0, cbsTot = 0;
  let vPISTot = 0, vCOFINSTot = 0;
  const avisosST: string[] = [];
  // CRT 1 (Simples) e 4 (MEI) usam CSOSN; CRT 2 e 3 usam CST. Ver o ramo ICMSSN abaixo.
  const crtEmit = Math.trunc(nz(emit.crt) || 3);
  const emitenteSimples = crtEmit === 1 || crtEmit === 4;
  const avisosCredSN: { item: string; v: number; p: number }[] = [];

  const det = sel.map((s, idx) => {
    const o: ItemFiscal | undefined = porItem.get(s.numero_item);
    if (!o) throw new Error(`Item ${s.numero_item} não existe na nota de origem.`);
    const qOrig = nz(o.qCom);
    const qDev = nz(s.quantidade);
    if (!(qDev > 0)) throw new Error(`Item ${s.numero_item}: quantidade devolvida tem que ser > 0.`);
    if (qDev > qOrig + 1e-9) {
      throw new Error(`Item ${s.numero_item}: devolvendo ${qDev} de ${qOrig} comprados.`);
    }
    // Fração devolvida — TODO valor espelhado é rateado por ela (devolução parcial).
    const f = qDev / qOrig;
    const pDevol = r2(f * 100);

    const cfop = s.cfop_manual || cfopDevolucao(o.CFOP, interestadual);
    if (!cfop) {
      throw new Error(
        `Item ${s.numero_item}: sem CFOP de devolução mapeado para a origem ${o.CFOP}. `
        + `Informe o CFOP manualmente — o sistema não vai adivinhar.`);
    }

    const vProd = r2(nz(o.vProd) * f);
    vProdTot += vProd;

    // ── ICMS: espelha o grupo, a alíquota E A ST da origem, rateando os valores ────────────
    const g = o.icms_grupo;
    // ⚠️ INTEIRO, não string. A ACBr devolve 400 `InvalidJson: Invalid Integer JSON value at
    // $.infNFe.det[0].imposto.ICMS.ICMS00.orig` — o XML de origem entrega '0' como TEXTO e o
    // espelho repassava o texto. Bateu na 1ª emissão real do módulo (31/08/2026).
    // O builder de exportação, provado em produção, sempre mandou `orig: 0`.
    const orig = Math.trunc(nz(o.icms.orig));
    const cst = s.cst_manual || o.icms.CST || o.icms.CSOSN || '';
    const vBC = r2(nz(o.icms.vBC) * f);
    const pICMS = nz(o.icms.pICMS);
    const vICMS = r2(nz(o.icms.vICMS) * f);
    const vBCST = r2(nz(o.icms.vBCST) * f);
    const vST = r2(nz(o.icms.vICMSST) * f);
    const vFCPST = r2(nz(o.icms.vFCPST) * f);

    // ⚠️ CORREÇÃO DE 31/08/2026 — A ST VOLTOU PARA OS CAMPOS DE ST.
    //
    // A 1ª versão (17/08) mandava o ICMS-ST retido para `vOutro` e o declarava em texto no
    // `infAdFisco`, citando o RICMS/2000-SP art. 127 §5º. Estava errado, e o erro só apareceu
    // na 1ª transmissão: a ACBr recusou com «O campo ICMS10.vBCST é obrigatório» em 13 itens.
    //
    // O layout fecha o argumento sozinho: **CST 10 EXIGE modBCST/vBCST/pICMSST/vICMSST**.
    // Não existe CST 10 sem ST destacada — logo, ou a ST está nos campos dela, ou o CST está
    // errado. E o CST está certo:
    //   · SEFAZ-SP, Resposta à Consulta 26749/2022 — devolução de mercadoria adquirida com ST
    //     é emitida com CFOP 6.411 e CST 10.
    //   · A devolução tem que reproduzir a MESMA base de cálculo e a MESMA alíquota da operação
    //     original, senão o fornecedor não consegue recuperar o ST que recolheu. É esse o motivo
    //     de existir a nota de devolução: desfazer a operação nos livros de quem vendeu.
    // Mandar a ST como "outras despesas" some com ela do lugar onde a contabilidade procura.
    //
    // O total NÃO muda — vNF = vProd + vST + vIPIDevol dá o mesmo número que dava com vOutro.
    // Muda a CLASSIFICAÇÃO, que é o que o fisco e o fornecedor leem. Número certo em campo
    // errado é a mesma família de erro do `orig` como texto.
    const grupoST = vST > 0 ? {
      modBCST: Math.trunc(nz(o.icms.modBCST) || 4),
      ...(nz(o.icms.pMVAST) ? { pMVAST: nz(o.icms.pMVAST) } : {}),
      ...(nz(o.icms.pRedBCST) ? { pRedBCST: nz(o.icms.pRedBCST) } : {}),
      vBCST, pICMSST: nz(o.icms.pICMSST), vICMSST: vST,
      ...(vFCPST > 0 ? { pFCPST: nz(o.icms.pFCPST), vFCPST } : {}),
    } : {};

    let ICMS: Record<string, unknown>;
    if (g === 'ICMS00' || g === 'ICMS10' || g === 'ICMS20' || g === 'ICMS70' || g === 'ICMS90') {
      ICMS = { [`ICMS${cst}`]: {
        orig, CST: cst,
        modBC: Math.trunc(nz(o.icms.modBC) || 3),
        ...(nz(o.icms.pRedBC) ? { pRedBC: nz(o.icms.pRedBC) } : {}),   // exigido em 20 e 70
        vBC, pICMS, vICMS,
        ...(nz(o.icms.vFCP) ? { pFCP: nz(o.icms.pFCP), vFCP: r2(nz(o.icms.vFCP) * f) } : {}),
        ...grupoST,
      } };
      vBCTot += vBC; vICMSTot += vICMS;
      vBCSTTot += vBCST; vSTTot += vST; vFCPSTTot += vFCPST;
    } else if (g === 'ICMS60') {
      // Mercadoria que JÁ veio com ST retida anteriormente: não há imposto a destacar.
      ICMS = { ICMS60: { orig, CST: '60' } };
    } else if (g.startsWith('ICMSSN') && !emitenteSimples) {
      // 🔴 23/11/2026 — Aquidaban, ACBr 400: «ICMSSN201.modBCST/vBCST/pCredSN… é obrigatório».
      // A origem era de fornecedor do SIMPLES (CRT 1, CSOSN 201) e o espelho copiava o CSOSN.
      // Mas quem EMITE a devolução é o tenant, e os três (Colorado, Cosmos, Aquidaban) são
      // regime NORMAL (CRT 3): emitente fora do Simples não pode usar CSOSN — a SEFAZ recusaria
      // mesmo com os campos preenchidos. O código tem que ser o do EMITENTE, não o da origem.
      //
      // Conversão (decisão do dono, 23/11/2026 — "com o crédito devolvido"):
      //   · CSOSN 500 (ST já retida antes)  → CST 60, sem imposto a destacar.
      //   · demais (101/102/201/202/900…)   → CST 90, DESTACANDO o crédito que a nota do Simples
      //     permitiu aproveitar (pCredSN / vCredICMSSN, art. 23 da LC 123/2006). Quem é regime
      //     normal e se creditou na entrada estorna esse crédito na devolução. CSOSN sem crédito
      //     (102/202…) sai CST 90 com ICMS zero.
      //   · ST da origem, se houver valor, vai nos campos de ST do próprio CST 90 (mesma regra
      //     de 31/08: ST nos campos de ST, nunca em vOutro).
      // `cst_manual` de 2 dígitos (CST) prevalece — o operador pode forçar 41/40/60/90.
      const csosn = String(o.icms.CSOSN || '');
      const cstN = (s.cst_manual && /^\d{2}$/.test(s.cst_manual)) ? s.cst_manual : (csosn === '500' ? '60' : '90');
      if (cstN === '90') {
        const pCred = nz(o.icms.pCredSN);
        const vBC90 = pCred > 0 && nz(o.icms.vCredICMSSN) > 0 ? vProd : 0;
        const vICMS90 = r2(vBC90 * pCred / 100);
        ICMS = { ICMS90: {
          orig, CST: '90',
          ...(vBC90 > 0 ? { modBC: 3, vBC: vBC90, pICMS: pCred, vICMS: vICMS90 } : {}),
          ...grupoST,
        } };
        vBCTot += vBC90; vICMSTot += vICMS90;
        // Só soma ST se o grupo de ST foi de fato emitido. O CSOSN 201 desta origem trazia
        // vBCST 5.424,63 com pICMSST 0 e vICMSST 0 — somar a base sem emitir o grupo deu
        // cStat 533 (Total da BC ICMS-ST difere do somatório dos itens) no ensaio de 23/11.
        if (vST > 0) { vBCSTTot += vBCST; vSTTot += vST; vFCPSTTot += vFCPST; }
        if (vICMS90 > 0) avisosCredSN.push({ item: String(s.numero_item), v: vICMS90, p: pCred });
      } else if (cstN === '60') {
        ICMS = { ICMS60: { orig, CST: '60' } };
      } else {
        ICMS = { ICMS40: { orig, CST: cstN } };
      }
    } else if (g.startsWith('ICMSSN')) {
      ICMS = { [g]: { orig, CSOSN: cst } };
    } else {
      ICMS = { ICMS40: { orig, CST: cst || '41' } };
    }

    // `vOutro` agora carrega só o que a origem tinha como outras despesas — nunca mais a ST.
    const vOutro = r2(nz(o.vOutro) * f);
    vOutroTot += vOutro;

    // ── IPI devolvido: grupo próprio, só válido com finNFe=4 ───────────────────────────────
    if (vST > 0) avisosST.push(String(s.numero_item));

    const vIPIorig = nz(o.ipi?.vIPI);
    const vIPIDevol = r2(vIPIorig * f);
    if (vIPIDevol > 0) vIPIDevolTot += vIPIDevol;

    const vPIS = r2(nz(o.pis?.vPIS) * f);
    const vCOFINS = r2(nz(o.cofins?.vCOFINS) * f);
    vPISTot += vPIS; vCOFINSTot += vCOFINS;

    const imposto: Record<string, unknown> = {
      ICMS,
      PIS: o.pis_grupo ? { [o.pis_grupo]: montaPisCofins(o.pis!, o.pis_grupo, f, 'PIS') } : { PISNT: { CST: '07' } },
      COFINS: o.cofins_grupo ? { [o.cofins_grupo]: montaPisCofins(o.cofins!, o.cofins_grupo, f, 'COFINS') } : { COFINSNT: { CST: '07' } },
    };
    // ── Reforma tributária: IBS/CBS ────────────────────────────────────────────────────────
    // 🔴 14/09/2026 — Colorado, rejeição real: cStat 1026 "Alíquota do IBS da UF inválida".
    // A 1ª versão espelhava CEGAMENTE o CST/cClassTrib da nota de ORIGEM. Quando a origem tinha
    // CFOP 5501 ("remessa com fim específico de exportação"), o item vinha com CST 410 /
    // cClassTrib 410004 — imunidade de EXPORTAÇÃO, correto ali. Mas a devolução (CFOP 5503) NÃO
    // é uma operação de exportação — herdar o código de imunidade de exportação faz a SEFAZ
    // recusar a alíquota (zerada) como inválida para essa operação.
    // Fix: quando o CFOP DESTA DEVOLUÇÃO é da família "fim específico de exportação" (miolo
    // 501/503/504/505 — mesma família de CFOP_DEVOLUCAO acima), usa o par override de
    // `config_nfe.ibscbs_cst_devolucao`/`ibscbs_cclasstrib_devolucao` (default 410/410999 —
    // "operações não onerosas sem previsão de tributação", pesquisa fiscal LC 214/2025 art. 17 +
    // comunidade contábil; SEM fonte SEFAZ 100% explícita pra este CFOP — por isso configurável,
    // não hardcoded, mesmo motivo que levou o par de exportação a ficar configurável em 03/08).
    // Fora dessa família, continua espelhando a origem normalmente (comportamento anterior).
    const ehFimEspecificoExport = /503$/.test(cfop);
    if (ehFimEspecificoExport && opts.ibscbsDevolucao) {
      // ⚠️ gIBSCBS é VEDADO quando CST=410 (mesma regra já descoberta na exportação, ver
      // nfe-export-payload.ts): sem alíquota, o subgrupo não é preenchido — só CST+cClassTrib.
      imposto.IBSCBS = { CST: opts.ibscbsDevolucao.cst, cClassTrib: opts.ibscbsDevolucao.cClassTrib };
    } else if (o.ibscbs) {
      // 🔴 30/11/2026 — Aquidaban, rejeição real: cStat 1021 «Grupo gIBSCBS informado
      // indevidamente [nItem: 2]». A origem (CFOP 6920, CST 410 / cClassTrib 410999) trazia SÓ
      // CST+cClassTrib — o subgrupo gIBSCBS é vedado nesse CST. O espelho antigo montava o
      // gIBSCBS sempre, com zeros. Regra: o gIBSCBS só vai se a origem o tinha (vBC presente);
      // sem ele, copia só o par CST/cClassTrib.
      if (o.ibscbs.vBC === undefined) {
        imposto.IBSCBS = { CST: o.ibscbs.CST, cClassTrib: o.ibscbs.cClassTrib };
      } else {
        const gr = espelhaIbsCbs(o.ibscbs, f);
        imposto.IBSCBS = gr;
        const gg = gr.gIBSCBS;
        ibsBCTot += gg.vBC; ibsUFTot += gg.gIBSUF.vIBSUF; ibsMunTot += gg.gIBSMun.vIBSMun;
        ibsTot += gg.vIBS; cbsTot += gg.gCBS.vCBS;
      }
    }

    return {
      nItem: idx + 1,
      prod: {
        cProd: o.cProd, cEAN: o.cEAN || 'SEM GTIN',
        // Homologação exige o texto padrão no 1º item — sem ele a SEFAZ rejeita a nota inteira.
        xProd: (tpAmb === 2 && idx === 0) ? HOM_XPROD : o.xProd,
        NCM: o.NCM, CFOP: cfop,
        uCom: o.uCom, qCom: r4(qDev), vUnCom: nz(o.vUnCom), vProd,
        cEANTrib: o.cEAN || 'SEM GTIN', uTrib: o.uTrib || o.uCom,
        qTrib: r4(nz(o.qTrib) * f || qDev), vUnTrib: nz(o.vUnTrib) || nz(o.vUnCom),
        ...(vOutro > 0 ? { vOutro } : {}),
        indTot: 1,
      },
      imposto,
      // ── DFeReferenciado — POR ITEM (NT 2025.002-RTC v1.40, regra VC02-14) ────────────────
      // Rejeição 321 no ensaio: «NF-e de devolucao de mercadoria nao possui documento fiscal
      // referenciado por item [nItem: 1]». A referência só no cabeçalho (ide/NFref) deixou de
      // bastar: a reforma tributária exige o vínculo item-a-item para o fisco apurar IBS/CBS e
      // validar o crédito. Obrigatório a partir de 01/09/2026 — a SEFAZ-MS já cobra em agosto.
      // `nItem` é o número do item NA NOTA DE ORIGEM, não a posição nesta nota: numa devolução
      // parcial as duas divergem, e apontar para o item errado liga o crédito ao produto errado.
      DFeReferenciado: { chaveAcesso: nf.chave, nItem: Number(o.numero_item) },
      // Grupo de devolução de tributos — Rejeição 354 se vier sem finNFe=4.
      ...(vIPIDevol > 0 ? { impostoDevol: { pDevol, IPI: { vIPIDevol } } } : {}),
    };
  });

  // ⚠️ `vIPIDevol` COMPÕE o total. A SEFAZ valida (Rejeição 610):
  //   vNF = vProd − vDesc − vICMSDeson + vST + vFCPST + vFrete + vSeg + vOutro + vII + vIPI + vIPIDevol
  // Consequência bonita e que serve de conferência: numa devolução TOTAL o vNF bate exatamente
  // com o vNF da nota de origem — devolveu tudo, devolveu o mesmo valor.
  const vNF = r2(vProdTot + vSTTot + vFCPSTTot + vOutroTot + vIPIDevolTot);

  // Total ou parcial: o fornecedor precisa saber disso antes de conferir caixa por caixa.
  const devolveTudo = sel.length === nf.itens.length && sel.every((s) => {
    const o = porItem.get(Number(s.numero_item));
    return !!o && Math.abs(Number(s.quantidade) - nz(o.qCom)) < 1e-9;
  });

  // A ST agora vai destacada nos campos próprios (ver o bloco de ICMS), então aqui fica só o
  // que o fisco precisa para amarrar esta nota à operação que ela desfaz.
  const infAdFisco = [
    avisosST.length ? `Devolucao de mercadoria sujeita a substituicao tributaria, com ST reproduzida `
      + `nos campos proprios conforme a operacao original (${avisosST.length} itens).` : '',
    avisosCredSN.length ? `Mercadoria adquirida de optante do Simples Nacional: ICMS destacado (CST 90) `
      + `corresponde ao estorno do credito aproveitado na entrada (art. 23 da LC 123/2006), `
      + `R$ ${avisosCredSN.reduce((a, x) => a + x.v, 0).toFixed(2).replace('.', ',')}.` : '',
    `Devolucao referente a NF-e ${nf.numero}/${nf.serie} de ${(nf.dhEmi || '').slice(0, 10)}, chave ${nf.chave}.`,
  ].filter(Boolean).join(' ').slice(0, 2000);

  // ── INFORMAÇÕES COMPLEMENTARES (31/08) ──────────────────────────────────────────────────
  // As observações do operador ficavam em `infAdFisco` — a caixa RESERVADO AO FISCO do DANFE.
  // Lugar errado: quem lê esse documento é o FORNECEDOR, e o campo dele é `infCpl`. Recado
  // escrito na caixa que o destinatário não olha é recado que não foi dado.
  // A referência à nota de origem sai nos dois: o fisco precisa dela, e o fornecedor também
  // (é por ela que ele acha a venda no sistema dele para dar baixa).
  const infCpl = [
    `Devolucao ${devolveTudo ? 'total' : 'parcial'} referente a NF-e no ${nf.numero}, serie ${nf.serie}`
      + `, emitida em ${dataBR(nf.dhEmi)}.`,
    opts.observacoes || '',
  ].filter(Boolean).join(' ').slice(0, 5000);

  return {
    ambiente,
    infNFe: {
      versao: '4.00',
      // ── ide COMPLETO (corrigido em 31/08, 1ª emissão real) ────────────────────────────
      // Faltavam `dhEmi`, `cMunFG`, `tpImp`, `tpEmis`, `tpAmb` e `verProc`, e o `cUF` ia como
      // 0 com um comentário afirmando que "o emissor resolve". Não resolve — o builder de
      // exportação, autorizado em produção, sempre mandou o código da UF. Suposição escrita
      // em comentário não vira contrato; é só uma suposição com aparência de decisão.
      ide: {
        cUF: UF_CODE[emit.uf] ?? 50,
        cNF: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
        natOp: 'DEVOLUCAO DE COMPRA',
        mod: 55, serie: opts.serie ?? SERIE_DEVOLUCAO, nNF: numero,
        dhEmi: buildDhEmi(emit.uf),
        tpNF: 1,                 // SAÍDA: a mercadoria sai de quem devolve
        idDest,
        cMunFG: String(emit.municipio_ibge ?? '9999999'),
        tpImp: 1, tpEmis: 1, cDV: 0, tpAmb,
        finNFe: 4,               // DEVOLUÇÃO — obrigatório para CFOP de devolução
        indFinal: 0, indPres: 9, indIntermed: 0,
        procEmi: 0, verProc: 'AduanExp 1.0',
        // ⚠️ SEM `NFref` AQUI — e não é esquecimento.
        // Até a NT 2025.002 a referência no cabeçalho era obrigatória (rejeição 321 sem ela).
        // Com o referenciamento por item (`det/DFeReferenciado`), os dois passam a ser
        // MUTUAMENTE EXCLUDENTES: mandar ambos dá rejeição 1010 «NF-e com referenciamento de
        // documento a nivel de nota e a nivel de item». Confirmado no ensaio de 31/08.
      },
      // ⚠️ SÓ DÍGITOS. O cadastro guarda CNPJ/IE/CEP/telefone COM máscara, e a ACBr valida por
      // regex: `01.524.628/0001-59` reprova em ^([0-9A-Z]{12}[0-9]{2})$ e ainda estoura o
      // tamanho 14. Descoberto no ensaio de homologação de 31/08 — o builder confiava que o
      // cadastro viria limpo, e cadastro nunca vem limpo.
      emit: {
        CNPJ: digitos(emit.cnpj), xNome: txt(emit.razao_social, 60),
        IE: digitos(emit.ie) || 'ISENTO', CRT: Math.trunc(nz(emit.crt) || 3),
        enderEmit: {
          xLgr: txt(emit.endereco, 60), nro: txt(emit.numero, 60) || 'S/N',
          xBairro: txt(emit.bairro, 60),
          cMun: digitos(emit.municipio_ibge), xMun: txt(emit.municipio_nome, 60),
          UF: txt(emit.uf, 2).toUpperCase(), CEP: digitos(emit.cep),
          cPais: '1058', xPais: 'BRASIL',
          // fone: 6 a 14 dígitos. Telefone mal cadastrado derrubaria a nota inteira por um
          // campo OPCIONAL — se não couber na regra, sai fora em vez de reprovar tudo.
          ...(digitos(emit.fone).length >= 6 && digitos(emit.fone).length <= 14
            ? { fone: digitos(emit.fone) } : {}),
        },
      },
      // Destinatário = quem nos vendeu.
      dest: {
        CNPJ: nf.emit.CNPJ, xNome: nf.emit.xNome,
        indIEDest: nf.emit.IE ? 1 : 9, ...(nf.emit.IE ? { IE: nf.emit.IE } : {}),
        enderDest: {
          xLgr: nf.emit_ender.xLgr, nro: nf.emit_ender.nro, xBairro: nf.emit_ender.xBairro,
          cMun: nf.emit_ender.cMun, xMun: nf.emit_ender.xMun, UF: fornUF, CEP: nf.emit_ender.CEP,
          cPais: '1058', xPais: 'BRASIL',
        },
      },
      det,
      total: {
        ICMSTot: {
          vBC: r2(vBCTot), vICMS: r2(vICMSTot), vICMSDeson: 0,
          // vFCP/vFCPST/vFCPSTRet são OBRIGATÓRIOS no ICMSTot — a ACBr recusa sem eles
          // («O campo infNFe.total.ICMSTot.vFCP é obrigatório», ensaio de 31/08). Zero é um
          // valor; ausente não é.
          vFCP: 0,
          vBCST: r2(vBCSTTot), vST: r2(vSTTot),   // ST reproduzida — ver o bloco de ICMS acima
          vFCPST: r2(vFCPSTTot), vFCPSTRet: 0,
          vProd: r2(vProdTot), vFrete: 0, vSeg: 0, vDesc: 0, vII: 0,
          vIPI: 0, vIPIDevol: r2(vIPIDevolTot),   // Rejeição 863 se não bater com os itens
          vPIS: r2(vPISTot), vCOFINS: r2(vCOFINSTot),
          vOutro: r2(vOutroTot), vNF,
        },
        // ── IBS/CBS no total (reforma tributária) ────────────────────────────────────────
        // Rejeição 1119 «Total de IBS e CBS nao informado» no ensaio de 31/08. Sai SEMPRE,
        // zerado quando a nota de origem não tem o grupo: a SEFAZ cobra a estrutura, não o
        // valor — a mesma lição que a exportação aprendeu com a 1115 em 01/08.
        // ⚠️ 23/11/2026 — a regra é "total SE E SOMENTE SE algum item tem o grupo": a origem da
        // Aquidaban (fornecedor do Simples) não tem IBSCBS em item nenhum, e o total sempre
        // presente deu cStat 1118 «Total de IBS e CBS informado indevidamente» em homologação.
        // A 1119 de 31/08 era o caso oposto (itens COM grupo e total ausente).
        ...(det.some((d) => d.imposto.IBSCBS) ? { IBSCBSTot: {
          vBCIBSCBS: r2(ibsBCTot),
          gIBS: {
            vIBS: r2(ibsTot), vCredPres: 0, vCredPresCondSus: 0,
            gIBSUF:  { vDif: 0, vDevTrib: 0, vIBSUF: r2(ibsUFTot) },
            gIBSMun: { vDif: 0, vDevTrib: 0, vIBSMun: r2(ibsMunTot) },
          },
          gCBS: { vCBS: r2(cbsTot), vDif: 0, vDevTrib: 0, vCredPres: 0, vCredPresCondSus: 0 },
        } } : {}),
      },
      // TRANSPORTE (21/08/2026 — retorno da ASTRA; transportadora e veículo em 31/08).
      // Antes ia `modFrete: 0` fixo e SEM o grupo <vol>, e o fornecedor teve que pedir carta
      // de correção por três coisas: modalidade do frete, peso bruto e quantidade de volumes.
      // Numa devolução o volume NÃO se deduz da origem: voltam as caixas que o operador separou,
      // não as que vieram. Por isso vem de fora — o XML só sugere espécie e marca.
      transp: montaTransporte(opts.transporte),
      pag: { detPag: [{ indPag: 0, tPag: '90', vPag: 0 }] },  // sem fluxo financeiro
      infAdic: { infAdFisco, ...(infCpl ? { infCpl } : {}) },
      // ── RESPONSÁVEL TÉCNICO (31/08) ───────────────────────────────────────────────────
      // Rejeição 972 «Obrigatoria as informacoes do responsavel tecnico» no ensaio. Faltava
      // aqui e existia no builder de exportação desde sempre — o módulo novo não herdou.
      // Mesmas variáveis de ambiente, para o dado da SoftHam ter um lugar só.
      infRespTec: {
        CNPJ: digitos(process.env.RESP_TEC_CNPJ || '17504829000124'),
        xContato: txt(process.env.RESP_TEC_CONTATO || 'HAMILTON LUIZ R SILVA', 60),
        email: txt(process.env.RESP_TEC_EMAIL || 'contato@softham.com.br', 60),
        fone: digitos(process.env.RESP_TEC_FONE || '67996078885').slice(0, 14),
      },
    },
  };
}

function montaPisCofins(campos: Record<string, string>, grupo: string, f: number, qual: 'PIS' | 'COFINS') {
  const cst = campos.CST || '07';
  // Grupo sem base de cálculo (PISNT/COFINSNT, alíquota zero) carrega só o CST.
  if (!campos.vBC) return { CST: cst };
  const vBC = r2(nz(campos.vBC) * f);
  const p = nz(campos[`p${qual}`]);
  const v = r2(nz(campos[`v${qual}`]) * f);
  return { CST: cst, vBC, [`p${qual}`]: p, [`v${qual}`]: v };
}

/** Espelha o grupo IBS/CBS da origem, rateando os valores pela fração devolvida. */
function espelhaIbsCbs(o: Record<string, string>, f: number) {
  const esc = (k: string) => r2(nz(o[k]) * f);
  return {
    CST: o.CST, cClassTrib: o.cClassTrib,
    gIBSCBS: {
      vBC: esc('vBC'),
      gIBSUF: { pIBSUF: nz(o.pIBSUF), vIBSUF: esc('vIBSUF') },
      gIBSMun: { pIBSMun: nz(o.pIBSMun), vIBSMun: esc('vIBSMun') },
      vIBS: esc('vIBS'),
      gCBS: { pCBS: nz(o.pCBS), vCBS: esc('vCBS') },
    },
  };
}
