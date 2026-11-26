/**
 * CCT — manifestação dos dados de embarque do MIC/DTA (pré-ACD) no Portal Único, feita pelo TRANSPORTADOR.
 * Item 3.6 do docs/PLANO_DUE_E_DESPACHANTES.md; levantamento em docs/due/CCT_MANIFESTACAO_2026-11-26.md.
 *
 * Fluxo por MIC: montar (cct-montar.ts, só leitura) → gravar a linha ENVIANDO com o XML (snapshot, trigger
 * impede reescrita) → POST no Portal → MANIFESTADA | REJEITADA | ERRO | EM_DUVIDA.
 * O índice único `unq_mic_manif_cct_viva (mic_id, ambiente) WHERE viva` impede manifestar o mesmo MIC duas vezes.
 * EM_DUVIDA (caiu a conexão depois do POST) se resolve CONSULTANDO o MIC no CCT — nunca reenviando às cegas.
 *
 * PRODUÇÃO só com `config_cct.manifestacao_habilitada` (trava do dono, só master liga). Validação é livre.
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';
import { chamar, SiscomexError, AmbienteDue } from '../due/siscomex.client';
import { caminhoConsultaMic } from '../mic/mic-portal';
import { buildCctManifestacaoXml } from '../mic/cct-manifestacao-xml';
import { montarManifestacao } from './cct-montar';
import { carregarChaveTransportadora, ROLE_TRANSPORT } from './cct-credencial';

export const PATH_MANIFESTAR = '/cct/api/ext/carga/manifestacao-dados-embarque-pre-acd';
const tabelaInexistente = (e: any) => e?.code === '42P01' || e?.code === '42703';
const quem = (req: Request) => String((req.user as any)?.nome || (req.user as any)?.username || 'operador').slice(0, 100);
const ENVIANDO_PRESO_MS = 2 * 60_000;

async function configCct(db: TenantDB): Promise<any> {
  return (await db.query(`SELECT ambiente, manifestacao_habilitada, tipo_volume_padrao, frete_forma_pagamento_padrao,
    consignado_a_ordem_padrao FROM config_cct WHERE singleton LIMIT 1`)).rows[0] || { ambiente: 'validacao', manifestacao_habilitada: false };
}
const migracaoPendente = (res: Response) =>
  res.status(409).json({ success: false, migracao_pendente: true, message: 'Banco desta empresa ainda sem a estrutura do CCT (migration pendente). Avise o suporte SoftHam.' });

/** GET /api/cct/config */
export async function getConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cfg = await configCct(req.db!);
    const tipos = (await req.db!.query(`SELECT codigo, descricao FROM public.tipos_embalagem WHERE ativo ORDER BY codigo`)).rows;
    const rotas = (await req.db!.query(`SELECT r.corredor_codigo, r.descricao, r.urf_saida, r.ra_saida, r.cidade_saida, r.cidade_destino,
      r.aduana_destino, r.lugar_operativo_destino, r.nome_aduana_destino, r.tempo_percurso_h FROM public.cct_rotas r WHERE r.ativo ORDER BY 1`)).rows;
    res.json({ success: true, data: { ...cfg, tipos_embalagem: tipos, rotas } });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** PUT /api/cct/config (master) */
export async function putConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    const sets: string[] = []; const vals: any[] = [];
    const add = (col: string, v: any) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    if (b.ambiente !== undefined) {
      if (!['validacao', 'producao'].includes(b.ambiente)) { res.status(400).json({ success: false, message: 'Ambiente inválido.' }); return; }
      add('ambiente', b.ambiente);
    }
    if (b.manifestacao_habilitada !== undefined) add('manifestacao_habilitada', !!b.manifestacao_habilitada);
    if (b.tipo_volume_padrao !== undefined) add('tipo_volume_padrao', b.tipo_volume_padrao || null);
    if (b.frete_forma_pagamento_padrao !== undefined) {
      const f = b.frete_forma_pagamento_padrao ? String(b.frete_forma_pagamento_padrao).toUpperCase() : null;
      if (f && !['PREPAID', 'COLLECT'].includes(f)) { res.status(400).json({ success: false, message: 'Forma de pagamento do frete: PREPAID ou COLLECT.' }); return; }
      add('frete_forma_pagamento_padrao', f);
    }
    if (b.consignado_a_ordem_padrao !== undefined) add('consignado_a_ordem_padrao', b.consignado_a_ordem_padrao === null ? null : !!b.consignado_a_ordem_padrao);
    if (sets.length) await req.db!.query(`UPDATE config_cct SET ${sets.join(', ')}, atualizado_em = now() WHERE singleton`, vals);
    res.json({ success: true, data: await configCct(req.db!) });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** GET /api/cct/mics?dias=45 — MICs recentes com a última manifestação no ambiente configurado. */
export async function listarMics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const cfg = await configCct(db);
    const dias = Math.min(Math.max(Number(req.query.dias) || 45, 1), 365);
    const rows = (await db.query(`
      SELECT m.id, m.numero, to_char(m.data, 'YYYY-MM-DD') AS data, m.crt_numero, m.fatura_comercial, m.registro_exportacao AS due,
             m.qtd_volumes, m.peso_bruto, m.valor, m.frete_usd, m.tipo_volume_codigo,
             t.id AS transportadora_id, t.nome AS transportadora, cl.razao_social AS cliente,
             (SELECT string_agg(upper(mv.placa), ' / ' ORDER BY mv.papel) FROM mic_veiculos mv WHERE mv.mic_id = m.id) AS placas,
             (SELECT count(*)::int FROM mic_nfes_saida mn WHERE mn.mic_id = m.id) AS qtd_nfes,
             x.id AS manif_id, x.status, x.situacao_portal, x.http_status, x.mensagens, x.enviado_em, x.manifestado_em,
             x.consultado_em, x.enviado_por, x.numero_rut
        FROM mic m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN clientes cl ON cl.id = m.cliente_id
        LEFT JOIN LATERAL (
          SELECT * FROM mic_manifestacoes_cct z WHERE z.mic_id = m.id AND z.ambiente = $1 ORDER BY z.enviado_em DESC LIMIT 1
        ) x ON true
       WHERE m.ativo IS NOT FALSE AND m.data >= CURRENT_DATE - $2::int
       ORDER BY m.data DESC, m.numero DESC`, [cfg.ambiente, dias])).rows;
    res.json({ success: true, data: { ambiente: cfg.ambiente, manifestacao_habilitada: cfg.manifestacao_habilitada, mics: rows } });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** GET /api/cct/mics/:id/previa — pendências em português + XML que seria enviado (nada é gravado). */
export async function previa(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cfg = await configCct(req.db!);
    const r = await montarManifestacao(req.db!, req.params.id, cfg.ambiente);
    res.json({ success: true, data: { ambiente: cfg.ambiente, mic: r.micNumero, transportadora: r.transportadoraNome, pendencias: r.pendencias, resumo: r.resumo || null, xml: r.xml || null } });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** PUT /api/cct/mics/:id/dados — completa no MIC o que só o CCT pede: frete em dólar e tipo de volume. */
export async function salvarDadosMic(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const b = req.body || {};
    const viva = (await db.query(`SELECT 1 FROM mic_manifestacoes_cct WHERE mic_id = $1 AND viva AND ambiente = 'producao'`, [req.params.id])).rows[0];
    if (viva) { res.status(409).json({ success: false, message: 'MIC já manifestado (ou em andamento) em produção — não pode mais ser alterado.' }); return; }
    const sets: string[] = []; const vals: any[] = [];
    if (b.frete_usd !== undefined) {
      const v = b.frete_usd === null || b.frete_usd === '' ? null : Number(String(b.frete_usd).replace(',', '.'));
      if (v !== null && (!Number.isFinite(v) || v < 0)) { res.status(400).json({ success: false, message: 'Frete em dólar inválido.' }); return; }
      vals.push(v); sets.push(`frete_usd = $${vals.length}`);
    }
    if (b.tipo_volume_codigo !== undefined) { vals.push(b.tipo_volume_codigo || null); sets.push(`tipo_volume_codigo = $${vals.length}`); }
    if (!sets.length) { res.status(400).json({ success: false, message: 'Nada para salvar.' }); return; }
    vals.push(req.params.id);
    const up = await db.query(`UPDATE mic SET ${sets.join(', ')}, atualizado_em = now() WHERE id = $${vals.length}`, vals);
    if (!up.rowCount) { res.status(404).json({ success: false, message: 'MIC não encontrado.' }); return; }
    res.json({ success: true });
  } catch (e: any) {
    if (e?.code === '23503') { res.status(400).json({ success: false, message: 'Tipo de volume desconhecido.' }); return; }
    if (tabelaInexistente(e)) { migracaoPendente(res); return; }
    next(e);
  }
}

/** Procura, no corpo da resposta, um número de RUT (formato visto: 26BR955569E). */
function extrairRut(body: string, json: any): string | null {
  const achar = (v: any): string | null => {
    if (v == null) return null;
    if (typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (/rut/i.test(k) && typeof x === 'string' && x.trim()) return x.trim().slice(0, 20);
        const f = achar(x); if (f) return f;
      }
    }
    return null;
  };
  return achar(json) || (String(body || '').match(/<[^>]*rut[^>]*>\s*([0-9A-Z]{8,20})\s*</i)?.[1] ?? null);
}

/** Envia UM MIC. Nunca lança: devolve o desfecho para a tela. */
async function manifestarUm(db: TenantDB, micId: string, ambiente: AmbienteDue, usuario: string): Promise<any> {
  const mont = await montarManifestacao(db, micId, ambiente);
  if (mont.pendencias.length || !mont.input) return { mic_id: micId, mic: mont.micNumero, ok: false, status: 'PENDENTE', pendencias: mont.pendencias };
  const k = await carregarChaveTransportadora(db, mont.transportadoraId!, ambiente);
  if (!k) return { mic_id: micId, mic: mont.micNumero, ok: false, status: 'PENDENTE', pendencias: ['Transportadora sem chave de acesso neste ambiente.'] };

  const xml = buildCctManifestacaoXml([mont.input]);
  let manifId: string;
  try {
    manifId = (await db.query(`
      INSERT INTO mic_manifestacoes_cct (mic_id, transportadora_id, ambiente, status, cpf_responsavel, xml_enviado, enviado_por)
      VALUES ($1, $2, $3, 'ENVIANDO', $4, $5, $6) RETURNING id`,
      [micId, mont.transportadoraId, ambiente, k.cpfTitular, xml, usuario])).rows[0].id;
  } catch (e: any) {
    if (e?.code === '23505') return { mic_id: micId, mic: mont.micNumero, ok: false, status: 'DUPLICADA', mensagem: 'Este MIC já está manifestado (ou com envio em andamento) neste ambiente.' };
    throw e;
  }

  try {
    const r = await chamar('POST', PATH_MANIFESTAR, xml, { cnpj: k.cnpj, ambiente, chave: k.chave, roleType: ROLE_TRANSPORT });
    const rut = extrairRut(r.body, r.json);
    await db.query(`UPDATE mic_manifestacoes_cct SET status = 'MANIFESTADA', manifestado_em = now(), http_status = $2,
      resposta = $3, numero_rut = $4, atualizado_em = now() WHERE id = $1`, [manifId, r.status, String(r.body || '').slice(0, 20000), rut]);
    return { mic_id: micId, mic: mont.micNumero, ok: true, status: 'MANIFESTADA', manifestacao_id: manifId, numero_rut: rut };
  } catch (e: any) {
    const msg = String(e?.message || 'Falha ao enviar.');
    let status: 'REJEITADA' | 'ERRO' | 'EM_DUVIDA';
    if (e instanceof SiscomexError) {
      const antesDoEnvio = /^\[Siscomex Auth/.test(msg) || /60 segundos/.test(msg) || /não configurada/i.test(msg);
      if (antesDoEnvio) status = 'ERRO';
      else if (e.status === 400 || e.status === 422) status = 'REJEITADA';
      else if (e.status >= 401 && e.status < 500) status = 'ERRO';
      else status = 'EM_DUVIDA'; // 0 (rede) ou 5xx: pode ter entrado — confirmar pela consulta
    } else status = 'EM_DUVIDA';
    await db.query(`UPDATE mic_manifestacoes_cct SET status = $2, http_status = $3, resposta = $4, mensagens = $5::jsonb,
      atualizado_em = now() WHERE id = $1`,
      [manifId, status, e?.status || null, String(e?.bruto || '').slice(0, 20000) || null, JSON.stringify([{ mensagem: msg }])]);
    return { mic_id: micId, mic: mont.micNumero, ok: false, status, manifestacao_id: manifId, mensagem: msg };
  }
}

/** POST /api/cct/manifestar { mic_ids: [] } — um POST por MIC, em sequência (mesma sessão do Portal). */
export async function manifestar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ids: string[] = Array.isArray(req.body?.mic_ids) ? [...new Set<string>(req.body.mic_ids.map(String))] : [];
    if (!ids.length) { res.status(400).json({ success: false, message: 'Escolha ao menos um MIC.' }); return; }
    if (ids.length > 50) { res.status(400).json({ success: false, message: 'No máximo 50 MICs por envio.' }); return; }
    const cfg = await configCct(db);
    if (cfg.ambiente === 'producao' && !cfg.manifestacao_habilitada) {
      res.status(403).json({ success: false, message: 'Manifestação em PRODUÇÃO está desligada. Um usuário master liga em Exportação → CCT → Configuração.' }); return;
    }
    const resultados: any[] = [];
    for (const id of ids) resultados.push(await manifestarUm(db, id, cfg.ambiente, quem(req)));
    res.json({ success: true, data: { ambiente: cfg.ambiente, resultados } });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** POST /api/cct/manifestacoes/:id/consultar — lê o MIC no CCT (GET documento-transporte/mic) e atualiza a
 *  situação. É também o que RESOLVE um EM_DUVIDA/ENVIANDO preso: achou no Portal → MANIFESTADA; não achou → ERRO
 *  (libera reenviar). */
export async function consultar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const x = (await db.query(`
      SELECT z.id, z.status, z.ambiente, z.transportadora_id, z.enviado_em, m.numero, to_char(m.data, 'YYYY-MM-DD') AS data
        FROM mic_manifestacoes_cct z JOIN mic m ON m.id = z.mic_id WHERE z.id = $1`, [req.params.id])).rows[0];
    if (!x) { res.status(404).json({ success: false, message: 'Manifestação não encontrada.' }); return; }
    if (x.status === 'ENVIANDO' && Date.now() - new Date(x.enviado_em).getTime() < ENVIANDO_PRESO_MS) {
      res.status(409).json({ success: false, message: 'Envio em andamento — aguarde alguns segundos e consulte de novo.' }); return;
    }
    const k = await carregarChaveTransportadora(db, x.transportadora_id, x.ambiente);
    if (!k) { res.status(400).json({ success: false, message: 'Transportadora sem chave de acesso neste ambiente.' }); return; }
    const r = await chamar('GET', caminhoConsultaMic(x.numero, x.data), undefined, { cnpj: k.cnpj, ambiente: x.ambiente, chave: k.chave, roleType: ROLE_TRANSPORT });
    const doc = (Array.isArray(r.json?.documentosTransporte) ? r.json.documentosTransporte : [])
      .find((d: any) => String(d?.numeroDocumentoTransporte || '').toUpperCase() === String(x.numero).toUpperCase());
    const situacao = doc ? String(doc.situacaoAtual || 'Encontrado').slice(0, 60) : null;
    if (doc && ['ENVIANDO', 'EM_DUVIDA'].includes(x.status)) {
      await db.query(`UPDATE mic_manifestacoes_cct SET status = 'MANIFESTADA', manifestado_em = now(), situacao_portal = $2,
        json_consulta = $3::jsonb, consultado_em = now(), atualizado_em = now() WHERE id = $1`, [x.id, situacao, JSON.stringify(r.json)]);
    } else if (!doc && ['ENVIANDO', 'EM_DUVIDA'].includes(x.status)) {
      await db.query(`UPDATE mic_manifestacoes_cct SET status = 'ERRO', mensagens = $2::jsonb, json_consulta = $3::jsonb,
        consultado_em = now(), atualizado_em = now() WHERE id = $1`,
        [x.id, JSON.stringify([{ mensagem: 'O MIC não consta no CCT — o envio não chegou ao Portal. Pode enviar de novo.' }]), JSON.stringify(r.json)]);
    } else {
      await db.query(`UPDATE mic_manifestacoes_cct SET situacao_portal = COALESCE($2, situacao_portal), json_consulta = $3::jsonb,
        consultado_em = now(), atualizado_em = now() WHERE id = $1`, [x.id, situacao, JSON.stringify(r.json)]);
    }
    res.json({ success: true, data: { encontrado: !!doc, situacao } });
  } catch (e: any) {
    if (e instanceof SiscomexError) { res.status(e.status === 429 ? 429 : 502).json({ success: false, message: e.message }); return; }
    if (tabelaInexistente(e)) { migracaoPendente(res); return; }
    next(e);
  }
}
