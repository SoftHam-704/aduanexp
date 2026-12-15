// Percurso do MDF-e (ide/infPercurso/UFPer). A SEFAZ rejeita com 663 "Percurso informado inválido" quando a UF de
// início e a de fim NÃO são vizinhas e o XML não traz as UFs intermediárias, na ordem. Caso real (15/12/2026):
// RS → MS saiu sem percurso; o correto é SC e PR. Início e fim vizinhos (SP → MS) ou iguais: nada a informar,
// e as UFs de início e de fim NUNCA entram na lista (MOC do MDF-e).
//
// O sistema deduz o caminho MAIS CURTO pela vizinhança das UFs. É o percurso que a tabela da SEFAZ espera
// entre estados distantes; se a viagem real fugir dele, o campo editável por manifesto é o próximo passo.

const ARESTAS: Array<[string, string]> = [
  ['AC', 'AM'], ['AC', 'RO'], ['AL', 'PE'], ['AL', 'SE'], ['AL', 'BA'], ['AP', 'PA'],
  ['AM', 'RR'], ['AM', 'PA'], ['AM', 'MT'], ['AM', 'RO'],
  ['BA', 'SE'], ['BA', 'PE'], ['BA', 'PI'], ['BA', 'TO'], ['BA', 'GO'], ['BA', 'MG'], ['BA', 'ES'],
  ['CE', 'PI'], ['CE', 'PE'], ['CE', 'PB'], ['CE', 'RN'], ['DF', 'GO'], ['DF', 'MG'], ['ES', 'MG'], ['ES', 'RJ'],
  ['GO', 'TO'], ['GO', 'MG'], ['GO', 'MS'], ['GO', 'MT'], ['MA', 'PI'], ['MA', 'TO'], ['MA', 'PA'],
  ['MT', 'RO'], ['MT', 'PA'], ['MT', 'TO'], ['MT', 'MS'], ['MS', 'MG'], ['MS', 'SP'], ['MS', 'PR'],
  ['MG', 'RJ'], ['MG', 'SP'], ['PA', 'RR'], ['PA', 'TO'], ['PB', 'PE'], ['PB', 'RN'], ['PR', 'SP'], ['PR', 'SC'],
  ['PE', 'PI'], ['PI', 'TO'], ['RJ', 'SP'], ['RS', 'SC'],
];

const VIZINHAS: Record<string, string[]> = {};
for (const [a, b] of ARESTAS) { (VIZINHAS[a] ??= []).push(b); (VIZINHAS[b] ??= []).push(a); }
for (const uf of Object.keys(VIZINHAS)) VIZINHAS[uf].sort();   // desempate determinístico

/** UFs intermediárias entre `ini` e `fim`, na ordem da viagem. [] quando são a mesma UF, vizinhas ou desconhecidas. */
export function ufsDoPercurso(ini?: string | null, fim?: string | null): string[] {
  const a = String(ini || '').toUpperCase(); const b = String(fim || '').toUpperCase();
  if (!a || !b || a === b || !VIZINHAS[a] || !VIZINHAS[b]) return [];
  const veio = new Map<string, string | null>([[a, null]]);
  const fila = [a];
  while (fila.length) {
    const u = fila.shift()!;
    if (u === b) break;
    for (const v of VIZINHAS[u]) if (!veio.has(v)) { veio.set(v, u); fila.push(v); }
  }
  if (!veio.has(b)) return [];
  const caminho: string[] = [];
  for (let u: string | null = b; u; u = veio.get(u) ?? null) caminho.unshift(u);
  return caminho.slice(1, -1);
}
