// Remessas do fornecedor (notas com fim específico) que alimentam cada item exportado, a partir do consumo do
// estoque. Um lugar só: o rascunho da DU-E e o painel "Dados para a DU-E" da NF-e leem daqui.

/** CFOPs de remessa com fim específico: o Portal exige um deles para item 7501 (DUEX-ER0363). */
export const CFOPS_FIM_ESPECIFICO = ['5501', '5502', '6501', '6502'];

export interface RemessaConsumida {
  item_processo_id: string; processo_id: string; quantidade: string;
  numero_item: number | null; ncm_remessa: string | null; cfop_remessa: string | null; unidade_remessa: string | null;
  nota_id: string; nota_numero: string | null; chave: string; fornecedor_cnpj: string | null; fornecedor_nome: string | null;
}

/** Quantidade na unidade TRIBUTÁVEL da nota do fornecedor (a mesma da quantidade estatística: o Portal soma e
 *  compara, ER0365): consumo (comercial) × qTrib/qCom do item. Ex.: 3 UN de um item 3 UN = 35,1108 KG → 35,1108. */
export async function remessasDoConsumo(db: any, processoIds: string[]): Promise<RemessaConsumida[]> {
  return (await db.query(`
    SELECT ce.item_processo_id, ip.processo_id,
           ROUND(ce.quantidade * COALESCE(NULLIF(nei.quantidade_trib, 0) / NULLIF(nei.quantidade, 0), 1), 4) AS quantidade,
           nei.numero_item, nei.ncm AS ncm_remessa, nei.cfop AS cfop_remessa, COALESCE(nei.unidade_trib, nei.unidade) AS unidade_remessa,
           ne.id AS nota_id, ne.numero AS nota_numero, ne.chave,
           f.cnpj AS fornecedor_cnpj, f.nome AS fornecedor_nome
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = ANY($1::uuid[])
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      JOIN fornecedores f ON f.id = ne.fornecedor_id
     WHERE ce.origem = 'EXPORT' AND ne.chave IS NOT NULL
     ORDER BY ip.processo_id, ip.sequencia, ne.chave, nei.numero_item`, [processoIds])).rows;
}
