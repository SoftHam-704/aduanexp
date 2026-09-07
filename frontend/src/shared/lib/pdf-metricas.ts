// Larguras dos glifos das fontes base-14 do PDF (unidades por 1000 do tamanho da fonte).
//
// Por que isto existe (10/08/2026): o navegador mede o texto em **Times New Roman**, mas o PDF
// desenha em **Times-Roman** — parentes próximas, com larguras ligeiramente diferentes. Sobre
// quinze caracteres a diferença passa de 1pt: o nome do emitente vazava a borda da caixa e o
// trecho seguinte encavalava o anterior, comendo o espaço ("PONTA PORA - MSFone/Fax").
//
// Com a tabela dá para saber a largura NATURAL do texto no PDF e comprimi-lo/esticá-lo com o
// operador `Tz` até bater exatamente com a largura que o navegador mediu. O texto passa a ocupar
// a caixa que lhe foi reservada, sempre — e isso vale para qualquer documento, não só o DANFE.
//
// Fonte dos números: métricas AFM oficiais das base-14 (Adobe). Acentuadas herdam a largura da
// letra sem acento, que é como essas fontes de fato são desenhadas.

type Tabela = Record<number, number>;

/** Monta a tabela a partir de "código:largura" compacto, faixa 32..126. */
function montar(larguras: number[]): Tabela {
  const t: Tabela = {};
  for (let i = 0; i < larguras.length; i++) t[32 + i] = larguras[i];
  return t;
}

//                     ! "  #  $  %  &  '  (  )  *  +  ,  -  .  /  0-9        :  ;  <  =  >  ?  @
const TIMES = montar([250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278,
  500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564, 564, 444, 921,
  722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611,
  333, 278, 333, 469, 500, 333,
  444, 500, 444, 500, 444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444,
  480, 200, 480, 541]);

const TIMES_BOLD = montar([250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250, 278,
  500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570, 570, 500, 930,
  722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778, 667, 944, 722, 778, 611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667,
  333, 278, 333, 581, 500, 333,
  500, 556, 444, 556, 444, 333, 500, 556, 278, 333, 556, 278, 833, 556, 500, 556, 556, 444, 389, 333, 556, 500, 722, 500, 500, 444,
  394, 220, 394, 520]);

const HELV = montar([278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584]);

const HELV_BOLD = montar([278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500,
  389, 280, 389, 584]);

/** Acentuada → letra base: nessas fontes a largura é a mesma. */
const SEM_ACENTO: Record<string, string> = {
  'À': 'A', 'Á': 'A', 'Â': 'A', 'Ã': 'A', 'Ä': 'A', 'Å': 'A', 'Æ': 'A', 'Ç': 'C',
  'È': 'E', 'É': 'E', 'Ê': 'E', 'Ë': 'E', 'Ì': 'I', 'Í': 'I', 'Î': 'I', 'Ï': 'I',
  'Ñ': 'N', 'Ò': 'O', 'Ó': 'O', 'Ô': 'O', 'Õ': 'O', 'Ö': 'O', 'Ø': 'O',
  'Ù': 'U', 'Ú': 'U', 'Û': 'U', 'Ü': 'U', 'Ý': 'Y',
  'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'æ': 'a', 'ç': 'c',
  'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i',
  'ñ': 'n', 'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ø': 'o',
  'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ý': 'y', 'ÿ': 'y',
  'º': 'o', 'ª': 'a', '·': '.', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"',
};

const TABELAS: Record<string, Tabela> = {
  'Times-Roman': TIMES, 'Times-Bold': TIMES_BOLD,
  'Helvetica': HELV, 'Helvetica-Bold': HELV_BOLD,
};

/** Largura natural do texto, em pontos, se desenhado nesta fonte e tamanho. */
export function larguraTexto(txt: string, fonte: string, tamanho: number): number {
  if (fonte.startsWith('Courier')) return txt.length * 0.6 * tamanho; // monoespaçada: 600/1000
  const tab = TABELAS[fonte] || HELV;
  let soma = 0;
  for (const ch of txt) {
    const base = SEM_ACENTO[ch] ?? ch;
    soma += tab[base.charCodeAt(0)] ?? 500;
  }
  return (soma / 1000) * tamanho;
}
