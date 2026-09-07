/**
 * Resolvedor de NCM da Factura Proforma.
 *
 * O pedido chega do FABRICANTE como orçamento (pré-venda) e **não traz NCM** — e no momento da
 * proforma a compra ainda não aconteceu, então não existe XML de onde copiar. Ver
 * `docs/PROFORMA_NCM_LEVANTAMENTO.md`.
 *
 * A cascata, em ordem de confiança:
 *   1. MEMORIA     — a própria proforma já usou este fabricante+código   → aplica
 *   2. HISTORICO   — o mesmo par já entrou numa nota de compra (D-P6)    → aplica, marcado
 *   3. HISTORICO_D — descrição idêntica em outra entrada                 → propõe
 *   4. SUGERIDO_IA — semelhança de texto                                 → NUNCA aplica
 *
 * 🔴 Por que o nível 4 não se aplica sozinho: medido com o dado real deste cliente, a busca por
 * semelhança devolveu `72106990 (Outros laminados de ferro/aço)` para "PORTA LAMINADA DE FERRO",
 * agarrando-se em *laminada* — o acabamento — em vez de *porta*, que é o que a coisa é. O certo,
 * `73083000`, nem apareceu. Resultado plausível, com número oficial, e errado.
 *
 * 🔴 Por que a MEMÓRIA vem antes do HISTÓRICO: a proforma é uma rotina AVULSA. Ela tem de
 * funcionar inteira sem o fluxo de exportação. O histórico é assistência de LEITURA (aprovada
 * como D-P6), não fundação — se sumir, a rotina só volta a perguntar na primeira vez de cada
 * código.
 */

export type NcmOrigem = 'MEMORIA' | 'HISTORICO' | 'HISTORICO_D' | 'DIGITADO' | 'SUGERIDO_IA';

export interface ItemParaResolver {
  codigo?: string | null;
  descricao?: string | null;
}
export interface NcmResolvido {
  ncm: string | null;
  origem: NcmOrigem | null;
  /** `false` obriga confirmação humana antes de imprimir. */
  confirmado: boolean;
  /** Texto oficial de `public.ncm`, para o operador conferir o que está aceitando. */
  ncm_descricao?: string | null;
  /** Quando há palpite não aplicado, vai aqui para a tela mostrar como sugestão. */
  sugestao?: { ncm: string; descricao: string; score: number } | null;
}

/** Chave do fabricante: CNPJ só-dígitos quando houver; senão o nome normalizado. */
export function fabricanteKey(nome?: string | null, doc?: string | null): string {
  const d = String(doc || '').replace(/\D/g, '');
  if (d.length >= 11) return d;
  return String(nome || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 80);
}

/** Código normalizado — a mesma regra do `normCod` do RepOne, para as chaves baterem. */
export const codigoNorm = (s?: string | null) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export async function resolverNcm(
  db: any, fabKey: string, itens: ItemParaResolver[],
): Promise<NcmResolvido[]> {
  const codigos = itens.map((i) => codigoNorm(i.codigo)).filter(Boolean);
  const descricoes = itens.map((i) => String(i.descricao || '').trim()).filter(Boolean);

  // ── Nível 1: memória do próprio módulo ────────────────────────────────────────────────
  const mem = new Map<string, any>();
  if (codigos.length) {
    const r = await db.query(
      `SELECT codigo_norm, ncm FROM proforma_ncm_memoria
        WHERE fabricante_key = $1 AND codigo_norm = ANY($2::text[])`, [fabKey, codigos]);
    for (const x of r.rows) mem.set(x.codigo_norm, x.ncm);
  }

  // ── Nível 2: histórico de compras (D-P6 — SÓ LEITURA) ─────────────────────────────────
  // Casamento por código do fornecedor. Pega o NCM mais RECENTE, não o mais frequente: se o
  // fabricante reclassificou o produto, é a classificação nova que vale.
  const hist = new Map<string, any>();
  if (codigos.length) {
    const r = await db.query(`
      SELECT DISTINCT ON (upper(regexp_replace(nei.codigo_fornecedor, '[^a-zA-Z0-9]', '', 'g')))
             upper(regexp_replace(nei.codigo_fornecedor, '[^a-zA-Z0-9]', '', 'g')) AS cod, nei.ncm
        FROM notas_entrada_itens nei
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
       WHERE nei.ncm IS NOT NULL AND nei.codigo_fornecedor IS NOT NULL
         AND upper(regexp_replace(nei.codigo_fornecedor, '[^a-zA-Z0-9]', '', 'g')) = ANY($1::text[])
       ORDER BY 1, ne.data_emissao DESC NULLS LAST`, [codigos]);
    for (const x of r.rows) hist.set(x.cod, x.ncm);
  }

  // ── Nível 3: descrição idêntica em alguma entrada ─────────────────────────────────────
  const histD = new Map<string, any>();
  if (descricoes.length) {
    const r = await db.query(`
      SELECT DISTINCT ON (upper(btrim(descricao))) upper(btrim(descricao)) AS desc_key, ncm
        FROM notas_entrada_itens
       WHERE ncm IS NOT NULL AND upper(btrim(descricao)) = ANY($1::text[])`,
      [descricoes.map((d) => d.toUpperCase())]);
    for (const x of r.rows) histD.set(x.desc_key, x.ncm);
  }

  // ── Descrição oficial dos NCMs encontrados + palpite do nível 4 ───────────────────────
  const out: NcmResolvido[] = [];
  for (const it of itens) {
    const cod = codigoNorm(it.codigo);
    const desc = String(it.descricao || '').trim();

    let ncm: string | null = null; let origem: NcmOrigem | null = null; let confirmado = false;
    if (cod && mem.has(cod)) { ncm = mem.get(cod); origem = 'MEMORIA'; confirmado = true; }
    else if (cod && hist.has(cod)) { ncm = hist.get(cod); origem = 'HISTORICO'; confirmado = true; }
    else if (desc && histD.has(desc.toUpperCase())) { ncm = histD.get(desc.toUpperCase()); origem = 'HISTORICO_D'; confirmado = false; }

    let ncmDescricao: string | null = null;
    if (ncm) {
      ncmDescricao = (await db.query(
        `SELECT descricao FROM public.ncm WHERE codigo = $1 LIMIT 1`, [ncm])).rows[0]?.descricao || null;
    }

    // Nível 4 — só quando não houve resposta melhor, e SEMPRE como sugestão separada.
    let sugestao = null as NcmResolvido['sugestao'];
    if (!ncm && desc) {
      const s = (await db.query(
        `SELECT codigo, descricao, similarity(descricao, $1) AS score
           FROM public.ncm WHERE ativo AND descricao % $1
          ORDER BY score DESC LIMIT 1`, [desc])).rows[0];
      if (s) sugestao = { ncm: s.codigo, descricao: s.descricao, score: Number(s.score) };
    }

    out.push({ ncm, origem, confirmado, ncm_descricao: ncmDescricao, sugestao });
  }
  return out;
}

/** Grava na memória o que foi CONFIRMADO — é o que faz o esforço decair a cada proforma. */
export async function gravarMemoria(
  db: any, fabKey: string,
  itens: { codigo?: string | null; descricao?: string | null; ncm?: string | null; ncm_confirmado?: boolean }[],
): Promise<void> {
  for (const it of itens) {
    const cod = codigoNorm(it.codigo);
    if (!cod || !it.ncm || !it.ncm_confirmado) continue;   // palpite não vira memória
    await db.query(`
      INSERT INTO proforma_ncm_memoria (fabricante_key, codigo_norm, ncm, descricao)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (fabricante_key, codigo_norm) DO UPDATE
        SET ncm = EXCLUDED.ncm, descricao = COALESCE(EXCLUDED.descricao, proforma_ncm_memoria.descricao),
            usos = proforma_ncm_memoria.usos + 1, ultima_vez = now()`,
      [fabKey, cod, it.ncm, it.descricao || null]);
  }
}
