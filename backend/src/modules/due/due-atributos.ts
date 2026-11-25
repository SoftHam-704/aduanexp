/**
 * Atributos da DU-E por NCM (ProductCharacteristics ATT_*) — padrão POR EMPRESA.
 *
 * 24/11/2026 — o 1º registro real (validação) foi recusado com CADA-ER5008: "O Atributo ATT_1090 -
 * Detalhamento para o NCM 73083000 é obrigatório". Lendo a DU-E real da Colorado (feita pelo
 * despachante) para as mesmas 10 NCMs: só 7308.30.00 (ATT_1090 = 99, "Destaque - DEMAIS") e
 * 8481.80.99 (ATT_1195 = 99, "Destaque - DEMAIS") pedem atributo; as outras "não possuem".
 *
 * O VALOR depende do produto da empresa (ex.: ATT_1090 = 01 seria janela para vidro > 100 mm), por
 * isso é tabela do TENANT (`due_atributos_ncm`, db/due_atributos_ncm_2026-11-24.sql), não global.
 * Ao criar a DU-E, cada item recebe os atributos ativos da sua NCM; o operador ainda pode ajustar
 * no rascunho. Tenant sem a tabela (42P01) = sem atributos automáticos, nada quebra.
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';

const tabelaInexistente = (e: any) => e?.code === '42P01';
const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

export type AtributoDue = { codigo: string; valor: string };

/** NCM (8 dígitos) → atributos ativos. Map vazio se a tabela não existir no tenant. */
export async function atributosPorNcm(db: Pick<TenantDB, 'query'>, ncms: string[]): Promise<Map<string, AtributoDue[]>> {
  const mapa = new Map<string, AtributoDue[]>();
  const lista = [...new Set(ncms.map(soDigitos).filter((n) => n.length === 8))];
  if (!lista.length) return mapa;
  try {
    const rows = (await db.query(
      `SELECT ncm, codigo, valor FROM due_atributos_ncm WHERE ativo AND ncm = ANY($1::text[]) ORDER BY ncm, codigo, valor`,
      [lista])).rows;
    for (const r of rows) {
      const k = String(r.ncm).trim();
      const l = mapa.get(k) ?? []; l.push({ codigo: r.codigo, valor: r.valor }); mapa.set(k, l);
    }
  } catch (e) {
    if (!tabelaInexistente(e)) throw e;
  }
  return mapa;
}

/** Catálogo oficial (public.atributos / atributos_dominio / ncm_atributos — importado do Siscomex por
 *  scripts/import-atributos-ncm.cjs; o app SÓ LÊ). Ausente (42P01) = sem validação nem sugestão. */
async function catalogoOk(db: Pick<TenantDB, 'query'>): Promise<boolean> {
  try { await db.query(`SELECT 1 FROM public.ncm_atributos LIMIT 1`); return true; }
  catch (e) { if (tabelaInexistente(e)) return false; throw e; }
}

/** Atributos OBRIGATÓRIOS na EXPORTAÇÃO para as NCMs dadas (catálogo oficial, vigentes). */
export async function exigidosExportacao(db: Pick<TenantDB, 'query'>, ncms: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  const lista = [...new Set(ncms.map(soDigitos).filter((n) => n.length === 8))];
  if (!lista.length || !(await catalogoOk(db))) return mapa;
  const rows = (await db.query(
    `SELECT ncm, atributo_codigo FROM public.ncm_atributos
      WHERE modalidade = 'EXPORTACAO' AND obrigatorio AND ncm = ANY($1::text[])
        AND (data_fim_vigencia IS NULL OR data_fim_vigencia >= CURRENT_DATE)`, [lista])).rows;
  for (const r of rows) {
    const k = String(r.ncm).trim();
    const l = mapa.get(k) ?? []; l.push(r.atributo_codigo); mapa.set(k, l);
  }
  return mapa;
}

/** GET /api/due/atributos/exigidos — NCMs que a EMPRESA exporta (itens dos processos ativos) e que o
 *  catálogo oficial marca com atributo de EXPORTAÇÃO, com as opções (domínio) e o que já está no
 *  padrão da empresa. É a "lista de tarefas" da tela: definir o valor uma vez por NCM. */
export async function atributosExigidos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    if (!(await catalogoOk(db))) { res.json({ success: true, catalogo: false, data: [] }); return; }
    const rows = (await db.query(`
      WITH exp AS (
        SELECT regexp_replace(ip.ncm, '\\D', '', 'g') AS ncm, count(*)::int AS itens, max(p.data) AS ultima
          FROM itens_processo ip JOIN processos p ON p.id = ip.processo_id AND p.ativo
         GROUP BY 1)
      SELECT exp.ncm, exp.itens, to_char(exp.ultima, 'YYYY-MM-DD') AS ultima_exportacao,
             (SELECT n.descricao FROM public.ncm n WHERE regexp_replace(n.codigo, '\\D', '', 'g') = exp.ncm LIMIT 1) AS ncm_descricao,
             na.atributo_codigo AS codigo, na.obrigatorio, na.multivalorado, na.informacao_adicional,
             a.nome, a.nome_apresentacao, a.forma_preenchimento, a.orientacao_preenchimento,
             COALESCE((SELECT json_agg(json_build_object('codigo', d.codigo, 'descricao', d.descricao) ORDER BY d.codigo)
                         FROM public.atributos_dominio d WHERE d.atributo_codigo = na.atributo_codigo), '[]'::json) AS dominio
        FROM exp
        JOIN public.ncm_atributos na ON na.ncm = exp.ncm AND na.modalidade = 'EXPORTACAO'
             AND (na.data_fim_vigencia IS NULL OR na.data_fim_vigencia >= CURRENT_DATE)
        JOIN public.atributos a ON a.codigo = na.atributo_codigo
       ORDER BY na.obrigatorio DESC, exp.itens DESC, exp.ncm, na.atributo_codigo`)).rows;
    let cad: any[] = [];
    try { cad = (await db.query(`SELECT ncm, codigo, valor FROM due_atributos_ncm WHERE ativo`)).rows; }
    catch (e) { if (!tabelaInexistente(e)) throw e; }
    const valores = new Map<string, string[]>();
    for (const c of cad) {
      const k = `${String(c.ncm).trim()}|${c.codigo}`;
      const l = valores.get(k) ?? []; l.push(c.valor); valores.set(k, l);
    }
    res.json({ success: true, catalogo: true,
      data: rows.map((r: any) => ({ ...r, valores: valores.get(`${r.ncm}|${r.codigo}`) ?? [] })) });
  } catch (e) { next(e); }
}

/** GET /api/due/atributos — lista o cadastro da empresa. */
export async function listarAtributos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(
      `SELECT id, ncm, codigo, valor, descricao, ativo FROM due_atributos_ncm ORDER BY ncm, codigo, valor`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) {
    if (tabelaInexistente(e)) { res.json({ success: true, data: [], migracao_pendente: true }); return; }
    next(e);
  }
}

/** POST /api/due/atributos — inclui (só master). Body: { ncm, codigo, valor, descricao? }. */
export async function incluirAtributo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    const ncm = soDigitos(b.ncm);
    const codigo = String(b.codigo ?? '').trim().toUpperCase();
    const valor = String(b.valor ?? '').trim();
    const descricao = String(b.descricao ?? '').trim() || null;
    const erros: string[] = [];
    if (ncm.length !== 8) erros.push('NCM deve ter 8 dígitos.');
    if (!/^ATT_\d+$/.test(codigo)) erros.push('Código do atributo no formato ATT_1234.');
    if (!valor || valor.length > 100) erros.push('Valor obrigatório (até 100 caracteres).');
    if (descricao && descricao.length > 200) erros.push('Descrição até 200 caracteres.');
    if (erros.length) { res.status(400).json({ success: false, message: erros.join(' ') }); return; }
    // Confere contra o catálogo oficial (quando importado): o atributo existe, vale para a NCM na
    // EXPORTAÇÃO e, se for lista, o valor está entre as opções. Evita cadastrar algo que o Portal recusa.
    if (await catalogoOk(req.db!)) {
      const v = (await req.db!.query(
        `SELECT EXISTS (SELECT 1 FROM public.ncm_atributos na
                         WHERE na.ncm = $1 AND na.atributo_codigo = $2 AND na.modalidade = 'EXPORTACAO') AS vinculado,
                (SELECT count(*)::int FROM public.atributos_dominio d WHERE d.atributo_codigo = $2) AS qtd_dominio,
                EXISTS (SELECT 1 FROM public.atributos_dominio d WHERE d.atributo_codigo = $2 AND d.codigo = $3) AS no_dominio
           FROM public.atributos a WHERE a.codigo = $2`, [ncm, codigo, valor])).rows[0];
      if (!v) { res.status(400).json({ success: false, message: `O atributo ${codigo} não existe no catálogo oficial do Siscomex.` }); return; }
      if (!v.vinculado) { res.status(400).json({ success: false, message: `Pelo catálogo oficial, a NCM ${ncm} não usa o atributo ${codigo} na exportação.` }); return; }
      if (v.qtd_dominio > 0 && !v.no_dominio) { res.status(400).json({ success: false, message: `O valor ${valor} não é uma opção válida do ${codigo} no catálogo oficial.` }); return; }
    }
    const r = (await req.db!.query(
      `INSERT INTO due_atributos_ncm (ncm, codigo, valor, descricao) VALUES ($1,$2,$3,$4)
       RETURNING id, ncm, codigo, valor, descricao, ativo`, [ncm, codigo, valor, descricao])).rows[0];
    res.status(201).json({ success: true, data: r });
  } catch (e: any) {
    if (tabelaInexistente(e)) { res.status(409).json({ success: false, message: 'Banco desta empresa ainda sem o cadastro de atributos da DU-E (migration pendente). Avise o suporte SoftHam.' }); return; }
    if (e?.code === '23505') { res.status(409).json({ success: false, message: 'Esse atributo já está cadastrado para essa NCM.' }); return; }
    next(e);
  }
}

/** DELETE /api/due/atributos/:id — remove (só master). */
export async function excluirAtributo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`DELETE FROM due_atributos_ncm WHERE id = $1`, [req.params.id]);
    if (!r.rowCount) { res.status(404).json({ success: false, message: 'Atributo não encontrado.' }); return; }
    res.json({ success: true });
  } catch (e) {
    if (tabelaInexistente(e)) { res.status(404).json({ success: false, message: 'Cadastro de atributos indisponível nesta empresa.' }); return; }
    next(e);
  }
}

/** Mensagem do Portal "Atributo ATT_x ... NCM y é obrigatório" → dica de onde cadastrar. */
export function dicaAtributoFaltante(mensagem: string): string | null {
  const m = /Atributo\s+(ATT_\d+)[^]*?NCM\s+(\d{8})/i.exec(mensagem || '');
  if (!m) return null;
  return `Cadastre o atributo ${m[1]} para a NCM ${m[2]} em Configurações → DU-E → Atributos por NCM (o valor está na tabela do Portal / DU-E anterior do despachante), recrie o rascunho ou ajuste o item e registre de novo.`;
}
