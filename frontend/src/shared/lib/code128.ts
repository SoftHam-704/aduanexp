// Code128 subconjunto C — o código de barras da chave de acesso do DANFE.
//
// Escrito à mão pelo mesmo motivo do gerador de PDF e do de .xlsx: sem dependência externa,
// porque o deploy não toca node_modules. E porque é pequeno: o subconjunto C codifica PARES de
// dígitos, que é exatamente o caso da chave (44 dígitos = 22 pares, sempre par).
//
// Cada símbolo tem 11 módulos descritos por 6 larguras alternadas barra/espaço, começando por
// BARRA. O terminador tem 13 módulos (7 larguras). A conferência é
// (valor_inicial + Σ posição × valor) mod 103.

const PADROES = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const INICIO_C = 105;
const PARADA = 106;

/**
 * Converte os dígitos em uma lista de barras: `{ largura, barra }` em MÓDULOS.
 * Quem desenha decide quantos pixels vale um módulo.
 */
export function code128c(digitos: string): { largura: number; barra: boolean }[] {
  let d = String(digitos || '').replace(/\D/g, '');
  if (d.length % 2 === 1) d = '0' + d; // o subconjunto C exige quantidade par

  const valores: number[] = [];
  for (let i = 0; i < d.length; i += 2) valores.push(Number(d.slice(i, i + 2)));

  let soma = INICIO_C;
  valores.forEach((v, i) => { soma += v * (i + 1); });
  const verificador = soma % 103;

  const simbolos = [INICIO_C, ...valores, verificador, PARADA];
  const barras: { largura: number; barra: boolean }[] = [];
  for (const s of simbolos) {
    const padrao = PADROES[s];
    for (let i = 0; i < padrao.length; i++) {
      barras.push({ largura: Number(padrao[i]), barra: i % 2 === 0 });
    }
  }
  return barras;
}
