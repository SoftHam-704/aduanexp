/**
 * CCT — manifestação dos dados de embarque do MIC/DTA (pré-ACD) no Portal Único, feita pelo TRANSPORTADOR.
 * Item 3.6 do docs/PLANO_DUE_E_DESPACHANTES.md; levantamento em docs/due/CCT_MANIFESTACAO_2026-11-26.md.
 *
 * Fluxo por MIC (manifestarUm):
 *   1. TRANSAÇÃO com `SELECT … FOR UPDATE` do MIC → montar (cct-montar.ts) com o MIC travado → gravar a linha
 *      ENVIANDO com o XML (snapshot; o trigger impede reescrita). Assim ninguém altera o MIC entre o que foi
 *      conferido e o que foi enviado (revisão 26/11, achado 6).
 *   2. POST no Portal → MANIFESTADA | REJEITADA | ERRO | EM_DUVIDA. Todo UPDATE é condicionado a
 *      `status = 'ENVIANDO'` e um erro de banco aqui NÃO derruba o lote (achado 4).
 * O índice único `unq_mic_manif_cct_viva (mic_id, ambiente) WHERE viva` impede manifestar o mesmo MIC duas vezes.
 * EM_DUVIDA se resolve CONSULTANDO o MIC no CCT (achou → MANIFESTADA; o Portal disse "inexistente"
 * (CCTR-ER0003) depois de um tempo mínimo → ERRO) ou, em último caso, pela resolução manual do master.
 *
 * PRODUÇÃO só com `config_cct.manifestacao_habilitada` (trava do dono, só master liga). Validação é livre.
 * O cliente manda o ambiente que viu na tela; se mudou no meio do caminho, recusa (achado 5).
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';
import { chamar, SiscomexError, AmbienteDue } from '../due/siscomex.client';
import { caminhoConsultaMic } from '../mic/mic-portal';
import { buildCctManifestacaoXml } from '../mic/cct-manifestacao-xml';
import { montarManifestacao, MontagemCct } from './cct-montar';
import { carregarChaveTransportadora, ROLE_TRANSPORT } from './cct-credencial';

export const PATH_MANIFESTAR = '/cct/api/ext/carga/manifestacao-dados-embarque-pre-acd';
const tabelaInexistente = (e: any) => e?.code === '42P01' || e?.code === '42703';
const quem = (req: Request) => String((req.user as any)?.nome || (req.user as any)?.username || 'operador').slice(0, 100);
/** Pior caso do `chamar` (2 autenticações + 2 POSTs, timeouts de ociosidade) passa de 2 min — folga larga. */
const ENVIANDO_PRESO_MS = 10 * 60_000;
/** Antes disto, "não achei no Portal" pode ser só atraso de indexação — não vira ERRO. */
const AUSENCIA_CONFIAVEL_MS = 10 * 60_000;
const ambienteValido = (v: unknown): v is AmbienteDue => v === 'producao' || v === 'validacao';

async function configCct(db: TenantDB | any): Promise<any> {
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
      if (!ambienteValido(b.ambiente)) { res.status(400).json({ success: false, message: 'Ambiente inválido.' }); return; }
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
  } catch (e: any) {
    if (e?.code === '23503') { res.status(400).json({ success: false, message: 'Tipo de volume desconhecido.' }); return; }
    if (tabelaInexistente(e)) { migracaoPendente(res); return; }
    next(e);
  }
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
             (SELECT string_agg(upper(mv.placa), ' / ' ORDER BY mv.papel) FROM mic_veiculos mv
               WHERE mv.mic_id = m.id AND mv.papel IN ('cavalo','reboque','semi')) AS placas,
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
    const sets: string[] = []; const vals: any[] = [];
    if (b.frete_usd !== undefined) {
      const v = b.frete_usd === null || b.frete_usd === '' ? null : Number(String(b.frete_usd).replace(',', '.'));
      if (v !== null && (!Number.isFinite(v) || v < 0 || v >= 1e12)) { res.status(400).json({ success: false, message: 'Frete em dólar inválido.' }); return; }
      vals.push(v); sets.push(`frete_usd = $${vals.length}`);
    }
    if (b.tipo_volume_codigo !== undefined) { vals.push(b.tipo_volume_codigo || null); sets.push(`tipo_volume_codigo = $${vals.length}`); }
    if (!sets.length) { res.status(400).json({ success: false, message: 'Nada para salvar.' }); return; }
    vals.push(req.params.id);
    const r = await db.transaction(async (c: any) => {
      if (!(await c.query(`SELECT 1 FROM mic WHERE id = $1 FOR UPDATE`, [req.params.id])).rowCount) return 'nao_encontrado';
      const viva = (await c.query(`SELECT 1 FROM mic_manifestacoes_cct WHERE mic_id = $1 AND viva AND ambiente = 'producao'`, [req.params.id])).rows[0];
      if (viva) return 'travado';
      await c.query(`UPDATE mic SET ${sets.join(', ')}, atualizado_em = now() WHERE id = $${vals.length}`, vals);
      return 'ok';
    });
    if (r === 'nao_encontrado') { res.status(404).json({ success: false, message: 'MIC não encontrado.' }); return; }
    if (r === 'travado') { res.status(409).json({ success: false, message: 'MIC já manifestado (ou em andamento) em produção — não pode mais ser alterado.' }); return; }
    res.json({ success: true });
  } catch (e: any) {
    if (e?.code === '23503') { res.status(400).json({ success: false, message: 'Tipo de volume desconhecido.' }); return; }
    if (tabelaInexistente(e)) { migracaoPendente(res); return; }
    next(e);
  }
}

/** RUT só de campo com esse NOME (numeroRUT / rut) — não de qualquer chave que contenha "rut" (estrutura, construtor…). */
function extrairRut(body: string, json: any): string | null {
  const achar = (v: any, prof = 0): string | null => {
    if (v == null || typeof v !== 'object' || prof > 6) return null;
    for (const [k, x] of Object.entries(v)) {
      if (/^(numero)?rut$/i.test(k) && typeof x === 'string' && /^[0-9A-Z]{8,20}$/i.test(x.trim())) return x.trim().toUpperCase();
      const f = achar(x, prof + 1); if (f) return f;
    }
    return null;
  };
  return achar(json) || (String(body || '').match(/<(?:\w+:)?(?:numeroRUT|rut)>\s*([0-9A-Z]{8,20})\s*</i)?.[1]?.toUpperCase() ?? null);
}

/** Só a linha que AINDA está ENVIANDO é atualizada; 0 linhas = alguém (consulta/resolução) já decidiu. */
async function fecharEnvio(db: TenantDB, id: string, sets: string, vals: any[]): Promise<boolean> {
  const r = await db.query(`UPDATE mic_manifestacoes_cct SET ${sets}, atualizado_em = now() WHERE id = $1 AND status = 'ENVIANDO'`, [id, ...vals]);
  return (r.rowCount || 0) > 0;
}

/** Envia UM MIC. Nunca lança por causa do Portal nem do banco pós-envio: devolve o desfecho para a tela. */
async function manifestarUm(db: TenantDB, micId: string, ambiente: AmbienteDue, usuario: string): Promise<any> {
  // 1) Trava o MIC, monta com o MIC travado e grava ENVIANDO — tudo na mesma transação.
  let mont: MontagemCct | null = null;
  let manifId = ''; let xml = '';
  let k: Awaited<ReturnType<typeof carregarChaveTransportadora>> = null;
  try {
    const saida = await db.transaction(async (c: any) => {
      if (!(await c.query(`SELECT 1 FROM mic WHERE id = $1 FOR UPDATE`, [micId])).rowCount) return { erro: 'MIC não encontrado.' };
      mont = await montarManifestacao(c, micId, ambiente);
      if (mont.pendencias.length || !mont.input) return { pendencias: mont.pendencias };
      k = await carregarChaveTransportadora(c, mont.transportadoraId!, ambiente);
      if (!k) return { pendencias: ['Transportadora sem chave de acesso neste ambiente.'] };
      xml = buildCctManifestacaoXml([mont.input]);
      manifId = (await c.query(`
        INSERT INTO mic_manifestacoes_cct (mic_id, transportadora_id, ambiente, status, cpf_responsavel, xml_enviado, enviado_por)
        VALUES ($1, $2, $3, 'ENVIANDO', $4, $5, $6) RETURNING id`,
        [micId, mont.transportadoraId, ambiente, k.cpfTitular, xml, usuario])).rows[0].id;
      return {};
    });
    const numero = (mont as MontagemCct | null)?.micNumero ?? null;
    if ((saida as any).erro) return { mic_id: micId, mic: numero, ok: false, status: 'PENDENTE', pendencias: [(saida as any).erro] };
    if ((saida as any).pendencias) return { mic_id: micId, mic: numero, ok: false, status: 'PENDENTE', pendencias: (saida as any).pendencias };
  } catch (e: any) {
    const numero = (mont as MontagemCct | null)?.micNumero ?? null;
    if (e?.code === '23505') return { mic_id: micId, mic: numero, ok: false, status: 'DUPLICADA', mensagem: 'Este MIC já está manifestado (ou com envio em andamento) neste ambiente.' };
    return { mic_id: micId, mic: numero, ok: false, status: 'PENDENTE', pendencias: [`Falha ao preparar o envio: ${String(e?.message || e).slice(0, 200)}`] };
  }
  const numero = (mont as unknown as MontagemCct).micNumero;
  const chave = k!;

  // 2) Transmite. Daqui para frente, falha de banco não pode derrubar o lote.
  try {
    const r = await chamar('POST', PATH_MANIFESTAR, xml, { cnpj: chave.cnpj, ambiente, chave: chave.chave, roleType: ROLE_TRANSPORT });
    const rut = extrairRut(r.body, r.json);
    try {
      const ok = await fecharEnvio(db, manifId, `status = 'MANIFESTADA', manifestado_em = now(), http_status = $2, resposta = $3, numero_rut = $4`,
        [r.status, String(r.body || '').slice(0, 20000), rut]);
      if (!ok) return { mic_id: micId, mic: numero, ok: true, status: 'MANIFESTADA', manifestacao_id: manifId, numero_rut: rut,
        mensagem: 'O Portal aceitou, mas o registro daqui já tinha sido alterado por uma consulta. Use “Consultar” para alinhar.' };
    } catch (e: any) {
      return { mic_id: micId, mic: numero, ok: true, status: 'MANIFESTADA', manifestacao_id: manifId, numero_rut: rut,
        mensagem: `O Portal aceitou, mas não foi possível gravar aqui (${String(e?.message || e).slice(0, 120)}). Use “Consultar” na linha do MIC.` };
    }
    return { mic_id: micId, mic: numero, ok: true, status: 'MANIFESTADA', manifestacao_id: manifId, numero_rut: rut };
  } catch (e: any) {
    const msg = String(e?.message || 'Falha ao enviar.');
    let status: 'REJEITADA' | 'ERRO' | 'EM_DUVIDA';
    if (e instanceof SiscomexError) {
      const antesDoEnvio = /^\[Siscomex Auth/.test(msg) || /60 segundos/.test(msg) || /não configurada/i.test(msg);
      if (antesDoEnvio) status = 'ERRO';
      else if (e.status === 400 || e.status === 422) status = 'REJEITADA';
      else if (e.status >= 401 && e.status < 500) status = 'ERRO';
      else status = 'EM_DUVIDA'; // 0 (rede) ou 5xx: pode ter entrado — confirmar pela consulta
    } else status = 'EM_DUVIDA';   // erro de transporte: não dá para saber se o POST saiu
    try {
      await fecharEnvio(db, manifId, `status = $2, http_status = $3, resposta = $4, mensagens = $5::jsonb`,
        [status, e?.status || null, String(e?.bruto || '').slice(0, 20000) || null, JSON.stringify([{ mensagem: msg }])]);
    } catch { /* a linha continua ENVIANDO — a consulta/resolução manual decide */ }
    return { mic_id: micId, mic: numero, ok: false, status, manifestacao_id: manifId, mensagem: msg };
  }
}

/** POST /api/cct/manifestar { mic_ids: [], ambiente } — um POST por MIC, em sequência (mesma sessão do Portal). */
export async function manifestar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ids: string[] = Array.isArray(req.body?.mic_ids) ? [...new Set<string>(req.body.mic_ids.map(String))] : [];
    if (!ids.length) { res.status(400).json({ success: false, message: 'Escolha ao menos um MIC.' }); return; }
    if (ids.length > 50) { res.status(400).json({ success: false, message: 'No máximo 50 MICs por envio.' }); return; }
    const cfg = await configCct(db);
    if (!ambienteValido(req.body?.ambiente) || req.body.ambiente !== cfg.ambiente) {
      res.status(409).json({ success: false, message: `O ambiente do CCT mudou (agora: ${cfg.ambiente === 'producao' ? 'PRODUÇÃO' : 'VALIDAÇÃO'}). Recarregue a tela e confira de novo antes de transmitir.` }); return;
    }
    if (cfg.ambiente === 'producao' && !cfg.manifestacao_habilitada) {
      res.status(403).json({ success: false, message: 'Manifestação em PRODUÇÃO está desligada. Um usuário master liga em Exportação → CCT → Configuração.' }); return;
    }
    const resultados: any[] = [];
    for (const id of ids) resultados.push(await manifestarUm(db, id, cfg.ambiente, quem(req)));
    res.json({ success: true, data: { ambiente: cfg.ambiente, resultados } });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}

/** POST /api/cct/manifestacoes/:id/consultar — lê o MIC no CCT (GET documento-transporte/mic) e atualiza a situação.
 *  Achou → MANIFESTADA (inclusive de ERRO: a verdade é o Portal). Não achou → só vira ERRO (libera reenviar) se o
 *  Portal disser "inexistente" (CCTR-ER0003) E o envio tiver mais de 10 min; senão, segue como está. */
export async function consultar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const x = (await db.query(`
      SELECT z.id, z.status, z.ambiente, z.transportadora_id, z.enviado_em, m.numero, to_char(m.data, 'YYYY-MM-DD') AS data
        FROM mic_manifestacoes_cct z JOIN mic m ON m.id = z.mic_id WHERE z.id = $1`, [req.params.id])).rows[0];
    if (!x) { res.status(404).json({ success: false, message: 'Manifestação não encontrada.' }); return; }
    const idadeMs = Date.now() - new Date(x.enviado_em).getTime();
    if (x.status === 'ENVIANDO' && idadeMs < ENVIANDO_PRESO_MS) {
      res.status(409).json({ success: false, message: 'Envio em andamento — aguarde alguns minutos e consulte de novo.' }); return;
    }
    const k = await carregarChaveTransportadora(db, x.transportadora_id, x.ambiente);
    if (!k) { res.status(400).json({ success: false, message: 'Transportadora sem chave de acesso neste ambiente.' }); return; }
    const r = await chamar('GET', caminhoConsultaMic(x.numero, x.data), undefined, { cnpj: k.cnpj, ambiente: x.ambiente, chave: k.chave, roleType: ROLE_TRANSPORT });
    const doc = (Array.isArray(r.json?.documentosTransporte) ? r.json.documentosTransporte : [])
      .find((d: any) => String(d?.numeroDocumentoTransporte || '').toUpperCase() === String(x.numero).toUpperCase());
    const mensagens = (Array.isArray(r.json?.mensagens) ? r.json.mensagens : []);
    const inexistente = mensagens.some((m: any) => String(m?.codigo || '').toUpperCase() === 'CCTR-ER0003');
    const situacao = doc ? String(doc.situacaoAtual || 'Encontrado').slice(0, 60) : null;
    const rut = doc ? (String(doc.numeroRUT || '').trim().slice(0, 20) || null) : null;
    const json = JSON.stringify(r.json);
    let aviso: string | null = null;

    if (doc && ['ENVIANDO', 'EM_DUVIDA', 'ERRO'].includes(x.status)) {
      try {
        await db.query(`UPDATE mic_manifestacoes_cct SET status = 'MANIFESTADA', manifestado_em = now(), situacao_portal = $2,
          numero_rut = COALESCE($3, numero_rut), json_consulta = $4::jsonb, consultado_em = now(), atualizado_em = now()
          WHERE id = $1 AND status = $5`, [x.id, situacao, rut, json, x.status]);
      } catch (e: any) {
        if (e?.code !== '23505') throw e;
        aviso = 'O MIC consta no Portal e já há outro envio vivo dele aqui — confira a linha mais recente.';
        await db.query(`UPDATE mic_manifestacoes_cct SET situacao_portal = $2, json_consulta = $3::jsonb, consultado_em = now(), atualizado_em = now() WHERE id = $1`, [x.id, situacao, json]);
      }
    } else if (!doc && ['ENVIANDO', 'EM_DUVIDA'].includes(x.status)) {
      if (inexistente && idadeMs >= AUSENCIA_CONFIAVEL_MS) {
        await db.query(`UPDATE mic_manifestacoes_cct SET status = 'ERRO', mensagens = $2::jsonb, json_consulta = $3::jsonb,
          consultado_em = now(), atualizado_em = now() WHERE id = $1 AND status = $4`,
          [x.id, JSON.stringify([{ mensagem: 'O Portal informa que o MIC não existe no CCT (CCTR-ER0003) — o envio não chegou. Pode enviar de novo.' }]), json, x.status]);
      } else {
        aviso = inexistente
          ? 'O Portal ainda não mostra este MIC. Espere alguns minutos e consulte de novo antes de concluir que não entrou.'
          : `Não foi possível confirmar pelo Portal (${mensagens.map((m: any) => m?.codigo || m?.mensagem).filter(Boolean).join(', ') || 'sem detalhe'}). Consulte de novo mais tarde.`;
        await db.query(`UPDATE mic_manifestacoes_cct SET json_consulta = $2::jsonb, consultado_em = now(), atualizado_em = now() WHERE id = $1`, [x.id, json]);
      }
    } else {
      await db.query(`UPDATE mic_manifestacoes_cct SET situacao_portal = COALESCE($2, situacao_portal), numero_rut = COALESCE(numero_rut, $3),
        json_consulta = $4::jsonb, consultado_em = now(), atualizado_em = now() WHERE id = $1`, [x.id, situacao, rut, json]);
    }
    res.json({ success: true, data: { encontrado: !!doc, situacao, aviso } });
  } catch (e: any) {
    if (e instanceof SiscomexError) { res.status(e.status === 429 ? 429 : 502).json({ success: false, message: e.message }); return; }
    if (tabelaInexistente(e)) { migracaoPendente(res); return; }
    next(e);
  }
}

/** POST /api/cct/manifestacoes/:id/resolver (master) { desfecho: 'manifestada' | 'nao_entrou', motivo }
 *  Saída humana para EM_DUVIDA/ENVIANDO preso quando a consulta não resolve — quem confere no Portal decide. */
export async function resolverDuvida(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { desfecho, motivo } = req.body || {};
    const mot = String(motivo || '').trim();
    if (!['manifestada', 'nao_entrou'].includes(desfecho)) { res.status(400).json({ success: false, message: 'Desfecho: manifestada ou nao_entrou.' }); return; }
    if (mot.length < 10) { res.status(400).json({ success: false, message: 'Explique em uma frase como conferiu no Portal (mínimo 10 caracteres).' }); return; }
    const x = (await req.db!.query(`SELECT status, enviado_em FROM mic_manifestacoes_cct WHERE id = $1`, [req.params.id])).rows[0];
    if (!x) { res.status(404).json({ success: false, message: 'Manifestação não encontrada.' }); return; }
    if (!['EM_DUVIDA', 'ENVIANDO'].includes(x.status)) { res.status(409).json({ success: false, message: `Só se resolve manualmente um envio em dúvida (este está ${x.status}).` }); return; }
    if (x.status === 'ENVIANDO' && Date.now() - new Date(x.enviado_em).getTime() < ENVIANDO_PRESO_MS) {
      res.status(409).json({ success: false, message: 'Envio ainda em andamento — aguarde.' }); return;
    }
    const nota = JSON.stringify([{ mensagem: `Resolução manual (${quem(req)}): ${mot.slice(0, 300)}` }]);
    const r = desfecho === 'manifestada'
      ? await req.db!.query(`UPDATE mic_manifestacoes_cct SET status = 'MANIFESTADA', manifestado_em = now(), mensagens = $2::jsonb, atualizado_em = now() WHERE id = $1 AND status = $3`, [req.params.id, nota, x.status])
      : await req.db!.query(`UPDATE mic_manifestacoes_cct SET status = 'ERRO', mensagens = $2::jsonb, atualizado_em = now() WHERE id = $1 AND status = $3`, [req.params.id, nota, x.status]);
    if (!r.rowCount) { res.status(409).json({ success: false, message: 'A manifestação mudou de estado — recarregue.' }); return; }
    res.json({ success: true });
  } catch (e) { if (tabelaInexistente(e)) { migracaoPendente(res); return; } next(e); }
}
