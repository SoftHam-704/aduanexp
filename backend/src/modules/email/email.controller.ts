import { Request, Response, NextFunction } from 'express';
import { verificar, erroAmigavel, enviar, type EmailConfig } from './email.service';
import { testarImap, listarEntrada, lerMensagem, erroImap } from './email-imap.service';
import { getNfeXml, getNfePdf, type Ambiente } from '../../services/acbr.service';

const COLS = [
  'smtp_host', 'smtp_porta', 'smtp_usuario', 'smtp_senha', 'smtp_remetente', 'smtp_remetente_nome',
  'smtp_tls', 'smtp_ssl', 'email_copia', 'imap_host', 'imap_porta', 'imap_ssl', 'central_ativo', 'ativo',
];
const norm = (v: any) => (v === '' ? null : v);

/** GET /api/email/config — config SMTP/IMAP do tenant (singleton). */
export async function getConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`);
    res.json({ success: true, data: r.rows[0] || null });
  } catch (e) { next(e); }
}

/** PUT /api/email/config — grava a config (singleton). */
export async function saveConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const body = req.body || {};
    const cols = COLS.filter((k) => body[k] !== undefined);
    if (cols.length) {
      const set = cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
      await db.query(`UPDATE config_email SET ${set}, atualizado_em = now() WHERE singleton = true`, cols.map((k) => norm(body[k])));
    }
    const r = await db.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`);
    res.json({ success: true, data: r.rows[0] || null });
  } catch (e) { next(e); }
}

/** POST /api/email/test — testa a conexão SMTP com os dados do formulário (sem salvar). */
export async function testConnection(req: Request, res: Response): Promise<void> {
  const cfg = req.body as EmailConfig;
  try {
    await verificar(cfg);
    res.json({ success: true, message: 'Conexão SMTP estabelecida com sucesso! Credenciais aceitas.' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: erroAmigavel(e), code: e?.code || 'UNKNOWN' });
  }
}

/** POST /api/email/nfe/:id — envia a NF-e (PDF + XML) por e-mail. body: { to, mensagem? } */
export async function enviarNfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const to = String(req.body?.to || '').trim();
    if (!/.+@.+\..+/.test(to)) { res.status(400).json({ success: false, message: 'Informe um e-mail de destinatário válido.' }); return; }
    const cfg = (await db.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`)).rows[0];
    if (!cfg?.smtp_host || !cfg?.smtp_remetente) { res.status(400).json({ success: false, message: 'Configure o e-mail (SMTP) em Configurações antes de enviar.' }); return; }
    const n = (await db.query(`SELECT acbr_id, acbr_environment, numero, chave_acesso, status, tipo FROM nfes_saida WHERE id = $1`, [id])).rows[0];
    if (!n?.acbr_id) { res.status(404).json({ success: false, message: 'NF-e sem registro na ACBr (rejeitada/não transmitida).' }); return; }
    const amb = (n.acbr_environment || 'homologacao') as Ambiente;
    const anexos: { filename: string; content: Buffer | string; contentType?: string }[] = [];
    try { anexos.push({ filename: `NFe-${n.numero}.pdf`, content: await getNfePdf(amb, n.acbr_id), contentType: 'application/pdf' }); } catch { /* DANFE pode faltar se não autorizada */ }
    try { anexos.push({ filename: `NFe-${n.numero}.xml`, content: Buffer.from(await getNfeXml(amb, n.acbr_id), 'utf-8'), contentType: 'application/xml' }); } catch { /* idem */ }
    if (!anexos.length) { res.status(400).json({ success: false, message: 'NF-e ainda não tem PDF/XML disponíveis na ACBr.' }); return; }
    const msg = String(req.body?.mensagem || '').trim();
    const nomeDoc = n.tipo === 'ENTRADA_DEV' ? 'NF-e de entrada (devolução de exportação)' : 'NF-e de exportação';
    const assunto = `${n.tipo === 'ENTRADA_DEV' ? 'NF-e de Entrada (Devolução)' : 'NF-e de Exportação'} nº ${n.numero}${n.chave_acesso ? ` · ${n.chave_acesso}` : ''}`;
    const corpo = msg || `Segue em anexo a ${nomeDoc} nº ${n.numero} (PDF/DANFE e XML).${n.chave_acesso ? `\nChave de acesso: ${n.chave_acesso}` : ''}`;
    const nomes = anexos.map((a) => a.filename);
    try {
      const info: any = await enviar(cfg, { to, subject: assunto, text: corpo, attachments: anexos });
      await db.query(`INSERT INTO emails_enviados (nfe_saida_id, destinatario, assunto, corpo, anexos, message_id, status) VALUES ($1,$2,$3,$4,$5,$6,'ENVIADO')`,
        [id, to, assunto, corpo, JSON.stringify(nomes), info?.messageId || null]);
      res.json({ success: true, message: `NF-e enviada para ${to}.` });
    } catch (sendErr: any) {
      await db.query(`INSERT INTO emails_enviados (nfe_saida_id, destinatario, assunto, corpo, anexos, status, erro) VALUES ($1,$2,$3,$4,$5,'ERRO',$6)`,
        [id, to, assunto, corpo, JSON.stringify(nomes), erroAmigavel(sendErr)]).catch(() => {});
      throw sendErr;
    }
  } catch (e: any) {
    res.status(500).json({ success: false, message: erroAmigavel(e) });
  }
}

/** GET /api/email/enviados — outbox (histórico de e-mails enviados). */
export async function listarEnviados(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT e.id, e.destinatario, e.cc, e.assunto, e.anexos, e.status, e.erro,
             to_char(e.criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') AS enviado_em, e.criado_em, ns.numero AS nfe_numero
      FROM emails_enviados e LEFT JOIN nfes_saida ns ON ns.id = e.nfe_saida_id
      ORDER BY e.criado_em DESC LIMIT 200`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** POST /api/email/imap/test — testa conexão IMAP com os dados do formulário. */
export async function testImap(req: Request, res: Response): Promise<void> {
  try { await testarImap(req.body); res.json({ success: true, message: 'Conexão IMAP estabelecida com sucesso!' }); }
  catch (e: any) { res.status(400).json({ success: false, message: erroImap(e) }); }
}

/** GET /api/email/inbox — caixa de entrada (IMAP). */
export async function inbox(req: Request, res: Response): Promise<void> {
  try {
    const cfg = (await req.db!.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const msgs = await listarEntrada(cfg, Math.min(60, Number(req.query.limit) || 30));
    res.json({ success: true, data: msgs });
  } catch (e: any) { res.status(400).json({ success: false, message: erroImap(e) }); }
}

/** GET /api/email/inbox/:uid — lê uma mensagem (IMAP). */
export async function inboxMessage(req: Request, res: Response): Promise<void> {
  try {
    const cfg = (await req.db!.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const m = await lerMensagem(cfg, req.params.uid);
    if (!m) { res.status(404).json({ success: false, message: 'Mensagem não encontrada.' }); return; }
    res.json({ success: true, data: m });
  } catch (e: any) { res.status(400).json({ success: false, message: erroImap(e) }); }
}
