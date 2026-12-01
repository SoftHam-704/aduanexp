/**
 * Conciliação da DU-E com o Portal Único — Fase 3a do war game (docs/war-game/conciliacao-due, v2 rev.2,
 * decisões D-06/07/08/11/12/13/16/19/20/21/22 aprovadas pelo dono em 30/11/2026).
 *
 * Duas peças, separadas de propósito:
 *   · consultarConciliacao — CONSULTA o Portal (só GET) e grava SOMENTE `due_conciliacao` (PROPOSTA ou o motivo);
 *   · adotarConciliacao    — 0 Portal, UMA transação: revalida localmente e só então grava due/due_nfes/processos.
 *
 * 🔴 AMBIENTE LITERAL 'producao' (R-04): nunca lê config_due.ambiente. A chave usada é a de PRODUÇÃO da empresa.
 * 🔴 Só GET, parar no primeiro limite do Portal (PUCX-ER1001), LIMITE persistido por PESSOA (hash do Client-Id —
 *    nunca o segredo). Nenhum bloqueio novo para o operador (D-10): o que não adota vira motivo na linha.
 * 🔴 Recusa rodar com DUE_MOCK (D-08).
 */
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { TenantDB } from '../../config/database';
import { carregarChave, identidadeDaCredencial } from './due-credencial';
import { SiscomexCtx, SiscomexError } from './siscomex.client';
import {
  ChamarPortal, chamarPortalReal, Qr, SQL_NFES_BASE, sqlNfeLivre, vivosDe, RE_NUMERO_DUE, adotarNoRascunho, aplicarConsultaDueTx,
  espelharNumeroDue, httpErr,
} from './due.controller';
import { normalizarNumeroDue } from './due-informar';

const AMBIENTE = 'producao' as const;   // LITERAL — nunca da configuração
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');
const mockAtivo = () => process.env.DUE_MOCK === '1';
const recusaMock = () => Object.assign(
  httpErr(409, 'A conciliação com o Portal não roda com o Portal simulado (DUE_MOCK ativo).'), { errorCode: 'DUE_MOCK_ATIVO' });

/** Validade do DTO (D-20): 24 h para DU-E averbada (não muda mais), 30 min para as demais. */
export const VALIDADE_AVERBADA_S = 24 * 3600;
export const VALIDADE_DEMAIS_S = 30 * 60;
const validadeDoDto = (situacao: unknown): number => /^AVERBADA/.test(String(situacao || '')) ? VALIDADE_AVERBADA_S : VALIDADE_DEMAIS_S;
/** Orçamento do botão (D-01): ≤ 10 chamadas por hora. */
export const ORCAMENTO_BOTAO_HORA = 10;

export type Origem = 'BOTAO' | 'ROTINA' | 'BACKFILL';
export type EntradaConsulta =
  | { modo: 'POR_NOTA'; fatura_id?: string | null; nfe_saida_id?: string | null; origem?: Origem; usuario?: string | null; lote?: string | null }
  | { modo: 'POR_NUMERO'; numeros: string[]; origem?: Origem; usuario?: string | null; lote?: string | null };
/** Teto de chamadas ao Portal desta execução (cada GET conta 1). */
export interface Orcamento { max: number }

export interface LinhaConciliacao {
  id: string | null;            // null = não persistida (bloqueio já vigente)
  resultado: string;
  numero_portal: string | null;
  tipo_previsto?: 'NOVA' | 'RASCUNHO' | null;
  chaves_portal?: string[];
  nfe_saida_id?: string | null;
  chamadas: number;
  erro?: string | null;
}
export interface ResultadoConsulta {
  linhas: LinhaConciliacao[];
  chamadas: number;
  parado: 'LIMITE' | 'ERRO_PORTAL' | 'ORCAMENTO' | null;
  puladas: string[];            // alvos não consultados porque a execução parou
}

// ── limite (por PESSOA) ───────────────────────────────────────────────────────────────────────
/** Hash estável da identidade do Portal (Client-Id via chaveDaCredencial) — nunca o segredo. */
export const hashPessoa = (identidade: string): string => crypto.createHash('sha256').update(identidade).digest('hex');
/** Hash da pessoa que autentica pela chave de PRODUÇÃO deste tenant (o mesmo valor que o cron lê). */
export async function pessoaHashDoTenant(db: TenantDB): Promise<string> {
  return hashPessoa(await identidadeDaCredencial(db, AMBIENTE));
}
const ehLimite = (e: any) => /PUCX-ER1001|limite de \d+ acessos/i.test(String(e?.message || '') + String(e?.bruto || ''));
const ehTrava60 = (e: any) => /PLAT-ER2033/.test(String(e?.message || '') + String(e?.bruto || ''));
const ehCredencial = (e: any) => e instanceof SiscomexError && (e.status === 401 || e.status === 403 || /PLAT-ER\d+/.test(e.message));
const semTabela = (e: any) => e?.code === '42P01' || e?.code === '42703';

/** Fim do bloqueio vigente da pessoa (linha LIMITE com bloqueado_ate no futuro) ou null. Tolera tenant sem a tabela. */
export async function limiteVigente(q: Qr, pessoaHash: string): Promise<Date | null> {
  try {
    const r = (await q.query(`/*NO LOAD BALANCE*/
      SELECT max(bloqueado_ate) AS ate FROM due_conciliacao
       WHERE resultado = 'LIMITE' AND pessoa_hash = $1 AND bloqueado_ate > now()`, [pessoaHash])).rows[0];
    return r?.ate ? new Date(r.ate) : null;
  } catch (e) { if (semTabela(e)) return null; throw e; }
}

// ── persistência da consulta ───────────────────────────────────────────────────────────────────
interface Gravar {
  origem: Origem; usuario: string | null; lote: string | null; modo: 'POR_NOTA' | 'POR_NUMERO';
  nfe_saida_id?: string | null; fatura_agregada_id?: string | null; numero_portal?: string | null;
  chaves_portal?: string[] | null; chaves_locais?: string[] | null; json_portal?: any; resultado: string;
  pessoa_hash?: string | null; bloqueado_ate?: Date | null; chamadas: number; erro?: string | null; due_id?: string | null;
}
async function gravar(q: Qr, g: Gravar): Promise<string> {
  const r = await q.query(`
    INSERT INTO due_conciliacao (origem, usuario, lote, modo, nfe_saida_id, fatura_agregada_id, numero_portal, ambiente,
           chaves_portal, chaves_locais, json_portal, consultado_em, resultado, pessoa_hash, bloqueado_ate, chamadas, erro, due_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb, CASE WHEN $11::jsonb IS NULL THEN NULL ELSE now() END,
            $12,$13,$14,$15,$16,$17)
    RETURNING id`,
    [g.origem, g.usuario, g.lote, g.modo, g.nfe_saida_id ?? null, g.fatura_agregada_id ?? null, g.numero_portal ?? null, AMBIENTE,
     g.chaves_portal ? JSON.stringify(g.chaves_portal) : null, g.chaves_locais ? JSON.stringify(g.chaves_locais) : null,
     g.json_portal != null ? JSON.stringify(g.json_portal) : null,
     g.resultado, g.pessoa_hash ?? null, g.bloqueado_ate ?? null, g.chamadas, g.erro ? String(g.erro).slice(0, 500) : null, g.due_id ?? null]);
  return r.rows[0].id;
}

// ── contexto e credencial (SEMPRE produção) ────────────────────────────────────────────────────
async function contextoProducao(db: TenantDB): Promise<{ ctx: SiscomexCtx; pessoa: string } | null> {
  const chave = await carregarChave(db, AMBIENTE);
  if (!chave) return null;
  const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
  const roleType = (await db.query(`SELECT role_type FROM config_due WHERE singleton = true LIMIT 1`)).rows[0]?.role_type || 'IMPEXP';
  return { ctx: { cnpj: soDigitos(emit?.cnpj), ambiente: AMBIENTE, chave, roleType }, pessoa: await pessoaHashDoTenant(db) };
}

// ── análise local de um DTO do Portal ──────────────────────────────────────────────────────────
interface Analise {
  resultado: string; numero: string; json: any; chavesPortal: string[]; chavesLocais: string[];
  tipo?: 'NOVA' | 'RASCUNHO' | null; erro?: string; nfe_saida_id?: string | null;
}
type Titular = { tipo: 'NOVA' | 'RASCUNHO' | 'RASCUNHO_PARCIAL' | 'CONFLITO_NFE'; due_id?: string; erro?: string };

const mesmoSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** A DU-E local tem exatamente estas NF-e (por chave de acesso)? */
async function mesmoConjunto(q: Qr, dueId: string, chavesPortal: string[]): Promise<boolean> {
  const rows = (await q.query(`SELECT DISTINCT ns.chave_acesso FROM due_nfes dn JOIN nfes_saida ns ON ns.id = dn.nfe_saida_id WHERE dn.due_id = $1`, [dueId])).rows;
  return mesmoSet(rows.map((r: any) => r.chave_acesso), [...new Set(chavesPortal)]);
}

/** Quem segura estas NF-e/processos em DU-E VIVA DE PRODUÇÃO (validação não conta — índices por ambiente). */
async function classificarTitulares(q: Qr, found: any[], chavesPortal: string[]): Promise<Titular> {
  const vivos = await vivosDe(q, found, AMBIENTE);
  if (!vivos.length) return { tipo: 'NOVA' };
  const ids = [...new Set(vivos.map((v: any) => v.due_id))];
  const ds = (await q.query(`SELECT id, status, numero FROM due WHERE id = ANY($1::uuid[])`, [ids])).rows;
  const soRascunhos = ds.length > 0 && ds.every((d: any) => d.status === 'RASCUNHO' && !d.numero);
  const resumo = vivos.slice(0, 3).map((v: any) => v.due_numero ? `DU-E ${v.due_numero}` : `rascunho ${String(v.due_id).slice(0, 8)}`).join(', ');
  if (!soRascunhos) return { tipo: 'CONFLITO_NFE', erro: `NF-e já em DU-E viva de produção (${resumo}).` };
  if (ds.length === 1 && await mesmoConjunto(q, ds[0].id, chavesPortal)) return { tipo: 'RASCUNHO', due_id: ds[0].id };
  return { tipo: 'RASCUNHO_PARCIAL', due_id: ds[0].id, erro: `Rascunho de produção com NF-e diferentes das do Portal (${resumo}).` };
}

/** Veredito local de um DTO: o conjunto do Portal é EXATAMENTE um conjunto local elegível (D-12)? */
async function avaliarDto(q: Qr, numero: string, json: any): Promise<Analise> {
  const base = { numero, json, chavesPortal: [] as string[], chavesLocais: [] as string[] };
  if (!Array.isArray(json?.itens) || !json.itens.length) return { ...base, resultado: 'NAO_RECONHECIDA', erro: 'Consulta da DU-E sem itens reconhecíveis.' };
  const situacao = String(json?.situacao || '');
  const chavesPortal = [...new Set(json.itens.map((it: any) => it?.itemDaNotaFiscalDeExportacao?.notaFiscal?.chaveDeAcesso).filter(Boolean))] as string[];
  if (/^CANCELADA/.test(situacao)) return { ...base, chavesPortal, resultado: 'CANCELADA', erro: situacao };
  if (!chavesPortal.length) return { ...base, resultado: 'DIVERGENTE', erro: 'DU-E do Portal sem NF-e identificáveis.' };
  const found = (await q.query(`/*NO LOAD BALANCE*/ ${SQL_NFES_BASE} AND ns.chave_acesso = ANY($1::text[])`, [chavesPortal])).rows;
  const chavesLocais = found.map((f: any) => f.chave_acesso);
  const faltam = chavesPortal.filter((c) => !chavesLocais.includes(c));
  if (faltam.length || new Set(found.map((f: any) => f.processo_id)).size !== found.length) {
    return { ...base, chavesPortal, chavesLocais, resultado: 'DIVERGENTE',
      erro: faltam.length ? `${faltam.length} NF-e do Portal não são NF-e autorizadas (última do processo) deste sistema.` : 'Mais de uma NF-e do Portal no mesmo processo.' };
  }
  const nfe_saida_id = found[0]?.nfe_saida_id ?? null;
  // A DU-E já existe aqui? (prova de JA_ADOTADA só com DU-E viva de produção e as mesmas NF-e)
  const local = (await q.query(`SELECT id, ambiente, viva FROM due WHERE numero = $1`, [numero])).rows[0];
  if (local) {
    const prova = local.viva && local.ambiente === AMBIENTE && await mesmoConjunto(q, local.id, chavesPortal);
    return { ...base, chavesPortal, chavesLocais, nfe_saida_id, resultado: prova ? 'JA_ADOTADA' : 'NUMERO_JA_LOCAL',
      erro: prova ? undefined : `O número ${numero} já existe neste sistema em outra DU-E.` };
  }
  const t = await classificarTitulares(q, found, chavesPortal);
  if (t.tipo === 'NOVA' || t.tipo === 'RASCUNHO') return { ...base, chavesPortal, chavesLocais, nfe_saida_id, resultado: 'PROPOSTA', tipo: t.tipo };
  return { ...base, chavesPortal, chavesLocais, nfe_saida_id, resultado: t.tipo, erro: t.erro };
}

// ── CONSULTAR ────────────────────────────────────────────────────────────────────────────────────
class Parada extends Error { constructor(public motivo: 'LIMITE' | 'ORCAMENTO', public ate?: Date) { super(motivo); } }

export async function consultarConciliacao(db: TenantDB, entrada: EntradaConsulta, chamarPortal: ChamarPortal, orcamento: Orcamento): Promise<ResultadoConsulta> {
  if (mockAtivo()) throw recusaMock();
  const meta = { origem: (entrada.origem ?? 'BOTAO') as Origem, usuario: entrada.usuario ?? null, lote: entrada.lote ?? null, modo: entrada.modo };
  const faturaId = entrada.modo === 'POR_NOTA' ? entrada.fatura_id ?? null : null;
  const out: ResultadoConsulta = { linhas: [], chamadas: 0, parado: null, puladas: [] };

  const cred = await contextoProducao(db);
  if (!cred) {   // D-07: tenant sem chave de produção → SEM_CREDENCIAL, 0 chamadas
    const alvos: (string | null)[] = entrada.modo === 'POR_NUMERO' ? entrada.numeros : [null];
    for (const a of alvos) {
      const id = await gravar(db, { ...meta, numero_portal: a, fatura_agregada_id: faturaId,
        nfe_saida_id: entrada.modo === 'POR_NOTA' ? entrada.nfe_saida_id ?? null : null, resultado: 'SEM_CREDENCIAL', chamadas: 0,
        erro: 'Este tenant não tem chave de acesso de PRODUÇÃO do Portal Único configurada.' });
      out.linhas.push({ id, resultado: 'SEM_CREDENCIAL', numero_portal: a, chamadas: 0 });
    }
    return out;
  }
  const { ctx, pessoa } = cred;

  // Cada GET passa por aqui: orçamento da execução + LIMITE vigente da pessoa, ANTES da chamada.
  let usadas = 0;
  const chamar = async (path: string) => {
    if (usadas >= orcamento.max) throw new Parada('ORCAMENTO');
    const ate = await limiteVigente(db, pessoa);
    if (ate) throw new Parada('LIMITE', ate);
    usadas++;
    return chamarPortal('GET', path, ctx);
  };
  const registrarLimite = async (e: any, base: Omit<Gravar, 'resultado' | 'chamadas'>, chamadas: number): Promise<LinhaConciliacao> => {
    // escalada do Portal: 1 h → 6 h → 24 h na reincidência
    const n = Number((await db.query(`SELECT count(*)::int AS n FROM due_conciliacao WHERE resultado = 'LIMITE' AND pessoa_hash = $1 AND criado_em > now() - interval '48 hours'`, [pessoa])).rows[0]?.n ?? 0);
    const horas = n === 0 ? 1 : n === 1 ? 6 : 24;
    const ate = new Date(Date.now() + horas * 3600_000);
    const id = await gravar(db, { ...base, resultado: 'LIMITE', pessoa_hash: pessoa, bloqueado_ate: ate, chamadas, erro: String(e?.message || e).slice(0, 300) });
    return { id, resultado: 'LIMITE', numero_portal: base.numero_portal ?? null, chamadas, erro: `Limite de acessos do Portal; bloqueado até ${ate.toISOString()}.` };
  };

  /** Uma unidade de trabalho (um número, ou uma semente de NF-e). Devolve false se a execução deve PARAR. */
  async function unidade(base: Omit<Gravar, 'resultado' | 'chamadas' | 'numero_portal'> & { numero_portal?: string | null },
                         trabalho: () => Promise<{ resultado: string; numero?: string | null; analise?: Analise; erro?: string; chaves?: string[] }>, alvo: string): Promise<boolean> {
    const antes = usadas;
    try {
      const r = await trabalho();
      const a = r.analise;
      const id = await gravar(db, { ...base, numero_portal: r.numero ?? base.numero_portal ?? null, resultado: r.resultado, chamadas: usadas - antes,
        chaves_portal: a?.chavesPortal?.length ? a.chavesPortal : (r.chaves ?? null), chaves_locais: a?.chavesLocais?.length ? a.chavesLocais : null,
        json_portal: a && ['PROPOSTA', 'DIVERGENTE', 'CANCELADA', 'JA_ADOTADA', 'NUMERO_JA_LOCAL', 'CONFLITO_NFE', 'RASCUNHO_PARCIAL'].includes(r.resultado) ? a.json : null,
        nfe_saida_id: a?.nfe_saida_id ?? base.nfe_saida_id ?? null, erro: r.erro ?? a?.erro ?? null });
      out.linhas.push({ id, resultado: r.resultado, numero_portal: r.numero ?? base.numero_portal ?? null, tipo_previsto: a?.tipo ?? null,
        chaves_portal: a?.chavesPortal ?? r.chaves, nfe_saida_id: a?.nfe_saida_id ?? base.nfe_saida_id ?? null, chamadas: usadas - antes, erro: r.erro ?? a?.erro ?? null });
      return true;
    } catch (e: any) {
      if (e instanceof Parada) {
        out.parado = e.motivo; out.puladas.push(alvo);
        if (e.motivo === 'LIMITE') out.linhas.push({ id: null, resultado: 'LIMITE', numero_portal: base.numero_portal ?? null, chamadas: 0, erro: `Bloqueio vigente do Portal até ${e.ate?.toISOString()}; nenhuma chamada feita.` });
        return false;
      }
      if (e instanceof SiscomexError && ehLimite(e)) { out.parado = 'LIMITE'; out.linhas.push(await registrarLimite(e, { ...base, numero_portal: base.numero_portal ?? null }, usadas - antes)); return false; }
      // PLAT-ER2033 (trava de 60 s), credencial recusada ou erro inesperado: para tudo, sem insistir
      const id = await gravar(db, { ...base, numero_portal: base.numero_portal ?? null, resultado: 'ERRO_PORTAL', chamadas: usadas - antes, erro: String(e?.message || e).slice(0, 300) });
      out.linhas.push({ id, resultado: 'ERRO_PORTAL', numero_portal: base.numero_portal ?? null, chamadas: usadas - antes, erro: String(e?.message || e).slice(0, 300) });
      if (!(e instanceof SiscomexError) || ehTrava60(e) || ehCredencial(e)) { out.parado = 'ERRO_PORTAL'; return false; }
      return true;
    }
  }

  /** GET numero-da-due → DTO ou "não encontrada" (204 / 404). */
  const dtoDe = async (numero: string): Promise<any | null> => {
    let r;
    try { r = await chamar(`/due/api/ext/due/numero-da-due/${encodeURIComponent(numero)}`); }
    catch (e) { if (e instanceof SiscomexError && e.status === 404) return null; throw e; }
    return r.status === 204 || r.json == null ? null : r.json;
  };

  if (entrada.modo === 'POR_NUMERO') {
    const alvos = entrada.numeros;
    for (let i = 0; i < alvos.length; i++) {
      const bruto = String(alvos[i] ?? '').trim();
      const numero = normalizarNumeroDue(bruto);
      const continuar = await unidade({ ...meta, numero_portal: numero ?? bruto.slice(0, 40), fatura_agregada_id: null }, async () => {
        if (!numero) return { resultado: 'NAO_RECONHECIDA', erro: 'Número de DU-E em formato inválido.' };
        // já existe aqui? (unq_due_numero é global) → 0 chamadas
        const loc = (await db.query(`/*NO LOAD BALANCE*/ SELECT id, status FROM due WHERE numero = $1`, [numero])).rows[0];
        if (loc) return { resultado: 'NUMERO_JA_LOCAL', numero, erro: `O número ${numero} já existe neste sistema (DU-E ${String(loc.id).slice(0, 8)}, ${loc.status}).` };
        const json = await dtoDe(numero);
        if (!json) return { resultado: 'NAO_ENCONTRADA', numero, erro: 'O Portal não conhece este número.' };
        const a = await avaliarDto(db, numero, json);
        return { resultado: a.resultado, numero, analise: a };
      }, numero ?? bruto);
      if (!continuar) { out.puladas.push(...alvos.slice(i + 1).map((x) => String(x))); break; }
    }
    out.chamadas = usadas;
    return out;
  }

  // POR_NOTA: cobertura por sementes — cada DU-E do Portal cobre as NF-e que contém; consulta só as ainda descobertas.
  const filtro = entrada.nfe_saida_id ? `AND ns.id = $2::uuid` : `AND p.fatura_agregada_id = $2::uuid`;
  const ref = entrada.nfe_saida_id ?? entrada.fatura_id;
  if (!ref || !UUID_RE.test(String(ref))) throw httpErr(400, 'Informe nfe_saida_id ou fatura_id (uuid).');
  const sementes = (await db.query(`/*NO LOAD BALANCE*/ ${SQL_NFES_BASE} ${sqlNfeLivre(1)} ${filtro} ORDER BY p.numero, ns.numero`, [AMBIENTE, ref])).rows;
  if (!sementes.length && entrada.nfe_saida_id) throw httpErr(422, 'Esta NF-e não está elegível: precisa estar autorizada, ser a última do processo e não estar em DU-E viva de produção.');
  const cobertas = new Set<string>();
  for (let i = 0; i < sementes.length; i++) {
    const s = sementes[i];
    if (cobertas.has(s.chave_acesso)) continue;
    cobertas.add(s.chave_acesso);   // a semente nunca é reconsultada, qualquer que seja o desfecho
    const continuar = await unidade({ ...meta, nfe_saida_id: s.nfe_saida_id, fatura_agregada_id: faturaId }, async () => {
      const r1 = await chamar(`/due/api/ext/due?nota-fiscal=${encodeURIComponent(s.chave_acesso)}`);
      const vazio = r1.status === 204 || r1.json == null || (Array.isArray(r1.json) && r1.json.length === 0);
      if (vazio) return { resultado: 'NAO_ENCONTRADA', erro: 'O Portal não tem DU-E com esta NF-e.' };
      if (!Array.isArray(r1.json)) return { resultado: 'NAO_RECONHECIDA', erro: 'A busca por nota não devolveu uma lista.' };
      const numeros = [...new Set((r1.json as any[]).flatMap((l: any) => [...String(l?.href || '').toUpperCase().matchAll(RE_NUMERO_DUE)].map((m) => m[1] + m[2])))];
      if (!numeros.length) return { resultado: 'NAO_RECONHECIDA', erro: 'Link do Portal sem número de DU-E reconhecível.' };
      if (numeros.length > 1) return { resultado: 'VARIAS', erro: `Mais de uma DU-E com esta NF-e: ${numeros.join(', ')}.` };
      const json = await dtoDe(numeros[0]);
      if (!json) return { resultado: 'NAO_ENCONTRADA', numero: numeros[0], erro: 'O Portal não devolveu a DU-E achada.' };
      const a = await avaliarDto(db, numeros[0], json);
      a.chavesPortal.forEach((c) => cobertas.add(c));
      return { resultado: a.resultado, numero: numeros[0], analise: a };
    }, s.chave_acesso);
    if (!continuar) { out.puladas.push(...sementes.slice(i + 1).filter((x: any) => !cobertas.has(x.chave_acesso)).map((x: any) => x.chave_acesso)); break; }
  }
  out.chamadas = usadas;
  return out;
}

// ── ADOTAR ───────────────────────────────────────────────────────────────────────────────────────
export interface ResultadoAdocao {
  ok: boolean; http: number; resultado: string; idempotente?: boolean;
  due_id?: string | null; numero?: string | null; tipo_adocao?: string | null; message: string;
}

async function marcar(c: Qr, id: string, resultado: string, erro: string | null, dueId?: string | null): Promise<void> {
  await c.query(`UPDATE due_conciliacao SET resultado = $2, erro = $3, due_id = COALESCE($4::uuid, due_id) WHERE id = $1 AND resultado = 'PROPOSTA'`,
    [id, resultado, erro ? erro.slice(0, 500) : null, dueId ?? null]);
}
const falha = (resultado: string, message: string, http = 409): ResultadoAdocao => ({ ok: false, http, resultado, message });

/** Adoção: 0 Portal, UMA transação no primário. Só PROPOSTA avança; ADOTADA responde sucesso sem gravar. */
export async function adotarConciliacao(db: TenantDB, conciliacaoId: string, usuario: string | null): Promise<ResultadoAdocao> {
  if (mockAtivo()) throw recusaMock();
  if (!UUID_RE.test(String(conciliacaoId))) throw httpErr(400, 'conciliacao_id inválido.');
  const pre = (await db.query(`/*NO LOAD BALANCE*/ SELECT numero_portal FROM due_conciliacao WHERE id = $1`, [conciliacaoId])).rows[0];
  if (!pre) throw httpErr(404, 'Consulta da conciliação não encontrada.');
  const numeroLock = String(pre.numero_portal ?? conciliacaoId);
  const est: { ramo: 'NOVA' | 'RASCUNHO' | null } = { ramo: null };
  const travar = (c: Qr) => c.query(`/*NO LOAD BALANCE*/ SELECT pg_advisory_xact_lock(hashtext('due-conciliacao'), hashtext($1::text))`, [numeroLock]);

  try {
    return await db.transaction(async (c) => {
      await travar(c);   // chave por NÚMERO: serializa botão, rotina e lote sobre a mesma DU-E
      const L = (await c.query(`SELECT *, EXTRACT(EPOCH FROM (now() - consultado_em))::float8 AS idade_s FROM due_conciliacao WHERE id = $1 FOR UPDATE`, [conciliacaoId])).rows[0];
      if (!L) throw httpErr(404, 'Consulta da conciliação não encontrada.');

      // guarda de estado
      if (L.resultado === 'ADOTADA') return { ok: true, http: 200, resultado: 'ADOTADA', idempotente: true, due_id: L.due_id, numero: L.numero_portal, tipo_adocao: L.tipo_adocao, message: `DU-E ${L.numero_portal} já estava adotada (nada foi gravado).` };
      if (L.resultado !== 'PROPOSTA') return falha(L.resultado, `Esta consulta está em ${L.resultado} — não pode ser adotada; faça uma nova consulta.`);

      // SUPERADA: consulta mais nova do MESMO número com resultado informativo ≠ PROPOSTA (uma PROPOSTA mais nova é tratada pelo lote e por JA_ADOTADA) invalida esta PROPOSTA
      if (L.numero_portal) {
        const nova = (await c.query(`SELECT resultado FROM due_conciliacao WHERE numero_portal = $1 AND id <> $2
            AND COALESCE(consultado_em, criado_em) > COALESCE($3::timestamptz, $4::timestamptz)
            AND resultado NOT IN ('PROPOSTA','ADOTADA','JA_ADOTADA','LIMITE','SEM_CREDENCIAL','ERRO_PORTAL','EXPIRADA')
          ORDER BY COALESCE(consultado_em, criado_em) DESC LIMIT 1`, [L.numero_portal, conciliacaoId, L.consultado_em, L.criado_em])).rows[0];
        if (nova) {
          await marcar(c, conciliacaoId, 'EXPIRADA', `Superada por consulta mais nova do mesmo número (${nova.resultado}).`);
          return falha('EXPIRADA', 'Há uma consulta mais nova desta DU-E — esta ficou superada; adote a mais recente.');
        }
      }

      const numero: string = L.numero_portal;
      const json = L.json_portal;
      if (L.ambiente !== AMBIENTE) return falha('PROPOSTA', 'A conciliação só adota DU-E do ambiente de produção.');
      if (!json || !numero) return falha('PROPOSTA', 'Consulta sem o conteúdo do Portal — faça uma nova consulta.');
      if (!L.consultado_em || Number(L.idade_s) > validadeDoDto(json?.situacao)) {   // D-20
        await marcar(c, conciliacaoId, 'EXPIRADA', 'DTO vencido: o resultado da consulta passou da validade.');
        return falha('EXPIRADA', 'A consulta venceu (24 h para DU-E averbada, 30 min para as demais) — faça uma nova consulta.');
      }
      const chavesPortal: string[] = Array.isArray(L.chaves_portal) ? L.chaves_portal : [];
      if (!chavesPortal.length) return falha('PROPOSTA', 'Consulta sem as NF-e do Portal — faça uma nova consulta.');

      // a DU-E já existe aqui? JA_ADOTADA só com PROVA (viva, produção, mesmas NF-e); senão NUMERO_JA_LOCAL
      const local = (await c.query(`SELECT id, ambiente, viva FROM due WHERE numero = $1`, [numero])).rows[0];
      if (local) {
        const prova = local.viva && local.ambiente === AMBIENTE && await mesmoConjunto(c, local.id, chavesPortal);
        await marcar(c, conciliacaoId, prova ? 'JA_ADOTADA' : 'NUMERO_JA_LOCAL', prova ? null : `O número ${numero} já existe neste sistema em outra DU-E.`, local.id);
        return prova
          ? { ok: true, http: 200, resultado: 'JA_ADOTADA', due_id: local.id, numero, message: `DU-E ${numero} já está neste sistema com as mesmas NF-e.` }
          : falha('NUMERO_JA_LOCAL', `O número ${numero} já existe neste sistema em outra DU-E.`);
      }

      // revalidação LOCAL (predicado de SQL_NFES_BASE, FOR SHARE) + igualdade de conjuntos (D-12)
      const found = (await c.query(`${SQL_NFES_BASE} AND ns.chave_acesso = ANY($1::text[]) FOR SHARE OF ns`, [chavesPortal])).rows;
      const chavesLocais = found.map((f: any) => f.chave_acesso);
      const faltam = chavesPortal.filter((x) => !chavesLocais.includes(x));
      if (faltam.length || found.length !== chavesPortal.length || new Set(found.map((f: any) => f.processo_id)).size !== found.length) {
        const m = `${faltam.length || 'Alguma'} NF-e do Portal deixou de ser a última NF-e autorizada do processo (ou há mais de uma por processo) desde a consulta.`;
        await marcar(c, conciliacaoId, 'CONFLITO_NFE', m);
        return falha('CONFLITO_NFE', m);
      }
      const tit = await classificarTitulares(c, found, chavesPortal);
      if (tit.tipo === 'CONFLITO_NFE' || tit.tipo === 'RASCUNHO_PARCIAL') {
        await marcar(c, conciliacaoId, tit.tipo, tit.erro ?? null);
        return falha(tit.tipo, tit.erro || 'Conflito com DU-E existente.');
      }

      // processos: FOR UPDATE + numero_due já preenchido (D-13)
      const procs = (await c.query(`SELECT id, numero, numero_due, atualizado_em::text AS atualizado_em_txt FROM processos WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
        [found.map((f: any) => f.processo_id)])).rows;
      for (const p of procs) {
        const nd = String(p.numero_due ?? '').trim();
        if (nd && normalizarNumeroDue(nd) !== numero) {
          const m = `O processo ${p.numero} já tem numero_due "${nd}", diferente de ${numero}. Nada foi gravado.`;
          await marcar(c, conciliacaoId, 'CONFLITO_NUMERO', m);
          return falha('CONFLITO_NUMERO', m);
        }
      }
      const anterior = procs.map((p: any) => ({ processo_id: p.id, numero_due: p.numero_due ?? null, atualizado_em: p.atualizado_em_txt }));

      let dueId: string; let estadoAnterior: any = null;
      if (tit.tipo === 'RASCUNHO') {
        // adoção no rascunho exato (de PRODUÇÃO): guarda o estado anterior p/ a reversão e reusa a função da F1
        est.ramo = 'RASCUNHO'; dueId = tit.due_id!;
        estadoAnterior = (await c.query(`
          SELECT jsonb_build_object('status', status, 'numero', numero, 'ruc', ruc, 'json_retorno', json_retorno, 'json_consulta', json_consulta,
                 'situacao_siscomex', situacao_siscomex, 'canal', canal, 'data_registro', data_registro, 'data_desembaraco', data_desembaraco,
                 'data_averbacao', data_averbacao, 'ambiente', ambiente, 'motivo_rejeicao', motivo_rejeicao, 'atualizado_em', atualizado_em::text) AS est
            FROM due WHERE id = $1 FOR UPDATE`, [dueId])).rows[0]?.est ?? null;
        const ok = await adotarNoRascunho(c, dueId, { numero, ambiente: AMBIENTE, json, chaveBusca: chavesPortal[0] });
        if (!ok) { const m = 'O rascunho mudou de estado durante a adoção.'; await marcar(c, conciliacaoId, 'RASCUNHO_PARCIAL', m); return falha('RASCUNHO_PARCIAL', m); }
      } else {
        // adoção NOVA: DU-E já registrada (REGISTRADA; a situação real vem do DTO em aplicarConsultaDueTx)
        est.ramo = 'NOVA';
        const crts = new Set(found.map((f: any) => f.crt_id || null));
        const crtId = crts.size === 1 ? [...crts][0] : null;                       // D-22: único CRT comum, senão NULL
        const moedas = new Set(found.map((f: any) => f.moeda).filter(Boolean));
        const moeda = moedas.size === 1 && found.every((f: any) => f.moeda) ? [...moedas][0] : null;
        const emit = (await c.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
        const evReg = (Array.isArray(json?.eventosDoHistorico) ? json.eventosDoHistorico : []).find((e: any) => /^registro$/i.test(String(e?.evento || '').trim()));
        const dataRegistro = evReg?.dataEHoraDoEvento ? String(evReg.dataEHoraDoEvento).replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : null;
        dueId = (await c.query(`
          INSERT INTO due (crt_id, ambiente, status, numero, ruc, declarante_cnpj, moeda, json_retorno, data_registro, atualizado_em)
          VALUES ($1, 'producao', 'REGISTRADA', $2, $3, $4, $5, $6::jsonb, COALESCE($7::timestamptz, now()), now()) RETURNING id`,
          [crtId, numero, json?.ruc ? String(json.ruc).slice(0, 35) : null, soDigitos(emit?.cnpj) || null, moeda,
           JSON.stringify({ origem: 'CONCILIACAO', lote: L.lote ?? null, conciliacao_id: conciliacaoId, em: new Date().toISOString() }), dataRegistro])).rows[0].id;
        await c.query(`INSERT INTO due_nfes (due_id, nfe_saida_id, processo_id) SELECT $1, t.nfe, t.proc FROM unnest($2::uuid[], $3::uuid[]) AS t(nfe, proc)`,
          [dueId, found.map((f: any) => f.nfe_saida_id), found.map((f: any) => f.processo_id)]);
      }

      await espelharNumeroDue(c, dueId, numero);            // só PRODUÇÃO chega aqui
      await aplicarConsultaDueTx(c as PoolClient, dueId, json);   // situação, canal, datas oficiais, eventos — NA MESMA transação
      await c.query(`
        INSERT INTO due_eventos (due_id, evento, motivo, detalhes, responsavel, data_evento, origem, payload)
        VALUES ($1, 'ADOTADA_POR_CONCILIACAO', 'Adotada por conciliação com o Portal Único', $2, $3, now(), 'SISTEMA', $4::jsonb)
        ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
        [dueId, `tipo=${est.ramo}; conciliacao=${conciliacaoId}`.slice(0, 400), usuario ? String(usuario).slice(0, 100) : null,
         JSON.stringify({ conciliacao_id: conciliacaoId, tipo_adocao: est.ramo, lote: L.lote ?? null })]);
      // adotada_em = now() da MESMA transação = processos.atualizado_em = due_eventos.criado_em (a reversão compara por igualdade)
      await c.query(`
        UPDATE due_conciliacao SET resultado = 'ADOTADA', due_id = $2, tipo_adocao = $3, adotada_em = now(), chaves_locais = $4::jsonb,
               numero_due_anterior = $5::jsonb, estado_anterior_due = $6::jsonb, erro = NULL
         WHERE id = $1`,
        [conciliacaoId, dueId, est.ramo, JSON.stringify(chavesLocais), JSON.stringify(anterior), estadoAnterior ? JSON.stringify(estadoAnterior) : null]);
      return { ok: true, http: 200, resultado: 'ADOTADA', due_id: dueId, numero, tipo_adocao: est.ramo, message: `DU-E ${numero} trazida do Portal e ligada a ${found.length} NF-e/processo(s).` };
    });
  } catch (e: any) {
    if (e?.code !== '23505') throw e;
    // 23505 (corrida com createDue/outra adoção): a transação foi DESFEITA. Nova transação relê no primário.
    return db.transaction(async (c) => {
      await travar(c);
      const L = (await c.query(`SELECT * FROM due_conciliacao WHERE id = $1 FOR UPDATE`, [conciliacaoId])).rows[0];
      if (!L) throw httpErr(404, 'Consulta da conciliação não encontrada.');
      if (L.resultado === 'ADOTADA') return { ok: true, http: 200, resultado: 'ADOTADA', idempotente: true, due_id: L.due_id, numero: L.numero_portal, tipo_adocao: L.tipo_adocao, message: `DU-E ${L.numero_portal} já estava adotada (nada foi gravado).` };
      if (L.resultado !== 'PROPOSTA') return falha(L.resultado, `Esta consulta está em ${L.resultado}.`);
      const numero: string = L.numero_portal;
      const chavesPortal: string[] = Array.isArray(L.chaves_portal) ? L.chaves_portal : [];
      const local = (await c.query(`SELECT id, ambiente, viva FROM due WHERE numero = $1`, [numero])).rows[0];
      if (local && local.viva && local.ambiente === AMBIENTE && await mesmoConjunto(c, local.id, chavesPortal)) {
        await marcar(c, conciliacaoId, 'JA_ADOTADA', null, local.id);   // prova: due(numero, produção, viva) com as mesmas NF-e
        return { ok: true, http: 200, resultado: 'JA_ADOTADA', due_id: local.id, numero, message: `DU-E ${numero} já está neste sistema com as mesmas NF-e.` };
      }
      const r = est.ramo === 'RASCUNHO' ? 'RASCUNHO_PARCIAL' : 'CONFLITO_INDICE';
      const m = `Corrida detectada pelo banco (índice único): ${e?.constraint || 'unq'}. Nada foi gravado; confira a DU-E existente e refaça a consulta.`;
      await marcar(c, conciliacaoId, r, m);
      return falha(r, m);
    });
  }
}

// ── REVERTER (F3b) ───────────────────────────────────────────────────────────────────────────────
/** Janelas UTC reservadas ao cron do consultar-dues (09:30) e à futura rotina (08:10): reverter NÃO roda nelas. */
const JANELAS_RESERVADAS_UTC = [8, 9];
export const janelaReservada = (agora: Date = new Date()): boolean => JANELAS_RESERVADAS_UTC.includes(agora.getUTCHours());

export interface RelatorioReversao {
  lote: string;
  revertidas: { numero: string; tipo: string | null }[];
  /** processo editado depois: o que NÃO foi tocado (ou só parcialmente) e por quê */
  avisos: string[];
  /** linhas que continuam ADOTADA porque a reversão delas foi recusada (nada foi desfeito nelas) */
  nao_revertidas: { numero: string; motivo: string }[];
  /** números pedidos que não têm linha ADOTADA neste lote (já revertidos, nunca adotados, formato inválido) */
  ignoradas: string[];
}

/**
 * Desfaz as adoções ADOTADA de um lote, em UMA transação, com o mesmo advisory lock por número da adoção.
 * SOMENTE sob ordem explícita (script --reverter); fora das janelas 08/09 UTC. Idempotente: reverter de novo não acha
 * linha ADOTADA e não toca em nada.
 *  · NOVA     → restaura processos.numero_due onde ainda é N; atualizado_em só se ainda == adotada_em; DELETE da DU-E criada
 *               pela conciliação (due_id + json_retorno.conciliacao_id; cascade leva due_nfes/due_eventos).
 *  · RASCUNHO → NUNCA delete: devolve o estado anterior (estado_anterior_due), apaga só os eventos com criado_em = adotada_em.
 */
export async function reverterLote(db: TenantDB, lote: string, numeros?: string[], opts: { agora?: Date } = {}): Promise<RelatorioReversao> {
  if (!String(lote || '').trim()) throw httpErr(400, 'Informe o lote a reverter.');
  if (janelaReservada(opts.agora)) throw Object.assign(httpErr(409, 'Reversão recusada: as janelas 08 e 09 UTC são do cron do consultar-dues e da rotina. Rode em outro horário.'), { errorCode: 'JANELA_RESERVADA' });
  const rel: RelatorioReversao = { lote, revertidas: [], avisos: [], nao_revertidas: [], ignoradas: [] };
  let filtro: string[] | null = null;
  if (numeros) {
    filtro = [];
    for (const n of numeros) { const nn = normalizarNumeroDue(String(n)); if (nn) filtro.push(nn); else rel.ignoradas.push(String(n).slice(0, 40)); }
  }

  return db.transaction(async (c) => {
    const alvo = (await c.query(`/*NO LOAD BALANCE*/ SELECT id, numero_portal FROM due_conciliacao
       WHERE lote = $1 AND resultado = 'ADOTADA' AND ($2::text[] IS NULL OR numero_portal = ANY($2::text[]))
       ORDER BY numero_portal, id`, [lote, filtro])).rows;
    // trava por número, em ordem (sem deadlock com adoções concorrentes), antes de ler/travar as linhas
    for (const n of [...new Set(alvo.map((r: any) => String(r.numero_portal ?? r.id)))].sort())
      await c.query(`/*NO LOAD BALANCE*/ SELECT pg_advisory_xact_lock(hashtext('due-conciliacao'), hashtext($1::text))`, [n]);
    const linhas = alvo.length ? (await c.query(`
      SELECT *, adotada_em::text AS adotada_txt FROM due_conciliacao WHERE id = ANY($1::uuid[]) AND resultado = 'ADOTADA'
       ORDER BY numero_portal, id FOR UPDATE`, [alvo.map((r: any) => r.id)])).rows : [];
    if (filtro) for (const n of filtro) if (!linhas.some((l: any) => l.numero_portal === n)) rel.ignoradas.push(n);

    for (const L of linhas) {
      const N: string = L.numero_portal;
      await c.query('SAVEPOINT rev_linha');
      try {
        const recusa = await reverterLinha(c, L, rel);
        if (recusa) { await c.query('ROLLBACK TO SAVEPOINT rev_linha'); rel.nao_revertidas.push({ numero: N, motivo: recusa }); }
        else { await c.query('RELEASE SAVEPOINT rev_linha'); rel.revertidas.push({ numero: N, tipo: L.tipo_adocao }); }
      } catch (e: any) {
        await c.query('ROLLBACK TO SAVEPOINT rev_linha');
        rel.nao_revertidas.push({ numero: N, motivo: `erro ao reverter: ${String(e?.message || e).slice(0, 200)}` });
      }
    }
    return rel;
  });
}

/** Reverte UMA linha ADOTADA dentro da transação do lote. Devolve o motivo da recusa (nada desfeito) ou null. */
async function reverterLinha(c: Qr, L: any, rel: RelatorioReversao): Promise<string | null> {
  const N: string = L.numero_portal;
  const dueId: string | null = L.due_id;
  if (!dueId) return 'a linha não aponta mais para a DU-E (due_id vazio) — nada a desfazer com segurança';
  const due = (await c.query(`SELECT id, numero, json_retorno FROM due WHERE id = $1 FOR UPDATE`, [dueId])).rows[0];
  if (!due) return 'a DU-E adotada não existe mais';

  // 1) DU-E
  if (L.tipo_adocao === 'NOVA') {
    const del = await c.query(`DELETE FROM due WHERE id = $1 AND json_retorno->>'conciliacao_id' = $2`, [dueId, L.id]);
    if (!del.rowCount) return 'a DU-E não leva mais a marca desta conciliação (json_retorno) — não será apagada';
  } else if (L.tipo_adocao === 'RASCUNHO') {
    if (!L.estado_anterior_due) return 'sem estado anterior gravado do rascunho';
    if (due.numero !== N) return `a DU-E mudou de número desde a adoção (${due.numero ?? 'sem número'}) — não será revertida`;
    await c.query(`
      UPDATE due d SET status = r.status, numero = r.numero, ruc = r.ruc, json_retorno = r.json_retorno, json_consulta = r.json_consulta,
             situacao_siscomex = r.situacao_siscomex, canal = r.canal, data_registro = r.data_registro, data_desembaraco = r.data_desembaraco,
             data_averbacao = r.data_averbacao, ambiente = r.ambiente, motivo_rejeicao = r.motivo_rejeicao,
             atualizado_em = CASE WHEN d.atualizado_em = $3::timestamptz THEN r.atualizado_em ELSE d.atualizado_em END
        FROM jsonb_populate_record(NULL::due, $2::jsonb) r WHERE d.id = $1`, [dueId, JSON.stringify(L.estado_anterior_due), L.adotada_txt]);
    await c.query(`DELETE FROM due_eventos WHERE due_id = $1 AND criado_em = $2::timestamptz`, [dueId, L.adotada_txt]);
  } else return `tipo de adoção desconhecido (${L.tipo_adocao})`;

  // 2) processos (só onde o número ainda é o desta DU-E; atualizado_em só se ninguém mexeu depois)
  const ant: any[] = Array.isArray(L.numero_due_anterior) ? L.numero_due_anterior : [];
  if (ant.length) {
    const ps = (await c.query(`SELECT id, numero, numero_due, (atualizado_em = $2::timestamptz) AS intacto FROM processos WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [ant.map((a) => a.processo_id), L.adotada_txt])).rows;
    for (const a of ant) {
      const p = ps.find((x: any) => x.id === a.processo_id);
      if (!p) { rel.avisos.push(`DU-E ${N}: processo ${String(a.processo_id).slice(0, 8)} não existe mais — nada a restaurar`); continue; }
      if (normalizarNumeroDue(String(p.numero_due ?? '')) !== N) {
        rel.avisos.push(`DU-E ${N}: processo ${p.numero} foi editado depois (numero_due agora "${p.numero_due ?? ''}") — NÃO tocado`); continue;
      }
      await c.query(`UPDATE processos SET numero_due = $2, atualizado_em = CASE WHEN $3::boolean THEN $4::timestamptz ELSE atualizado_em END WHERE id = $1`,
        [p.id, a.numero_due ?? null, p.intacto === true, a.atualizado_em ?? null]);
      if (p.intacto !== true) rel.avisos.push(`DU-E ${N}: processo ${p.numero} teve outra edição depois da adoção — numero_due restaurado, atualizado_em preservado`);
    }
  }

  // 3) a linha (libera o índice único parcial de ADOTADA por número)
  await c.query(`UPDATE due_conciliacao SET resultado = 'REVERTIDA', erro = $2 WHERE id = $1 AND resultado = 'ADOTADA'`,
    [L.id, `Revertida (${L.tipo_adocao}) em ${new Date().toISOString()}`]);
  return null;
}

// ── HTTP ─────────────────────────────────────────────────────────────────────────────────────────
const uuid = z.string().regex(UUID_RE, 'uuid inválido');
export const consultarSchema = z.discriminatedUnion('modo', [
  z.object({ modo: z.literal('POR_NOTA'), nfe_saida_id: uuid.optional(), fatura_id: uuid.optional() }),
  z.object({ modo: z.literal('POR_NUMERO'), numeros: z.array(z.string().min(1).max(40)).min(1).max(40) }),
]).refine((v) => v.modo !== 'POR_NOTA' || !!v.nfe_saida_id !== !!v.fatura_id, { message: 'informe nfe_saida_id OU fatura_id' });
export const adotarSchema = z.object({ conciliacao_id: uuid });

const quemDe = (req: Request) => String((req.user as any)?.nome || (req.user as any)?.username || 'operador').slice(0, 100);


/** POST /api/due/conciliacao/consultar — botão "Procurar e trazer do Portal": consulta (≤ 10 chamadas por hora) e grava só a auditoria. */
export async function consultarConciliacaoHttp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const b: any = req.body;
    // orçamento do botão: 10 por hora, contando o que o botão já gastou na última hora
    const gasto = Number((await db.query(`SELECT COALESCE(sum(chamadas), 0)::int AS n FROM due_conciliacao WHERE origem = 'BOTAO' AND criado_em > now() - interval '1 hour'`)).rows[0]?.n ?? 0);
    const max = ORCAMENTO_BOTAO_HORA - gasto;
    if (max <= 0) { res.status(429).json({ success: false, error: 'ORCAMENTO_BOTAO', message: `O botão já fez ${gasto} consultas ao Portal na última hora (limite ${ORCAMENTO_BOTAO_HORA}). Tente de novo mais tarde.` }); return; }
    const entrada: EntradaConsulta = { ...b, origem: 'BOTAO', usuario: quemDe(req) };
    const r = await consultarConciliacao(db, entrada, chamarPortalReal, { max });
    res.json({ success: true, data: r });
  } catch (e: any) {
    if (e?.status) { res.status(e.status).json({ success: false, error: e.errorCode, message: e.message }); return; }
    next(e);
  }
}

/** POST /api/due/conciliacao/adotar { conciliacao_id } — 0 Portal. */
export async function adotarConciliacaoHttp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await adotarConciliacao(req.db!, req.body.conciliacao_id, quemDe(req));
    res.status(r.http).json({ success: r.ok, data: r, message: r.message });
  } catch (e: any) {
    if (e?.status) { res.status(e.status).json({ success: false, error: e.errorCode, message: e.message }); return; }
    next(e);
  }
}
