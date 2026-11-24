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
    SELECT d.*, p.numero AS processo_numero, p.incoterm_id,
           ns.chave_acesso AS nfe_chave, ns.numero AS nfe_numero, ns.status AS nfe_status
      FROM due d
      JOIN processos p ON p.id = d.processo_id
      LEFT JOIN nfes_saida ns ON ns.id = d.nfe_saida_id
     WHERE d.id = $1`, [dueId])).rows[0];
  if (!d) { const e: any = new Error('DU-E não encontrada.'); e.status = 404; throw e; }
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0] || {};
  const incoterm = d.incoterm_id
    ? (await db.query(`SELECT codigo FROM public.incoterms WHERE id = $1`, [d.incoterm_id])).rows[0]?.codigo : null;
  const itens = (await db.query(`
    SELECT di.*, ip.descricao AS descricao_item, ip.unidade_tributaria
      FROM due_itens di LEFT JOIN itens_processo ip ON ip.id = di.item_processo_id
     WHERE di.due_id = $1 ORDER BY di.sequencia`, [dueId])).rows;
  const refs = (await db.query(`
    SELECT due_item_id, tipo, chave, emitente_documento, item_nota, quantidade
      FROM due_notas_ref WHERE due_id = $1 ORDER BY criado_em`, [dueId])).rows;

  const avisos: string[] = [];
  const nfeChave = d.nfe_chave || refs.find((r: any) => r.tipo === 'EXPORT' && !r.due_item_id)?.chave || '';
  if (!nfeChave) avisos.push('NF-e de exportação sem chave (ainda não autorizada?).');
  for (const it of itens) if (!(Number(it.peso_liquido) > 0)) avisos.push(`Item ${it.sequencia}: sem peso líquido.`);
  if (!itens.length) avisos.push('DU-E sem itens.');

  const out: string[] = [];
  // ── Passo 1 do Portal: dados gerais ───────────────────────────────────────────────────────
  out.push(linha(['DU-E — PACOTE DE DADOS (conferência; não transmite ao Siscomex)']));
  out.push(linha(['Gerado em', new Date().toLocaleString('pt-BR')]));
  out.push('');
  out.push(linha(['1. DADOS GERAIS']));
  out.push(linha(['Processo / NF-e nº', `${d.processo_numero}${d.nfe_numero ? ' / ' + d.nfe_numero : ''}`]));
  out.push(linha(['Chave da NF-e de exportação (44 dígitos)', ou(nfeChave)]));
  out.push(linha(['Declarante (CNPJ do exportador)', ou(d.declarante_cnpj)]));
  out.push(linha(['Moeda', ou(d.moeda)]));
  out.push(linha(['Incoterm (condição de venda)', ou(incoterm)]));
  out.push(linha(['Forma de exportação', ou(cfg.forma_exportacao)]));
  out.push(linha(['URF de despacho / recinto', `${ou(cfg.urf_despacho)} / ${ou(cfg.recinto_despacho)}`]));
  out.push(linha(['URF de embarque / recinto', `${ou(cfg.urf_embarque)} / ${ou(cfg.recinto_embarque)}`]));
  if (d.numero) out.push(linha(['Nº da DU-E já registrada', d.numero]));
  out.push('');
  // ── Passo 2: itens; Passo 3: notas referenciadas (uma linha por remessa) ───────────────────
  out.push(linha(['2. ITENS e 3. NOTAS REFERENCIADAS (uma linha por remessa do produtor; item repetido quando há mais de uma)']));
  out.push(linha(['Item', 'NCM', 'Descrição', 'Descrição complementar', 'Peso líquido (kg)', 'Qtd estatística',
    'Valor condição venda (VMCV)', 'Valor local embarque (VMLE)', 'País destino', 'Enquadramento',
    'Remessa — chave NF-e', 'Remessa — emitente (CNPJ)', 'Remessa — item da nota', 'Remessa — quantidade']));
  for (const it of itens) {
    const rs = refs.filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id === it.id);
    const base = [
      it.sequencia, ou(it.ncm), it.descricao_item || '', it.descricao_complementar || '',
      Number(it.peso_liquido) > 0 ? numBR(it.peso_liquido) : FALTA, numBR(it.quantidade_estatistica),
      numBR(it.valor_condicao_venda, 2), numBR(it.valor_local_embarque, 2), ou(it.pais_destino_iso),
      Array.isArray(it.enquadramentos) ? it.enquadramentos.join(' + ') : ou(it.enquadramentos),
    ];
    if (!rs.length) out.push(linha([...base, '', '', '', '']));   // exportação direta (ou item sem remessa)
    else for (const r of rs) out.push(linha([...base, r.chave, r.emitente_documento || '', r.item_nota, numBR(r.quantidade)]));
  }
  if (avisos.length) { out.push(''); out.push(linha(['ATENÇÃO']));  for (const a of avisos) out.push(linha([a])); }
  const nome = `DUE_processo_${d.processo_numero}.csv`;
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
