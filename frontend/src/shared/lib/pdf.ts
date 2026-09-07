import { larguraTexto } from './pdf-metricas';
// Escritor mínimo de PDF — SEM dependência externa.
//
// Por que escrito à mão: o projeto não tem lib de PDF, e o deploy NÃO toca node_modules
// (instalar pacote exige intervenção manual no servidor — já doeu com o nodemailer e com o
// pdf-parse). Mesmo motivo e mesmo espírito do `backend/src/shared/xlsx.ts`.
//
// Escopo deliberadamente pequeno: página A4, retângulos preenchidos, texto em fonte base-14
// (Helvetica/Courier, sem embutir arquivo de fonte) e imagem JPEG. É exatamente o que os
// documentos da exportação precisam — eles são régua, texto e tabela.
//
// O texto sai VETORIAL, não como imagem: a aduana paraguaia recebe um PDF em que dá para
// buscar e copiar o número da fatura, o RUC e o NCM. Um "print da tela" não daria isso, e o
// arquivo pesaria dez vezes mais.

export type Cor = { r: number; g: number; b: number };

/** Base-14: não embute arquivo de fonte, então o PDF sai com poucos KB. */
export type Fonte = 'Helvetica' | 'Helvetica-Bold' | 'Courier' | 'Courier-Bold' | 'Times-Roman' | 'Times-Bold';

// Times entrou em 10/08/2026 e NÃO é preferência estética: o DANFE é composto em Times New Roman,
// e desenhar em Helvetica um texto MEDIDO em Times estoura a célula (Helvetica é mais larga) —
// a coluna seguinte pintava por cima e comia o último dígito. Times-Roman é base-14 do PDF e tem
// as mesmas métricas da Times New Roman, então o que foi medido é o que sai.
const FONTES: Fonte[] = ['Helvetica', 'Helvetica-Bold', 'Courier', 'Courier-Bold', 'Times-Roman', 'Times-Bold'];

type OpRet = { t: 'ret'; x: number; y: number; w: number; h: number; cor: Cor };
type OpTexto = { t: 'texto'; x: number; y: number; txt: string; fonte: Fonte; tam: number; cor: Cor; larguraAlvo?: number };
type OpImg = { t: 'img'; x: number; y: number; w: number; h: number; idx: number };
export type Op = OpRet | OpTexto | OpImg;

/** A4 retrato, em pontos (1pt = 1/72"). */
export const A4 = { largura: 595.28, altura: 841.89 };

// WinAnsi cobre todo o português e o espanhol. Fora do Latin-1 só entram sinais tipográficos,
// que mapeamos à mão — sem isso um travessão viraria lixo no meio do documento.
const WINANSI_EXTRA: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87,
  'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97,
  '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

/** Texto → bytes WinAnsi, com os escapes que a sintaxe de string do PDF exige. */
function stringPdf(txt: string): number[] {
  const out: number[] = [0x28]; // (
  for (const ch of txt) {
    let c = WINANSI_EXTRA[ch] ?? ch.codePointAt(0)!;
    if (c > 0xff) c = 0x3f; // '?' — não há como representar sem embutir fonte
    if (c === 0x28 || c === 0x29 || c === 0x5c) out.push(0x5c); // ( ) \
    out.push(c);
  }
  out.push(0x29); // )
  return out;
}

const num = (n: number) => (Math.round(n * 1000) / 1000).toString();
const corPdf = (c: Cor) => `${num(c.r / 255)} ${num(c.g / 255)} ${num(c.b / 255)}`;

export type ImagemJpeg = { bytes: Uint8Array; largura: number; altura: number };

/**
 * Monta o arquivo. Cada página é uma lista de operações em coordenadas de PDF
 * (origem no canto INFERIOR esquerdo — quem chama já converte).
 */
export function montarPdf(paginas: Op[][], imagens: ImagemJpeg[] = []): Blob {
  const partes: (string | Uint8Array)[] = [];
  const offsets: number[] = [];
  let posicao = 0;

  const escrever = (p: string | Uint8Array) => {
    partes.push(p);
    posicao += typeof p === 'string' ? p.length : p.length;
  };
  // Objetos são numerados a partir de 1; o índice 0 do xref é a entrada livre obrigatória.
  const abrirObjeto = (n: number) => { offsets[n] = posicao; escrever(`${n} 0 obj\n`); };

  const nPaginas = paginas.length;
  const idCatalogo = 1;
  const idArvore = 2;
  const idFonte0 = 3;                          // 4 fontes: 3,4,5,6
  const idImagem0 = idFonte0 + FONTES.length;  // uma por imagem
  const idPagina0 = idImagem0 + imagens.length;
  const idConteudo0 = idPagina0 + nPaginas;
  const totalObjetos = idConteudo0 + nPaginas;

  escrever('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  abrirObjeto(idCatalogo);
  escrever(`<</Type/Catalog/Pages ${idArvore} 0 R>>\nendobj\n`);

  abrirObjeto(idArvore);
  const kids = paginas.map((_, i) => `${idPagina0 + i} 0 R`).join(' ');
  escrever(`<</Type/Pages/Kids[${kids}]/Count ${nPaginas}>>\nendobj\n`);

  FONTES.forEach((f, i) => {
    abrirObjeto(idFonte0 + i);
    escrever(`<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>\nendobj\n`);
  });

  // JPEG entra CRU no PDF: o filtro /DCTDecode é o próprio JPEG, então não precisamos
  // de zlib nem de conversão de pixel. É por isso que o logo vira JPEG antes de entrar.
  imagens.forEach((im, i) => {
    abrirObjeto(idImagem0 + i);
    escrever(`<</Type/XObject/Subtype/Image/Width ${im.largura}/Height ${im.altura}`
      + `/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${im.bytes.length}>>\nstream\n`);
    escrever(im.bytes);
    escrever('\nendstream\nendobj\n');
  });

  const recFontes = FONTES.map((_, i) => `/F${i} ${idFonte0 + i} 0 R`).join('');
  const recImagens = imagens.length
    ? `/XObject<<${imagens.map((_, i) => `/Im${i} ${idImagem0 + i} 0 R`).join('')}>>` : '';

  paginas.forEach((_, i) => {
    abrirObjeto(idPagina0 + i);
    escrever(`<</Type/Page/Parent ${idArvore} 0 R/MediaBox[0 0 ${num(A4.largura)} ${num(A4.altura)}]`
      + `/Resources<</Font<<${recFontes}>>${recImagens}>>/Contents ${idConteudo0 + i} 0 R>>\nendobj\n`);
  });

  paginas.forEach((ops, i) => {
    const fluxo = renderizarPagina(ops);
    abrirObjeto(idConteudo0 + i);
    escrever(`<</Length ${fluxo.length}>>\nstream\n${fluxo}\nendstream\nendobj\n`);
  });

  const inicioXref = posicao;
  let xref = `xref\n0 ${totalObjetos + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjetos; n++) {
    xref += `${String(offsets[n] ?? 0).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<</Size ${totalObjetos + 1}/Root ${idCatalogo} 0 R>>\nstartxref\n${inicioXref}\n%%EOF\n`;
  escrever(xref);

  // As partes de texto vão como latin1 (1 byte por caractere) para que os offsets do xref,
  // contados em caracteres acima, sejam exatamente os offsets em bytes do arquivo.
  const bytes: Uint8Array[] = partes.map((p) => {
    if (typeof p !== 'string') return p;
    const b = new Uint8Array(p.length);
    for (let i = 0; i < p.length; i++) b[i] = p.charCodeAt(i) & 0xff;
    return b;
  });
  return new Blob(bytes as BlobPart[], { type: 'application/pdf' });
}

function renderizarPagina(ops: Op[]): string {
  const linhas: string[] = [];
  let corAtual = '';
  for (const op of ops) {
    if (op.t === 'ret') {
      if (op.w <= 0 || op.h <= 0) continue;
      const c = corPdf(op.cor);
      if (c !== corAtual) { linhas.push(`${c} rg`); corAtual = c; }
      linhas.push(`${num(op.x)} ${num(op.y)} ${num(op.w)} ${num(op.h)} re f`);
    } else if (op.t === 'img') {
      linhas.push(`q ${num(op.w)} 0 0 ${num(op.h)} ${num(op.x)} ${num(op.y)} cm /Im${op.idx} Do Q`);
    } else {
      const c = corPdf(op.cor);
      if (c !== corAtual) { linhas.push(`${c} rg`); corAtual = c; }
      const f = FONTES.indexOf(op.fonte);
      const s = String.fromCharCode(...stringPdf(op.txt));
      // `Tz` faz o trecho caber EXATAMENTE na largura que o navegador mediu. Sem isso, a diferença
      // de métrica entre a fonte da tela e a do PDF vaza a célula e come o espaço do trecho
      // seguinte. Limitado a 85–115% para que uma medida estranha não deforme o texto.
      let tz = 100;
      if (op.larguraAlvo && op.larguraAlvo > 0) {
        const natural = larguraTexto(op.txt, op.fonte, op.tam);
        if (natural > 0) tz = Math.min(115, Math.max(85, (op.larguraAlvo / natural) * 100));
      }
      const escalaH = Math.abs(tz - 100) < 0.5 ? '' : ` ${num(tz)} Tz`;
      linhas.push(`BT /F${f < 0 ? 0 : f} ${num(op.tam)} Tf${escalaH} ${num(op.x)} ${num(op.y)} Td ${s} Tj ET`);
    }
  }
  return linhas.join('\n');
}

/** Dispara o download no navegador. */
export function baixar(blob: Blob, nomeArquivo: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
