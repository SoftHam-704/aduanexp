/**
 * Magic Load — lê o orçamento do fabricante (PDF/imagem/texto) e devolve os itens.
 *
 * Portado do `RepOne/backend/src/modules/smart-order`, que roda em produção. A estratégia de
 * duas camadas é a parte que importa e foi preservada:
 *   1. `pdf-parse` extrai o texto. Se vier > 50 caracteres → manda o TEXTO para a IA (barato).
 *   2. Se o PDF não tiver texto (escaneado) → cai para VISÃO com o arquivo em base64.
 *
 * 🔴 POR QUE ISTO NÃO É UM PARSER. Medido no orçamento real da METALURGICA RAMASSOL
 * (`R-114143.051.pdf`, 08/08/2026): o `pdf-parse` lê os 1.722 caracteres sem problema, MAS o
 * texto sai **sem separador entre colunas e com os campos fora de ordem**:
 *
 *     1017808PTA QUADR UNIC SOL LISO 83 R120 DIR6486.572,919.4133.21
 *     └código┘└────── descrição ──────┘└q┘└unit.┘└─total─┘└frete┘
 *
 * Onde acaba a descrição e começa a quantidade? "…R120 DIR6486.57" — o `6` é a quantidade, mas
 * "R120" também tem dígitos. E o frete unitário, que na folha é a 4ª coluna, sai por ÚLTIMO.
 * Nenhuma expressão regular resolve isso de forma confiável; é trabalho de modelo de linguagem.
 */
import { callAI, callAIVision, disponivel } from '../../services/ai.service';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text: string; numpages: number }>;

export interface ItemExtraido {
  codigo: string; descricao: string | null;
  quantidade: number; valor_unitario: number | null; ncm: string | null;
}

/**
 * O prompt. A seção do desembaralho é herdada do RepOne quase literalmente — é conhecimento de
 * campo que já custou caro para descobrir. O que mudou: o domínio (orçamento de fabricante para
 * exportação), o campo NCM e a advertência de não inventar classificação.
 */
const SYSTEM_PROMPT = `Você é um especialista em análise de documentos comerciais brasileiros.
Sua tarefa é extrair TODOS os itens/produtos de um ORÇAMENTO ou PEDIDO emitido por um fabricante.

Responda APENAS com um objeto JSON no formato:
{"itens":[{"codigo":"...","descricao":"...","quantidade":0,"valor_unitario":0,"ncm":null}]}

REGRAS:
- "codigo": exatamente como aparece no documento, preservando hífens/pontos/letras
- "descricao": o nome do produto, sem o código e sem os números de quantidade/valor
- "quantidade": número (ponto como separador decimal)
- "valor_unitario": o preço UNITÁRIO do produto. ATENÇÃO: muitos orçamentos trazem também um
  "unitário do FRETE" — esse NÃO é o preço do produto. Se houver os dois, use o do PRODUTO.
- "ncm": só se o documento trouxer explicitamente. Se não houver, use null.
  NUNCA deduza, adivinhe ou complete o NCM — classificação fiscal é ato do contador, e um NCM
  inventado aqui vira erro em documento de comércio exterior.
- Extraia TODOS os itens, sem pular nenhum. Não invente dados.
- Ignore linhas de total, subtotal, frete, volume, peso e observações — elas não são itens.

TEXTO DE PDF VEM EMBARALHADO — LEIA COM ATENÇÃO:
Quando o documento é um PDF, o extrator lê a página COLUNA POR COLUNA, não linha por linha. Os
campos de UM MESMO item aparecem GRUDADOS, sem espaço, e fora da ordem visual. Exemplo real:
  "1017808PTA QUADR UNIC SOL LISO 83 R120 DIR6486.572,919.4133.21"
Isso é UM item só. Desembaralhando:
  1017808                              -> código
  PTA QUADR UNIC SOL LISO 83 R120 DIR  -> descrição
  6                                    -> quantidade
  486.57                               -> valor unitário do PRODUTO
  2,919.41                             -> total da linha (quantidade × unitário)
  33.21                                -> unitário do FRETE (vem por último, NÃO é o preço)
Confira sempre: quantidade × valor_unitario deve bater com o total da linha. Use essa conta para
saber qual número é o preço do produto e qual é o frete.
Ancore-se no CÓDIGO, que aparece uma vez por item, e percorra o texto todo por ele. Não pule item
porque a linha "parece" quebrada — ela está quebrada por causa do extrator.`;

function parseItens(bruto: string): ItemExtraido[] {
  let j: any;
  try { j = JSON.parse(bruto); } catch {
    const m = bruto.match(/\{[\s\S]*\}/);            // modelo às vezes embrulha em ```json
    if (!m) return [];
    try { j = JSON.parse(m[0]); } catch { return []; }
  }
  const arr = Array.isArray(j) ? j : (j.itens || j.items || []);
  return (Array.isArray(arr) ? arr : [])
    .filter((x: any) => x && String(x.codigo || '').trim())
    .map((x: any) => ({
      codigo: String(x.codigo).trim(),
      descricao: x.descricao ? String(x.descricao).trim() : null,
      quantidade: Number(x.quantidade) || 0,
      valor_unitario: x.valor_unitario != null ? (Number(x.valor_unitario) || null) : null,
      // Mesmo que o modelo desobedeça e mande um NCM inventado, só passa o que tem 8 dígitos —
      // e a tela ainda vai exigir confirmação humana antes de imprimir.
      ncm: x.ncm && String(x.ncm).replace(/\D/g, '').length === 8 ? String(x.ncm).replace(/\D/g, '') : null,
    }));
}

export interface MagicLoadResultado {
  itens: ItemExtraido[];
  modo: 'texto' | 'visao';
  caracteres?: number;
  paginas?: number;
}

/** Extrai itens de um arquivo enviado. `nome` decide o caminho. */
export async function magicLoad(buf: Buffer, nome: string): Promise<MagicLoadResultado> {
  if (!disponivel()) throw new Error('Leitura por IA não configurada neste servidor.');
  const n = nome.toLowerCase();

  if (n.endsWith('.pdf')) {
    // Camada 1 — texto. Mais barato e mais fiel quando o PDF é digital, que é o caso dos
    // orçamentos gerados por sistema (o da Ramassol traz 1.722 caracteres).
    try {
      const d = await pdfParse(buf);
      const texto = (d.text || '').trim();
      if (texto.length > 50) {
        const r = await callAI(
          [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: texto }],
          { responseFormat: 'json_object', maxTokens: 8000 });
        return { itens: parseItens(r), modo: 'texto', caracteres: texto.length, paginas: d.numpages };
      }
      console.log('[MAGIC-LOAD] PDF com', texto.length, 'caracteres — indo para visão');
    } catch (e: any) {
      console.warn('[MAGIC-LOAD] pdf-parse falhou:', e?.message, '— indo para visão');
    }
    // Camada 2 — visão. Só a Gemini aceita PDF direto.
    const r = await callAIVision(buf.toString('base64'), 'application/pdf', SYSTEM_PROMPT);
    return { itens: parseItens(r), modo: 'visao' };
  }

  if (/\.(jpe?g|png|webp|gif)$/.test(n)) {
    const ext = n.split('.').pop()!;
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const r = await callAIVision(buf.toString('base64'), mime, SYSTEM_PROMPT);
    return { itens: parseItens(r), modo: 'visao' };
  }

  if (/\.(txt|csv)$/.test(n)) {
    const texto = buf.toString('utf8').trim();
    const r = await callAI(
      [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: texto }],
      { responseFormat: 'json_object', maxTokens: 8000 });
    return { itens: parseItens(r), modo: 'texto', caracteres: texto.length };
  }

  throw new Error(`Formato não suportado: ${nome}. Envie PDF, imagem, TXT ou CSV.`);
}

/** Mesmo motor, para texto colado direto na tela (sem arquivo). */
export async function magicLoadTexto(texto: string): Promise<MagicLoadResultado> {
  if (!disponivel()) throw new Error('Leitura por IA não configurada neste servidor.');
  const r = await callAI(
    [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: texto.trim() }],
    { responseFormat: 'json_object', maxTokens: 8000 });
  return { itens: parseItens(r), modo: 'texto', caracteres: texto.length };
}
