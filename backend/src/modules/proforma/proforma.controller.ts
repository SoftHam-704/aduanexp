/**
 * Factura Proforma — serviço AVULSO (dono, 08/08/2026).
 *
 * O lojista/fabricante manda um ORÇAMENTO; a exportadora lança os itens e imprime a proforma, que
 * é proposta comercial — não documento fiscal. Ver `docs/PROFORMA_ESTUDO.md`.
 *
 * 🔴 A fronteira do módulo: nada aqui escreve em `produtos`, `consumo_entrada`, `itens_processo`
 * ou `processos`. Item sem cadastro é o caso NORMAL. A única ponte com o resto do sistema é a
 * LEITURA do histórico de compras para sugerir NCM (D-P6), e ela degrada para zero.
 */
import { Request, Response, NextFunction } from 'express';
import { resolverNcm, gravarMemoria, fabricanteKey } from './ncm-resolver';
import { valorPorExtenso } from './valor-extenso';
import { magicLoad, magicLoadTexto } from './magic-load';
import { disponivel as iaDisponivel } from '../../services/ai.service';

const COLS = [
  'data', 'importador_id', 'importador_nome', 'importador_doc', 'importador_endereco',
  'fabricante_nome', 'fabricante_doc', 'pedido_origem',
  'incoterm_id', 'incoterm_sigla', 'forma_pagamento', 'moeda_id', 'moeda_simbolo',
  'volumes_qtd', 'volumes_especie', 'peso_bruto', 'peso_liquido', 'transporte',
  'porto_embarque', 'porto_destino', 'fronteira_cruze', 'pais_origem', 'pais_destino',
  'valor_frete', 'observacoes',
];
const norm = (v: any) => (v === '' ? null : v);
/** Só as colunas que vieram no corpo — mesma proteção do MDF-e: `undefined` viraria NULL e
 *  estouraria coluna NOT NULL DEFAULT, e o PUT parcial apagaria campo ausente. */
function recortar(body: Record<string, any>, cols: string[]) {
  const presentes = cols.filter((k) => Object.prototype.hasOwnProperty.call(body, k));
  return { cols: presentes, vals: presentes.map((k) => norm(body[k])) };
}
/** Referência na máscara 999/9999 — a mesma do memorando. */
const refProforma = (numero: number, ano: number) => `${String(numero).padStart(3, '0')}/${ano}`;

/** GET /api/proforma */
export async function listProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ano = parseInt(String(req.query.ano)) || new Date().getFullYear();
    const rows = (await req.db!.query(`
      SELECT p.id, p.numero, p.ano, p.referencia, p.status, p.valor_total,
             to_char(p.data, 'DD/MM/YYYY') AS data_fmt, p.data AS data_iso,
             p.importador_nome, p.fabricante_nome, p.pedido_origem,
             (SELECT COUNT(*)::int FROM proforma_itens i WHERE i.proforma_id = p.id) AS itens,
             (SELECT COUNT(*)::int FROM proforma_itens i
               WHERE i.proforma_id = p.id AND (i.ncm IS NULL OR NOT i.ncm_confirmado)) AS pendentes_ncm
        FROM proformas p
       WHERE p.ativo AND p.ano = $1
       ORDER BY p.numero DESC`, [ano])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/proforma/proximo-numero — sugestão POR ANO; vazio no ano sem proforma (o usuário abre
 *  a sequência dele), exatamente como ficou definido para o memorando em 07/08/2026. */
export async function proximoNumeroProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ano = parseInt(String(req.query.ano)) || new Date().getFullYear();
    const r = (await req.db!.query(`SELECT MAX(numero) AS n FROM proformas WHERE ano = $1`, [ano])).rows[0];
    res.json({ success: true, data: { ano, proximo: r.n === null ? null : Number(r.n) + 1 } });
  } catch (e) { next(e); }
}

/** GET /api/proforma/:id */
export async function getProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = (await db.query(`SELECT * FROM proformas WHERE id = $1`, [id])).rows[0];
    if (!p) { res.status(404).json({ success: false, message: 'Proforma não encontrada.' }); return; }
    const itens = (await db.query(`
      SELECT i.*, n.descricao AS ncm_descricao
        FROM proforma_itens i
        LEFT JOIN public.ncm n ON n.codigo = i.ncm
       WHERE i.proforma_id = $1 ORDER BY i.sequencia`, [id])).rows;
    res.json({ success: true, data: { ...p, itens } });
  } catch (e) { next(e); }
}

/**
 * POST /api/proforma/resolver-ncm  { fabricante_nome, fabricante_doc, itens: [{codigo, descricao}] }
 * Roda a cascata SEM gravar nada — a tela mostra o resultado e o operador confirma.
 */
export async function resolverNcmProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body as Record<string, any>;
    const itens = Array.isArray(b.itens) ? b.itens : [];
    if (!itens.length) { res.status(400).json({ success: false, message: 'Envie os itens.' }); return; }
    const key = fabricanteKey(b.fabricante_nome, b.fabricante_doc);
    const resolvidos = await resolverNcm(req.db!, key, itens);
    const pendentes = resolvidos.filter((r) => !r.ncm).length;
    res.json({ success: true, data: { resolvidos, resumo: { total: itens.length, resolvidos: itens.length - pendentes, pendentes } } });
  } catch (e) { next(e); }
}

/** POST /api/proforma — cria com itens; roda a cascata de NCM no que vier sem. */
export async function createProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const b = req.body as Record<string, any>;
    const ano = Number(b.ano) || new Date().getFullYear();
    const numero = Number(b.numero);
    if (!Number.isInteger(numero) || numero < 1 || numero > 999) {
      res.status(400).json({ success: false, message: 'Informe o número da proforma (1 a 999) — máscara 999/9999.' });
      return;
    }
    const itensIn = Array.isArray(b.itens) ? b.itens : [];
    const key = fabricanteKey(b.fabricante_nome, b.fabricante_doc);

    const r = await db.transaction(async (c) => {
      const rec = recortar(b, COLS);
      const cols = ['numero', 'ano', 'referencia', ...rec.cols];
      const vals = [numero, ano, refProforma(numero, ano), ...rec.vals];
      const ins = await c.query(
        `INSERT INTO proformas (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, vals);
      const pfId = ins.rows[0].id;

      // NCM: usa o que veio da tela; para o que veio vazio, tenta a cascata.
      const semNcm = itensIn.filter((it: any) => !it.ncm);
      const resolvidos = semNcm.length ? await resolverNcm(c, key, semNcm) : [];
      let ri = 0;
      let seq = 0;
      let total = 0;
      for (const it of itensIn) {
        seq += 1;
        let ncm = it.ncm || null; let origem = it.ncm_origem || (ncm ? 'DIGITADO' : null);
        let confirmado = ncm ? it.ncm_confirmado !== false : false;
        if (!it.ncm) {
          const rr = resolvidos[ri++];
          if (rr?.ncm) { ncm = rr.ncm; origem = rr.origem; confirmado = rr.confirmado; }
        }
        const qtd = Number(it.quantidade) || 0;
        const vu = Number(it.valor_unitario) || 0;
        const vt = Number((qtd * vu).toFixed(2));
        total += vt;
        await c.query(`
          INSERT INTO proforma_itens (proforma_id, sequencia, codigo, descricao, ncm, ncm_origem, ncm_confirmado, quantidade, valor_unitario, valor_total)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [pfId, seq, norm(it.codigo), it.descricao || '(sem descrição)', ncm, origem, confirmado, qtd, vu, vt]);
      }
      await c.query(`UPDATE proformas SET valor_total = $1 WHERE id = $2`, [total, pfId]);
      return { ...ins.rows[0], valor_total: total };
    });
    res.status(201).json({ success: true, data: r });
  } catch (e: any) {
    if (e?.code === '23505') { res.status(409).json({ success: false, message: 'Já existe proforma com este número neste ano.' }); return; }
    next(e);
  }
}

/** PUT /api/proforma/:id — cabeçalho e/ou itens. Proforma EMITIDA não se edita. */
export async function updateProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    const cur = (await db.query(`SELECT status, fabricante_nome, fabricante_doc FROM proformas WHERE id=$1`, [id])).rows[0];
    if (!cur) { res.status(404).json({ success: false, message: 'Proforma não encontrada.' }); return; }
    if (cur.status !== 'RASCUNHO') {
      res.status(409).json({ success: false, message: `Proforma ${cur.status} não pode ser alterada. Cancele e faça outra.` }); return;
    }
    await db.transaction(async (c) => {
      const rec = recortar(b, COLS);
      if (rec.cols.length) {
        await c.query(`UPDATE proformas SET ${rec.cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, atualizado_em = now() WHERE id = $${rec.cols.length + 1}`,
          [...rec.vals, id]);
      }
      if (Array.isArray(b.itens)) {
        await c.query(`DELETE FROM proforma_itens WHERE proforma_id = $1`, [id]);
        let seq = 0; let total = 0;
        for (const it of b.itens) {
          seq += 1;
          const qtd = Number(it.quantidade) || 0;
          const vu = Number(it.valor_unitario) || 0;
          const vt = Number((qtd * vu).toFixed(2));
          total += vt;
          await c.query(`
            INSERT INTO proforma_itens (proforma_id, sequencia, codigo, descricao, ncm, ncm_origem, ncm_confirmado, quantidade, valor_unitario, valor_total)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [id, seq, norm(it.codigo), it.descricao || '(sem descrição)', norm(it.ncm),
             norm(it.ncm_origem), it.ncm_confirmado === true, qtd, vu, vt]);
        }
        await c.query(`UPDATE proformas SET valor_total = $1 WHERE id = $2`, [total, id]);
      }
    });
    res.json({ success: true, message: 'Proforma atualizada.' });
  } catch (e) { next(e); }
}

/**
 * POST /api/proforma/:id/emitir — fecha a proforma para impressão.
 * TRAVA: item sem NCM ou com NCM não confirmado impede a emissão. Documento de comércio exterior
 * com classificação em branco ou adivinhada não sai da tela.
 */
export async function emitirProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = (await db.query(`SELECT status, fabricante_nome, fabricante_doc FROM proformas WHERE id=$1`, [id])).rows[0];
    if (!p) { res.status(404).json({ success: false, message: 'Proforma não encontrada.' }); return; }
    const pend = (await db.query(`
      SELECT sequencia, codigo, descricao, ncm, ncm_confirmado FROM proforma_itens
       WHERE proforma_id = $1 AND (ncm IS NULL OR NOT ncm_confirmado) ORDER BY sequencia`, [id])).rows;
    if (pend.length) {
      res.status(400).json({
        success: false, error: 'NCM_PENDENTE',
        message: `${pend.length} ${pend.length === 1 ? 'item está' : 'itens estão'} sem NCM confirmado. A proforma não pode ser emitida com classificação em branco ou por adivinhação.`,
        data: { pendentes: pend },
      });
      return;
    }
    await db.transaction(async (c) => {
      await c.query(`UPDATE proformas SET status='EMITIDA', atualizado_em=now() WHERE id=$1`, [id]);
      // Só agora a memória aprende: NCM confirmado numa proforma emitida é o que vale repetir.
      const itens = (await c.query(
        `SELECT codigo, descricao, ncm, ncm_confirmado FROM proforma_itens WHERE proforma_id=$1`, [id])).rows;
      await gravarMemoria(c, fabricanteKey(p.fabricante_nome, p.fabricante_doc), itens);
    });
    res.json({ success: true, message: 'Proforma emitida.' });
  } catch (e) { next(e); }
}

/** DELETE /api/proforma/:id — só rascunho. */
export async function deleteProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const cur = (await db.query(`SELECT status FROM proformas WHERE id=$1`, [id])).rows[0];
    if (!cur) { res.status(404).json({ success: false, message: 'Proforma não encontrada.' }); return; }
    if (cur.status !== 'RASCUNHO') { res.status(409).json({ success: false, message: `Só rascunho pode ser excluído (esta está ${cur.status}).` }); return; }
    await db.query(`DELETE FROM proformas WHERE id=$1`, [id]);
    res.json({ success: true, message: 'Proforma excluída.' });
  } catch (e) { next(e); }
}

/** GET /api/proforma/:id/print-doc — tudo o que a impressão precisa, já formatado. */
export async function getProformaPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const p = (await db.query(`SELECT *, to_char(data,'DD/MM/YYYY') AS data_fmt FROM proformas WHERE id=$1`, [id])).rows[0];
    if (!p) { res.status(404).json({ success: false, message: 'Proforma não encontrada.' }); return; }
    const itens = (await db.query(
      `SELECT sequencia, codigo, descricao, ncm, quantidade, valor_unitario, valor_total
         FROM proforma_itens WHERE proforma_id=$1 ORDER BY sequencia`, [id])).rows;
    const emit = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ce.telefone, ce.email,
             ci.nome AS cidade
        FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.id = ce.cidade_id
       WHERE ce.singleton = true LIMIT 1`)).rows[0] || {};
    res.json({ success: true, data: {
      ...p, itens, emitente: emit,
      // O rodapé da fatura real traz o valor por extenso em caixa alta.
      valor_extenso: valorPorExtenso(Number(p.valor_total || 0)),
    } });
  } catch (e) { next(e); }
}

/** GET /api/proforma/ia/status — a tela usa para mostrar ou esconder o Magic Load. */
export async function statusIA(_req: Request, res: Response): Promise<void> {
  res.json({ success: true, data: { disponivel: iaDisponivel() } });
}

/**
 * POST /api/proforma/magic-load — arquivo (multipart 'file') OU { texto }.
 * Devolve os itens SEM gravar nada: a tela mostra, o operador confere e só então salva.
 * Mesma disciplina de duas fases do RepOne — a IA propõe, o humano confirma.
 */
export async function magicLoadProforma(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const arquivo = (req as any).file;
    const texto = String((req.body as any)?.texto || '').trim();
    if (!arquivo && !texto) { res.status(400).json({ success: false, message: 'Envie um arquivo ou cole o texto do orçamento.' }); return; }
    const r = arquivo ? await magicLoad(arquivo.buffer, arquivo.originalname) : await magicLoadTexto(texto);
    if (!r.itens.length) {
      res.status(422).json({ success: false, message: 'A leitura não encontrou itens no documento. Confira o arquivo ou cole a lista manualmente.', data: r });
      return;
    }
    const via = r.modo === 'visao' ? 'imagem' : 'texto';
    res.json({ success: true, data: r, message: `${r.itens.length} ${r.itens.length === 1 ? 'item lido' : 'itens lidos'} por ${via}. Confira antes de salvar.` });
  } catch (e: any) {
    res.status(502).json({ success: false, message: e?.message || 'Falha na leitura por IA.' });
  }
}
