// Converte a FOLHA JÁ RENDERIZADA (o mesmo HTML que aparece no modal de impressão) em PDF.
//
// A decisão de arquitetura, e a razão de existir deste arquivo: **não há um segundo layout**.
// Reimplementar a Fatura Comercial, o Pack List e a Remision numa API de PDF criaria dois
// desenhos do mesmo documento, que divergiriam na primeira correção pedida pelo operador —
// exatamente o remendo que a casa não aceita. Aqui o PDF é lido da geometria que o navegador
// já calculou: mexeu no HTML, o PDF acompanha sozinho.
//
// Como funciona: percorre a árvore medindo `getBoundingClientRect` de cada elemento (fundo e
// bordas) e `Range.getClientRects` de cada nó de texto (uma caixa por LINHA, então quebra de
// linha vem de graça, com o alinhamento que o navegador aplicou). Converte px → pt e inverte
// o eixo Y, porque no PDF a origem é embaixo.
//
// Limites conhecidos e aceitos para estes documentos: sem cantos arredondados, sem gradiente,
// sem sombra, sem rotação, sem z-index (a ordem de pintura é a ordem do DOM). As folhas da
// exportação são régua, texto e tabela — nada disso aparece nelas.

import { A4, baixar, montarPdf, type Cor, type Fonte, type ImagemJpeg, type Op } from './pdf';

const MARGEM_PT = 28.35; // 10mm, a mesma do @page das telas de impressão

// Espessura ÚNICA das réguas, em pontos.
//
// O navegador resolve bordas colapsadas com larguras diferentes (medimos 0,509 · 0,677 e 1,353pt
// no mesmo DANFE) e, copiando cada uma, o PDF saía com traço irregular — uma coluna fininha ao
// lado de outra encorpada. Num formulário isso salta aos olhos. Toda borda fina passa a sair no
// mesmo peso; só borda declarada GROSSA de propósito (acima de 1,5px de tela) segue proporcional.
const REGUA_PT = 0.4;
const REGUA_LIMITE_PX = 1.5;

type Contexto = { escala: number; imagens: ImagemJpeg[] };

function corDe(css: string): Cor | null {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map((s) => parseFloat(s.trim()));
  if (p.length >= 4 && p[3] < 0.05) return null; // transparente: nada a pintar
  return { r: p[0], g: p[1], b: p[2] };
}

function fonteDe(cs: CSSStyleDeclaration): Fonte {
  const negrito = (parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400)) >= 600;
  const familia = cs.fontFamily || '';
  if (/mono|courier|consol/i.test(familia)) return negrito ? 'Courier-Bold' : 'Courier';
  // A largura tem de bater com a que o navegador MEDIU. Documento em serifada (o DANFE é Times
  // New Roman) desenhado em Helvetica fica mais largo e invade a célula vizinha.
  if (/times|georgia|garamond|serif/i.test(familia) && !/sans-serif/i.test(familia)) {
    return negrito ? 'Times-Bold' : 'Times-Roman';
  }
  return negrito ? 'Helvetica-Bold' : 'Helvetica';
}

/** Uma operação ainda em coordenadas de tela (px, origem no topo da folha). */
type OpTela = { topo: number; alt: number; emitir: (deslocamentoY: number, ctx: Contexto) => Op };

/**
 * Cabeçalho de tabela (`<thead>`) que precisa REPETIR nas páginas de continuação.
 * Ao imprimir pelo navegador o `<thead>` repete sozinho; num PDF montado à mão, não — e uma
 * folha de continuação sem "Quant / Produto / Total" é exatamente o tipo de coisa que o
 * despachante devolve. Guardamos os limites da tabela para saber em QUAL quebra repetir.
 */
type Cabecalho = { topo: number; alt: number; tabelaTopo: number; tabelaFim: number; ops: OpTela[] };

function coletar(raiz: HTMLElement, ctx: Contexto): { ops: OpTela[]; cortes: number[]; cabecalhos: Cabecalho[] } {
  const base = raiz.getBoundingClientRect();
  const ops: OpTela[] = [];
  // Pontos onde é seguro quebrar a página: fim de cada linha de tabela e de cada filho direto
  // da folha. Quebrar no meio de uma linha de item cortaria o texto ao meio.
  const cortes: number[] = [];
  const cabecalhos: Cabecalho[] = [];
  let coletandoCabecalho: Cabecalho | null = null;

  // ── Réguas já desenhadas ────────────────────────────────────────────────────────────────
  // Cada elemento tem quatro bordas, mas numa tabela com `border-collapse` (e entre caixas
  // encostadas) a borda direita de uma e a esquerda da vizinha ocupam praticamente o mesmo
  // lugar. O navegador pinta UMA linha; se eu pintar as duas, sai o dobro da espessura e o
  // documento fica sujo — foi o que apareceu nas divisórias de coluna e na linha de baixo.
  // Guardo as réguas já traçadas e ignoro a repetida.
  const regV: { x: number; y0: number; y1: number }[] = [];
  const regH: { y: number; x0: number; x1: number }[] = [];
  const TOLERANCIA = 1.3;  // px de tela: pega a borda encostada, longe de confundir colunas distintas

  const jaTracada = (x: number, y: number, w: number, h: number): boolean => {
    if (w <= h) {                                    // régua vertical
      const cx = x + w / 2, y0 = y, y1 = y + h;
      return regV.some((b) => Math.abs(b.x - cx) <= TOLERANCIA
        && Math.min(b.y1, y1) - Math.max(b.y0, y0) > (y1 - y0) * 0.5);
    }
    const cy = y + h / 2, x0 = x, x1 = x + w;        // régua horizontal
    return regH.some((b) => Math.abs(b.y - cy) <= TOLERANCIA
      && Math.min(b.x1, x1) - Math.max(b.x0, x0) > (x1 - x0) * 0.5);
  };
  const registrar = (x: number, y: number, w: number, h: number) => {
    if (w <= h) regV.push({ x: x + w / 2, y0: y, y1: y + h });
    else regH.push({ y: y + h / 2, x0: x, x1: x + w });
  };

  // Ponto único de saída: dentro de um <thead>, a operação entra TAMBÉM na lista do
  // cabeçalho, para ser repetida nas páginas de continuação.
  const adicionar = (op: OpTela) => { ops.push(op); if (coletandoCabecalho) coletandoCabecalho.ops.push(op); };

  const emitirRet = (x: number, y: number, w: number, h: number, cor: Cor, regua = false) =>
    adicionar({
      topo: y, alt: h,
      emitir: (dy, c) => {
        let px = MARGEM_PT + x * c.escala;
        let py = A4.altura - MARGEM_PT - (y - dy + h) * c.escala;
        let pw = w * c.escala;
        let ph = h * c.escala;
        // Régua fina: espessura fixa, centrada onde a borda estava.
        if (regua && Math.min(w, h) <= REGUA_LIMITE_PX) {
          if (w <= h) { px += pw / 2 - REGUA_PT / 2; pw = REGUA_PT; }
          else { py += ph / 2 - REGUA_PT / 2; ph = REGUA_PT; }
        }
        return { t: 'ret', cor, x: px, y: py, w: pw, h: ph };
      },
    });

  const andar = (no: Node) => {
    if (no.nodeType === Node.TEXT_NODE) {
      const txt = no.textContent ?? '';
      if (!txt.trim()) return;
      const pai = no.parentElement;
      if (!pai) return;
      const cs = getComputedStyle(pai);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const cor = corDe(cs.color) ?? { r: 0, g: 0, b: 0 };
      const fonte = fonteDe(cs);
      const tamPx = parseFloat(cs.fontSize) || 10;

      for (const { texto, caixa } of linhasDoTexto(no as Text)) {
        if (!texto.trim()) continue;
        const x = caixa.left - base.left;
        const topo = caixa.top - base.top;
        // A linha de base fica um pouco acima do rodapé da caixa; ~0.21em aproxima bem o
        // descendente das duas famílias que usamos.
        const baseLinha = topo + caixa.height - tamPx * 0.21;
        // A largura MEDIDA pelo navegador viaja junto: o escritor usa `Tz` para o trecho ocupar
        // exatamente essa largura, mesmo a fonte do PDF tendo métrica um pouco diferente.
        const larguraMedida = caixa.width;
        adicionar({
          topo, alt: caixa.height,
          emitir: (dy, c) => ({
            t: 'texto', txt: texto, fonte, cor,
            tam: tamPx * c.escala,
            larguraAlvo: larguraMedida * c.escala,
            x: MARGEM_PT + x * c.escala,
            y: A4.altura - MARGEM_PT - (baseLinha - dy) * c.escala,
          }),
        });
      }
      return;
    }
    if (no.nodeType !== Node.ELEMENT_NODE) return;

    const el = no as HTMLElement;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return;

    const r = el.getBoundingClientRect();
    const x = r.left - base.left;
    const y = r.top - base.top;

    const fundo = corDe(cs.backgroundColor);
    if (fundo && r.width > 0 && r.height > 0) emitirRet(x, y, r.width, r.height, fundo);

    // Bordas viram retângulos finos — é assim que a régua da tabela é desenhada no PDF.
    const cima = parseFloat(cs.borderTopWidth) || 0;
    const baixo = parseFloat(cs.borderBottomWidth) || 0;
    const esq = parseFloat(cs.borderLeftWidth) || 0;
    const dir = parseFloat(cs.borderRightWidth) || 0;
    const lados: [string, number, number, number, number][] = [
      ['Top', x, y, r.width, cima],
      ['Bottom', x, y + r.height - baixo, r.width, baixo],
      ['Left', x, y, esq, r.height],
      ['Right', x + r.width - dir, y, dir, r.height],
    ];
    for (const [lado, bx, by, bw, bh] of lados) {
      if (bw <= 0 || bh <= 0) continue;
      if ((cs as any)[`border${lado}Style`] === 'none') continue;
      const cor = corDe((cs as any)[`border${lado}Color`]);
      if (!cor) continue;
      if (jaTracada(bx, by, bw, bh)) continue;   // a vizinha já traçou esta régua
      registrar(bx, by, bw, bh);
      emitirRet(bx, by, bw, bh, cor, true);
    }

    if (el.tagName === 'IMG') {
      const jpeg = imagemParaJpeg(el as HTMLImageElement);
      if (jpeg) {
        const idx = ctx.imagens.push(jpeg) - 1;
        adicionar({
          topo: y, alt: r.height,
          emitir: (dy, c) => ({
            t: 'img', idx,
            x: MARGEM_PT + x * c.escala,
            y: A4.altura - MARGEM_PT - (y - dy + r.height) * c.escala,
            w: r.width * c.escala, h: r.height * c.escala,
          }),
        });
      }
      return;
    }

    if (el.tagName === 'TR' || el.parentElement === raiz) cortes.push(y + r.height);

    if (el.tagName === 'THEAD') {
      const tabela = el.closest('table');
      const rt = tabela ? tabela.getBoundingClientRect() : r;
      const cab: Cabecalho = {
        topo: y, alt: r.height,
        tabelaTopo: rt.top - base.top, tabelaFim: rt.top - base.top + rt.height,
        ops: [],
      };
      cabecalhos.push(cab);
      const anterior = coletandoCabecalho;
      coletandoCabecalho = cab;
      for (const filho of Array.from(el.childNodes)) andar(filho);
      coletandoCabecalho = anterior;
      return;
    }

    for (const filho of Array.from(el.childNodes)) andar(filho);
  };

  for (const filho of Array.from(raiz.childNodes)) andar(filho);
  return { ops, cortes, cabecalhos };
}

/**
 * Quebra o nó de texto nas linhas que o navegador realmente formou. Um `<td>` com descrição
 * longa ocupa duas linhas na tela — e tem de ocupar duas no PDF, no mesmo lugar.
 */
function linhasDoTexto(no: Text): { texto: string; caixa: DOMRect }[] {
  const faixa = document.createRange();
  faixa.selectNodeContents(no);
  const caixas = Array.from(faixa.getClientRects()).filter((c) => c.width > 0 || c.height > 0);
  const txt = no.textContent ?? '';
  if (caixas.length <= 1) return caixas.length ? [{ texto: txt, caixa: caixas[0] }] : [];

  // Mais de uma caixa = houve quebra. Descobrimos onde varrendo caractere a caractere e
  // vendo em que ponto o navegador passou para a linha seguinte.
  const saida: { texto: string; caixa: DOMRect }[] = [];
  let inicio = 0;
  let linha = 0;
  for (let i = 1; i <= txt.length && linha < caixas.length - 1; i++) {
    faixa.setStart(no, inicio);
    faixa.setEnd(no, i);
    if (faixa.getClientRects().length > 1) {
      saida.push({ texto: txt.slice(inicio, i - 1), caixa: caixas[linha] });
      inicio = i - 1;
      linha++;
    }
  }
  saida.push({ texto: txt.slice(inicio), caixa: caixas[linha] });
  return saida;
}

/**
 * Converte a imagem para JPEG via canvas — o PDF embute JPEG cru com /DCTDecode, sem
 * precisar de zlib. Fundo branco porque JPEG não tem transparência.
 */
function imagemParaJpeg(img: HTMLImageElement): ImagemJpeg | null {
  if (!img.complete || !img.naturalWidth) return null;
  try {
    const cv = document.createElement('canvas');
    cv.width = img.naturalWidth;
    cv.height = img.naturalHeight;
    const cx = cv.getContext('2d');
    if (!cx) return null;
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(img, 0, 0);
    const b64 = cv.toDataURL('image/jpeg', 0.92).split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, largura: cv.width, altura: cv.height };
  } catch {
    return null; // canvas contaminado por imagem de outra origem — segue sem o logo
  }
}

/**
 * Gera o PDF da folha e dispara o download.
 *
 * `folha` é o mesmo elemento que o modal mostra na tela — a largura dele define a escala,
 * de modo que a folha ocupe exatamente a área útil da A4.
 */
export function exportarPdf(folha: HTMLElement, nomeArquivo: string) {
  const larguraUtil = A4.largura - MARGEM_PT * 2;
  const alturaUtil = A4.altura - MARGEM_PT * 2;
  const escala = larguraUtil / folha.getBoundingClientRect().width;
  const alturaPaginaPx = alturaUtil / escala;

  const ctx: Contexto = { escala, imagens: [] };
  const { ops, cortes, cabecalhos } = coletar(folha, ctx);
  const alturaTotal = folha.getBoundingClientRect().height;
  const seguros = Array.from(new Set(cortes)).sort((a, b) => a - b);

  /** O cabeçalho da tabela que ATRAVESSA esta quebra — é ele que precisa repetir. */
  const cabecalhoEm = (y: number) =>
    cabecalhos.find((c) => c.tabelaTopo < y && c.tabelaFim > y && c.topo < y) ?? null;

  // Quebras nos pontos seguros: para cada página, o último corte que ainda cabe. A partir da
  // segunda, a altura útil encolhe pela faixa do cabeçalho repetido.
  const faixas: { inicio: number; fim: number; cabecalho: Cabecalho | null }[] = [];
  let inicio = 0;
  while (inicio < alturaTotal) {
    const cab = faixas.length === 0 ? null : cabecalhoEm(inicio);
    const disponivel = alturaPaginaPx - (cab ? cab.alt : 0);
    if (inicio + disponivel >= alturaTotal) { faixas.push({ inicio, fim: Infinity, cabecalho: cab }); break; }
    const cabe = seguros.filter((c) => c > inicio && c <= inicio + disponivel);
    const fim = cabe.length ? cabe[cabe.length - 1] : inicio + disponivel;
    if (fim <= inicio) { faixas.push({ inicio, fim: Infinity, cabecalho: cab }); break; } // trava de segurança
    faixas.push({ inicio, fim, cabecalho: cab });
    inicio = fim;
  }

  const paginas: Op[][] = faixas.map(() => []);
  faixas.forEach((f, p) => {
    if (!f.cabecalho) return;
    // Repete o cabeçalho encostado no topo da página. `emitir` desenha em `op.topo - dy`,
    // então o deslocamento é a própria altura do cabeçalho na folha — assim ele cai em zero.
    for (const op of f.cabecalho.ops) paginas[p].push(op.emitir(f.cabecalho.topo, ctx));
  });
  for (const op of ops) {
    let p = faixas.findIndex((f) => op.topo < f.fim);
    if (p < 0) p = faixas.length - 1;
    const f = faixas[p];
    // O conteúdo desce o tanto que o cabeçalho repetido ocupa.
    paginas[p].push(op.emitir(f.inicio - (f.cabecalho ? f.cabecalho.alt : 0), ctx));
  }

  baixar(montarPdf(paginas.filter((p) => p.length > 0), ctx.imagens), nomeArquivo);
}
