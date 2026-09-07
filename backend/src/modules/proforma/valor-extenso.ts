/**
 * Valor por extenso em português — exigido no rodapé da Factura Proforma
 * ("NOVENTA MIL, QUATROCENTOS E VINTE REAIS E SETENTA E SEIS CENTAVOS").
 *
 * Escrito à mão, sem biblioteca — mesma decisão do gerador de `.xlsx` do chaveamento: uma
 * dependência nova para 60 linhas de lógica estável não se paga.
 *
 * Casos que a implementação trata de propósito (são onde essas rotinas erram):
 *   1 real · 1 centavo (singular) · 100 = "cem" mas 101 = "cento e um" · 1000 = "mil" sem "um" ·
 *   valor sem centavos (não escreve "e zero centavos") · centavos sem inteiro ("apenas X centavos").
 */

const UNI = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
const DEZ_ESPECIAL = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

/** 1 a 999 por extenso. */
function ate999(n: number): string {
  if (n === 100) return 'cem';                       // 100 é "cem"; 101 já é "cento e um"
  const c = Math.floor(n / 100), d = Math.floor((n % 100) / 10), u = n % 10;
  const partes: string[] = [];
  if (c) partes.push(CEM[c]);
  if (d === 1) partes.push(DEZ_ESPECIAL[u]);
  else {
    if (d) partes.push(DEZ[d]);
    if (u) partes.push(UNI[u]);
  }
  return partes.join(' e ');
}

const ESCALAS: { sing: string; plur: string; valor: number }[] = [
  { sing: 'bilhão', plur: 'bilhões', valor: 1_000_000_000 },
  { sing: 'milhão', plur: 'milhões', valor: 1_000_000 },
  { sing: 'mil', plur: 'mil', valor: 1_000 },
];

/** Inteiro por extenso (0 a 999 bilhões). */
export function numeroPorExtenso(n: number): string {
  if (n === 0) return 'zero';
  const partes: string[] = [];
  let resto = Math.floor(n);
  for (const e of ESCALAS) {
    const q = Math.floor(resto / e.valor);
    if (q > 0) {
      // "mil" não leva "um" na frente: 1.000 = "mil", não "um mil".
      const prefixo = e.valor === 1_000 && q === 1 ? '' : `${ate999(q)} `;
      partes.push(`${prefixo}${q === 1 ? e.sing : e.plur}`.trim());
      resto -= q * e.valor;
    }
  }
  if (resto > 0) partes.push(ate999(resto));
  // Vírgula entre escalas e "e" antes da última parte — como na fatura real:
  // "NOVENTA MIL, QUATROCENTOS E VINTE REAIS".
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')}, ${partes[partes.length - 1]}`;
}

/**
 * Valor monetário por extenso.
 * @param moedaSing  nome da moeda no singular ("real")
 * @param moedaPlur  no plural ("reais")
 */
export function valorPorExtenso(valor: number, moedaSing = 'real', moedaPlur = 'reais'): string {
  // Arredonda ANTES de separar: 0.1 + 0.2 em float não dá 0.30, e o extenso sairia com 29 centavos.
  const total = Math.round(Number(valor || 0) * 100);
  const inteiro = Math.floor(total / 100);
  const centavos = total % 100;

  const partes: string[] = [];
  if (inteiro > 0) {
    // "de reais" quando o valor termina em milhão/bilhão exatos: diz-se "um milhão DE reais",
    // mas "um milhão, duzentos e trinta e quatro mil… reais" (sem "de"). Pego no teste.
    const exatoEmMilhoes = inteiro >= 1_000_000 && inteiro % 1_000_000 === 0;
    const moeda = inteiro === 1 ? moedaSing : moedaPlur;
    partes.push(`${numeroPorExtenso(inteiro)} ${exatoEmMilhoes ? 'de ' : ''}${moeda}`);
  }
  if (centavos > 0) partes.push(`${numeroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);

  // O zero também sai em caixa alta — o rodapé da fatura é todo maiúsculo.
  if (!partes.length) return `zero ${moedaPlur}`.toUpperCase();
  return partes.join(' e ').toUpperCase();
}
