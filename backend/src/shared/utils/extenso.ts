// Valor por extenso — compartilhado pela Fatura Agregada e pelas impressões por processo (17/11/2026).

// Valor por extenso (pt-BR, reais/centavos).
export function porExtenso(valor: number): string {
  const u = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const c = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const tresc = (n: number): string => {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    const parts: string[] = [];
    const cen = Math.floor(n / 100), dez = Math.floor((n % 100) / 10), un = n % 10;
    if (cen) parts.push(c[cen]);
    if (n % 100 < 20 && n % 100 > 0) parts.push(u[n % 100]);
    else { if (dez) parts.push(d[dez]); if (un) parts.push(u[un]); }
    return parts.join(' e ');
  };
  const inteiro = Math.floor(valor); const cent = Math.round((valor - inteiro) * 100);
  const grupos: string[] = [];
  const milhao = Math.floor(inteiro / 1_000_000), milhar = Math.floor((inteiro % 1_000_000) / 1000), resto = inteiro % 1000;
  if (milhao) grupos.push(`${milhao === 1 ? 'um milhão' : tresc(milhao) + ' milhões'}`);
  if (milhar) grupos.push(`${milhar === 1 ? 'mil' : tresc(milhar) + ' mil'}`);
  if (resto) grupos.push(tresc(resto));
  let txt = grupos.join(' e ') || 'zero';
  txt += inteiro === 1 ? ' real' : ' reais';
  if (cent) txt += ` e ${tresc(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`;
  return txt.toUpperCase();
}

// Amount in words (English) — usado no Remision (remito PY). Ex.: "Two Hundred ... Dollar and Twenty Five cents."
export function inWords(valor: number): string {
  const u = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const d = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const tresc = (n: number): string => {
    const parts: string[] = [];
    const cen = Math.floor(n / 100), rem = n % 100;
    if (cen) parts.push(`${u[cen]} Hundred`);
    if (rem) {
      let r = '';
      if (rem < 20) r = u[rem];
      else { r = d[Math.floor(rem / 10)]; if (rem % 10) r += `-${u[rem % 10]}`; }
      parts.push(parts.length ? `and ${r}` : r);
    }
    return parts.join(' ');
  };
  const inteiro = Math.floor(valor); const cent = Math.round((valor - inteiro) * 100);
  const grupos: string[] = [];
  const milhao = Math.floor(inteiro / 1_000_000), milhar = Math.floor((inteiro % 1_000_000) / 1000), resto = inteiro % 1000;
  if (milhao) grupos.push(`${tresc(milhao)} Million`);
  if (milhar) grupos.push(`${tresc(milhar)} Thousand`);
  if (resto) grupos.push(tresc(resto));
  let txt = grupos.join(', ') || 'Zero';
  txt += inteiro === 1 ? ' Dollar' : ' Dollar';
  if (cent) txt += ` and ${tresc(cent)} cents`;
  return `${txt}.`;
}
