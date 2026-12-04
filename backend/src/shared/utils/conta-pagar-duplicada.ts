/**
 * Detecção de conta a pagar duplicada (22/10/2026).
 *
 * Problema real (Colorado, ~200 pares em set/2026): o João importa o XML em Compras, que cria
 * sozinho uma conta a pagar ("NF 101307 · EMITENTE", sem fornecedor financeiro), e depois o
 * financeiro lança a MESMA nota à mão em Financeiro → Contas a Pagar. Nada comparava os dois, e
 * a mesma dívida aparecia duas vezes — uma delas ficava ABERTA mesmo depois de a outra ser paga.
 *
 * Critério: mesmo nº de documento (só dígitos, para "101307" casar com "101307/01"), mesmo valor
 * total e mesmo vencimento, ignorando contas CANCELADAS. O vencimento entra no critério de
 * propósito: o mesmo nº com vencimentos diferentes costuma ser parcela legítima.
 * Fornecedor NÃO entra: a conta que vem do XML nasce com id_fornecedor NULL.
 */
/**
 * 04/12/2026 — as GÊMEAS de cada conta, pelo mesmo critério de `acharContaPagarDuplicada`
 * (dígitos do doc antes da "/", valor total e vencimento; CANCELADA fora). Subconsulta para
 * `WITH gm AS (...)`: devolve (id, gemeas int[]) só das contas que têm nº de documento.
 *
 * Por quê: na Colorado (94 pares em 04/12) o operador dava baixa numa conta e a gêmea seguia
 * ABERTA — "a baixa voltou". A lista e a baixa em lote passam a sinalizar o par.
 */
export const SQL_GEMEAS_CONTA_PAGAR = `
  SELECT id, array_remove(array_agg(id) OVER (PARTITION BY dig, valor_total, data_vencimento), id) AS gemeas
    FROM (SELECT id, valor_total, data_vencimento,
                 regexp_replace(split_part(COALESCE(numero_documento,''), '/', 1), '\\D', '', 'g') AS dig
            FROM fin_contas_pagar
           WHERE status <> 'CANCELADO') x
   WHERE dig <> ''`;

export interface ContaDuplicada {
  id: number; descricao: string; status: string; valor_total: string;
  data_vencimento: string; numero_documento: string | null; veio_de_xml: boolean;
}

export async function acharContaPagarDuplicada(
  db: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> },
  c: { numero_documento?: string | null; valor_total: number; data_vencimento?: string | null; ignorarId?: number | null },
): Promise<ContaDuplicada | null> {
  // Só a parte antes da "/": "101914/01" (doc + parcela) tem que casar com "101914".
  const digitos = String(c.numero_documento || '').split('/')[0].replace(/\D/g, '');
  if (!digitos || !c.data_vencimento) return null; // sem nº de documento não há como afirmar duplicidade
  const r = await db.query(
    `SELECT cp.id, cp.descricao, cp.status, cp.valor_total, cp.data_vencimento::date::text AS data_vencimento,
            cp.numero_documento,
            EXISTS (SELECT 1 FROM notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS veio_de_xml
       FROM fin_contas_pagar cp
      WHERE cp.status <> 'CANCELADO'
        AND regexp_replace(split_part(COALESCE(cp.numero_documento,''), '/', 1), '\\D', '', 'g') = $1
        AND cp.valor_total = $2
        AND cp.data_vencimento = $3::date
        AND ($4::int IS NULL OR cp.id <> $4)
      ORDER BY cp.id LIMIT 1`,
    [digitos, Number(c.valor_total), c.data_vencimento, c.ignorarId ?? null]);
  return r.rows[0] || null;
}
