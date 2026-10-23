/**
 * Nº do MIC e do CRT = Cód. AANT + sequência, SEMPRE com 11 caracteres ("BR" + 9 dígitos).
 * O que muda de empresa para empresa é só quanto do número o AANT ocupa:
 *   Colorado  BR6300 (6) + 5 dígitos → BR630004100
 *   Cosmos    BR5980 (6) + 5 dígitos → BR598006886
 *   Rio Aquidaban BR585 (5) + 6 dígitos → BR585007987   (MIC real de 05/03/2026)
 * Antes a sequência era fixa em 5 dígitos, o que servia à Colorado e à Cosmos mas geraria
 * "BR58500001" (10 caracteres) para a Rio Aquidaban. Sem AANT cadastrado mantém os 5 de sempre.
 */
export const COMPRIMENTO_NUMERO_MIC_CRT = 11;
const SEQ_PADRAO = 5;

export function seqDigitosAant(aant: string | null | undefined): number {
  const a = String(aant ?? '').trim();
  if (!a) return SEQ_PADRAO;
  return Math.max(1, COMPRIMENTO_NUMERO_MIC_CRT - a.length);
}
