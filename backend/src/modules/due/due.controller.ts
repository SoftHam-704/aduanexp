import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';
import { TenantDB } from '../../config/database';
import type { PoolClient } from 'pg';
import { CFG_DUE_COLS, carregarChave, statusChave } from './due-credencial';
import { atributosPorNcm, dicaAtributoFaltante, exigidosExportacao } from './due-atributos';
import { decryptSecret } from '../../shared/utils/crypto';
import { buildDueXml, DueXmlInput, DueXmlItem, DueXmlNota } from './due-xml-builder';
import { chamar, SiscomexError, SiscomexCtx, AmbienteDue } from './siscomex.client';
import { sqlCrtDaDue } from './due-crt';

// DU-E (Declaração Única de Exportação — Siscomex Portal Único). Fase E do blueprint
// (docs/DUE_BLUEPRINT.md §4.1/§4.3). Integração DIRETA (não passa pela ACBr).
// Máquina de estados espelha o emitirNfe endurecido (processos.controller.ts):
//   RASCUNHO ─registrar→ REGISTRANDO ─200→ REGISTRADA | ─422→ REJEITADA | ─rede/5xx→ ERRO
//   REGISTRADA ─consultar→ status = último evento Siscomex VERBATIM.
// A "reserva" anti-corrida é a linha RASCUNHO + índices únicos parciais de due_nfes
// (unq_due_nfes_nfe_viva / unq_due_nfes_processo_viva — papel do idx_nfes_saida_processo_ativo na NF-e,
// lição F1 do war game). MODELO (db/due_por_crt_2026-11-24.sql): 1 DU-E = N NF-e 7501 (due_nfes), em
// geral as de 1 CRT (due.crt_id). due.processo_id/nfe_saida_id são LEGADO (NULL nas DU-E novas).
// SNAPSHOT FISCAL IMUTÁVEL: xml_enviado/json_retorno NUNCA são reescritos após gravados.

// "Viva" = due.viva (coluna GERADA no banco — definição única; o app não mantém lista de status mortos).
// Limite oficial de NF-e por DU-E.
const MAX_NFES_DUE = 2500;

// Enquadramento default do rascunho (80000 = exportação definitiva comum). É PARÂMETRO
// operacional em aberto (⚠ A3 do blueprint) — editável no rascunho via PUT /:id.
const ENQUADRAMENTO_DEFAULT = ['80000'];

// Espelha o gate do siscomex.client (mockAtivo) — DUE_MOCK=1 EXATO, p/ nunca divergir
// do curto-circuito do cliente (env.DUE_MOCK aceita só '1' pelo mesmo motivo).
const mockAtivo = () => process.env.DUE_MOCK === '1';

const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');
const normNum = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  return String(v).trim().replace(',', '.'); // NUMERIC do pg chega/vai como string
};

/** PucomexReturn do registro/retificação — 24/11/2026: o Portal (validação) respondeu em XML
 *  (<pucomexReturn><due>…</due><ruc>…</ruc><chaveDeAcesso>…</chaveDeAcesso>…), não em JSON, e o
 *  registro caiu em EM_DUVIDA mesmo com "Operação realizada com sucesso" (DU-E 26BR0000032954).
 *  Aceita os dois formatos; devolve o objeto para guardar em json_retorno. */
function lerPucomexReturn(resposta: { json: any; body: string }): { due: string; ruc: string; chaveDeAcesso: string; obj: any } {
  if (resposta.json && typeof resposta.json === 'object') {
    const j = resposta.json;
    return { due: String(j.due || ''), ruc: String(j.ruc || ''), chaveDeAcesso: String(j.chaveDeAcesso || ''), obj: j };
  }
  const tag = (n: string) => (new RegExp(`<${n}>([^<]*)</${n}>`).exec(resposta.body || '') || [])[1]?.trim() || '';
  const obj = { due: tag('due'), ruc: tag('ruc'), chaveDeAcesso: tag('chaveDeAcesso'), message: tag('message'), date: tag('date'), cpf: tag('cpf') };
  return { due: obj.due, ruc: obj.ruc, chaveDeAcesso: obj.chaveDeAcesso, obj };
}

export function httpErr(status: number, message: string): Error & { status: number } {
  const e = new Error(message) as Error & { status: number };
  e.status = status;
  return e;
}

/** GET /api/due — lista as DU-Es do tenant (join processos/clientes). */
export async function listDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT d.id, d.status, d.numero, d.ruc, d.ambiente, d.situacao_siscomex, d.canal,
             to_char(d.data_registro,'DD/MM/YYYY') AS data_registro, d.motivo_rejeicao,
             to_char(d.criado_em,'DD/MM/YYYY') AS criado_em, d.criado_em AS criado_em_iso,
             crt.id AS crt_id, crt.numero AS crt_numero, d.viva,
             COALESCE(NULLIF(n.qtd, 0), CASE WHEN d.processo_id IS NOT NULL THEN 1 ELSE 0 END) AS qtd_nfes,
             x.processos AS processo, x.clientes AS cliente_nome,
             -- 25/11/2026 (identidade da DU-E): valor e averbação para os números do topo da lista.
             d.moeda, COALESCE(NULLIF(v.valor, 0), vp.valor, 0) AS valor, d.data_registro AS data_registro_iso, d.data_averbacao AS data_averbacao_iso,
             -- 26/11/2026 (plano DU-E, 3.2): alertas que o Portal manda na consulta e ninguém lia.
             COALESCE((d.json_consulta->>'exigenciaAtiva')::boolean, false) AS alerta_exigencia,
             COALESCE((d.json_consulta->>'bloqueio')::boolean, false) AS alerta_bloqueio,
             COALESCE((d.json_consulta->>'impedidoDeEmbarque')::boolean, false) AS alerta_impedido,
             -- 11/12/2026 (protótipo): placa do cavalo na lista — dos MIC que levam as NF-e desta DU-E (só leitura).
             COALESCE(pl.placas, ARRAY[]::text[]) AS placas
      FROM due d
      ${sqlCrtDaDue('d')}
      LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT mv.placa ORDER BY mv.placa) FILTER (WHERE mv.placa IS NOT NULL AND mv.placa <> '') AS placas
          FROM due_nfes dn
          JOIN mic_nfes_saida mn ON mn.nfe_saida_id = dn.nfe_saida_id
          JOIN mic m ON m.id = mn.mic_id AND m.ativo
          JOIN mic_veiculos mv ON mv.mic_id = m.id AND mv.papel::text = 'cavalo'
         WHERE dn.due_id = d.id) pl ON true
      LEFT JOIN LATERAL (SELECT count(*)::int AS qtd FROM due_nfes WHERE due_id = d.id) n ON true
      LEFT JOIN LATERAL (SELECT COALESCE(sum(valor_condicao_venda), 0) AS valor FROM due_itens WHERE due_id = d.id) v ON true
      -- 30/11/2026 (conciliação, B-08): DU-E adotada do Portal não tem due_itens — só LEITURA: soma o valor dos itens
      -- que o Portal informou (json_consulta). Nunca cria due_itens sintéticos; vale só quando due_itens está vazio.
      LEFT JOIN LATERAL (
        SELECT sum((it->>'valorDaMercadoriaNaCondicaoDeVenda')::numeric) AS valor
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d.json_consulta->'itens') = 'array' THEN d.json_consulta->'itens' ELSE '[]'::jsonb END) it
         WHERE NOT EXISTS (SELECT 1 FROM due_itens WHERE due_id = d.id)
           AND jsonb_typeof(it->'valorDaMercadoriaNaCondicaoDeVenda') = 'number') vp ON true
      -- processos da DU-E: via due_nfes; DU-E legada sem vínculo cai no d.processo_id
      LEFT JOIN LATERAL (
        SELECT string_agg(p.numero::text, ', ' ORDER BY p.numero) AS processos,
               string_agg(DISTINCT c.razao_social, ' / ') AS clientes
          FROM processos p LEFT JOIN clientes c ON c.id = p.cliente_id
         WHERE p.id IN (SELECT processo_id FROM due_nfes WHERE due_id = d.id
                        UNION SELECT d.processo_id WHERE d.processo_id IS NOT NULL)
      ) x ON true
      ORDER BY d.criado_em DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/due/config — READ-ONLY p/ a tela desabilitar "Registrar" com tooltip informativo
 *  (trava dupla §1 do blueprint). NÃO altera nenhum estado, NÃO participa da máquina de estados —
 *  só espelha as duas chaves que registrarDue já confere: config_due.registro_habilitado (tenant)
 *  e env.DUE_REGISTRO_HABILITADO (servidor). */
export async function getDueConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cfg = (await req.db!.query(`
      SELECT ambiente, registro_habilitado, role_type, urf_despacho, recinto_despacho, tipo_recinto_despacho,
             urf_embarque, recinto_embarque, tipo_recinto_embarque, forma_exportacao, via_transporte_especial
      FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    res.json({
      success: true,
      data: {
        registro_habilitado: !!cfg?.registro_habilitado,
        registro_habilitado_env: !!env.DUE_REGISTRO_HABILITADO,
        // `pode_registrar` = a MESMA conta que `registrarDue` faz, para a tela não precisar
        // remontar a regra e divergir dela. Em validação basta a chave da empresa; em produção
        // valem as duas (07/08/2026).
        pode_registrar: !!cfg?.registro_habilitado
          && (String(cfg?.ambiente || 'validacao') !== 'producao' || !!env.DUE_REGISTRO_HABILITADO),
        ambiente: cfg?.ambiente || 'validacao',
        role_type: cfg?.role_type ?? null,
        urf_despacho: cfg?.urf_despacho ?? null,
        recinto_despacho: cfg?.recinto_despacho ?? null,
        tipo_recinto_despacho: cfg?.tipo_recinto_despacho ?? null,
        urf_embarque: cfg?.urf_embarque ?? null,
        recinto_embarque: cfg?.recinto_embarque ?? null,
        tipo_recinto_embarque: cfg?.tipo_recinto_embarque ?? null,
        forma_exportacao: cfg?.forma_exportacao ?? null,
        via_transporte_especial: cfg?.via_transporte_especial ?? null,
        // Credencial do Portal: SÓ o status público (nunca o segredo) — ver due-credencial.ts.
        chave_acesso: await statusChave(req.db!),
      },
    });
  } catch (e) { next(e); }
}

// Tamanhos do DDL (db/due_fase3_tenant.sql) — validados aqui p/ nunca estourar a coluna
// (erro claro pro usuário em vez de 500 do Postgres). Campo vazio ('' / undefined) vira NULL.
const TAMANHOS_CONFIG_DUE: Record<string, number> = {
  role_type: 12, urf_despacho: 7, recinto_despacho: 7, tipo_recinto_despacho: 3,
  urf_embarque: 7, recinto_embarque: 7, tipo_recinto_embarque: 3,
  forma_exportacao: 5, via_transporte_especial: 5,
};

/** PUT /api/due/config — edita os parâmetros operacionais do singleton (só master — requireRole
 *  na rota). NÃO participa da máquina de estados da DU-E; só grava config_due. Sem segredo aqui
 *  (o PFX mora em config_certificado, fora desta tela). */
export async function updateDueConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    if (b.ambiente !== undefined && !['validacao', 'producao'].includes(String(b.ambiente))) {
      res.status(400).json({ success: false, message: "ambiente inválido — use 'validacao' ou 'producao'." });
      return;
    }
    for (const campo of Object.keys(TAMANHOS_CONFIG_DUE)) {
      const v = b[campo];
      if (v !== undefined && v !== null && v !== '' && String(v).length > TAMANHOS_CONFIG_DUE[campo]) {
        res.status(400).json({ success: false, message: `${campo} excede o tamanho máximo (${TAMANHOS_CONFIG_DUE[campo]} caracteres).` });
        return;
      }
    }
    const strOuNull = (v: unknown): string | null => (v === undefined || v === null || v === '') ? null : String(v).trim();

    await req.db!.query(`
      UPDATE config_due SET
        ambiente                = COALESCE($1, ambiente),
        registro_habilitado     = COALESCE($2, registro_habilitado),
        role_type               = COALESCE($3, role_type),
        urf_despacho            = $4,
        recinto_despacho        = $5,
        tipo_recinto_despacho   = COALESCE($6, tipo_recinto_despacho),
        urf_embarque            = $7,
        recinto_embarque        = $8,
        tipo_recinto_embarque   = COALESCE($9, tipo_recinto_embarque),
        forma_exportacao        = COALESCE($10, forma_exportacao),
        via_transporte_especial = $11,
        atualizado_em           = now()
      WHERE singleton = true`,
      [
        b.ambiente !== undefined ? String(b.ambiente) : null,
        typeof b.registro_habilitado === 'boolean' ? b.registro_habilitado : null,
        strOuNull(b.role_type), strOuNull(b.urf_despacho), strOuNull(b.recinto_despacho),
        strOuNull(b.tipo_recinto_despacho), strOuNull(b.urf_embarque), strOuNull(b.recinto_embarque),
        strOuNull(b.tipo_recinto_embarque), strOuNull(b.forma_exportacao), strOuNull(b.via_transporte_especial),
      ]);
    // Reusa o mesmo SELECT do GET p/ devolver o estado atualizado (sem duplicar a lista de campos).
    await getDueConfig(req, res, next);
  } catch (e) { next(e); }
}

/** GET /api/due/processos-elegiveis — processos com NF-e 7501 AUTORIZADA e sem DU-E "viva". */
export async function processosElegiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const amb = await ambienteCfg(req.db!);
    const rows = (await req.db!.query(`
      SELECT p.id, p.numero, p.numero_nota, p.total_nota, c.razao_social AS cliente_nome,
             ns.numero AS nfe_numero, ns.chave_acesso,
             due_viva.id AS due_id, due_viva.status AS due_status
      FROM processos p
      LEFT JOIN clientes c ON c.id = p.cliente_id
      JOIN LATERAL (
        SELECT numero, chave_acesso FROM nfes_saida
        WHERE processo_id = p.id AND tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND chave_acesso IS NOT NULL
        ORDER BY criado_em DESC LIMIT 1
      ) ns ON true
      -- UAT 05/08/2026 — "ficou muito confuso": o processo que JÁ TINHA rascunho era removido
      -- desta lista, e a tela de "Nova DU-E" aparecia VAZIA sem dizer por quê. O operador criou
      -- 9 rascunhos, voltou para criar a DU-E e os processos tinham sumido — o rascunho que os
      -- escondia estava noutra tela. Filtro invisível é pior que filtro ausente.
      -- Agora o processo CONTINUA na lista, trazendo a DU-E viva junto: o front oferece "abrir"
      -- em vez de "criar" e o operador enxerga o motivo.
      LEFT JOIN LATERAL (
        SELECT d.id, d.status FROM due d
         WHERE d.viva AND d.ambiente = $1 AND (d.processo_id = p.id
            OR EXISTS (SELECT 1 FROM due_nfes dn WHERE dn.due_id = d.id AND dn.processo_id = p.id))
         ORDER BY d.criado_em DESC LIMIT 1
      ) due_viva ON true
      WHERE p.ativo
      ORDER BY (due_viva.id IS NOT NULL), p.numero`, [amb])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

// Cliente de consulta comum a TenantDB e ao client da transação.
export type Qr = { query: (text: string, params?: any[]) => Promise<any> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ambiente da configuração (config_due.ambiente) — escopo da unicidade de "DU-E viva" (por ambiente). */
async function ambienteCfg(q: Qr): Promise<string> {
  return String((await q.query(`SELECT ambiente FROM config_due WHERE singleton = true LIMIT 1`)).rows[0]?.ambiente || 'validacao');
}

/** NF-e 7501 candidatas à DU-E: AUTORIZADA (a ÚLTIMA do processo), de processo ativo, já com o CRT
 *  (nfes_saida → mic_nfes_saida → mic → crt) e os dados que a DU-E exige uniformes (país, moeda).
 *  Quem monta a query acrescenta filtros (AND ...) e ORDER BY. */
export const SQL_NFES_BASE = `
  SELECT ns.id AS nfe_saida_id, ns.numero AS nfe_numero, ns.chave_acesso, ns.criado_em AS nfe_em,
         p.id AS processo_id, p.numero AS processo_numero, p.total_nota, p.moeda_id, p.incoterm_id,
         p.cliente_id, c.razao_social AS cliente_nome,
         COALESCE(p.pais_destino_id, c.pais_id) AS pais_id, pa.nome_pt AS pais_nome,
         -- 24/11/2026: processo sem moeda = negociação em REAL. A NF-e 7501 é sempre em R$ e as
         -- DU-E reais da Colorado saem "REAL/BRASIL - BRL" (26BR002119417-1); os 373 processos
         -- dela têm moeda_id NULL. Moeda estrangeira só quando o processo informa.
         COALESCE(mo.codigo, 'BRL') AS moeda,
         cx.crt_id, crt.numero AS crt_numero
    FROM nfes_saida ns
    JOIN processos p ON p.id = ns.processo_id AND p.ativo
    LEFT JOIN clientes c ON c.id = p.cliente_id
    LEFT JOIN public.paises pa ON pa.id = COALESCE(p.pais_destino_id, c.pais_id)
    LEFT JOIN public.moedas mo ON mo.id = p.moeda_id
    LEFT JOIN LATERAL (
      SELECT mi.crt_id FROM mic_nfes_saida mn JOIN mic mi ON mi.id = mn.mic_id
       WHERE mn.nfe_saida_id = ns.id AND mi.crt_id IS NOT NULL AND mi.ativo
       ORDER BY mi.criado_em LIMIT 1) cx ON true
    LEFT JOIN crt ON crt.id = cx.crt_id
   WHERE ns.tipo = 'EXPORTACAO' AND ns.status = 'AUTORIZADA' AND ns.chave_acesso IS NOT NULL
     AND ns.id = (SELECT x.id FROM nfes_saida x
                   WHERE x.processo_id = ns.processo_id AND x.tipo = 'EXPORTACAO'
                     AND x.status = 'AUTORIZADA' AND x.chave_acesso IS NOT NULL
                   ORDER BY x.criado_em DESC LIMIT 1)`;
/** Complemento: nem a NF-e nem o processo estão numa DU-E viva (due_nfes.viva; legado: due.viva por processo_id). */
/** A unicidade é POR AMBIENTE (validação ≠ produção): a mesma NF-e pode ter 1 DU-E viva em cada. $n = ambiente. */
export const sqlNfeLivre = (n: number) => `
     AND NOT EXISTS (SELECT 1 FROM due_nfes dn WHERE dn.viva AND dn.ambiente = $${n} AND (dn.nfe_saida_id = ns.id OR dn.processo_id = ns.processo_id))
     AND NOT EXISTS (SELECT 1 FROM due d WHERE d.viva AND d.ambiente = $${n} AND d.processo_id = ns.processo_id)`;

const dueRef = (r: { due_numero?: string | null; status?: string; due_id?: string }) =>
  r.due_numero ? `DU-E ${r.due_numero}` : `DU-E em ${r.status || 'andamento'} (${String(r.due_id || '').slice(0, 8)})`;

/** DU-E vivas que seguram as NF-e/processos informados (vínculo novo + legado sem due_nfes). */
export async function vivosDe(c: Qr, rows: any[], amb: string): Promise<any[]> {
  if (!rows.length) return [];
  return (await c.query(`
    SELECT dn.nfe_saida_id, dn.processo_id, d.id AS due_id, d.numero AS due_numero, d.status,
           ns.numero::text AS nfe_numero, p.numero AS processo_numero
      FROM due_nfes dn
      JOIN due d ON d.id = dn.due_id
      JOIN nfes_saida ns ON ns.id = dn.nfe_saida_id
      JOIN processos p ON p.id = dn.processo_id
     WHERE dn.viva AND dn.ambiente = $3 AND (dn.nfe_saida_id = ANY($1::uuid[]) OR dn.processo_id = ANY($2::uuid[]))
    UNION ALL
    SELECT NULL::uuid, d.processo_id, d.id, d.numero, d.status, NULL::text, p.numero
      FROM due d JOIN processos p ON p.id = d.processo_id
     WHERE d.viva AND d.ambiente = $3 AND d.processo_id = ANY($2::uuid[])
       AND NOT EXISTS (SELECT 1 FROM due_nfes x WHERE x.due_id = d.id)`,
    [rows.map((r) => r.nfe_saida_id), rows.map((r) => r.processo_id), amb])).rows;
}

const msgConflito = (v: any) => v.nfe_numero
  ? `A NF-e ${v.nfe_numero} (processo ${v.processo_numero}) já está na ${dueRef(v)}.`
  : `O processo ${v.processo_numero} já está na ${dueRef(v)}.`;

/** 23505 de índice de "DU-E viva" → mensagem em português com a NF-e/processo e a DU-E que a segura.
 *  null = não é conflito de vivacidade (quem chama propaga o erro sem mascarar). */
export async function conflitoDeViva(db: Qr, e: any): Promise<string | null> {
  if (e?.code !== '23505' || !['unq_due_nfes_nfe_viva', 'unq_due_nfes_processo_viva', 'unq_due_processo_viva'].includes(e?.constraint)) return null;
  // detail: Key (nfe_saida_id, ambiente)=(<uuid>, producao) already exists.
  const det = String(e?.detail || '');
  const uuid = det.match(/\(([0-9a-f-]{36})\b/i)?.[1];
  const amb = det.match(/\b(validacao|producao)\)/)?.[1] ?? null;
  try {
    if (uuid) {
      const porNfe = e.constraint === 'unq_due_nfes_nfe_viva';
      const v = (await db.query(`
        SELECT d.id AS due_id, d.numero AS due_numero, d.status, ns.numero::text AS nfe_numero, p.numero AS processo_numero
          FROM due_nfes dn JOIN due d ON d.id = dn.due_id
          JOIN nfes_saida ns ON ns.id = dn.nfe_saida_id JOIN processos p ON p.id = dn.processo_id
         WHERE dn.viva AND ($2::text IS NULL OR dn.ambiente = $2) AND ${porNfe ? 'dn.nfe_saida_id' : 'dn.processo_id'} = $1 LIMIT 1`, [uuid, amb])).rows[0]
        ?? (await db.query(`
        SELECT d.id AS due_id, d.numero AS due_numero, d.status, NULL::text AS nfe_numero, p.numero AS processo_numero
          FROM due d JOIN processos p ON p.id = d.processo_id WHERE d.viva AND ($2::text IS NULL OR d.ambiente = $2) AND d.processo_id = $1 LIMIT 1`, [uuid, amb])).rows[0];
      if (v) return porNfe ? msgConflito(v) : msgConflito({ ...v, nfe_numero: null });
    }
  } catch { /* cai na mensagem genérica */ }
  return 'Uma das NF-e (ou processos) já está em outra DU-E ativa. Abra a lista de DU-E e trabalhe nela — ou exclua o rascunho antigo antes de criar/registrar esta.';
}

/** GET /api/due/crts-elegiveis — NF-e 7501 AUTORIZADAS sem DU-E viva, AGRUPADAS por CRT (via MIC→CRT).
 *  Nota sem CRT (ex.: fluvial) vira um grupo próprio. CRT cujas notas já estão todas em DU-E viva aparece
 *  sem notas e com `dues_vivas` — filtro invisível é pior que filtro ausente (UAT 05/08/2026). */
export async function crtsElegiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const amb = await ambienteCfg(db);   // lista as DU-E do ambiente da configuração
    const rows = (await db.query(`${SQL_NFES_BASE} ${sqlNfeLivre(1)} ORDER BY crt.numero NULLS LAST, p.numero, ns.numero`, [amb])).rows;
    const grupos = new Map<string, any>();
    for (const r of rows) {
      const key = r.crt_id || `nfe:${r.nfe_saida_id}`;
      let g = grupos.get(key);
      if (!g) {
        g = { key, crt_id: r.crt_id || null, crt_numero: r.crt_numero || null, nfes: [], dues_vivas: [] };
        grupos.set(key, g);
      }
      g.nfes.push({
        nfe_saida_id: r.nfe_saida_id, nfe_numero: r.nfe_numero, chave_acesso: r.chave_acesso,
        processo_id: r.processo_id, processo_numero: r.processo_numero, cliente_nome: r.cliente_nome,
        pais_id: r.pais_id, pais_nome: r.pais_nome, moeda: r.moeda, total_nota: r.total_nota, nfe_em: r.nfe_em,
      });
    }
    // CRTs com DU-E viva (inclusive os que já não têm nota livre)
    const vivas = (await db.query(`
      SELECT d.id, d.status, d.numero, crt.id AS crt_id, crt.numero AS crt_numero,
             (SELECT count(*)::int FROM due_nfes dn WHERE dn.due_id = d.id) AS qtd_nfes
        FROM due d ${sqlCrtDaDue('d')} WHERE crt.id IS NOT NULL AND d.viva AND d.ambiente = $1 ORDER BY d.criado_em DESC`, [amb])).rows;
    for (const v of vivas) {
      let g = grupos.get(v.crt_id);
      if (!g) { g = { key: v.crt_id, crt_id: v.crt_id, crt_numero: v.crt_numero, nfes: [], dues_vivas: [] }; grupos.set(v.crt_id, g); }
      g.dues_vivas.push({ id: v.id, status: v.status, numero: v.numero, qtd_nfes: v.qtd_nfes });
    }
    const data = [...grupos.values()].map((g) => {
      const uniq = (f: (n: any) => any) => [...new Set(g.nfes.map(f).filter((x: any) => x !== null && x !== undefined && x !== ''))];
      const paises = uniq((n) => n.pais_id);
      const moedas = uniq((n) => n.moeda);
      const compativel = g.nfes.length > 0 && paises.length === 1 && moedas.length === 1 && g.nfes.length <= MAX_NFES_DUE
        && g.nfes.every((n: any) => n.pais_id && n.moeda);
      let motivo: string | null = null;
      if (g.nfes.length) {
        if (paises.length > 1) motivo = 'NF-e de países diferentes — a DU-E aceita um único país de importador.';
        else if (moedas.length > 1) motivo = 'NF-e em moedas diferentes — a DU-E tem uma só moeda.';
        else if (!compativel) motivo = 'Falta o país de destino em algum processo.';
      }
      return {
        key: g.key, crt_id: g.crt_id, crt_numero: g.crt_numero,
        qtd_nfes: g.nfes.length,
        processos: uniq((n) => n.processo_numero).sort((a: any, b: any) => a - b),
        importadores: uniq((n) => n.cliente_nome),
        pais_nome: uniq((n) => n.pais_nome).join(' / ') || null,
        moeda: moedas.join(' / ') || null,
        valor_total: g.nfes.reduce((a: number, n: any) => a + Number(n.total_nota || 0), 0),
        // NF-e mais recente do grupo: CRT antigo sem DU-E aqui quase sempre teve a DU-E feita pelo despachante.
        ultima_nfe_em: g.nfes.reduce((m: any, n: any) => (n.nfe_em && (!m || n.nfe_em > m) ? n.nfe_em : m), null),
        compativel, motivo,
        nfes: g.nfes, dues_vivas: g.dues_vivas,
      };
    });
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

/** NF-e da DU-E (uma linha = um GoodsShipment) com processo/cliente/incoterm. DU-E LEGADA sem due_nfes
 *  (modelo 1 processo = 1 NF-e) cai no d.processo_id / d.nfe_saida_id. */
async function nfesDaDue(db: Qr, d: any): Promise<any[]> {
  const rows = (await db.query(`
    SELECT dn.nfe_saida_id, dn.processo_id, dn.viva, ns.numero AS nfe_numero, ns.chave_acesso, ns.status AS nfe_situacao,
           p.numero AS processo_numero, p.incoterm_id, p.tipo_exportacao, p.total_nota, c.razao_social AS cliente_nome,
           (SELECT SUM(v.peso_liquido) FROM processo_volumes v WHERE v.processo_id = p.id) AS peso_processo
      FROM due_nfes dn
      JOIN nfes_saida ns ON ns.id = dn.nfe_saida_id
      JOIN processos p ON p.id = dn.processo_id
      LEFT JOIN clientes c ON c.id = p.cliente_id
     WHERE dn.due_id = $1
     ORDER BY (SELECT min(di.sequencia) FROM due_itens di WHERE di.due_id = dn.due_id AND di.nfe_saida_id = dn.nfe_saida_id), p.numero, ns.numero`, [d.id])).rows;
  if (rows.length || !d.processo_id) return rows;
  return (await db.query(`
    SELECT ns.id AS nfe_saida_id, p.id AS processo_id, $3::boolean AS viva, ns.numero AS nfe_numero, ns.chave_acesso, ns.status AS nfe_situacao,
           p.numero AS processo_numero, p.incoterm_id, p.tipo_exportacao, p.total_nota, c.razao_social AS cliente_nome,
           (SELECT SUM(v.peso_liquido) FROM processo_volumes v WHERE v.processo_id = p.id) AS peso_processo
      FROM processos p
      LEFT JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN LATERAL (
        SELECT id, numero, chave_acesso, status FROM nfes_saida x
         WHERE ($2::uuid IS NOT NULL AND x.id = $2::uuid)
            OR ($2::uuid IS NULL AND x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA')
         ORDER BY x.criado_em DESC LIMIT 1) ns ON true
     WHERE p.id = $1`, [d.processo_id, d.nfe_saida_id ?? null, !!d.viva])).rows;
}

async function carregarDue(db: TenantDB, id: string) {
  const d = (await db.query(`
    SELECT d.*, crt.id AS crt_id, crt.numero AS crt_numero
    FROM due d ${sqlCrtDaDue('d')} WHERE d.id = $1`, [id])).rows[0];
  if (!d) return null;
  d.nfes = await nfesDaDue(db, d);
  d.qtd_nfes = d.nfes.length;
  const uniq = (xs: any[]) => [...new Set(xs.filter((x) => x !== null && x !== undefined && x !== ''))];
  d.processo = uniq(d.nfes.map((n: any) => n.processo_numero)).join(', ');       // compat: antes era 1 número
  d.cliente_nome = uniq(d.nfes.map((n: any) => n.cliente_nome)).join(' / ') || null;
  d.itens = (await db.query(`SELECT * FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [id])).rows;
  d.lpcos = (await db.query(`SELECT id, ncm, numero FROM due_lpco WHERE due_id = $1 ORDER BY ncm, numero`, [id])).rows;
  d.notas_ref = (await db.query(`
    SELECT id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id
    FROM due_notas_ref WHERE due_id = $1 ORDER BY tipo, chave, item_nota NULLS FIRST`, [id])).rows;
  d.eventos = (await db.query(`
    SELECT id, evento, motivo, detalhes, informacoes_adicionais, responsavel, data_evento, origem
    FROM due_eventos WHERE due_id = $1 ORDER BY data_evento, criado_em`, [id])).rows;
  d.transmitida_aqui = transmitidaAqui(d, d.eventos);
  // DU-E registrada FORA (despachante): os itens locais são o rascunho que NÓS montamos; o que vale é o que
  // foi registrado no Portal (o João remaneja peso à mão). A tela de acompanhamento mostra estes.
  d.itens_portal = d.transmitida_aqui ? null : itensDoPortal(d.json_consulta, d.nfes);
  d.alertas = alertasDoPortal(d.json_consulta);
  // Avisa, não bloqueia: a NF-e devolvida segue autorizada na SEFAZ e o Portal a aceitaria.
  d.avisos = d.nfes.filter((n: any) => n.nfe_situacao === 'DEVOLVIDA')
    .map((n: any) => `A NF-e ${n.nfe_numero} foi devolvida (há entrada de devolução). Não registre esta DU-E com ela: use a nota de saída nova.`);
  d.retificacao = estadoRetificacao(d, d.eventos);
  return d;
}

/** GET /api/due/:id — detalhe: due + nfes + itens + notas_ref + eventos ordenados. */
export async function getDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const d = await carregarDue(req.db!, req.params.id);
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    res.json({ success: true, data: d });
  } catch (e) { next(e); }
}

/** POST /api/due — monta o RASCUNHO (a "reserva"): cabeçalho + due_nfes + due_itens (de itens_processo) +
 *  due_notas_ref REMESSA (do consumo_entrada), tudo na MESMA transação.
 *  Body (um dos três): { crt_id } = todas as NF-e elegíveis do CRT · { nfe_saida_ids: [] } ·
 *  { processo_id } (compat: a NF-e 7501 do processo, vira 1 nota).
 *  NF-e/processo em outra DU-E viva → 409 (pré-checagem + índices únicos de due_nfes como árbitro). */
export async function createDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const b = req.body || {};
    const crtIdIn = String(b.crt_id || '').trim();
    const processoIdIn = String(b.processo_id || '').trim();
    const nfeIdsIn: string[] = Array.isArray(b.nfe_saida_ids) ? [...new Set<string>(b.nfe_saida_ids.map((x: any) => String(x).trim()).filter(Boolean))] : [];
    if (!crtIdIn && !processoIdIn && !nfeIdsIn.length) {
      res.status(400).json({ success: false, message: 'Informe crt_id, nfe_saida_ids ou processo_id.' }); return;
    }
    for (const id of [crtIdIn, processoIdIn, ...nfeIdsIn].filter(Boolean)) {
      if (!UUID_RE.test(id)) { res.status(400).json({ success: false, message: `Identificador inválido: ${id}` }); return; }
    }
    const avisos: string[] = [];

    const dueId = await db.transaction(async (c) => {
      const ambNovo = await ambienteCfg(c);   // ambiente em que a DU-E nasce — escopo da unicidade (lido ANTES das pré-checagens)
      // ── 1) quais NF-e entram ─────────────────────────────────────────────────────────────
      let rows: any[];
      if (crtIdIn) {
        if (!(await c.query(`SELECT 1 FROM crt WHERE id = $1`, [crtIdIn])).rows.length) throw httpErr(404, 'CRT não encontrado.');
        const todas = (await c.query(`${SQL_NFES_BASE} AND cx.crt_id = $1 ORDER BY p.numero, ns.numero`, [crtIdIn])).rows;
        const vivos = await vivosDe(c, todas, ambNovo);
        const presos = new Set(vivos.flatMap((v) => [v.nfe_saida_id, v.processo_id]));
        rows = todas.filter((r) => !presos.has(r.nfe_saida_id) && !presos.has(r.processo_id));
        for (const v of vivos) avisos.push(msgConflito(v) + ' (ficou fora desta DU-E)');
        if (!rows.length) {
          if (vivos.length) throw Object.assign(httpErr(409, `Todas as NF-e deste CRT já estão em DU-E ativa. ${msgConflito(vivos[0])}`), { errorCode: 'DUE_ATIVA_EXISTENTE' });
          throw httpErr(422, 'CRT sem NF-e 7501 AUTORIZADA — emita a NF-e de exportação dos processos antes da DU-E.');
        }
      } else if (nfeIdsIn.length) {
        rows = (await c.query(`${SQL_NFES_BASE} AND ns.id = ANY($1::uuid[]) ORDER BY p.numero, ns.numero`, [nfeIdsIn])).rows;
        const achadas = new Set(rows.map((r) => r.nfe_saida_id));
        const faltam = nfeIdsIn.filter((i) => !achadas.has(i));
        if (faltam.length) throw httpErr(422, `NF-e ${faltam.join(', ')} não encontrada(s) ou não é a 7501 AUTORIZADA de um processo ativo.`);
      } else {
        const proc = (await c.query(`SELECT ativo FROM processos WHERE id = $1`, [processoIdIn])).rows[0];
        if (!proc) throw httpErr(404, 'Processo não encontrado.');
        if (!proc.ativo) throw httpErr(422, 'Processo inativo — não é possível criar DU-E (mesma regra da lista de elegíveis).');
        rows = (await c.query(`${SQL_NFES_BASE} AND ns.processo_id = $1`, [processoIdIn])).rows;
        if (!rows.length) throw httpErr(422, 'Processo sem NF-e 7501 AUTORIZADA — emita a NF-e de exportação antes da DU-E.');
      }
      if (!crtIdIn) {
        const vivos = await vivosDe(c, rows, ambNovo);
        if (vivos.length) throw Object.assign(httpErr(409, vivos.slice(0, 5).map(msgConflito).join(' ')), { errorCode: 'DUE_ATIVA_EXISTENTE' });
      }
      if (rows.length > MAX_NFES_DUE) throw httpErr(422, `A DU-E aceita no máximo ${MAX_NFES_DUE} NF-e (selecionadas: ${rows.length}).`);
      if (new Set(rows.map((r) => r.processo_id)).size !== rows.length) throw httpErr(422, 'Há duas NF-e do mesmo processo na seleção — a DU-E leva uma NF-e por processo.');

      // ── 2) país e moeda únicos (regra do Portal: 1 país de importador, 1 moeda por DU-E) ──────
      const semDados = rows.filter((r) => !r.pais_id); // moeda vazia = BRL (ver SQL_NFES_BASE)
      if (semDados.length) throw httpErr(422, `Processo(s) ${semDados.map((r) => r.processo_numero).join(', ')} sem país de destino — complete o cadastro antes da DU-E.`);
      const paises = [...new Set(rows.map((r) => r.pais_nome || r.pais_id))];
      if (new Set(rows.map((r) => r.pais_id)).size > 1) throw httpErr(422, `A DU-E aceita um único país de importador; a seleção mistura ${paises.join(', ')}.`);
      const moedas = [...new Set(rows.map((r) => r.moeda))];
      if (moedas.length > 1) throw httpErr(422, `A DU-E tem uma só moeda; a seleção mistura ${moedas.join(', ')}.`);
      // 04/12/2026: a NF-e é sempre em R$ e não há cotação gravada — em moeda estrangeira os valores
      // copiados abaixo precisam ser convertidos pelo operador. Só avisa, não bloqueia.
      if (moedas[0] !== 'BRL') avisos.push(`DU-E em ${moedas[0]}: os valores vieram da NF-e em R$ — converta para ${moedas[0]} na etapa 2 antes de registrar.`);
      const importadores = [...new Set(rows.map((r) => r.cliente_nome).filter(Boolean))];
      if (importadores.length > 1) avisos.push(`A seleção tem importadores diferentes (${importadores.join(', ')}) — confirme que é o mesmo importador na DU-E.`);

      const processoIds = rows.map((r) => r.processo_id);
      const itens = (await c.query(`
        SELECT id, processo_id, sequencia, ncm, descricao, quantidade, valor_total, peso_liquido,
               -- 24/11/2026 — QUANTIDADE ESTATÍSTICA = quantidade TRIBUTÁVEL da NF-e 7501 (qTrib/uTrib).
               -- Na exportação a unidade tributável É a unidade estatística da NCM; a DU-E real da
               -- Colorado (26BR002119417-1) declara 35,11080 KG no item que tem 3 UN comerciais.
               -- Mandar a quantidade comercial (3) era errado. Sem qTrib (legado), cai na comercial.
               COALESCE(NULLIF(quantidade_trib, 0), quantidade) AS qtd_estatistica,
               row_number() OVER (PARTITION BY processo_id ORDER BY sequencia)::int AS n_item
        FROM itens_processo WHERE processo_id = ANY($1::uuid[]) ORDER BY sequencia`, [processoIds])).rows;
      const itensPorProc = new Map<string, any[]>();
      for (const it of itens) { const l = itensPorProc.get(it.processo_id) ?? []; l.push(it); itensPorProc.set(it.processo_id, l); }
      const semItens = rows.filter((r) => !itensPorProc.get(r.processo_id)?.length);
      if (semItens.length) throw httpErr(422, `Processo(s) ${semItens.map((r) => r.processo_numero).join(', ')} sem itens — vincule do estoque antes de criar a DU-E.`);

      // Exportação DIRETA (CFOP 7102, 23/10/2026): a nota de entrada é uma COMPRA comum — NÃO é remessa
      // com fim específico, então não é declarada ao Siscomex como "REMESSA"/ReferencedInvoice.
      const diretos = new Set((await c.query(`SELECT id FROM processos WHERE id = ANY($1::uuid[]) AND tipo_exportacao = 'DIRETA'`, [processoIds])).rows.map((r: any) => r.id));

      // D: consumo de EXPORT com nota SEM chave de 44 díg seria descartado em silêncio na montagem
      // das REMESSA → DU-E indireta sem a nota do produtor (falso aceite). Barra explicitamente aqui.
      const semChave = (await c.query(`
        SELECT DISTINCT ip.processo_id, ip.sequencia
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = ANY($1::uuid[])
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
        WHERE ce.origem = 'EXPORT' AND (ne.chave IS NULL OR length(ne.chave) <> 44)
        ORDER BY ip.processo_id, ip.sequencia`, [processoIds])).rows.filter((r: any) => !diretos.has(r.processo_id));
      if (semChave.length) {
        const numPorProc = new Map(rows.map((r) => [r.processo_id, r.processo_numero]));
        throw httpErr(422, `Consumo de nota de entrada SEM chave de 44 dígitos (processo/item: ${semChave.map((r: any) => `${numPorProc.get(r.processo_id)}/${r.sequencia}`).join(', ')}) — a exportação indireta exige a chave da NF-e do produtor (remessa 5501/6501). Corrija a nota de entrada.`);
      }

      const consumos = (await c.query(`
        -- Quantidade da REMESSA na unidade TRIBUTÁVEL da nota do produtor (a mesma da quantidade
        -- estatística — o Portal soma e compara, ER0365): consumo (comercial) × qTrib/qCom do item da
        -- nota de entrada. Ex.: 3 UN de um item 3 UN = 35,1108 KG → 35,1108.
        SELECT ce.item_processo_id, ip.processo_id,
               ROUND(ce.quantidade * COALESCE(NULLIF(nei.quantidade_trib, 0) / NULLIF(nei.quantidade, 0), 1), 4) AS quantidade,
               nei.numero_item, nei.ncm AS ncm_remessa, ne.id AS nota_id, ne.chave,
               f.cnpj AS fornecedor_cnpj
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = ANY($1::uuid[])
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
        JOIN fornecedores f ON f.id = ne.fornecedor_id
        WHERE ce.origem = 'EXPORT' AND ne.chave IS NOT NULL
        ORDER BY ip.processo_id, ip.sequencia, ne.chave, nei.numero_item`, [processoIds])).rows
        .filter((cs: any) => !diretos.has(cs.processo_id));

      // B4 — exportação INDIRETA: cada processo precisa de remessa do produtor, a NCM do item tem de bater com a
      // do item da remessa (Portal: ER0166) e a soma consumida não pode passar da quantidade (ER0365 — AVISO:
      // consumo está na unidade comercial e a estatística nasce igual à quantidade, mas a unidade pode divergir).
      const itemPorId = new Map<string, any>(itens.map((it: any) => [it.id, it]));
      const comRemessa = new Set(consumos.map((cs: any) => cs.processo_id));
      const semRemessa = rows.filter((r) => !diretos.has(r.processo_id) && !comRemessa.has(r.processo_id));
      if (semRemessa.length) throw httpErr(422, `Processo(s) ${semRemessa.map((r) => r.processo_numero).join(', ')} de exportação INDIRETA sem nenhuma nota de remessa do produtor (consumo do estoque) — vincule o estoque antes de criar a DU-E.`);
      const ncmDif = consumos.filter((cs: any) => {
        const a = String(itemPorId.get(cs.item_processo_id)?.ncm ?? '').replace(/\D/g, '');
        const b = String(cs.ncm_remessa ?? '').replace(/\D/g, '');
        return a && b && a !== b;
      });
      if (ncmDif.length) {
        const numPorProc = new Map(rows.map((r) => [r.processo_id, r.processo_numero]));
        throw httpErr(422, `NCM do item diferente da NCM do item da remessa do produtor (Portal ER0166) — processo/item: ${[...new Set(ncmDif.map((cs: any) => `${numPorProc.get(cs.processo_id)}/${itemPorId.get(cs.item_processo_id)?.sequencia}`))].join(', ')}. Corrija o NCM no item ou na nota de entrada.`);
      }
      const somaPorItem = new Map<string, number>();
      for (const cs of consumos) somaPorItem.set(cs.item_processo_id, (somaPorItem.get(cs.item_processo_id) ?? 0) + Number(cs.quantidade));
      for (const [ipId, soma] of somaPorItem) {
        const it = itemPorId.get(ipId);
        if (it && soma > Number(it.qtd_estatistica) + 0.00005) avisos.push(`Processo/item ${rows.find((r) => r.processo_id === it.processo_id)?.processo_numero ?? ''}/${it.sequencia}: a soma das remessas (${soma}) passa da quantidade estatística do item (${it.qtd_estatistica}) — o Portal pode rejeitar (ER0365); confira as unidades.`);
      }

      const emit = (await c.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
      const paisIso = (await c.query(`SELECT codigo_iso FROM public.paises WHERE id = $1`, [rows[0].pais_id])).rows[0]?.codigo_iso;
      // CRT da DU-E: o informado, ou o ÚNICO CRT comum a todas as notas (sem chute se houver 0 ou >1).
      const crtsDasNotas = new Set(rows.map((r) => r.crt_id || null));
      const crtId = crtIdIn || (crtsDasNotas.size === 1 ? [...crtsDasNotas][0] : null);

      // ── 3) cabeçalho — processo_id/nfe_saida_id ficam NULL (legado); due_nfes é a âncora ──────────
      const id = (await c.query(`
        INSERT INTO due (crt_id, ambiente, status, declarante_cnpj, moeda)
        VALUES ($1,$2,'RASCUNHO',$3,$4) RETURNING id`,
        [crtId, ambNovo, soDigitos(emit?.cnpj) || null, moedas[0]])).rows[0].id;

      // due_nfes SEM `viva` (o trigger deriva de due.viva). Os índices únicos parciais barram a 2ª DU-E viva.
      await c.query(`
        INSERT INTO due_nfes (due_id, nfe_saida_id, processo_id)
        SELECT $1, t.nfe, t.proc FROM unnest($2::uuid[], $3::uuid[]) AS t(nfe, proc)`,
        [id, rows.map((r) => r.nfe_saida_id), processoIds]);

      // due_itens espelham itens_processo: sequencia CONTÍNUA na DU-E inteira (o item da 2ª nota é 0002+),
      // invoice_line = nItem TRANSMITIDO na NF-e: o payload da NF-e numera i+1 na ordem de itens_processo.sequencia
      // (processos.controller.ts emitir: ORDER BY ip.sequencia → nfe-export-payload nItem: i + 1), então é
      // row_number() por processo — itens_processo.sequencia fica com buracos após desvincular item.
      // (O chaveamento ordena por COALESCE(sequencia_xml, sequencia); para o nItem real vale a ordem do payload.)
      // invoice_line = nItem DENTRO da nota; valores = valor_total (± frete conforme incoterm — editável).
      const col = { seq: [] as number[], ip: [] as string[], nfe: [] as string[], inv: [] as number[], ncm: [] as (string | null)[],
        desc: [] as (string | null)[], val: [] as any[], peso: [] as any[], qtd: [] as any[], atr: [] as (string | null)[] };
      // Atributos ATT_* automáticos pela NCM (cadastro da empresa — due-atributos.ts).
      const atrNcm = await atributosPorNcm(c, itens.map((it: any) => it.ncm));
      // Aviso ANTES do Portal: NCM com atributo OBRIGATÓRIO na exportação (catálogo oficial) sem valor no
      // padrão da empresa → o registro seria recusado (CADA-ER5008). Não bloqueia: dá para ajustar no rascunho.
      const exigidos = await exigidosExportacao(c, itens.map((it: any) => it.ncm));
      for (const [ncmX, cods] of exigidos) {
        const tem = new Set((atrNcm.get(ncmX) ?? []).map((a) => a.codigo));
        const faltam = cods.filter((cd) => !tem.has(cd));
        if (faltam.length) avisos.push(`NCM ${ncmX} exige ${faltam.join(', ')} na exportação e a empresa ainda não definiu o valor — defina em Configurações → DU-E → Atributos (ou ajuste no rascunho) antes de registrar.`);
      }
      let seq = 0;
      for (const r of rows) {
        for (const it of itensPorProc.get(r.processo_id)!) {
          col.seq.push(++seq); col.ip.push(it.id); col.nfe.push(r.nfe_saida_id); col.inv.push(it.n_item);
          col.ncm.push(it.ncm); col.desc.push(it.descricao || null);
          col.val.push(it.valor_total); col.peso.push(it.peso_liquido); col.qtd.push(it.qtd_estatistica);
          const atr = atrNcm.get(String(it.ncm ?? '').replace(/\D/g, ''));
          col.atr.push(atr?.length ? JSON.stringify(atr) : null);
        }
      }
      const inseridos = (await c.query(`
        INSERT INTO due_itens (due_id, sequencia, item_processo_id, nfe_saida_id, invoice_line, ncm, descricao_complementar,
                               valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica,
                               pais_destino_iso, enquadramentos, atributos)
        SELECT $1, t.seq, t.ip, t.nfe, t.inv, t.ncm, t.descr, t.val, t.val, t.peso, t.qtd, $2::text, $3::varchar[], t.atr::jsonb
          FROM unnest($4::int[], $5::uuid[], $6::uuid[], $7::int[], $8::text[], $9::text[], $10::numeric[], $11::numeric[], $12::numeric[], $13::text[])
               AS t(seq, ip, nfe, inv, ncm, descr, val, peso, qtd, atr)
        RETURNING id, item_processo_id`,
        [id, paisIso, ENQUADRAMENTO_DEFAULT, col.seq, col.ip, col.nfe, col.inv, col.ncm, col.desc, col.val, col.peso, col.qtd, col.atr])).rows;
      const dueItemPorItem = new Map<string, string>(inseridos.map((x: any) => [x.item_processo_id, x.id]));

      // REMESSA (exportação indireta): consumo_entrada → notas_entrada.chave + fornecedores.cnpj.
      // Nível-nota (due_item_id NULL, dedup por chave) + nível-item (numero_item + quantidade).
      // NÃO grava mais EXPORT: a chave da NF-e de exportação vem de nfes_saida via due_nfes.
      const vista = new Set<string>();
      const nota = { chave: [] as string[], emit: [] as (string | null)[], nota: [] as string[] };
      const nivel = { item: [] as string[], chave: [] as string[], emit: [] as (string | null)[], itemNota: [] as number[], qtd: [] as any[], nota: [] as string[] };
      for (const cs of consumos) {
        const emitente = soDigitos(cs.fornecedor_cnpj) || null;
        if (!vista.has(cs.chave)) { vista.add(cs.chave); nota.chave.push(cs.chave); nota.emit.push(emitente); nota.nota.push(cs.nota_id); }
        nivel.item.push(dueItemPorItem.get(cs.item_processo_id)!); nivel.chave.push(cs.chave); nivel.emit.push(emitente);
        nivel.itemNota.push(cs.numero_item); nivel.qtd.push(cs.quantidade); nivel.nota.push(cs.nota_id);
      }
      if (nota.chave.length) {
        await c.query(`
          INSERT INTO due_notas_ref (due_id, tipo, chave, emitente_documento, nota_entrada_id)
          SELECT $1, 'REMESSA', t.chave, t.emit, t.nota FROM unnest($2::text[], $3::text[], $4::uuid[]) AS t(chave, emit, nota)`,
          [id, nota.chave, nota.emit, nota.nota]);
        await c.query(`
          INSERT INTO due_notas_ref (due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
          SELECT $1, t.item, 'REMESSA', t.chave, t.emit, t.item_nota, t.qtd, t.nota
            FROM unnest($2::uuid[], $3::text[], $4::text[], $5::int[], $6::numeric[], $7::uuid[]) AS t(item, chave, emit, item_nota, qtd, nota)`,
          [id, nivel.item, nivel.chave, nivel.emit, nivel.itemNota, nivel.qtd, nivel.nota]);
      }
      return id as string;
    });

    const d = await carregarDue(db, dueId);
    res.status(201).json({ success: true, data: d, avisos });
  } catch (e: any) {
    if (e?.errorCode) { res.status(e.status || 409).json({ success: false, error: e.errorCode, message: e.message }); return; }
    // Corrida: o 23505 dos índices de vivacidade (due_nfes / legado) vira 409 — o resto propaga sem mascarar.
    const msg = await conflitoDeViva(req.db!, e);
    if (msg) { res.status(409).json({ success: false, error: 'DUE_ATIVA_EXISTENTE', message: msg }); return; }
    next(e);
  }
}

/** PUT /api/due/:id — edita os itens (valores/peso/qtd/enquadramentos/atributos).
 *  RASCUNHO/REJEITADA (§4.1) ou DU-E REGISTRADA em preparação de RETIFICAÇÃO (25/11/2026): neste caso
 *  a alteração fica pendente (evento ALTERACAO_PARA_RETIFICACAO, com quem alterou) até o envio. O
 *  snapshot fiscal do registro (xml_enviado/json_retorno) nunca é tocado. Body: { itens: [{ id, ... }] }. */
export async function updateDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT d.id, d.status, d.numero, d.ruc, d.viva, ${SQL_TRANSMITIDA_AQUI} AS transmitida_aqui FROM due d WHERE d.id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    const rascunho = ['RASCUNHO', 'REJEITADA'].includes(d.status);
    if (!rascunho) {
      const bloqueio = motivoNaoRetifica(d);
      if (bloqueio) { res.status(409).json({ success: false, message: `Esta DU-E não pode ser alterada: ${bloqueio}` }); return; }
    }
    const quem = String((req.user as any)?.nome || (req.user as any)?.username || 'operador').slice(0, 100);
    const itens: any[] = Array.isArray(req.body?.itens) ? req.body.itens : [];
    await db.transaction(async (c) => {
      if (!rascunho) {
        // Mesma trava da retificação: enquanto um envio monta o XML e fala com o Portal, ninguém altera os
        // itens desta DU-E — senão a mudança poderia ficar fora do XML e a pendência fechar mesmo assim.
        const lk = (await c.query(`/*NO LOAD BALANCE*/ SELECT pg_try_advisory_xact_lock(hashtext('due-retificacao'), hashtext($1::text)) AS ok`, [id])).rows[0]?.ok;
        if (!lk) throw httpErr(409, 'Uma retificação desta DU-E está sendo enviada agora. Aguarde terminar e salve de novo.');
      }
      // Só conta como alteração o que MUDOU de fato (IS DISTINCT FROM): Salvar sem mexer não abre pendência.
      let mudou = 0;
      for (const it of itens) {
        if (!it?.id) continue;
        const r = await c.query(`
          UPDATE due_itens SET
            valor_local_embarque   = COALESCE($1, valor_local_embarque),
            valor_condicao_venda   = COALESCE($2, valor_condicao_venda),
            peso_liquido           = COALESCE($3, peso_liquido),
            quantidade_estatistica = COALESCE($4, quantidade_estatistica),
            descricao_complementar = COALESCE($5, descricao_complementar),
            enquadramentos         = COALESCE($6, enquadramentos),
            atributos              = COALESCE($7, atributos)
          WHERE id = $8 AND due_id = $9
            AND (valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica,
                 descricao_complementar, enquadramentos, atributos)
                IS DISTINCT FROM
                (COALESCE($1, valor_local_embarque), COALESCE($2, valor_condicao_venda), COALESCE($3, peso_liquido),
                 COALESCE($4, quantidade_estatistica), COALESCE($5, descricao_complementar),
                 COALESCE($6, enquadramentos), COALESCE($7, atributos))`,
          [normNum(it.valor_local_embarque), normNum(it.valor_condicao_venda), normNum(it.peso_liquido),
           normNum(it.quantidade_estatistica), it.descricao_complementar ?? null,
           Array.isArray(it.enquadramentos) ? it.enquadramentos : null,
           it.atributos !== undefined ? JSON.stringify(it.atributos) : null, it.id, id]);
        mudou += r.rowCount || 0;
      }
      // LPCO por NCM: a tela manda o conjunto inteiro; trocamos só se for diferente (Salvar sem mexer não abre pendência).
      if (Array.isArray(req.body?.lpcos)) {
        const ncmsDaDue = new Set((await c.query(`SELECT DISTINCT trim(ncm) AS ncm FROM due_itens WHERE due_id = $1`, [id])).rows.map((x: any) => String(x.ncm)));
        const novos = new Map<string, { ncm: string; numero: string }>();
        for (const l of req.body.lpcos) {
          const ncm = String(l?.ncm ?? '').replace(/\D/g, '');
          const numero = String(l?.numero ?? '').trim().toUpperCase();
          if (!numero) continue;
          if (!ncmsDaDue.has(ncm)) throw httpErr(422, `LPCO ${numero}: a NCM ${ncm || '(vazia)'} não está nesta DU-E.`);
          if (!/^[A-Z0-9]{1,11}$/.test(numero)) throw httpErr(422, `LPCO "${numero}" inválido — são até 11 letras/números, sem espaço (ex.: E1800000067).`);
          novos.set(`${ncm}|${numero}`, { ncm, numero });
        }
        const atuais = (await c.query(`SELECT trim(ncm) AS ncm, numero FROM due_lpco WHERE due_id = $1`, [id])).rows;
        const chaveAtual = new Set(atuais.map((x: any) => `${x.ncm}|${x.numero}`));
        const igual = chaveAtual.size === novos.size && [...novos.keys()].every((k) => chaveAtual.has(k));
        if (!igual) {
          await c.query(`DELETE FROM due_lpco WHERE due_id = $1`, [id]);
          for (const l of novos.values()) await c.query(`INSERT INTO due_lpco (due_id, ncm, numero) VALUES ($1, $2, $3)`, [id, l.ncm, l.numero]);
          mudou++;
        }
      }
      if (!rascunho && mudou > 0) {
        // Pendência = existe ALTERACAO mais nova que o último envio. Uma linha por rodada, mas com o
        // horário RENOVADO a cada alteração: assim uma mudança salva DURANTE um envio (o envio carimba o
        // instante em que montou o XML) continua pendente — não some junto com a retificação.
        const renovada = await c.query(`
          UPDATE due_eventos SET data_evento = clock_timestamp(), responsavel = $3
           WHERE id = (SELECT a.id FROM due_eventos a
                        WHERE a.due_id = $1::uuid AND a.evento = $2::text
                          AND a.data_evento > COALESCE((SELECT max(data_evento) FROM due_eventos
                                                         WHERE due_id = $1::uuid AND evento = $4::text), '-infinity')
                        ORDER BY a.data_evento DESC LIMIT 1)`,
          [id, EV_ALTERACAO, quem, EV_RETIF_ENVIADA]);
        if (!renovada.rowCount) {
          await c.query(`
            INSERT INTO due_eventos (due_id, evento, informacoes_adicionais, responsavel, data_evento, origem)
            VALUES ($1, $2, 'Itens alterados no AduanExp para retificação — ainda NÃO enviados ao Portal.', $3, clock_timestamp(), 'SISTEMA')
            ON CONFLICT (due_id, evento, data_evento) DO NOTHING`, [id, EV_ALTERACAO, quem]);
        }
      }
      await c.query(`UPDATE due SET atualizado_em = now() WHERE id = $1`, [id]);
    });
    const out = await carregarDue(db, id);
    res.json({ success: true, data: out });
  } catch (e) { next(e); }
}

/** Monta o DueXmlInput a partir do que está MATERIALIZADO (due + due_itens + due_notas_ref
 *  + config_due + incoterm do processo). Exportado p/ preview, registrar, retificar e checks. */
export async function montarXmlInput(db: TenantDB, dueId: string): Promise<{ due: any; cfg: any; input: DueXmlInput }> {
  const d = (await db.query(`SELECT d.* FROM due d WHERE d.id = $1`, [dueId])).rows[0];
  if (!d) throw httpErr(404, 'DU-E não encontrada.');
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
  if (!cfg) throw httpErr(422, 'config_due ausente — configure a DU-E em Configurações.');
  const faltas: string[] = [];
  for (const [campo, rotulo] of [
    ['urf_despacho', 'URF de despacho'], ['recinto_despacho', 'recinto de despacho'],
    ['urf_embarque', 'URF de embarque'], ['recinto_embarque', 'recinto de embarque'],
    ['forma_exportacao', 'forma de exportação (CUS)'],
    // via_transporte_especial (TRA) é OPCIONAL — a DU-E real da Colorado tem esse campo vazio.
  ] as const) if (!cfg[campo]) faltas.push(rotulo);
  if (faltas.length) throw httpErr(422, `Configuração da DU-E incompleta: ${faltas.join(', ')} (Configurações → DU-E).`);
  if (!d.declarante_cnpj) throw httpErr(422, 'DU-E sem CNPJ do declarante — verifique config_emitente.');
  if (!d.moeda) throw httpErr(422, 'DU-E sem moeda — informe a moeda no processo.');

  // NF-es da DU-E (uma <GoodsShipment> por nota) — chave e incoterm vêm da NF-e/processo de cada uma.
  const nfes = await nfesDaDue(db, d);
  if (!nfes.length || nfes.some((n: any) => !n.nfe_saida_id)) throw httpErr(422, 'DU-E sem a NF-e de exportação vinculada (due_nfes).');
  for (const n of nfes) {
    if (!n.chave_acesso) throw httpErr(422, `NF-e ${n.nfe_numero} (processo ${n.processo_numero}) sem chave de acesso — ainda não autorizada?`);
  }
  const incIds = [...new Set(nfes.map((n: any) => n.incoterm_id).filter(Boolean))];
  const incPorId = new Map<number, string>(incIds.length
    ? (await db.query(`SELECT id, codigo FROM public.incoterms WHERE id = ANY($1::int[])`, [incIds])).rows.map((r: any) => [r.id, String(r.codigo).trim()] as [number, string])
    : []);
  for (const n of nfes) {
    if (!incPorId.get(n.incoterm_id)) throw httpErr(422, `Processo ${n.processo_numero} sem Incoterm — exigido no TradeTerms da DU-E.`);
  }

  const itens = (await db.query(`SELECT * FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [dueId])).rows;
  if (!itens.length) throw httpErr(422, 'DU-E sem itens.');
  // DU-E legada com item sem nfe_saida_id: só tem sentido se há UMA nota (o backfill já preenche).
  for (const it of itens) {
    if (!it.nfe_saida_id) {
      if (nfes.length === 1) it.nfe_saida_id = nfes[0].nfe_saida_id;
      else throw httpErr(422, `Item ${it.sequencia} sem NF-e de origem — recrie a DU-E.`);
    }
  }
  // A-07 (UAT 2026-08-01): itens_processo.peso_liquido nunca é gravado hoje, então o builder
  // (due-xml-builder.ts) recebia pesoLiquido nulo, virava a string "null" e estourava numa regex
  // — Error sem .status, o errorHandler devolvia 500 opaco. Barrar ANTES do builder, no mesmo
  // padrão 422 das demais checagens desta função, com mensagem de negócio acionável.
  const faltasPeso: string[] = [];
  for (const it of itens) if (!(Number(it.peso_liquido) > 0)) faltasPeso.push(`Item ${it.sequencia} sem peso líquido — informe na tela da DU-E.`);
  if (faltasPeso.length) throw httpErr(422, faltasPeso.join(' '));
  const refs = (await db.query(`
    SELECT due_item_id, tipo, chave, emitente_documento, item_nota, quantidade
    FROM due_notas_ref WHERE due_id = $1 ORDER BY criado_em`, [dueId])).rows;
  const emitentePorChave = new Map<string, string>();
  for (const r of refs) if (r.tipo === 'REMESSA' && !r.due_item_id && r.emitente_documento) emitentePorChave.set(r.chave, r.emitente_documento);

  // LPCO é cadastrado por NCM e vale para todos os itens daquela NCM (como no FazComex).
  const lpcoPorNcm = new Map<string, string[]>();
  for (const l of (await db.query(`SELECT ncm, numero FROM due_lpco WHERE due_id = $1 ORDER BY numero`, [dueId])).rows) {
    const k = String(l.ncm).trim(); lpcoPorNcm.set(k, [...(lpcoPorNcm.get(k) ?? []), String(l.numero).trim()]);
  }
  const xmlItens = new Map<string, DueXmlItem[]>();   // nfe_saida_id → itens (na ordem de sequencia)
  for (const it of itens) {
    const xi: DueXmlItem = {
      sequencia: Number(it.sequencia),
      ncm: it.ncm || undefined,
      valorLocalEmbarque: it.valor_local_embarque,
      valorCondicaoVenda: it.valor_condicao_venda,
      pesoLiquido: it.peso_liquido,
      paisDestino: it.pais_destino_iso || '',
      quantidadeEstatistica: it.quantidade_estatistica,
      invoiceLine: Number(it.invoice_line),
      descricaoComplementar: it.descricao_complementar ?? undefined,
      atributos: Array.isArray(it.atributos) ? it.atributos : undefined,
      lpcos: lpcoPorNcm.get(String(it.ncm ?? '').trim()),
      enquadramentos: it.enquadramentos || ENQUADRAMENTO_DEFAULT,
      referenciadas: refs
        .filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id === it.id)
        .map((r: any) => ({
          chave: r.chave,
          submitterCnpj: r.emitente_documento || emitentePorChave.get(r.chave) || '',
          itemNota: Number(r.item_nota),
          quantidade: r.quantidade,
        })),
    };
    const l = xmlItens.get(it.nfe_saida_id) ?? [];
    l.push(xi); xmlItens.set(it.nfe_saida_id, l);
  }

  const notas: DueXmlNota[] = [];
  for (const n of nfes) {
    const its = xmlItens.get(n.nfe_saida_id);
    if (!its?.length) throw httpErr(422, `NF-e ${n.nfe_numero} (processo ${n.processo_numero}) sem itens na DU-E.`);
    // D (ponta): exportação indireta = TODO item DA NOTA precisa da nota de remessa do produtor. Se ALGUNS
    // itens têm referenciadas e outros não (ex.: consumo removido depois do vínculo), é inconsistente → barra.
    // A checagem é POR NOTA: um processo direto e outro indireto na mesma DU-E é legítimo.
    // (Exportação direta legítima tem zero em todos os itens da nota → não dispara.)
    const comRef = its.filter((i) => (i.referenciadas?.length ?? 0) > 0).length;
    if (comRef > 0 && comRef < its.length) {
      const semRef = its.filter((i) => !(i.referenciadas?.length)).map((i) => i.sequencia).join(', ');
      throw httpErr(422, `NF-e ${n.nfe_numero} (processo ${n.processo_numero}): itens ${semRef} sem nota de remessa do produtor, mas outros itens têm — a exportação indireta exige a remessa (5501/6501) em TODOS. Revincule o consumo do estoque.`);
    }
    // B4 (rascunhos antigos): exportação INDIRETA (7501) exige remessa do produtor — nota sem nenhuma não vai.
    if (n.tipo_exportacao !== 'DIRETA' && comRef === 0) {
      throw httpErr(422, `NF-e ${n.nfe_numero} (processo ${n.processo_numero}) é de exportação INDIRETA e nenhum item tem nota de remessa do produtor — vincule o estoque (consumo) e recrie a DU-E.`);
    }
    // ER0365 (Portal): a soma das quantidades das remessas referenciadas de um item não pode passar da quantidade
    // estatística do item. DECISÃO: erro 422 aqui (preview, registrar e retificar), porque o operador pode editar a
    // quantidade estatística no rascunho depois da criação e o Portal rejeitaria só depois. O Portal compara os números
    // crus (sem converter unidade), então comparar o mesmo é a checagem fiel; se as unidades divergem, o ajuste é do operador.
    for (const i of its) {
      const soma = (i.referenciadas ?? []).reduce((a, r) => a + Number(r.quantidade), 0);
      if (soma > Number(i.quantidadeEstatistica) + 0.00005) {
        throw httpErr(422, `NF-e ${n.nfe_numero} (processo ${n.processo_numero}), item ${i.sequencia}: a soma das quantidades das remessas (${soma}) passa da quantidade estatística (${Number(i.quantidadeEstatistica)}) — o Portal rejeita (ER0365). Ajuste a quantidade estatística do item.`);
      }
    }
    notas.push({ chave44: n.chave_acesso, itens: its, incoterm: incPorId.get(n.incoterm_id)! });
  }

  const input: DueXmlInput = {
    declaranteCnpj: soDigitos(d.declarante_cnpj),
    ulDespacho: { codigo: cfg.urf_despacho, recinto: cfg.recinto_despacho, tipoRecinto: cfg.tipo_recinto_despacho },
    ulEmbarque: { codigo: cfg.urf_embarque, recinto: cfg.recinto_embarque, tipoRecinto: cfg.tipo_recinto_embarque },
    formaExportacao: cfg.forma_exportacao,
    viaTransporte: cfg.via_transporte_especial || undefined,
    moeda: d.moeda,
    incoterm: notas[0].incoterm!,   // padrão; cada nota leva o seu (TradeTerms por GoodsShipment)
    ruc: d.ruc || undefined,
    notas,
  };
  return { due: d, cfg, input };
}

/** GET /api/due/:id/xml — preview do XML via builder (NÃO transmite). ?retificacao=1 inclui <UCR>. */
export async function getDueXmlPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { input } = await montarXmlInput(req.db!, req.params.id);
    const retificacao = String(req.query.retificacao || '') === '1';
    // Prévia da retificação: o motivo ainda pode não ter sido digitado — mostra o lugar dele.
    const motivo = String(req.query.motivo || '').replace(/\s+/g, ' ').trim() || '(o motivo da retificação entra aqui)';
    let xml: string;
    try { xml = buildDueXml(input, retificacao ? { retificacao: true, motivo } : undefined); }
    catch (e: any) { res.status(422).json({ success: false, message: e?.message || 'Não foi possível montar o XML.' }); return; }
    res.json({ success: true, xml });
  } catch (e) { next(e); }
}

/** Contexto Siscomex do tenant: certificado local (config_certificado, senha via
 *  decryptSecret) + ambiente da DU-E + Role-Type. NUNCA logar pfx/senha. */
/** Trava de TRANSMISSÃO ao Portal — a MESMA regra para registro e retificação (25/11/2026: a
 *  retificação exigia as duas chaves até em validação, enquanto o registro exigia uma; quem testava
 *  registrava e não conseguia retificar). A exigência acompanha o risco:
 *    validacao → 1 chave  (config_due.registro_habilitado do tenant)
 *    producao  → 2 chaves (tenant + DUE_REGISTRO_HABILITADO no servidor)
 *  E o ambiente da DU-E tem de ser o da configuração (a transmissão usa d.ambiente — montarCtx). */
function travaTransmissao(d: { ambiente?: string | null }, cfg: any, acao: 'Registro' | 'Retificação'): { error: string; message: string } | null {
  const nome = (a: string) => (a === 'producao' ? 'PRODUÇÃO' : 'VALIDAÇÃO');
  const ambienteDue = String(d.ambiente || 'validacao');
  const ambienteCfg = String(cfg?.ambiente || 'validacao');
  if (!cfg?.registro_habilitado) {
    return { error: 'REGISTRO_TRAVADO', message: `${acao} de DU-E desabilitado para esta empresa. Ligue "Registro habilitado" em Configurações → DU-E (exige perfil master).` };
  }
  if (ambienteDue !== ambienteCfg) {
    return {
      error: 'AMBIENTE_DIVERGENTE',
      message: acao === 'Registro'
        ? `Esta DU-E foi criada para ${nome(ambienteDue)} e a configuração está em ${nome(ambienteCfg)}; recrie o rascunho ou volte a configuração (Configurações → DU-E).`
        : `Esta DU-E foi registrada em ${nome(ambienteDue)} e a configuração está em ${nome(ambienteCfg)}; volte a configuração para ${nome(ambienteDue)} para retificá-la (Configurações → DU-E).`,
    };
  }
  if (ambienteDue === 'producao' && !env.DUE_REGISTRO_HABILITADO) {
    return {
      error: 'REGISTRO_TRAVADO',
      message: `${acao} de DU-E em PRODUÇÃO exige a segunda chave: a variável DUE_REGISTRO_HABILITADO=true no servidor. Em produção a DU-E é irreversível — teste antes no ambiente de validação, que precisa apenas da chave da empresa.`,
    };
  }
  return null;
}

/** "Transmitida pelo AduanExp": temos o XML do registro, ou ela saiu daqui e ficou em dúvida e o operador
 *  confirmou o número (resolver-duvida — os itens não mudam em EM_DUVIDA, então são os enviados). NUNCA
 *  quando o número foi INFORMADO à mão (DU-E do despachante). Mesma regra no SQL e no carregarDue. */
const SQL_TRANSMITIDA_AQUI = `(
  (d.xml_enviado IS NOT NULL
   OR EXISTS (SELECT 1 FROM due_eventos ev WHERE ev.due_id = d.id AND ev.evento = 'RESOLUCAO_DUVIDA_REGISTRADA'))
  AND COALESCE(d.json_retorno->>'origem', '') NOT IN ('INFORMADA_MANUALMENTE', 'DESCOBERTA_NO_PORTAL', 'CONCILIACAO'))`;
/** Alertas que o Portal devolve na consulta da DU-E (DUERemoteDTO) — em linguagem de gente, mais grave primeiro.
 *  Vazio quando nada foi consultado ainda. (plano DU-E, 3.2 — 26/11/2026) */
export function alertasDoPortal(json: any): { codigo: string; texto: string }[] {
  if (!json || typeof json !== 'object') return [];
  const a: { codigo: string; texto: string }[] = [];
  if (json.impedidoDeEmbarque === true) a.push({ codigo: 'IMPEDIDO_EMBARQUE', texto: 'Impedida de embarque: a carga não pode seguir até a Receita liberar.' });
  if (json.bloqueio === true) a.push({ codigo: 'BLOQUEIO', texto: 'DU-E com bloqueio no Portal Único.' });
  if (json.exigenciaAtiva === true) a.push({ codigo: 'EXIGENCIA', texto: 'Há exigência fiscal ativa: a Receita pediu algo — confira no Portal Único.' });
  return a;
}

/** Itens da DU-E COMO REGISTRADOS NO PORTAL (DUERemoteDTO.itens), no formato que a tela de acompanhamento
 *  usa. `null` quando a consulta ainda não trouxe itens. Liga cada item à NF-e local pela chave de acesso
 *  (para o agrupamento por nota). 26/11/2026 — forma validada com o JSON real de uma DU-E averbada. */
export function itensDoPortal(json: any, nfes: any[]): any[] | null {
  const itens: any[] = Array.isArray(json?.itens) ? json.itens : [];
  if (!itens.length) return null;
  const num = (v: any) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return itens
    .map((it: any) => {
      const inf = it?.itemDaNotaFiscalDeExportacao || {};
      const chave = inf?.notaFiscal?.chaveDeAcesso || null;
      const nfe = chave ? (nfes || []).find((n: any) => n.chave_acesso === chave) : null;
      return {
        id: `portal-${it?.numero}`,
        sequencia: num(it?.numero),
        ncm: it?.ncm?.codigo || inf?.ncm?.codigo || null,
        descricao_complementar: inf?.descricao || null,
        peso_liquido: num(it?.pesoLiquidoTotal),
        quantidade_estatistica: num(it?.quantidadeNaUnidadeEstatistica),
        valor_local_embarque: num(it?.valorDaMercadoriaNoLocalDeEmbarque),
        valor_condicao_venda: num(it?.valorDaMercadoriaNaCondicaoDeVenda),
        nfe_chave: chave,
        nfe_numero: num(inf?.notaFiscal?.numeroDoDocumento),
        item_nota: num(inf?.numeroDoItem),
        nfe_saida_id: nfe?.nfe_saida_id ?? null,
      };
    })
    .sort((a, b) => (a.sequencia ?? 0) - (b.sequencia ?? 0));
}

const transmitidaAqui = (d: any, eventos: any[]) =>
  (!!d.xml_enviado || eventos.some((e) => e.evento === 'RESOLUCAO_DUVIDA_REGISTRADA'))
  && !['INFORMADA_MANUALMENTE', 'DESCOBERTA_NO_PORTAL', 'CONCILIACAO'].includes(d.json_retorno?.origem);

/** Status que impedem retificar: ainda sem certeza do registro, ou morta. O Portal tem regras
 *  próprias por situação (ex.: "apresentada para despacho" recusa) — essas ele mesmo explica. */
const STATUS_SEM_RETIFICACAO = new Set(['RASCUNHO', 'REJEITADA', 'ERRO', 'REGISTRANDO', 'EM_DUVIDA', 'REGISTRADA_LOCAL_PENDENTE']);
function motivoNaoRetifica(d: any): string | null {
  if (!d.numero || !d.ruc) return 'Só DU-E registrada (com número e RUC) pode ser retificada. Se falta o RUC, use Consultar.';
  // DU-E registrada FORA do AduanExp (despachante / "informar registro"): não temos a versão que está no
  // Portal — os itens locais são o pacote antigo. Retificar daqui SOBRESCREVERIA o que o despachante
  // declarou (inclusive correções que ele fez lá). Revisão adversarial 25/11/2026 (A2).
  if (!d.transmitida_aqui) return 'Esta DU-E foi registrada fora do AduanExp (despachante ou Portal). Retifique no próprio Portal Único — o AduanExp não tem a versão enviada e sobrescreveria a declaração.';
  if (String(d.status || '').startsWith('CANCELADA') || d.viva === false) return 'DU-E cancelada não pode ser retificada.';
  if (STATUS_SEM_RETIFICACAO.has(String(d.status))) return `DU-E com status ${d.status} não pode ser retificada agora — use Consultar para sincronizar com o Portal.`;
  return null;
}

/** Retificação: alterações salvas numa DU-E registrada ficam PENDENTES até a retificação ser enviada.
 *  O estado sai dos eventos (ALTERACAO_PARA_RETIFICACAO × RETIFICACAO_ENVIADA) — sem coluna nova e
 *  com quem alterou registrado. Comparar XML daria falso "pendente" em DU-E gerada por versão
 *  anterior do gerador. */
const EV_ALTERACAO = 'ALTERACAO_PARA_RETIFICACAO';
const EV_RETIF_ENVIADA = 'RETIFICACAO_ENVIADA';
const EV_RETIF_RECUSADA = 'RETIFICACAO_RECUSADA';
function estadoRetificacao(d: any, eventos: any[]): { pode: boolean; motivo_bloqueio: string | null; pendente: boolean; ultima_enviada_em: string | null } {
  // data_evento chega como Date (timestamptz) — compara por instante, nunca por texto.
  const ultimo = (nome: string) => eventos.filter((e) => e.evento === nome)
    .reduce<number | null>((m, e) => { const t = new Date(e.data_evento).getTime(); return m === null || t > m ? t : m; }, null);
  const alterada = ultimo(EV_ALTERACAO);
  const enviada = ultimo(EV_RETIF_ENVIADA);
  const bloqueio = motivoNaoRetifica(d);
  return {
    pode: !bloqueio, motivo_bloqueio: bloqueio,
    pendente: alterada !== null && (enviada === null || alterada > enviada),
    ultima_enviada_em: enviada === null ? null : new Date(enviada).toISOString(),
  };
}

async function montarCtx(db: TenantDB, d: { ambiente: string; declarante_cnpj: string | null }, cfg: any): Promise<SiscomexCtx> {
  const ambiente = (d.ambiente === 'producao' ? 'producao' : 'validacao') as AmbienteDue;
  const roleType = cfg?.role_type || 'IMPEXP';
  // Sob DUE_MOCK o cliente curto-circuita antes de qualquer rede/cert → NÃO carrega/decifra o PFX
  // (evita 500 se o certificado local foi cifrado com outra CERT_SECRET_KEY, ex.: dump de outro ambiente).
  if (mockAtivo()) {
    return { cnpj: soDigitos(d.declarante_cnpj || ''), ambiente, cert: undefined, roleType };
  }
  // 24/11/2026 — 1ª opção: CHAVE DE ACESSO do responsável legal (IMPEXP só aceita e-CPF; o e-CNPJ
  // do tenant dá PLAT-ER2008). O certificado local fica como alternativa legada.
  const chave = await carregarChave(db, ambiente);
  if (chave) {
    const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
    return { cnpj: soDigitos(d.declarante_cnpj || emit?.cnpj || ''), ambiente, chave, roleType };
  }
  const cert = (await db.query(`SELECT cnpj, pfx, senha_cifrada FROM config_certificado WHERE singleton = true LIMIT 1`)).rows[0];
  if (!cert?.pfx?.length || !cert?.senha_cifrada) {
    throw httpErr(422, 'Certificado digital (PFX) não está armazenado localmente — reenvie o certificado em Configurações (o mTLS da DU-E exige o PFX no servidor).');
  }
  return {
    cnpj: soDigitos(d.declarante_cnpj || cert.cnpj || ''),
    ambiente,
    cert: { pfx: cert.pfx, passphrase: decryptSecret(cert.senha_cifrada) },
    roleType,
  };
}

/** Espelha o NUMERO da DU-E em processos.numero_due de TODOS os processos da DU-E (due_nfes; legado: due.processo_id).
 *  Corrige o bug de gravar o numero em chave_due (que desde 03/09/2026 e a chave de acesso da DU-E). Idempotente.
 *  Quem chama decide SE espelha (so PRODUCAO - ver registrarDue). Exportado p/ due-informar e checks. */
export async function espelharNumeroDue(q: Qr, dueId: string, numero: string): Promise<void> {
  await q.query(`
    UPDATE processos SET numero_due = $1, atualizado_em = now()
     WHERE numero_due IS DISTINCT FROM $1
       AND id IN (SELECT processo_id FROM due_nfes WHERE due_id = $2 AND viva
                  UNION SELECT processo_id FROM due WHERE id = $2 AND viva AND processo_id IS NOT NULL)`, [numero, dueId]);
}

/** Inverso: DU-E que virou morta (CANCELADA_*) não pode seguir como "exportado" no processo. Só limpa o
 *  numero_due que É o desta DU-E (não mexe em número de outra DU-E nem em valor digitado à mão diferente). */
export async function desespelharNumeroDue(q: Qr, dueId: string, numero: string): Promise<void> {
  await q.query(`
    UPDATE processos SET numero_due = NULL, atualizado_em = now()
     WHERE numero_due = $1
       AND id IN (SELECT processo_id FROM due_nfes WHERE due_id = $2
                  UNION SELECT processo_id FROM due WHERE id = $2 AND processo_id IS NOT NULL)`, [numero, dueId]);
}

/** POST /api/due/:id/registrar — TRAVA DUPLA → claim REGISTRANDO → transmite → grava.
 *  200 → REGISTRADA (numero/ruc/xml_enviado SNAPSHOT/json_retorno + espelho processos.chave_due).
 *  422 Siscomex → REJEITADA (re-registrável). Rede/5xx/timeout/200-sem-nº → EM_DUVIDA (in-doubt: pode
 *  ter registrado; NÃO re-transmite — resolver por Consultar/resolver-duvida). Gravação local pós-200
 *  falha → REGISTRADA_LOCAL_PENDENTE (número preservado). Guard `if(numero)` impede dupla emissão. */
export async function registrarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT * FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    // Guard anti dupla-emissão (F1 reencarnada no domínio DU-E): se a linha JÁ tem número do
    // Portal, JAMAIS re-transmitir — a 1ª já registrou. Sincroniza via Consultar.
    if (d.numero) {
      res.status(409).json({ success: false, error: 'DUE_JA_NO_PORTAL', message: `DU-E já possui número no Portal (${d.numero}). Não re-registre — use Consultar para sincronizar o status.` });
      return;
    }
    if (!['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E com status ${d.status} não pode ser registrada novamente (estados "em dúvida"/registrados não re-transmitem).` });
      return;
    }

    // ── TRAVA POR AMBIENTE (reescrita em 2026-08-07) ───────────────────────────────
    // A trava original era DUPLA para qualquer registro, com a justificativa: "a DU-E exige
    // NF-e autorizada em PRODUÇÃO e o AduanExp emite apenas em homologação".
    //
    // 🔴 Essa premissa CAIU: a Colorado virou para produção em 04/08 e as 10 NF-es 7501 de
    // 05/08 são reais e autorizadas. Pior, a trava protegia a coisa errada — ela impedia
    // *registrar*, não *registrar em produção*. Para testar em validação era preciso abrir as
    // duas chaves, e a partir daí só `config_due.ambiente` (um seletor de tela, reversível pelo
    // usuário) separava o teste do Siscomex de verdade. É o mesmo defeito encontrado no tenant
    // `softhamdev` no mesmo dia: dupla chave que vira chave única quando alguém precisa testar.
    //
    // Agora a exigência acompanha o risco:
    //   validacao → 1 chave  (registro_habilitado do tenant) — ambiente de teste do Portal Único
    //   producao  → 2 chaves (tenant + DUE_REGISTRO_HABILITADO no servidor) — irreversível
    const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    // A transmissão usa d.ambiente (montarCtx) — o portão e o espelho TÊM de usar o mesmo, senão uma DU-E
    // criada em produção passaria só com a chave do tenant (config em validação) e iria ao Portal real.
    const ehProducao = String(d.ambiente || 'validacao') === 'producao';
    const trava = travaTransmissao(d, cfg, 'Registro');
    if (trava) { res.status(409).json({ success: false, ...trava }); return; }

    // Monta XML e contexto ANTES do claim — falha de config/cert não deixa a DU-E em REGISTRANDO.
    const { input } = await montarXmlInput(db, id);
    const xml = buildDueXml(input);
    const ctx = await montarCtx(db, d, cfg);

    // ── Claim atômico (a "reserva" do emitirNfe): RASCUNHO/REJEITADA/ERRO → REGISTRANDO.
    // Reviver REJEITADA/ERRO com NF-e/processo ja em outra DU-E viva → 23505 (trg_due_propaga_viva + indice unico parcial de due_nfes).
    try {
      const up = await db.query(
        `UPDATE due SET status = 'REGISTRANDO', atualizado_em = now()
         WHERE id = $1 AND status IN ('RASCUNHO','REJEITADA','ERRO') AND numero IS NULL`, [id]);
      if (!up.rowCount) {
        // A mensagem antiga era "(duplo clique?)" — culpava o operador por um estado do sistema.
        // Na prática o caso comum é a DU-E ter ficado presa em REGISTRANDO numa tentativa que
        // falhou, e daí não há saída óbvia. Agora o texto DIZ o que fazer (UAT 05/08/2026).
        res.status(409).json({ success: false, error: 'REGISTRO_EM_ANDAMENTO',
          message: 'Esta DU-E já está em processo de registro e não pode ser enviada de novo agora. Use "Consultar" para trazer a situação atual do Portal — se ela ficou presa sem número, o botão de resolver dúvida libera o caminho.' });
        return;
      }
    } catch (e: any) {
      const msg = await conflitoDeViva(db, e);
      if (msg) {
        res.status(409).json({ success: false, error: 'DUE_ATIVA_EXISTENTE', message: msg });
        return;
      }
      throw e; // outros erros NÃO são mascarados como 409
    }

    // ── Transmite (POST /due/api/ext/due; body XML). DUE_MOCK=1 → retorno fake, mesmo fluxo.
    let resposta;
    try {
      resposta = await chamar('POST', '/due/api/ext/due', xml, ctx);
    } catch (e: any) {
      if (e instanceof SiscomexError && e.status === 422) {
        // Rejeição de negócio → REJEITADA (editável e re-registrável). Motivo parseado + bruto.
        await db.query(`UPDATE due SET status = 'REJEITADA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
          [`${e.message}\n---\n${e.bruto}`.slice(0, 8000), id]);
        const dica = dicaAtributoFaltante(e.message);
        res.status(422).json({ success: false, error: 'DUE_REJEITADA', message: dica ? `${e.message} — ${dica}` : e.message });
        return;
      }
      // Rede/5xx/auth/timeout → situação INDETERMINADA: o Portal PODE ter registrado. NÃO auto-retry.
      // EM_DUVIDA conta como "viva" (due.viva; não re-registrável, some dos elegíveis).
      // Resolver via Consultar / confirmação manual no Portal antes de nova tentativa (evita dupla DU-E).
      const msg = e instanceof SiscomexError ? e.message : (e?.message || 'Falha ao transmitir a DU-E ao Portal Único.');
      await db.query(`UPDATE due SET status = 'EM_DUVIDA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`, [String(msg).slice(0, 8000), id]);
      res.status(502).json({ success: false, error: 'TRANSMISSAO_INDETERMINADA', message: `${msg} — situação INDETERMINADA; NÃO re-registre antes de confirmar no Portal (Consultar).` });
      return;
    }

    // ── 200 → PucomexReturn { due, ruc } ───────────────────────────────────────────
    const ret = lerPucomexReturn(resposta);
    const numero: string = ret.due;
    const ruc: string = ret.ruc;
    if (!numero) {
      // 200 sem número = INDETERMINADO (pode ter registrado sem devolver o nº). EM_DUVIDA (viva), sem auto-retry.
      await db.query(`UPDATE due SET status = 'EM_DUVIDA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
        [`Retorno 200 sem número da DU-E (PucomexReturn inesperado): ${resposta.body.slice(0, 2000)}`, id]);
      res.status(502).json({ success: false, error: 'RETORNO_INDETERMINADO', message: 'Portal devolveu 200 sem o número da DU-E — situação INDETERMINADA. NÃO re-registre; verifique no Portal (Consultar).' });
      return;
    }
    try {
      await db.transaction(async (c) => {
        // xml_enviado/json_retorno = SNAPSHOT FISCAL IMUTÁVEL: COALESCE garante escrita única.
        await c.query(`
          UPDATE due SET status = 'REGISTRADA', numero = $1, ruc = $2,
                 xml_enviado = COALESCE(xml_enviado, $3), json_retorno = COALESCE(json_retorno, $4),
                 motivo_rejeicao = NULL, data_registro = now(), atualizado_em = now()
          WHERE id = $5`, [numero, ruc || null, xml, JSON.stringify(ret.obj), id]);
        // Espelho nos processos de TODAS as NF-e da DU-E (due_nfes). O NUMERO vai em processos.numero_due
        // (desde 03/09/2026); processos.chave_due e a CHAVE DE ACESSO da DU-E — outro dado, nao se mistura.
        //
        // ⚠️ SÓ EM PRODUÇÃO (21/08/2026). Em validação o número é de TESTE e não vale nada perante
        // a Receita — mas `processos.chave_due` é lido como se fosse fato consumado em três lugares:
        //   · o Hub conta "exportados" por chave_due preenchida (processos.controller :494)
        //   · o checklist marca a etapa DU-E como concluída (:600)
        //   · o MIC imprime esse número no campo 36, que vai para a aduana paraguaia
        // Espelhar um número de validação faria o painel mentir e o MIC sair com DU-E que não
        // existe. É a mesma classe do incidente de 10/08, quando um recado digitado neste campo
        // foi impresso no MIC como se fosse número oficial.
        //
        // Em validação o número continua visível onde deve: na própria tela da DU-E (due.numero).
        if (ehProducao) {
          await espelharNumeroDue(c, id, numero);
        }
      });
    } catch (e: any) {
      // Portal REGISTROU (temos numero/ruc) mas a finalização local falhou. Grava numero/ruc nas COLUNAS
      // + status REGISTRADA_LOCAL_PENDENTE: conta como "viva" (due.viva) → o guard `if (d.numero)`
      // e o índice bloqueiam qualquer re-transmissão. Recupera-se via Consultar (que promove a REGISTRADA).
      console.error(`[DUE] Registro ${numero} OK no Portal mas gravação local falhou (due ${id}):`, e?.message);
      await db.query(`
        UPDATE due SET status = 'REGISTRADA_LOCAL_PENDENTE', numero = $1, ruc = $2,
               xml_enviado = COALESCE(xml_enviado, $3), json_retorno = COALESCE(json_retorno, $4),
               motivo_rejeicao = $5, data_registro = COALESCE(data_registro, now()), atualizado_em = now()
        WHERE id = $6`,
        [numero, ruc || null, xml, JSON.stringify(ret.obj),
         `Registrada no Portal (nº ${numero}, RUC ${ruc}); finalização local falhou: ${e?.message}. Use Consultar para sincronizar.`.slice(0, 8000), id]).catch(() => {});
      res.status(502).json({ success: false, error: 'REGISTRADA_LOCAL_PENDENTE', message: `DU-E registrada no Portal (nº ${numero}) mas a gravação local falhou — NÃO registre de novo; use Consultar para sincronizar.` });
      return;
    }
    res.json({ success: true, data: { id, status: 'REGISTRADA', numero, ruc } });
  } catch (e) { next(e); }
}

/** Aplica o retorno da consulta (DUERemoteDTO): situação/canal/datas/json_consulta +
 *  upsert idempotente de due_eventos (UNIQUE due_id+evento+data_evento, ON CONFLICT
 *  DO NOTHING) + status ← último evento VERBATIM. Exportado p/ o check de aceite. */
export async function aplicarConsultaDue(db: TenantDB, dueId: string, json: any): Promise<void> {
  await db.transaction((c) => aplicarConsultaDueTx(c, dueId, json));
}

/** O corpo de `aplicarConsultaDue` SEM abrir transação: roda no client `c` de uma transação já aberta
 *  (quem chama decide o commit). `procurarDueNoPortal` usa p/ adotar e aplicar na MESMA transação. */
export async function aplicarConsultaDueTx(c: PoolClient, dueId: string, json: any): Promise<void> {
  const situacao = json?.situacao ?? json?.situacaoDUE ?? null;
  const canal = json?.canal ?? json?.canalConferencia ?? null;
  const eventos: any[] = Array.isArray(json?.eventosDoHistorico) ? json.eventosDoHistorico : [];
  {
    await c.query(`
      UPDATE due SET situacao_siscomex = COALESCE($1, situacao_siscomex),
             canal = COALESCE($2, canal), json_consulta = $3, atualizado_em = now()
      WHERE id = $4`,
      [situacao != null && !Number.isNaN(Number(situacao)) ? Number(situacao) : null,
       canal ? String(canal).slice(0, 10) : null, JSON.stringify(json ?? null), dueId]);
    let ultimo: { evento: string; data: string } | null = null;
    for (const ev of eventos) {
      const nome = String(ev?.evento || '').trim();
      const data = ev?.dataEHoraDoEvento || ev?.data;
      if (!nome || !data) continue; // evento sem identidade não entra (UNIQUE exige os dois)
      await c.query(`
        INSERT INTO due_eventos (due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, data_evento, origem, payload)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'CONSULTA',$8)
        ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
        [dueId, nome.slice(0, 150), ev?.motivo ? String(ev.motivo).slice(0, 150) : null,
         ev?.detalhes ? String(ev.detalhes).slice(0, 400) : null, ev?.informacoesAdicionais || null,
         ev?.responsavel ? String(ev.responsavel).slice(0, 100) : null, data, JSON.stringify(ev)]);
      if (!ultimo || String(data) >= String(ultimo.data)) ultimo = { evento: nome, data: String(data) };
      // Datas de marcos pelo evento: só RESERVA — a fonte é o DTO (dataDoDesembaraco/dataDaAverbacao, abaixo).
      // O Portal real manda nomes HUMANOS ("Desembaraço", "Averbação"); os de enum ficam para compatibilidade.
      const up = nome.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      if (up.includes('DESEMBARACADA') || up === 'DESEMBARACO') await c.query(`UPDATE due SET data_desembaraco = COALESCE(data_desembaraco, $1) WHERE id = $2`, [data, dueId]);
      if (up.startsWith('AVERBADA') || up === 'AVERBACAO') await c.query(`UPDATE due SET data_averbacao = COALESCE(data_averbacao, $1) WHERE id = $2`, [data, dueId]);
    }
    // 26/11/2026 — validado com o JSON REAL de uma DU-E averbada (produção): o DTO traz as datas oficiais.
    // Elas mandam sobre qualquer data deduzida de evento (antes a averbação vinha do ÚLTIMO evento, que
    // erra se houver evento posterior; e o desembaraço nunca era preenchido, porque o evento real se chama
    // "Desembaraço", não DESEMBARACADA). Ver docs/PLANO_DUE_E_DESPACHANTES.md, item 2.2.
    const dataOficial = (v: any) => (typeof v === 'string' && !Number.isNaN(Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))) ? v.replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : null);
    const dDesemb = dataOficial(json?.dataDoDesembaraco);
    const dAverb = dataOficial(json?.dataDaAverbacao);
    if (dDesemb) await c.query(`UPDATE due SET data_desembaraco = $1 WHERE id = $2`, [dDesemb, dueId]);
    if (dAverb) await c.query(`UPDATE due SET data_averbacao = $1 WHERE id = $2`, [dAverb, dueId]);
    // 24/11/2026 — status ← `situacao` da consulta (enum DUEX: REGISTRADA, DESEMBARACADA,
    // AVERBADA_*, CANCELADA_*…). A 1ª consulta real (DU-E 26BR0000032954, validação) trouxe
    // `situacao: "REGISTRADA"` e eventos com nome HUMANO ("Registro"); gravar o nome do evento como
    // status punha "Registro" fora da máquina de estados (due.viva, badges, travas). O nome do
    // último evento só vale como reserva quando a resposta não traz `situacao` textual.
    const sitTexto = typeof situacao === 'string' && /^[A-Z_]+$/.test(situacao.trim()) ? situacao.trim() : null;
    const novoStatus = sitTexto ?? (ultimo ? ultimo.evento : null);
    if (novoStatus) await c.query(`UPDATE due SET status = $1 WHERE id = $2`, [novoStatus.slice(0, 60), dueId]);
    if (sitTexto?.startsWith('AVERBADA') && ultimo && !dAverb) { // só sem a data oficial do DTO
      await c.query(`UPDATE due SET data_averbacao = COALESCE(data_averbacao, $1) WHERE id = $2`, [ultimo.data, dueId]);
    }
  }
}

/** Consulta a DU-E no Portal (GET numero-da-due/{numero}) e aplica o resultado — o MESMO caminho do
 *  botão Consultar e da consulta automática (scripts/consultar-dues.ts, 25/11/2026). Lança
 *  SiscomexError (falha do Portal) ou httpErr (sem número). Retorna 'numero_nao_encontrado' quando
 *  uma REGISTRADA_LOCAL_PENDENTE não existe no Portal (rebaixada a EM_DUVIDA). */
export async function sincronizarDue(db: TenantDB, id: string): Promise<'ok' | 'numero_nao_encontrado'> {
  const d = (await db.query(`SELECT id, numero, ambiente, declarante_cnpj FROM due WHERE id = $1`, [id])).rows[0];
  if (!d) throw httpErr(404, 'DU-E não encontrada.');
  if (!d.numero) throw httpErr(409, 'DU-E ainda não registrada — não há número para consultar.');
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
  const ctx = await montarCtx(db, d, cfg);
  let resposta;
  try {
    resposta = await chamar('GET', `/due/api/ext/due/numero-da-due/${encodeURIComponent(d.numero)}`, undefined, ctx);
  } catch (e: any) {
    // 404 numa REGISTRADA_LOCAL_PENDENTE = o número (informado na resolução manual) não existe no
    // Portal → rebaixa a EM_DUVIDA limpando o número, devolvendo o caminho de resolução (não trava
    // o processo). Uma REGISTRADA de verdade não é afetada (WHERE restringe ao status pendente).
    if (e instanceof SiscomexError && e.status === 404) {
      const dem = await db.query(
        `UPDATE due SET status = 'EM_DUVIDA', numero = NULL,
           motivo_rejeicao = 'Consulta não encontrou a DU-E no Portal (número inexistente?). Revertida para EM_DUVIDA — confira o número no Portal e reinforme em resolver-duvida.',
           atualizado_em = now()
         WHERE id = $1 AND status = 'REGISTRADA_LOCAL_PENDENTE' RETURNING id`, [id]);
      if (dem.rowCount) return 'numero_nao_encontrado';
    }
    throw e;
  }
  await aplicarConsultaDue(db, id, resposta.json);
  // Recuperação do caminho REGISTRADA_LOCAL_PENDENTE: consultar OK confirma que o Portal tem a DU-E
  // → preenche o RUC (necessário p/ retificar), promove a REGISTRADA (se não veio evento posterior)
  // e garante o espelho processos.numero_due (todas as NF-e da DU-E).
  if (resposta.json?.ruc) await db.query(`UPDATE due SET ruc = COALESCE(ruc, $1) WHERE id = $2`, [resposta.json.ruc, id]);
  await db.query(`UPDATE due SET status = 'REGISTRADA' WHERE id = $1 AND status = 'REGISTRADA_LOCAL_PENDENTE'`, [id]);
  // ⚠️ Mesmo cuidado do registrarDue (21/08/2026): número de VALIDAÇÃO não entra em
  // `processos.chave_due`. Este caminho é o de recuperação, e sem a guarda ele reabriria por
  // trás exatamente o vazamento que o registro fechou — o Hub contaria como exportado e o MIC
  // imprimiria uma DU-E de teste no campo 36.
  // Usa `d.ambiente` (o ambiente em que a DU-E FOI registrada), não a config de agora: a
  // configuração pode ter mudado depois, o fato não muda.
  if (String(d.ambiente || 'validacao') === 'producao') {
    // DU-E viva → espelha; morta (cancelada pelo Portal) → limpa o número que ela tinha posto no processo.
    const viva = (await db.query(`SELECT viva FROM due WHERE id = $1`, [id])).rows[0]?.viva;
    if (viva) await espelharNumeroDue(db, id, d.numero);
    else await desespelharNumeroDue(db, id, d.numero);
  }
  return 'ok';
}

/** Chamada ao Portal injetável (o teste simula as respostas sem rede). */
export type ChamarPortal = (metodo: 'GET', path: string, ctx: SiscomexCtx) => Promise<{ status: number; json: any }>;
export const chamarPortalReal: ChamarPortal = (metodo, path, ctx) => chamar(metodo, path, undefined, ctx);

export type ResultadoProcura =
  | { resultado: 'adotada'; numero: string; ambiente: string }
  | { resultado: 'nao_encontrada'; nota: string }
  | { resultado: 'nao_reconhecida'; etapa: 'busca' | 'consulta' }
  | { resultado: 'varias'; numeros: string[] }
  | { resultado: 'cancelada'; numero: string; situacao: string }
  | { resultado: 'divergente'; numero: string; so_no_portal: string[]; so_aqui: string[] };

// Número da DU-E no link: 14 caracteres (AABR + 9 + DV), também na forma com hífen antes do DV (26BR001404227-2).
export const RE_NUMERO_DUE = /\b(\d{2}[A-Z]{2}\d{9})-?(\d)\b/g;

/**
 * "Procurar no Portal" (plano DU-E, item 3.1 — 26/11/2026): a DU-E foi registrada FORA (despachante, outro
 * sistema) e o rascunho daqui ficou sem número. Pergunta ao Portal pela chave da 1ª NF-e da DU-E
 * (GET /ext/due?nota-fiscal={chave} → lista de links), consulta a DU-E achada e SÓ ADOTA se as NF-e de lá
 * forem exatamente as daqui. Qualquer dúvida (nenhuma, várias, cancelada, NF-e diferentes) volta para o
 * operador e nada é gravado. 2 chamadas ao Portal no caso feliz.
 * Ambiente: o da CONFIGURAÇÃO atual (é nele que a pergunta é feita) — a DU-E adotada fica nesse ambiente.
 */
export async function procurarDueNoPortal(db: TenantDB, id: string, chamarPortal: ChamarPortal = chamarPortalReal): Promise<ResultadoProcura> {
  const d = (await db.query(`SELECT id, status, numero, declarante_cnpj, processo_id, nfe_saida_id, viva FROM due WHERE id = $1`, [id])).rows[0];
  if (!d) throw httpErr(404, 'DU-E não encontrada.');
  if (d.numero || !['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status)) {
    throw httpErr(409, `DU-E com status ${d.status}${d.numero ? ` (nº ${d.numero})` : ''} já tem destino — procurar no Portal é só para rascunho sem número.`);
  }
  const nfes = await nfesDaDue(db, d);
  const chavesAqui = [...new Set(nfes.map((n: any) => n.chave_acesso).filter(Boolean))] as string[];
  if (!chavesAqui.length) throw httpErr(422, 'Esta DU-E não tem NF-e com chave de acesso para procurar no Portal.');
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
  const ambiente = await ambienteCfg(db);
  const ctx = await montarCtx(db, { ambiente, declarante_cnpj: d.declarante_cnpj }, cfg);

  // 1) e 2) CONSULTAR (puro, não grava): quais DU-E contêm a 1ª NF-e, e a achada bate com as daqui?
  const consulta = await consultarDuePorNota(ctx, chavesAqui, chamarPortal);
  if (consulta.resultado !== 'achada') return consulta;
  const { numero, json } = consulta;

  // 3) ADOTAR (grava): mesmo efeito do "Informar DU-E registrada", com o ambiente e a data vindos do Portal.
  // Adoção + aplicação da consulta (situação, canal, datas oficiais, eventos e o json) na MESMA transação.
  let aplicado = false;
  try {
    await db.transaction(async (c: any) => {
      aplicado = await adotarNoRascunho(c, id, { numero, ambiente, json, chaveBusca: chavesAqui[0] });
      if (!aplicado) return;
      await aplicarConsultaDueTx(c, id, json);
    });
  } catch (e: any) {
    const conflito = await conflitoDeViva(db, e);
    if (conflito) throw Object.assign(httpErr(409, conflito), { errorCode: 'DUE_ATIVA_EXISTENTE' });
    if (e?.code === '23505') throw httpErr(409, `O número ${numero} já está em outra DU-E deste sistema.`);
    throw e;
  }
  if (!aplicado) throw httpErr(409, 'A DU-E mudou de estado enquanto o Portal era consultado. Recarregue e confira.');
  return { resultado: 'adotada', numero, ambiente };
}

/** CONSULTAR (puro: só o Portal, nunca grava nem toca o banco). `chavesAqui` = chaves das NF-e da DU-E daqui
 *  (a busca usa a 1ª). Devolve o veredito de "não adotar" (ResultadoProcura) ou `achada` = DU-E única no
 *  Portal, viva e com exatamente as mesmas NF-e daqui — pronta para ADOTAR. */
export async function consultarDuePorNota(ctx: SiscomexCtx, chavesAqui: string[], chamarPortal: ChamarPortal = chamarPortalReal):
  Promise<Exclude<ResultadoProcura, { resultado: 'adotada' }> | { resultado: 'achada'; numero: string; json: any }> {
  // 1) quais DU-E contêm a 1ª NF-e?
  const r1 = await chamarPortal('GET', `/due/api/ext/due?nota-fiscal=${encodeURIComponent(chavesAqui[0])}`, ctx);
  // Revisão 26/11/2026 (achado A8): separar "o Portal disse que não há DU-E" (204 / lista vazia) de "o Portal
  // respondeu num formato que este código não reconhece" — antes os dois viravam "não encontrada", uma mensagem
  // falsa. O formato desta consulta ainda NÃO foi visto ao vivo: o 1º uso real fica registrado no log.
  const vazio = r1.status === 204 || r1.json == null || (Array.isArray(r1.json) && r1.json.length === 0);
  if (vazio) return { resultado: 'nao_encontrada', nota: chavesAqui[0] };
  if (!Array.isArray(r1.json)) {
    console.warn('[DUE-PROCURAR] resposta da busca por nota NÃO é lista', JSON.stringify(r1.json).slice(0, 500));
    return { resultado: 'nao_reconhecida', etapa: 'busca' };
  }
  const links: any[] = r1.json;
  const numeros = [...new Set(links.flatMap((l: any) => [...String(l?.href || '').toUpperCase().matchAll(RE_NUMERO_DUE)].map((m) => m[1] + m[2])))];
  console.info('[DUE-PROCURAR] busca por nota:', links.length, 'link(s); 1º href:', String(links[0]?.href || '').slice(0, 200), '→ números:', numeros.join(', ') || '(nenhum)');
  if (!numeros.length) return { resultado: 'nao_reconhecida', etapa: 'busca' };
  if (numeros.length > 1) return { resultado: 'varias', numeros };

  // 2) a DU-E achada: viva? as NF-e batem com as daqui?
  const numero = numeros[0];
  const r2 = await chamarPortal('GET', `/due/api/ext/due/numero-da-due/${encodeURIComponent(numero)}`, ctx);
  const json = r2.json || {};
  if (!Array.isArray(json?.itens) || !json.itens.length) {
    console.warn('[DUE-PROCURAR] consulta da DU-E', numero, 'sem itens reconhecíveis; chaves:', Object.keys(json).join(','));
    return { resultado: 'nao_reconhecida', etapa: 'consulta' };
  }
  const situacao = String(json?.situacao || '');
  if (/^CANCELADA/.test(situacao)) return { resultado: 'cancelada', numero, situacao };
  const chavesLa = [...new Set((Array.isArray(json?.itens) ? json.itens : [])
    .map((it: any) => it?.itemDaNotaFiscalDeExportacao?.notaFiscal?.chaveDeAcesso).filter(Boolean))] as string[];
  const soNoPortal = chavesLa.filter((c) => !chavesAqui.includes(c));
  const soAqui = chavesAqui.filter((c) => !chavesLa.includes(c));
  if (!chavesLa.length || soNoPortal.length || soAqui.length) return { resultado: 'divergente', numero, so_no_portal: soNoPortal, so_aqui: soAqui };
  return { resultado: 'achada', numero, json };
}

/** ADOTAR (grava, no client `c` de uma transação aberta): põe o número do Portal no rascunho e, só em produção,
 *  espelha em processos.numero_due. Devolve false se o rascunho já não está em RASCUNHO/REJEITADA/ERRO sem número. */
export async function adotarNoRascunho(c: PoolClient, dueId: string, a: { numero: string; ambiente: string; json: any; chaveBusca: string }): Promise<boolean> {
  const { numero, ambiente, json, chaveBusca } = a;
  const evRegistro = (Array.isArray(json?.eventosDoHistorico) ? json.eventosDoHistorico : []).find((e: any) => /^registro$/i.test(String(e?.evento || '').trim()));
  const dataRegistro = evRegistro?.dataEHoraDoEvento || null;   // dataDeRegistro do DTO veio = averbação na DU-E real (ver plano)
  const up = await c.query(`
    UPDATE due SET status = 'REGISTRADA', numero = $1, ambiente = $2, ruc = COALESCE(ruc, $3),
           json_retorno = COALESCE(json_retorno, $4::jsonb), motivo_rejeicao = NULL,
           data_registro = COALESCE($5::timestamptz, now()), atualizado_em = now()
     WHERE id = $6 AND numero IS NULL AND status IN ('RASCUNHO','REJEITADA','ERRO')`,
    [numero, ambiente, json?.ruc || null,
     JSON.stringify({ origem: 'DESCOBERTA_NO_PORTAL', em: new Date().toISOString(), por_nota: chaveBusca }),
     dataRegistro ? String(dataRegistro).replace(/([+-]\d{2})(\d{2})$/, '$1:$2') : null, dueId]);
  if (!up.rowCount) return false;
  if (ambiente === 'producao') await espelharNumeroDue(c, dueId, numero);
  return true;
}

/** POST /api/due/:id/procurar-no-portal */
export async function procurarNoPortal(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await procurarDueNoPortal(req.db!, req.params.id);
    const msg: Record<string, string> = {
      adotada: `DU-E ${(r as any).numero} encontrada no Portal e trazida para o sistema${(r as any).ambiente === 'producao' ? ' (produção — ligada aos processos e ao MIC)' : ' (VALIDAÇÃO — teste, não vai ao Hub nem ao MIC)'}.`,
      nao_encontrada: 'O Portal não tem DU-E com a NF-e desta DU-E. Se ela foi registrada há pouco, tente de novo em alguns minutos.',
      nao_reconhecida: 'O Portal respondeu num formato que o sistema ainda não reconhece — nada foi trazido. Use "Informar" com o número abaixo; a resposta ficou registrada para o suporte ajustar.',
      varias: `O Portal tem mais de uma DU-E com esta NF-e (${(r as any).numeros?.join(', ')}). Use "Informar" com o número certo.`,
      cancelada: `A DU-E ${(r as any).numero} existe no Portal mas está ${(r as any).situacao}. Nada foi trazido.`,
      divergente: `A DU-E ${(r as any).numero} do Portal não tem exatamente as mesmas NF-e deste rascunho — nada foi trazido. Confira o rascunho ou use "Informar".`,
    };
    res.json({ success: true, data: r, message: msg[r.resultado] });
  } catch (e: any) {
    if (e instanceof SiscomexError) { res.status(502).json({ success: false, message: `Portal Único: ${e.message}` }); return; }
    if (e?.status) { res.status(e.status).json({ success: false, error: e.errorCode, message: e.message }); return; }
    next(e);
  }
}

/** POST /api/due/:id/consultar — consulta sob demanda no Portal (botão "Consultar"). */
export async function consultarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await sincronizarDue(req.db!, req.params.id);
    if (r === 'numero_nao_encontrado') {
      res.status(409).json({ success: false, error: 'NUMERO_NAO_ENCONTRADO', message: 'Número não encontrado no Portal — a DU-E voltou para "em dúvida". Confira o número no Portal e reinforme.' });
      return;
    }
    res.json({ success: true, data: await carregarDue(req.db!, req.params.id) });
  } catch (e: any) {
    if (e instanceof SiscomexError) { res.status(502).json({ success: false, error: 'FALHA_CONSULTA', message: e.message }); return; }
    next(e);
  }
}

/** Motivo da retificação: o Portal exige texto "claro e assertivo, evitando textos genéricos"
 *  (catálogo DUEX). Mínimo de 20 caracteres para barrar "correção"/"ajuste" soltos. */
const MOTIVO_MIN = 20;
const MOTIVO_MAX = 1000;

/** PUT /api/due/:id/retificar — Body: { motivo }. Regenera o XML a partir dos itens ATUAIS (editados
 *  em preparação de retificação) com <AdditionalInformation> DEF (motivo) + <UCR> (RUC) e faz
 *  PUT /due/api/ext/due/{numero}. Mesma trava do registro (travaTransmissao). O snapshot do registro
 *  (xml_enviado/json_retorno) fica intocado; cada tentativa é auditada em due_eventos (quem, motivo,
 *  XML enviado e retorno). Aceita → RETIFICACAO_ENVIADA (fecha a pendência) e sincroniza com o
 *  Portal; recusada → RETIFICACAO_RECUSADA com o motivo do Portal, pendência continua aberta. */
export async function retificarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const motivo = String(req.body?.motivo ?? '').replace(/\s+/g, ' ').trim();
    const quem = String((req.user as any)?.nome || (req.user as any)?.username || 'operador').slice(0, 100);
    if (motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX) {
      res.status(400).json({ success: false, error: 'MOTIVO_INVALIDO',
        message: `Descreva o motivo da retificação com clareza (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres) — o Portal recusa motivo genérico. Ex.: "Correção do peso líquido dos itens 0003 e 0004 conforme romaneio de carga".` });
      return;
    }
    const d = (await db.query(`SELECT d.*, ${SQL_TRANSMITIDA_AQUI} AS transmitida_aqui FROM due d WHERE d.id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    const bloqueio = motivoNaoRetifica(d);
    if (bloqueio) { res.status(409).json({ success: false, error: 'NAO_RETIFICAVEL', message: bloqueio }); return; }
    const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    const trava = travaTransmissao(d, cfg, 'Retificação');
    if (trava) { res.status(409).json({ success: false, ...trava }); return; }

    const auditar = (q: Qr, evento: string, quando: Date | string, detalhe: string | null, payload: any) => q.query(`
      INSERT INTO due_eventos (due_id, evento, motivo, informacoes_adicionais, responsavel, data_evento, origem, payload)
      VALUES ($1, $2, $3, $4, $5, $6, 'SISTEMA', $7)
      ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
      [id, evento, motivo.slice(0, 150), detalhe, quem, quando, JSON.stringify(payload)]);

    // Uma retificação por vez por DU-E (duas abas / dois operadores = dois PUTs ao Portal): trava
    // consultiva DA TRANSAÇÃO, segurada durante o envio. /*NO LOAD BALANCE*/: o :12998 é pgpool com
    // balanceamento — a trava tem de ser pedida SEMPRE ao primário, senão duas sessões não se enxergam.
    type Fim = { tipo: 'ocupado' } | { tipo: 'recusada'; e: SiscomexError } | { tipo: 'incerta'; e: SiscomexError } | { tipo: 'ok' };
    const fim: Fim = await db.transaction(async (c) => {
      const lk = (await c.query(`/*NO LOAD BALANCE*/ SELECT pg_try_advisory_xact_lock(hashtext('due-retificacao'), hashtext($1::text)) AS ok`, [id])).rows[0]?.ok;
      if (!lk) return { tipo: 'ocupado' };
      // Instante em que o XML é montado: o evento de ENVIO leva ESTE carimbo. Alteração salva durante o
      // PUT fica com horário posterior → a pendência continua aberta (não some junto com o envio).
      const t0 = (await c.query(`/*NO LOAD BALANCE*/ SELECT clock_timestamp() AS t`)).rows[0].t;
      const { input } = await montarXmlInput(db, id);
      const xml = buildDueXml(input, { retificacao: true, motivo });
      const ctx = await montarCtx(db, d, cfg);
      try {
        const resposta = await chamar('PUT', `/due/api/ext/due/${encodeURIComponent(d.numero)}`, xml, ctx);
        await auditar(db, EV_RETIF_ENVIADA, t0, motivo, { xml_enviado: xml, retorno: resposta.json ?? resposta.body?.slice(0, 2000) ?? null });
        return { tipo: 'ok' };
      } catch (e: any) {
        if (!(e instanceof SiscomexError)) throw e;
        // 4xx = o Portal LEU e RECUSOU (negócio, estrutura, perfil): definitivo, auditado, não adianta
        // reenviar igual. Só rede/5xx/408/429 (e status 0 = sem resposta) ficam como incertos.
        const definitivo = e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
        if (definitivo) {
          await auditar(db, EV_RETIF_RECUSADA, (await db.query(`/*NO LOAD BALANCE*/ SELECT clock_timestamp() AS t`)).rows[0].t, `Recusada pelo Portal (${e.status}): ${e.message}`.slice(0, 4000), { xml_enviado: xml, erro: e.bruto || e.message });
          return { tipo: 'recusada', e };
        }
        return { tipo: 'incerta', e };
      }
    });

    if (fim.tipo === 'ocupado') {
      res.status(409).json({ success: false, error: 'RETIFICACAO_EM_ANDAMENTO', message: 'Já há uma retificação desta DU-E sendo enviada agora (outra aba ou outro usuário). Aguarde e use Consultar.' });
      return;
    }
    if (fim.tipo === 'recusada') {
      const dica = dicaAtributoFaltante(fim.e.message);
      res.status(422).json({ success: false, error: 'RETIFICACAO_REJEITADA', message: `Recusada pelo Portal: ${fim.e.message}${dica ? ` — ${dica}` : ''}` });
      return;
    }
    if (fim.tipo === 'incerta') {
      // Retificação reenvia o estado completo: repetir não duplica nada, mas a resposta é incerta.
      res.status(502).json({ success: false, error: 'FALHA_TRANSMISSAO', message: `${fim.e.message} — não foi possível confirmar a retificação. Use Consultar e, se nada mudou, envie de novo.` });
      return;
    }
    await db.query(`UPDATE due SET atualizado_em = now() WHERE id = $1`, [id]);
    // Traz a situação nova (a retificação pode ir para análise da RFB). Falha aqui não desfaz o envio.
    try { await sincronizarDue(db, id); } catch (e: any) { console.warn(`[DUE] retificação ${d.numero} enviada; consulta pós-envio falhou: ${e?.message}`); }
    res.json({ success: true, data: await carregarDue(db, id) });
  } catch (e) { next(e); }
}

/** POST /api/due/:id/resolver-duvida — escape do EM_DUVIDA por CONFIRMAÇÃO HUMANA.
 *  O sistema não sabe se o Portal registrou (in-doubt); o operador verifica no Portal e decide:
 *   - { decisao:'NAO_REGISTRADA' } → confirma que NÃO há DU-E no Portal → status REJEITADA (morto →
 *     libera o processo e permite re-registrar a MESMA linha). Responsabilidade do operador.
 *   - { decisao:'REGISTRADA', numero } → informa o nº visto no Portal → REGISTRADA_LOCAL_PENDENTE
 *     (Consultar depois sincroniza/promove a REGISTRADA). Fecha o "funil do delete" que reabria dupla DU-E. */
export async function resolverDuvidaDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const decisao = String(req.body?.decisao || '').toUpperCase();
    const numeroInf = String(req.body?.numero || '').trim().toUpperCase();
    const quem = (req.user as any)?.nome || (req.user as any)?.username || 'operador';
    const d = (await db.query(`SELECT id, status FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (d.status !== 'EM_DUVIDA') {
      res.status(409).json({ success: false, message: `Resolução só se aplica a DU-E EM_DUVIDA (status atual: ${d.status}).` });
      return;
    }
    // Auditoria: a decisão é humana e PODE causar dupla DU-E se errada → registra QUEM e O QUÊ.
    const auditar = (evento: string, info: string) =>
      db.query(`INSERT INTO due_eventos (due_id, evento, informacoes_adicionais, responsavel, data_evento, origem)
                VALUES ($1,$2,$3,$4, now(),'SISTEMA') ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
        [id, evento.slice(0, 150), info, String(quem).slice(0, 100)]);

    if (decisao === 'NAO_REGISTRADA') {
      const up = await db.query(`UPDATE due SET status = 'REJEITADA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2 AND status = 'EM_DUVIDA'`,
        [`Resolução manual (${quem}): confirmou no Portal que a DU-E NÃO foi registrada. Liberada para novo registro.`, id]);
      if (!up.rowCount) { res.status(409).json({ success: false, message: 'DU-E já não está mais EM_DUVIDA (resolvida por outra ação). Recarregue.' }); return; }
      await auditar('RESOLUCAO_DUVIDA_NAO_REGISTRADA', `Operador ${quem} confirmou que o Portal NÃO registrou.`);
      res.json({ success: true, data: { id, status: 'REJEITADA' } });
      return;
    }
    if (decisao === 'REGISTRADA') {
      if (!/^[0-9]{2}[A-Z]{2}[0-9]{10}$/.test(numeroInf)) {
        res.status(400).json({ success: false, message: 'Informe o número da DU-E visto no Portal (formato NNAANNNNNNNNNN, ex.: 19BR0000056196).' });
        return;
      }
      try {
        const up = await db.query(`UPDATE due SET status = 'REGISTRADA_LOCAL_PENDENTE', numero = $1, motivo_rejeicao = $2, data_registro = COALESCE(data_registro, now()), atualizado_em = now() WHERE id = $3 AND status = 'EM_DUVIDA'`,
          [numeroInf, `Resolução manual (${quem}): informou o nº ${numeroInf} do Portal. Use Consultar para sincronizar (confirma o número e traz o RUC).`, id]);
        if (!up.rowCount) { res.status(409).json({ success: false, message: 'DU-E já não está mais EM_DUVIDA (resolvida por outra ação). Recarregue.' }); return; }
      } catch (e: any) {
        if (e?.code === '23505') { res.status(409).json({ success: false, message: `Já existe DU-E com o número ${numeroInf}.` }); return; }
        throw e;
      }
      await auditar('RESOLUCAO_DUVIDA_REGISTRADA', `Operador ${quem} informou o nº ${numeroInf} do Portal (a confirmar via Consultar).`);
      res.json({ success: true, data: { id, status: 'REGISTRADA_LOCAL_PENDENTE', numero: numeroInf } });
      return;
    }
    res.status(400).json({ success: false, message: "decisao inválida — use 'NAO_REGISTRADA' ou 'REGISTRADA' (com numero)." });
  } catch (e) { next(e); }
}

/** DELETE /api/due/:id — apaga SÓ rascunho/rejeitada sem número (nunca linha que chegou ao Portal). */
export async function deleteDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    // Nunca apaga linha que PODE ter chegado ao Portal. EM_DUVIDA é in-doubt → NÃO é deletável
    // (tem rota própria: resolver-duvida). `numero IS NULL` protege qualquer registro emitido.
    const del = await db.query(`DELETE FROM due WHERE id = $1 AND status IN ('RASCUNHO','REJEITADA','ERRO') AND numero IS NULL RETURNING id`, [id]);
    if (!del.rowCount) {
      const existe = (await db.query(`SELECT status, numero FROM due WHERE id = $1`, [id])).rows[0];
      if (!existe) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
      const dica = existe.status === 'EM_DUVIDA' ? ' Use "resolver dúvida" (confirme no Portal se registrou).' : ' Registros que chegaram ao Portal são preservados.';
      res.status(409).json({ success: false, message: `DU-E com status ${existe.status}${existe.numero ? ` e número ${existe.numero}` : ''} não pode ser excluída.${dica}` });
      return;
    }
    res.json({ success: true });
  } catch (e) { next(e); }
}
