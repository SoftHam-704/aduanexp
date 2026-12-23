import { Request, Response, NextFunction } from 'express';
import { nfeAutorizada } from '../../shared/utils/sefaz';
import { vereditoEvento, descreve } from '../../shared/utils/veredito-evento';
import { getNfeXml, getNfePdf, getEventoPdf, extrairEventoId, consultarNfe, cartaCorrecaoNfe, cancelarNfe, baixarLogotipo, AcbrError, type Ambiente } from '../../services/acbr.service';
import { extrairDanfe } from '../processos/danfe-dados';
import { aplicarStatusNota, motivoParaNaoCancelar, processoDaNota, temDevolucao, travarOriginalParaCancelar, vinculosDaNota } from './entrada-devolucao';
import { NUMERO_OCUPADO } from '../../shared/utils/numeracao-inutilizada';
import { devolverNumero } from './entrada-devolucao-emissao';

// ════════════════════════════════════════════════════════════════════
// FISCAL · NF-e de EXPORTAÇÃO — central das notas emitidas (nfes_saida)
// Lista com status/chave + ações (XML, DANFE, reconsulta de status).
// ════════════════════════════════════════════════════════════════════

/** Lista as NF-es de exportação emitidas, com filtros (status / período / busca). */
export async function listNfes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const status = String(req.query.status || '').trim().toUpperCase();
    const operacao = String(req.query.operacao || 'EXPORTACAO').trim().toUpperCase(); // EXPORTACAO | LOCAL | TODAS
    const q = String(req.query.q || '').trim();
    const de = String(req.query.de || '').trim();
    const ate = String(req.query.ate || '').trim();
    const cond: string[] = [];
    if (operacao === 'EXPORTACAO') cond.push(`ns.tipo IN ('EXPORTACAO','ENTRADA_DEV')`);
    if (operacao === 'LOCAL') cond.push(`ns.tipo = 'LOCAL'`);
    const tem = await temDevolucao(db);
    const params: any[] = [];
    if (de) { params.push(de); cond.push(`(ns.criado_em AT TIME ZONE 'America/Sao_Paulo') >= $${params.length}::date`); }
    if (ate) { params.push(ate); cond.push(`(ns.criado_em AT TIME ZONE 'America/Sao_Paulo') < ($${params.length}::date + interval '1 day')`); }
    if (q) { params.push(`%${q}%`); const i = params.length; cond.push(`(p.numero::text ILIKE $${i} OR c.razao_social ILIKE $${i} OR ns.chave_acesso ILIKE $${i} OR ns.numero::text ILIKE $${i})`); }
    // Resumo do topo (11/12/2026): conta por status no recorte de operação/período/busca, SEM o filtro de status,
    // para o selo "Rejeitadas" aparecer mesmo com a lista filtrada em Autorizadas. O filtro de status entra por último.
    const whereBase = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const resumo = (await db.query(`
      SELECT ns.status, COUNT(*) FILTER (WHERE ns.tipo <> 'ENTRADA_DEV' OR ns.status <> 'AUTORIZADA')::int AS n,
             COALESCE(SUM(p.total_nota) FILTER (WHERE ns.tipo <> 'ENTRADA_DEV'), 0) AS valor
      FROM nfes_saida ns
      LEFT JOIN processos p ON p.id = ${processoDaNota('ns', tem)}
      LEFT JOIN clientes c ON c.id = p.cliente_id
      ${whereBase}
      GROUP BY ns.status`, params)).rows;
    if (status && ['AUTORIZADA', 'REJEITADA', 'PROCESSANDO', 'CANCELADA', 'DEVOLVIDA'].includes(status)) { params.push(status); cond.push(`ns.status = $${params.length}`); }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const rows = (await db.query(`
      SELECT ns.id, ns.numero, ns.tipo, ns.status, ns.acbr_status, ns.acbr_id, ns.acbr_environment, ns.chave_acesso, ns.motivo_rejeicao,
             to_char(ns.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') AS emitida_em, ns.criado_em,
             p.id AS processo_id, p.numero AS processo_numero,
             CASE WHEN ns.tipo = 'ENTRADA_DEV' OR ns.status = 'DEVOLVIDA'
                  THEN COALESCE((ns.payload #>> '{infNFe,total,ICMSTot,vNF}')::numeric, p.total_nota)
                  ELSE p.total_nota END AS valor,
             c.razao_social AS dest_nome, c.cidade AS dest_cidade, pa.nome_pt AS dest_pais,
             -- devolução (18/12/2026): a entrada aponta a original e a original mostra a entrada
             ${tem ? `ns.nfe_origem_id,
             (SELECT o.numero FROM nfes_saida o WHERE o.id = ns.nfe_origem_id) AS origem_numero,
             CASE WHEN ns.status = 'DEVOLVIDA' THEN
               (SELECT e.numero FROM nfes_saida e WHERE e.nfe_origem_id = ns.id AND e.status = 'AUTORIZADA' LIMIT 1)
             END AS devolucao_numero`
             : `NULL AS nfe_origem_id, NULL AS origem_numero, NULL AS devolucao_numero`}
      FROM nfes_saida ns
      LEFT JOIN processos p ON p.id = ${processoDaNota('ns', tem)}
      LEFT JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN public.paises pa ON pa.id = c.pais_id
      ${where}
      ORDER BY ns.criado_em DESC`, params)).rows;
    res.json({ success: true, data: rows, resumo });
  } catch (e) { next(e); }
}

async function loadNfe(req: Request): Promise<{ acbr_id: string; amb: Ambiente } | null> {
  const db = req.db!; const { id } = req.params;
  // 21/08/2026 — o filtro `tipo='EXPORTACAO'` saiu daqui. Ele fazia sentido quando a única
  // NF-e da casa era a de exportação; com a DEVOLUÇÃO (tipo 'LOCAL') o efeito virou defeito:
  // carta de correção, cancelamento, XML, PDF e reconsulta TODOS respondiam 404 para a
  // devolução — o operador tinha um documento fiscal real e nenhuma ação possível sobre ele.
  // Este helper resolve "qual documento na ACBr", e isso não depende do tipo. Quem precisa
  // distinguir tipo é a LISTA (que já tem filtro próprio), não as ações.
  const row = (await db.query(`SELECT acbr_id, acbr_environment FROM nfes_saida WHERE id = $1`, [id])).rows[0];
  if (!row?.acbr_id) return null;
  return { acbr_id: row.acbr_id, amb: (row.acbr_environment || 'homologacao') as Ambiente };
}

/** XML da NF-e (download). */
export async function nfeXml(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr (rejeitada/não transmitida).' }); return; }
    const xml = await getNfeXml(n.amb, n.acbr_id);
    res.type('application/xml').send(xml);
  } catch (e) { next(e); }
}

/** DANFE em PDF — nativo da ACBr. Mantido como fallback/download rápido, mas NÃO mostra a
 *  dualidade comercial×tributável (ver nfeDanfeDados abaixo, que é o que o menu Fiscal usa). */
export async function nfePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr (rejeitada/não transmitida).' }); return; }
    const pdf = await getNfePdf(n.amb, n.acbr_id);
    res.type('application/pdf').send(pdf);
  } catch (e) { next(e); }
}

/** GET /api/fiscal/nfe/:id/danfe-dados — dados do DANFE PRÓPRIO, por NF-e (não por processo).
 *
 *  06/10/2026 — João e Amarildo reclamaram: o DANFE impresso pelo menu Fiscal (botão "Imprimir
 *  DANFE" em FiscalNfePage) não mostra as duas unidades (comercial e tributável) nas colunas
 *  UNID/QTDE/VALOR UNITÁRIO — porque aquele botão chama `nfePdf` acima, que é o PDF NATIVO da
 *  ACBr. O DANFE PRÓPRIO com a dualidade (DanfeModal/DanfeFolha, motor DOM→PDF da casa) já
 *  existe e funciona — mas só era alcançável a partir do PROCESSO (`getDanfeDados` em
 *  processos.controller.ts), que exige `processo_id`. O menu Fiscal lista NF-es diretamente,
 *  com `nfe_id` — nunca tinha o processo_id à mão. Esta rota é o mesmo dado, filtrado por
 *  NF-e em vez de processo, para o front plugar o MESMO DanfeModal aqui.
 */
export async function nfeDanfeDados(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const n = (await db.query(
      `SELECT acbr_id, acbr_environment FROM nfes_saida WHERE id = $1 AND status IN ('AUTORIZADA','DEVOLVIDA') AND acbr_id IS NOT NULL`,
      [id])).rows[0];
    if (!n) { res.status(404).json({ success: false, message: 'Esta NF-e não está autorizada (sem XML na ACBr).' }); return; }
    const xml = await getNfeXml((n.acbr_environment || 'homologacao') as Ambiente, n.acbr_id);
    const dados = extrairDanfe(xml);
    // Mesma lógica de logo de processos.controller.ts/getDanfeDados: vem do cadastro do
    // emitente, com fallback de buscar de volta na ACBr na 1ª vez (e gravar) se ainda faltar.
    const cfgEmit = (await db.query(`SELECT logotipo, cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
    let logo: string | null = cfgEmit.logotipo || null;
    if (!logo && cfgEmit.cnpj) {
      try {
        logo = await baixarLogotipo((n.acbr_environment || 'homologacao') as Ambiente, String(cfgEmit.cnpj).replace(/\D/g, ''));
        if (logo) await db.query(`UPDATE config_emitente SET logotipo = $1 WHERE singleton = true`, [logo]);
      } catch { /* sem logo na ACBr: o cabeçalho sai sem marca, e só */ }
    }
    res.json({ success: true, data: { ...dados, logo, ambiente: n.acbr_environment || 'homologacao' } });
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** Reconsulta o status na SEFAZ e atualiza nfes_saida (p/ notas PROCESSANDO). */
export async function reconsultar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr.' }); return; }
    let codigo = 0, motivo = '', chave = '', situacao = '';
    try {
      const cons = await consultarNfe(n.amb, n.acbr_id);
      const au = cons?.autorizacao || {};
      codigo = Number(au.codigo_status || 0); motivo = au.motivo_status || ''; chave = au.chave_acesso || '';
      // `status` da RAIZ = situação ATUAL do documento (registrado|autorizado|rejeitado|cancelado).
      // `autorizacao.*` descreve o evento de AUTORIZAÇÃO e fica cravado em 100 para sempre —
      // inclusive depois de a nota ser cancelada (o bloco vem com tipo_evento:"autorizacao").
      // Ler só o codigo_status RESSUSCITAVA nota cancelada para AUTORIZADA a cada reconsulta.
      // Aconteceu ao vivo em 05/08/2026: uma verificação em lote reverteu 10 notas canceladas.
      situacao = String(cons?.status || '').trim().toLowerCase();
    } catch (e: any) { motivo = e instanceof AcbrError ? e.message : (e?.message || 'Erro na consulta.'); }
    // A situação da RAIZ tem precedência (estado atual); o código só decide o que ela não cobre.
    // `registrado` sem código = ainda aguardando a SEFAZ → NÃO mexe no status (segue PROCESSANDO).
    // Deixar cair num `else` genérico marcaria a nota como REJEITADA por falta de resposta.
    // 19/08/2026 — o estado `erro` da ACBr faltava aqui, e o buraco travou um processo inteiro
    // (17379 da Colorado, com caminhões parados). A transmissão morreu ANTES de a SEFAZ
    // responder — timeout no webservice de autorização —, então o documento ficou `PROCESSANDO`
    // para sempre: nenhum ramo casava, `status` saía null e a linha nunca mudava. Como
    // PROCESSANDO conta como "NF-e ativa", a emissão ficava barrada sem saída pela tela.
    //
    // Por que marcar REJEITADA é seguro: `erro` é TERMINAL na ACBr e significa que o lote não
    // chegou a ser respondido. REJEITADA sai do índice de emissão ativa e libera a reemissão
    // COM O MESMO NÚMERO. Se a SEFAZ tiver autorizado apesar do timeout, a retransmissão volta
    // com 204/539 (duplicidade) e a orientação da tela diz o que fazer — quem deduplica é a
    // SEFAZ. O risco real seria reemitir com número NOVO; isso continua não acontecendo.
    //
    // `registrado` sem código segue intocado: ali a SEFAZ ainda pode responder.
    let status: string | null = null;
    if (situacao === 'cancelado') status = 'CANCELADA';
    else if (situacao === 'rejeitado') status = 'REJEITADA';
    else if (nfeAutorizada(codigo)) status = 'AUTORIZADA';
    else if (codigo === 101 || codigo === 151) status = 'CANCELADA';
    else if (codigo) status = 'REJEITADA';
    else if (situacao === 'erro') status = 'REJEITADA';
    // Entrada de devolução com `erro` e sem código: não se sabe se chegou. Fica PROCESSANDO sem o registro da ACBr,
    // o que libera "Reenviar devolução" (mesmo número e conteúdo; a SEFAZ deduplica).
    if (situacao === 'erro' && !codigo) {
      const presa = await db.query(
        `UPDATE nfes_saida SET acbr_id=NULL, motivo_rejeicao=CASE WHEN motivo_rejeicao LIKE 'Envio sem confirmação%' THEN motivo_rejeicao ELSE $2 END, atualizado_em=now() - interval '2 minutes'
          WHERE id=$1 AND tipo='ENTRADA_DEV' AND status='PROCESSANDO' RETURNING id`, [id, motivo || 'A transmissão falhou na ACBr: use "Reenviar devolução".']);
      if (presa.rows.length) status = null;
    }
    if (status) {
      const antes = (await db.query(`SELECT * FROM nfes_saida WHERE id = $1`, [id])).rows[0];
      status = await aplicarStatusNota(db, id, status, { acbrStatus: codigo, chave, motivo: motivo || null });
      if (antes?.tipo === 'ENTRADA_DEV' && antes.status === 'PROCESSANDO') {
        // Rejeição que não consome o número: ele volta à série, como na emissão. Só na virada de PROCESSANDO.
        if (status === 'REJEITADA' && !NUMERO_OCUPADO.has(codigo)) await devolverNumero(db, Number(antes.numero));
        else if (status === 'PROCESSANDO' && codigo && !nfeAutorizada(codigo)) motivo = `${motivo} (consulte o portal e use "Resolver")`;
      }
    }
    res.json({ success: true, data: { codigo, motivo, chave, situacao, status } });
  } catch (e) { next(e); }
}

/** Carta de Correção eletrônica (CC-e) — Eventos da NF-e. correcao mínimo 15 chars.
 *
 *  A resposta da ACBr era DESCARTADA (`res.json({data: r})` e nada persistido). Sem o id do
 *  evento não há como pedir o DACCe depois — o operador registrava a correção e ficava sem
 *  papel para anexar. Pedido dele na operação real de 05/08/2026: "precisa ser impressa, não
 *  apenas registrada". Agora todo evento vira linha em `nfe_eventos`, com a resposta crua. */
export async function cartaCorrecao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const correcao = String(req.body?.correcao || '').trim();
    if (correcao.length < 15) { res.status(400).json({ success: false, message: 'A correção precisa ter ao menos 15 caracteres.' }); return; }
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr.' }); return; }
    const r: any = await cartaCorrecaoNfe(n.amb, n.acbr_id, correcao);
    const eventoId = extrairEventoId(r);
    // 01/12/2026 — mesma classe de defeito do cancelamento (17707): a ACBr responde 200 mesmo com a CC-e RECUSADA pela
    // SEFAZ, e a tela dizia "registrada". O veredito vem de `vereditoEvento` (um lugar só): aceita 135/136 ou a
    // situação "registrado" sem código (formato das 56 CC-e reais aceitas até hoje).
    const v = vereditoEvento(r);
    const valeu = v.tipo === 'OK';
    // A gravação não pode derrubar a resposta: se valeu, o evento JÁ existe na SEFAZ.
    // Falhar aqui e devolver erro faria o operador reenviar uma CC-e que já valeu.
    // Não aceita vira 'CCE_RECUSADA' (rastro) e NÃO entra na lista de correções imprimíveis.
    let registroId: string | null = null;
    try {
      const ins = await db.query(
        `INSERT INTO nfe_eventos (nfe_saida_id, tipo, acbr_evento_id, sequencia, texto, codigo_status, motivo_status, resposta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [id, valeu ? 'CCE' : 'CCE_RECUSADA', eventoId, Number(r?.sequencia ?? r?.nSeqEvento) || null, correcao,
         v.codigo, valeu ? (r?.motivo_status ?? null) : v.motivo, JSON.stringify(r ?? null)]);
      registroId = ins.rows[0]?.id || null;
    } catch (err) {
      console.error('[cce] resposta da SEFAZ NÃO gravada em nfe_eventos:', err);
    }
    if (!valeu) {
      const indef = v.tipo === 'INDETERMINADO' || v.tipo === 'DUPLICADO';
      res.status(indef ? 409 : 422).json({ success: false, error: indef ? 'CCE_INDETERMINADA' : 'CCE_RECUSADA',
        message: indef
          ? `A SEFAZ não confirmou nem recusou a carta de correção (${descreve(v)}). Ela PODE ter sido registrada: confira nas correções da nota antes de enviar de novo.`
          : `A SEFAZ NÃO registrou a carta de correção (${descreve(v)}). A nota continua SEM essa correção.`,
        data: r });
      return;
    }
    res.json({ success: true, data: { ...r, evento_registro_id: registroId, acbr_evento_id: eventoId, imprimivel: !!eventoId } });
  } catch (e: any) {
    if (e instanceof AcbrError) {
      const rede = e.message.startsWith('[ACBr rede]');
      res.status(400).json({ success: false, message: rede ? `${e.message} A carta PODE ter sido registrada: confira nas correções da nota antes de enviar de novo.` : e.message });
      return;
    }
    next(e);
  }
}

/** Eventos já registrados de uma NF-e (para a tela oferecer a impressão). */
export async function listarEventos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const r = await db.query(
      `SELECT id, tipo, acbr_evento_id, sequencia, texto, codigo_status, motivo_status, criado_em
         FROM nfe_eventos WHERE nfe_saida_id = $1 ORDER BY criado_em DESC`, [id]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/** DACCe em PDF de um evento já registrado. */
export async function eventoPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id, eventoId } = req.params;
    const ev = (await db.query(
      `SELECT acbr_evento_id FROM nfe_eventos WHERE id = $1 AND nfe_saida_id = $2`, [eventoId, id])).rows[0];
    if (!ev) { res.status(404).json({ success: false, message: 'Evento não encontrado.' }); return; }
    if (!ev.acbr_evento_id) {
      res.status(409).json({ success: false, message: 'Evento registrado sem identificador da ACBr — impressão indisponível. Reenvie a carta de correção.' });
      return;
    }
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr.' }); return; }
    const pdf = await getEventoPdf(n.amb, ev.acbr_evento_id);
    res.type('application/pdf').send(pdf);
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** 04/12/2026 — sinais para o ALERTA da tela de cancelamento (só avisa, nunca bloqueia): idade da
 *  nota e documentos de transporte/despacho que a usam, indício de que o fato gerador já ocorreu
 *  (multas da LC 214/2025, art. 341-G, XVII). Somente leitura. */
export async function sinaisCancelamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const nfe = (await db.query(
      `SELECT chave_acesso, floor(extract(epoch FROM now() - criado_em) / 3600)::int AS horas FROM nfes_saida WHERE id = $1`, [id])).rows[0];
    if (!nfe) { res.status(404).json({ success: false, message: 'NF-e não encontrada.' }); return; }
    const vinculos = await vinculosDaNota(db, id, nfe.chave_acesso);
    res.json({ success: true, data: { horas: nfe.horas, vinculos } });
  } catch (e) { next(e); }
}

/** 155 = cancelamento homologado FORA do prazo (além de 135/136, que o veredito já aceita). */
const CANCELAMENTO_EXTRA_OK = [155];

/** Cancelamento da NF-e — justificativa mínimo 15 chars.
 *
 *  01/12/2026 — DEFEITO REAL (Colorado, NF-e 17707): a ACBr responde HTTP 200 mesmo quando a
 *  SEFAZ RECUSA o evento (ex.: 501 "prazo de cancelamento superior ao previsto"); a recusa vem
 *  DENTRO da resposta. O código antigo gravava CANCELADA só porque a chamada não deu erro, e não
 *  guardava o evento — a nota seguia AUTORIZADA na SEFAZ e "cancelada" aqui. Agora: a resposta
 *  vira linha em `nfe_eventos` SEMPRE; o status só muda se a SEFAZ registrou o cancelamento.
 *  Três saídas (veredito-evento.ts): aceito / recusado / INDETERMINADO — e no INDETERMINADO e na duplicidade de
 *  evento (573: o 1º envio pode ter valido e a resposta se perdido) decide a CONSULTA, não o palpite. */
export async function cancelar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const justificativa = String(req.body?.justificativa || '').trim();
    if (justificativa.length < 15) { res.status(400).json({ success: false, message: 'A justificativa precisa ter ao menos 15 caracteres.' }); return; }
    const n = await loadNfe(req);
    if (!n) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr.' }); return; }
    const alvo = (await db.query(`SELECT tipo FROM nfes_saida WHERE id = $1`, [id])).rows[0];
    if (alvo?.tipo === 'ENTRADA_DEV' && !['gerencia', 'master'].includes(String(req.user?.role))) {
      res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Só gerência ou master cancela uma entrada de devolução.' }); return;
    }
    const impedimento = await motivoParaNaoCancelar(db, id);
    if (impedimento) { res.status(409).json({ success: false, error: 'CANCELAMENTO_INCOMPATIVEL', message: impedimento }); return; }
    const trava = await travarOriginalParaCancelar(db, id);
    if (trava.recusa) { res.status(409).json({ success: false, error: 'CANCELAMENTO_INCOMPATIVEL', message: trava.recusa }); return; }
    const r: any = await cancelarNfe(n.amb, n.acbr_id, justificativa);
    let v = vereditoEvento(r, CANCELAMENTO_EXTRA_OK);
    let consulta: any = null;
    if (v.tipo === 'DUPLICADO' || v.tipo === 'INDETERMINADO') {
      // Quem manda é a situação ATUAL da nota (raiz `status`), nunca `autorizacao.codigo_status` (congelado em 100).
      try { consulta = await consultarNfe(n.amb, n.acbr_id); } catch { /* sem consulta: segue indeterminado */ }
      if (String(consulta?.status || '').trim().toLowerCase() === 'cancelado') v = { tipo: 'OK', codigo: v.codigo };
    }
    const valeu = v.tipo === 'OK';

    // O rastro não pode derrubar a resposta (se valeu, o evento JÁ existe na SEFAZ).
    try {
      await db.query(
        `INSERT INTO nfe_eventos (nfe_saida_id, tipo, acbr_evento_id, texto, codigo_status, motivo_status, resposta)
         VALUES ($1,'CANCELAMENTO',$2,$3,$4,$5,$6)`,
        [id, extrairEventoId(r), justificativa, v.codigo, valeu ? (r?.motivo_status ?? null) : (v as any).motivo ?? null, JSON.stringify(consulta ? { evento: r, consulta_situacao: consulta?.status } : (r ?? null))]);
    } catch (err) {
      console.error('[cancelamento] resposta da SEFAZ NÃO gravada em nfe_eventos:', err);
    }

    if (!valeu) {
      const indef = v.tipo === 'INDETERMINADO' || v.tipo === 'DUPLICADO';
      if (!indef) await trava.desfazer();   // recusa definitiva: a entrada segue valendo
      res.status(indef ? 409 : 422).json({ success: false, error: indef ? 'CANCELAMENTO_INDETERMINADO' : 'CANCELAMENTO_RECUSADO',
        message: trava.pendente && !indef
          ? `Este pedido não foi aceito (${descreve(v)}), mas há um anterior sem resposta: consulte a nota no portal e use "Resolver".`
          : indef
          ? `A SEFAZ não confirmou nem recusou o cancelamento (${descreve(v)}). A nota foi mantida como está: use "Reconsultar" para ver a situação real antes de tentar de novo.`
          : `A SEFAZ NÃO cancelou a nota (${descreve(v)}). Ela continua AUTORIZADA. `
            + (v.codigo === 501 ? 'O prazo de cancelamento já passou: fale com o contador sobre o caminho fiscal (cancelamento extemporâneo junto à SEFAZ ou nota de entrada).' : ''),
        data: r });
      return;
    }
    await aplicarStatusNota(db, id, 'CANCELADA', { motivo: justificativa });
    res.json({ success: true, data: r });
  } catch (e: any) {
    if (e instanceof AcbrError) {
      const rede = e.message.startsWith('[ACBr rede]');
      res.status(400).json({ success: false, message: rede ? `${e.message} O cancelamento PODE ter sido registrado: use "Reconsultar" para ver a situação real antes de repetir.` : e.message });
      return;
    }
    next(e);
  }
}
