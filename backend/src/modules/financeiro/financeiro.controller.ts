import { Request, Response, NextFunction } from 'express';
import { lancarBaixaNoCaixa } from '../livro-caixa/livro-caixa.controller';
import { acharContaPagarDuplicada, SQL_GEMEAS_CONTA_PAGAR } from '../../shared/utils/conta-pagar-duplicada';
import { SQL_SALDO_EFETIVO_CTE } from '../../shared/utils/saldo-efetivo';

type Consulta = { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> };

/**
 * O que já foi PAGO numa conta, olhando as TRÊS fontes (04/12/2026).
 *
 * Antes a edição e a tela decidiam só por `fin_contas_pagar.valor_pago` + lançamento no caixa.
 * Mas a baixa não exige caixa (10/08), e uma baixa estornada deixa o ledger com movimento e
 * valor líquido zero — nos dois casos a edição REFAZIA as parcelas e o ledger apontava para
 * parcela que não existe mais. E a exclusão apagava a conta sem apagar `fin_baixas_pagar`
 * (sem FK): 51 baixas órfãs na Colorado.
 *   · temPagamento  — há valor pago hoje (cabeçalho, parcelas ou ledger líquido);
 *   · temHistorico  — há qualquer linha no ledger ou no caixa, mesmo estornada.
 */
async function movimentoDaConta(db: Consulta, id: number | string) {
  const r = (await db.query(`
    SELECT cp.id, cp.status,
           COALESCE(cp.valor_pago,0)::numeric AS pago_cab,
           COALESCE((SELECT SUM(COALESCE(pp.valor_pago,0)) FROM fin_parcelas_pagar pp WHERE pp.id_conta_pagar = cp.id),0)::numeric AS pago_parc,
           COALESCE((SELECT SUM(CASE WHEN b.tipo='BAIXA' THEN 1 ELSE -1 END * (COALESCE(b.valor_pago,0) + COALESCE(b.desconto,0)))
                       FROM fin_baixas_pagar b JOIN fin_parcelas_pagar pp ON pp.id = b.id_parcela
                      WHERE pp.id_conta_pagar = cp.id),0)::numeric AS pago_ledger,
           (SELECT count(*) FROM fin_baixas_pagar b JOIN fin_parcelas_pagar pp ON pp.id = b.id_parcela
             WHERE pp.id_conta_pagar = cp.id)::int AS movimentos,
           (SELECT count(*) FROM livro_caixa_lancamentos l
             WHERE l.origem='CP' AND l.id_parcela_origem IN (SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = cp.id))::int AS caixa,
           EXISTS (SELECT 1 FROM notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS veio_de_xml
      FROM fin_contas_pagar cp WHERE cp.id = $1`, [id])).rows[0];
  if (!r) return null;
  const pago = Math.max(Number(r.pago_cab), Number(r.pago_parc), Number(r.pago_ledger));
  return {
    status: String(r.status), pago, veioDeXml: !!r.veio_de_xml,
    temPagamento: pago > 0.005,
    temHistorico: Number(r.movimentos) > 0 || Number(r.caixa) > 0,
  };
}

/**
 * GET /api/financeiro/dashboard/summary?ano=&meses=
 * Resumo do Hub Financeiro — apura por PARCELA (data_vencimento + saldo de cada
 * parcela), não pelo cabeçalho. Query fiel ao RepOne (financeiroDashboardHandler).
 */
export async function dashboardSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ano = parseInt(String(req.query.ano)) || new Date().getFullYear();
    const meses = String(req.query.meses || '').split(',').map((s) => parseInt(s)).filter((n) => n >= 1 && n <= 12);
    const mesesArr = meses.length ? meses : null; // null = ano todo

    const perPag = `EXTRACT(YEAR FROM pp.data_vencimento) = $1 AND ($2::int[] IS NULL OR EXTRACT(MONTH FROM pp.data_vencimento) = ANY($2::int[]))`;
    const perRec = `EXTRACT(YEAR FROM pr.data_vencimento) = $1 AND ($2::int[] IS NULL OR EXTRACT(MONTH FROM pr.data_vencimento) = ANY($2::int[]))`;

    const [receber, pagar, porCentro] = await Promise.all([
      db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN pr.status='ABERTO' AND pr.data_vencimento < CURRENT_DATE  THEN pr.valor - COALESCE(pr.valor_recebido,0) ELSE 0 END), 0) AS vencido,
          COALESCE(SUM(CASE WHEN pr.status='ABERTO' AND pr.data_vencimento = CURRENT_DATE  THEN pr.valor - COALESCE(pr.valor_recebido,0) ELSE 0 END), 0) AS hoje,
          COALESCE(SUM(CASE WHEN pr.status='ABERTO' AND pr.data_vencimento > CURRENT_DATE AND pr.data_vencimento <= CURRENT_DATE + 7 THEN pr.valor - COALESCE(pr.valor_recebido,0) ELSE 0 END), 0) AS prox_7_dias,
          COALESCE(SUM(CASE WHEN pr.status='ABERTO' THEN pr.valor - COALESCE(pr.valor_recebido,0) ELSE 0 END), 0) AS total_aberto
        FROM fin_parcelas_receber pr
        JOIN fin_contas_receber cr ON cr.id = pr.id_conta_receber
        WHERE cr.status <> 'CANCELADO' AND ${perRec}`, [ano, mesesArr]),
      db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN pp.status='ABERTO' AND pp.data_vencimento < CURRENT_DATE  THEN pp.valor - COALESCE(pp.valor_pago,0) ELSE 0 END), 0) AS vencido,
          COALESCE(SUM(CASE WHEN pp.status='ABERTO' AND pp.data_vencimento = CURRENT_DATE  THEN pp.valor - COALESCE(pp.valor_pago,0) ELSE 0 END), 0) AS hoje,
          COALESCE(SUM(CASE WHEN pp.status='ABERTO' AND pp.data_vencimento > CURRENT_DATE AND pp.data_vencimento <= CURRENT_DATE + 7 THEN pp.valor - COALESCE(pp.valor_pago,0) ELSE 0 END), 0) AS prox_7_dias,
          COALESCE(SUM(CASE WHEN pp.status='ABERTO' THEN pp.valor - COALESCE(pp.valor_pago,0) ELSE 0 END), 0) AS total_aberto
        FROM fin_parcelas_pagar pp
        JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
        WHERE cp.status <> 'CANCELADO' AND ${perPag}`, [ano, mesesArr]),
      db.query(`
        SELECT centro,
               COALESCE(SUM(receitas), 0)::numeric AS receitas,
               COALESCE(SUM(despesas), 0)::numeric AS despesas
        FROM (
          SELECT COALESCE(NULLIF(TRIM(cc.descricao), ''), '(Sem centro de custo)') AS centro,
                 (pr.valor - COALESCE(pr.valor_recebido,0)) AS receitas, 0 AS despesas
          FROM fin_parcelas_receber pr
          JOIN fin_contas_receber cr ON cr.id = pr.id_conta_receber
          LEFT JOIN fin_centro_custo cc ON cr.id_centro_custo = cc.id
          WHERE pr.status = 'ABERTO' AND cr.status <> 'CANCELADO' AND ${perRec}
          UNION ALL
          SELECT COALESCE(NULLIF(TRIM(cc.descricao), ''), '(Sem centro de custo)'),
                 0, (pp.valor - COALESCE(pp.valor_pago,0))
          FROM fin_parcelas_pagar pp
          JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
          LEFT JOIN fin_centro_custo cc ON cp.id_centro_custo = cc.id
          WHERE pp.status = 'ABERTO' AND cp.status <> 'CANCELADO' AND ${perPag}
        ) t GROUP BY centro
        HAVING COALESCE(SUM(receitas), 0) > 0 OR COALESCE(SUM(despesas), 0) > 0
        ORDER BY (COALESCE(SUM(receitas), 0) + COALESCE(SUM(despesas), 0)) DESC`, [ano, mesesArr]),
    ]);

    // ── Reenquadrado em 2026-08-03 ──────────────────────────────────────────────
    // O painel era cópia fiel do RepOne e tinha 3 de 4 KPIs estruturalmente errados:
    //   • "A Receber" e "Inadimplência" = 0 PARA SEMPRE (o fluxo de contas a receber
    //     ainda não existe neste produto — só a estrutura);
    //   • "Saldo Previsto" = receber − pagar, que com receber zerado é a DÍVIDA com o
    //     sinal trocado, exibida como se fosse previsão de caixa. Pior que ausente.
    //
    // Numa comercial exportadora o eixo não é "a receber × a pagar" — é
    // "DEVO às indústrias × está PARADO em mercadoria × já SAIU como exportação".
    // A dívida nasce da mercadoria que entrou; a pergunta é quanto dela já voltou.
    const [estoque, exportado] = await Promise.all([
      // Posição (snapshot), não fluxo: NÃO filtra por período de propósito —
      // "quanto está parado" é hoje, não no mês escolhido.
      // 04/12/2026: mesma regra do Hub de Exportação (saldo efetivo: só sai do estoque o que tem NF-e de
      // exportação AUTORIZADA). Antes lia v_saldo_entrada e mostrava outro valor para a mesma palavra.
      db.query(`
        WITH ${SQL_SALDO_EFETIVO_CTE}
        SELECT COALESCE(SUM(valor_saldo), 0) AS valor,
               COUNT(*) FILTER (WHERE qtd_saldo > 1e-6)::int AS itens,
               COUNT(DISTINCT nota_entrada_id) FILTER (WHERE qtd_saldo > 1e-6)::int AS notas
          FROM saldo`),
      // Fluxo: só processo com NF-e AUTORIZADA, dentro do período escolhido.
      db.query(`
        SELECT COALESCE(SUM(p.total_nota), 0) AS valor, COUNT(*)::int AS notas
          FROM processos p
         WHERE p.ativo AND p.data IS NOT NULL
           AND EXTRACT(YEAR FROM p.data) = $1
           AND ($2::int[] IS NULL OR EXTRACT(MONTH FROM p.data) = ANY($2::int[]))
           AND EXISTS (SELECT 1 FROM nfes_saida n
                        WHERE n.processo_id = p.id AND n.tipo = 'EXPORTACAO'
                          AND n.status = 'AUTORIZADA')`, [ano, mesesArr]),
    ]);

    const r = receber.rows[0];
    const p = pagar.rows[0];
    res.json({
      success: true,
      data: {
        receber: r,                    // mantido: o módulo existe, só saiu do painel
        pagar: p,
        estoque: estoque.rows[0],
        exportado: exportado.rows[0],
        por_centro: porCentro.rows,
        // `saldo_previsto` REMOVIDO: era receber − pagar com receber sempre 0.
      },
    });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// PLANO DE CONTAS  (fiel ao RepOne)
// ════════════════════════════════════════════════════════════════════
export async function listPlanoContas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(
      `SELECT id, codigo, descricao, tipo, nivel, id_pai, ativo FROM fin_plano_contas WHERE ativo = true ORDER BY codigo`);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}
export async function createPlanoContas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { codigo, descricao, tipo, nivel, id_pai } = req.body;
    const r = await req.db!.query(
      `INSERT INTO fin_plano_contas (codigo, descricao, tipo, nivel, id_pai) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [codigo, descricao, tipo, nivel, id_pai || null]);
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}
export async function updatePlanoContas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { codigo, descricao, tipo, nivel, id_pai, ativo } = req.body;
    const r = await req.db!.query(
      `UPDATE fin_plano_contas SET codigo=$1, descricao=$2, tipo=$3, nivel=$4, id_pai=$5, ativo=$6, atualizado_em=now() WHERE id=$7 RETURNING *`,
      [codigo, descricao, tipo, nivel, id_pai || null, ativo, req.params.id]);
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}
export async function deletePlanoContas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await req.db!.query(`UPDATE fin_plano_contas SET ativo = false WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'Conta inativada.' });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// CENTRO DE CUSTO  (fiel ao RepOne)
// ════════════════════════════════════════════════════════════════════
/** GET /api/financeiro/centro-custo[?todos=1]
 *
 *  Sem `todos`, devolve só os ativos — é o que os combos de lançamento precisam.
 *  Com `todos=1`, devolve também os inativos e quantas contas usam cada um: a TELA de manutenção
 *  precisa enxergar o inativo para reativar, e precisa saber o que está em uso antes de inativar.
 */
export async function listCentroCusto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const todos = String(req.query.todos || '') === '1';
    const r = await req.db!.query(`
      SELECT cc.id, cc.codigo, cc.descricao, cc.ativo,
             (SELECT count(*) FROM fin_contas_pagar cp WHERE cp.id_centro_custo = cc.id)::int AS em_uso
        FROM fin_centro_custo cc
       ${todos ? '' : 'WHERE cc.ativo = true'}
       ORDER BY cc.ativo DESC, cc.codigo NULLS LAST, cc.descricao`);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}
export async function createCentroCusto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { codigo, descricao } = req.body;
    const r = codigo
      ? await req.db!.query(`INSERT INTO fin_centro_custo (codigo, descricao) VALUES ($1,$2) RETURNING *`, [codigo, descricao])
      : await req.db!.query(`INSERT INTO fin_centro_custo (descricao) VALUES ($1) RETURNING *`, [descricao]);
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}
export async function updateCentroCusto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { codigo, descricao, ativo } = req.body;
    const r = await req.db!.query(
      `UPDATE fin_centro_custo SET codigo=$1, descricao=$2, ativo=$3, atualizado_em=now() WHERE id=$4 RETURNING *`,
      [codigo || null, descricao, ativo, req.params.id]);
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}
export async function deleteCentroCusto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await req.db!.query(`UPDATE fin_centro_custo SET ativo = false WHERE id = $1`, [req.params.id]);
    res.json({ success: true, message: 'Centro de custo inativado.' });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// CONTAS A PAGAR  (list/create/getById — fiel ao RepOne; baixa virá com Livro Caixa)
// ════════════════════════════════════════════════════════════════════
export async function listContasPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { dataInicio, dataFim, status, idFornecedor, idPlanoContas, idCentroCusto, busca } = req.query as Record<string, string>;
    const params: any[] = [];
    let i = 1;
    const subConds: string[] = [`pp.status = 'ABERTO'`];
    if (dataInicio) { subConds.push(`pp.data_vencimento >= $${i++}`); params.push(dataInicio); }
    if (dataFim) { subConds.push(`pp.data_vencimento <= $${i++}`); params.push(dataFim); }
    const outConds: string[] = [];
    if (status) { outConds.push(`cp.status = $${i++}`); params.push(status); }
    // Busca por texto: descrição, nº do documento e nome do fornecedor — os três campos pelos
    // quais o operador procura uma duplicata na mão. `unaccent` não está instalada; ILIKE sobre
    // o texto cru resolve o caso real (ele digita um pedaço do nome ou o número da nota).
    if (busca && busca.trim()) {
      outConds.push(`(cp.descricao ILIKE $${i} OR cp.numero_documento ILIKE $${i} OR f.nome_razao ILIKE $${i})`);
      params.push(`%${busca.trim()}%`);
      i++;
    }
    if (idFornecedor) { outConds.push(`cp.id_fornecedor = $${i++}`); params.push(idFornecedor); }
    if (idPlanoContas) { outConds.push(`cp.id_plano_contas = $${i++}`); params.push(idPlanoContas); }
    if (idCentroCusto) { outConds.push(`cp.id_centro_custo = $${i++}`); params.push(idCentroCusto); }
    // Quando há filtro de período, restringe às contas com parcela vencendo no intervalo; senão, todas.
    const temPeriodo = !!(dataInicio || dataFim);
    // `gemeas`: outras contas com o mesmo doc, valor e vencimento (04/12/2026) — a tela avisa o par.
    // Conta CANCELADA não tem saldo: não soma no "Total em aberto".
    const r = await db.query(`
      WITH gm AS (${SQL_GEMEAS_CONTA_PAGAR})
      SELECT cp.id, cp.descricao, cp.numero_documento, cp.valor_total, cp.valor_pago,
             cp.data_emissao, cp.data_vencimento, cp.data_pagamento, cp.status, cp.observacoes,
             f.nome_razao AS fornecedor_nome,
             pc.descricao AS plano_contas_descricao, cc.descricao AS centro_custo_descricao,
             CASE WHEN cp.status = 'CANCELADO' THEN 0 ELSE (cp.valor_total - COALESCE(cp.valor_pago,0)) END AS saldo,
             CASE WHEN cardinality(gm.gemeas) > 0 THEN gm.gemeas END AS gemeas
      FROM fin_contas_pagar cp
      ${temPeriodo ? `JOIN (
        SELECT pp.id_conta_pagar FROM fin_parcelas_pagar pp
        WHERE ${subConds.join(' AND ')} GROUP BY pp.id_conta_pagar
      ) per ON per.id_conta_pagar = cp.id` : ''}
      LEFT JOIN gm ON gm.id = cp.id
      LEFT JOIN fin_fornecedores f  ON cp.id_fornecedor  = f.id
      LEFT JOIN fin_plano_contas pc ON cp.id_plano_contas = pc.id
      LEFT JOIN fin_centro_custo cc ON cp.id_centro_custo = cc.id
      ${outConds.length ? 'WHERE ' + outConds.join(' AND ') : ''}
      ORDER BY cp.data_vencimento DESC, cp.id DESC`, params);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

export async function getContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const conta = await db.query(`
      WITH gm AS (${SQL_GEMEAS_CONTA_PAGAR})
      SELECT cp.*, f.nome_razao AS fornecedor_nome, pc.descricao AS plano_contas_descricao, cc.descricao AS centro_custo_descricao,
             CASE WHEN cardinality(gm.gemeas) > 0 THEN gm.gemeas END AS gemeas
      FROM fin_contas_pagar cp
      LEFT JOIN gm ON gm.id = cp.id
      LEFT JOIN fin_fornecedores f  ON cp.id_fornecedor  = f.id
      LEFT JOIN fin_plano_contas pc ON cp.id_plano_contas = pc.id
      LEFT JOIN fin_centro_custo cc ON cp.id_centro_custo = cc.id
      WHERE cp.id = $1`, [req.params.id]);
    if (!conta.rows.length) { res.status(404).json({ success: false, message: 'Conta não encontrada' }); return; }
    const parcelas = await db.query(`SELECT * FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 ORDER BY numero_parcela`, [req.params.id]);
    // `tem_movimento`: a tela de edição trava valor/vencimento/parcelas por ISTO, não só por valor_pago.
    const mov = await movimentoDaConta(db, req.params.id);
    res.json({ success: true, data: { ...conta.rows[0], parcelas: parcelas.rows,
      tem_movimento: !!mov && (mov.temPagamento || mov.temHistorico) } });
  } catch (e) { next(e); }
}

export async function createContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { descricao, id_fornecedor, numero_documento, data_emissao, data_vencimento,
      observacoes, id_plano_contas, id_centro_custo, numero_parcelas = 1, intervalo_dias = 30,
      parcelas: parcelasExplicitas } = req.body;
    let { valor_total } = req.body;
    const criado_por = null; // colunas de auditoria do RepOne são INTEGER; nossos users são UUID → null por ora

    if (!dataPlausivel(data_vencimento)) { res.status(400).json({ success: false, message: msgDataInvalida('vencimento', data_vencimento) }); return; }
    if (data_emissao && !dataPlausivel(data_emissao)) { res.status(400).json({ success: false, message: msgDataInvalida('emissão', data_emissao) }); return; }
    if (Array.isArray(parcelasExplicitas)) {
      const ruim = parcelasExplicitas.find((p: any) => !dataPlausivel(p?.data_vencimento));
      if (ruim) { res.status(400).json({ success: false, message: msgDataInvalida(`parcela ${ruim.numero_parcela ?? ''}`.trim(), ruim.data_vencimento) }); return; }
    }
    const dataEmissao = data_emissao || data_vencimento; // fin_contas_pagar.data_emissao é NOT NULL (fiel ao RepOne)
    const temExpl = Array.isArray(parcelasExplicitas) && parcelasExplicitas.length > 0;
    if (temExpl) valor_total = parcelasExplicitas.reduce((s: number, p: any) => s + Number(p.valor), 0);
    const valorTotalNum = Number(valor_total) || 0;
    const nParcelas = temExpl ? parcelasExplicitas.length : (Number(numero_parcelas) || 1);

    // Trava de duplicidade (22/10/2026): a conta importada do XML em Compras e a lançada à mão
    // aqui eram a mesma dívida contada duas vezes.
    // 04/12/2026: vale TAMBÉM para conta parcelada (doc + valor total + 1º vencimento). Antes só
    // valia com 1 parcela, e as manuais parceladas passavam: 5 pares novos na Colorado depois de
    // 22/10, e baixas caindo na conta errada. A conta do XML guarda o total e o 1º vencimento no
    // cabeçalho, então a comparação é a mesma.
    // `forcar_duplicada` = o operador viu o aviso e confirmou que é outra conta mesmo.
    if (!req.body.forcar_duplicada) {
      const dup = await acharContaPagarDuplicada(db, { numero_documento, valor_total: valorTotalNum, data_vencimento });
      if (dup) {
        res.status(409).json({
          success: false, error: 'CONTA_DUPLICADA', existente: dup,
          message: `Já existe uma conta com o documento ${dup.numero_documento}, mesmo valor e mesmo vencimento: "${dup.descricao}" (${dup.status}${dup.veio_de_xml ? ', criada ao importar o XML em Compras' : ''}). Lançar de novo contaria a mesma dívida duas vezes.`,
        });
        return;
      }
    }

    const conta = await db.transaction(async (client) => {
      const r = await client.query(`
        INSERT INTO fin_contas_pagar (descricao,id_fornecedor,numero_documento,valor_total,data_emissao,data_vencimento,observacoes,id_plano_contas,id_centro_custo,criado_por)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [descricao, id_fornecedor || null, numero_documento || null, valorTotalNum, dataEmissao, data_vencimento,
          observacoes || null, id_plano_contas || null, id_centro_custo || null, criado_por]);
      const contaId = r.rows[0].id;
      if (temExpl) {
        for (const p of parcelasExplicitas)
          await client.query(`INSERT INTO fin_parcelas_pagar (id_conta_pagar,numero_parcela,valor,data_vencimento) VALUES ($1,$2,$3,$4)`,
            [contaId, p.numero_parcela, Number(p.valor), p.data_vencimento]);
      } else if (nParcelas > 1) {
        const valorParcela = parseFloat((valorTotalNum / nParcelas).toFixed(2));
        let soma = 0;
        for (let k = 1; k <= nParcelas; k++) {
          const valor = k === nParcelas ? valorTotalNum - soma : valorParcela;
          await client.query(`INSERT INTO fin_parcelas_pagar (id_conta_pagar,numero_parcela,valor,data_vencimento) VALUES ($1,$2,$3,$4)`,
            [contaId, k, valor, somaDias(String(data_vencimento), (k - 1) * Number(intervalo_dias))]);
          soma += valor;
        }
      } else {
        await client.query(`INSERT INTO fin_parcelas_pagar (id_conta_pagar,numero_parcela,valor,data_vencimento) VALUES ($1,1,$2,$3)`,
          [contaId, valorTotalNum, data_vencimento]);
      }
      return r.rows[0];
    });
    res.json({ success: true, message: `Conta criada com ${nParcelas} parcela(s)`, data: conta });
  } catch (e) { next(e); }
}

/**
 * PUT /api/financeiro/contas-pagar/:id — corrige uma conta lançada.
 *
 * A tela não tinha edição: errou a descrição, o número da nota ou o vencimento, só restava excluir
 * e relançar — e excluir apaga também as baixas já feitas.
 *
 * Regra de segurança: o que já foi PAGO não se reescreve.
 *   · sem nenhum pagamento  → edita tudo, e as parcelas são REGERADAS (é como se fosse relançar,
 *     mas sem perder o registro);
 *   · com pagamento         → só os campos descritivos. Valor, vencimento e parcelamento ficam
 *     travados, porque mexer neles depois da baixa faria o extrato do caixa mentir.
 */
/** Soma dias a uma data 'YYYY-MM-DD' sem fuso nem conversão de texto (sempre devolve 'YYYY-MM-DD'). */
function somaDias(iso: string, dias: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
/** Data digitada plausível? (26/11/2026: o campo de data aceitava ano 0026/0206 e gravava assim.) */
const dataPlausivel = (v: unknown): boolean => {
  const m = /^(\d{4})-\d{2}-\d{2}/.exec(String(v ?? ''));
  return !!m && Number(m[1]) >= 2000 && Number(m[1]) <= 2100;
};
const msgDataInvalida = (rotulo: string, v: unknown) => `Data inválida em ${rotulo}: ${v}. Confira o ano (deve ficar entre 2000 e 2100).`;

export async function updateContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const b = req.body as Record<string, any>;

    // 04/12/2026: decide pelas três fontes (cabeçalho, parcelas e ledger) e também pelo histórico
    // estornado — refazer as parcelas deixaria as baixas apontando para parcela inexistente.
    const mov = await movimentoDaConta(db, id);
    if (!mov) { res.status(404).json({ success: false, message: 'Conta não encontrada.' }); return; }

    if (b.data_vencimento && !dataPlausivel(b.data_vencimento)) { res.status(400).json({ success: false, message: msgDataInvalida('vencimento', b.data_vencimento) }); return; }
    if (b.data_emissao && !dataPlausivel(b.data_emissao)) { res.status(400).json({ success: false, message: msgDataInvalida('emissão', b.data_emissao) }); return; }
    const temPagamento = mov.temPagamento || mov.temHistorico;
    if (temPagamento && (b.valor_total != null || b.data_vencimento || b.numero_parcelas != null)) {
      res.status(409).json({
        success: false, error: 'CONTA_COM_PAGAMENTO',
        message: (mov.temPagamento
          ? 'Esta conta já tem pagamento lançado. Valor, vencimento e parcelamento não podem ser alterados — estorne a baixa antes. '
          : 'Esta conta tem pagamento estornado no extrato. Valor, vencimento e parcelamento não podem mais ser alterados — se estiverem errados, exclua a conta (ela fica cancelada, com o extrato preservado) e lance outra. ')
          + 'Descrição, documento, fornecedor, plano de contas e observações continuam editáveis.',
      });
      return;
    }

    await db.transaction(async (c) => {
      await c.query(`
        UPDATE fin_contas_pagar SET
          descricao       = COALESCE($2, descricao),
          id_fornecedor   = $3,
          numero_documento= $4,
          data_emissao    = COALESCE($5, data_emissao),
          observacoes     = $6,
          id_plano_contas = $7,
          id_centro_custo = $8
          ${temPagamento ? '' : ', valor_total = COALESCE($9, valor_total), data_vencimento = COALESCE($10, data_vencimento)'}
        WHERE id = $1`,
        temPagamento
          ? [id, b.descricao ?? null, b.id_fornecedor || null, b.numero_documento || null,
             b.data_emissao || null, b.observacoes || null, b.id_plano_contas || null, b.id_centro_custo || null]
          : [id, b.descricao ?? null, b.id_fornecedor || null, b.numero_documento || null,
             b.data_emissao || null, b.observacoes || null, b.id_plano_contas || null, b.id_centro_custo || null,
             b.valor_total != null ? Number(b.valor_total) : null, b.data_vencimento || null]);

      if (temPagamento) return;

      // Sem pagamento: as parcelas são refeitas a partir dos novos valores, com a MESMA regra da
      // criação (a última parcela absorve a diferença do arredondamento).
      // 26/11/2026 — DEFEITO CORRIGIDO: aqui era `db.query` (FORA da transação → lia o vencimento ANTIGO) e
      // `String(cab.data_vencimento).slice(0, 10)` — o pg devolve `date` como objeto Date, o texto virava
      // "Wed Dec 23", e `new Date("Wed Dec 23")` é 23/12/2001. Toda edição de conta sem pagamento jogava as
      // parcelas para 2001. Agora: lê DENTRO da transação e a data vem do banco já como texto.
      const cab = (await c.query(`SELECT valor_total, to_char(data_vencimento, 'YYYY-MM-DD') AS venc FROM fin_contas_pagar WHERE id=$1`, [id])).rows[0];
      const total = Number(cab.valor_total) || 0;
      const venc = String(cab.venc);
      const n = Math.max(1, Number(b.numero_parcelas) || 1);
      const intervalo = Number(b.intervalo_dias) || 30;

      await c.query('DELETE FROM fin_parcelas_pagar WHERE id_conta_pagar = $1', [id]);
      const valorParcela = parseFloat((total / n).toFixed(2));
      let soma = 0;
      for (let k = 1; k <= n; k++) {
        const valor = k === n ? total - soma : valorParcela;
        await c.query(`INSERT INTO fin_parcelas_pagar (id_conta_pagar,numero_parcela,valor,data_vencimento) VALUES ($1,$2,$3,$4)`,
          [id, k, valor, somaDias(venc, (k - 1) * intervalo)]);
        soma += valor;
      }
    });

    res.json({ success: true, message: 'Conta atualizada.' });
  } catch (e) { next(e); }
}

/**
 * DELETE /api/financeiro/contas-pagar/:id
 *
 * 04/12/2026 — antes apagava a conta, as parcelas e o caixa, mas NÃO as baixas (`fin_baixas_pagar`
 * não tem FK): 51 baixas órfãs na Colorado, R$ 302 mil, de contas pagas excluídas na auditoria
 * de duplicadas. A gêmea "voltou a ficar aberta" e foi paga de novo com outra data. Agora:
 *   · conta com valor pago      → RECUSA (409): estorne as baixas no extrato antes;
 *   · só histórico estornado    → CANCELA (status CANCELADO na conta e nas parcelas), sem apagar
 *                                 nada: o extrato continua provando o que aconteceu;
 *   · sem movimento nenhum      → exclui, como antes.
 */
export async function deleteContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const r = await db.transaction(async (client) => {
      const trava = await client.query('SELECT id FROM fin_contas_pagar WHERE id = $1 FOR UPDATE', [id]);
      if (!trava.rows.length) return { http: 404, body: { success: false, message: 'Conta não encontrada' } };
      const mov = (await movimentoDaConta(client, id))!;
      if (mov.temPagamento) {
        const pago = mov.pago.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        return { http: 409, body: { success: false, error: 'CONTA_COM_PAGAMENTO',
          message: `Esta conta tem ${pago} pago e não pode ser excluída — o registro do pagamento se perderia. `
            + 'Se o pagamento foi lançado na conta errada (ex.: a duplicada), estorne a baixa no Extrato, '
            + 'lance o pagamento na conta certa e então exclua esta.' } };
      }
      if (mov.temHistorico) {
        if (mov.veioDeXml) {
          return { http: 409, body: { success: false, message: 'Esta conta foi criada ao importar o XML em Compras e a nota de entrada depende dela. Para limpar uma duplicada, exclua a OUTRA conta do par (a lançada à mão) ou use a seleção em lote.' } };
        }
        await client.query(`UPDATE fin_parcelas_pagar SET status = 'CANCELADO' WHERE id_conta_pagar = $1`, [id]);
        await client.query(`UPDATE fin_contas_pagar SET status = 'CANCELADO' WHERE id = $1`, [id]);
        return { http: 200, body: { success: true, cancelada: true,
          message: 'Esta conta tinha pagamento estornado no extrato, por isso foi CANCELADA em vez de apagada: '
            + 'sai do saldo em aberto, e o histórico continua no Extrato.' } };
      }
      await client.query('DELETE FROM fin_parcelas_pagar WHERE id_conta_pagar = $1', [id]);
      await client.query('DELETE FROM fin_contas_pagar WHERE id = $1', [id]);
      return { http: 200, body: { success: true, message: 'Conta excluída.' } };
    });
    res.status(r.http).json(r.body);
  } catch (e: any) {
    // 22/10/2026: a conta criada ao importar o XML em Compras é referenciada pela nota de entrada
    // (FK sem cascata). Antes isto subia como 500 com o texto cru do Postgres.
    if (e?.code === '23503') {
      res.status(409).json({ success: false, message: 'Esta conta foi criada ao importar o XML em Compras e a nota de entrada depende dela. Para limpar uma duplicada, use a seleção em lote: ela religa a nota à conta equivalente antes de excluir.' });
      return;
    }
    next(e);
  }
}

/**
 * POST /api/financeiro/contas-pagar/excluir-lote { ids: number[] } — exclusão em lote (22/10/2026),
 * feita para a auditoria das contas lançadas em duplicidade (Colorado, ~200 pares).
 *
 * Regras de segurança — cada conta é avaliada sozinha e a que não passa é RECUSADA com o motivo,
 * sem derrubar o resto do lote:
 *   · conta com pagamento (valor pago, baixa ou lançamento no Livro Caixa) NUNCA é excluída aqui:
 *     excluir apaga a baixa e o caixa junto. Só individualmente, com confirmação explícita.
 *   · conta ligada a uma nota de entrada (veio do XML) só sai se existir a conta GÊMEA (mesmo doc,
 *     valor e vencimento): a nota é religada a ela antes. Sem gêmea, a nota ficaria sem conta.
 *   · se a gêmea também está no lote, recusa — apagaria as duas.
 */
export async function deleteContasPagarLote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ids: number[] = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0))] as number[];
    if (!ids.length) { res.status(400).json({ success: false, message: 'Selecione ao menos uma conta.' }); return; }
    if (ids.length > 500) { res.status(400).json({ success: false, message: 'Máximo de 500 contas por vez.' }); return; }
    const noLote = new Set(ids);
    const excluidas: number[] = [];
    const recusadas: { id: number; descricao: string; motivo: string }[] = [];

    await db.transaction(async (client) => {
      for (const id of ids) {
        const c = (await client.query(
          `SELECT cp.id, cp.descricao, cp.numero_documento, cp.valor_total, cp.data_vencimento::date::text AS data_vencimento,
                  (COALESCE(cp.valor_pago,0) > 0
                   OR EXISTS (SELECT 1 FROM fin_parcelas_pagar pp WHERE pp.id_conta_pagar = cp.id AND COALESCE(pp.valor_pago,0) > 0)
                   OR EXISTS (SELECT 1 FROM fin_baixas_pagar b JOIN fin_parcelas_pagar pp ON pp.id = b.id_parcela WHERE pp.id_conta_pagar = cp.id)
                   OR EXISTS (SELECT 1 FROM livro_caixa_lancamentos l WHERE l.origem='CP' AND l.id_parcela_origem IN (SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = cp.id))
                  ) AS tem_pagamento
             FROM fin_contas_pagar cp WHERE cp.id = $1`, [id])).rows[0];
        if (!c) continue;
        const recusar = (motivo: string) => recusadas.push({ id, descricao: c.descricao, motivo });
        if (c.tem_pagamento) { recusar('já tem pagamento — exclua individualmente, ciente de que o pagamento e o lançamento no caixa também são apagados'); continue; }

        const notas = (await client.query(`SELECT id FROM notas_entrada WHERE conta_pagar_id = $1`, [id])).rows;
        if (notas.length) {
          const gemea = await acharContaPagarDuplicada(client, { numero_documento: c.numero_documento, valor_total: Number(c.valor_total), data_vencimento: c.data_vencimento, ignorarId: id });
          if (!gemea) { recusar('veio do XML de Compras e não há conta equivalente para a nota assumir'); continue; }
          if (noLote.has(gemea.id)) { recusar(`a conta equivalente (nº ${gemea.id}) também está selecionada — selecione só uma de cada par`); continue; }
          await client.query(`UPDATE notas_entrada SET conta_pagar_id = $1 WHERE conta_pagar_id = $2`, [gemea.id, id]);
        }
        await client.query('DELETE FROM fin_parcelas_pagar WHERE id_conta_pagar = $1', [id]);
        await client.query('DELETE FROM fin_contas_pagar WHERE id = $1', [id]);
        excluidas.push(id);
      }
    });
    res.json({ success: true, data: { excluidas, recusadas },
      message: `${excluidas.length} conta(s) excluída(s)${recusadas.length ? `, ${recusadas.length} recusada(s)` : ''}.` });
  } catch (e) { next(e); }
}

// ─── conta corrente da parcela: recálculo derivado do ledger (fin_baixas_pagar) ───
/**
 * Traz para o LEDGER o pagamento que veio da migração.
 *
 * O histórico do sistema antigo entrou direto em `fin_parcelas_pagar.valor_pago/data_pagamento`,
 * sem baixa correspondente (1.731 parcelas, R$ 6,8 mi na colorado em 10/08/2026). Isso é uma bomba
 * armada: `recomputeParcelaFromLedger` reescreve `valor_pago` a partir do ledger, então QUALQUER
 * baixa nova numa parcela migrada apagaria o pagamento anterior.
 *
 * Antes de mexer numa parcela, o pagamento antigo vira uma baixa de verdade. A partir daí o ledger
 * é fonte única para ela, e o recálculo passa a ser seguro. Roda uma vez por parcela, sob demanda.
 */
async function materializarPagamentoMigrado(client: any, idParcela: number): Promise<void> {
  const r = await client.query(`
    SELECT pp.valor_pago, pp.juros, pp.desconto, pp.data_pagamento, pp.data_vencimento,
           (SELECT count(*) FROM fin_baixas_pagar b WHERE b.id_parcela = pp.id)::int AS n
      FROM fin_parcelas_pagar pp WHERE pp.id = $1`, [idParcela]);
  const p = r.rows[0];
  if (!p || Number(p.n) > 0 || !(Number(p.valor_pago) > 0)) return;
  await client.query(`
    INSERT INTO fin_baixas_pagar (id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, observacoes)
    VALUES ($1,'BAIXA',$2,$3,$4,$5,NULL,'Pagamento importado do sistema anterior')`,
    [idParcela, p.data_pagamento || p.data_vencimento, Number(p.valor_pago),
     Number(p.juros) || 0, Number(p.desconto) || 0]);
}

async function recomputeParcelaFromLedger(client: any, idParcela: number): Promise<number> {
  const r = await client.query(`
    SELECT COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN valor_pago ELSE -valor_pago END),0) AS pago,
           COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN desconto ELSE -desconto END),0) AS descontos,
           MAX(CASE WHEN tipo='BAIXA' THEN data END) AS ult_pgto
    FROM fin_baixas_pagar WHERE id_parcela = $1`, [idParcela]);
  const pago = Number(r.rows[0].pago) || 0, desc = Number(r.rows[0].descontos) || 0, ult = r.rows[0].ult_pgto;
  const pr = await client.query('SELECT valor, id_conta_pagar FROM fin_parcelas_pagar WHERE id = $1', [idParcela]);
  const valor = Number(pr.rows[0].valor) || 0, idConta = pr.rows[0].id_conta_pagar;
  const quitada = (pago + desc) >= valor - 0.01 && (pago + desc) > 0;
  await client.query(`UPDATE fin_parcelas_pagar SET valor_pago=$1, status=$2, data_pagamento=$3 WHERE id=$4`,
    [pago, quitada ? 'PAGO' : 'ABERTO', quitada ? ult : null, idParcela]);
  return idConta;
}
async function recomputeContaFromParcelas(client: any, idConta: number): Promise<void> {
  const t = await client.query(`SELECT COUNT(*) AS total, COUNT(CASE WHEN status='PAGO' THEN 1 END) AS pagas, COALESCE(SUM(valor_pago),0) AS total_pago FROM fin_parcelas_pagar WHERE id_conta_pagar=$1`, [idConta]);
  const { total, pagas, total_pago } = t.rows[0];
  const status = parseInt(total) > 0 && parseInt(total) === parseInt(pagas) ? 'PAGO' : 'ABERTO';
  await client.query(`UPDATE fin_contas_pagar SET valor_pago=$1, status=$2::varchar,
    data_pagamento = CASE WHEN $2::varchar='PAGO' THEN (SELECT MAX(data_pagamento) FROM fin_parcelas_pagar WHERE id_conta_pagar=$3) ELSE NULL END
    WHERE id=$3`, [total_pago, status, idConta]);
}

// POST /contas-pagar/:id/baixa — registra UMA baixa (integral/parcial) no ledger + espelha no caixa
export async function baixaContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const { id_parcela, data_pagamento, valor_pago, juros = 0, desconto = 0, observacoes, id_conta_caixa } = req.body;
    // Conta de caixa é OPCIONAL (ofício do dono, 10/08/2026): "aqui não precisamos de caixa, não
    // são comércios". Exportadora não opera com caixa de loja — exigir a conta travava a baixa, e
    // como nenhum tenant tinha conta cadastrada, NENHUMA duplicata podia ser paga em lugar nenhum.
    // Informada, o pagamento também vira lançamento no Livro Caixa; em branco, apenas quita.
    if (!data_pagamento) { res.status(400).json({ success: false, message: 'Informe a data do pagamento.' }); return; }
    if (!id_parcela) { res.status(400).json({ success: false, message: 'Parcela inválida.' }); return; }
    if (!(Number(valor_pago) > 0)) { res.status(400).json({ success: false, message: 'O valor pago deve ser maior que zero.' }); return; }
    if (Number(juros) < 0 || Number(desconto) < 0) { res.status(400).json({ success: false, message: 'Juros e desconto não podem ser negativos.' }); return; }
    // M2: a parcela TEM que pertencer à conta da URL (senão a baixa recai em outra conta, corrompendo o caixa).
    const prc = (await db.query(
      `SELECT cp.status FROM fin_parcelas_pagar pp JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
        WHERE pp.id=$1 AND pp.id_conta_pagar=$2`, [Number(id_parcela), id])).rows[0];
    if (!prc) { res.status(400).json({ success: false, message: 'Parcela não pertence a esta conta a pagar.' }); return; }
    // 04/12/2026: conta CANCELADA (duplicada com estorno) não recebe baixa — o pagamento vai na conta certa.
    if (prc.status === 'CANCELADO') { res.status(409).json({ success: false, message: 'Esta conta está CANCELADA. Lance o pagamento na conta válida do mesmo documento.' }); return; }
    const userId = null; // RepOne created_by é INTEGER; nossos users são UUID → null por ora
    await db.transaction(async (client) => {
      // 04/12/2026: pagamento migrado (sem ledger) vira baixa ANTES — como na baixa em lote. Sem isto, a baixa do
      // restante de uma parcela paga em parte no sistema antigo recalculava só pelo ledger e apagava o valor antigo.
      await materializarPagamentoMigrado(client, Number(id_parcela));
      // $1: trava a parcela e valida o teto pelo LEDGER (fecha o TOCTOU). O abatimento do débito é
      //     valor_pago + desconto (juros vai só p/ o caixa, não abate a dívida — igual ao recompute/quitada).
      const pr = await client.query(`SELECT valor FROM fin_parcelas_pagar WHERE id=$1 FOR UPDATE`, [Number(id_parcela)]);
      const led = await client.query(
        `SELECT COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN valor_pago ELSE -valor_pago END),0) AS pago,
                COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN desconto  ELSE -desconto  END),0) AS descontos
           FROM fin_baixas_pagar WHERE id_parcela=$1`, [Number(id_parcela)]);
      const saldoP = (Number(pr.rows[0].valor) || 0) - Number(led.rows[0].pago) - Number(led.rows[0].descontos);
      const abatimento = Number(valor_pago) + Number(desconto);
      if (abatimento - saldoP > 0.01) { const e: any = new Error(`Valor da baixa (${abatimento.toFixed(2)}) excede o saldo da parcela (${saldoP.toFixed(2)}).`); e.status = 400; throw e; }
      const ins = await client.query(`
        INSERT INTO fin_baixas_pagar (id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, observacoes, created_by)
        VALUES ($1,'BAIXA',$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [id_parcela, data_pagamento, Number(valor_pago), Number(juros), Number(desconto), id_conta_caixa ? Number(id_conta_caixa) : null, observacoes ?? null, userId]);
      const idBaixa = ins.rows[0].id;
      const valorCaixa = Number(valor_pago) + Number(juros);
      if (valorCaixa > 0 && id_conta_caixa) {
        const cab = await client.query('SELECT descricao, numero_documento, id_plano_contas, id_centro_custo FROM fin_contas_pagar WHERE id=$1', [id]);
        const c = cab.rows[0] || {};
        const idLanc = await lancarBaixaNoCaixa(client, {
          conta_id: Number(id_conta_caixa), data: data_pagamento, valor: valorCaixa, tipo: 'D', origem: 'CP',
          id_parcela_origem: Number(id_parcela), historico: `Pagto: ${c.descricao ?? 'conta a pagar'}${c.numero_documento ? ' • Doc ' + c.numero_documento : ''}`,
          id_plano_contas: c.id_plano_contas, id_centro_custo: c.id_centro_custo, documento: c.numero_documento ?? null,
        });
        await client.query('UPDATE fin_baixas_pagar SET id_lancamento_caixa=$1 WHERE id=$2', [idLanc, idBaixa]);
      }
      const idConta = await recomputeParcelaFromLedger(client, Number(id_parcela));
      await recomputeContaFromParcelas(client, idConta);
    });
    res.json({ success: true, message: 'Pagamento registrado com sucesso.' });
  } catch (e) { next(e); }
}

// POST /contas-pagar/baixa/:idBaixa/estornar
export async function estornoBaixaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { idBaixa } = req.params; const { data, observacoes } = req.body || {};
    const userId = null; // RepOne created_by é INTEGER; nossos users são UUID → null por ora
    await db.transaction(async (client) => {
      const b = await client.query('SELECT * FROM fin_baixas_pagar WHERE id = $1', [idBaixa]);
      if (!b.rows.length) throw new Error('Baixa não encontrada.');
      const mov = b.rows[0];
      if (mov.tipo !== 'BAIXA') throw new Error('Só é possível estornar um pagamento (baixa).');
      const jaEst = await client.query('SELECT 1 FROM fin_baixas_pagar WHERE estorno_de = $1 LIMIT 1', [idBaixa]);
      if (jaEst.rows.length) throw new Error('Esta baixa já foi estornada.');
      const dataEstorno = data || new Date().toISOString().split('T')[0];
      const ins = await client.query(`
        INSERT INTO fin_baixas_pagar (id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, estorno_de, observacoes, created_by)
        VALUES ($1,'ESTORNO',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [mov.id_parcela, dataEstorno, mov.valor_pago, mov.juros, mov.desconto, mov.id_conta_caixa, idBaixa, observacoes ?? `Estorno do pagamento #${idBaixa}`, userId]);
      const idEst = ins.rows[0].id;
      const valorCaixa = Number(mov.valor_pago) + Number(mov.juros);
      if (valorCaixa > 0 && mov.id_conta_caixa) {
        const idLanc = await lancarBaixaNoCaixa(client, {
          conta_id: Number(mov.id_conta_caixa), data: dataEstorno, valor: valorCaixa, tipo: 'C', origem: 'CP',
          id_parcela_origem: Number(mov.id_parcela), historico: `Estorno de pagamento (baixa #${idBaixa})`,
        });
        await client.query('UPDATE fin_baixas_pagar SET id_lancamento_caixa=$1 WHERE id=$2', [idLanc, idEst]);
      }
      const idConta = await recomputeParcelaFromLedger(client, Number(mov.id_parcela));
      await recomputeContaFromParcelas(client, idConta);
    });
    res.json({ success: true, message: 'Baixa estornada com sucesso.' });
  } catch (e) { next(e); }
}

// GET /contas-pagar/:id/extrato — movimentos (baixas/estornos) da conta
/**
 * GET /api/financeiro/contas-pagar/abertas?de=&ate=&idFornecedor=&idCentro=
 *
 * As parcelas EM ABERTO no período, para a tela de baixa em lote. Enxerga as duas fontes de
 * pagamento (ledger e campos migrados), senão listaria como aberta parcela que já foi paga.
 */
export async function parcelasAbertas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { de, ate, idFornecedor, idCentro } = req.query as Record<string, string>;
    if (!de || !ate) { res.status(400).json({ success: false, message: 'Informe o período.' }); return; }
    const params: any[] = [de, ate];
    let i = 3;
    const extra: string[] = [];
    if (idFornecedor) { extra.push(`cp.id_fornecedor = $${i++}`); params.push(Number(idFornecedor)); }
    if (idCentro) { extra.push(`cp.id_centro_custo = $${i++}`); params.push(Number(idCentro)); }

    // `gemeas` (04/12/2026): contas com o mesmo doc, valor e vencimento — as duas aparecem aqui e,
    // marcadas juntas, pagariam a mesma dívida duas vezes. A tela avisa.
    const r = await req.db!.query(`
      WITH gm AS (${SQL_GEMEAS_CONTA_PAGAR})
      SELECT * FROM (
        SELECT pp.id AS id_parcela, pp.id_conta_pagar, pp.numero_parcela,
               CASE WHEN cardinality(gm.gemeas) > 0 THEN gm.gemeas END AS gemeas,
               cp.numero_documento, cp.descricao,
               COALESCE(f.nome_razao, cp.descricao) AS favorecido,
               COALESCE(NULLIF(TRIM(cc.descricao),''),'(Sem centro)') AS centro,
               to_char(pp.data_vencimento,'DD/MM/YYYY') AS vencimento,
               pp.data_vencimento AS dt_venc,
               pp.valor::numeric AS valor,
               (CASE WHEN lg.n > 0 THEN lg.pago ELSE COALESCE(pp.valor_pago,0) END)::numeric AS pago,
               (pp.valor
                 - (CASE WHEN lg.n > 0 THEN lg.pago     ELSE COALESCE(pp.valor_pago,0) END)
                 - (CASE WHEN lg.n > 0 THEN lg.desconto ELSE COALESCE(pp.desconto,0)  END))::numeric AS saldo
          FROM fin_parcelas_pagar pp
          JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
          LEFT JOIN LATERAL (
            SELECT COUNT(*) FILTER (WHERE b.tipo='BAIXA')::int AS n,
                   COALESCE(SUM(CASE WHEN b.tipo='BAIXA' THEN b.valor_pago ELSE -b.valor_pago END),0) AS pago,
                   COALESCE(SUM(CASE WHEN b.tipo='BAIXA' THEN b.desconto ELSE -b.desconto END),0) AS desconto
              FROM fin_baixas_pagar b WHERE b.id_parcela = pp.id
          ) lg ON true
          LEFT JOIN gm ON gm.id = cp.id
          LEFT JOIN fin_fornecedores f  ON f.id  = cp.id_fornecedor
          LEFT JOIN fin_centro_custo cc ON cc.id = cp.id_centro_custo
         WHERE cp.status <> 'CANCELADO'
           AND pp.data_vencimento BETWEEN $1 AND $2
           ${extra.length ? 'AND ' + extra.join(' AND ') : ''}
      ) t
      WHERE t.saldo > 0.009
      ORDER BY t.dt_venc, t.favorecido, t.numero_documento, t.numero_parcela`, params);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/**
 * POST /api/financeiro/contas-pagar/baixa-lote
 * body: { parcelas: number[], data_pagamento, id_conta_caixa? }
 *
 * Quita VÁRIAS parcelas de uma vez, cada uma pelo seu saldo. Nasceu de uma fita de somadora que o
 * operador imprimia e marcava à caneta, linha por linha, para depois lançar uma a uma na tela.
 *
 * Tudo numa transação: ou todas entram, ou nenhuma. Uma parcela que já tenha sido quitada entre a
 * consulta e o clique é PULADA, não derruba o lote — e volta no relatório do que foi feito.
 */
export async function baixaLoteContasPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { parcelas, data_pagamento, id_conta_caixa, observacoes } = req.body as any;
    if (!Array.isArray(parcelas) || !parcelas.length) { res.status(400).json({ success: false, message: 'Selecione ao menos uma parcela.' }); return; }
    if (!data_pagamento) { res.status(400).json({ success: false, message: 'Informe a data do pagamento.' }); return; }
    if (parcelas.length > 500) { res.status(400).json({ success: false, message: 'Baixe no máximo 500 parcelas por vez.' }); return; }

    const resultado = await db.transaction(async (c) => {
      const feitas: any[] = []; const puladas: any[] = [];
      let total = 0;
      for (const raw of parcelas) {
        const idParcela = Number(raw);
        if (!Number.isFinite(idParcela)) continue;
        // O pagamento migrado vira baixa ANTES de qualquer coisa; daí em diante o ledger manda.
        await materializarPagamentoMigrado(c, idParcela);
        const pr = await c.query(
          `SELECT pp.valor, pp.id_conta_pagar, cp.status AS status_conta
             FROM fin_parcelas_pagar pp JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
            WHERE pp.id=$1 FOR UPDATE OF pp`, [idParcela]);
        if (!pr.rows.length) { puladas.push({ id: idParcela, motivo: 'parcela não encontrada' }); continue; }
        if (pr.rows[0].status_conta === 'CANCELADO') { puladas.push({ id: idParcela, motivo: 'conta cancelada' }); continue; }
        const led = await c.query(`
          SELECT COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN valor_pago ELSE -valor_pago END),0) AS pago,
                 COALESCE(SUM(CASE WHEN tipo='BAIXA' THEN desconto ELSE -desconto END),0) AS desc
            FROM fin_baixas_pagar WHERE id_parcela=$1`, [idParcela]);
        const saldo = Number(pr.rows[0].valor) - Number(led.rows[0].pago) - Number(led.rows[0].desc);
        if (saldo <= 0.009) { puladas.push({ id: idParcela, motivo: 'já estava quitada' }); continue; }

        const ins = await c.query(`
          INSERT INTO fin_baixas_pagar (id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, observacoes)
          VALUES ($1,'BAIXA',$2,$3,0,0,$4,$5) RETURNING id`,
          [idParcela, data_pagamento, saldo, id_conta_caixa ? Number(id_conta_caixa) : null, observacoes || 'Baixa em lote']);

        if (id_conta_caixa) {
          const cab = await c.query('SELECT descricao, numero_documento, id_plano_contas, id_centro_custo FROM fin_contas_pagar WHERE id=$1', [pr.rows[0].id_conta_pagar]);
          const cc = cab.rows[0] || {};
          const idLanc = await lancarBaixaNoCaixa(c, {
            conta_id: Number(id_conta_caixa), data: data_pagamento, valor: saldo, tipo: 'D', origem: 'CP',
            id_parcela_origem: idParcela, historico: `Pagto: ${cc.descricao ?? 'conta a pagar'}${cc.numero_documento ? ' • Doc ' + cc.numero_documento : ''}`,
            id_plano_contas: cc.id_plano_contas, id_centro_custo: cc.id_centro_custo, documento: cc.numero_documento ?? null,
          });
          await c.query('UPDATE fin_baixas_pagar SET id_lancamento_caixa=$1 WHERE id=$2', [idLanc, ins.rows[0].id]);
        }

        const idConta = await recomputeParcelaFromLedger(c, idParcela);
        await recomputeContaFromParcelas(c, idConta);
        feitas.push({ id: idParcela, valor: saldo });
        total += saldo;
      }
      return { feitas: feitas.length, puladas, total: Math.round(total * 100) / 100 };
    });

    res.json({
      success: true,
      data: resultado,
      message: `${resultado.feitas} parcela(s) baixada(s) · R$ ${resultado.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
        + (resultado.puladas.length ? ` · ${resultado.puladas.length} pulada(s)` : ''),
    });
  } catch (e) { next(e); }
}

/** GET /api/financeiro/fornecedores — só quem TEM conta a pagar, para alimentar o filtro do
 *  relatório. Trazer o cadastro inteiro encheria o combo de gente que nunca aparece no período. */
export async function listFornecedoresComConta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`
      SELECT f.id, f.nome_razao AS nome, count(cp.id)::int AS contas
        FROM fin_fornecedores f
        JOIN fin_contas_pagar cp ON cp.id_fornecedor = f.id
       GROUP BY f.id, f.nome_razao
       ORDER BY f.nome_razao`);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/**
 * GET /api/financeiro/contas-pagar/relatorio?de=&ate=&modo=pagas|apagar
 *
 * O relatório que a contabilidade recebe todo mês. Cópia fiel do que o sistema antigo imprimia
 * (modelo conferido com o dono em 10/08/2026): uma linha por PARCELA, agrupada pela empresa —
 * que aqui é o centro de custo (ÓPERA, CIMENTÃO) — com Nº do documento trazendo a parcela junto,
 * no formato `175698/04`.
 *
 * Dois modos, e o que muda entre eles é a DATA do corte:
 *   · `pagas`  → recorta pela data do PAGAMENTO (é o que a contabilidade fecha no mês);
 *   · `apagar` → recorta pelo VENCIMENTO e traz só o que ainda está em aberto.
 *
 * O valor pago sai do LEDGER (baixas menos estornos), nunca do campo desnormalizado: uma baixa
 * estornada não pode continuar aparecendo como paga num relatório que vai para o contador.
 */
export async function relatorioContasPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { de, ate } = req.query as Record<string, string>;
    const modo = String(req.query.modo || 'pagas') === 'apagar' ? 'apagar' : 'pagas';
    if (!de || !ate) { res.status(400).json({ success: false, message: 'Informe o período (de e até).' }); return; }

    const { idFornecedor, idCentro } = req.query as Record<string, string>;
    const params: any[] = [de, ate];
    let i = 3;
    const extra: string[] = [];
    if (idFornecedor) { extra.push(`cp.id_fornecedor = $${i++}`); params.push(Number(idFornecedor)); }
    if (idCentro) { extra.push(`cp.id_centro_custo = $${i++}`); params.push(Number(idCentro)); }

    // ── De onde vem "quanto foi pago" ───────────────────────────────────────────────────────
    // DUAS fontes, e ignorar uma delas quebra o relatório:
    //   · o LEDGER (fin_baixas_pagar) — pagamentos feitos DENTRO do AduanExp, com estorno;
    //   · os campos da PARCELA (valor_pago/data_pagamento) — o histórico MIGRADO do legado,
    //     que entrou direto no registro, sem baixa correspondente.
    // Em 10/08/2026 a colorado tinha 1.731 parcelas pagas (R$ 6,8 mi) só nos campos da parcela e
    // 1 baixa no ledger: lendo apenas o ledger, o relatório de pagas trazia UMA linha, e as
    // quitadas ainda apareciam como "a pagar". Havendo baixa, o ledger manda (é ele que sabe de
    // estorno); não havendo, valem os campos da parcela.
    const base = `
      SELECT COALESCE(NULLIF(TRIM(cc.descricao),''), '(Sem centro de custo)') AS grupo,
             cp.numero_documento, pp.numero_parcela,
             to_char(cp.data_emissao,'DD/MM/YYYY')    AS data_emissao,
             to_char(pp.data_vencimento,'DD/MM/YYYY') AS vencimento,
             COALESCE(f.nome_razao, cp.descricao)     AS favorecido,
             pp.valor::numeric                        AS valor,
             CASE WHEN lg.n_baixas > 0 THEN lg.pago     ELSE COALESCE(pp.valor_pago,0) END::numeric AS valor_pago,
             CASE WHEN lg.n_baixas > 0 THEN lg.desconto ELSE COALESCE(pp.desconto,0)  END::numeric AS desconto,
             CASE WHEN lg.n_baixas > 0 THEN lg.juros    ELSE COALESCE(pp.juros,0)     END::numeric AS juros,
             COALESCE(lg.data_pago, pp.data_pagamento) AS dt_pago,
             pp.data_vencimento AS dt_venc
        FROM fin_parcelas_pagar pp
        JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar
        LEFT JOIN LATERAL (
          SELECT COUNT(*) FILTER (WHERE b.tipo='BAIXA')::int AS n_baixas,
                 COALESCE(SUM(CASE WHEN b.tipo='BAIXA' THEN b.valor_pago ELSE -b.valor_pago END),0) AS pago,
                 COALESCE(SUM(CASE WHEN b.tipo='BAIXA' THEN b.juros    ELSE -b.juros    END),0) AS juros,
                 COALESCE(SUM(CASE WHEN b.tipo='BAIXA' THEN b.desconto ELSE -b.desconto END),0) AS desconto,
                 MAX(b.data) FILTER (
                   WHERE b.tipo='BAIXA' AND NOT EXISTS (SELECT 1 FROM fin_baixas_pagar e WHERE e.estorno_de = b.id)
                 ) AS data_pago
            FROM fin_baixas_pagar b WHERE b.id_parcela = pp.id
        ) lg ON true
        LEFT JOIN fin_fornecedores f  ON f.id  = cp.id_fornecedor
        LEFT JOIN fin_centro_custo cc ON cc.id = cp.id_centro_custo
       WHERE cp.status <> 'CANCELADO'${extra.length ? ' AND ' + extra.join(' AND ') : ''}`;

    const filtro = modo === 'pagas'
      ? `t.valor_pago > 0 AND t.dt_pago BETWEEN $1 AND $2`
      : `t.dt_venc BETWEEN $1 AND $2 AND (t.valor - t.valor_pago - t.desconto) > 0.009`;

    const r = await db.query(`
      SELECT t.*, to_char(t.dt_pago,'DD/MM/YYYY') AS data_pago,
             (t.valor - t.valor_pago - t.desconto)::numeric AS saldo
        FROM (${base}) t
       WHERE ${filtro}
       -- Ordem por VENCIMENTO nos dois modos (31/08/2026, pedido do dono).
       -- O relatório de pagas ordenava por data de PAGAMENTO. Parece natural — é um relatório
       -- de pagamentos — mas quem confere procura pelo vencimento: é ele que aparece no boleto,
       -- no contrato e na cobrança do fornecedor. Ordenado por pagamento, duas parcelas do mesmo
       -- fornecedor que venceram juntas e foram pagas em dias diferentes caem longe uma da outra,
       -- e conferir vira caça. A data de pagamento continua na coluna, só não manda na ordem.
       ORDER BY t.grupo, t.dt_venc, t.numero_documento, t.numero_parcela`,
      params);

    // Agrupa aqui: a folha só desenha. Subtotal por empresa é o que o contador confere primeiro.
    const grupos: Record<string, any> = {};
    for (const l of r.rows) {
      const k = l.grupo;
      grupos[k] = grupos[k] || { grupo: k, linhas: [], total_valor: 0, total_pago: 0, total_saldo: 0 };
      grupos[k].linhas.push(l);
      grupos[k].total_valor += Number(l.valor);
      grupos[k].total_pago += Number(l.valor_pago);
      grupos[k].total_saldo += Number(l.saldo);
    }
    const lista = Object.values(grupos);
    res.json({
      success: true,
      data: {
        modo, de, ate, grupos: lista,
        total_geral: {
          linhas: r.rowCount,
          valor: r.rows.reduce((s: number, l: any) => s + Number(l.valor), 0),
          pago: r.rows.reduce((s: number, l: any) => s + Number(l.valor_pago), 0),
          saldo: r.rows.reduce((s: number, l: any) => s + Number(l.saldo), 0),
        },
      },
    });
  } catch (e) { next(e); }
}

export async function extratoContaPagar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`
      SELECT b.id, b.id_parcela, p.numero_parcela, b.tipo, b.data, b.valor_pago, b.juros, b.desconto,
             b.id_conta_caixa, cx.conta_nome AS caixa_nome, b.estorno_de, b.observacoes,
             EXISTS (SELECT 1 FROM fin_baixas_pagar e WHERE e.estorno_de = b.id) AS estornada
      FROM fin_baixas_pagar b
      JOIN fin_parcelas_pagar p ON p.id = b.id_parcela
      LEFT JOIN livro_caixa_contas cx ON cx.id = b.id_conta_caixa
      WHERE p.id_conta_pagar = $1 ORDER BY b.data DESC, b.id DESC`, [req.params.id]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}
