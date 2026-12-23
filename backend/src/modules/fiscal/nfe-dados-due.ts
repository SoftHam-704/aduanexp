// "Dados para a DU-E": o que quem registra no Portal precisa informar em cada item da NF-e de exportação,
// principalmente a NOTA REFERENCIADA (a do fornecedor, com fim específico). Só leitura, não transmite nada.
//
// Por que existe (23/12/2026): o dado certo já estava no sistema, mas quem digitava no Portal pôs a chave da
// própria NF-e de exportação nos 5 itens da DU-E (DUEX-ER0162 e DUEX-ER0363).
//
// A NF-e AUTORIZADA manda nas chaves: é com ela que o Portal confere. O consumo do estoque completa o que a NF-e
// não leva: o número do item na nota do fornecedor e a quantidade na unidade tributável.
import { Request, Response, NextFunction } from 'express';
import { remessasDoConsumo, CFOPS_FIM_ESPECIFICO, RemessaConsumida } from '../due/due-remessas';

export interface ReferenciaDue { chave: string; nota: string; fornecedor: string | null; item_nota: number | null; quantidade: number | null }
export interface ItemDadosDue { item: number; descricao: string; ncm: string; quantidade: number; unidade: string; exige_nota: boolean; referencias: ReferenciaDue[] }

const normal = (v: unknown) => String(v ?? '').trim().toUpperCase();
const n4 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
const digitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
/** nº da nota dentro da chave de acesso (posições 26 a 34). */
const numeroDaChave = (chave: string) => String(Number(chave.slice(25, 34)));
const lista = <T,>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

export function montarDadosDue(det: any[], consumoPorItem: Map<number, RemessaConsumida[]>): { itens: ItemDadosDue[]; avisos: string[] } {
  const avisos: string[] = [];
  const itens = det.map((d: any): ItemDadosDue => {
    const p = d.prod; const n = Number(d.nItem);
    const quantidade = Number(p.qTrib) || 0;
    const base = { item: n, descricao: String(p.xProd ?? ''), ncm: digitos(p.NCM), quantidade, unidade: String(p.uTrib ?? '') };
    // Venda direta (7102): a nota de compra não é remessa com fim específico, o Portal não a pede.
    if (String(p.CFOP) !== '7501') return { ...base, exige_nota: false, referencias: [] };

    const naNota = [...new Set(lista<any>(p.detExport).map((e) => digitos(e?.exportInd?.chNFe)).filter((c) => c.length === 44))];
    const consumo = consumoPorItem.get(n) ?? [];
    if (!naNota.length) {
      avisos.push(`Item ${n}: a NF-e não cita a nota do fornecedor. O Portal vai recusar este item.`);
      return { ...base, exige_nota: true, referencias: [] };
    }
    const doEstoque = new Set(consumo.map((r) => r.chave));
    const confere = doEstoque.size === naNota.length && naNota.every((c) => doEstoque.has(c));
    if (!confere) {
      avisos.push(`Item ${n}: o vínculo com o estoque não é mais o da NF-e. Use a chave abaixo e confira o item e a quantidade na nota do fornecedor.`);
      return { ...base, exige_nota: true, referencias: naNota.map((chave) => {
        const r = consumo.find((x) => x.chave === chave);
        return { chave, nota: numeroDaChave(chave), fornecedor: r?.fornecedor_nome ?? null, item_nota: null, quantidade: null };
      }) };
    }
    for (const r of consumo) {
      const nota = r.nota_numero || numeroDaChave(r.chave);
      const cfop = digitos(r.cfop_remessa); const ncm = digitos(r.ncm_remessa);
      if (cfop && !CFOPS_FIM_ESPECIFICO.includes(cfop)) avisos.push(`Item ${n}: a nota ${nota} do fornecedor saiu com CFOP ${cfop}, que não é de fim específico (${CFOPS_FIM_ESPECIFICO.join(', ')}). O Portal vai recusar.`);
      if (ncm && base.ncm && ncm !== base.ncm) avisos.push(`Item ${n}: a NCM é ${base.ncm} na NF-e e ${ncm} na nota ${nota} do fornecedor. O Portal vai recusar.`);
    }
    // A quantidade da nota do fornecedor só vale como número pronto se estiver na unidade da NF-e. Unidade trocada no
    // processo (ex.: PC para KG) deixa as duas diferentes: melhor "confira" do que um número com a unidade errada.
    const outraUnidade = (r: RemessaConsumida) => !!r.unidade_remessa && normal(r.unidade_remessa) !== normal(base.unidade);
    for (const r of consumo.filter(outraUnidade)) {
      avisos.push(`Item ${n}: a nota ${r.nota_numero || numeroDaChave(r.chave)} do fornecedor está em ${normal(r.unidade_remessa)} e a NF-e em ${normal(base.unidade)}. Confira a quantidade antes de digitar.`);
    }
    if (!consumo.some(outraUnidade)) {
      const soma = consumo.reduce((s, r) => s + Number(r.quantidade), 0);
      if (Math.abs(soma - quantidade) > 0.00005) avisos.push(`Item ${n}: as notas do fornecedor somam ${n4(soma)} ${base.unidade} e o item da NF-e tem ${n4(quantidade)} ${base.unidade}.${soma > quantidade ? ' O Portal pode recusar.' : ' Confira a quantidade da NF-e.'}`);
    }
    return { ...base, exige_nota: true, referencias: consumo.map((r) => ({
      chave: r.chave, nota: String(r.nota_numero || numeroDaChave(r.chave)), fornecedor: r.fornecedor_nome, item_nota: r.numero_item,
      quantidade: outraUnidade(r) ? null : Number(r.quantidade),
    })) };
  });
  return { itens, avisos: [...new Set(avisos)] };
}

export async function dadosDueDaNota(db: any, id: string): Promise<{ erro: [number, string] } | { dados: any }> {
  const n = (await db.query(
    `SELECT numero, tipo, status, chave_acesso, processo_id, payload, acbr_environment FROM nfes_saida WHERE id = $1`, [id])).rows[0];
  if (!n) return { erro: [404, 'NF-e não encontrada.'] };
  if (n.tipo !== 'EXPORTACAO' || n.status !== 'AUTORIZADA') return { erro: [409, 'Os dados para a DU-E saem de uma NF-e de exportação autorizada.'] };
  const det = lista<any>(n.payload?.infNFe?.det);
  if (String(n.chave_acesso || '').length !== 44 || !det.length) return { erro: [409, 'Esta NF-e não tem a chave ou os itens gravados.'] };

  const consumoPorItem = new Map<number, RemessaConsumida[]>();
  if (n.processo_id) {
    // nItem da NF-e = posição do item no processo (mesma ordem da emissão).
    const pos = new Map<string, number>((await db.query(
      `SELECT id, row_number() OVER (ORDER BY sequencia)::int AS n FROM itens_processo WHERE processo_id = $1`, [n.processo_id])).rows.map((r: any) => [r.id, r.n]));
    for (const r of await remessasDoConsumo(db, [n.processo_id])) {
      const k = pos.get(r.item_processo_id)!;
      consumoPorItem.set(k, [...(consumoPorItem.get(k) ?? []), r]);
    }
  }
  return { dados: { numero: n.numero, chave: n.chave_acesso, ambiente: n.acbr_environment, destinatario: n.payload.infNFe.dest?.xNome ?? '', ...montarDadosDue(det, consumoPorItem) } };
}

/** GET /api/fiscal/nfe/:id/dados-due */
export async function nfeDadosDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await dadosDueDaNota(req.db!, req.params.id);
    if ('erro' in r) { res.status(r.erro[0]).json({ success: false, message: r.erro[1] }); return; }
    res.json({ success: true, data: r.dados });
  } catch (e) { next(e); }
}
