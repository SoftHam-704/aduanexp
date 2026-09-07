import { Request, Response, NextFunction } from 'express';
import { gerarXlsx } from '../../shared/xlsx';

// CHAVEAMENTO DE NOTAS — prova de fim específico apresentada à SEFAZ.
//
// Ofício do dono (2026-08-01): "esse documento é apresentado na SEFAZ para ajudar na
// conferência se a nota de entrada foi exportada integralmente".
// A nota da indústria saiu com CFOP 5501/6501, sem ICMS, sob a promessa de exportação.
// Aqui se demonstra, item a item, que a promessa foi cumprida.
//
// A planilha entregue tem exatamente as 6 colunas do legado, nesta ordem — foi conferida
// contra um arquivo real (CHAVEAMENTO.xlsx, 170 linhas, 20 notas):
//   NFE | NFE_CHAVE | SEQSAI | NOTA DE COMPRA | SEQENTR | QTD. TRIB.

const COLUNAS = ['NFE', 'NFE_CHAVE', 'SEQSAI', 'NOTA DE COMPRA', 'SEQENTR', 'QTD. TRIB.'];

/** As 6 colunas, para os processos informados.
 *
 *  ⚠️ SEQSAI é RENUMERADO (1..N por nota), não é `itens_processo.sequencia`.
 *  Motivo, descoberto no UAT de 2026-08-01: `sequencia` é herdada do XML de ENTRADA —
 *  no processo 2 valia 2 e 3, enquanto o `nItem` realmente transmitido na NF-e era 1 e 2.
 *  Como a SEFAZ confere esta planilha CONTRA O XML AUTORIZADO, usar `sequencia` produziria
 *  "item 3" de uma nota que só tem 2 itens — o documento que existe para provar
 *  conformidade seria reprovado na conferência.
 *  A ordenação abaixo é a MESMA que o construtor do payload usa para emitir os itens
 *  (processos.controller.ts: ORDER BY COALESCE(sequencia_xml, sequencia), sequencia),
 *  então o row_number reproduz o nItem transmitido.
 *
 *  SEQENTR é o nº do item no XML de ENTRADA (`notas_entrada_itens.numero_item`) — esse
 *  sim é o valor do documento de origem e não se renumera.
 *
 *  ⚠️ QTD. TRIB. é a quantidade na unidade TRIBUTÁVEL (uTrib), não na comercial.
 *  Corrigido em 05/08/2026 (apontado pelo operador): a coluna se chamava "QTD. TRIB." mas
 *  entregava `ce.quantidade`, que está em unidade COMERCIAL. Quando uCom = uTrib (M2→M2,
 *  UN→UN) os números coincidem e o defeito passa despercebido; quando divergem, não —
 *  na carga real da Colorado, 75 UN de válvula equivalem a 1,996 KG (37× de diferença).
 *  É a mesma distinção que causou a rejeição 629 na emissão: preço/quantidade comercial e
 *  tributável são grandezas diferentes.
 *
 *  A conversão é PROPORCIONAL ao consumo, não a quantidade tributável cheia do item: o
 *  processo pode consumir só parte da nota de entrada (baixa parcial). O fator sai do
 *  próprio item de entrada (qTrib/qCom), que é como o XML de origem declarou a relação.
 *  Sem `quantidade_trib` ou com `quantidade` zerada, mantém o valor consumido — nunca
 *  divide por zero nem inventa número num documento fiscal.
 */
async function linhasDoChaveamento(db: any, processoIds: string[]): Promise<any[]> {
  if (!processoIds.length) return [];
  return (await db.query(`
    WITH sai AS (
      SELECT ip.id, ip.processo_id,
             row_number() OVER (PARTITION BY ip.processo_id
                                ORDER BY COALESCE(ip.sequencia_xml, ip.sequencia), ip.sequencia) AS seqsai
        FROM itens_processo ip
       WHERE ip.processo_id = ANY($1::uuid[])
    )
    -- 14/08/2026: era p.numero (nº do PROCESSO). Funcionou enquanto processo e NF-e tinham
    -- sempre o mesmo número; deixou de valer quando a REEMISSÃO passou a avançar a série fiscal
    -- (processo 17370 → NF-e 17374). A planilha saía com NFE=17370 ao lado de uma CHAVE que
    -- contém 17374 — o documento que prova fim específico contradizendo a si mesmo na frente da
    -- SEFAZ. O número tem que vir da MESMA linha de onde vem a chave.
    SELECT COALESCE(ns.numero, p.numero) AS nfe,
           ns.chave_acesso       AS nfe_chave,
           sai.seqsai::int       AS seqsai,
           ne.chave              AS nota_compra,
           nei.numero_item::int  AS seqentr,
           CASE
             WHEN nei.quantidade_trib IS NULL OR COALESCE(nei.quantidade, 0) = 0 THEN ce.quantidade
             ELSE round(ce.quantidade * nei.quantidade_trib / nei.quantidade, 4)
           END                   AS qtd_trib,
           nei.unidade_trib      AS und_trib
      FROM sai
      JOIN itens_processo ip       ON ip.id = sai.id
      JOIN processos p             ON p.id = ip.processo_id
      -- LATERAL: um processo pode ter mais de uma NF-e; sem isto o JOIN multiplicaria linhas.
      LEFT JOIN LATERAL (
        SELECT x.chave_acesso, x.numero FROM nfes_saida x
         WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA'
         ORDER BY x.criado_em DESC LIMIT 1) ns ON true
      JOIN consumo_entrada ce      ON ce.item_processo_id = ip.id
      JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
      JOIN notas_entrada ne        ON ne.id = nei.nota_entrada_id
     ORDER BY p.numero, sai.seqsai, nei.numero_item`, [processoIds])).rows;
}

async function processoIdsDo(db: any, chaveamentoId: string): Promise<string[]> {
  return (await db.query(`SELECT processo_id FROM chaveamento_processos WHERE chaveamento_id = $1`,
    [chaveamentoId])).rows.map((r: any) => r.processo_id);
}

/** GET /api/chaveamento — lista os lotes. */
export async function listChaveamentos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT c.id, c.numero, c.observacao, to_char(c.criado_em,'DD/MM/YYYY') AS criado,
             c.criado_em AS criado_iso,
             (SELECT count(*) FROM chaveamento_processos cp WHERE cp.chaveamento_id = c.id)::int AS processos,
             -- Mesma correção de 14/08: o rótulo diz "notas", então tem que ser o nº da NF-e
             -- autorizada, não o do processo (divergem após reemissão). COALESCE cobre o
             -- processo cuja nota foi cancelada e ainda não reemitida.
             (SELECT string_agg(COALESCE(ns.numero, p.numero)::text, '/' ORDER BY COALESCE(ns.numero, p.numero))
                FROM chaveamento_processos cp
                JOIN processos p ON p.id = cp.processo_id
                LEFT JOIN LATERAL (
                  SELECT x.numero FROM nfes_saida x
                   WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA'
                   ORDER BY x.criado_em DESC LIMIT 1) ns ON true
               WHERE cp.chaveamento_id = c.id) AS notas
        FROM chaveamentos c
       WHERE c.ativo = true
       ORDER BY c.numero DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/chaveamento/proximo-numero — sequencial de controle interno (sem data, por
 *  decisão do dono: "a sequência é controle interno e não precisa ter data"). */
export async function proximoNumero(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`SELECT COALESCE(MAX(numero),0)+1 AS prox FROM chaveamentos`);
    res.json({ success: true, data: { proximo: Number(r.rows[0].prox) } });
  } catch (e) { next(e); }
}

/** GET /api/chaveamento/processos-disponiveis[?chaveamento_id=]
 *
 *  Regra do dono (2026-08-01), a mesma já aplicada a MIC, CRT e Fatura: em registro NOVO
 *  aparecem só os processos ainda não chaveados; EDITANDO, só os deste chaveamento.
 *  O legado não conseguia fazer isso — guardava as notas como texto ("16793/16794/…"), então
 *  a relação não existia como dado e nada impedia a mesma nota de entrar em dois lotes.
 *
 *  Exige NF-e AUTORIZADA — aqui não é política, é necessidade física: a planilha carrega a
 *  CHAVE DE ACESSO, que só existe depois da autorização. Processo sem nota autorizada
 *  produziria linha com chave vazia, que não prova nada na SEFAZ.
 */
export async function processosDisponiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cid = String(req.query.chaveamento_id || '') || null;
    const rows = (await req.db!.query(`
      -- "numero" aqui é o que a tela rotula como "NF-e N" na hora de escolher as notas. Precisa
      -- ser o nº da NOTA (nfes_saida), não o do processo: depois de uma reemissão eles divergem,
      -- e o operador procurava na lista o número que a SEFAZ autorizou sem encontrar (o item
      -- estava lá, com o número antigo). "numero_processo" fica ao lado para conferência.
      SELECT p.id, COALESCE(ns.numero, p.numero) AS numero, p.numero AS numero_processo,
             to_char(p.data,'DD/MM/YYYY') AS data, p.data AS data_iso,
             p.total_nota, cl.razao_social AS cliente_nome, cp.chaveamento_id,
             ns.chave_acesso
        FROM processos p
        JOIN clientes cl ON cl.id = p.cliente_id
        JOIN LATERAL (
          SELECT x.chave_acesso, x.numero FROM nfes_saida x
           WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA'
           ORDER BY x.criado_em DESC LIMIT 1) ns ON true
        LEFT JOIN chaveamento_processos cp ON cp.processo_id = p.id
       WHERE p.ativo = true
         AND (($1::uuid IS NULL AND cp.chaveamento_id IS NULL) OR cp.chaveamento_id = $1::uuid)
       ORDER BY p.numero DESC`, [cid])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** POST /api/chaveamento/linhas { processo_ids } — o "Processar" do legado: mostra as
 *  linhas antes de gravar, para o operador conferir. */
export async function previewLinhas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ids: string[] = req.body?.processo_ids || [];
    const linhas = await linhasDoChaveamento(req.db!, ids);
    const notas = [...new Set(linhas.map((l: any) => String(l.nfe)))];
    res.json({ success: true, data: { colunas: COLUNAS, linhas, notas: notas.join('/') } });
  } catch (e) { next(e); }
}

/** GET /api/chaveamento/:id — o lote gravado + suas linhas. */
export async function getChaveamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const c = (await db.query(`SELECT id, numero, observacao, to_char(criado_em,'DD/MM/YYYY') AS criado
                                 FROM chaveamentos WHERE id = $1`, [req.params.id])).rows[0];
    if (!c) { res.status(404).json({ success: false, message: 'Chaveamento não encontrado.' }); return; }
    const ids = await processoIdsDo(db, c.id);
    const linhas = await linhasDoChaveamento(db, ids);
    res.json({ success: true, data: { ...c, processo_ids: ids, colunas: COLUNAS, linhas,
      notas: [...new Set(linhas.map((l: any) => String(l.nfe)))].join('/') } });
  } catch (e) { next(e); }
}

/** GET /api/chaveamento/:id/xlsx — a planilha entregue à SEFAZ.
 *  Sem número e sem data no conteúdo: o arquivo do legado traz só as 6 colunas. */
export async function baixarXlsx(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    // `id` no SELECT não é decorativo: sem ele c.id era undefined, processoIdsDo devolvia []
    // e a planilha saía com o cabeçalho e mais nada — sem erro nenhum, que é o pior modo de falhar.
    const c = (await db.query(`SELECT id, numero FROM chaveamentos WHERE id = $1`, [req.params.id])).rows[0];
    if (!c) { res.status(404).json({ success: false, message: 'Chaveamento não encontrado.' }); return; }
    const processoIds = await processoIdsDo(db, c.id);
    const linhas = await linhasDoChaveamento(db, processoIds);
    if (!linhas.length) {
      res.status(409).json({ success: false, error: 'CHAVEAMENTO_VAZIO',
        message: 'Este chaveamento não produziu nenhuma linha — verifique se as notas têm vínculo com as notas de entrada.' });
      return;
    }
    const matriz: any[][] = [COLUNAS, ...linhas.map((l: any) => [
      Number(l.nfe), l.nfe_chave || '', Number(l.seqsai),
      l.nota_compra || '', Number(l.seqentr), Number(l.qtd_trib),
    ])];
    // QTD. TRIB. (6ª coluna, índice 5) sai com 4 casas fixas — sem o formato o Excel
    // mostraria "57" onde o valor é 57,0000, escondendo a precisão numa planilha que a
    // SEFAZ confere item a item contra o XML autorizado.
    const buf = gerarXlsx('CHAVEAMENTO', matriz, { decimais4: [5] });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="CHAVEAMENTO-${c.numero}.xlsx"`);
    res.send(buf);
  } catch (e) { next(e); }
}

/** POST /api/chaveamento { numero, processo_ids, observacao } */
export async function createChaveamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const body = req.body || {};
    const ids: string[] = Array.isArray(body.processo_ids) ? body.processo_ids : [];
    if (!ids.length) { res.status(400).json({ success: false, message: 'Selecione ao menos uma nota.' }); return; }

    const id = await db.transaction(async (c: any) => {
      // A-04: proximo-numero faz MAX+1 e não é atômico — dois operadores leem o mesmo máximo.
      await c.query("SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':chaveamento_numero'))");
      const numero = Number(body.numero) > 0
        ? Number(body.numero)
        : Number((await c.query(`SELECT COALESCE(MAX(numero),0)+1 AS p FROM chaveamentos`)).rows[0].p);
      const ins = await c.query(
        `INSERT INTO chaveamentos (numero, observacao) VALUES ($1, $2) RETURNING id`,
        [numero, body.observacao || null]);
      const novoId = ins.rows[0].id;
      for (const pid of ids)
        await c.query(`INSERT INTO chaveamento_processos (chaveamento_id, processo_id) VALUES ($1, $2)`, [novoId, pid]);
      return novoId;
    });

    const c = (await db.query(`SELECT id, numero FROM chaveamentos WHERE id = $1`, [id])).rows[0];
    res.json({ success: true, data: c });
  } catch (e: any) {
    // A-10: sem esta tradução o número (ou a nota) repetido subia como 500 com a mensagem crua
    // do Postgres e o operador perdia a seleção inteira. Aconteceu ao vivo no MIC em 01/08.
    if (e?.code === '23505') {
      const nota = /processo/.test(String(e?.constraint || ''));
      res.status(409).json({
        success: false,
        error: nota ? 'NOTA_JA_CHAVEADA' : 'NUMERO_CHAVEAMENTO_DUPLICADO',
        message: nota
          ? 'Uma das notas selecionadas já pertence a outro chaveamento. Atualize a lista (F5) e tente de novo.'
          : 'Já existe chaveamento com o número informado. Confira a numeração e tente de novo.',
      });
      return;
    }
    next(e);
  }
}

/** DELETE /api/chaveamento/:id — remove o lote e LIBERA as notas (cascade na relação). */
export async function deleteChaveamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await req.db!.query(`DELETE FROM chaveamentos WHERE id = $1`, [req.params.id]);
    res.json({ success: true });
  } catch (e) { next(e); }
}
