import { Request, Response, NextFunction } from 'express';
import { importarNFe } from '../compras/compras.controller';
import { parseNFe } from '../compras/nfe-xml';
import { emitirNfe as acbrEmitir, consultarNfe as acbrConsultar, getNfeXml as acbrXml, getNfePdf, baixarLogotipo, AcbrError, type Ambiente } from '../../services/acbr.service';
import { buildNfeExportPayload } from './nfe-export-payload';
import { ehNumeroDue, ehChaveDue, dueParaImpressao } from '../../shared/utils/due';
import { extrairDanfe } from './danfe-dados';
import { nfeAutorizada } from '../../shared/utils/sefaz';
import { num } from '../../shared/utils/numeric';
import { porExtenso } from '../../shared/utils/extenso';
import { SQL_SALDO_EFETIVO_CTE } from '../../shared/utils/saldo-efetivo';
import { foraDasFaixas, ambienteAtual, SERIE_EXPORTACAO, NUMERO_OCUPADO } from '../../shared/utils/numeracao-inutilizada';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ════════════════════════════════════════════════════════════════════
// MEMORANDOS (PAI) — um memorando agrupa processos de exportação
/**
 * Referência do memorando na máscara oficial `999/9999`: três dígitos de sequência (com zeros à
 * esquerda) + barra + o ano com quatro dígitos. Ex.: `007/2026`. Definida pelo dono em 07/08/2026.
 */
export function refMemorando(numero: number, ano: number): string {
  return `${String(numero).padStart(3, '0')}/${ano}`;
}

// ════════════════════════════════════════════════════════════════════
export async function listMemorandos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ano = parseInt(String(req.query.ano)) || new Date().getFullYear();
    const q = String(req.query.q || '').trim();
    // andamento=1 (default): só memorandos com processo em andamento (sem DU-E) ou ainda sem processo.
    // andamento=0: mostra todos (inclui os já devidamente exportados).
    const soAndamento = String(req.query.andamento ?? '1') !== '0';
    // 22/09/2026: busca também por Nº DE PROCESSO ou Nº DA NF-e — antes só achava por
    // fornecedor/referência do memorando. Quando `q` é numérico, casa contra `processos.numero`,
    // `processos.numero_nota` (número fixado na emissão) e `nfes_saida.numero` (pode divergir do
    // processo em reemissão) — e nesse caso IGNORA o filtro de ano, porque o operador lembra do
    // número do processo/nota, não em qual ano ele foi criado.
    const qNumerico = /^\d{1,9}$/.test(q); // acima disso não cabe em integer (ex.: chave de 44 dígitos colada na busca)
    const params: any[] = [ano];
    let filtro = '';
    let anoFiltro = ' AND m.ano = $1';
    if (q) {
      if (qNumerico) {
        params.push(Number(q));
        filtro = ` AND EXISTS (
          SELECT 1 FROM processos p2
           WHERE p2.memorando_id = m.id AND p2.ativo AND (
             p2.numero = $2 OR p2.numero_nota = $2 OR
             EXISTS (SELECT 1 FROM nfes_saida ns2 WHERE ns2.processo_id = p2.id AND ns2.numero = $2)
           ))`;
        anoFiltro = ' AND $1::int IS NOT NULL'; // não restringe por ano, mas o $1 precisa aparecer no SQL (senão o Postgres recusa: erro 500)
      } else {
        params.push(`%${q}%`);
        filtro = ` AND (f.nome ILIKE $2 OR m.referencia ILIKE $2)`;
      }
    }
    // Busca por número específico já é precisa o bastante — não esconde memorando "finalizado"
    // atrás do filtro de andamento (o operador procurando um nº de processo/NF-e quer achá-lo,
    // mesmo que o memorando já tenha DU-E).
    if (soAndamento && !qNumerico) {
      filtro += `
        AND (
          NOT EXISTS (SELECT 1 FROM processos p WHERE p.memorando_id = m.id AND p.ativo)
          OR EXISTS (SELECT 1 FROM processos p WHERE p.memorando_id = m.id AND p.ativo AND COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) IS NULL)
        )`;
    }
    const mem = await db.query(`
      SELECT m.id, m.numero, m.ano, m.referencia, m.data, m.status,
             m.fornecedor_id, f.nome AS fornecedor_nome, f.cnpj AS fornecedor_cnpj,
             m.funcionario_id, (u.nome || ' ' || COALESCE(u.sobrenome,'')) AS funcionario_nome,
             (SELECT count(*) FROM processos p WHERE p.memorando_id = m.id AND p.ativo)::int AS processos,
             (SELECT COALESCE(SUM(p.total_nota),0) FROM processos p WHERE p.memorando_id = m.id AND p.ativo) AS valor,
             -- 11/12/2026: resumo para o menu lateral (só leitura). "Exportado" = DU-E registrada/informada (numero_due ou chave_due),
             -- o mesmo critério do filtro de andamento acima (revisão do dba: um critério só). Recusada/transmitindo olham a NF-e de exportação mais relevante
             -- do processo (viva primeiro; senão a mais recente). dias_antiga_max = idade da nota de compra mais antiga entre os
             -- processos ainda não exportados (dela corre o prazo do fim específico).
             ag.exportados, ag.recusadas, ag.transmitindo, ag.dias_antiga_max
      FROM memorandos m
      JOIN fornecedores f ON f.id = m.fornecedor_id
      LEFT JOIN usuarios u ON u.id = m.funcionario_id
      LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE x.exportado)::int AS exportados,
               count(*) FILTER (WHERE NOT x.exportado AND x.nfe = 'REJEITADA')::int AS recusadas,
               count(*) FILTER (WHERE NOT x.exportado AND x.nfe = 'PROCESSANDO')::int AS transmitindo,
               max(x.dias_antiga) FILTER (WHERE NOT x.exportado) AS dias_antiga_max
          FROM (
            SELECT (COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) IS NOT NULL) AS exportado,
                   (SELECT n.status FROM nfes_saida n WHERE n.processo_id = p.id AND n.tipo = 'EXPORTACAO'
                     ORDER BY (n.status IN ('AUTORIZADA','PROCESSANDO')) DESC, n.criado_em DESC LIMIT 1) AS nfe,
                   (SELECT (CURRENT_DATE - MIN(ne.data_emissao)::date)::int
                      FROM itens_processo ip
                      JOIN consumo_entrada ce ON ce.item_processo_id = ip.id
                      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
                      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
                     WHERE ip.processo_id = p.id) AS dias_antiga
              FROM processos p WHERE p.memorando_id = m.id AND p.ativo
          ) x
      ) ag ON true
      WHERE m.ativo = true${anoFiltro}${filtro}
      ORDER BY m.numero DESC`, params);
    const k = await db.query(`
      SELECT COUNT(DISTINCT m.id)::int AS memorandos, COUNT(p.id)::int AS processos,
             COALESCE(SUM(p.total_nota),0) AS valor,
             COALESCE((SELECT SUM(i.peso_liquido) FROM itens_processo i JOIN processos pp ON pp.id=i.processo_id JOIN memorandos mm ON mm.id=pp.memorando_id WHERE mm.ano=$1 AND mm.ativo AND pp.ativo),0) AS peso
      FROM memorandos m LEFT JOIN processos p ON p.memorando_id = m.id AND p.ativo
      WHERE m.ativo = true AND m.ano = $1`, [ano]);
    // próximo número (sequência global — como o legado: 8208, 8209…)
    // Sugestão de número — POR ANO, não global (2026-08-07). A máscara do memorando é `999/9999`:
    // três dígitos de sequência + o ano. Com três dígitos, sequência global estoura em 999; por ano
    // sobra folga de sobra. E quando o ano AINDA NÃO TEM memorando, devolvemos `null` de propósito:
    // o campo nasce vazio para o usuário informar a sequência dele, e só a partir daí o sistema
    // continua contando. Era o pedido do dono — antes o número era calculado e imposto.
    const px = await db.query(`SELECT MAX(numero) AS n FROM memorandos WHERE ano = $1`, [ano]);
    const ultimo = px.rows[0].n === null ? null : Number(px.rows[0].n);
    res.json({ success: true, data: {
      memorandos: mem.rows, kpis: k.rows[0],
      proximo_numero: ultimo === null ? null : ultimo + 1,
    } });
  } catch (e) { next(e); }
}

export async function createMemorando(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { fornecedor_id, funcionario_id, data, ano: anoBody, numero: numeroBody } = req.body as Record<string, any>;
    if (!fornecedor_id) { res.status(400).json({ success: false, message: 'Informe o fornecedor (indústria).' }); return; }
    const ano = anoBody ? Number(anoBody) : (data ? new Date(data).getFullYear() : new Date().getFullYear());
    // ── NUMERAÇÃO DO MEMORANDO — máscara `999/9999` (2026-08-07) ──────────────────────────────
    // Antes o número era imposto (`MAX(numero)+1` global) e o campo vinha travado na tela. O dono
    // pediu o inverso: o usuário informa a sequência DELE, e só a partir daí o sistema controla.
    // Por isso `numero` agora vem do corpo; quando não vier, seguimos do último do ANO.
    // Três dígitos ⇒ teto 999 por ano — a própria máscara impõe o limite, então validamos aqui em
    // vez de deixar o banco aceitar 1000 e a tela imprimir algo que não cabe no formato.
    if (numeroBody !== undefined && numeroBody !== null && String(numeroBody).trim() !== '') {
      const n = Number(numeroBody);
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        res.status(400).json({ success: false, message: 'Número do memorando deve ser um inteiro de 1 a 999 (máscara 999/9999).' });
        return;
      }
    }
    const r = await db.transaction(async (c) => {
      let numero: number;
      if (numeroBody !== undefined && numeroBody !== null && String(numeroBody).trim() !== '') {
        numero = Number(numeroBody);
      } else {
        const n = await c.query(`SELECT COALESCE(MAX(numero),0)+1 AS n FROM memorandos WHERE ano = $1`, [ano]);
        numero = Number(n.rows[0].n);
        if (numero > 999) throw new Error('NUMERO_ESGOTADO');
      }
      const ins = await c.query(
        `INSERT INTO memorandos (numero, ano, referencia, data, fornecedor_id, funcionario_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [numero, ano, refMemorando(numero, ano), data || new Date().toISOString().slice(0, 10), fornecedor_id, funcionario_id || null]);
      return ins.rows[0];
    });
    res.json({ success: true, data: r });
  } catch (e: any) {
    // D-03/A-04 (mesmo tratamento): violação do unq_memorando_numero_ano (23505) — corrida entre
    // dois cadastros simultâneos. Vira erro de negócio (409), não 500 cru.
    if (e?.message === 'NUMERO_ESGOTADO') { res.status(409).json({ success: false, message: 'A sequência de memorandos deste ano chegou a 999 — a máscara 999/9999 não comporta mais. Informe o número manualmente ou fale com o suporte.' }); return; }
    if (e?.code === '23505') { res.status(409).json({ success: false, error: 'NUMERO_MEMORANDO_DUPLICADO', message: 'Já existe memorando com este número neste ano. Informe outro número.' }); return; }
    next(e);
  }
}

export async function updateMemorando(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { fornecedor_id, funcionario_id, data, ano } = req.body as Record<string, any>;
    if (!fornecedor_id) { res.status(400).json({ success: false, message: 'Informe o fornecedor (indústria).' }); return; }
    const r = await db.query(
      // `referencia` acompanha a máscara 999/9999 (lpad) — antes concatenava o inteiro cru,
      // e um memorando editado voltava a exibir "7/2026" no meio dos "007/2026".
      `UPDATE memorandos SET fornecedor_id=$1, funcionario_id=$2, data=COALESCE($3,data),
              ano=COALESCE($4,ano),
              referencia = lpad(numero::text, 3, '0') || '/' || COALESCE($4,ano)
       WHERE id=$5 RETURNING *`,
      [fornecedor_id, funcionario_id || null, data || null, ano ? Number(ano) : null, req.params.id]);
    if (!r.rows.length) { res.status(404).json({ success: false, message: 'Memorando não encontrado.' }); return; }
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}

export async function deleteMemorando(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const p = await db.query(`SELECT 1 FROM processos WHERE memorando_id=$1 LIMIT 1`, [req.params.id]);
    if (p.rows.length) { res.status(400).json({ success: false, message: 'Memorando tem processos — exclua-os antes.' }); return; }
    await db.query(`DELETE FROM memorandos WHERE id=$1`, [req.params.id]);
    res.json({ success: true, message: 'Memorando excluído.' });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// DASHBOARD do Hub inicial — KPIs reais + recentes + exportado por mês
// ════════════════════════════════════════════════════════════════════
export async function dashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;

    // ── HERO do Hub — reescrito em 2026-08-03 ────────────────────────────────────
    // O painel anterior ancorava tudo na DU-E ("Exportados (DU-E): 0 de 3 · 0%"), que NÃO está em
    // uso — era um card que nunca podia dar boa notícia. Pior: o card "Exportado" somava
    // `total_nota` de TODOS os processos ativos, emitidos ou não, e chamava isso de exportado.
    // Processo criado e nunca transmitido entrava na conta. O hero mentia.
    //
    // As quatro perguntas que o gerente de uma comercial exportadora faz de manhã:
    //   1. o que está TRAVADO agora?          → acao_agora
    //   2. onde cada processo está na esteira? → esteira
    //   3. quanto está PARADO em estoque?      → estoque   (dinheiro + relógio dos 180 dias)
    //   4. quanto de fato foi exportado?       → exportado (só NF-e AUTORIZADA)

    // Esteira: processo → NF-e → MIC → CRT → fatura → chaveamento.
    const esteira = (await db.query(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE EXISTS(SELECT 1 FROM nfes_saida n
          WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA'))::int AS nfe_ok,
        COUNT(*) FILTER (WHERE EXISTS(SELECT 1 FROM nfes_saida n
          JOIN mic_nfes_saida mn ON mn.nfe_saida_id = n.id WHERE n.processo_id = p.id))::int AS em_mic,
        -- CRT pela RELAÇÃO (processo → nfes_saida → mic_nfes_saida → mic → crt), NUNCA por
        -- processos.crt, que é texto desnormalizado e editável. Era o que estava aqui, e o
        -- Hub mostrava "CRT 100%" com a tabela crt VAZIA — porque o operador tinha digitado
        -- o número do CRT nos 10 processos. Mesmo defeito do selo verde em nota rejeitada,
        -- corrigido no checklist do processo em 01/08; o Hub havia ficado de fora.
        -- Painel que existe para dizer o que FALTA não pode ter fonte que alguém edita.
        COUNT(*) FILTER (WHERE EXISTS(SELECT 1 FROM nfes_saida n
          JOIN mic_nfes_saida mn ON mn.nfe_saida_id = n.id
          JOIN mic m ON m.id = mn.mic_id
          WHERE n.processo_id = p.id AND m.crt_id IS NOT NULL))::int AS em_crt,
        COUNT(*) FILTER (WHERE p.fatura_agregada_id IS NOT NULL)::int AS com_fatura,
        COUNT(*) FILTER (WHERE EXISTS(SELECT 1 FROM chaveamento_processos cp
          WHERE cp.processo_id = p.id))::int AS chaveados
      FROM processos p WHERE p.ativo`)).rows[0];

    // O que exige ação: processo sem NF-e viva, e processo cuja última tentativa foi REJEITADA.
    const acao = (await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE NOT EXISTS(SELECT 1 FROM nfes_saida n
          WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO'
            AND n.status IN ('AUTORIZADA','PROCESSANDO')))::int AS sem_nfe,
        (SELECT COUNT(DISTINCT n.processo_id) FROM nfes_saida n
          WHERE n.status='REJEITADA' AND NOT EXISTS(SELECT 1 FROM nfes_saida x
            WHERE x.processo_id = n.processo_id AND x.status='AUTORIZADA'))::int AS rejeitadas
      FROM processos p WHERE p.ativo`)).rows[0];

    // A LISTA dos travados — o card "Ação agora" deixou de contar e passou a NOMEAR.
    // Contar diz que há problema; nomear diz qual é. Rejeitada vem primeiro: alguém já tentou
    // e a SEFAZ recusou, então há um motivo escrito e uma ação óbvia (corrigir e reemitir).
    // 11/12/2026: o dossiê do painel mostra as etapas e o prazo de cada travado (só leitura). As etapas
    // são calculadas DEPOIS do LIMIT, só para as linhas que vão à tela; MIC/CRT pela relação, como no checklist.
    const travados = (await db.query(`
      SELECT t.id, t.numero, t.total_nota, t.cliente, t.ult_status, t.motivo_rejeicao,
             (COALESCE(NULLIF(t.numero_due::text, ''), NULLIF(t.chave_due::text, '')) IS NOT NULL) AS tem_due,
             EXISTS(SELECT 1 FROM nfes_saida n JOIN mic_nfes_saida mn ON mn.nfe_saida_id = n.id
                      JOIN mic m ON m.id = mn.mic_id AND m.ativo WHERE n.processo_id = t.id) AS tem_mic,
             EXISTS(SELECT 1 FROM nfes_saida n JOIN mic_nfes_saida mn ON mn.nfe_saida_id = n.id
                      JOIN mic m ON m.id = mn.mic_id AND m.ativo
                      JOIN crt cr ON cr.id = m.crt_id AND cr.ativo WHERE n.processo_id = t.id) AS tem_crt,
             (t.fatura_agregada_id IS NOT NULL) AS tem_fatura,
             EXISTS(SELECT 1 FROM chaveamento_processos cp WHERE cp.processo_id = t.id) AS chaveado,
             -- idade (dias) da nota de compra mais antiga vinculada: dela corre o prazo do fim específico
             (SELECT (CURRENT_DATE - MIN(ne.data_emissao)::date)::int
                FROM itens_processo ip
                JOIN consumo_entrada ce ON ce.item_processo_id = ip.id
                JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
                JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
               WHERE ip.processo_id = t.id) AS dias_nota_antiga
      FROM (
      SELECT p.id, p.numero, p.total_nota, c.razao_social AS cliente,
             ult.status AS ult_status, ult.motivo_rejeicao,
             p.numero_due, p.chave_due, p.fatura_agregada_id
      FROM processos p
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN LATERAL (
        SELECT n.status, n.motivo_rejeicao FROM nfes_saida n
         WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO'
         ORDER BY n.criado_em DESC LIMIT 1) ult ON true
      WHERE p.ativo
        AND NOT EXISTS(SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id
              AND n.tipo='EXPORTACAO' AND n.status IN ('AUTORIZADA','PROCESSANDO'))
      ORDER BY (ult.status = 'REJEITADA') DESC NULLS LAST, p.numero
      LIMIT 6) t
      ORDER BY (t.ult_status = 'REJEITADA') DESC NULLS LAST, t.numero`)).rows;

    // Exportado DE VERDADE — só processo com NF-e autorizada. Nada de somar intenção.
    const exp = (await db.query(`
      SELECT COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS notas
      FROM processos p WHERE p.ativo
        AND EXISTS(SELECT 1 FROM nfes_saida n
          WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA')`)).rows[0];

    // ── SALDO EFETIVO — uma definição só para a tela inteira (07/08/2026) ───────────────────
    // 🔴 O Hub tinha DUAS definições de "ainda não saiu" convivendo, e elas divergiam:
    //   · `v_saldo_entrada.qtd_em_estoque` = comprado − TODO consumo (inclusive o de processo
    //      que nunca transmitiu). Era a base do card de estoque e do relógio de prazo.
    //   · saldo efetivo = comprado − exportado COM NF-E AUTORIZADA − vendido no interno.
    // No `softhamdev` a diferença era de 3 notas: mercadoria prometida a processo sem nota
    // autorizada saía do relógio de prazo — com o prazo correndo e ninguém vendo. Painel com
    // dois denominadores para a mesma palavra não é detalhe: é o que faz quem olha desconfiar
    // dos dois números. Agora estoque, prazo e o gráfico de situação leem a MESMA CTE.
    // 04/12/2026: a CTE mora em shared/utils/saldo-efetivo.ts — o Painel Financeiro lê a mesma.
    const CTE_ITEM = SQL_SALDO_EFETIVO_CTE;

    // Estoque: comprado que ainda não saiu do país nem foi vendido no interno.
    // É o número que o fisco pergunta e que o caixa sente.
    const est = (await db.query(`
      WITH ${CTE_ITEM}
      SELECT COALESCE(SUM(valor_saldo), 0) AS valor,
             COUNT(*) FILTER (WHERE qtd_saldo > 1e-6)::int AS itens,
             COUNT(DISTINCT nota_entrada_id) FILTER (WHERE qtd_saldo > 1e-6)::int AS notas
        FROM saldo`)).rows[0];

    // ── SITUAÇÃO DE EXPORTAÇÃO DAS NOTAS DE ENTRADA (XMLs) ──────────────────────
    // O controle que o exportador de fim específico precisa ter e quase nunca tem: de cada XML de
    // entrada que ele comprou da indústria, QUANTO já saiu do país. Pedido do dono em 07/08/2026
    // ("conta os xmls exportados 100% e os que estão sem exportação ou exportados parcialmente").
    //
    // 🔴 A sutileza que muda o número: `consumo_entrada` é gravado quando o item é VINCULADO ao
    // processo (:780), não quando a NF-e é autorizada. Contar consumo cru chamaria de "exportado"
    // mercadoria que só foi prometida — o processo 17323 da Colorado é exatamente isso: vínculo
    // feito, zero NF-e autorizada. Por isso a classificação abaixo só considera exportado o
    // consumo cujo processo TEM NF-e de exportação AUTORIZADA; o resto vira `comprometidas`, que
    // a tela mostra como ressalva. Dizer "exportado" para o que não saiu é o erro caro aqui.
    //
    // Estados (mutuamente exclusivos, por NOTA — o prazo é da nota, não do item):
    //   exportada_100 · exportou e não sobrou saldo
    //   parcial       · exportou e sobrou saldo  ← as "miudezas"
    //   sem_export    · nada exportado com nota autorizada
    const EPS = 1e-6;
    const sit = (await db.query(`
      WITH ${CTE_ITEM}, nota AS (
        SELECT s.nota_entrada_id,
               SUM(s.exp_ok) AS exp_ok, SUM(s.exp_pend) AS exp_pend,
               SUM(s.qtd_saldo) AS saldo,
               SUM(s.valor_saldo) AS valor_saldo,
               SUM(s.comprada * s.valor_unitario) AS valor_total
          FROM saldo s GROUP BY s.nota_entrada_id
      )
      SELECT
        COUNT(*)::int AS notas,
        COUNT(*) FILTER (WHERE exp_ok > $1 AND saldo <= $1)::int AS exportada_100,
        COUNT(*) FILTER (WHERE exp_ok > $1 AND saldo  > $1)::int AS parcial,
        COUNT(*) FILTER (WHERE exp_ok <= $1)::int                AS sem_export,
        COALESCE(SUM(valor_total) FILTER (WHERE exp_ok > $1 AND saldo <= $1), 0) AS valor_100,
        COALESCE(SUM(valor_saldo) FILTER (WHERE exp_ok > $1 AND saldo  > $1), 0) AS valor_parcial,
        COALESCE(SUM(valor_saldo) FILTER (WHERE exp_ok <= $1), 0)                AS valor_sem_export,
        -- ressalva: notas com mercadoria PROMETIDA a processo sem NF-e autorizada
        COUNT(*) FILTER (WHERE exp_pend > $1)::int AS comprometidas,
        COALESCE(SUM(exp_pend * 0), 0) AS _pad
      FROM nota`, [EPS])).rows[0];

    // ── RELÓGIO DO FIM ESPECÍFICO ───────────────────────────────────────────────
    // A nota do fabricante sai com CFOP 5501/6501 SOB A PROMESSA de exportação. Perdido o
    // prazo, a desoneração cai e o tributo volta com juros e multa — e sem direito a crédito
    // de PIS/COFINS da aquisição (SC RFB 69/2010), ou seja, paga-se o valor CHEIO.
    //
    // 🔴 "180 dias" NÃO É CONSTANTE — corrigido em 06/08/2026 após recado do Curador do
    // SoftHam Corpus (especialistas/aduaneiro/prazos-e-responsabilidade.md, E2):
    //   · produto MANUFATURADO ................ 180 dias
    //   · produto PRIMÁRIO ou SEMI-ELABORADO ... 90 dias
    //   · contagem do IPI ....... da EMISSÃO da nota de venda
    //   · contagem do ICMS ...... da SAÍDA da mercadoria (data que NÃO temos com precisão)
    // Dois produtos na MESMA nota podem ter prazos diferentes, e o mesmo produto tem duas
    // datas de início conforme o tributo. Assumir 180/emissão para tudo erra por 90 dias em
    // metade dos casos — e erra para o lado perigoso: mostra folga onde não há.
    //
    // ⚠️ O AduanExp NÃO classifica manufaturado × primário (verificado no schema em 06/08:
    // nenhuma coluna de classificação existe). Classificar é ato fiscal do contador, fora do
    // escopo do sistema. Portanto o painel NÃO afirma "faltam N dias":
    //   · calcula pelo PIOR CASO (90 dias) para a faixa de risco → alerta cedo, nunca tarde;
    //   · devolve TAMBÉM o cenário de 180 dias, para a tela mostrar os dois;
    //   · a tela declara que o prazo depende da classificação.
    // Erro para o lado do alarme falso é barato; para o lado da falsa folga é passivo fiscal.
    const PRAZO_PRIMARIO_DIAS = 90;      // primário / semi-elaborado
    const PRAZO_MANUFATURADO_DIAS = 180; // manufaturado
    const prazo = await db.query(`
      WITH ${CTE_ITEM}
      SELECT ne.id, ne.numero, ne.data_emissao,
             (ne.data_emissao + ($1::int || ' days')::interval)::date AS vence_em,
             ((ne.data_emissao + ($1::int || ' days')::interval)::date - CURRENT_DATE)::int AS dias,
             (ne.data_emissao + ($2::int || ' days')::interval)::date AS vence_em_manufaturado,
             ((ne.data_emissao + ($2::int || ' days')::interval)::date - CURRENT_DATE)::int AS dias_manufaturado,
             COALESCE(SUM(s.valor_saldo), 0) AS valor,
             ne.emitente_nome AS fornecedor
        FROM saldo s
        JOIN notas_entrada ne ON ne.id = s.nota_entrada_id
       WHERE s.qtd_saldo > 1e-6 AND ne.data_emissao IS NOT NULL
       GROUP BY ne.id, ne.numero, ne.data_emissao, ne.emitente_nome
      HAVING SUM(s.qtd_saldo) > 1e-6
       ORDER BY dias ASC`, [PRAZO_PRIMARIO_DIAS, PRAZO_MANUFATURADO_DIAS]);

    // Faixas pelo PIOR CASO. Não são "bom/ruim" inventados: <0 = prazo estourado na hipótese
    // mais restritiva, e as demais são janelas de antecedência. Os dias vão SEMPRE junto na
    // tela, com a hipótese declarada — quem lê confere o critério em vez de confiar na cor.
    const linhasPrazo = prazo.rows.map((r: any) => ({
      ...r, dias: Number(r.dias), dias_manufaturado: Number(r.dias_manufaturado), valor: Number(r.valor),
    }));
    const somaSe = (f: (d: number) => boolean) =>
      linhasPrazo.filter((r: any) => f(r.dias)).reduce((a: number, r: any) => a + r.valor, 0);
    const prazoResumo = {
      dias_primario: PRAZO_PRIMARIO_DIAS,
      dias_manufaturado: PRAZO_MANUFATURADO_DIAS,
      // O sistema não classifica o produto → a tela precisa dizer isso, não esconder.
      // Se um dia houver classificação por item, este flag vira false e o texto some.
      classificacao_indisponivel: true,
      vencido:   { valor: somaSe((d) => d < 0),             notas: linhasPrazo.filter((r: any) => r.dias < 0).length },
      critico:   { valor: somaSe((d) => d >= 0 && d <= 30), notas: linhasPrazo.filter((r: any) => r.dias >= 0 && r.dias <= 30).length },
      atencao:   { valor: somaSe((d) => d > 30 && d <= 60), notas: linhasPrazo.filter((r: any) => r.dias > 30 && r.dias <= 60).length },
      confortavel:{ valor: somaSe((d) => d > 60),           notas: linhasPrazo.filter((r: any) => r.dias > 60).length },
      // Trava 4 do especialista aduaneiro: prazo vencido ou perto de vencer não se resolve na
      // tela — escala para humano. O front usa isto para trocar o tom do card de informativo
      // para "procure o despachante/contador".
      precisa_humano: linhasPrazo.some((r: any) => r.dias <= 30),
      proximas: linhasPrazo.slice(0, 6),
      // Denominador declarado. O relógio só consegue contar nota que tem `data_emissao` — sem
      // data não há de onde contar o prazo. Sem esta informação a tela mostra "9 notas" ao lado
      // de um gráfico que diz "14 notas" e quem olha desconfia dos dois números. Qualidade de
      // dado se declara no corpo, não no rodapé (especialistas/bi/qualidade-de-dados.md).
      notas_no_relogio: linhasPrazo.length,
      notas_sem_data: Number((await db.query(`
        WITH ${CTE_ITEM}
        SELECT COUNT(DISTINCT s.nota_entrada_id)::int AS n
          FROM saldo s
          JOIN notas_entrada ne ON ne.id = s.nota_entrada_id
         WHERE s.qtd_saldo > 1e-6 AND ne.data_emissao IS NULL`)).rows[0].n),
    };

    // Comparativo com o mês anterior — a referência que o corpus exige para o card principal.
    // Se o mês anterior não tiver dado, o front declara a ausência em vez de inventar variação.
    const mesAtual = (await db.query(`
      SELECT COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS notas
        FROM processos p WHERE p.ativo
         AND date_trunc('month', p.data) = date_trunc('month', CURRENT_DATE)
         AND EXISTS(SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id
                     AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA')`)).rows[0];
    const mesAnterior = (await db.query(`
      SELECT COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS notas
        FROM processos p WHERE p.ativo
         AND date_trunc('month', p.data) = date_trunc('month', CURRENT_DATE - interval '1 month')
         AND EXISTS(SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id
                     AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA')`)).rows[0];

    // Concentração por importador no mês — "de onde vem o dinheiro", leitura de direção.
    const porImportador = await db.query(`
      SELECT c.razao_social AS cliente, COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS qtd
        FROM processos p JOIN clientes c ON c.id = p.cliente_id
       WHERE p.ativo
         AND EXISTS(SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id
                     AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA')
       GROUP BY 1 ORDER BY 2 DESC LIMIT 5`);

    const recentes = await db.query(`
      SELECT p.id, p.numero, p.numero_nota, p.data, p.total_nota, p.chave_due, p.numero_due, p.crt, p.mic,
             c.razao_social AS cliente_nome, cor.nome AS corredor_nome, cor.modal_padrao,
             (SELECT n.status FROM nfes_saida n WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO'
               ORDER BY n.criado_em DESC LIMIT 1) AS nfe_status
      FROM processos p
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.corredores cor ON cor.codigo = p.corredor_codigo
      WHERE p.ativo
      ORDER BY p.criado_em DESC, p.data DESC NULLS LAST
      LIMIT 8`);

    // "Exportado por mês" — só processo com NF-e AUTORIZADA, mesmo critério do card `exportado`.
    // Antes somava TODOS os processos ativos: o card dizia "Exportado R$ 0,00" e o gráfico ao
    // lado, na mesma tela, mostrava R$ 142 mil. Dois números contraditórios sobre o mesmo fato —
    // quem lê perde a confiança nos dois. Agora a fonte é uma só.
    // MDF-e autorizado e NÃO encerrado (27/11, benchmark SimplesCTe): esquecido, trava o próximo manifesto do
    // mesmo veículo. Isolado — se o tenant não tiver o módulo, o painel segue sem o aviso em vez de cair.
    let mdfeAbertos = { qtd: 0, mais_antigo_dias: 0 };
    try {
      const r = (await db.query(`
        SELECT COUNT(*)::int AS qtd, COALESCE(MAX(CURRENT_DATE - data_emissao::date), 0)::int AS mais_antigo_dias
          FROM mdfe WHERE ativo AND status = 'AUTORIZADO' AND encerrado_em IS NULL`)).rows[0];
      mdfeAbertos = { qtd: Number(r?.qtd) || 0, mais_antigo_dias: Number(r?.mais_antigo_dias) || 0 };
    } catch { /* tenant sem a tabela mdfe */ }

    const porMes = await db.query(`
      SELECT to_char(date_trunc('month', p.data), 'YYYY-MM') AS mes,
             COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS qtd
      FROM processos p
      WHERE p.ativo AND p.data IS NOT NULL
        AND EXISTS(SELECT 1 FROM nfes_saida n
                    WHERE n.processo_id = p.id AND n.tipo='EXPORTACAO' AND n.status='AUTORIZADA')
      GROUP BY 1 ORDER BY 1 DESC LIMIT 6`);

    res.json({ success: true, data: {
      esteira,
      acao_agora: { ...acao, total: Number(acao.sem_nfe) + Number(acao.rejeitadas), lista: travados },
      exportado: exp,
      estoque: est,
      prazo: prazoResumo,
      // Situação de exportação de cada XML de entrada — o controle central do fim específico.
      mdfe_abertos: mdfeAbertos,
      situacao_xml: {
        notas: Number(sit.notas),
        exportada_100: Number(sit.exportada_100), valor_100: Number(sit.valor_100),
        parcial: Number(sit.parcial), valor_parcial: Number(sit.valor_parcial),
        sem_export: Number(sit.sem_export), valor_sem_export: Number(sit.valor_sem_export),
        comprometidas: Number(sit.comprometidas),
      },
      // `anterior` pode vir zerado — o front declara "sem comparativo" em vez de fingir variação.
      mes: { atual: mesAtual, anterior: mesAnterior },
      por_importador: porImportador.rows,
      // Timestamp de atualização: o corpus de BI exige na tela. Decisão sobre dado velho é o
      // erro mais barato de evitar e o mais caro de descobrir.
      atualizado_em: new Date().toISOString(),
      // compatibilidade com o painel antigo enquanto a tela nova não substitui tudo
      kpis: { total: esteira.total, exportados: esteira.nfe_ok,
              ativos: Number(esteira.total) - Number(esteira.nfe_ok), valor: exp.valor, pendencias: acao.sem_nfe },
      recentes: recentes.rows,
      por_mes: porMes.rows.reverse(),
    } });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// BI — visão executiva: 4 KPIs com YoY (mesmo período), tendência mensal,
// top importadores e saúde da operação. Comparação justa: meses 1..L do
// ano corrente vs mesmos meses do ano anterior.
// ════════════════════════════════════════════════════════════════════
export async function bi(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const u = await db.query(`SELECT max(date_trunc('month', data)) AS ultimo FROM processos WHERE ativo AND data IS NOT NULL`);
    if (!u.rows[0].ultimo) { res.json({ success: true, data: null }); return; }
    const ultimo = new Date(u.rows[0].ultimo);
    const anoCur = ultimo.getUTCFullYear();
    const mesLim = ultimo.getUTCMonth() + 1;
    const anoPrev = anoCur - 1;
    const k = await db.query(`
      SELECT
        COALESCE(SUM(total_nota) FILTER (WHERE y=$1),0) AS valor_cur,
        COALESCE(SUM(total_nota) FILTER (WHERE y=$2),0) AS valor_prev,
        COUNT(*) FILTER (WHERE y=$1)::int AS proc_cur,
        COUNT(*) FILTER (WHERE y=$2)::int AS proc_prev,
        COUNT(DISTINCT cliente_id) FILTER (WHERE y=$1)::int AS cli_cur,
        COUNT(DISTINCT cliente_id) FILTER (WHERE y=$2)::int AS cli_prev
      FROM (SELECT total_nota, cliente_id, extract(year from data)::int y, extract(month from data)::int m
            FROM processos WHERE ativo AND data IS NOT NULL) t
      WHERE m<=$3 AND y IN ($1,$2)`, [anoCur, anoPrev, mesLim]);
    const serie = await db.query(`
      SELECT m,
        COALESCE(SUM(total_nota) FILTER (WHERE y=$1),0) AS atual,
        COALESCE(SUM(total_nota) FILTER (WHERE y=$2),0) AS anterior
      FROM (SELECT total_nota, extract(year from data)::int y, extract(month from data)::int m
            FROM processos WHERE ativo AND data IS NOT NULL) t
      WHERE y IN ($1,$2) GROUP BY m ORDER BY m`, [anoCur, anoPrev]);
    const topCli = await db.query(`
      SELECT c.razao_social AS nome, COALESCE(SUM(p.total_nota),0) AS valor, COUNT(*)::int AS proc
      FROM processos p JOIN clientes c ON c.id = p.cliente_id
      WHERE p.ativo AND extract(year from p.data)::int=$1 AND extract(month from p.data)::int<=$2
      GROUP BY c.razao_social ORDER BY valor DESC LIMIT 7`, [anoCur, mesLim]);
    const saude = await db.query(`
      SELECT COUNT(*)::int AS total,
             -- 24/11/2026: o nº da DU-E registrada pelo sistema vai em numero_due (o campo chave_due
             -- é a chave de acesso / anotação antiga) — vale qualquer um dos dois.
             COUNT(*) FILTER (WHERE COALESCE(NULLIF(numero_due,''), NULLIF(chave_due,'')) IS NOT NULL)::int AS exportados,
             COUNT(*) FILTER (WHERE COALESCE(NULLIF(numero_due,''), NULLIF(chave_due,'')) IS NULL)::int AS andamento
      FROM processos WHERE ativo AND extract(year from data)::int=$1 AND extract(month from data)::int<=$2`, [anoCur, mesLim]);
    const r = k.rows[0];
    const yoy = (a: any, b: any) => (Number(b) > 0 ? (Number(a) - Number(b)) / Number(b) : null);
    const ticketCur = r.proc_cur ? Number(r.valor_cur) / r.proc_cur : 0;
    const ticketPrev = r.proc_prev ? Number(r.valor_prev) / r.proc_prev : 0;
    res.json({ success: true, data: {
      periodo: { ano_atual: anoCur, ano_anterior: anoPrev, mes_limite: mesLim },
      kpis: {
        valor: { atual: Number(r.valor_cur), anterior: Number(r.valor_prev), yoy: yoy(r.valor_cur, r.valor_prev) },
        processos: { atual: r.proc_cur, anterior: r.proc_prev, yoy: yoy(r.proc_cur, r.proc_prev) },
        ticket: { atual: ticketCur, anterior: ticketPrev, yoy: yoy(ticketCur, ticketPrev) },
        clientes: { atual: r.cli_cur, anterior: r.cli_prev, yoy: yoy(r.cli_cur, r.cli_prev) },
      },
      serie: serie.rows,
      top_clientes: topCli.rows,
      saude: saude.rows[0],
    } });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// PROCESSOS (FILHO)
// ════════════════════════════════════════════════════════════════════
export async function listProcessos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const memorandoId = String(req.query.memorando_id || '');
    if (!memorandoId) { res.json({ success: true, data: [] }); return; }
    const r = await db.query(`
      SELECT p.id, p.numero, p.numero_nota, p.data, p.status, p.corredor_codigo, p.total_nota,
             c.razao_social AS cliente_nome, cor.nome AS corredor_nome, cor.modal_padrao,
             (SELECT ns.numero FROM nfes_saida ns WHERE ns.processo_id = p.id AND ns.tipo='EXPORTACAO' AND ns.status='AUTORIZADA' ORDER BY ns.criado_em DESC LIMIT 1) AS nfe_numero,
             (SELECT COALESCE(SUM(i.peso_liquido),0) FROM itens_processo i WHERE i.processo_id = p.id) AS peso,
             (SELECT count(*) FROM itens_processo i WHERE i.processo_id = p.id)::int AS itens,
             -- Marcas da lista: mesma fonte do checklist do detalhe (relação processo → NF-e → MIC → CRT),
             -- nunca as colunas de texto processos.mic/crt. PROCESSANDO ≠ emitida (transmissão em curso).
             (SELECT ns.status FROM nfes_saida ns WHERE ns.processo_id = p.id AND ns.tipo='EXPORTACAO' AND ns.status IN ('AUTORIZADA','PROCESSANDO')
               ORDER BY (ns.status='AUTORIZADA') DESC, ns.criado_em DESC LIMIT 1) AS nfe_status,
             (SELECT string_agg(DISTINCT m.numero::text, ', ') FROM nfes_saida ns JOIN mic_nfes_saida mn ON mn.nfe_saida_id = ns.id
                JOIN mic m ON m.id = mn.mic_id AND m.ativo = true WHERE ns.processo_id = p.id) AS mic_numeros,
             (SELECT string_agg(DISTINCT c.numero::text, ', ') FROM nfes_saida ns JOIN mic_nfes_saida mn ON mn.nfe_saida_id = ns.id
                JOIN mic m ON m.id = mn.mic_id AND m.ativo = true JOIN crt c ON c.id = m.crt_id AND c.ativo = true WHERE ns.processo_id = p.id) AS crt_numeros,
             -- DU-E e Fatura: mesma regra do checklist do detalhe (DU-E = nº registrado ou chave; Fatura = documento marcado).
             COALESCE(NULLIF(p.numero_due,''), NULLIF(p.chave_due,'')) AS due_ref,
             EXISTS (SELECT 1 FROM processo_documentos pd WHERE pd.processo_id = p.id AND pd.tipo_documento_codigo = 'FATURA_AGREGADA') AS fatura_marcada,
             -- D-02/A-01: mesmo predicado de processoTemNfeAtiva; coberto pelo índice único
             -- parcial idx_nfes_saida_processo_ativo (barato, sem scan).
             EXISTS (SELECT 1 FROM nfes_saida ns2 WHERE ns2.processo_id = p.id AND ns2.tipo='EXPORTACAO' AND ns2.status IN ('AUTORIZADA','PROCESSANDO')) AS bloqueado_fiscal,
             -- 11/12/2026 — lista nova (só leitura): placas do conjunto, última NF-e e motivo, chaveamento e prazo.
             vt.placa AS placa_cavalo, vr.placa AS placa_reboque, vs.placa AS placa_semi,
             ult.status AS nfe_ult_status, ult.motivo_rejeicao AS nfe_ult_motivo,
             EXISTS (SELECT 1 FROM chaveamento_processos cp WHERE cp.processo_id = p.id) AS chaveado,
             -- idade (dias) da nota de compra mais antiga vinculada: dela corre o prazo do fim específico (mesma conta do Painel)
             (SELECT (CURRENT_DATE - MIN(ne.data_emissao)::date)::int
                FROM itens_processo ip
                JOIN consumo_entrada ce ON ce.item_processo_id = ip.id
                JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
                JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
               WHERE ip.processo_id = p.id) AS dias_nota_antiga
      FROM processos p
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.corredores cor ON cor.codigo = p.corredor_codigo
      LEFT JOIN veiculos vt ON vt.id = p.veiculo_id
      LEFT JOIN veiculos vr ON vr.id = vt.reboque_id
      LEFT JOIN veiculos vs ON vs.id = vt.semi_reboque_id
      LEFT JOIN LATERAL (
        SELECT n.status, n.motivo_rejeicao FROM nfes_saida n
         WHERE n.processo_id = p.id AND n.tipo = 'EXPORTACAO'
         ORDER BY (n.status IN ('AUTORIZADA','PROCESSANDO')) DESC, n.criado_em DESC LIMIT 1) ult ON true
      WHERE p.memorando_id = $1 AND p.ativo = true
      -- 22/09/2026: pedido do dono — processo mais recente primeiro, não por último.
      ORDER BY p.data DESC, p.numero DESC`, [memorandoId]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

// 06/10/2026 — pedido do Amarildo: 14 notas de fornecedores diferentes para lançar num dia,
// e `listProcessos` exige memorando_id (um fornecedor por vez) — ele tinha que trocar de
// memorando a cada nota só para achar o processo e digitar o nº. Esta lista junta os processos
// PRONTOS PARA EMITIR de QUALQUER memorando/fornecedor, para alimentar uma fila de emissão sem
// trocar de tela. "Pronto" = ativo, com itens vinculados, e sem NF-e autorizada/processando
// (mesmo predicado de bloqueado_fiscal usado em listProcessos/processoTemNfeAtiva).
export async function listPendentesEmissao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const r = await db.query(`
      SELECT p.id, p.numero, p.numero_nota, p.data, p.total_nota, p.memorando_id,
             m.referencia AS memorando_ref, f.nome AS fornecedor_nome,
             c.razao_social AS cliente_nome, cor.nome AS corredor_nome,
             (SELECT count(*) FROM itens_processo i WHERE i.processo_id = p.id)::int AS itens
      FROM processos p
      JOIN memorandos m ON m.id = p.memorando_id
      JOIN fornecedores f ON f.id = m.fornecedor_id
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.corredores cor ON cor.codigo = p.corredor_codigo
      WHERE p.ativo = true
        AND EXISTS (SELECT 1 FROM itens_processo i WHERE i.processo_id = p.id)
        AND NOT EXISTS (
          SELECT 1 FROM nfes_saida ns WHERE ns.processo_id = p.id AND ns.tipo = 'EXPORTACAO' AND ns.status IN ('AUTORIZADA', 'PROCESSANDO')
        )
      ORDER BY m.referencia, p.data, p.numero`);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

export async function getProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = await db.query(`
      SELECT p.*, m.referencia AS memorando_ref, m.data AS memorando_data, f.nome AS fornecedor_nome,
             c.razao_social AS cliente_nome, cor.nome AS corredor_nome, cor.modal_padrao, cor.aduana_saida AS corredor_aduana,
             inc.codigo AS incoterm, mo.codigo AS moeda, pa.nome_pt AS pais_destino,
             tr.nome AS transportadora_nome,
             vt.placa AS veiculo_placa, vr.placa AS reboque_placa, vs.placa AS semi_placa,
             -- 04/12/2026: nº REAL da NF-e autorizada (mesma regra da lista). processos.numero_nota
             -- fica vazio em muitos processos autorizados (405 na Colorado) — o cartão "Total da nota"
             -- dizia "NF-e ainda não emitida" ao lado do selo "NF-e emitida".
             (SELECT ns.numero FROM nfes_saida ns WHERE ns.processo_id = p.id AND ns.tipo='EXPORTACAO' AND ns.status='AUTORIZADA'
               ORDER BY ns.criado_em DESC LIMIT 1) AS nfe_numero,
             -- 11/12/2026 — trilha de andamento e "próximo passo" da ficha (só leitura; mesma regra da lista).
             (SELECT n.status FROM nfes_saida n WHERE n.processo_id = p.id AND n.tipo = 'EXPORTACAO'
               ORDER BY (n.status IN ('AUTORIZADA','PROCESSANDO')) DESC, n.criado_em DESC LIMIT 1) AS nfe_ult_status,
             (SELECT n.motivo_rejeicao FROM nfes_saida n WHERE n.processo_id = p.id AND n.tipo = 'EXPORTACAO'
               ORDER BY (n.status IN ('AUTORIZADA','PROCESSANDO')) DESC, n.criado_em DESC LIMIT 1) AS nfe_ult_motivo,
             EXISTS (SELECT 1 FROM chaveamento_processos cp WHERE cp.processo_id = p.id) AS chaveado,
             (SELECT (CURRENT_DATE - MIN(ne.data_emissao)::date)::int
                FROM itens_processo ip
                JOIN consumo_entrada ce ON ce.item_processo_id = ip.id
                JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
                JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
               WHERE ip.processo_id = p.id) AS dias_nota_antiga
      FROM processos p
      JOIN memorandos m ON m.id = p.memorando_id
      JOIN fornecedores f ON f.id = m.fornecedor_id
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.corredores cor ON cor.codigo = p.corredor_codigo
      LEFT JOIN public.incoterms inc ON inc.id = p.incoterm_id
      LEFT JOIN public.moedas mo ON mo.id = p.moeda_id
      LEFT JOIN public.paises pa ON pa.id = p.pais_destino_id
      LEFT JOIN transportadoras tr ON tr.id = p.transportadora_id
      LEFT JOIN veiculos vt ON vt.id = p.veiculo_id
      LEFT JOIN veiculos vr ON vr.id = vt.reboque_id
      LEFT JOIN veiculos vs ON vs.id = vt.semi_reboque_id
      WHERE p.id = $1`, [id]);
    if (!p.rows.length) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const proc = p.rows[0];
    // 22/09/2026: ORDER BY era COALESCE(sequencia_xml, sequencia) — mas sequencia_xml é o nItem
    // DENTRO de cada XML anexado, reinicia em 1 a cada novo XML vinculado ao mesmo processo. Com
    // 2+ XMLs, itens do 2º XML (sequencia_xml=1) apareciam ANTES de itens do 1º (sequencia_xml=5),
    // embaralhando a ordem real de vínculo. `sequencia` é o contador GLOBAL incremental do
    // processo (vincularCore, MAX+1) — é o critério certo de ordem de exibição.
    const itens = await db.query(`SELECT * FROM itens_processo WHERE processo_id = $1 ORDER BY sequencia`, [id]);
    const vol = await db.query(`SELECT * FROM processo_volumes WHERE processo_id = $1`, [id]);
    // checklist derivado do corredor
    const checklist = proc.corredor_codigo ? (await db.query(`
      SELECT t.codigo, t.sigla, t.nome, t.modelo, cd.obrigatorio
      FROM public.corredor_documentos cd JOIN public.tipos_documento_fiscal t ON t.codigo = cd.tipo_documento_codigo
      WHERE cd.corredor_codigo = $1
      ORDER BY cd.obrigatorio DESC, t.codigo`, [proc.corredor_codigo])).rows : [];
    // status real de cada documento (o que já existe)
    // UAT 2026-08-01 — o filtro de status FALTAVA aqui. A query pegava a última NF-e do
    // processo em QUALQUER estado e marcava o documento como `feito: true`: uma nota
    // REJEITADA aparecia no checklist com selo verde "EMITIDO". Num painel que existe para
    // dizer o que FALTA, mentir no item mais importante é o pior defeito possível — e ainda
    // contaminava o contador de "obrigatórios prontos". O campo `status` já era selecionado
    // e simplesmente ignorado. Só AUTORIZADA conta como emitida; PROCESSANDO é "em curso".
    const nfe = await db.query(
      `SELECT chave_acesso, numero, status FROM nfes_saida
        WHERE processo_id = $1 AND tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO')
        ORDER BY criado_em DESC LIMIT 1`, [id]);
    // NF-e PRECEDE a DU-E: se há DU-E/registro mas nfes_saida vazio (histórico legado
    // ainda não importado), inferimos a NF-e como emitida (rotulada "histórico").
    const nfeReal = nfe.rows[0];
    const nfeHist = !nfeReal && (proc.numero_due || proc.chave_due || proc.registro_exportacao);
    const docStatus: Record<string, any> = {
      // AUTO: derivado de outras tabelas (documentos emitidos pelo sistema)
      // PROCESSANDO não é "feito" — é transmissão em curso. Marcar como pronto esconderia
      // do operador que a SEFAZ ainda não respondeu.
      NFE_EXPORT: nfeReal
        ? nfeReal.status === 'AUTORIZADA'
          ? { feito: true, auto: true, info: nfeReal.chave_acesso || ('NF-e ' + (nfeReal.numero || '')) }
          : { feito: false, auto: true, info: 'transmitindo à SEFAZ…' }
        : nfeHist
          ? { feito: true, auto: true, info: 'NF-e ' + (proc.numero_nota || proc.numero) + ' · histórico' }
          : { feito: false, auto: true },
      // numero_due = nº registrado pelo sistema (24/11/2026); chave_due = chave de acesso / legado.
      DUE: (proc.numero_due || proc.chave_due) ? { feito: true, auto: true, info: proc.numero_due || proc.chave_due } : { feito: false, auto: true },
    };
    // UAT 2026-08-01 — MIC e CRT eram tratados como documentos MANUAIS: o operador criava o MIC
    // no sistema, finalizava o CRT no sistema, o cabeçalho do processo já exibia "BR630000002 /
    // BR630000001"... e o checklist continuava pedindo "Marcar". O sistema perguntando ao usuário
    // algo que ele mesmo acabou de fazer. Agora derivam, como NF-e e DU-E.
    //
    // A fonte é a RELAÇÃO (processo → nfes_saida → mic_nfes_saida → mic → crt), não as colunas
    // `processos.mic`/`processos.crt`, que são texto desnormalizado: se alguém editar o texto, o
    // checklist não pode passar a mentir. Mesmo princípio do filtro de status da NF-e acima.
    const docsTransp = await db.query(
      `SELECT DISTINCT m.numero AS mic_numero, c.numero AS crt_numero
         FROM nfes_saida ns
         JOIN mic_nfes_saida mn ON mn.nfe_saida_id = ns.id
         JOIN mic m ON m.id = mn.mic_id AND m.ativo = true
         LEFT JOIN crt c ON c.id = m.crt_id AND c.ativo = true
        WHERE ns.processo_id = $1
        ORDER BY m.numero`, [id]);
    const micNums = [...new Set(docsTransp.rows.map((r: any) => r.mic_numero).filter(Boolean))];
    const crtNums = [...new Set(docsTransp.rows.map((r: any) => r.crt_numero).filter(Boolean))];
    if (micNums.length) {
      const st = { feito: true, auto: true, info: micNums.join(', ') };
      docStatus.MIC_DTA = st; docStatus.MIC = st;   // o corredor define qual dos dois códigos exige
    }
    if (crtNums.length) docStatus.CRT = { feito: true, auto: true, info: crtNums.join(', ') };
    // MANUAL: documentos externos marcados como prontos pelo operador
    const manuais = await db.query(
      `SELECT tipo_documento_codigo AS codigo, numero, observacao, marcado_em, arquivo_nome,
              (arquivo_dados IS NOT NULL) AS tem_arquivo
       FROM processo_documentos WHERE processo_id = $1`, [id]);
    for (const m of manuais.rows) {
      docStatus[m.codigo] = { feito: true, manual: true, info: m.numero || m.observacao || 'Providenciado', numero: m.numero, observacao: m.observacao, tem_arquivo: m.tem_arquivo, arquivo_nome: m.arquivo_nome };
    }
    // D-02/A-01: sinal pro frontend desabilitar edição de itens/consumo (e a troca de numero_nota).
    const bloqueado_fiscal = await processoTemNfeAtiva(db, id);
    res.json({ success: true, data: { ...proc, itens: itens.rows, volumes: vol.rows[0] || null, checklist, docStatus, bloqueado_fiscal } });
  } catch (e) { next(e); }
}

// Atualiza cabeçalho/logística/fiscal/desconto + volumes (1:1) do processo.
export async function updateProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const b = req.body as Record<string, any>;
    const volumes = b.volumes as Record<string, any> | undefined;
    await db.transaction(async (c) => {
      // D-02/A-01: guarda ESTREITA — o processo continua editável (endereço, observações
      // etc.); só a TROCA do número da NF-e é bloqueada quando há NF-e ativa. Normaliza pra
      // number (o body chega via JSON — pode vir string) antes de comparar com a coluna
      // integer; `|| null` espelha a mesma expressão usada mais abaixo no UPDATE.
      const numeroNotaNovo: number | null = (b.numero_nota || b.numero_nota === 0) ? Number(b.numero_nota) : null;
      const cur = await c.query(`SELECT numero_nota, tipo_exportacao FROM processos WHERE id=$1`, [id]);
      if (!cur.rows.length) throw new Error('NOT_FOUND');
      // Tipo de exportação (INDIRETA 7501 | DIRETA 7102): só muda antes de existir NF-e ativa —
      // depois dela o CFOP já foi transmitido e trocar o tipo desalinharia DU-E e espelho.
      // Campo ausente = mantém o atual (tela antiga não zera a escolha).
      const tipoNovo = b.tipo_exportacao === undefined || b.tipo_exportacao === null || b.tipo_exportacao === '' ? null : String(b.tipo_exportacao).toUpperCase();
      if (tipoNovo !== null && tipoNovo !== 'INDIRETA' && tipoNovo !== 'DIRETA') throw new Error('TIPO_EXPORTACAO_INVALIDO');
      if (tipoNovo !== null && tipoNovo !== (cur.rows[0].tipo_exportacao || 'INDIRETA') && await processoTemNfeAtiva(c, id)) {
        throw new Error('TIPO_COM_NFE_ATIVA');
      }
      const numeroNotaAtualRaw = cur.rows[0].numero_nota;
      const numeroNotaAtual: number | null = (numeroNotaAtualRaw === null || numeroNotaAtualRaw === undefined) ? null : Number(numeroNotaAtualRaw);
      if (numeroNotaNovo !== numeroNotaAtual && await processoTemNfeAtiva(c, id)) {
        throw new Error('PROCESSO_COM_NFE_ATIVA');
      }
      // A DU-E não é campo de recado. Em 10/08/2026 um operador anotou "RESTANTE DA NOTA FISCAL --"
      // aqui e o MIC foi à aduana com a frase impressa sob o rótulo "DUE:", escondendo a DU-E certa
      // que estava no registro_exportacao. O estrago não pára na impressão: o painel conta como
      // "exportado" todo processo com chave_due preenchida, e o checklist marca a etapa como
      // concluída. Barrando na entrada, todo consumidor volta a estar certo de graça.
      // A CHAVE tem formato próprio (26CEF164987944), diferente do NÚMERO (26BR000610445-0).
      // Até 03/09 os dois campos eram um só e esta trava exigia o formato do número — depois de
      // separá-los, ela passou a recusar chave legítima. `ehChaveDue` aceita os dois e continua
      // barrando texto livre, que é o que motivou a trava (incidente de 10/08).
      if (String(b.chave_due ?? '').trim() && !ehChaveDue(b.chave_due)) {
        throw new Error('CHAVE_DUE_INVALIDA');
      }
      // Mesma trava para o NÚMERO da DU-E: formato do Siscomex (26BR000610445-0) ou vazio.
      // O CHECK do banco também barra — aqui a mensagem é legível para o operador.
      const nDue = String(b.numero_due ?? '').trim().toUpperCase();
      if (nDue && !/^[0-9]{2}[A-Z]{2}[0-9]{9}-?[0-9]$/.test(nDue)) {
        throw new Error('NUMERO_DUE_INVALIDO');
      }
      const upd = await c.query(
        `UPDATE processos SET
           data = COALESCE($2, data), cliente_id = COALESCE($3, cliente_id),
           corredor_codigo = $4, modal = $5, regime = $6, incoterm_id = $7, pais_destino_id = $8,
           transportadora_id = $9, veiculo_id = $10, aduana_despacho = $11, aduana_saida = $12,
           numero_nota = $13, registro_exportacao = $14, declaracao_despacho = $15, chave_due = $16,
           mic = $17, crt = $18, numero_fatura = $19,
           percentual_desconto = COALESCE($20,0), valor_desconto = COALESCE($21,0), outras_despesas = COALESCE($22,0),
           observacoes = $23,
           -- COALESCE: cliente que não manda o campo (versão antiga da tela) não zera a escolha.
           modalidade_frete = COALESCE($24, modalidade_frete),
           -- Nº da DU-E (03/09/2026): identificador SEPARADO da chave. O legado Delphi sempre
           -- teve os dois; aqui só havia a chave, e a falta do campo certo empurrou anotação
           -- livre para dentro dela. COALESCE para tela antiga não apagar o valor.
           numero_due = COALESCE($25, numero_due),
           tipo_exportacao = COALESCE($26, tipo_exportacao), atualizado_em = now()
         WHERE id = $1 RETURNING id`,
        [id, b.data || null, b.cliente_id || null, b.corredor_codigo || null, b.modal || null, b.regime || null,
         b.incoterm_id || null, b.pais_destino_id || null, b.transportadora_id || null, b.veiculo_id || null,
         b.aduana_despacho || null, b.aduana_saida || null, b.numero_nota || null, b.registro_exportacao || null,
         b.declaracao_despacho || null, b.chave_due || null, b.mic || null, b.crt || null, b.numero_fatura || null,
         b.percentual_desconto ?? 0, b.valor_desconto ?? 0, b.outras_despesas ?? 0, b.observacoes || null,
         b.modalidade_frete || null,
         b.numero_due === undefined ? null : (String(b.numero_due).trim().toUpperCase() || null),
         tipoNovo]);
      if (!upd.rows.length) throw new Error('NOT_FOUND');
      if (volumes) {
        await c.query(
          `INSERT INTO processo_volumes (processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, atualizado_em)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
           ON CONFLICT (processo_id) DO UPDATE SET
             quantidade=EXCLUDED.quantidade, especie=EXCLUDED.especie, marca=EXCLUDED.marca, numeracao=EXCLUDED.numeracao,
             peso_liquido=EXCLUDED.peso_liquido, peso_bruto=EXCLUDED.peso_bruto, valor=EXCLUDED.valor, frete=EXCLUDED.frete, atualizado_em=now()`,
          // trim() em especie/marca (21/10/2026): evita gravar "REAL METAIS " com espaço
          // sobrando no fim — a ACBr rejeita esse formato na emissão (ver nfe-export-payload.ts).
          [id, volumes.quantidade || null, String(volumes.especie || '').trim() || null, String(volumes.marca || '').trim() || null, volumes.numeracao || null,
           volumes.peso_liquido || null, volumes.peso_bruto || null, volumes.valor || null, volumes.frete || null]);
      }
      await recomputeProcessoTotais(c, id);
    });
    res.json({ success: true, message: 'Processo atualizado.' });
  } catch (e: any) {
    if (e?.message === 'PROCESSO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter o número da nota alterado. Cancele a NF-e antes.' }); return; }
    if (e?.message === 'TIPO_EXPORTACAO_INVALIDO') { res.status(400).json({ success: false, error: 'TIPO_EXPORTACAO_INVALIDO', message: 'Tipo de exportação inválido. Use INDIRETA (CFOP 7501) ou DIRETA (CFOP 7102).' }); return; }
    if (e?.message === 'TIPO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'TIPO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode trocar o tipo de exportação (o CFOP já foi transmitido). Cancele a NF-e antes.' }); return; }
    if (e?.message === 'CHAVE_DUE_INVALIDA') { res.status(400).json({ success: false, error: 'CHAVE_DUE_INVALIDA', message: 'DU-E inválida. O número tem o formato 26BR001424417-7 (ano + BR + 9 dígitos + verificador). Para anotações, use o campo Observações — o que estiver aqui é impresso no MIC e no CRT como número oficial.' }); return; }
    if (e?.message === 'NUMERO_DUE_INVALIDO') { res.status(400).json({ success: false, error: 'NUMERO_DUE_INVALIDO', message: 'Nº da DU-E inválido. O formato do Siscomex é 26BR000610445-0 (ano + BR + 9 dígitos + verificador). Deixe vazio se a DU-E ainda não foi registrada.' }); return; }
    if (e?.message === 'NOT_FOUND') { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    // A-04 residual: unq_processos_numero_nota — numero_nota sobrepõe numero e é o nº que vai à
    // SEFAZ; sem esta tradução o operador levaria 500 cru do Postgres e perderia o formulário.
    if (e?.code === '23505') { res.status(409).json({ success: false, error: 'NUMERO_NOTA_DUPLICADO', message: 'Já existe processo com este Nº da Nota de Exportação. Use outro número.' }); return; }
    next(e);
  }
}

// 06/10/2026 — fila de emissão: atualiza SÓ o nº da nota, sem passar pelo UPDATE completo de
// updateProcesso (que zera corredor/modal/transportadora/DUE/MIC/CRT/fatura/observações de
// quem não os manda no payload — correto para o form da aba Cabeçalho, que sempre envia tudo,
// mas destrutivo se chamado com um objeto parcial {numero_nota} vindo da fila). Mesmas travas:
// bloqueia troca se há NF-e ativa, traduz violação de UNIQUE em mensagem legível.
export async function updateNumeroNota(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const b = req.body as Record<string, any>;
    const numeroNotaNovo: number | null = (b.numero_nota || b.numero_nota === 0) ? Number(b.numero_nota) : null;
    await db.transaction(async (c) => {
      const cur = await c.query(`SELECT numero_nota FROM processos WHERE id=$1`, [id]);
      if (!cur.rows.length) throw new Error('NOT_FOUND');
      const numeroNotaAtualRaw = cur.rows[0].numero_nota;
      const numeroNotaAtual: number | null = (numeroNotaAtualRaw === null || numeroNotaAtualRaw === undefined) ? null : Number(numeroNotaAtualRaw);
      if (numeroNotaNovo !== numeroNotaAtual && await processoTemNfeAtiva(c, id)) {
        throw new Error('PROCESSO_COM_NFE_ATIVA');
      }
      await c.query(`UPDATE processos SET numero_nota = $2, atualizado_em = now() WHERE id = $1`, [id, numeroNotaNovo]);
    });
    res.json({ success: true, message: 'Número da nota atualizado.' });
  } catch (e: any) {
    if (e?.message === 'PROCESSO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter o número da nota alterado. Cancele a NF-e antes.' }); return; }
    if (e?.message === 'NOT_FOUND') { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    if (e?.code === '23505') { res.status(409).json({ success: false, error: 'NUMERO_NOTA_DUPLICADO', message: 'Já existe processo com este Nº da Nota de Exportação. Use outro número.' }); return; }
    next(e);
  }
}

export async function createProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { memorando_id, cliente_id, data, corredor_codigo, modal, regime, tipo_exportacao,
      incoterm_id, moeda_id, pais_destino_id, transportadora_id, aduana_despacho, aduana_saida, observacoes } = req.body as Record<string, any>;
    if (!memorando_id) { res.status(400).json({ success: false, message: 'Processo precisa de um memorando (pai).' }); return; }
    if (!cliente_id) { res.status(400).json({ success: false, message: 'Informe o cliente (importador).' }); return; }
    // Tipo de exportação: o que a tela mandar; se vier vazio, o padrão da empresa
    // (Configurações › NF-e › CFOP: 7102 → DIRETA; qualquer outro → INDIRETA).
    const tipoCriacao: 'INDIRETA' | 'DIRETA' = (tipo_exportacao === 'DIRETA' || tipo_exportacao === 'INDIRETA')
      ? tipo_exportacao
      : ((await db.query(`SELECT cfop_export_padrao FROM config_nfe LIMIT 1`)).rows[0]?.cfop_export_padrao === '7102' ? 'DIRETA' : 'INDIRETA');
    const r = await db.transaction(async (c) => {
      // D-03/A-04 (war game 2026-08-01): MAX+1 sem lock permite dois usuários concorrentes lerem
      // o mesmo número. Advisory lock TRANSACIONAL serializa os concorrentes dentro do mesmo
      // tenant (current_schema() entra na chave — não trava outros tenants); liberado sozinho no
      // commit/rollback. O UNIQUE INDEX unq_processos_numero (db/fix_golive_2026-08-01.sql) é a
      // rede de segurança se mesmo assim colidir (corrida entre instâncias, número digitado à mão).
      await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':processos_numero'))`);

      // ── A-18 RESOLVIDO em 2026-08-03 ────────────────────────────────────────────
      // O nº do processo É o nº da NF-e (regra do domínio). Mas ele saía de MAX+1 e
      // IGNORAVA `numeracao_fiscal`, enquanto a tela de Configurações mostrava
      // "Próximo nº da NF-e" e gravava ali. O operador digitava 17257, o campo salvava,
      // e o processo nascia 1 — número que a empresa já usou anos atrás. Campo que
      // parece funcionar e não funciona é pior que campo ausente.
      //
      // Agora o contador é a ORIGEM e o MAX é PISO DE SEGURANÇA:
      //   numero = GREATEST(contador, MAX+1)
      // Assim (a) o que o usuário configura vale, (b) é impossível colidir com um
      // processo já existente mesmo que alguém configure um número baixo, e
      // (c) sem a linha em numeracao_fiscal o comportamento antigo é preservado.
      const n = await c.query(`
        SELECT GREATEST(
                 COALESCE((SELECT proximo_numero FROM numeracao_fiscal
                            WHERE tipo_documento_codigo = 'NFE_EXPORT'), 0),
                 COALESCE((SELECT MAX(numero) FROM processos), 0) + 1
               )::int AS n`);
      const numero = await foraDasFaixas(c, SERIE_EXPORTACAO, await ambienteAtual(c), n.rows[0].n);

      // O contador nunca RETROCEDE (mesma regra do MIC/CRT): só avança se o número
      // gravado for >= o contador atual.
      await c.query(
        `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
          WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero <= $2`,
        [numero + 1, numero]);

      const ins = await c.query(
        `INSERT INTO processos (memorando_id, numero, data, cliente_id, corredor_codigo, modal, regime, tipo_exportacao, incoterm_id, moeda_id, pais_destino_id, transportadora_id, aduana_despacho, aduana_saida, observacoes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8,'INDIRETA'),$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [memorando_id, numero, data || new Date().toISOString().slice(0, 10), cliente_id, corredor_codigo || null, modal || null, regime || null, tipoCriacao, incoterm_id || null, moeda_id || null, pais_destino_id || null, transportadora_id || null, aduana_despacho || null, aduana_saida || null, observacoes || null]);
      return ins.rows[0];
    });
    res.json({ success: true, data: r });
  } catch (e: any) {
    // D-03/A-04: violação do unq_processos_numero (23505) — corrida residual ou número digitado
    // à mão. Vira erro de negócio (409), não 500 cru.
    if (e?.code === '23505') { res.status(409).json({ success: false, error: 'NUMERO_PROCESSO_DUPLICADO', message: 'Já existe processo com este número. Recarregue para obter o próximo.' }); return; }
    next(e);
  }
}

export async function deleteProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const consumo = await db.query(`SELECT 1 FROM consumo_entrada WHERE item_processo_id IN (SELECT id FROM itens_processo WHERE processo_id=$1) LIMIT 1`, [req.params.id]);
    if (consumo.rows.length) { res.status(400).json({ success: false, message: 'Processo já consumiu estoque — desfaça os vínculos antes.' }); return; }
    await db.query(`DELETE FROM processos WHERE id=$1`, [req.params.id]); // itens_processo via CASCADE
    res.json({ success: true, message: 'Processo excluído.' });
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// DOCUMENTOS EXTERNOS (marcação manual + anexo) — checklist híbrido
// Docs emitidos pelo sistema (NF-e/DU-E) NÃO passam por aqui (status derivado).
// ════════════════════════════════════════════════════════════════════
const AUTO_DOCS = ['NFE_EXPORT', 'DUE']; // marcados automaticamente; não permitir marcação manual

export async function marcarDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const processoId = req.params.id;
    const { tipo_documento_codigo, numero, observacao, arquivo } = req.body as Record<string, any>;
    if (!tipo_documento_codigo) { res.status(400).json({ success: false, message: 'Informe o tipo de documento.' }); return; }
    if (AUTO_DOCS.includes(tipo_documento_codigo)) { res.status(400).json({ success: false, message: 'Este documento é emitido pelo sistema — não é marcação manual.' }); return; }
    // anexo opcional: data URL base64 → bytea
    let arquivoNome: string | null = null, arquivoMime: string | null = null, arquivoBuf: Buffer | null = null;
    if (arquivo && arquivo.dados) {
      const m = String(arquivo.dados).match(/^data:([^;]+);base64,(.+)$/);
      if (!m) { res.status(400).json({ success: false, message: 'Anexo precisa ser um data URL base64.' }); return; }
      arquivoMime = m[1]; arquivoBuf = Buffer.from(m[2], 'base64'); arquivoNome = arquivo.nome || 'documento';
    }
    const userId = (req as any).user?.userId || null;
    // se não veio anexo novo, preserva o existente (COALESCE no UPDATE)
    const r = await db.query(
      `INSERT INTO processo_documentos (processo_id, tipo_documento_codigo, numero, observacao, arquivo_nome, arquivo_mime, arquivo_dados, marcado_por, marcado_em)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())
       ON CONFLICT (processo_id, tipo_documento_codigo) DO UPDATE SET
         numero = EXCLUDED.numero, observacao = EXCLUDED.observacao,
         arquivo_nome = COALESCE(EXCLUDED.arquivo_nome, processo_documentos.arquivo_nome),
         arquivo_mime = COALESCE(EXCLUDED.arquivo_mime, processo_documentos.arquivo_mime),
         arquivo_dados = COALESCE(EXCLUDED.arquivo_dados, processo_documentos.arquivo_dados),
         marcado_por = EXCLUDED.marcado_por, marcado_em = now()
       RETURNING id`,
      [processoId, tipo_documento_codigo, numero || null, observacao || null, arquivoNome, arquivoMime, arquivoBuf, userId]);
    res.json({ success: true, data: { id: r.rows[0].id }, message: 'Documento marcado como pronto.' });
  } catch (e) { next(e); }
}

export async function desmarcarDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    await db.query(`DELETE FROM processo_documentos WHERE processo_id=$1 AND tipo_documento_codigo=$2`, [req.params.id, req.params.codigo]);
    res.json({ success: true, message: 'Marcação removida.' });
  } catch (e) { next(e); }
}

export async function downloadDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const r = await db.query(
      `SELECT arquivo_nome, arquivo_mime, arquivo_dados FROM processo_documentos WHERE processo_id=$1 AND tipo_documento_codigo=$2`,
      [req.params.id, req.params.codigo]);
    const row = r.rows[0];
    if (!row || !row.arquivo_dados) { res.status(404).json({ success: false, message: 'Sem anexo.' }); return; }
    res.setHeader('Content-Type', row.arquivo_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${(row.arquivo_nome || 'documento').replace(/"/g, '')}"`);
    res.send(row.arquivo_dados);
  } catch (e) { next(e); }
}

// ════════════════════════════════════════════════════════════════════
// ITENS DO PROCESSO via ESTOQUE (consumo_entrada origem EXPORT)
// O operador escolhe itens de notas de entrada (compras) por kg/un → vira
// item do processo com VALOR DE VENDA (custo + margem) e baixa o saldo.
// v_saldo_entrada é a fonte de verdade do saldo.
// ════════════════════════════════════════════════════════════════════
async function recomputeProcessoTotais(c: any, processoId: string): Promise<void> {
  // D-01/A-02: total_nota = produtos − desconto + outras despesas. FÓRMULA ÚNICA, a mesma do
  // payload em nfe-export-payload.ts — a trava anti-divergência compara os dois e recusa emitir
  // se discordarem, então mexer aqui sem mexer lá (ou vice-versa) trava a emissão.
  //
  // ⚠️ O FRETE SAIU DA CONTA (03/09/2026, decisão do dono). O valor da aba Volumes é dado
  // LOGÍSTICO, para o campo 28 do MIC — não compõe o valor da nota de exportação. Antes ele
  // entrava aqui E no vNF; agora não entra em nenhum dos dois, e os totais seguem batendo.
  await c.query(
    `UPDATE processos SET
        total_produtos = (SELECT COALESCE(SUM(valor_total),0) FROM itens_processo WHERE processo_id=$1),
        total_nota     = (SELECT COALESCE(SUM(valor_total),0) FROM itens_processo WHERE processo_id=$1)
                          - COALESCE(valor_desconto,0) + COALESCE(outras_despesas,0),
        atualizado_em  = now()
      WHERE id=$1`, [processoId]);
}

// D-02/A-01 (war-game pré-go-live 2026-07-29): uma vez existindo NF-e de EXPORTAÇÃO ativa
// (AUTORIZADA ou PROCESSANDO) para o processo, o consumo de estoque (itens_processo/
// consumo_entrada) não pode mais ser alterado — a FK consumo_entrada.item_processo_id é
// ON DELETE CASCADE e devolveria a mercadoria ao estoque, permitindo vinculá-la a outro
// processo e exportar a mesma remessa do fabricante duas vezes. Mesmo predicado do índice
// único parcial idx_nfes_saida_processo_ativo (fix_revisao_2026-07-19.sql:12-14) e o mesmo já
// usado em emitirNfe (:615) — aceita o client da transação (c) para ser chamado dentro de
// db.transaction, mas também aceita o `db` normal (mesma assinatura de .query).
async function processoTemNfeAtiva(c: any, processoId: string): Promise<boolean> {
  const r = await c.query(
    `SELECT 1 FROM nfes_saida WHERE processo_id=$1 AND tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO') LIMIT 1`,
    [processoId]);
  return r.rows.length > 0;
}

// Núcleo do vínculo (reusado por vincularItens e importarXmlNoProcesso): valida saldo,
// ordena pela sequência do XML, cria itens_processo (valor de VENDA) + consumo_entrada.
// `valor_unitario_venda` (opcional, 23/10/2026): preço de venda DIGITADO por unidade comercial.
// Existe para a exportação DIRETA (7102), onde o preço é negociado (ex.: trator usado a
// R$ 61.500) e não "custo × margem". Quando ausente, vale o de sempre (valor de venda da nota).
async function vincularCore(c: any, processoId: string, itens: { nota_entrada_item_id: string; quantidade: number; valor_unitario_venda?: number | null }[]): Promise<number> {
  const seqR = await c.query(`SELECT COALESCE(MAX(sequencia),0) AS s FROM itens_processo WHERE processo_id=$1`, [processoId]);
  let seq = Number(seqR.rows[0].s);
  const ids = itens.map((i) => i.nota_entrada_item_id);
  const ord = await c.query(`SELECT id, numero_item FROM notas_entrada_itens WHERE id = ANY($1)`, [ids]);
  const nitemById: Record<string, number> = Object.fromEntries(ord.rows.map((r: any) => [r.id, Number(r.numero_item) || 0]));
  const ordenados = [...itens].sort((a, b) => (nitemById[a.nota_entrada_item_id] || 0) - (nitemById[b.nota_entrada_item_id] || 0));
  let n = 0;
  // Venda DIRETA (7102): o item é MERCADORIA ADQUIRIDA de terceiros. Se a nota de entrada é uma
  // remessa com fim específico de exportação (5501/5502/6501/6502 — a "prova" do fornecedor),
  // emitir 7102 em cima dela rompe essa prova (23/10/2026). Barra ANTES de qualquer escrita.
  // O caminho inverso (7501 sobre nota comum) segue só avisando, como sempre.
  const tipoProc = (await c.query(`SELECT tipo_exportacao FROM processos WHERE id = $1`, [processoId])).rows[0]?.tipo_exportacao;
  for (const it of ordenados) {
    const q = Number(it.quantidade);
    if (!(q > 0)) continue;
    // F3: serializa o consumo concorrente do MESMO item — lock da linha de estoque até o commit.
    // Sem isto, dois vínculos paralelos leem o mesmo saldo (MVCC) e ambos passam → saldo negativo.
    await c.query(`SELECT 1 FROM notas_entrada_itens WHERE id=$1 FOR UPDATE`, [it.nota_entrada_item_id]);
    const sal = await c.query(`
      SELECT v.qtd_em_estoque, nei.descricao, nei.ncm, nei.unidade, nei.codigo_fornecedor, nei.produto_id, nei.numero_item AS nitem, nei.cfop AS cfop_entrada,
             nei.quantidade AS quantidade_comprada, nei.unidade_trib, nei.quantidade_trib AS quantidade_trib_comprada,
             COALESCE(nei.valor_venda_unitario, nei.valor_unitario, 0) AS vvu
      FROM v_saldo_entrada v JOIN notas_entrada_itens nei ON nei.id = v.nota_entrada_item_id
      WHERE v.nota_entrada_item_id = $1`, [it.nota_entrada_item_id]);
    if (!sal.rows.length) throw new Error('Item de estoque inexistente.');
    const row = sal.rows[0];
    if (tipoProc === 'DIRETA' && ['5501', '5502', '6501', '6502'].includes(String(row.cfop_entrada || '').trim())) {
      throw new Error(`Venda DIRETA (7102) não pode usar o item "${row.descricao || ''}": a nota de entrada é remessa com fim específico de exportação (CFOP ${row.cfop_entrada}). Use um processo de exportação INDIRETA (7501) para esse item.`);
    }
    if (q > Number(row.qtd_em_estoque) + 1e-9) throw new Error(`Quantidade (${q}) acima do saldo (${row.qtd_em_estoque}) do item "${row.descricao || ''}".`);
    seq++;
    const precoDigitado = Number(it.valor_unitario_venda);
    const vvu = (it.valor_unitario_venda != null && precoDigitado > 0) ? precoDigitado : Number(row.vvu);
    const valorTotal = Number((q * vvu).toFixed(2));
    // UAT 2026-08-01: propaga a DUALIDADE uCom/uTrib da nota de entrada em vez de copiar a
    // comercial (bug que fazia a NF-e de exportação sair "520 PEC / 520 PEC" quando deveria ser
    // "520 PEC / 25.376 KG"). quantidade_trib é RATEADA pela fração vinculada deste vínculo
    // (exportação parcial baixa proporcionalmente) — fallback = q quando a nota não tem uTrib
    // (legado, sem regressão). Guarda contra divisão por zero em ambos os pontos.
    const qtdComprada = Number(row.quantidade_comprada) || 0;
    const qtdTribComprada = row.quantidade_trib_comprada != null ? Number(row.quantidade_trib_comprada) : null;
    const quantidadeTrib = (qtdTribComprada && qtdComprada > 0)
      ? Number((qtdTribComprada * (q / qtdComprada)).toFixed(4))
      : q;
    const unidadeTributaria = row.unidade_trib || row.unidade;
    // preço unitário tributável = valor total / quantidade tributável (confere com o DANFE do
    // legado: 2.167,448 / 34,14 = 63,487); sem quantidade_trib útil, cai para o unitário comercial.
    const precoUnitarioTrib = quantidadeTrib > 0 ? Number((valorTotal / quantidadeTrib).toFixed(6)) : vvu;
    // peso_liquido = quantidade_trib SOMENTE quando a unidade tributável é KG (o peso real do
    // item, achado do UAT — antes ficava sempre NULL). peso_bruto: não há peso bruto por item no
    // XML (só no grupo <vol>, nível de nota) — não inventar rateio; fica NULL.
    const pesoLiquido = /^kg$/i.test(String(unidadeTributaria || '').trim()) ? quantidadeTrib : null;
    const ins = await c.query(
      `INSERT INTO itens_processo (processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [processoId, row.produto_id || null, seq, row.nitem || null, row.codigo_fornecedor || '', row.descricao || null, row.ncm || null, q, row.unidade || null, vvu, valorTotal, unidadeTributaria || null, quantidadeTrib, precoUnitarioTrib, pesoLiquido, null]);
    await c.query(
      `INSERT INTO consumo_entrada (origem, nota_entrada_item_id, item_processo_id, quantidade) VALUES ('EXPORT',$1,$2,$3)`,
      [it.nota_entrada_item_id, ins.rows[0].id, q]);
    n++;
  }
  return n;
}

export async function listEstoqueDisponivel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const todos = String(req.query.todos || '') === '1';
    const meta = await db.query(`SELECT m.fornecedor_id FROM processos p JOIN memorandos m ON m.id = p.memorando_id WHERE p.id=$1`, [id]);
    if (!meta.rows.length) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const params: any[] = [];
    let filtroForn = '';
    if (!todos && meta.rows[0].fornecedor_id) { params.push(meta.rows[0].fornecedor_id); filtroForn = ` AND ne.fornecedor_id = $1`; }
    const r = await db.query(`
      SELECT v.nota_entrada_item_id, v.qtd_comprada, v.qtd_em_estoque,
             nei.descricao, nei.ncm, nei.unidade, nei.codigo_fornecedor,
             COALESCE(nei.valor_venda_unitario, nei.valor_unitario, 0) AS valor_venda_unitario,
             ne.numero AS nota_numero, ne.data_emissao, ne.percentual_acrescimo, f.nome AS fornecedor_nome
      FROM v_saldo_entrada v
      JOIN notas_entrada_itens nei ON nei.id = v.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
      WHERE v.qtd_em_estoque > 0 ${filtroForn}
      ORDER BY ne.data_emissao DESC NULLS LAST, ne.numero`, params);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

// UAT 2026-08-01: o modal de Novo Memorando escolhe o fornecedor só pelo nome — com filiais
// homônimas (Saint-Gobain) e razões sociais parecidas (RORATTO x RORATTO), o operador erra o
// CNPJ e o memorando nasce com estoque vazio (listEstoqueDisponivel filtra por fornecedor_id) e
// nada avisa. Este endpoint dá ao front o saldo por fornecedor para anotar o <option> e emitir
// um aviso — SOMENTE LEITURA, não altera o filtro de listEstoqueDisponivel nem bloqueia nada.
export async function listFornecedoresSaldo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const r = await db.query(`
      SELECT ne.fornecedor_id, COUNT(*)::int AS itens, COALESCE(SUM(v.qtd_em_estoque),0) AS qtd_disponivel
      FROM v_saldo_entrada v
      JOIN notas_entrada_itens nei ON nei.id = v.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE v.qtd_em_estoque > 0
      GROUP BY ne.fornecedor_id`);
    const data = r.rows.map((row: any) => ({ fornecedor_id: row.fornecedor_id, itens: Number(row.itens) || 0, qtd_disponivel: num(row.qtd_disponivel) }));
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

// Preço de venda digitado (23/10/2026): só em processo DIRETA (7102) — na indireta o preço continua
// vindo do valor de venda da nota (custo × margem), como a Colorado e a Cosmos sempre usaram.
// Devolve a mensagem de erro (400) ou null se estiver tudo certo.
async function erroPrecoDigitado(db: any, processoId: string, itens: any[]): Promise<string | null> {
  const comPreco = itens.filter((i) => i && i.valor_unitario_venda !== undefined && i.valor_unitario_venda !== null && i.valor_unitario_venda !== '');
  if (!comPreco.length) return null;
  if (comPreco.some((i) => !(Number(i.valor_unitario_venda) > 0) || !Number.isFinite(Number(i.valor_unitario_venda)))) {
    return 'Preço de venda inválido — informe um valor maior que zero.';
  }
  const t = (await db.query(`SELECT tipo_exportacao FROM processos WHERE id = $1`, [processoId])).rows[0]?.tipo_exportacao;
  if (t !== 'DIRETA') return 'Preço de venda digitado só vale em processo de exportação DIRETA (7102). Na indireta o preço vem da nota (custo × margem).';
  return null;
}

export async function vincularItens(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const itens = (req.body?.itens || []) as { nota_entrada_item_id: string; quantidade: number; valor_unitario_venda?: number | null }[];
    if (!Array.isArray(itens) || !itens.length) { res.status(400).json({ success: false, message: 'Selecione ao menos um item do estoque.' }); return; }
    const erroPreco = await erroPrecoDigitado(db, id, itens);
    if (erroPreco) { res.status(400).json({ success: false, message: erroPreco }); return; }
    const criados = await db.transaction(async (c) => {
      // D-02/A-01: nada de escrita antes desta checagem.
      if (await processoTemNfeAtiva(c, id)) throw new Error('PROCESSO_COM_NFE_ATIVA');
      const n = await vincularCore(c, id, itens);
      await recomputeProcessoTotais(c, id);
      return n;
    });
    res.json({ success: true, message: `${criados} item(ns) vinculado(s) ao processo.` });
  } catch (e: any) {
    if (e?.message === 'PROCESSO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.' }); return; }
    if (e?.message && /saldo|inexistente|fim espec/i.test(e.message)) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

// "Puxar XML" direto no processo (atalho da v1): importa a nota pro estoque
// (idempotente, com margem) e VINCULA só os itens marcados, com qtd ajustável
// (exportação parcial). O resto fica no estoque.
export async function importarXmlNoProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const { xml, percentual_acrescimo, itens } = req.body as Record<string, any>;
    if (!xml || typeof xml !== 'string') { res.status(400).json({ success: false, message: 'Envie o conteúdo do XML.' }); return; }
    if (!Array.isArray(itens) || !itens.length) { res.status(400).json({ success: false, message: 'Selecione ao menos um item para exportar.' }); return; }
    // Margem obrigatória (decisão do dono, UAT 05/08/2026). O operador importou 10 notas com
    // o campo zerado sem perceber — sem margem, o valor de venda sai igual ao de compra e a
    // NF-e de exportação vai com preço errado. Validado no SERVIDOR, não só na tela.
    // Exceção (23/10/2026): se TODOS os itens marcados trazem o preço de venda digitado (7102), a
    // margem não é necessária — o preço não vem de custo × margem. Qualquer item sem preço
    // digitado mantém a regra de sempre.
    const erroPreco = await erroPrecoDigitado(db, id, itens);
    if (erroPreco) { res.status(400).json({ success: false, message: erroPreco }); return; }
    const todosComPreco = (itens as any[]).filter((i) => Number(i.quantidade) > 0).every((i) => Number(i.valor_unitario_venda) > 0);
    if (!(Number(percentual_acrescimo) > 0) && !todosComPreco) {
      res.status(400).json({ success: false, error: 'MARGEM_OBRIGATORIA',
        message: 'Informe o (%) de margem antes de importar — sem ele o valor de venda sai igual ao de compra.' });
      return;
    }
    // D-02/A-01: checagem ANTES de qualquer escrita — inclusive antes do importarNFe (passo 1),
    // que já grava a nota no estoque do tenant.
    if (await processoTemNfeAtiva(db, id)) {
      res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.' });
      return;
    }
    // UAT 2026-08-01/T1: a checagem de destinatário mora DENTRO de importarNFe (compras.controller),
    // que é a função compartilhada pelos 4 caminhos de entrada (upload avulso, distribuição SEFAZ,
    // consulta por chave e este). Ela lança antes de qualquer escrita; o catch abaixo devolve 400.
    // T2/T3 são só aviso e aparecem no preview (POST /compras/preview).
    // 1) garante a nota no estoque (importarNFe é idempotente; cria conta a pagar + margem)
    let imp: any;
    try { imp = await importarNFe(db, xml, { origem: 'MANUAL', percentual_acrescimo }); }
    catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'Falha ao importar o XML.' }); return; }
    // 2) mapeia numero_item (XML) -> id do item da nota
    const neis = await db.query(`SELECT id, numero_item FROM notas_entrada_itens WHERE nota_entrada_id = $1`, [imp.id]);
    const byNum: Record<number, string> = Object.fromEntries(neis.rows.map((r: any) => [Number(r.numero_item), r.id]));
    const sel = (itens as any[])
      .filter((it) => Number(it.quantidade) > 0 && byNum[Number(it.numero_item)])
      .map((it) => ({ nota_entrada_item_id: byNum[Number(it.numero_item)], quantidade: Number(it.quantidade),
        valor_unitario_venda: Number(it.valor_unitario_venda) > 0 ? Number(it.valor_unitario_venda) : null }));
    if (!sel.length) { res.status(400).json({ success: false, message: 'Nenhum item válido selecionado.' }); return; }
    // 3) vincula (valida saldo dentro do core) + recalcula
    const criados = await db.transaction(async (c) => {
      const n = await vincularCore(c, id, sel);
      await recomputeProcessoTotais(c, id);
      return n;
    });
    // O aviso de margem divergente sobe para a tela: a importação vale, mas o operador precisa
    // saber que o % dele NÃO foi aplicado (a nota já tinha outra margem).
    const base = imp.duplicada
      ? (imp.margem_aplicada ? `Nota já no estoque · margem de ${imp.margem_aplicada}% aplicada` : 'Nota já no estoque')
      : 'Nota importada ao estoque';
    res.json({ success: true, message: `${base} · ${criados} item(ns) vinculado(s).`, aviso: imp.aviso || null });
  } catch (e: any) {
    if (e?.message && /saldo|inexistente|fim espec/i.test(e.message)) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

// Detalhe do item (filho "detitemexp" = consumo_entrada): de quais NF-es de
// entrada (chave) o item veio, com quantidade e seq.
export async function getItemOrigem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { itemId } = req.params;
    const r = await db.query(`
      SELECT ce.id, ce.quantidade, nei.numero_item AS seq, nei.descricao, nei.quantidade AS qtd_comprada,
             ne.numero AS nota_numero, ne.chave, ne.data_emissao, f.nome AS fornecedor_nome,
             vs.qtd_em_estoque AS saldo,
             -- Tributável do item de ENTRADA (referência/origem — ver comentário abaixo).
             nei.id AS nota_entrada_item_id, nei.unidade, nei.unidade_trib,
             nei.quantidade_trib AS nota_quantidade_trib, nei.quantidade_trib_xml,
             nei.trib_ajustada_em AS nota_trib_ajustada_em, nei.trib_ajustada_por AS nota_trib_ajustada_por,
             -- 08/09/2026: quantidade_trib do ITENS_PROCESSO é o valor que REALMENTE alimenta a
             -- NF-e de exportação e o chaveamento — pode ter sido corrigido individualmente
             -- neste processo (updateQuantidadeTribProcesso), divergindo do rateio da nota.
             ip.quantidade_trib, ip.quantidade_trib_original,
             ip.trib_ajustada_em, ip.trib_ajustada_por, ip.trib_ajuste_motivo
      FROM consumo_entrada ce
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      JOIN itens_processo ip ON ip.id = ce.item_processo_id
      LEFT JOIN v_saldo_entrada vs ON vs.nota_entrada_item_id = ce.nota_entrada_item_id
      LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
      WHERE ce.item_processo_id = $1 AND ce.origem = 'EXPORT'
      ORDER BY ne.data_emissao NULLS LAST, ne.numero`, [itemId]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/**
 * PUT /api/processos/itens-entrada/:neiId/quantidade-trib — corrige a quantidade TRIBUTÁVEL de
 * um item da nota de ENTRADA quando o fornecedor errou no XML.
 *
 * Caso que originou (07/08/2026, pedido do gerente da Colorado): a nota 69825 veio com
 * `quantidade = 16.128 KG` e `quantidade_trib = 16.934,4 KG`. Mesma unidade, valores diferentes —
 * quando uCom e uTrib são a mesma unidade, os dois têm de ser iguais. Erro do emitente.
 *
 * O QUE ESTA ROTINA NÃO FAZ: não toca no XML da nota de entrada, que é preservado como recebido
 * (CLAUDE.md §4). Ela corrige a leitura do sistema e **registra o rastro** — original, novo, quem
 * e quando —, porque o `quantidade_trib` alimenta a NF-e de exportação e o CHAVEAMENTO, que é a
 * prova de fim específico apresentada à SEFAZ. Divergência entre banco e XML sem explicação é o
 * tipo de coisa que só aparece na fiscalização.
 *
 * A TRAVA: item já consumido por processo com NF-e AUTORIZADA ou PROCESSANDO não pode ser
 * corrigido. A nota emitida é um snapshot congelado; mudar a entrada depois faria o chaveamento
 * mostrar um número diferente do que foi transmitido — exatamente a divergência que ele existe
 * para negar. Nesse caso o caminho é cancelar a NF-e e reemitir, como já vale para item e
 * quantidade (mesma regra de `updateConsumo`).
 */
export async function updateQuantidadeTrib(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { neiId } = req.params;
    const { quantidade_trib, unidade_trib, motivo } = req.body as Record<string, any>;
    const nova = Number(quantidade_trib);
    if (!Number.isFinite(nova) || nova <= 0) {
      res.status(400).json({ success: false, message: 'Informe uma quantidade tributável maior que zero.' });
      return;
    }
    const item = (await db.query(
      `SELECT id, quantidade, unidade, quantidade_trib, unidade_trib, quantidade_trib_xml, descricao,
              nota_entrada_id, numero_item
         FROM notas_entrada_itens WHERE id = $1`, [neiId])).rows[0];
    if (!item) { res.status(404).json({ success: false, message: 'Item da nota de entrada não encontrado.' }); return; }

    // ── SEM TRAVA DE XML (removida em 08/09/2026, o mesmo dia em que entrou) ───────────────
    // A versão anterior recusava a correção quando o XML trazia qCom = qTrib, exigindo
    // confirmação explícita. Premissa errada: presumia que "XML sem divergência" só podia
    // significar erro do fornecedor. Mas a Cosmos ajusta manualmente por rotina — o produto
    // tem uma conversão real (ex.: M2 nominal de caixa × M2 útil) que o XML do fornecedor não
    // declara, porque ele nem diferencia os dois campos. Quem decide isso é quem conhece o
    // produto, não uma regex comparando dois números do XML. A auditoria fica em
    // `GET /processos/auditoria/trib-ajustada` (lista os ajustes para revisão humana), que é
    // onde esse tipo de decisão deve ser vigiado — não numa trava que bloqueia quem sabe o
    // que faz e deixa passar quem não sabe (a Isabel sabia exatamente o fator: 0,8 e 6/7,
    // exatos nos dois casos — não foi engano).

    // ── SEM TRAVA DE "NF-e JÁ AUTORIZADA" (removida em 08/09/2026) ──────────────────────────
    // Existia uma trava aqui que bloqueava a correção quando o item já tinha sido exportado
    // numa NF-e AUTORIZADA/PROCESSANDO — pensada para não deixar o chaveamento divergir da nota
    // transmitida "sem avisar". Mas isso trancava justamente o caso real que motivou esta rota:
    // um erro só é PERCEBIDO tarde (no lançamento da DU-E no Fazcomex), quando a NF-e já está
    // autorizada há dias — exigir cancelamento da NF-e para corrigir um campo de auditoria
    // interna é fora de proporção. O `payload` da NF-e é snapshot imutável e não é tocado por
    // este UPDATE de qualquer forma (regra 4 do projeto) — corrigir aqui não reescreve o que foi
    // transmitido à SEFAZ, só a base interna (relatórios, próximas telas, próximo chaveamento).
    // Quando há NF-e ativa consumindo o item, a resposta carrega `nfes_ativas` com o que cada
    // uma transmitiu, para o frontend avisar explicitamente do descompasso.
    const nfesAtivas = (await db.query(`
      SELECT p.numero AS processo, n.numero AS nfe, n.status
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id
        JOIN processos p ON p.id = ip.processo_id
        JOIN nfes_saida n ON n.processo_id = p.id
       WHERE ce.nota_entrada_item_id = $1
         AND n.tipo = 'EXPORTACAO' AND n.status IN ('AUTORIZADA', 'PROCESSANDO')`, [neiId])).rows;

    // Valor igual ao atual = não carimba o rastro. Sem isso, salvar a tela sem mexer no campo
    // marcaria o item como "corrigido manualmente" e criaria registro de um ajuste que não
    // houve — rastro falso acusa divergência com o XML onde não existe.
    //
    // 🔴 MAS NÃO SAI DA ROTINA. A primeira versão devolvia "nada a alterar" e ia embora, e isso
    // escondeu o bug real: o gerente já havia corrigido a NOTA, e o que continuava errado era o
    // ITEM DO PROCESSO (congelado no vínculo). O `return` antecipado impedia justamente o
    // reparo. Agora a propagação roda SEMPRE — a rota fica idempotente e conserta o derivado
    // mesmo quando a fonte já estava certa.
    const semMudanca = Math.abs(Number(item.quantidade_trib || 0) - nova) < 1e-9
      && (!unidade_trib || unidade_trib === item.unidade_trib);

    const usuario = (req as any).user?.nome || (req as any).user?.username || 'sistema';
    const out = await db.transaction(async (c) => {
      const r = semMudanca
        ? await c.query(
            `SELECT quantidade, unidade, quantidade_trib, unidade_trib, quantidade_trib_xml
               FROM notas_entrada_itens WHERE id = $1`, [neiId])
        : await c.query(`
            UPDATE notas_entrada_itens
               SET quantidade_trib = $1,
                   unidade_trib = COALESCE($2, unidade_trib),
                   -- guarda o valor do XML só na PRIMEIRA correção: uma segunda correção não pode
                   -- apagar o original, senão o rastro passa a apontar para outro ajuste manual.
                   quantidade_trib_xml = COALESCE(quantidade_trib_xml, quantidade_trib),
                   trib_ajustada_em = now(), trib_ajustada_por = $3, trib_ajuste_motivo = $4
             WHERE id = $5
             RETURNING quantidade, unidade, quantidade_trib, unidade_trib, quantidade_trib_xml`,
            [nova, unidade_trib || null, usuario, String(motivo || '').trim() || null, neiId]);

      // ── PROPAGAÇÃO (07/08/2026) ────────────────────────────────────────────────────────
      // 🔴 A primeira versão desta rota corrigia SÓ a nota de entrada, e o gerente viu a prévia
      // da NF-e continuar com o valor errado. Motivo: `itens_processo.quantidade_trib` é
      // CONGELADO no momento do vínculo (`vincularCore` rateia a tributável pela fração
      // vinculada) — e é ele, não a nota, que alimenta a prévia, o DANFE e o XML transmitido.
      // Corrigir a fonte sem recalcular o derivado é conserto que não conserta.
      //
      // O rateio aqui repete o de `vincularCore`, na mesma ordem: tributável proporcional à
      // quantidade consumida, preço unitário tributável = valor total ÷ tributável, e peso
      // líquido = tributável quando a unidade tributável é KG.
      //
      // 🔴 08/09/2026 — NÃO sobrescreve processo já corrigido individualmente. Bug real da
      // Cosmos: um item consumido por 2 processos, corrigido com fator 0,8 na nota, foi
      // propagado IGUALMENTE para os dois — mas só um dos processos tinha o problema do
      // fornecedor. O rateio proporcional assume "mesmo fator em todo processo", que é
      // coincidência, não regra. `ip.quantidade_trib_original IS NULL` = este processo nunca
      // foi corrigido diretamente (ver `updateQuantidadeTribProcesso`) — só esses recebem o
      // valor propagado da nota; quem já tem correção própria por processo fica intocado.
      const itens = await c.query(`
        UPDATE itens_processo ip
           SET quantidade_trib = calc.qtd_trib,
               unidade_tributaria = calc.unid_trib,
               preco_unitario_trib = CASE WHEN calc.qtd_trib > 0
                                          THEN ROUND(ip.valor_total / calc.qtd_trib, 6)
                                          ELSE ip.valor_unitario END,
               peso_liquido = CASE WHEN calc.unid_trib ILIKE 'kg' THEN calc.qtd_trib ELSE ip.peso_liquido END
          FROM (
            SELECT ce.item_processo_id,
                   ROUND($1::numeric * (SUM(ce.quantidade) / NULLIF(nei.quantidade, 0)), 4) AS qtd_trib,
                   COALESCE(nei.unidade_trib, nei.unidade) AS unid_trib
              FROM consumo_entrada ce
              JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
             WHERE ce.nota_entrada_item_id = $2 AND ce.origem = 'EXPORT'
             GROUP BY ce.item_processo_id, nei.quantidade, nei.unidade_trib, nei.unidade
          ) calc
         WHERE ip.id = calc.item_processo_id AND ip.quantidade_trib_original IS NULL
        RETURNING ip.processo_id, ip.quantidade_trib`, [nova, neiId]);

      // Peso do processo é derivado do peso líquido dos itens — recalcular após mexer nele.
      for (const pid of [...new Set(itens.rows.map((x: any) => x.processo_id))]) {
        await recomputeProcessoTotais(c, pid as string);
      }
      return { item: r.rows[0], itensAtualizados: itens.rows.length };
    });

    const avisoNfe = nfesAtivas.length
      ? ` ⚠ ${nfesAtivas.length} NF-e(s) já transmitida(s) à SEFAZ com este item (${nfesAtivas.map((n: any) => `NF-e ${n.nfe}/proc. ${n.processo} — ${n.status}`).join('; ')}) NÃO são alteradas — o XML já autorizado continua com o valor antigo. Esta correção vale para o registro interno e a partir da próxima exportação.`
      : '';
    res.json({
      success: true, data: out.item, nfes_ativas: nfesAtivas,
      message: (out.itensAtualizados
        ? `Quantidade tributável corrigida e propagada para ${out.itensAtualizados} item(ns) de processo. O XML original da nota foi preservado.`
        : 'Quantidade tributável corrigida. O XML original da nota foi preservado.') + avisoNfe,
    });
  } catch (e) { next(e); }
}

/**
 * PUT /processos/:id/itens/:itemId/quantidade-trib — corrige a quantidade TRIBUTÁVEL de UM item
 * de PROCESSO específico, sem afetar outros processos que consomem a mesma nota de entrada.
 *
 * ── POR QUE ISTO EXISTE (08/09/2026) ─────────────────────────────────────────────────────────
 * `updateQuantidadeTrib` corrige a NOTA e propaga por RATEIO PROPORCIONAL para todos os
 * processos que a consomem. Bug real (Cosmos, item NE 4018 MI / nota 49442, relatado pelo
 * Amarildo): esse item foi consumido pelos processos 18020 e 18021; a correção de fator 0,8
 * feita na nota foi propagada IGUALMENTE para os dois, mas só um deles deveria ter esse fator —
 * o outro devia manter comercial = tributável. O rateio proporcional assume "mesmo fator em todo
 * processo que consome a nota", que é coincidência, não regra: cada processo pode legitimamente
 * ter sua própria quantidade tributável correta.
 *
 * Esta rota grava DIRETO em `itens_processo.quantidade_trib`, com o mesmo padrão de rastro que a
 * nota já tem (`quantidade_trib_original` guardado só na 1ª correção via COALESCE,
 * `trib_ajustada_em/_por/_motivo`). A partir daqui, a propagação da nota IGNORA este processo
 * (`WHERE ip.quantidade_trib_original IS NULL` em updateQuantidadeTrib) — o valor por processo
 * vira definitivo até alguém corrigi-lo de novo, aqui mesmo.
 *
 * Editável mesmo com NF-e AUTORIZADA/PROCESSANDO pelo mesmo motivo de updateQuantidadeTrib: o
 * erro só é percebido tarde (lançamento da DU-E no Fazcomex), e o payload da NF-e já transmitido
 * é snapshot imutável — este UPDATE não o altera, só a leitura interna. Resposta carrega
 * `nfe_ativa` quando há descompasso, para o frontend avisar.
 */
export async function updateQuantidadeTribProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id, itemId } = req.params;
    const { quantidade_trib, motivo } = req.body as Record<string, any>;
    const nova = Number(quantidade_trib);
    if (!Number.isFinite(nova) || nova <= 0) {
      res.status(400).json({ success: false, message: 'Informe uma quantidade tributável maior que zero.' });
      return;
    }
    // 01/12/2026 (Aquidaban, rejeição 817 "unidade tributável incompatível com o NCM"): a UNIDADE tributável também
    // precisa ser editável — o XML do fornecedor traz PC e a NCM 9403.91.00 exige KG, mas só a quantidade era editável.
    // Opcional: sem `unidade_tributaria` nada muda além da quantidade (comportamento antigo).
    const unidadeNova = req.body?.unidade_tributaria == null || String(req.body.unidade_tributaria).trim() === ''
      ? null : String(req.body.unidade_tributaria).trim().toUpperCase();
    if (unidadeNova && !/^[A-Z0-9]{1,6}$/.test(unidadeNova)) {
      res.status(400).json({ success: false, message: 'Unidade tributável inválida (até 6 letras/números, ex.: KG, UN, M2).' });
      return;
    }
    const item = (await db.query(
      `SELECT id, quantidade, unidade, quantidade_trib, unidade_tributaria, valor_total
         FROM itens_processo WHERE id = $1 AND processo_id = $2`, [itemId, id])).rows[0];
    if (!item) { res.status(404).json({ success: false, message: 'Item do processo não encontrado.' }); return; }

    const nfeAtiva = (await db.query(`
      SELECT n.numero, n.status FROM nfes_saida n
       WHERE n.processo_id = $1 AND n.tipo = 'EXPORTACAO' AND n.status IN ('AUTORIZADA', 'PROCESSANDO')
       LIMIT 1`, [id])).rows[0];

    const usuario = (req as any).user?.nome || (req as any).user?.username || 'sistema';
    const out = await db.transaction(async (c) => {
      const r = await c.query(`
        UPDATE itens_processo
           SET quantidade_trib = $1::numeric,
               quantidade_trib_original = COALESCE(quantidade_trib_original, quantidade_trib),
               preco_unitario_trib = CASE WHEN $1::numeric > 0 THEN ROUND(valor_total / $1::numeric, 6) ELSE valor_unitario END,
               peso_liquido = CASE WHEN COALESCE($5::text, unidade_tributaria) ILIKE 'kg' THEN $1::numeric ELSE peso_liquido END,
               unidade_tributaria = COALESCE($5::text, unidade_tributaria),
               trib_ajustada_em = now(), trib_ajustada_por = $2, trib_ajuste_motivo = $3
         WHERE id = $4
         RETURNING quantidade, quantidade_trib, quantidade_trib_original, unidade_tributaria`,
        [nova, usuario,
         // rastro da unidade antiga no próprio motivo (sem coluna nova): quem revisar vê "PC→KG"
         ([String(motivo || '').trim(), unidadeNova && unidadeNova !== item.unidade_tributaria ? `[unidade tributável: ${item.unidade_tributaria || '—'}→${unidadeNova}]` : ''].filter(Boolean).join(' ')) || null,
         itemId, unidadeNova]);
      await recomputeProcessoTotais(c, id);
      return r.rows[0];
    });

    const avisoNfe = nfeAtiva
      ? ` ⚠ A NF-e ${nfeAtiva.numero} deste processo já foi transmitida à SEFAZ (${nfeAtiva.status}) — o XML autorizado NÃO muda. Esta correção vale para o registro interno e a partir da próxima exportação.`
      : '';
    res.json({
      success: true, data: out, nfe_ativa: nfeAtiva || null,
      message: 'Quantidade tributável do item corrigida.' + avisoNfe,
    });
  } catch (e) { next(e); }
}

/**
 * GET /processos/auditoria/trib-ajustada — todo item de nota de entrada cuja quantidade
 * TRIBUTÁVEL foi corrigida manualmente, com o que a NF-e de exportação realmente transmitiu.
 *
 * ── POR QUE ISTO EXISTE (08/09/2026) ─────────────────────────────────────────────────────────
 * A Cosmos ajusta a tributável por rotina — o produto tem conversão física real (M2 nominal de
 * caixa × M2 útil, por exemplo) que o XML do fornecedor não declara. Não dá para travar isso na
 * hora (quem decide é quem conhece o produto), mas também não dá para deixar sem vigilância: o
 * caso real que motivou este relatório só foi PERCEBIDO no lançamento da DU-E no Fazcomex — ou
 * seja, depois de a NF-e já estar autorizada, quando corrigir significa cancelar.
 *
 * Este relatório existe para ser conferido ANTES do Fazcomex, não depois. Mostra, por item
 * ajustado: o valor do XML original, o valor gravado hoje, o FATOR entre os dois (para conferir
 * se bate com o que o produto realmente tem), quem ajustou, quando, o motivo declarado — e o
 * que foi de fato TRANSMITIDO em cada NF-e que consumiu esse item (o payload é snapshot
 * imutável — CLAUDE.md §4 — então isto nunca diverge do que a SEFAZ recebeu).
 */
export async function auditoriaTribAjustada(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    // 08/09/2026: duas origens de ajuste, unidas numa única lista —
    //  (a) ajuste na NOTA (nei.quantidade_trib_xml IS NOT NULL): valor "de origem", propagado
    //      por rateio proporcional para os processos que nunca foram corrigidos individualmente;
    //  (b) ajuste por PROCESSO (ip.quantidade_trib_original IS NOT NULL): override direto, feito
    //      quando o rateio da nota não serve (cada processo pode ter seu próprio fator real).
    // Uma linha por PROCESSO que consumiu o item (não mais por item de nota) — é o nível onde a
    // correção agora pode divergir, e é o que efetivamente vira qTrib na NF-e.
    const itens = (await db.query(`
      SELECT ip.id AS item_processo_id, ce.nota_entrada_item_id,
             p.numero AS processo_numero,
             ne.numero AS nota_numero, ne.chave AS nota_chave,
             nei.codigo_fornecedor, nei.descricao, nei.unidade, nei.unidade_trib,
             ip.quantidade AS qtd_comercial_processo, ip.quantidade_trib AS qtd_trib_atual,
             COALESCE(ip.quantidade_trib_original, nei.quantidade_trib_xml) AS qtd_trib_original,
             COALESCE(ip.trib_ajustada_em, nei.trib_ajustada_em) AS ajustada_em,
             COALESCE(ip.trib_ajustada_por, nei.trib_ajustada_por) AS ajustada_por,
             COALESCE(ip.trib_ajuste_motivo, nei.trib_ajuste_motivo) AS motivo,
             (ip.quantidade_trib_original IS NOT NULL) AS ajustado_no_processo
        FROM itens_processo ip
        JOIN consumo_entrada ce ON ce.item_processo_id = ip.id AND ce.origem = 'EXPORT'
        JOIN processos p ON p.id = ip.processo_id
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
       WHERE ip.quantidade_trib_original IS NOT NULL OR nei.quantidade_trib_xml IS NOT NULL
       ORDER BY COALESCE(ip.trib_ajustada_em, nei.trib_ajustada_em) DESC NULLS LAST`)).rows;
    if (!itens.length) { res.json({ success: true, data: [] }); return; }

    const ipIds = itens.map((i: any) => i.item_processo_id);
    // O que cada item de PROCESSO rendeu na NF-e de exportação já emitida — lido do PAYLOAD
    // (imutável), não do estado atual de itens_processo, que pode ter sido recalculado depois.
    //
    // ⚠️ O join é pela SEQUÊNCIA do item no processo (= nItem do XML), NUNCA por `cProd`
    // (08/09/2026, achado ao testar esta própria query): a mesma nota de compra pode ter DOIS
    // itens com o código idêntico (foi o caso real — NE 4018 MI apareceu duas vezes na nota
    // 49442, como itens distintos). Comparar por cProd casava cada NF-e com os DOIS itens
    // gêmeos ao mesmo tempo, inventando vínculos que não existiam. Agora o join é direto por
    // item_processo_id (1 processo = 1 NF-e = 1 item), então nem essa ambiguidade se aplica mais.
    const emitidas = (await db.query(`
      SELECT ip.id AS item_processo_id, ns.numero AS nfe_numero, ns.status AS nfe_status,
             ns.chave_acesso, p.numero AS processo_numero,
             d->'prod'->>'qTrib' AS qtrib_transmitido, d->'prod'->>'uTrib' AS utrib_transmitido
        FROM itens_processo ip
        JOIN processos p ON p.id = ip.processo_id
        JOIN nfes_saida ns ON ns.processo_id = p.id AND ns.tipo = 'EXPORTACAO'
             AND ns.status IN ('AUTORIZADA', 'PROCESSANDO'),
             jsonb_array_elements(ns.payload->'infNFe'->'det') AS d
       WHERE ip.id = ANY($1::uuid[])
         AND (d->>'nItem')::int = COALESCE(ip.sequencia_xml, ip.sequencia)`, [ipIds])).rows;

    const porItem = new Map<string, any[]>();
    for (const e of emitidas) {
      const arr = porItem.get(e.item_processo_id) || [];
      arr.push(e); porItem.set(e.item_processo_id, arr);
    }

    const linhas = itens.map((it: any) => {
      const nfes = porItem.get(it.item_processo_id) || [];
      const fator = Number(it.qtd_trib_original) > 0
        ? Number((Number(it.qtd_trib_atual) / Number(it.qtd_trib_original)).toFixed(6)) : null;
      // Alerta forte: alguma NF-e já emitida transmitiu um qTrib que NÃO bate com o gravado
      // hoje — sinal de que o valor foi ajustado DEPOIS da emissão (o campo derivado
      // itens_processo diverge do payload congelado). É exatamente o cenário de cancelamento.
      const divergeDoTransmitido = nfes.some((n: any) =>
        Math.abs(Number(n.qtrib_transmitido) - Number(it.qtd_trib_atual)) > 1e-3);
      return {
        item_processo_id: it.item_processo_id, nota_entrada_item_id: it.nota_entrada_item_id,
        processo_numero: it.processo_numero, nota_numero: it.nota_numero, nota_chave: it.nota_chave,
        codigo_fornecedor: it.codigo_fornecedor, descricao: it.descricao,
        unidade: it.unidade, unidade_trib: it.unidade_trib,
        qtd_comercial: Number(it.qtd_comercial_processo),
        qtd_trib_xml: it.qtd_trib_original != null ? Number(it.qtd_trib_original) : null,
        qtd_trib_atual: Number(it.qtd_trib_atual),
        fator,
        ajustada_em: it.ajustada_em, ajustada_por: it.ajustada_por, motivo: it.motivo,
        ajustado_no_processo: it.ajustado_no_processo,
        nfes: nfes.map((n: any) => ({
          processo: n.processo_numero, nfe_numero: n.nfe_numero, status: n.nfe_status,
          chave_acesso: n.chave_acesso, qtrib_transmitido: Number(n.qtrib_transmitido),
        })),
        alerta_diverge_do_transmitido: divergeDoTransmitido,
      };
    });
    res.json({ success: true, data: linhas });
  } catch (e) { next(e); }
}

// Gera o texto de "Dados adicionais" (Observações) — botão "Atualizar dados".
// Puxa as NF-es referenciadas (chave/nº/data), fornecedor (nome/endereço/CNPJ),
// se a baixa é PARCIAL da nota, e o CRT.
//
// Operação real 05/08 (processo 17313), dois ajustes pedidos pelo operador:
//  (a) o CRT vinha do BANCO (`processos.crt`), mas o operador digita na aba
//      "DUE / CRT" do MESMO modal e ainda não salvou quando clica em "Atualizar
//      dados" → a linha saía sem CRT e ele redigitava à mão. Agora o front manda
//      o valor do formulário em `?crt=`; o banco vira só fallback.
//  (b) "TOTALIDADE DA NOTA FISCAL" saía em toda nota integral — que é o caso
//      NORMAL, logo ruído. Some quando é integral; quando é baixa PARCIAL a
//      informação é fiscalmente relevante e continua saindo.
export async function gerarObservacoes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const proc = await db.query(`SELECT crt, tipo_exportacao FROM processos WHERE id=$1`, [id]);
    if (!proc.rows.length) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    // `?crt=` (formulário, ainda não salvo) tem precedência sobre o banco.
    const crtQuery = String(req.query.crt ?? '').trim();
    const crt = crtQuery || proc.rows[0].crt || '';
    const notas = await db.query(`
      SELECT ne.chave, ne.numero, to_char(ne.data_emissao,'DD/MM/YYYY') AS data_fmt,
             ne.emitente_nome, ne.emitente_cnpj,
             f.nome AS forn_nome, f.cnpj AS forn_cnpj, f.endereco, f.numero AS forn_num, f.bairro, f.cep, f.uf,
             SUM(ce.quantidade) AS qtd_exp,
             (SELECT COALESCE(SUM(quantidade),0) FROM notas_entrada_itens nn WHERE nn.nota_entrada_id = ne.id) AS qtd_comprada
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
      WHERE ce.origem = 'EXPORT'
      GROUP BY ne.id, ne.chave, ne.numero, ne.data_emissao, ne.emitente_nome, ne.emitente_cnpj,
               f.nome, f.cnpj, f.endereco, f.numero, f.bairro, f.cep, f.uf
      ORDER BY ne.numero`, [id]);
    const lines: string[] = [];
    // Exportação DIRETA (CFOP 7102, 23/10/2026): não há remessa com fim específico nem
    // `NFref`/`detExport`. A nota de aquisição entra só como REFERÊNCIA EM TEXTO — é como o
    // legado da Rio Aquidaban imprime (NF-e 10.319: "REF NF ENTRADA No 10317 CHAVE DE ACESSO …
    // EMITIDA DIA 21 10 2026 …"). Dados de leilão/nota de venda o operador completa à mão neste
    // mesmo campo. O ramo INDIRETA, logo abaixo, não foi tocado.
    if (proc.rows[0].tipo_exportacao === 'DIRETA') {
      for (const n of notas.rows) {
        lines.push(`REF NF ENTRADA No ${n.numero || ''}  CHAVE DE ACESSO ${n.chave || ''}  EMITIDA DIA ${(n.data_fmt || '').replace(/\//g, ' ')}`);
      }
      if (crt) lines.push(`CRT: ${crt}`);
      res.json({ success: true, data: { observacoes: lines.join('\n').trim() } });
      return;
    }
    for (const n of notas.rows) {
      const nome = n.emitente_nome || n.forn_nome || '';
      const cnpj = n.emitente_cnpj || n.forn_cnpj || '';
      const parcial = Number(n.qtd_exp) < Number(n.qtd_comprada) - 1e-9;
      const endParts = [n.endereco, n.forn_num].filter(Boolean).join(', ');
      const addr = [endParts, n.bairro, n.cep ? `Cep: ${n.cep}` : ''].filter(Boolean).join(' - ');
      lines.push(`NFe referenciada - ${n.chave || ''}  Numero - ${n.numero || ''}  Data ${n.data_fmt || ''}`);
      lines.push(`${nome}${addr ? ' ' + addr : ''}${cnpj ? ' CNPJ: ' + cnpj : ''}`.trim());
      // Integral → não escreve nada sobre a proporção (é o caso normal).
      // Parcial  → mantém, porque a baixa parcial da nota do fabricante importa.
      const proporcao = parcial ? 'DUE: PARTE DA NOTA FISCAL' : '';
      const linha = [proporcao, crt ? `CRT: ${crt}` : ''].filter(Boolean).join('  -- ');
      if (linha) lines.push(linha);
      lines.push('');
    }
    res.json({ success: true, data: { observacoes: lines.join('\n').trim() } });
  } catch (e) { next(e); }
}

// Finalizar/Emitir NF-e 7501 — pré-checagem de prontidão (o que falta p/ emitir).
// A transmissão ACBr de fato entra quando houver certificado + credenciais.
export async function emitirNfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const ce = (await db.query(
      // `exige_doc_importador` lido via to_jsonb: tenant SEM a coluna (Colorado/Cosmos) devolve null,
      // tratado como "exige" — o comportamento de sempre. Só a Rio Aquidaban a tem em false.
      `SELECT cnpj, ambiente, certificado_enviado_em, limite_peso_liquido_kg, producao_liberada,
              (to_jsonb(config_emitente.*)->>'exige_doc_importador') AS exige_doc_importador
         FROM config_emitente LIMIT 1`)).rows[0] || {};
    const exigeDocImportador = ce.exige_doc_importador !== 'false';
    // config_nfe pode não existir no tenant (colorado/cosmos não têm linha) → || {} e queda segura.
    const cfgNfe = (await db.query(
      `SELECT ibscbs_cst, ibscbs_cclasstrib FROM config_nfe LIMIT 1`)).rows[0] || {};
    const p = (await db.query(`
      SELECT p.cliente_id, p.corredor_codigo, p.total_nota, p.valor_desconto, p.outras_despesas, p.numero, p.numero_nota,
             p.tipo_exportacao, p.aduana_despacho, p.aduana_saida,
             COALESCE(p.pais_destino_id, c.pais_id) AS pais_id,
             (SELECT pa.codigo_bacen FROM public.paises pa
               WHERE pa.id = COALESCE(p.pais_destino_id, c.pais_id)) AS pais_cod,
             c.documento AS cliente_documento, c.endereco AS cliente_endereco, c.cidade AS cliente_cidade,
             -- (alias "registro" removido em 2026-08-01 junto com o bloqueio de RE/DU-E que o consumia)
             (SELECT count(*) FROM consumo_entrada ce JOIN itens_processo ip2 ON ip2.id=ce.item_processo_id AND ip2.processo_id=p.id JOIN notas_entrada_itens nei2 ON nei2.id=ce.nota_entrada_item_id JOIN notas_entrada ne2 ON ne2.id=nei2.nota_entrada_id WHERE ce.origem='EXPORT' AND ne2.chave IS NOT NULL)::int AS tem_chave_fab,
             (SELECT count(*) FROM itens_processo WHERE processo_id = p.id)::int AS itens,
             (SELECT count(*) FROM nfes_saida WHERE processo_id = p.id AND tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO'))::int AS ja_emitida,
             (SELECT COALESCE(SUM(peso_liquido),0) FROM itens_processo WHERE processo_id = p.id) AS peso_liquido_itens,
             (SELECT peso_liquido FROM processo_volumes WHERE processo_id = p.id) AS peso_liquido_volumes
      FROM processos p LEFT JOIN clientes c ON c.id = p.cliente_id WHERE p.id = $1`, [id])).rows[0];
    if (!p) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const amb = Number(ce.ambiente) === 1 ? 'producao' : 'homologacao';
    const faltando: string[] = [];
    // UAT 2026-08-01 — ofício do dono: "o peso sempre vem da somatória dos itens do XML e, caso
    // haja divergência ao exportar nota parcial, o usuário ajusta manualmente — mas o sistema
    // precisa fazer a checagem de qualquer forma." Por isso `avisos` é SEPARADO de `faltando`:
    // nunca bloqueia a emissão (nota parcial é fluxo normal — travar aqui quebraria o operador).
    const avisos: string[] = [];
    const pesoItens = Number(p.peso_liquido_itens) || 0;
    const pesoVolumes = p.peso_liquido_volumes != null ? Number(p.peso_liquido_volumes) : null;
    if (pesoVolumes != null && Math.abs(pesoItens - pesoVolumes) > 0.01) {
      avisos.push(`Peso dos itens (${pesoItens.toFixed(2)} kg) diverge do peso dos volumes (${pesoVolumes.toFixed(2)} kg) — confira na aba Volumes.`);
    }
    // UAT 2026-08-01 — ofício do dono: "o limite de 32t é imposto pela SEFAZ e eles pesam a
    // mercadoria antes de embarcar [...] já com os dados na mão, para evitar erros." O processo
    // aqui é REGISTRO de uma pesagem já feita, não ferramenta de planejamento — por isso o aviso
    // só CONFERE (nunca bloqueia; fica em `avisos`, nunca em `faltando`). Limite configurável por
    // tenant em config_emitente.limite_peso_liquido_kg (db/limite_peso_2026-08-01.sql) porque
    // "podemos atender outra aduana com realidade diferente". Sem limite OU sem peso configurado
    // não se inventa checagem — só avisa quando os DOIS números existem.
    const limitePeso = ce.limite_peso_liquido_kg != null ? Number(ce.limite_peso_liquido_kg) : null;
    if (limitePeso && pesoVolumes != null && pesoVolumes > 0 && pesoVolumes > limitePeso) {
      const excesso = pesoVolumes - limitePeso;
      avisos.push(`Peso líquido (${pesoVolumes.toFixed(2)} kg) excede o limite de ${limitePeso.toFixed(2)} kg da aduana — excesso de ${excesso.toFixed(2)} kg — confira a carga.`);
    }
    // PRODUÇÃO — DUPLA CHAVE (2026-08-03, autorizado pelo dono para o go-live da Colorado).
    // Homologação continua sendo o normal; produção é exceção liberada tenant a tenant.
    //   1ª chave: config_emitente.ambiente = 1        → na tela, reversível pelo usuário
    //   2ª chave: config_emitente.producao_liberada   → só por SQL (db/producao_liberada_2026-08-03.sql)
    // Nota emitida em produção é fato fiscal REAL e irreversível: não existe "desfazer", só
    // cancelamento com prazo e justificativa. Por isso a 2ª chave não está em nenhum formulário.
    if (amb === 'producao' && ce.producao_liberada !== true) {
      faltando.push('Emissão em PRODUÇÃO não liberada para esta empresa — exige liberação explícita (config_emitente.producao_liberada).');
    }
    if (!p.itens) faltando.push('Processo sem itens — vincule do estoque.');
    if (!p.cliente_id) faltando.push('Sem importador (destinatário).');
    if (!p.pais_id) faltando.push('Importador sem PAÍS de destino — exportação exige (ex.: Paraguai).');
    // O país existir não basta: o que vai na nota é o `codigo_bacen` (cPais), e é ele que o
    // Siscomex lê para dizer quem é o importador. Sem código, a emissão cairia num fallback
    // silencioso — a mesma classe de defeito que fez a DU-E 26BR0014042272 sair como
    // "Estados Unidos" com o texto "Paraguai" ao lado. Falhar aqui é melhor que adivinhar.
    if (p.pais_id && !String(p.pais_cod || '').trim()) {
      faltando.push('País do importador sem código BACEN (cPais) na tabela de referência — o Siscomex identifica o país por esse código.');
    }
    // UAT 2026-08-01 (preview NF-e): dado que invalida o processo lá na frente (aduana PY, MIC,
    // CRT) mas que a SEFAZ não reclama — idEstrangeiro só exige 5–20 alfanuméricos, então
    // 'LEGADO739' passa liso. Quem confere o RUC de verdade é a aduana paraguaia.
    const docCliente = String(p.cliente_documento || '').trim();
    if (!docCliente || /^legado/i.test(docCliente)) {
      // Rio Aquidaban (03/11/2026): o legado emitiu 8.687 NF-e de exportação com o importador SEM
      // documento (campo zerado) e a SEFAZ aceita idEstrangeiro vazio (provado em homologação,
      // cStat 100). Para empresas com `exige_doc_importador = false` vira AVISO e a nota sai com o
      // campo vazio — nunca com um código interno. Para as demais, segue bloqueando como sempre.
      if (exigeDocImportador) faltando.push('Importador sem documento/RUC válido — complete o cadastro do cliente.');
      else avisos.push('Importador sem documento/RUC: a nota sai com a identificação do estrangeiro VAZIA (configuração desta empresa). Complete o cadastro quando tiver o RUC.');
    }
    if (!String(p.cliente_endereco || '').trim() || !String(p.cliente_cidade || '').trim()) faltando.push('Importador sem endereço/cidade — complete o cadastro do cliente.');
    if (!String(p.aduana_despacho || '').trim() || !String(p.aduana_saida || '').trim()) faltando.push('Aduana de despacho/saída não informada — obrigatória para MIC e CRT.');
    if (Number(p.total_nota) <= 0) faltando.push('Total da nota está zerado.');
    if (!ce.certificado_enviado_em) faltando.push('Certificado A1 não enviado ao ACBr (Configurações).');
    // ── CFOP da exportação — decidido POR PROCESSO (23/10/2026) ───────────────────────
    // Antes valia um único `config_nfe.cfop_export_padrao` por tenant (ou um `?direta=1` que a
    // tela nunca enviava). Um tenant que faz as duas operações — caso da Rio Aquidaban: 7501
    // de rotina e 7102 de máquina usada comprada em leilão — não tinha como escolher, e o erro
    // era perigoso nos dois sentidos: 7501 emitida citando uma compra comum como se fosse
    // remessa com fim específico, ou 7102 emitida sem prova de fim específico.
    // Agora o tipo do processo manda: INDIRETA → 7501 (detExport + NF-e do fabricante);
    // DIRETA → 7102 (mercadoria adquirida de terceiros, sem detExport). NULL = INDIRETA
    // (comportamento de sempre). O histórico do 7101 e da lista branca está no git (2026-08-01).
    const direta = p.tipo_exportacao === 'DIRETA';
    const cfop = direta ? '7102' : '7501';
    // Export indireta (CFOP 7501): SEFAZ exige a NF-e do fabricante referenciada no detExport (rej. 701).
    if (!direta && !p.tem_chave_fab) faltando.push('Itens sem a chave da NF-e do fabricante — vincule do estoque (exportação indireta).');
    // ── UAT 2026-08-01 — bloqueio de RE/DU-E REMOVIDO ────────────────────────────
    // Exigia o Registro de Exportação / nº da DU-E antes de emitir. É ovo-e-galinha:
    // a DU-E é registrada DEPOIS da NF-e e referencia a chave dela — nunca existe neste
    // momento. O RE (regime anterior à DU-E) não é mais emitido.
    // EVIDÊNCIA (fonte primária, produção): NF-e 7501 nº 17255 e 17256 da Colorado,
    // AUTORIZADAS, em C:\tbsExport\colorado — ambas transmitiram
    //   <exportInd><nRE>000000000000</nRE><chNFe>…</chNFe><qExport>…</qExport></exportInd>
    // ou seja: nRE é obrigatório na ESTRUTURA (elemento não pode faltar) e vai ZERADO.
    // O default de 12 zeros mora em nfe-export-payload.ts (padStart).
    // Credencial da ACBr é POR AMBIENTE — o token sai com `aud` fixo do client (ver
    // cfg() em acbr.service.ts). Sem fallback: melhor barrar aqui com mensagem clara
    // do que tomar 401 no meio da emissão.
    const hasCreds = amb === 'homologacao'
      ? !!process.env.ACBR_CLIENT_ID_HOM
      : !!(process.env.ACBR_CLIENT_ID_PROD || process.env.ACBR_CLIENT_ID);
    if (!hasCreds) faltando.push(`Credenciais da API ACBr (${amb}) não configuradas no servidor.`);
    if (p.ja_emitida) faltando.push('NF-e já emitida para este processo.');
    let numeroNfe = p.numero_nota || p.numero;
    if (!Number.isInteger(Number(numeroNfe))) faltando.push('Número da NF-e inválido (não numérico) — verifique o Nº da nota.'); // F4
    if (faltando.length) { res.json({ success: true, data: { pronto: false, faltando, avisos, ambiente: amb, numero_nfe: numeroNfe } }); return; }

    // ── REEMISSÃO: o nº do processo já foi queimado (14/08/2026) ─────────────────────────────
    // "O nº do processo É o nº da NF-e" (A-18) vale para a PRIMEIRA emissão. Da segunda em
    // diante o número anterior já está gravado na SEFAZ — cancelado ou rejeitado, ele NÃO volta —
    // e quem manda passa a ser a SEQUÊNCIA FISCAL (Configurações › NF-e), que é o contador que
    // a operação de fato usa. A emissão ignorava esse contador e reenviava o nº do processo,
    // então a SEFAZ devolvia 539 em looping: caso real do processo 17370, com o contador já em
    // 17374 porque outros processos tinham nascido no meio.
    //
    // ⚠️ Por que NÃO serve "número anterior + 1": 17371/72/73 podem pertencer a OUTROS processos
    // já criados. Pegar o seguinte à mão rouba o número de outro processo e só adia a colisão.
    // O GREATEST protege por três lados: contador configurado, maior nº já emitido e maior nº de
    // processo — o resultado nunca colide com nada que exista.
    //
    // Só entra quando o operador NÃO fixou o número à mão em "Nº Nota Export." — override manual
    // continua tendo a palavra final. E roda DEPOIS do early-return de `faltando`, para que uma
    // simples conferência do espelho nunca consuma número da série fiscal.
    if (!p.numero_nota) {
      const queimado = (await db.query(
        `SELECT 1 FROM nfes_saida WHERE processo_id=$1 AND tipo='EXPORTACAO' AND numero=$2 LIMIT 1`,
        [id, Number(numeroNfe)])).rows.length > 0;
      // Número inutilizado não tem nota no banco, mas também não serve mais.
      const inutilizado = await foraDasFaixas(db, SERIE_EXPORTACAO, amb, Number(numeroNfe)) !== Number(numeroNfe);
      if (queimado || inutilizado) {
        numeroNfe = await proximoNumeroExport(db, id);
      }
    }

    // ── Tudo pronto → MONTA o payload e TRANSMITE (homologação) ────────────────
    const emRow = (await db.query(`
      SELECT ce.cnpj, ce.razao_social, ce.nome_fantasia, ce.inscricao_estadual AS ie, ce.crt,
             ce.endereco, ce.numero, ce.bairro, ce.uf, ce.cep, ce.municipio_ibge, ce.telefone AS fone,
             ci.nome AS municipio_nome
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0];
    const prow = (await db.query(`
      SELECT p.numero, p.numero_nota, p.observacoes, p.registro_exportacao, p.chave_due, p.aduana_saida, p.aduana_despacho,
             p.modalidade_frete, p.numero_fatura,
             c.razao_social AS dest_nome, c.documento AS dest_doc, c.endereco AS dest_end, c.numero AS dest_num,
             c.bairro AS dest_bairro, c.cidade AS dest_cidade, c.email AS dest_email,
             pa.codigo_bacen AS pais_cod, pa.nome_pt AS pais_nome
      FROM processos p JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = c.pais_id WHERE p.id = $1`, [id])).rows[0];
    const itensRows = (await db.query(`
      SELECT ip.id, ip.codigo_fabrica, ip.descricao, ip.ncm, ip.unidade, ip.quantidade,
             ip.unidade_tributaria, ip.quantidade_trib,
             -- rej. 629: o preço COMERCIAL e o TRIBUTÁVEL são grandezas diferentes quando
             -- uCom ≠ uTrib (por peça × por quilo). Cada um vai no seu campo da NF-e.
             ip.valor_unitario AS unitario_com,
             COALESCE(ip.preco_unitario_trib, ip.valor_unitario) AS unitario, ip.valor_total
      FROM itens_processo ip WHERE ip.processo_id = $1 ORDER BY ip.sequencia`, [id])).rows;
    const consumos = (await db.query(`
      SELECT ce.item_processo_id, ne.chave AS chnfe, ce.quantidade AS qexport
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE ce.origem = 'EXPORT' AND ne.chave IS NOT NULL`, [id])).rows;
    const vol = (await db.query(`SELECT quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, frete FROM processo_volumes WHERE processo_id = $1`, [id])).rows[0] || null;

    // Transportador + veículos → faixa "TRANSPORTADOR" do DANFE (em branco até 05/08/2026).
    // O município vem de public.cidades (a transportadora guarda cidade_id, não o nome).
    const transp = (await db.query(`
      SELECT tr.nome, tr.cnpj, tr.inscricao_estadual AS ie, tr.rntrc,
             tr.endereco, tr.numero, tr.uf, ci.nome AS municipio
        FROM processos p
        JOIN transportadoras tr ON tr.id = p.transportadora_id
        LEFT JOIN public.cidades ci ON ci.id = tr.cidade_id
       WHERE p.id = $1`, [id])).rows[0] || null;
    // Cavalo + reboque/semi vêm do cadastro do veículo de tração (a tela mostra os dois
    // como derivados). Cada um vira um grupo de placa no XML.
    const veics = (await db.query(`
      SELECT v.placa, v.uf, 'TRACAO' AS papel FROM processos p JOIN veiculos v ON v.id = p.veiculo_id WHERE p.id = $1
      UNION ALL
      SELECT r.placa, r.uf, 'REBOQUE' FROM processos p JOIN veiculos v ON v.id = p.veiculo_id
        JOIN veiculos r ON r.id = v.reboque_id WHERE p.id = $1
      UNION ALL
      SELECT s.placa, s.uf, 'REBOQUE' FROM processos p JOIN veiculos v ON v.id = p.veiculo_id
        JOIN veiculos s ON s.id = v.semi_reboque_id WHERE p.id = $1`, [id])).rows;

    // ══ AUTO-RETRY EM DUPLICIDADE DE NÚMERO (31/08/2026) ══════════════════════════════════
    // A série fiscal vive em UM sistema só — mas enquanto o Delphi da empresa continuar
    // emitindo, ele queima números que este banco acha livres, e a SEFAZ devolve 204/539.
    // Até aqui isso parava o operador: ele lia a orientação, ia em Configurações, ajustava o
    // número à mão e tentava de novo. Funciona, mas é suporte no meio de um embarque.
    //
    // Quem conhece a numeração de verdade é a SEFAZ, não a nossa tabela. Então perguntamos a
    // ela: em 204/539 o número está queimado E a nota NÃO foi autorizada — o que torna seguro
    // avançar para o próximo e tentar de novo. Mesmo padrão já provado na devolução.
    //
    // ⚠️ SÓ duplicidade dispara retry. Qualquer outra rejeição é de CONTEÚDO: repetir com outro
    // número daria a mesma recusa com um número a menos na série.
    //
    // As tentativas rejeitadas FICAM gravadas em nfes_saida — é o rastro de por que o número
    // pulou, e é o que a Cosmos vai precisar quando a numeração do Delphi dela desencontrar.
    const MAX_TENTATIVAS = 5;
    const queimados: number[] = [];

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {

    const payload = buildNfeExportPayload({
      permitirIdEstrangeiroVazio: !exigeDocImportador,
      // Reforma tributária: par CST/cClassTrib vindo de Configurações → NF-e (modelo 55).
      // Configurável desde 03/08/2026, quando a homologação da SEFAZ passou a recusar o
      // 410004 (código oficial de exportação) como se não existisse — ver nfe-export-payload.
      ibsCbsCst: cfgNfe?.ibscbs_cst,
      ibsCbsCClassTrib: cfgNfe?.ibscbs_cclasstrib,
      ambiente: amb as Ambiente,
      emit: { cnpj: emRow.cnpj, razao_social: emRow.razao_social, nome_fantasia: emRow.nome_fantasia, ie: emRow.ie, crt: Number(emRow.crt) || 3,
        endereco: emRow.endereco, numero: emRow.numero, bairro: emRow.bairro, uf: emRow.uf, cep: emRow.cep,
        municipio_ibge: emRow.municipio_ibge, municipio_nome: emRow.municipio_nome, fone: emRow.fone },
      dest: { documento: prow.dest_doc, razao_social: prow.dest_nome, endereco: prow.dest_end, numero: prow.dest_num,
        bairro: prow.dest_bairro, cidade: prow.dest_cidade, email: prow.dest_email,
        // 5860 = PARAGUAI (BACEN). O fallback era '2496' = ESTADOS UNIDOS, ao lado do
        // texto 'PARAGUAI' — ver db/fix_paises_bacen_2026-08-05.sql. O fallback só entra
        // se o cliente não tiver país; o pré-check de emissão agora exige que tenha.
        cpais: prow.pais_cod || '5860', xpais: prow.pais_nome || 'PARAGUAI' },
      numero: Number(numeroNfe),
      // 7102: natOp do legado ("VENDA DE MERCADORIA ADQUIRIDA DE TERCEIROS", conferido na NF-e
      // 10.319 da Rio Aquidaban). Indireta mantém 'EXPORTACAO'.
      natureza: direta ? 'VENDA DE MERCADORIA ADQUIRIDA DE TERCEIROS' : 'EXPORTACAO',
      observacoes: prow.observacoes,
      // Fatura comercial → campo NUMERAÇÃO dos volumes no DANFE (03/09/2026).
      numeroFatura: prow.numero_fatura || null,
      // A-16 (fechado em 2026-08-01): NÃO cair para chave_due. A DU-E é alfanumérica
      // ("19BR0000056196") e o clean() do builder removeria as letras, inventando um número
      // ("190000056196") que não corresponde a nada — gravado num snapshot fiscal imutável.
      // A nota 17255 (produção, AUTORIZADA) tinha DU-E e ainda assim transmitiu nRE zerado:
      // o nRE é do regime do Registro de Exportação, não da DU-E. Sem RE → 12 zeros.
      // ── A-16 FECHADO EM 22/08/2026 ────────────────────────────────────────────────
      // O `clean()` do builder tira tudo que não é dígito para montar o nRE. Numa DU-E
      // alfanumérica isso MUTILA: `26BR0014042272` vira `260014042272` — um número que não
      // corresponde a nada, gravado num snapshot fiscal imutável.
      //
      // O Corpus tinha isso registrado como defeito ADORMECIDO, com despertador armado no
      // módulo 08 ("no minuto em que a DU-E real entrar no payload"). Mas o despertador não é a
      // tela da DU-E — é a REEMISSÃO: a nota sai antes da DU-E (nRE zerado, correto), o operador
      // depois anota o número da DU-E aqui para o campo 36 do MIC, e se a nota precisar ser
      // reemitida o número mutilado vai junto. Reemissão aconteceu duas vezes só nesta semana.
      //
      // Regra: nRE é do regime do Registro de Exportação, que não existe mais. DU-E NÃO é nRE.
      // Se o que está no campo tem cara de DU-E, manda vazio → o builder emite os 12 zeros, que
      // é o que as notas 17255/17256 transmitiram em produção e a SEFAZ autorizou.
      registro_exportacao: ehNumeroDue(prow.registro_exportacao) ? null : (prow.registro_exportacao || null),
      ufSaidaPais: emRow.uf,
      localExporta: prow.aduana_saida || 'PONTA PORA',
      localDespacho: prow.aduana_despacho,
      // modFrete escolhido na aba Transportador (default '0' = Remetente, 05/08/2026).
      modalidadeFrete: prow.modalidade_frete,
      transportador: transp,
      veiculo: veics.find((v: any) => v.papel === 'TRACAO') || null,
      reboques: veics.filter((v: any) => v.papel === 'REBOQUE'),
      cfop,
      itens: itensRows.map((it: any) => ({
        codigo_fabrica: it.codigo_fabrica, descricao: it.descricao, ncm: it.ncm, unidade: it.unidade,
        quantidade: it.quantidade, valor_total: it.valor_total,
        valor_unitario_com: it.unitario_com,   // por uCom → vUnCom (vProd = qCom × vUnCom)
        valor_unitario_trib: it.unitario,      // por uTrib → vUnTrib
        unidade_trib: it.unidade_tributaria, quantidade_trib: it.quantidade_trib,
        detExport: consumos.filter((cc: any) => cc.item_processo_id === it.id).map((cc: any) => ({ chNFe: cc.chnfe, qExport: cc.qexport })),
      })),
      volumes: vol,
      valor_desconto: p.valor_desconto,
      outras_despesas: p.outras_despesas,
    });

    // ── Rede de segurança D-01/A-02: vNF do payload TEM que bater com o total que o
    // operador conferiu no espelho (total_nota). Se a fórmula estiver certa isto nunca
    // dispara — não remover nem virar warning (ver WAR-GAME Fase 0).
    const vNFPayload = Number(((payload as any)?.infNFe?.total?.ICMSTot?.vNF) ?? NaN);
    const totalNotaProcesso = Number(p.total_nota);
    if (!Number.isFinite(vNFPayload) || Math.abs(vNFPayload - totalNotaProcesso) > 0.01) {
      res.status(409).json({
        success: false,
        error: 'DIVERGENCIA_TOTAIS',
        message: `Divergência de totais: NF-e R$ ${vNFPayload.toFixed(2)} vs processo R$ ${totalNotaProcesso.toFixed(2)}. Recalcule o processo antes de emitir.`,
      });
      return;
    }

    // ── Reserva ATÔMICA (F1 anti dupla-emissão + F2 anti-órfão) ─────────────────
    // Grava a linha PROCESSANDO ANTES de transmitir. O índice único parcial
    // idx_nfes_saida_processo_ativo (status IN PROCESSANDO/AUTORIZADA) garante 1
    // emissão ativa por processo → duplo-clique/2 abas: a 2ª bate no unique e é rejeitada.
    let reservaId: string;
    try {
      const ins = await db.query(
        `INSERT INTO nfes_saida (processo_id, tipo, status, acbr_environment, numero, payload)
         VALUES ($1,'EXPORTACAO','PROCESSANDO',$2,$3,$4) RETURNING id`,
        [id, amb, Number(numeroNfe), JSON.stringify(payload)]);
      reservaId = ins.rows[0].id;
    } catch (e: any) {
      if (e?.code === '23505') { // violação do índice único → já há emissão ativa
        res.status(409).json({ success: false, error: 'EMISSAO_EM_ANDAMENTO', message: 'Já existe uma emissão em andamento ou autorizada para este processo. Consulte o status antes de reemitir.' });
        return;
      }
      throw e; // outros erros (número inválido, etc.) NÃO são mascarados como 409
    }

    let acbrId = ''; let codigo = 0; let motivo = ''; let chave = '';
    try {
      const reg = await acbrEmitir(amb as Ambiente, payload);
      acbrId = String(reg?.id || '');
      // Persiste o acbr_id ASSIM QUE volta — se o processo morrer no poll, dá p/ reconsultar (anti-órfão).
      if (acbrId) await db.query(`UPDATE nfes_saida SET acbr_id=$1 WHERE id=$2`, [acbrId, reservaId]);
      // Poll: status SEFAZ vem em autorizacao.codigo_status (100=autorizada)
      for (let i = 0; i < 6 && acbrId; i++) {
        const cons = await acbrConsultar(amb as Ambiente, acbrId);
        const au = cons?.autorizacao || {};
        codigo = Number(au.codigo_status || 0);
        motivo = au.motivo_status || '';
        chave = au.chave_acesso || '';
        if (codigo) break;
        await sleep(1500);
      }
    } catch (e: any) {
      motivo = e instanceof AcbrError ? e.message : (e?.message || 'Erro ao transmitir à ACBr.');
    }

    const autorizada = nfeAutorizada(codigo);
    if (!codigo && !acbrId) {
      // Transmissão falhou ANTES de sair (rede/ACBr fora) → nada chegou à SEFAZ.
      // Remove a reserva p/ liberar reemissão (senão a PROCESSANDO órfã sem acbr_id travaria o processo).
      await db.query(`DELETE FROM nfes_saida WHERE id=$1`, [reservaId]);
      res.status(502).json({ success: false, error: 'FALHA_TRANSMISSAO', message: motivo || 'Falha ao transmitir à ACBr — nada foi enviado. Tente novamente.' });
      return;
    }
    const status = autorizada ? 'AUTORIZADA' : (codigo ? 'REJEITADA' : 'PROCESSANDO');
    // Atualiza a reserva. REJEITADA sai do índice único → reemitir liberado. PROCESSANDO c/ acbr_id → reconsultar resolve.
    await db.query(
      `UPDATE nfes_saida SET status=$1, acbr_id=$2, acbr_status=$3, chave_acesso=$4, motivo_rejeicao=$5 WHERE id=$6`,
      [status, acbrId || null, codigo || null, chave || null, motivo || null, reservaId]);

    // A REGRA DA NUMERAÇÃO (04/08/2026): a série fiscal vive em UM sistema só. Enquanto a
    // Colorado ainda tem o Delphi instalado, um documento emitido por lá queima um número que o
    // AduanExp acha que está livre — e a SEFAZ devolve 539/204, cujo texto cru não diz o que
    // fazer. Aqui a rejeição vira instrução: o operador sabe qual é o próximo número livre e
    // onde ajustar, sem precisar de suporte.
    // 14/08/2026 — a orientação MANDAVA NO CAMPO ERRADO e queimou uma reemissão real. Ela dizia
    // "ajuste Próximo nº a emitir em Configurações › NF-e", mas `numeracao_fiscal['NFE_EXPORT']`
    // só é lido na CRIAÇÃO de um processo novo (:736). A emissão usa `p.numero_nota || p.numero`.
    // Num processo que já existe — exatamente o caso da REEMISSÃO após cancelamento — mexer em
    // Configurações não muda nada: o operador seguia a instrução e tomava 539 de novo.
    // Agora a mensagem nomeia o campo do PROCESSO e explica quando o de Configurações vale.
    const orientacao = NUMERO_OCUPADO.has(codigo)
      ? `O número ${numeroNfe} já foi usado nesta série. Numa REEMISSÃO o sistema já avança sozinho `
        + `para o próximo número da sequência fiscal — se foi o caso, basta emitir de novo. `
        + `Se o erro persistir, o número foi queimado por FORA (outro sistema emitindo na mesma série): `
        + `ajuste "Próximo nº a emitir" em Configurações › NF-e para um número livre e emita de novo. `
        + `Para forçar um número específico neste processo, use o campo "Nº Nota Export.". `
        + `Não adianta tentar o número seguinte na mão: ele pode pertencer a outro processo já criado. `
        + `Lembrete: a numeração fiscal deve ser gerada por um sistema só.`
      : null;

    // Número queimado na SEFAZ → pega o próximo LIVRE e tenta de novo.
    // `proximoNumeroExport` grava em processos.numero_nota, então o chaveamento, a fatura e a
    // DU-E enxergam o mesmo número que a nota levou — não o do começo da tentativa.
    if (NUMERO_OCUPADO.has(codigo) && tentativa < MAX_TENTATIVAS) {
      queimados.push(Number(numeroNfe));
      numeroNfe = await proximoNumeroExport(db, id);
      continue;
    }

    // ── REJEIÇÃO DE CONTEÚDO NÃO QUEIMA NÚMERO (02/09/2026, correção do dono) ──────────────
    // A SEFAZ NÃO registra documento rejeitado — o número continua livre e o procedimento
    // correto é corrigir o erro e reenviar com O MESMO número (inutilizar número de nota
    // rejeitada é errado, porque ele nunca foi usado).
    // Aqui o contador tinha sido avançado ANTES de transmitir, então devolvemos. A trava
    // `proximo_numero = numero + 1` protege contra atropelar outra emissão que passou no meio.
    // Duplicidade (204/539) é o caso OPOSTO e não entra aqui: ali o número existe mesmo.
    if (!autorizada && codigo && !NUMERO_OCUPADO.has(codigo)) {
      await db.query(
        `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
          WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero = $2`,
        [Number(numeroNfe), Number(numeroNfe) + 1]);
    }

    res.json({ success: true, data: {
      pronto: true, emitida: autorizada, status, codigo, motivo, chave, ambiente: amb,
      numero_nfe: numeroNfe, avisos, tentativas: tentativa, numeros_queimados: queimados,
      orientacao: queimados.length && autorizada
        ? `Os números ${queimados.join(', ')} já estavam usados na SEFAZ (emitidos por outro `
          + `sistema). A nota saiu com o nº ${numeroNfe}.`
        : orientacao,
    } });
    return;

    }  // fim do laço de tentativas
  } catch (e) { next(e); }
}

/**
 * Número que a NF-e VAI usar se emitida agora — mesma fórmula de `proximoNumeroExport`, mas
 * SEM transação, SEM lock e SEM gravar nada. Só leitura, para mostrar ao operador.
 *
 * ── POR QUE ISTO PRECISOU EXISTIR (08/09/2026) ──────────────────────────────────────────────
 * O placeholder do campo "Nº Nota Export." e o preview da nota mostravam `processos.numero` —
 * o número atribuído na CRIAÇÃO do processo — como se fosse o número real da NF-e. Os dois só
 * coincidem na primeira emissão, na hora, sem nenhum outro processo no meio. No dia em que o
 * Amarildo criou 13 processos em fila (12:38→13:42) e só depois emitiu fora de ordem
 * (14:17→14:35), cada emissão calculou o número real NAQUELE INSTANTE — que já não batia mais
 * com o que a tela tinha mostrado horas antes. O processo com cabeçalho "18019" saiu como
 * NF-e 18018; nada colidiu na SEFAZ, mas a tela mentiu sobre o que ia acontecer.
 *
 * Não é bug de cálculo (o `GREATEST` sempre resolveu certo, sem duplicata) — é a tela prometer
 * um número que só o momento da emissão pode confirmar. Esta função projeta a MESMA fórmula
 * antes do clique, para o operador nunca ver um número que a série vai desmentir.
 */
async function numeroExportProjetado(db: any): Promise<number> {
  const nx = await db.query(`
    SELECT GREATEST(
             COALESCE((SELECT proximo_numero FROM numeracao_fiscal
                        WHERE tipo_documento_codigo = 'NFE_EXPORT'), 0),
             COALESCE((SELECT MAX(numero) FROM nfes_saida
                        WHERE tipo = 'EXPORTACAO'
                          AND status IN ('AUTORIZADA', 'PROCESSANDO')), 0) + 1,
             COALESCE((SELECT MAX(numero) FROM processos), 0) + 1
           )::int AS n`);
  return foraDasFaixas(db, SERIE_EXPORTACAO, await ambienteAtual(db), Number(nx.rows[0].n));
}

/**
 * Próximo número LIVRE da série de exportação, gravado no processo.
 *
 * O GREATEST protege por três lados — contador configurado, maior nº já emitido e maior nº de
 * processo — então o resultado nunca colide com nada que EXISTA AQUI DENTRO. O que ele não
 * enxerga é o que foi emitido FORA: enquanto o Delphi da empresa continuar vivo, ele queima
 * números que este banco acha livres. Quem sabe a verdade é a SEFAZ.
 *
 * ⚠️ Grava em `processos.numero_nota` de propósito. Na exportação o número da NF-e É o número do
 * processo (A-18), e vários lugares leem de lá depois — chaveamento, fatura agregada, DU-E. Se o
 * retry trocasse o número só no payload, esses módulos continuariam apontando para o número
 * velho: foi exatamente a divergência que apareceu no chaveamento em agosto.
 */
async function proximoNumeroExport(db: any, processoId: string): Promise<number> {
  return db.transaction(async (c: any) => {
    // Lock transacional por tenant: sem ele, duas emissões simultâneas leem o mesmo contador.
    await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':nfe_export_numero'))`);
    const nx = await c.query(`
      SELECT GREATEST(
               COALESCE((SELECT proximo_numero FROM numeracao_fiscal
                          WHERE tipo_documento_codigo = 'NFE_EXPORT'), 0),
               -- ⚠️ SÓ conta nota que EXISTE na SEFAZ (02/09/2026, correção do dono).
               -- REJEITADA não consome numeração: a SEFAZ não registra o documento, e o número
               -- continua livre para ser reenviado — inclusive é o procedimento correto
               -- (inutilizar número de nota rejeitada é errado: ele nunca foi usado).
               -- Antes o MAX contava as rejeitadas e cada recusa empurrava a série para frente,
               -- abrindo buraco que a contabilidade teria de justificar. O 18015 da Cosmos foi
               -- rejeitado por frete e queimou o número à toa.
               -- PROCESSANDO entra: pode estar autorizada e ainda não sabemos (anti-órfã).
               COALESCE((SELECT MAX(numero) FROM nfes_saida
                          WHERE tipo = 'EXPORTACAO'
                            AND status IN ('AUTORIZADA', 'PROCESSANDO')), 0) + 1,
               COALESCE((SELECT MAX(numero) FROM processos), 0) + 1
             )::int AS n`);
    const n = await foraDasFaixas(c, SERIE_EXPORTACAO, await ambienteAtual(c), Number(nx.rows[0].n));
    await c.query(`UPDATE processos SET numero_nota = $1, atualizado_em = now() WHERE id = $2`, [n, processoId]);
    // O contador nunca RETROCEDE (mesma regra do MIC/CRT e da criação de processo).
    await c.query(
      `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
        WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero <= $2`, [n + 1, n]);
    return n;
  });
}

// XML da NF-e emitida (último registro ACBr do processo) — auditoria/conferência.
export async function getNfeXmlProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const row = (await db.query(`SELECT acbr_id, acbr_environment FROM nfes_saida WHERE processo_id=$1 AND tipo='EXPORTACAO' AND acbr_id IS NOT NULL ORDER BY criado_em DESC LIMIT 1`, [id])).rows[0];
    if (!row?.acbr_id) { res.status(404).json({ success: false, message: 'Sem NF-e transmitida para este processo.' }); return; }
    const xml = await acbrXml((row.acbr_environment || 'homologacao') as Ambiente, row.acbr_id);
    res.type('application/xml').send(xml);
  } catch (e) { next(e); }
}

/** Rótulos do modFrete (layout NF-e 4.00) para o espelho — mesmo texto do select da tela,
 *  para o operador conferir contra o que ele escolheu, sem traduzir código de cabeça. */
const MOD_FRETE_LABEL: Record<string, string> = {
  '0': '0 — Remetente (CIF)',
  '1': '1 — Destinatário (FOB)',
  '2': '2 — Terceiros',
  '3': '3 — Transporte próprio, por conta do Remetente',
  '4': '4 — Transporte próprio, por conta do Destinatário',
  '9': '9 — Sem ocorrência de transporte',
};

/** GET /api/processos/:id/danfe — DANFE em PDF da NF-e autorizada DESTE processo.
 *
 *  UAT com o João (05/08/2026): depois de autorizar, imprimir exigia sair da rotina do processo
 *  e procurar a nota em Fiscal → NF-e. Agora o PDF sai de dentro do próprio processo.
 *  Resolve a nota pelo processo (não por id de nota), então funciona tanto no instante da
 *  emissão quanto ao reabrir o processo semanas depois.
 */
export async function getDanfeProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const n = (await db.query(
      `SELECT acbr_id, acbr_environment FROM nfes_saida
        WHERE processo_id = $1 AND tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND acbr_id IS NOT NULL
        ORDER BY criado_em DESC LIMIT 1`, [id])).rows[0];
    if (!n) { res.status(404).json({ success: false, message: 'Este processo não tem NF-e autorizada.' }); return; }
    const pdf = await getNfePdf((n.acbr_environment || 'homologacao') as Ambiente, n.acbr_id);
    res.type('application/pdf').send(pdf);
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** GET /api/processos/:id/danfe-dados — dados do DANFE PRÓPRIO, extraídos do XML autorizado.
 *
 *  Existe porque o DANFE da ACBr não imprime as DUAS unidades (comercial e tributável) nas colunas
 *  UNID/QTDE/VALOR UNITÁRIO, e a API REST deles não expõe a propriedade que faz isso
 *  (`ImprimeValor = iuComercialETributavel` — só existe no componente Delphi). Levantamento
 *  completo, com a régua oficial do quadro de produtos, em `docs/DANFE_PROPRIO.md`.
 *
 *  A fonte é o XML AUTORIZADO, não o banco: regra 4 do CLAUDE.md. O DANFE representa a nota que a
 *  SEFAZ carimbou — se o cadastro mudar amanhã, a representação de hoje continua a mesma.
 */
export async function getDanfeDados(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const n = (await db.query(
      `SELECT acbr_id, acbr_environment, numero, chave_acesso FROM nfes_saida
        WHERE processo_id = $1 AND tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND acbr_id IS NOT NULL
        ORDER BY criado_em DESC LIMIT 1`, [id])).rows[0];
    if (!n) { res.status(404).json({ success: false, message: 'Este processo não tem NF-e autorizada.' }); return; }
    const xml = await acbrXml((n.acbr_environment || 'homologacao') as Ambiente, n.acbr_id);
    const dados = extrairDanfe(xml);
    // O logo NÃO vem do XML — é do cadastro do emitente. Passou a ser guardado no tenant em
    // 10/08/2026 (db/logotipo_emitente_2026-08-10.sql); antes só ia para a ACBr e se perdia.
    //
    // Quem já tinha logo enviado ficaria sem marca até reenviar o arquivo à mão. Em vez de exigir
    // isso, BUSCAMOS de volta na ACBr na primeira vez e gravamos aqui — o operador não faz nada e
    // a chamada extra acontece uma vez só.
    const cfgEmit = (await db.query(`SELECT logotipo, cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
    let logo: string | null = cfgEmit.logotipo || null;
    if (!logo && cfgEmit.cnpj) {
      try {
        logo = await baixarLogotipo((n.acbr_environment || 'homologacao') as Ambiente, String(cfgEmit.cnpj).replace(/\D/g, ''));
        if (logo) await db.query(`UPDATE config_emitente SET logotipo = $1 WHERE singleton = true`, [logo]);
      } catch { /* sem logo na ACBr: o cabeçalho sai sem marca, e só */ }
    }
    res.json({ success: true, data: { ...dados, logo, ambiente: n.acbr_environment || 'homologacao' } });
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** GET /api/processos/memorandos/:id/defaults — o que o PRÓXIMO processo deste memorando herda.
 *
 *  UAT com o João (05/08/2026): abrir o 2º processo de um mesmo memorando obrigava a redigitar
 *  funcionário, importador, corredor, modal, incoterm, regime, país, aduanas e todo o transporte.
 *  No Delphi isso era amarrado ao memorando, que é único para todos os processos filhos.
 *  Aqui a fonte é o ÚLTIMO processo do memorando (o operador pode ter ajustado algo de um para
 *  o outro, e o valor mais recente é o palpite mais provável) com o funcionário vindo do próprio
 *  memorando, que é onde ele mora de fato.
 *
 *  São SUGESTÕES: preenchem o formulário e o operador altera à vontade. Nada é imposto.
 */
export async function memorandoDefaults(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = (await db.query(`SELECT funcionario_id, fornecedor_id FROM memorandos WHERE id = $1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'Memorando não encontrado.' }); return; }
    const p = (await db.query(`
      SELECT cliente_id, corredor_codigo, modal, regime, tipo_exportacao, incoterm_id, moeda_id,
             pais_destino_id, aduana_despacho, aduana_saida,
             transportadora_id, veiculo_id, modalidade_frete, vendedor_id
        FROM processos WHERE memorando_id = $1 AND ativo IS NOT FALSE
       ORDER BY numero DESC LIMIT 1`, [id])).rows[0] || {};
    res.json({ success: true, data: {
      ...p,
      // funcionario do memorando tem precedência: é o dono do documento, não do processo.
      vendedor_id: m.funcionario_id || p.vendedor_id || null,
      herdado: !!Object.keys(p).length,
    } });
  } catch (e) { next(e); }
}

// Espelho da NF-e (prévia/conferência DANFE) — o operador confere a NF-e 7501
// ANTES de transmitir. Unitário tributável com 4 casas; total arredondado (2).
export async function getEspelho(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = await db.query(`
      SELECT p.numero, p.numero_nota, to_char(p.data,'DD/MM/YYYY') AS data, p.corredor_codigo,
             p.numero_due, p.chave_due, p.crt, p.registro_exportacao, p.total_produtos, p.valor_desconto, p.outras_despesas, p.total_nota,
             p.aduana_despacho, p.aduana_saida, p.modalidade_frete, p.observacoes, p.numero_fatura,
             m.referencia AS memorando_ref,
             c.razao_social AS dest_nome, c.documento AS dest_doc, c.endereco AS dest_end, c.numero AS dest_num,
             c.bairro AS dest_bairro, c.cidade AS dest_cidade, c.uf AS dest_uf, c.cep AS dest_cep, pa.nome_pt AS dest_pais,
             pa.codigo_bacen AS dest_pais_cod,
             tr.nome AS transportadora_nome, tr.cnpj AS transportadora_cnpj,
             tr.inscricao_estadual AS transportadora_ie, tr.rntrc AS transportadora_rntrc,
             vt.placa AS placa_cav, vr.placa AS placa_reb, vs.placa AS placa_semi
      FROM processos p
      JOIN memorandos m ON m.id = p.memorando_id
      JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = c.pais_id
      LEFT JOIN transportadoras tr ON tr.id = p.transportadora_id
      LEFT JOIN veiculos vt ON vt.id = p.veiculo_id
      LEFT JOIN veiculos vr ON vr.id = vt.reboque_id
      LEFT JOIN veiculos vs ON vs.id = vt.semi_reboque_id
      WHERE p.id = $1`, [id]);
    if (!p.rows.length) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const r = p.rows[0];
    // 22/09/2026: ORDER BY corrigido para `sequencia` — ver comentário grande em getProcesso.
    // O Espelho precisa refletir a MESMA ordem que emitirNfe vai transmitir (comentário abaixo),
    // que agora também ordena por sequencia.
    const itens = await db.query(`
      SELECT id, sequencia AS sq, codigo_fabrica, descricao, ncm,
             unidade, quantidade, unidade_tributaria, quantidade_trib,
             COALESCE(preco_unitario_trib, valor_unitario) AS unitario, valor_total
      FROM itens_processo WHERE processo_id = $1
      ORDER BY sequencia`, [id]);
    // Correção UAT 2026-08-01 (#2): detExport é o elemento que torna a 7501 válida — SEFAZ
    // rejeita com 701 sem ele — mas o preview nunca mostrava. Mesma query de `consumos` usada
    // em emitirNfe (:744) para montar o detExport real do payload — reaproveitada aqui, não
    // duplicada em lógica nova.
    const consumosPreview = (await db.query(`
      SELECT ce.item_processo_id, ne.chave AS chnfe, ce.quantidade AS qexport
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE ce.origem = 'EXPORT' AND ne.chave IS NOT NULL`, [id])).rows;
    const detExportPreview = itens.rows.map((it: any) => ({
      sq: it.sq, descricao: it.descricao,
      vinculos: consumosPreview.filter((cc: any) => cc.item_processo_id === it.id).map((cc: any) => ({ chave: cc.chnfe, qexport: cc.qexport })),
    }));
    const vol = (await db.query(`SELECT * FROM processo_volumes WHERE processo_id = $1`, [id])).rows[0] || null;
    const refs = await db.query(`
      SELECT DISTINCT ne.numero, to_char(ne.data_emissao,'DD/MM/YYYY') AS data
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE ce.origem = 'EXPORT' ORDER BY ne.numero`, [id]);
    const sumQcom = itens.rows.reduce((a: number, it: any) => a + Number(it.quantidade || 0), 0);
    const sumQtrib = itens.rows.reduce((a: number, it: any) => a + Number(it.quantidade_trib || 0), 0);
    // Emitente (para o preview completo da nota — todos os campos de uma NF-e)
    const em = (await db.query(`
      SELECT ce.razao_social, ce.nome_fantasia, ce.cnpj, ce.inscricao_estadual AS ie, ce.crt,
             ce.endereco, ce.numero, ce.complemento, ce.bairro, ce.uf, ce.cep, ce.telefone, ce.email,
             ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const cstExport = Number(em.crt) === 3 ? '41' : '400'; // export imune: CST 41 (Normal) / CSOSN 400 (Simples)
    // 08/09/2026: `r.numero` (número do processo) só é confiável como prévia do número da NF-e
    // quando ninguém mais emitiu no meio-tempo. Projeta a fórmula real em vez de assumir isso —
    // ver o comentário grande em `numeroExportProjetado`.
    // 01/12/2026: com NF-e AUTORIZADA/PROCESSANDO, o espelho mostra o número da NOTA EMITIDA (mesma regra aplicada na
    // devolução). A 1ª emissão sai sem `numero_nota` (usa p.numero) e a projeção devolvia o PRÓXIMO número livre —
    // o papel impresso saía com número que não é o da nota.
    const notaViva = (await db.query(
      `SELECT numero, chave_acesso FROM nfes_saida WHERE processo_id=$1 AND tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO') ORDER BY criado_em DESC LIMIT 1`, [id])).rows[0];
    const numeroPrevisto = notaViva?.numero ?? (r.numero_nota || await numeroExportProjetado(db));
    const tipoEsp = (await db.query(`SELECT tipo_exportacao FROM processos WHERE id = $1`, [id])).rows[0]?.tipo_exportacao;
    res.json({ success: true, data: {
      cfop: tipoEsp === 'DIRETA' ? '7102' : '7501', cst: cstExport, modelo: '55', serie: '1', natureza: tipoEsp === 'DIRETA' ? 'VENDA DE MERCADORIA ADQUIRIDA DE TERCEIROS' : 'EXPORTACAO', tipo: 'SAÍDA', chave: notaViva?.chave_acesso || '', // chave real só após emitir
      numero: numeroPrevisto,
      // Sinaliza quando o número é PROJETADO (pode mudar até o clique de emitir) vs FIXADO
      // (numero_nota já gravado — não muda mais). A tela usa isto para avisar o operador.
      numero_projetado: !notaViva && !r.numero_nota,
      data: r.data,
      emit: { nome: em.razao_social, fantasia: em.nome_fantasia, cnpj: em.cnpj, ie: em.ie,
        endereco: [[em.endereco, em.numero].filter(Boolean).join(', '), em.complemento, em.bairro].filter(Boolean).join(' '),
        cidade: em.cidade, uf: em.uf, cep: em.cep, fone: em.telefone, email: em.email },
      dest: { nome: r.dest_nome, doc: r.dest_doc, endereco: normalizarEnderecoEspelho([[r.dest_end, r.dest_num].filter(Boolean).join(', '), r.dest_bairro].filter(Boolean).join(' ')), cidade: r.dest_cidade, uf: r.dest_uf, cep: r.dest_cep, pais: r.dest_pais },
      itens: itens.rows,
      detExport: detExportPreview,
      tot_qcom: sumQcomFix(sumQcom), tot_qtrib: sumQcomFix(sumQtrib),
      vprod: Number(r.total_produtos || 0), desconto: Number(r.valor_desconto || 0), outras: Number(r.outras_despesas || 0),
      frete: Number(vol?.frete || 0), seguro: 0, vnf: Number(r.total_nota || 0),
      transportadora: r.transportadora_nome, placas: [r.placa_cav, r.placa_reb, r.placa_semi].filter(Boolean).join(' / '),
      // Faixa TRANSPORTADOR do DANFE — campos que passaram a ir no XML em 05/08/2026 e que o
      // espelho não mostrava. O responsável pelo frete entra aqui por pedido do operador: é
      // escolha dele, muda a nota, e conferir DEPOIS de autorizar não adianta mais.
      transportadora_cnpj: r.transportadora_cnpj || '',
      transportadora_ie: r.transportadora_ie || '',
      rntrc: r.transportadora_rntrc || '',
      modalidade_frete: r.modalidade_frete || '0',
      modalidade_frete_label: MOD_FRETE_LABEL[String(r.modalidade_frete || '0')] || String(r.modalidade_frete),
      // O CÓDIGO do país é o que o Siscomex lê (o texto engana: ver fix_paises_bacen_2026-08-05).
      dest_pais_cod: r.dest_pais_cod || '',
      volumes: vol,
      numero_fatura: r.numero_fatura || '',
      // 08/09/2026: o que REALMENTE vai para o campo NUMERAÇÃO da NF-e (ver nfe-export-payload.ts)
      // — a fatura comercial manda sempre que preenchida; a numeração manual da aba Volumes só
      // entra quando não há fatura vinculada ao processo. O espelho não mostrava nenhum dos dois,
      // e um processo podia ter fatura "040/2026" vinculada mas emitir com "112" (numeração
      // antiga da aba Volumes) sem ninguém perceber antes de autorizar.
      nvol_efetivo: r.numero_fatura || vol?.numeracao || '',
      nvol_origem: r.numero_fatura ? 'fatura' : (vol?.numeracao ? 'volumes' : null),
      // 22/09/2026: "DUE Nº" mostrava `chave_due` (a CHAVE de acesso, ex. 26CEF164987944) — campo
      // errado. O NÚMERO da DU-E (ex. 26BR000610445-0, o que sai no MIC/CRT) é `numero_due`,
      // digitado num campo SEPARADO na aba DUE/CRT. Processo com só numero_due preenchido
      // (comum) mostrava "—" no Espelho mesmo tendo o dado cadastrado. `due` agora é o número;
      // `chave_due` sai à parte.
      due: r.numero_due || '', chave_due: r.chave_due || '', registro: r.registro_exportacao || '', crt: r.crt || '', memorando: r.memorando_ref,
      // DADOS ADICIONAIS (02/09/2026, pedido do dono): o texto da aba "Dados adicionais" do
      // processo JA ia para o XML (infAdic/infCpl), mas o espelho nao o mostrava — o operador
      // conferia a nota sem ver o bloco "DA FIRMA" com os dados da industria, que e justamente
      // o que a aduana le. Conferir o que nao se ve nao e conferir.
      observacoes: r.observacoes || '',
      conforme: refs.rows,
      // UAT 2026-08-01 (#6): grupo de exportação (UFSaidaPais/xLocExporta/xLocDespacho) — os
      // campos que erraram no incidente de hoje (aduana de saída apontando cidade paraguaia) e
      // que o preview nunca mostrava. Mesmos campos que a checagem de emitirNfe já usa
      // (aduana_despacho/aduana_saida) + UF do emitente. Só exibição — não entra no payload aqui.
      grupoExportacao: { ufSaidaPais: em.uf || '', xLocExporta: r.aduana_saida || '', xLocDespacho: r.aduana_despacho || '' },
    } });
  } catch (e) { next(e); }
}
function sumQcomFix(n: number): number { return Number(n.toFixed(4)); }

// UAT 2026-08-01 (#5): quando o cadastro do cliente já traz o endereço terminado em vírgula
// (ex.: "CALLE NANAWA N 118 C/PANCHITO LOPEZ,"), a concatenação com o número/bairro em
// getEspelho gera vírgula dupla ("...LOPEZ,, 118 CENTRO"). Corrige SÓ a exibição do espelho —
// não mexe no dado gravado no cliente nem no payload real da NF-e (nfe-export-payload.ts).
function normalizarEnderecoEspelho(s: string): string {
  return String(s || '')
    .replace(/,\s*,+/g, ',')  // colapsa vírgulas repetidas
    .replace(/\s+,/g, ',')    // remove espaço antes de vírgula
    .replace(/\s{2,}/g, ' ')  // colapsa espaços duplicados
    .trim();
}

// Memorando de Exportação (documento de nível MEMORANDO — consolida TODOS os processos):
// exportador + notas/DU-E + produtos agregados + remetente fim específico + remessas do fabricante.
// Página 2 (conhecimento/CRT + representante) vem após a emissão do CRT.
export async function getMemorandoExport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; // memorando id
    const m = (await db.query(`
      SELECT m.referencia, to_char(m.data,'DD/MM/YYYY') AS data,
             f.nome AS forn_nome, f.endereco AS forn_end, f.numero AS forn_num, f.bairro AS forn_bairro,
             f.uf AS forn_uf, f.cep AS forn_cep, f.inscricao_estadual AS forn_ie, f.cnpj AS forn_cnpj, ci.nome AS forn_cidade
      FROM memorandos m JOIN fornecedores f ON f.id = m.fornecedor_id
      LEFT JOIN public.cidades ci ON ci.id = f.cidade_id WHERE m.id = $1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'Memorando não encontrado.' }); return; }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.uf, ce.cep, ce.telefone, ce.email, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const notas = (await db.query(`
      SELECT COALESCE(nf.numero, p.numero) AS numero,
             COALESCE(to_char(nf.criado_em AT TIME ZONE 'America/Campo_Grande','DD/MM/YYYY'), to_char(p.data,'DD/MM/YYYY')) AS data,
             p.registro_exportacao, p.chave_due, p.numero_due, nf.chave_acesso AS chave
      FROM processos p
      -- 01/12/2026: número e data da NF-e AUTORIZADA (a que a chave identifica). Antes saía o número do PROCESSO ao lado
      -- da chave da nota; quando a nota era reemitida com outro número, os dois não batiam (Cosmos 171, Aquidaban 24, Colorado 6).
      LEFT JOIN LATERAL (SELECT ns.numero, ns.chave_acesso, ns.criado_em FROM nfes_saida ns
                          WHERE ns.processo_id = p.id AND ns.tipo='EXPORTACAO' AND ns.status='AUTORIZADA'
                          ORDER BY ns.criado_em DESC LIMIT 1) nf ON true
      WHERE p.memorando_id = $1 AND p.ativo = true ORDER BY p.data, p.numero`, [id])).rows;
    const pais = (await db.query(`
      SELECT pa.nome_pt FROM processos p JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = c.pais_id WHERE p.memorando_id = $1 AND pa.nome_pt IS NOT NULL LIMIT 1`, [id])).rows[0]?.nome_pt || '';
    const produtos = (await db.query(`
      SELECT ip.ncm, ip.descricao, COALESCE(ip.unidade_tributaria, ip.unidade) AS unidade,
             COALESCE(ip.preco_unitario_trib, ip.valor_unitario) AS unitario,
             SUM(ip.quantidade) AS qtd, SUM(ip.valor_total) AS valor_total
      FROM itens_processo ip JOIN processos p ON p.id = ip.processo_id
      WHERE p.memorando_id = $1
      GROUP BY ip.ncm, ip.descricao, COALESCE(ip.unidade_tributaria, ip.unidade), COALESCE(ip.preco_unitario_trib, ip.valor_unitario)
      ORDER BY ip.descricao`, [id])).rows;
    const remessas = (await db.query(`
      SELECT ne.numero, ne.chave, ne.serie, to_char(ne.data_emissao,'DD/MM/YYYY') AS data,
             SUM(ce.quantidade) AS quantidade, MAX(nei.unidade) AS unidade
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id
      JOIN processos p ON p.id = ip.processo_id AND p.memorando_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE ce.origem = 'EXPORT'
      GROUP BY ne.numero, ne.chave, ne.serie, ne.data_emissao ORDER BY ne.numero`, [id])).rows;
    res.json({ success: true, data: {
      referencia: m.referencia, data: m.data, pais_destino: pais,
      emit: { razao_social: em.razao_social, cnpj: em.cnpj, ie: em.ie,
        endereco: [[em.endereco, em.numero].filter(Boolean).join(', '), em.bairro].filter(Boolean).join(' '),
        cidade: em.cidade, uf: em.uf, cep: em.cep, telefone: em.telefone, email: em.email },
      remetente: { nome: m.forn_nome, endereco: [m.forn_end, m.forn_num].filter(Boolean).join(', '),
        bairro: m.forn_bairro, cidade: m.forn_cidade, uf: m.forn_uf, cep: m.forn_cep, ie: m.forn_ie, cnpj: m.forn_cnpj },
      notas: notas.map((n: any) => ({ numero: n.numero, modelo: '55', serie: 'ÚNICA', data: n.data, chave: n.chave || '', due: n.numero_due || n.registro_exportacao || dueParaImpressao(n.chave_due) || '' })),
      produtos: produtos.map((p: any) => ({ qtd: Number(p.qtd), unidade: p.unidade, ncm: p.ncm, descricao: p.descricao, unitario: Number(p.unitario), valor_total: Number(p.valor_total) })),
      remessas: remessas.map((r: any) => ({ numero: r.numero, chave: r.chave, serie: r.serie, data: r.data, quantidade: Number(r.quantidade), unidade: r.unidade })),
    } });
  } catch (e) { next(e); }
}

// Relatório "NCM por Nota" — nível MEMORANDO (PAI): itens de TODOS os processos do
// memorando AGRUPADOS por NCM, com subtotais por NCM e total geral. Coluna NF = processo do item.
//
// 10/09/2026: no legado Delphi, este relatório saía só da NOTA selecionada no grid (uma NF por
// vez). A rotina daqui é GERAL (memorando inteiro) de propósito — reaproveitá-la em vez de manter
// duas versões. Para cobrir o caso do legado sem duplicar lógica, aceita `?processo_id=` opcional:
// presente, filtra para as NF(s) daquele processo só; ausente, mantém o memorando inteiro (padrão
// atual). O filtro é pedido explicitamente pelo operador antes de gerar (ver tela).
export async function getNcmNota(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; // memorando id
    const processoId = String(req.query.processo_id || '').trim() || null;
    const m = (await db.query(`SELECT referencia, to_char(data,'DD/MM/YYYY') AS data FROM memorandos WHERE id = $1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'Memorando não encontrado.' }); return; }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.uf, ce.cep, ce.telefone, ce.email, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const itens = (await db.query(`
      SELECT COALESCE(nf.numero, p.numero) AS nf, to_char(p.data,'DD/MM/YYYY') AS data, ip.ncm, ip.descricao, ip.unidade, ip.quantidade, ip.valor_total
      FROM itens_processo ip JOIN processos p ON p.id = ip.processo_id
      LEFT JOIN LATERAL (SELECT ns.numero FROM nfes_saida ns WHERE ns.processo_id = p.id AND ns.tipo='EXPORTACAO' AND ns.status='AUTORIZADA'
                          ORDER BY ns.criado_em DESC LIMIT 1) nf ON true
      WHERE p.memorando_id = $1 AND p.ativo = true AND ($2::uuid IS NULL OR p.id = $2::uuid)
      ORDER BY ip.ncm NULLS LAST, p.numero, ip.descricao`, [id, processoId])).rows;
    const map = new Map<string, any[]>();
    for (const it of itens) { const k = it.ncm || '—'; if (!map.has(k)) map.set(k, []); map.get(k)!.push(it); }
    const grupos = [...map.entries()].map(([ncm, its]) => ({
      ncm,
      itens: its.map((x: any) => ({ nf: x.nf, data: x.data, descricao: x.descricao, unidade: x.unidade, quantidade: Number(x.quantidade), valor_total: Number(x.valor_total) })),
      sub_qtd: its.reduce((s: number, x: any) => s + Number(x.quantidade || 0), 0),
      sub_total: its.reduce((s: number, x: any) => s + Number(x.valor_total || 0), 0),
    }));
    res.json({ success: true, data: {
      referencia: m.referencia, data: m.data,
      emit: { razao_social: em.razao_social, cnpj: em.cnpj, ie: em.ie,
        endereco: [[em.endereco, em.numero].filter(Boolean).join(', '), em.bairro].filter(Boolean).join(' '),
        cidade: em.cidade, uf: em.uf, cep: em.cep, telefone: em.telefone, email: em.email },
      grupos,
      total_qtd: itens.reduce((s: number, x: any) => s + Number(x.quantidade || 0), 0),
      total_valor: itens.reduce((s: number, x: any) => s + Number(x.valor_total || 0), 0),
    } });
  } catch (e) { next(e); }
}

// Carta de ciência ao fornecedor (indústria): na exportação indireta, a trading
// avisa cada fabricante de que suas mercadorias (fim específico) foram exportadas,
// referenciando as NFs de entrada + NF-e/DUE/CRT do processo. Uma carta por indústria.
export async function getCarta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = await db.query(`
      SELECT p.numero, p.numero_nota, p.chave_due, p.numero_due, p.crt, p.registro_exportacao, p.aduana_saida,
             m.referencia AS memorando_ref, cor.aduana_saida AS corredor_aduana
      FROM processos p JOIN memorandos m ON m.id = p.memorando_id
      LEFT JOIN public.corredores cor ON cor.codigo = p.corredor_codigo
      WHERE p.id = $1`, [id]);
    if (!p.rows.length) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const proc = p.rows[0];
    const emit = await db.query(`
      SELECT ce.razao_social, ce.nome_fantasia, ce.cnpj, ce.inscricao_estadual AS ie,
             ce.endereco, ce.numero, ce.complemento, ce.bairro, ce.uf, ce.cep, ce.telefone, ce.telefone2, ce.email,
             ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`);
    const em = emit.rows[0] || {};
    const forns = await db.query(`
      SELECT f.nome, f.endereco, f.numero AS num, f.bairro, f.cep, f.uf, ci.nome AS cidade,
             array_agg(DISTINCT ne.numero) AS nfs
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      JOIN fornecedores f ON f.id = ne.fornecedor_id
      LEFT JOIN public.cidades ci ON ci.id = f.cidade_id
      WHERE ce.origem = 'EXPORT'
      GROUP BY f.nome, f.endereco, f.numero, f.bairro, f.cep, f.uf, ci.nome
      ORDER BY f.nome`, [id]);
    const cartas = forns.rows.map((fr: any) => ({
      fornecedor: fr.nome,
      endereco: [[fr.endereco, fr.num].filter(Boolean).join(', '), fr.bairro].filter(Boolean).join(' '),
      cidade_uf: [fr.cidade, fr.uf].filter(Boolean).join(' - '),
      cep: fr.cep || '',
      ref_nfs: (fr.nfs || []).filter(Boolean).join(', '),
      nfe: proc.numero_nota || proc.numero,
      due: proc.numero_due || proc.registro_exportacao || dueParaImpressao(proc.chave_due) || '',
      crt: proc.crt || '',
      chave_due: proc.chave_due || '',
      memorando: proc.memorando_ref,
    }));
    res.json({ success: true, data: {
      local: proc.aduana_saida || proc.corredor_aduana || 'Ponta Porã',
      emitente: em.razao_social || 'COMERCIAL EXPORTADORA COLORADO LTDA',
      emitente_dados: {
        razao_social: em.razao_social || '', nome_fantasia: em.nome_fantasia || '', cnpj: em.cnpj || '', ie: em.ie || '',
        endereco: [[em.endereco, em.numero].filter(Boolean).join(', '), em.complemento].filter(Boolean).join(' '),
        bairro: em.bairro || '', cidade: em.cidade || '', uf: em.uf || '', cep: em.cep || '',
        telefone: em.telefone || '', telefone2: em.telefone2 || '', email: em.email || '',
      },
      cartas,
    } });
  } catch (e) { next(e); }
}

// Edita a quantidade exportada de um consumo (baixa PARCIAL da nota de entrada).
// Recalcula o item (= soma dos seus consumos) e os totais do processo.
export async function updateConsumo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id, itemId, consumoId } = req.params;
    const q = Number(req.body?.quantidade);
    if (!(q > 0)) { res.status(400).json({ success: false, message: 'Quantidade deve ser maior que zero.' }); return; }
    await db.transaction(async (c) => {
      // D-02/A-01: nada de escrita antes desta checagem.
      if (await processoTemNfeAtiva(c, id)) throw new Error('PROCESSO_COM_NFE_ATIVA');
      const cur = await c.query(`SELECT quantidade, nota_entrada_item_id FROM consumo_entrada WHERE id=$1 AND item_processo_id=$2`, [consumoId, itemId]);
      if (!cur.rows.length) throw new Error('NOT_FOUND');
      const old = Number(cur.rows[0].quantidade);
      // A-05 (UAT 2026-08-01): mesmo padrão de vincularCore (:499) — lock da linha de estoque
      // ANTES de ler o saldo. Sem isto, duas edições concorrentes de consumo do MESMO item
      // (ou uma edição concorrente com um vínculo novo) leem o mesmo saldo via MVCC e ambas
      // passam na checagem, gerando saldo negativo em v_saldo_entrada (não há CHECK/trigger).
      await c.query(`SELECT 1 FROM notas_entrada_itens WHERE id=$1 FOR UPDATE`, [cur.rows[0].nota_entrada_item_id]);
      const sal = await c.query(`SELECT qtd_em_estoque FROM v_saldo_entrada WHERE nota_entrada_item_id=$1`, [cur.rows[0].nota_entrada_item_id]);
      const disponivel = Number(sal.rows[0]?.qtd_em_estoque || 0) + old; // saldo restante + o que este consumo já ocupa
      if (q > disponivel + 1e-9) throw new Error('SALDO:' + disponivel);
      await c.query(`UPDATE consumo_entrada SET quantidade=$1 WHERE id=$2`, [q, consumoId]);
      // item = soma dos seus consumos; valor_total = qtd × unitário; trib = comercial
      await c.query(
        `UPDATE itens_processo SET
            quantidade = (SELECT COALESCE(SUM(quantidade),0) FROM consumo_entrada WHERE item_processo_id=$1),
            quantidade_trib = (SELECT COALESCE(SUM(quantidade),0) FROM consumo_entrada WHERE item_processo_id=$1),
            valor_total = ROUND((SELECT COALESCE(SUM(quantidade),0) FROM consumo_entrada WHERE item_processo_id=$1) * valor_unitario, 2)
          WHERE id=$1`, [itemId]);
      await recomputeProcessoTotais(c, id);
    });
    res.json({ success: true, message: 'Quantidade atualizada.' });
  } catch (e: any) {
    if (e?.message === 'PROCESSO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.' }); return; }
    if (e?.message === 'NOT_FOUND') { res.status(404).json({ success: false, message: 'Detalhe não encontrado.' }); return; }
    if (String(e?.message).startsWith('SALDO:')) { res.status(400).json({ success: false, message: `Quantidade acima do disponível (${e.message.split(':')[1]}).` }); return; }
    next(e);
  }
}

// Atualiza campos editáveis do item do processo (hoje: número do lote).
export async function updateItemProcesso(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id, itemId } = req.params;
    const { numero_lote, descricao, peso_liquido, peso_bruto, valor_unitario, validade_lote } = req.body as Record<string, any>;
    // D-02/A-01: nada de escrita antes desta checagem.
    if (await processoTemNfeAtiva(db, id)) {
      res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.' });
      return;
    }
    // Valor unitário editável (16/11/2026, pedido do operador). Vale para indireta e direta, e só antes
    // da NF-e (a checagem acima). valor_total = qtd × unitário (2 casas); o unitário tributável é
    // recalculado sobre o novo total; os totais do processo se recompõem. A nota de entrada não muda.
    if (valor_unitario !== undefined) {
      const vu = Number(valor_unitario);
      if (!(vu > 0) || !Number.isFinite(vu)) { res.status(400).json({ success: false, message: 'Valor unitário deve ser maior que zero.' }); return; }
      const out = await db.transaction(async (c: any) => {
        const r = await c.query(
          `UPDATE itens_processo SET
             valor_unitario = $1::numeric,
             valor_total = ROUND(quantidade * $1::numeric, 2),
             preco_unitario_trib = CASE WHEN COALESCE(quantidade_trib, 0) > 0
                                        THEN ROUND(ROUND(quantidade * $1::numeric, 2) / quantidade_trib, 6) ELSE $1::numeric END
           WHERE id = $2 AND processo_id = $3 RETURNING valor_unitario, valor_total`, [vu, itemId, id]);
        if (!r.rows.length) return null;
        await recomputeProcessoTotais(c, id);
        return r.rows[0];
      });
      if (!out) { res.status(404).json({ success: false, message: 'Item não encontrado.' }); return; }
      res.json({ success: true, message: 'Valor unitário atualizado.', data: out });
      return;
    }
    // Descrição e pesos do item (23/10/2026) — só em exportação DIRETA (7102), onde o item é digitado
    // (ex.: "TRATOR ESTEIRA MARCA CATERPILLAR MODELO D6 SERIE 10K4846 ANO 1974"). Sem nenhum
    // desses campos no corpo, o comportamento é o de sempre (só o lote). A descrição original
    // da nota de compra continua em notas_entrada_itens; aqui muda só a cópia do processo.
    const editaDescPeso = descricao !== undefined || peso_liquido !== undefined || peso_bruto !== undefined;
    if (editaDescPeso) {
      const t = (await db.query(`SELECT tipo_exportacao FROM processos WHERE id = $1`, [id])).rows[0]?.tipo_exportacao;
      if (t !== 'DIRETA') { res.status(400).json({ success: false, message: 'Descrição e peso do item só podem ser editados em exportação DIRETA (7102).' }); return; }
      const desc = descricao === undefined ? undefined : String(descricao).replace(/\s+/g, ' ').trim().toUpperCase();
      if (desc !== undefined && (desc.length < 1 || desc.length > 120)) { res.status(400).json({ success: false, message: 'Descrição deve ter de 1 a 120 caracteres.' }); return; }
      const numOuNull = (v: any) => (v === undefined || v === null || v === '') ? null : Number(v);
      const pl = numOuNull(peso_liquido), pb = numOuNull(peso_bruto);
      if ((pl !== null && !(pl >= 0)) || (pb !== null && !(pb >= 0))) { res.status(400).json({ success: false, message: 'Peso inválido.' }); return; }
      const up = await db.query(
        `UPDATE itens_processo SET
           descricao = COALESCE($1, descricao),
           peso_liquido = CASE WHEN $2::boolean THEN $3::numeric ELSE peso_liquido END,
           peso_bruto   = CASE WHEN $4::boolean THEN $5::numeric ELSE peso_bruto END,
           numero_lote  = CASE WHEN $6::boolean THEN $7 ELSE numero_lote END
         WHERE id = $8 AND processo_id = $9 RETURNING id`,
        [desc ?? null, peso_liquido !== undefined, pl, peso_bruto !== undefined, pb, numero_lote !== undefined, numero_lote || null, itemId, id]);
      if (!up.rows.length) { res.status(404).json({ success: false, message: 'Item não encontrado.' }); return; }
      res.json({ success: true, message: 'Item atualizado.' });
      return;
    }
    // Lote e validade do lote (17/11/2026 — Fatura Comercial / Fatura com Pallets por processo, como no
    // legado FatComercial.fr3/FatComPallet.fr3). Só altera o campo que veio no corpo: antes, um PUT sem
    // `numero_lote` apagava o lote.
    let val: string | null = null;
    if (validade_lote !== undefined && validade_lote !== null && validade_lote !== '') {
      val = String(validade_lote).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val) || Number.isNaN(Date.parse(val))) { res.status(400).json({ success: false, message: 'Validade do lote inválida.' }); return; }
    }
    const r = await db.query(
      `UPDATE itens_processo SET
         numero_lote   = CASE WHEN $1::boolean THEN $2 ELSE numero_lote END,
         validade_lote = CASE WHEN $3::boolean THEN $4::date ELSE validade_lote END
       WHERE id = $5 AND processo_id = $6 RETURNING id`,
      [numero_lote !== undefined, numero_lote || null, validade_lote !== undefined, val, itemId, id]);
    if (!r.rows.length) { res.status(404).json({ success: false, message: 'Item não encontrado.' }); return; }
    res.json({ success: true, message: 'Item atualizado.' });
  } catch (e) { next(e); }
}

// Agrega os volumes (transp/vol) dos XMLs das notas de entrada consumidas pelo
// processo — pra preencher a aba Volumes "trazendo do XML".
export async function getVolumesXml(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    // Correção UAT 2026-08-01 (#4): antes somava vol/valor da nota INTEIRA mesmo quando o
    // processo consumiu só uma FRAÇÃO dela (30% consumido levava 100% do peso pro MIC/CRT).
    // qtd_consumida = soma do que ESTE processo tirou desta nota (consumo_entrada);
    // qtd_comprada = soma de tudo que a nota tem (notas_entrada_itens) — mesmo padrão de
    // subquery já usado em gerarObservacoes/listEstoqueDisponivel.
    const notas = await db.query(`
      SELECT ne.id, ne.xml_conteudo, ne.valor_produtos,
             SUM(ce.quantidade) AS qtd_consumida,
             (SELECT COALESCE(SUM(quantidade),0) FROM notas_entrada_itens nn WHERE nn.nota_entrada_id = ne.id) AS qtd_comprada
      FROM consumo_entrada ce
      JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
      WHERE ce.origem = 'EXPORT' AND ne.xml_conteudo IS NOT NULL
      GROUP BY ne.id, ne.xml_conteudo, ne.valor_produtos`, [id]);
    let q = 0, pl = 0, pb = 0, val = 0, fr = 0; let especie = '', marca = '', numeracao = '';
    for (const n of notas.rows) {
      try {
        const nf = parseNFe(n.xml_conteudo); const v = nf.vol || ({} as any);
        const qtdComprada = Number(n.qtd_comprada || 0);
        const qtdConsumida = Number(n.qtd_consumida || 0);
        // Guarda contra divisão por zero (nota sem itens cadastrados = fator 0, não NaN).
        const fator = qtdComprada > 0 ? qtdConsumida / qtdComprada : 0;
        q += Number(v.quantidade || 0) * fator; pl += Number(v.peso_liquido || 0) * fator; pb += Number(v.peso_bruto || 0) * fator;
        val += Number(n.valor_produtos || 0) * fator;
        // NÃO ratear: natureza deste frete está em dúvida (dono confirma com o operador) — deixado
        // intocado de propósito, ver missão UAT 2026-08-01/#4.
        fr += Number(nf.frete || 0);
        if (!especie && v.especie) especie = v.especie;
        if (!marca && v.marca) marca = v.marca;
        if (!numeracao && v.numeracao) numeracao = v.numeracao;
      } catch { /* ignora nota sem vol parseável */ }
    }
    res.json({ success: true, data: {
      quantidade: q || null, especie: especie || 'VOLUMES', marca: marca || 'DIVERSAS', numeracao: numeracao || '',
      peso_liquido: pl || null, peso_bruto: pb || null, valor: val || null, frete: fr || null,
      fontes: notas.rows.length,
    } });
  } catch (e) { next(e); }
}

export async function desvincularItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id, itemId } = req.params;
    await db.transaction(async (c) => {
      // D-02/A-01: nada de escrita antes desta checagem — é justamente aqui que o bug
      // original devolvia mercadoria com NF-e autorizada ao estoque (ver war-game Fase 1).
      if (await processoTemNfeAtiva(c, id)) throw new Error('PROCESSO_COM_NFE_ATIVA');
      // itens_processo apaga; consumo_entrada cai por CASCADE (item_processo_id) → devolve saldo
      await c.query(`DELETE FROM itens_processo WHERE id=$1 AND processo_id=$2`, [itemId, id]);
      await recomputeProcessoTotais(c, id);
    });
    res.json({ success: true, message: 'Item desvinculado (saldo devolvido ao estoque).' });
  } catch (e: any) {
    if (e?.message === 'PROCESSO_COM_NFE_ATIVA') { res.status(409).json({ success: false, error: 'PROCESSO_COM_NFE_ATIVA', message: 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.' }); return; }
    next(e);
  }
}

/**
 * GET /api/processos/:id/docs-impressao — dados das impressões POR PROCESSO (17/11/2026), portadas do
 * legado Delphi (uManifestos, exportação indireta): FatComercial.fr3, PackList.fr3 e FatComPallet.fr3
 * (layouts em docs/legado_reports). Os três usam os mesmos dados; a tela escolhe o layout.
 * Diferença deliberada do legado: quantidade, unidade e preço vêm do par COMERCIAL, coerentes entre si
 * (o .fr3 misturava PED_QUANT com PED_PREUNITRIB — mesmo erro já corrigido na Fatura Agregada em 01/08/2026).
 */
export async function getDocsImpressao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = (await db.query(`
      SELECT p.numero, p.numero_fatura, p.data, to_char(p.data, 'DD/MM/YYYY') AS data_fmt,
             cl.razao_social AS dest_nome, cl.documento AS dest_doc, cl.endereco AS dest_end, cl.numero AS dest_num,
             cl.cidade AS dest_cidade, cl.uf AS dest_uf, pa.nome_pt AS dest_pais
        FROM processos p
        LEFT JOIN clientes cl ON cl.id = p.cliente_id
        LEFT JOIN public.paises pa ON pa.id = cl.pais_id
       WHERE p.id = $1`, [id])).rows[0];
    if (!p) { res.status(404).json({ success: false, message: 'Processo não encontrado.' }); return; }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ci.nome AS cidade
        FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const itens = (await db.query(`
      SELECT ip.quantidade, ip.unidade, ip.ncm, ip.descricao, ip.numero_lote,
             to_char(ip.validade_lote, 'DD/MM/YYYY') AS validade, ip.valor_unitario, ip.valor_total,
             ip.peso_liquido, ip.peso_bruto, pr.codigo_barras AS ean
        FROM itens_processo ip LEFT JOIN produtos pr ON pr.id = ip.produto_id
       WHERE ip.processo_id = $1 ORDER BY ip.sequencia`, [id])).rows;
    const volumes = (await db.query(`
      SELECT quantidade, especie, marca, numeracao, peso_liquido, peso_bruto
        FROM processo_volumes WHERE processo_id = $1 ORDER BY criado_em`, [id])).rows;
    const n = (v: any) => Number(v || 0);
    const total = Math.round(itens.reduce((s: number, x: any) => s + n(x.valor_total), 0) * 100) / 100;
    const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const dt = p.data ? new Date(p.data) : null;
    res.json({ success: true, data: {
      numero: p.numero_fatura || String(p.numero), processo: p.numero, data: p.data_fmt,
      local_data: dt ? `${(em.cidade || '').toUpperCase()}, ${dt.getUTCDate()} de ${meses[dt.getUTCMonth()]} de ${dt.getUTCFullYear()}` : '',
      remitente: { nome: em.razao_social, endereco: [em.endereco, em.numero].filter(Boolean).join(', '), bairro: em.bairro,
        cep: em.cep, cidade: em.cidade, uf: em.uf, cnpj: em.cnpj, ie: em.ie },
      destinatario: { nome: p.dest_nome, ruc: p.dest_doc || '', endereco: [p.dest_end, p.dest_num].filter(Boolean).join(', '),
        cidade: p.dest_cidade, uf: p.dest_uf, pais: p.dest_pais },
      itens: itens.map((x: any) => ({
        quant: n(x.quantidade), und: x.unidade || '', ncm: x.ncm || '', ean: x.ean || '', descricao: x.descricao,
        lote: x.numero_lote || '', validade: x.validade || '', vl_unit: n(x.valor_unitario), total: n(x.valor_total),
        peso_liquido: x.peso_liquido == null ? null : n(x.peso_liquido), peso_bruto: x.peso_bruto == null ? null : n(x.peso_bruto),
      })),
      volumes: volumes.map((v: any) => ({ quantidade: n(v.quantidade), especie: v.especie || '', marca: v.marca || '',
        numeracao: v.numeracao || '', peso_liquido: n(v.peso_liquido), peso_bruto: n(v.peso_bruto) })),
      valor_total: total, valor_extenso: porExtenso(total),
    } });
  } catch (e) { next(e); }
}

/**
 * GET /api/processos/dashboard-bi?de&ate&cde&cate — números do PERÍODO para o painel BI (18/11/2026).
 * Complementa GET /processos/dashboard (operacional: ação agora, prazo, esteira — não dependem de
 * período). [de, ate] = período escolhido; [cde, cate] = período de COMPARAÇÃO calculado pela tela
 * (mês até hoje × mesmo trecho do mês anterior; ano até hoje × mesmo trecho do ano anterior;
 * N dias × N dias anteriores). Comparar mês parcial com mês cheio era o defeito do card antigo.
 *
 * Data de referência da exportação = data da NF-e AUTORIZADA (o fato fiscal), não a do processo.
 */
export async function dashboardBI(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const dt = (v: any) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
    const de = dt(req.query.de), ate = dt(req.query.ate), cde = dt(req.query.cde), cate = dt(req.query.cate);
    if (!de || !ate || de > ate) { res.status(400).json({ success: false, message: 'Período inválido.' }); return; }

    // NF-e de exportação autorizada por processo (a mais recente) — base de "exportado".
    const NFE_OK = `
      SELECT DISTINCT ON (n.processo_id) n.processo_id, n.numero, n.criado_em::date AS dia
        FROM nfes_saida n WHERE n.tipo = 'EXPORTACAO' AND n.status = 'AUTORIZADA'
       ORDER BY n.processo_id, n.criado_em DESC`;

    async function janela(a: string, b: string) {
      const exp = (await db.query(`
        WITH ok AS (${NFE_OK})
        SELECT COALESCE(SUM(p.total_nota), 0)::float8 AS valor, COUNT(*)::int AS notas,
               COUNT(DISTINCT p.cliente_id)::int AS importadores
          FROM ok JOIN processos p ON p.id = ok.processo_id
         WHERE p.ativo AND ok.dia BETWEEN $1::date AND $2::date`, [a, b])).rows[0];
      const comp = (await db.query(`
        SELECT COALESCE(SUM(valor_total), 0)::float8 AS valor, COUNT(*)::int AS notas
          FROM notas_entrada WHERE ativo AND data_emissao::date BETWEEN $1::date AND $2::date`, [a, b])).rows[0];
      // Dias entre a emissão da nota de COMPRA e a NF-e de exportação, por consumo exportado no período.
      const lt = (await db.query(`
        WITH ok AS (${NFE_OK})
        SELECT COUNT(*)::int AS n,
               COALESCE(AVG(ok.dia - ne.data_emissao::date), 0)::float8 AS media,
               COALESCE(percentile_cont(0.9) WITHIN GROUP (ORDER BY ok.dia - ne.data_emissao::date), 0)::float8 AS p90
          FROM consumo_entrada ce
          JOIN itens_processo ip ON ip.id = ce.item_processo_id
          JOIN ok ON ok.processo_id = ip.processo_id
          JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
          JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
         WHERE ce.origem = 'EXPORT' AND ne.data_emissao IS NOT NULL
           AND ok.dia BETWEEN $1::date AND $2::date`, [a, b])).rows[0];
      // Retrabalho na SEFAZ: números de NF-e autorizados no período que tiveram ≥1 rejeição antes.
      const rt = (await db.query(`
        WITH aut AS (
          SELECT numero, MIN(criado_em) AS em FROM nfes_saida
           WHERE tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND criado_em::date BETWEEN $1::date AND $2::date
           GROUP BY numero)
        SELECT COUNT(*)::int AS autorizadas,
               COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM nfes_saida r WHERE r.numero = aut.numero AND r.tipo = 'EXPORTACAO'
                                                 AND r.status = 'REJEITADA' AND r.criado_em < aut.em))::int AS com_rejeicao
          FROM aut`, [a, b])).rows[0];
      const interno = (await db.query(`
        SELECT COALESCE(SUM(ce.quantidade * nei.valor_unitario), 0)::float8 AS valor
          FROM consumo_entrada ce
          JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
          JOIN vendas_locais_itens vli ON vli.id = ce.item_venda_local_id
          JOIN vendas_locais vl ON vl.id = vli.venda_id
         WHERE ce.origem = 'INTERNO' AND vl.data::date BETWEEN $1::date AND $2::date`, [a, b])).rows[0];
      return {
        exportado: { valor: exp.valor, notas: exp.notas, importadores: exp.importadores, ticket: exp.notas ? exp.valor / exp.notas : 0 },
        comprado: comp, interno: interno.valor,
        lead_time: { amostras: lt.n, media: lt.media, p90: lt.p90 },
        retrabalho: { autorizadas: rt.autorizadas, com_rejeicao: rt.com_rejeicao },
      };
    }

    const atual = await janela(de, ate);
    const comparacao = cde && cate ? await janela(cde, cate) : null;

    // Motivos de rejeição no período (o que mais trava o caminhão).
    const motivos = (await db.query(`
      SELECT COALESCE(acbr_status, '?') AS cstat, LEFT(COALESCE(motivo_rejeicao, ''), 140) AS motivo, COUNT(*)::int AS n
        FROM nfes_saida WHERE tipo = 'EXPORTACAO' AND status = 'REJEITADA' AND criado_em::date BETWEEN $1::date AND $2::date
       GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 4`, [de, ate])).rows;

    // Concentração por importador no período (top 5 + demais).
    const imp = (await db.query(`
      WITH ok AS (${NFE_OK})
      SELECT COALESCE(c.razao_social, '—') AS nome, SUM(p.total_nota)::float8 AS valor, COUNT(*)::int AS notas
        FROM ok JOIN processos p ON p.id = ok.processo_id LEFT JOIN clientes c ON c.id = p.cliente_id
       WHERE p.ativo AND ok.dia BETWEEN $1::date AND $2::date
       GROUP BY 1 ORDER BY 2 DESC`, [de, ate])).rows;
    const soma = (xs: any[], k: string) => xs.reduce((s: number, x: any) => s + Number(x[k] || 0), 0);
    const importadores = [...imp.slice(0, 5),
      ...(imp.length > 5 ? [{ nome: `Demais (${imp.length - 5})`, valor: soma(imp.slice(5), 'valor'), notas: soma(imp.slice(5), 'notas'), outros: true }] : [])];

    // Fornecedores (indústrias) do período: comprado e quanto dessas compras já foi exportado.
    const forn = (await db.query(`
      WITH it AS (
        SELECT ne.id AS nota, COALESCE(f.nome, ne.emitente_nome, '—') AS nome,
               COALESCE(nei.valor_total, 0) AS custo,
               CASE WHEN COALESCE(nei.quantidade, 0) = 0 THEN 0 ELSE COALESCE(nei.valor_total, 0) / nei.quantidade END * s.qtd_exportada AS exportado
          FROM notas_entrada ne
          LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
          JOIN notas_entrada_itens nei ON nei.nota_entrada_id = ne.id
          JOIN v_saldo_entrada s ON s.nota_entrada_item_id = nei.id
         WHERE ne.ativo AND ne.data_emissao::date BETWEEN $1::date AND $2::date)
      SELECT nome, SUM(custo)::float8 AS comprado, SUM(exportado)::float8 AS exportado, COUNT(DISTINCT nota)::int AS notas
        FROM it GROUP BY 1 ORDER BY 2 DESC LIMIT 6`, [de, ate])).rows;

    // Série mensal: 12 meses até o mês de `ate`, e os mesmos meses do ano anterior.
    const serie = (await db.query(`
      WITH ok AS (${NFE_OK}),
      tot AS (SELECT date_trunc('month', ok.dia)::date AS m, SUM(p.total_nota) AS v
                FROM ok JOIN processos p ON p.id = ok.processo_id WHERE p.ativo GROUP BY 1),
      meses AS (SELECT generate_series(date_trunc('month', $1::date) - interval '11 months', date_trunc('month', $1::date), interval '1 month')::date AS m)
      SELECT to_char(meses.m, 'YYYY-MM') AS mes,
             COALESCE(a.v, 0)::float8 AS valor, COALESCE(b.v, 0)::float8 AS valor_ano_anterior
        FROM meses
        LEFT JOIN tot a ON a.m = meses.m
        LEFT JOIN tot b ON b.m = (meses.m - interval '1 year')::date
       ORDER BY meses.m`, [ate])).rows;

    res.json({ success: true, data: {
      periodo: { de, ate, cde, cate }, atual, comparacao, motivos_rejeicao: motivos,
      importadores, fornecedores: forn, serie_mensal: serie, gerado_em: new Date().toISOString(),
    } });
  } catch (e) { next(e); }
}
