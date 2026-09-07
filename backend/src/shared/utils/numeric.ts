/**
 * O driver pg devolve NUMERIC/DECIMAL como STRING. Sempre normalize antes de
 * calcular dinheiro/quantidade (regra fiscal — ver skill nfe-routines).
 */
export const num = (v: unknown): number => {
  if (v == null) return 0;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isNaN(n) ? 0 : n;
};

/** Converte campos NUMERIC (string) de uma linha em number, in-place defensivo. */
export function numFields<T extends Record<string, any>>(row: T, fields: (keyof T)[]): T {
  const out = { ...row };
  for (const f of fields) out[f] = num(out[f]) as any;
  return out;
}
