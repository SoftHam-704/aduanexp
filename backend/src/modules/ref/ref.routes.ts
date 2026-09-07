import { Router, Request, Response, NextFunction } from 'express';
import { pool } from '../../config/database';
import { authMiddleware } from '../../middleware/auth';

/** Tabelas de referência compartilhadas (public.*) → selects de FK. */
const router = Router();
router.use(authMiddleware);

const ref = (sql: string) => async (_req: Request, res: Response, next: NextFunction) => {
  try { const r = await pool.query(sql); res.json({ success: true, data: r.rows }); }
  catch (e) { next(e); }
};

router.get('/paises', ref(`SELECT id AS value, nome_pt || ' (' || codigo_iso || ')' AS label FROM public.paises WHERE ativo IS NOT FALSE ORDER BY nome_pt`));
router.get('/moedas', ref(`SELECT id AS value, codigo || ' - ' || nome AS label FROM public.moedas WHERE ativo IS NOT FALSE ORDER BY codigo`));
router.get('/incoterms', ref(`SELECT id AS value, codigo || ' - ' || descricao AS label FROM public.incoterms ORDER BY codigo`));

/**
 * GET /api/ref/cidades?uf=MS[&q=ponta] — municípios do IBGE.
 *
 * Criado em 07/08/2026 para o MDF-e, que exige o código IBGE do município de carregamento e do
 * de encerramento da viagem (rejeição 407 quando o município não pertence à UF declarada). Não
 * havia rota de cidades em nenhum módulo — as telas que precisavam de cidade usavam texto livre.
 *
 * GET-only por regra da casa: `public` é referência compartilhada e o app só consulta. Filtro por
 * UF é praticamente obrigatório — a tabela tem os 5.570 municípios do país, e devolver tudo num
 * `<select>` é o tipo de lista que ninguém consegue usar.
 */
router.get('/cidades', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const uf = String(req.query.uf || '').trim().toUpperCase();
    const q = String(req.query.q || '').trim();
    const params: any[] = [];
    const where: string[] = [];
    if (uf) { params.push(uf); where.push(`uf = $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`nome ILIKE $${params.length}`); }
    const r = await pool.query(
      `SELECT id, nome, uf, codigo_ibge FROM public.cidades
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY nome LIMIT 600`, params);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
});

// Corredores logísticos de exportação (referência global).
router.get('/corredores', ref(`SELECT codigo AS value, nome AS label, modal_padrao, aduana_saida, paises, acordo_tarifario FROM public.corredores WHERE ativo IS NOT FALSE ORDER BY nome`));

// Checklist de documentos derivado do corredor (matriz corredor × tipo_documento).
router.get('/corredores/:codigo/documentos', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const r = await pool.query(
      `SELECT t.codigo, t.sigla, t.nome, t.modelo, cd.obrigatorio
         FROM public.corredor_documentos cd
         JOIN public.tipos_documento_fiscal t ON t.codigo = cd.tipo_documento_codigo
        WHERE cd.corredor_codigo = $1
        ORDER BY cd.obrigatorio DESC, t.codigo`, [req.params.codigo]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
});

export default router;
