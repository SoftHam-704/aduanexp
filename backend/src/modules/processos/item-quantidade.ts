// Recalcula o item do processo depois que a quantidade consumida da nota de entrada muda.
//
// Por que existe (23/12/2026): editar a quantidade gravava quantidade_trib = quantidade COMERCIAL e deixava o
// peso e o preço tributável antigos. Um item de 30 UN = 411 KG reduzido para 27 UN saiu na NF-e como "27 KG",
// quando o certo era 369,9 KG. A quantidade tributável é a estatística da DU-E e a base do chaveamento.
//
// A conta é a mesma do vínculo (`vincularCore`): tributável proporcional à quantidade consumida, preço unitário
// tributável = total ÷ tributável, peso líquido = tributável quando a unidade tributável é KG.
// Item com correção manual no processo (`quantidade_trib_original` preenchido) mantém o fator corrigido pelo
// operador: a tributável acompanha a quantidade na proporção, sem voltar para o valor da nota.

/** $1 = uuid[] de itens do processo. Só SELECT: devolve como o item deve ficar pelo consumo atual. */
export const SQL_ITEM_PELO_CONSUMO = `
  SELECT i.id, s.qtd, ROUND(s.qtd * i.valor_unitario, 2) AS total,
         CASE WHEN i.quantidade_trib_original IS NULL THEN s.trib_nota
              ELSE COALESCE(ROUND(i.quantidade_trib * s.qtd / NULLIF(i.quantidade, 0), 4), s.trib_nota) END AS trib,
         CASE WHEN i.quantidade_trib_original IS NULL THEN s.unid_nota ELSE i.unidade_tributaria END AS unid
    FROM itens_processo i
    JOIN (
      SELECT ce.item_processo_id, SUM(ce.quantidade) AS qtd,
             ROUND(SUM(COALESCE(ce.quantidade * NULLIF(nei.quantidade_trib, 0) / NULLIF(nei.quantidade, 0), ce.quantidade)), 4) AS trib_nota,
             MAX(COALESCE(nei.unidade_trib, nei.unidade)) AS unid_nota
        FROM consumo_entrada ce
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
       WHERE ce.item_processo_id = ANY($1::uuid[])
       GROUP BY ce.item_processo_id
    ) s ON s.item_processo_id = i.id`;

/** Chamar na MESMA transação, depois de gravar consumo_entrada. Não recalcula os totais do processo. */
export async function recalcularItemPeloConsumo(c: any, itemId: string): Promise<void> {
  await c.query(`
    UPDATE itens_processo ip
       SET quantidade = novo.qtd,
           valor_total = novo.total,
           quantidade_trib = novo.trib,
           unidade_tributaria = novo.unid,
           preco_unitario_trib = CASE WHEN novo.trib > 0 THEN ROUND(novo.total / novo.trib, 6) ELSE ip.valor_unitario END,
           peso_liquido = CASE WHEN TRIM(novo.unid) ILIKE 'kg' THEN novo.trib ELSE ip.peso_liquido END
      FROM (${SQL_ITEM_PELO_CONSUMO}) novo
     WHERE ip.id = novo.id`, [[itemId]]);
}
