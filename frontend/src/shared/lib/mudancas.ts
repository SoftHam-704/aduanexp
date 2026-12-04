/** Aviso de gravação: `api.ts` chama `avisarGravacao` a cada requisição que NÃO é GET e deu certo. */
const ouvintes = new Set<() => void>();
export const avisarGravacao = () => ouvintes.forEach((f) => f());
/** Chama `f` a cada gravação. Devolve a função que cancela o aviso. */
export const aoGravar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
