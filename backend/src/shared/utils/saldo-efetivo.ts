/**
 * SALDO EFETIVO do estoque — UMA definição para todos os painéis.
 *
 * saldo = comprado − exportado COM NF-e de exportação AUTORIZADA − vendido no mercado interno.
 *
 * Mercadoria vinculada a processo SEM nota autorizada continua no estoque: não saiu do país, e o
 * prazo do fim específico segue correndo. `v_saldo_entrada.qtd_em_estoque` desconta TODO consumo
 * (é o saldo DISPONÍVEL para vincular, e continua certo para isso) — mas não é o "parado em estoque".
 *
 * 07/08/2026: o Hub de Exportação passou a usar esta regra. 04/12/2026: o Painel Financeiro ainda
 * lia `v_saldo_entrada` e mostrava outro valor para a mesma palavra (R$ 79 mil × R$ 109 mil no
 * tenant de demonstração) — agora os dois leem daqui.
 *
 * Uso: `WITH ${SQL_SALDO_EFETIVO_CTE} SELECT ... FROM saldo` (colunas de `saldo`: id, nota_entrada_id,
 * comprada, valor_unitario, exp_ok, exp_pend, interna, qtd_saldo, valor_saldo).
 */
export const SQL_SALDO_EFETIVO_CTE = `
      cons AS (
        SELECT ce.nota_entrada_item_id, ce.origem, ce.quantidade,
               (ce.origem = 'EXPORT' AND EXISTS (
                  SELECT 1 FROM itens_processo ip
                    JOIN nfes_saida n ON n.processo_id = ip.processo_id
                   WHERE ip.id = ce.item_processo_id
                     AND n.tipo = 'EXPORTACAO' AND n.status = 'AUTORIZADA')) AS autorizado
          FROM consumo_entrada ce
      ), item AS (
        SELECT nei.id, nei.nota_entrada_id, nei.quantidade AS comprada, nei.valor_unitario,
               COALESCE(SUM(c.quantidade) FILTER (WHERE c.origem='EXPORT' AND c.autorizado), 0) AS exp_ok,
               COALESCE(SUM(c.quantidade) FILTER (WHERE c.origem='EXPORT' AND NOT c.autorizado), 0) AS exp_pend,
               COALESCE(SUM(c.quantidade) FILTER (WHERE c.origem='INTERNO'), 0) AS interna
          FROM notas_entrada_itens nei
          LEFT JOIN cons c ON c.nota_entrada_item_id = nei.id
         GROUP BY nei.id
      ), saldo AS (
        SELECT i.*, (i.comprada - i.exp_ok - i.interna) AS qtd_saldo,
               (i.comprada - i.exp_ok - i.interna) * i.valor_unitario AS valor_saldo
          FROM item i
      )`;
