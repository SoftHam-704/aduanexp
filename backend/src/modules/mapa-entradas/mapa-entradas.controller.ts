import { Request, Response, NextFunction } from 'express';
import { gerarXlsx } from '../../shared/xlsx';
import { SQL_SALDO_EFETIVO_CTE } from '../../shared/utils/saldo-efetivo';

/**
 * MAPA DE ENTRADAS × SAÍDAS (11/11/2026) — pergunta do operador da Cosmos: "como verifico as notas de
 * entrada que já foram exportadas? No antigo eu sei, nesse ainda não vi." Modelo: os mapas estatísticos
 * do RepOne v2 (Mapa de Pedidos) — período + filtro opcional, leitura em uma frase, situação com
 * contadores, linha que abre os itens, Excel do que está na tela.
 *
 * Fonte de verdade do saldo: a VIEW `v_saldo_entrada` (comprado = exportado + vendido interno + estoque).
 * Por nota, os valores são PONDERADOS em R$ (custo do item × fração consumida) — somar quantidades de
 * itens diferentes misturaria caixa, kg e m². A quantidade aparece só no detalhe, item a item.
 */

const LIMITE = 3000;
const EPS = 0.0005; // folga numérica: saldo abaixo disso é zero (numeric(15,4))

// A NF-e de saída "viva" de um processo — o mesmo critério do Chaveamento (um processo pode ter
// mais de uma NF-e: rejeitadas/canceladas ficam de fora).
const NFE_DO_PROCESSO = `
  LEFT JOIN LATERAL (
    SELECT x.numero, x.chave_acesso FROM nfes_saida x
     WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA'
     ORDER BY x.criado_em DESC LIMIT 1) ns ON true`;

function filtros(req: Request) {
  const de = String(req.query.de || '').trim() || null;
  const ate = String(req.query.ate || '').trim() || null;
  const forn = String(req.query.fornecedor_id || '').trim() || null;
  return { de, ate, forn };
}

async function carregarMapa(db: any, de: string | null, ate: string | null, forn: string | null) {
  const r = await db.query(`
    WITH ${SQL_SALDO_EFETIVO_CTE}, n AS (
      SELECT ne.id, ne.numero, ne.serie, ne.chave, ne.data_emissao, ne.valor_total, ne.fornecedor_id, ne.emitente_nome
        FROM notas_entrada ne
       WHERE ne.ativo = true
         AND ($1::date IS NULL OR ne.data_emissao::date >= $1::date)
         AND ($2::date IS NULL OR ne.data_emissao::date <= $2::date)
         AND ($3::uuid IS NULL OR ne.fornecedor_id = $3::uuid)
       ORDER BY ne.data_emissao DESC NULLS LAST, ne.numero
       LIMIT ${LIMITE + 1}
    ), it AS (
      SELECT nei.nota_entrada_id,
             COALESCE(nei.valor_total, 0) AS custo,
             CASE WHEN COALESCE(nei.quantidade, 0) = 0 THEN 0 ELSE COALESCE(nei.valor_total, 0) / nei.quantidade END AS custo_un,
             s.qtd_exportada, s.qtd_vendida_interna, s.qtd_em_estoque
        FROM notas_entrada_itens nei
        JOIN v_saldo_entrada s ON s.nota_entrada_item_id = nei.id
       WHERE nei.nota_entrada_id IN (SELECT id FROM n)
    ), agg AS (
      SELECT nota_entrada_id,
             count(*)::int                                                         AS itens,
             sum(custo)                                                            AS v_comprado,
             sum(custo_un * qtd_exportada)                                         AS v_exportado,
             sum(custo_un * qtd_vendida_interna)                                   AS v_interno,
             sum(custo_un * GREATEST(qtd_em_estoque, 0))                           AS v_estoque,
             count(*) FILTER (WHERE qtd_exportada + qtd_vendida_interna > ${EPS})::int AS itens_consumidos,
             count(*) FILTER (WHERE qtd_em_estoque > ${EPS})::int                  AS itens_com_saldo
        FROM it GROUP BY nota_entrada_id
    ), sai AS (
      SELECT nei.nota_entrada_id,
             string_agg(DISTINCT COALESCE(ns.numero::text, 'proc. ' || p.numero::text), ', ') AS saidas
        FROM consumo_entrada ce
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN itens_processo ip       ON ip.id = ce.item_processo_id
        JOIN processos p             ON p.id = ip.processo_id
        ${NFE_DO_PROCESSO}
       WHERE nei.nota_entrada_id IN (SELECT id FROM n)
       GROUP BY nei.nota_entrada_id
    )
    , ef AS (
      -- SALDO PARADO (mesma regra do Painel): comprado − exportado com NF-e AUTORIZADA − venda interna. Mercadoria
      -- vinculada a processo sem nota autorizada continua parada e o prazo do fim específico segue correndo.
      SELECT s.nota_entrada_id,
             sum(GREATEST(s.qtd_saldo, 0) * s.valor_unitario) AS v_parado
        FROM saldo s
       WHERE s.nota_entrada_id IN (SELECT id FROM n) AND s.qtd_saldo > ${EPS}
       GROUP BY s.nota_entrada_id
    )
    SELECT n.id, n.numero, n.serie, n.chave, to_char(n.data_emissao, 'YYYY-MM-DD') AS emissao,
           (current_date - n.data_emissao::date)::int AS dias,
           n.fornecedor_id, COALESCE(f.nome, n.emitente_nome) AS fornecedor,
           n.valor_total::float8 AS valor_total,
           COALESCE(a.itens, 0) AS itens,
           COALESCE(a.v_comprado, 0)::float8  AS v_comprado,
           COALESCE(a.v_exportado, 0)::float8 AS v_exportado,
           COALESCE(a.v_interno, 0)::float8   AS v_interno,
           COALESCE(a.v_estoque, 0)::float8   AS v_estoque,
           COALESCE(a.itens_consumidos, 0) AS itens_consumidos,
           COALESCE(a.itens_com_saldo, 0)  AS itens_com_saldo,
           COALESCE(sai.saidas, '') AS saidas,
           COALESCE(ef.v_parado, 0)::float8    AS v_parado
      FROM n
      LEFT JOIN fornecedores f ON f.id = n.fornecedor_id
      LEFT JOIN agg a ON a.nota_entrada_id = n.id
      LEFT JOIN sai   ON sai.nota_entrada_id = n.id
      LEFT JOIN ef    ON ef.nota_entrada_id = n.id
     ORDER BY n.data_emissao DESC NULLS LAST, n.numero`, [de, ate, forn]);

  const truncado = r.rows.length > LIMITE;
  const linhas = (truncado ? r.rows.slice(0, LIMITE) : r.rows).map((x: any) => ({
    ...x,
    // EM_ESTOQUE: nada saiu · PARCIAL: saiu parte · EXPORTADA: zerou só com exportação ·
    // BAIXADA: zerou com venda no mercado interno (com ou sem exportação)
    situacao: x.itens === 0 ? 'SEM_ITENS'
      : x.itens_consumidos === 0 ? 'EM_ESTOQUE'
      : x.itens_com_saldo > 0 ? 'PARCIAL'
      : x.v_interno > 0.005 ? 'BAIXADA' : 'EXPORTADA',
  }));
  return { linhas, truncado };
}

/** GET /api/mapa-entradas?de=YYYY-MM-DD&ate=YYYY-MM-DD&fornecedor_id=uuid */
export async function getMapa(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate, forn } = filtros(req);
    if (de && ate && de > ate) { res.status(400).json({ success: false, message: 'A data inicial não pode ser depois da final.' }); return; }
    const t0 = Date.now();
    const { linhas, truncado } = await carregarMapa(req.db!, de, ate, forn);
    res.json({ success: true, data: linhas, meta: { total: linhas.length, truncado, limite: LIMITE, tempoMs: Date.now() - t0 } });
  } catch (e) { next(e); }
}

/** GET /api/mapa-entradas/:id/itens — itens da nota com o destino de cada quantidade consumida. */
export async function getItens(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const itens = (await db.query(`
      SELECT nei.id, nei.numero_item, nei.descricao, nei.ncm, nei.unidade,
             nei.quantidade::float8 AS comprada, COALESCE(nei.valor_total, 0)::float8 AS custo,
             s.qtd_exportada::float8 AS exportada, s.qtd_vendida_interna::float8 AS interna,
             s.qtd_em_estoque::float8 AS estoque
        FROM notas_entrada_itens nei
        JOIN v_saldo_entrada s ON s.nota_entrada_item_id = nei.id
       WHERE nei.nota_entrada_id = $1
       ORDER BY nei.numero_item`, [req.params.id])).rows;
    const destinos = (await db.query(`
      SELECT ce.nota_entrada_item_id, ce.origem, ce.quantidade::float8 AS quantidade,
             COALESCE(ns.numero::text, CASE WHEN p.id IS NOT NULL THEN 'proc. ' || p.numero::text END) AS nfe,
             p.numero AS processo, to_char(COALESCE(p.data, vl.data), 'YYYY-MM-DD') AS data,
             vl.numero_nfe AS nfe_venda_local
        FROM consumo_entrada ce
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        LEFT JOIN itens_processo ip ON ip.id = ce.item_processo_id
        LEFT JOIN processos p       ON p.id = ip.processo_id
        ${NFE_DO_PROCESSO}
        LEFT JOIN vendas_locais_itens vli ON vli.id = ce.item_venda_local_id
        LEFT JOIN vendas_locais vl        ON vl.id = vli.venda_id
       WHERE nei.nota_entrada_id = $1
       ORDER BY COALESCE(p.data, vl.data), p.numero`, [req.params.id])).rows;
    const porItem = new Map<string, any[]>();
    for (const d of destinos) { if (!porItem.has(d.nota_entrada_item_id)) porItem.set(d.nota_entrada_item_id, []); porItem.get(d.nota_entrada_item_id)!.push(d); }
    res.json({ success: true, data: itens.map((i: any) => ({ ...i, destinos: porItem.get(i.id) || [] })) });
  } catch (e) { next(e); }
}

const ROTULO: Record<string, string> = { EM_ESTOQUE: 'Em estoque', PARCIAL: 'Parcial', EXPORTADA: 'Exportada', BAIXADA: 'Baixada (venda interna)', SEM_ITENS: 'Sem itens' };

/** GET /api/mapa-entradas/xlsx — o mesmo mapa da tela, com os mesmos filtros, em planilha. */
export async function getMapaXlsx(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate, forn } = filtros(req);
    const { linhas } = await carregarMapa(req.db!, de, ate, forn);
    const sit = String(req.query.situacao || '').trim();
    const sel = sit ? linhas.filter((l: any) => l.situacao === sit) : linhas;
    const br = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');
    const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
    const matriz: any[][] = [
      ['EMISSÃO', 'NF ENTRADA', 'SÉRIE', 'FORNECEDOR', 'CHAVE', 'VALOR NOTA', 'CUSTO ITENS', 'EXPORTADO (R$)', 'VENDA INTERNA (R$)', 'SALDO (R$)', '% EXPORTADO', 'SITUAÇÃO', 'DIAS', 'NF-e DE SAÍDA'],
      ...sel.map((l: any) => [
        br(l.emissao), Number(l.numero) || l.numero, l.serie || '', l.fornecedor || '', l.chave || '',
        r2(l.valor_total), r2(l.v_comprado), r2(l.v_exportado), r2(l.v_interno), r2(l.v_estoque),
        l.v_comprado > 0 ? Math.round((l.v_exportado / l.v_comprado) * 1000) / 10 : 0,
        ROTULO[l.situacao] || l.situacao, l.dias, l.saidas || '',
      ]),
    ];
    const buf = gerarXlsx('MAPA ENTRADAS', matriz);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="mapa-entradas_${de || 'inicio'}_a_${ate || 'hoje'}.xlsx"`);
    res.send(buf);
  } catch (e) { next(e); }
}
