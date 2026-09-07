/**
 * Serviço de e-mail (SMTP próprio, via nodemailer). Config por tenant em config_email.
 * Baseado na implementação validada do RepOne (skill: padrão RepOne).
 * Futuro: central de e-mails (IMAP) reaproveita esta config (campos imap_ / central_ativo).
 */
import nodemailer from 'nodemailer';

export interface EmailConfig {
  smtp_host?: string | null;
  smtp_porta?: number | string | null;
  smtp_usuario?: string | null;
  smtp_senha?: string | null;
  smtp_remetente?: string | null;
  smtp_remetente_nome?: string | null;
  smtp_tls?: boolean | null;
  smtp_ssl?: boolean | null;
  email_copia?: string | null;
}

export interface EmailAttachment { filename: string; content: Buffer | string; contentType?: string }

export function createTransporter(c: EmailConfig) {
  const port = parseInt(String(c.smtp_porta)) || 587;
  const secure = port === 465 || c.smtp_ssl === true;          // 465 = SSL
  return nodemailer.createTransport({
    host: (c.smtp_host || '').trim(),
    port,
    secure,
    auth: { user: (c.smtp_usuario || c.smtp_remetente || '').trim(), pass: (c.smtp_senha || '').trim() },
    requireTLS: c.smtp_tls === true,
    tls: { rejectUnauthorized: false, minVersion: 'TLSv1' as any },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  } as any);
}

/** Testa a conexão SMTP (verify) com timeout. Lança Error em caso de falha. */
export async function verificar(c: EmailConfig): Promise<void> {
  if (!c.smtp_host || !c.smtp_remetente) throw Object.assign(new Error('Servidor e e-mail de envio são obrigatórios.'), { code: 'EMISSING' });
  const t = createTransporter(c);
  const verify = t.verify();
  const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error('Timeout na conexão SMTP (15s)'), { code: 'ETIMEDOUT' })), 15000));
  await Promise.race([verify, timeout]);
}

/** Mensagem amigável a partir do erro do nodemailer. */
export function erroAmigavel(e: any): string {
  if (e?.code === 'EAUTH') return 'Erro de autenticação: usuário ou senha incorretos (use senha de app se for Gmail/Office365).';
  if (['ESOCKET', 'ETIMEDOUT'].includes(e?.code) || /timeout/i.test(e?.message || '')) return 'Servidor inacessível ou tempo esgotado. Confira endereço, porta e SSL/TLS.';
  if (/ECONNREFUSED/.test(e?.message || '')) return 'Conexão recusada — verifique a porta.';
  return `Falha na conexão: ${e?.message || 'erro desconhecido'}`;
}

export async function enviar(c: EmailConfig, opts: { to: string; cc?: string; subject: string; text: string; html?: string; attachments?: EmailAttachment[] }) {
  const t = createTransporter(c);
  const from = c.smtp_remetente_nome ? `"${c.smtp_remetente_nome}" <${c.smtp_remetente}>` : String(c.smtp_remetente || '');
  const cc = [opts.cc, c.email_copia].filter(Boolean).join(', ');
  return t.sendMail({
    from, to: opts.to, ...(cc ? { cc } : {}),
    subject: opts.subject, text: opts.text, ...(opts.html ? { html: opts.html } : {}),
    attachments: (opts.attachments || []).map((a) => ({
      filename: a.filename,
      content: Buffer.isBuffer(a.content) ? a.content : Buffer.from(a.content, 'base64'),
      contentType: a.contentType || 'application/octet-stream',
    })),
  });
}
