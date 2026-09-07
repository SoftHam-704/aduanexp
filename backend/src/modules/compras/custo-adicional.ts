/**
 * CUSTO ADICIONAL — as despesas da nota de entrada que compõem o custo do produto.
 *
 * ── O PROBLEMA (relato do dono, 03/09/2026) ─────────────────────────────────────────────────
 * Quando a nota da indústria vem com frete, seguro, IPI ou outras despesas, o operador RATEAVA
 * À MÃO esses valores entre os itens para formar um custo final, e só então aplicava o
 * percentual de acréscimo. O sistema aplicava a margem sobre o valor do produto PURO.
 *
 * Medido em dado real: nota 113339 da Colorado, R$ 144,46 de frete fora do custo. A venda saiu
 * de 11.667,96 × 1,08 em vez de 11.812,42 × 1,08 — **R$ 156,02 a menos**, sem ninguém perceber.
 * Margem que se perde em silêncio é pior que erro que trava: ninguém vai investigar.
 *
 * ── POR QUE O VALOR É EDITÁVEL ──────────────────────────────────────────────────────────────
 * O XML é SUGESTÃO, não verdade final. O dono relatou o caso do caminhão que quebrou no
 * trajeto: a manutenção virou despesa daquela carga e não está em XML nenhum. Quem sabe o custo
 * real é quem pagou. Por isso guardamos os dois valores — `custo_adicional_xml` (o que a nota
 * trouxe) e `custo_adicional` (o que vale) — e a tela pode oferecer "voltar ao valor da nota".
 *
 * ── A REGRA DO RATEIO ───────────────────────────────────────────────────────────────────────
 * Proporcional ao VALOR de cada item, com o resíduo de arredondamento no último. Valor é o
 * critério certo aqui: as unidades divergem entre itens (peça, caixa, m²) e não se somam.
 * A soma dos rateios bate EXATAMENTE com o total — senão o custo final da nota não fecha com a
 * soma dos custos dos itens, e a conferência do operador perde o sentido.
 */

const r2 = (n: number) => Number(n.toFixed(2));
const r4 = (n: number) => Number(n.toFixed(4));
const num = (v: any): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** O que o XML sugere como custo adicional. `vDesc` entra NEGATIVO: desconto reduz o custo.
 *  Nunca devolve negativo — desconto maior que as despesas vira 0 (o abate já está no vProd). */
export function custoAdicionalDoXml(nf: {
  frete?: number | null; seguro?: number | null; outras_despesas?: number | null;
  desconto?: number | null; valor_ipi?: number | null; valor_st?: number | null;
}): number {
  const soma = num(nf.frete) + num(nf.seguro) + num(nf.outras_despesas)
             + num(nf.valor_ipi) + num(nf.valor_st) - num(nf.desconto);
  return Math.max(0, r2(soma));
}

export interface ItemRateio { id?: string; numero_item?: number; valor_total: any }

/**
 * Rateia `total` entre os itens, proporcional ao valor. Devolve o valor de cada um na MESMA
 * ordem recebida. A soma é garantida igual a `total`.
 */
export function ratearPorValor(itens: ItemRateio[], total: number): number[] {
  const t = r2(num(total));
  if (!(t > 0) || !itens.length) return itens.map(() => 0);

  const base = itens.map((i) => num(i.valor_total));
  const soma = base.reduce((a, b) => a + b, 0);
  let acumulado = 0;

  return itens.map((_, i) => {
    // Resíduo no último: a soma tem que fechar ao centavo com o total informado.
    if (i === itens.length - 1) return r2(t - acumulado);
    // Se todos os valores forem zero (não deveria, mas o mundo é o mundo), divide igual em vez
    // de dividir por zero e devolver NaN para dentro de um cálculo de preço.
    const fatia = r2(soma > 0 ? t * (base[i] / soma) : t / itens.length);
    acumulado = r2(acumulado + fatia);
    return fatia;
  });
}

/**
 * Recalcula `custo_rateado` e o valor de VENDA dos itens de uma nota.
 *
 * venda = (valor do produto + rateio do custo adicional) × (1 + margem)
 *
 * Um lugar só: a importação e o ajuste de margem/custo chamam esta função. Se cada um fizesse a
 * própria conta, um deles ficaria para trás numa mudança e a nota passaria a ter dois preços de
 * venda dependendo de por onde foi salva.
 */
export async function recalcularCustoEVenda(client: any, notaId: string): Promise<void> {
  const nota = (await client.query(
    `SELECT COALESCE(custo_adicional,0) AS custo, COALESCE(percentual_acrescimo,0) AS pct
       FROM notas_entrada WHERE id = $1`, [notaId])).rows[0];
  if (!nota) return;

  const itens = (await client.query(
    `SELECT id, valor_total, quantidade FROM notas_entrada_itens
      WHERE nota_entrada_id = $1 ORDER BY numero_item`, [notaId])).rows;
  if (!itens.length) return;

  const rateios = ratearPorValor(itens, num(nota.custo));
  const fator = 1 + num(nota.pct) / 100;

  for (let i = 0; i < itens.length; i++) {
    const it = itens[i];
    const rateio = rateios[i];
    const custoTotal = r2(num(it.valor_total) + rateio);
    const qtd = num(it.quantidade);
    // O unitário deriva do total (não o contrário): é o total que precisa fechar com a nota.
    // Quantidade zero não pode virar divisão por infinito num campo de preço.
    const vendaTotal = r2(custoTotal * fator);
    const vendaUnit = qtd > 0 ? r4(vendaTotal / qtd) : 0;
    await client.query(
      `UPDATE notas_entrada_itens
          SET custo_rateado = $1, valor_venda_total = $2, valor_venda_unitario = $3
        WHERE id = $4`, [r4(rateio), vendaTotal, vendaUnit, it.id]);
  }
}
