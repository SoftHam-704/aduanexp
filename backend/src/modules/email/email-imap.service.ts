/**
 * IMAP (recebimento) para a Central de E-mails. Usa ImapFlow + mailparser.
 * Config vem de config_email (imap_* com fallback ao smtp_host/usuario/senha).
 * Baseado no email-central do RepOne.
 */
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

export interface ImapConfig {
  imap_host?: string | null; imap_porta?: number | string | null; imap_ssl?: boolean | null;
  smtp_host?: string | null; smtp_usuario?: string | null; smtp_remetente?: string | null; smtp_senha?: string | null;
}

function clientCfg(c: ImapConfig) {
  const host = (c.imap_host || c.smtp_host || '').trim();
  const port = parseInt(String(c.imap_porta)) || 993;
  const secure = c.imap_ssl !== false;
  const user = (c.smtp_usuario || c.smtp_remetente || '').trim();
  const pass = (c.smtp_senha || '').trim();
  if (!host) throw Object.assign(new Error('Servidor IMAP não configurado (Configurações → E-mail).'), { code: 'ENOIMAP' });
  return { host, port, secure, auth: { user, pass }, logger: false, tls: { rejectUnauthorized: false }, connectionTimeout: 12000 } as any;
}

export function erroImap(e: any): string {
  if (e?.code === 'ENOIMAP') return e.message;
  if (e?.authenticationFailed || /AUTHENTICATIONFAILED|invalid credentials/i.test(e?.message || '')) return 'Autenticação IMAP falhou: usuário/senha (use senha de app).';
  if (/timeout|ETIMEDOUT|ENOTFOUND|ECONNREFUSED/i.test(e?.message || '')) return 'Servidor IMAP inacessível — confira host/porta/SSL.';
  return `Falha IMAP: ${e?.message || 'erro desconhecido'}`;
}

export async function testarImap(c: ImapConfig): Promise<void> {
  const client = new ImapFlow(clientCfg(c));
  try { await client.connect(); } finally { try { await client.logout(); } catch { /* */ } }
}

export async function listarEntrada(c: ImapConfig, limit = 30): Promise<any[]> {
  const client = new ImapFlow(clientCfg(c));
  const out: any[] = [];
  await client.connect();
  const lock = await client.getMailboxLock('INBOX');
  try {
    const total = (client.mailbox as any)?.exists || 0;
    if (total > 0) {
      const start = Math.max(1, total - limit + 1);
      for await (const m of client.fetch(`${start}:*`, { envelope: true, flags: true, uid: true })) {
        const f = m.envelope?.from?.[0];
        out.push({
          uid: m.uid,
          from: f ? { nome: f.name || '', email: f.address || '' } : null,
          assunto: m.envelope?.subject || '(sem assunto)',
          data: m.envelope?.date || null,
          lido: m.flags?.has('\\Seen') || false,
        });
      }
    }
  } finally { lock.release(); await client.logout(); }
  return out.reverse(); // mais recentes primeiro
}

export async function lerMensagem(c: ImapConfig, uid: string): Promise<any | null> {
  const client = new ImapFlow(clientCfg(c));
  await client.connect();
  const lock = await client.getMailboxLock('INBOX');
  try {
    const msg = await client.fetchOne(String(uid), { source: true }, { uid: true } as any);
    if (!msg || !(msg as any).source) return null;
    const p = await simpleParser((msg as any).source);
    try { await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true } as any); } catch { /* */ }
    return {
      from: p.from?.text || '', to: (p.to as any)?.text || '', assunto: p.subject || '', data: p.date || null,
      texto: p.text || '', html: (p.html as string) || null,
      anexos: (p.attachments || []).map((a) => ({ filename: a.filename, size: a.size, contentType: a.contentType })),
    };
  } finally { lock.release(); await client.logout(); }
}
