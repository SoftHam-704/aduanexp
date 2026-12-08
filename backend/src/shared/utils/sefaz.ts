/** cStat que AUTORIZA o uso da NF-e: 100 (autorizada), 120 (autorizada com alerta da SEFAZ,
 *  ACBr API 3.2.56) e 150 (autorizada fora de prazo). Tratar um deles como rejeição libera a
 *  reemissão de uma nota que já vale. Só NF-e: MDF-e tem regra própria. */
export const nfeAutorizada = (codigo: unknown): boolean => [100, 120, 150].includes(Number(codigo));
