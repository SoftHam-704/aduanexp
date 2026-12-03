/**
 * "Pacote DU-E" — os dados da DU-E em planilha, na ORDEM DAS TELAS DO PORTAL ÚNICO, para quem
 * registra (despachante ou o próprio exportador) conferir e digitar/copiar. NÃO transmite nada.
 *
 * Por que existe (levantamento de 23/10/2026): o registro é ato pessoal (e-CPF) do despachante ou
 * do exportador, e o Portal não importa XML de DU-E. O que o Portal NÃO puxa da NF-e — e vira
 * digitação item a item — é peso líquido, valores, enquadramento e as NOTAS REFERENCIADAS
 * (chave + item + quantidade). Esse último dado já está aqui, vindo do consumo do estoque.
 *
 * Só leitura. Não exige DU-E completa: o que falta sai marcado "FALTA" em vez de bloquear,
 * porque a ideia é justamente mostrar a quem registra o que ainda precisa ser decidido.
 */
import { Request, Response, NextFunction } from 'express';
import { CFG_DUE_COLS } from './due-credencial';
import { sqlCrtDaDue } from './due-crt';

const SEP = ';';
const FALTA = 'FALTA';

/** Campo CSV pt-BR: aspas só quando precisa; número com vírgula decimal é texto → sem aspas. */
function celula(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const linha = (cols: unknown[]) => cols.map(celula).join(SEP);
/** NUMERIC do pg chega como string ("12377.0900"): troca ponto por vírgula e tira zeros à direita. */
function numBR(v: unknown, casas = 4): string {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toFixed(casas).replace(/\.?0+$/, '').replace('.', ',');
}
const ou = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? FALTA : String(v));

export interface PacoteDue { nome_arquivo: string; csv: string; avisos: string[]; }

export async function montarPacoteDue(db: any, dueId: string): Promise<PacoteDue> {
  const d = (await db.query(`
    SELECT d.*, crt.id AS crt_id, crt.numero AS crt_numero FROM due d ${sqlCrtDaDue('d')} WHERE d.id = $1`, [dueId])).rows[0];
  if (!d) { const e: any = new Error('DU-E não encontrada.'); e.status = 404; throw e; }
  // NF-es da DU-E (1 linha = 1 GoodsShipment): due_nfes; DU-E LEGADA sem vínculo cai no d.processo_id/d.nfe_saida_id.
  let nfes = (await db.query(`
    SELECT dn.nfe_saida_id, ns.chave_acesso, ns.numero AS nfe_numero, p.numero AS processo_numero, p.incoterm_id
      FROM due_nfes dn JOIN nfes_saida ns ON ns.id = dn.nfe_saida_id JOIN processos p ON p.id = dn.processo_id
     WHERE dn.due_id = $1
     ORDER BY (SELECT min(di.sequencia) FROM due_itens di WHERE di.due_id = dn.due_id AND di.nfe_saida_id = dn.nfe_saida_id), p.numero, ns.numero`, [dueId])).rows;
  if (!nfes.length && d.processo_id) {
    nfes = (await db.query(`
      SELECT ns.id AS nfe_saida_id, ns.chave_acesso, ns.numero AS nfe_numero, p.numero AS processo_numero, p.incoterm_id
        FROM processos p
        LEFT JOIN LATERAL (SELECT id, chave_acesso, numero FROM nfes_saida x
                            WHERE ($2::uuid IS NOT NULL AND x.id = $2::uuid)
                               OR ($2::uuid IS NULL AND x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA')
                            ORDER BY x.criado_em DESC LIMIT 1) ns ON true
       WHERE p.id = $1`, [d.processo_id, d.nfe_saida_id ?? null])).rows;
  }
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0] || {};
  const incIds = [...new Set(nfes.map((n: any) => n.incoterm_id).filter(Boolean))];
  const incPorId = new Map<number, string>(incIds.length
    ? (await db.query(`SELECT id, codigo FROM public.incoterms WHERE id = ANY($1::int[])`, [incIds])).rows.map((r: any) => [r.id, String(r.codigo).trim()] as [number, string])
    : []);
  const nfePorId = new Map<string, any>(nfes.map((n: any) => [n.nfe_saida_id, n]));
  const itens = (await db.query(`
    SELECT di.*, ip.descricao AS descricao_item, ip.unidade_tributaria
      FROM due_itens di LEFT JOIN itens_processo ip ON ip.id = di.item_processo_id
     WHERE di.due_id = $1 ORDER BY di.sequencia`, [dueId])).rows;
  const refs = (await db.query(`
    SELECT due_item_id, tipo, chave, emitente_documento, item_nota, quantidade
      FROM due_notas_ref WHERE due_id = $1 ORDER BY criado_em`, [dueId])).rows;

  const avisos: string[] = [];
  if (!nfes.length) avisos.push('DU-E sem NF-e de exportação vinculada.');
  for (const n of nfes) if (!n.chave_acesso) avisos.push(`NF-e ${n.nfe_numero ?? ''} (processo ${n.processo_numero}) sem chave (ainda não autorizada?).`);
  for (const n of nfes) if (!incPorId.get(n.incoterm_id)) avisos.push(`Processo ${n.processo_numero}: sem Incoterm.`);
  for (const it of itens) if (!(Number(it.peso_liquido) > 0)) avisos.push(`Item ${it.sequencia}: sem peso líquido.`);
  if (!itens.length) avisos.push('DU-E sem itens.');

  const out: string[] = [];
  // ── Passo 1 do Portal: dados gerais ───────────────────────────────────────────────────────
  out.push(linha(['DU-E — PACOTE DE DADOS (conferência; não transmite ao Siscomex)']));
  out.push(linha(['Gerado em', new Date().toLocaleString('pt-BR')]));
  out.push('');
  out.push(linha(['1. DADOS GERAIS']));
  if (d.crt_numero) out.push(linha(['CRT', d.crt_numero]));
  out.push(linha(['NF-e de exportação nesta DU-E', nfes.length]));
  out.push(linha(['Nº', 'Processo', 'NF-e nº', 'Chave da NF-e (44 dígitos)', 'Incoterm']));
  nfes.forEach((n: any, i: number) => out.push(linha([i + 1, n.processo_numero, n.nfe_numero ?? '', ou(n.chave_acesso), ou(incPorId.get(n.incoterm_id))])));
  out.push(linha(['Declarante (CNPJ do exportador)', ou(d.declarante_cnpj)]));
  out.push(linha(['Moeda', ou(d.moeda)]));
  out.push(linha(['Forma de exportação', ou(cfg.forma_exportacao)]));
  out.push(linha(['URF de despacho / recinto', `${ou(cfg.urf_despacho)} / ${ou(cfg.recinto_despacho)}`]));
  out.push(linha(['URF de embarque / recinto', `${ou(cfg.urf_embarque)} / ${ou(cfg.recinto_embarque)}`]));
  if (d.numero) out.push(linha(['Nº da DU-E já registrada', d.numero]));
  out.push('');
  // ── Passo 2: itens; Passo 3: notas referenciadas (uma linha por remessa) ───────────────────
  out.push(linha(['2. ITENS e 3. NOTAS REFERENCIADAS (uma linha por remessa do produtor; item repetido quando há mais de uma)']));
  out.push(linha(['Item', 'NF-e nº', 'Processo', 'NCM', 'Descrição', 'Descrição complementar', 'Peso líquido (kg)', 'Qtd estatística',
    'Valor condição venda (VMCV)', 'Valor local embarque (VMLE)', 'País destino', 'Enquadramento',
    'Remessa — chave NF-e', 'Remessa — emitente (CNPJ)', 'Remessa — item da nota', 'Remessa — quantidade']));
  for (const it of itens) {
    const rs = refs.filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id === it.id);
    const base = [
      it.sequencia, nfePorId.get(it.nfe_saida_id)?.nfe_numero ?? (nfes.length === 1 ? nfes[0].nfe_numero : ''), nfePorId.get(it.nfe_saida_id)?.processo_numero ?? (nfes.length === 1 ? nfes[0].processo_numero : ''), ou(it.ncm), it.descricao_item || '', it.descricao_complementar || '',
      Number(it.peso_liquido) > 0 ? numBR(it.peso_liquido) : FALTA, numBR(it.quantidade_estatistica),
      numBR(it.valor_condicao_venda, 2), numBR(it.valor_local_embarque, 2), ou(it.pais_destino_iso),
      Array.isArray(it.enquadramentos) ? it.enquadramentos.join(' + ') : ou(it.enquadramentos),
    ];
    if (!rs.length) out.push(linha([...base, '', '', '', '']));   // exportação direta (ou item sem remessa)
    else for (const r of rs) out.push(linha([...base, r.chave, r.emitente_documento || '', r.item_nota, numBR(r.quantidade)]));
  }
  if (avisos.length) { out.push(''); out.push(linha(['ATENÇÃO']));  for (const a of avisos) out.push(linha([a])); }
  const seguro = (v: unknown) => String(v).replace(/[^A-Za-z0-9._-]+/g, '_');
  const nome = d.crt_numero ? `DUE_CRT_${seguro(d.crt_numero)}.csv`
    : nfes.length === 1 ? `DUE_processo_${seguro(nfes[0].processo_numero)}.csv`
    : `DUE_processos_${seguro(nfes[0]?.processo_numero ?? d.id)}_e_mais_${Math.max(nfes.length - 1, 0)}.csv`;
  // BOM + CRLF: o Excel em pt-BR abre com acentos e separa por ';' sem importar manualmente.
  return { nome_arquivo: nome, csv: '﻿' + out.join('\r\n') + '\r\n', avisos };
}

/** GET /api/due/:id/pacote — CSV para download (?formato=json devolve só os avisos e o texto). */
export async function pacoteDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const p = await montarPacoteDue(req.db!, req.params.id);
    if (String(req.query.formato || '') === 'json') { res.json({ success: true, data: p }); return; }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${p.nome_arquivo}"`);
    res.send(p.csv);
  } catch (e: any) {
    if (e?.status === 404) { res.status(404).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
