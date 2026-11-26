/**
 * Credencial do Portal Único para a DU-E — CHAVE DE ACESSO (Client-Id + Client-Secret).
 *
 * 24/11/2026 — o perfil IMPEXP (quem registra DU-E) só aceita e-CPF; o mTLS com o e-CNPJ do tenant
 * dá PLAT-ER2008. A saída sem guardar certificado de pessoa no servidor é a chave de acesso que o
 * PRÓPRIO responsável legal gera no Portal (Perfil do Usuário → Chaves de acesso, perfil IMPEXP).
 * Quem usa a chave age COMO o dono dela: a DU-E sai em nome desse CPF.
 *
 * 🔴 REGRAS DO SEGREDO (pedido explícito do dono: "cuidado com a credencial"):
 *   · entra UMA vez, digitado pelo usuário master, e é gravado CIFRADO (encryptSecret, AES-256-GCM);
 *   · NUNCA volta em resposta de API — a tela só vê "configurada", Client-Id mascarado, CPF e validade;
 *   · NUNCA vai para log nem para mensagem de erro; só `montarCtx` decifra, na hora de autenticar;
 *   · as consultas de config da DU-E listam colunas (CFG_DUE_COLS) — `SELECT *` traria o cifrado
 *     junto para objetos que podem acabar num log de erro (achado do DBA na migration).
 *
 * As colunas `chave_*` vêm de db/due_chave_acesso_2026-11-24.sql. Tenant ainda sem a migration
 * responde 42703 (coluna inexistente) → tratado como "sem chave", para a tela da DU-E não quebrar
 * enquanto a propagação não acontece.
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';
import { encryptSecret, decryptSecret } from '../../shared/utils/crypto';
import { autenticar, invalidarSessoesDoCnpj, chaveDaCredencial, SiscomexError, AmbienteDue, ChaveAcesso } from './siscomex.client';

/** Colunas NÃO secretas do singleton config_due — use no lugar de `SELECT *`. */
export const CFG_DUE_COLS = `id, singleton, ambiente, registro_habilitado, role_type, urf_despacho, recinto_despacho,
  tipo_recinto_despacho, urf_embarque, recinto_embarque, tipo_recinto_embarque, forma_exportacao,
  via_transporte_especial, criado_em, atualizado_em`;

const soDigitos = (s: string) => String(s || '').replace(/\D/g, '');
/** Cada ambiente do Portal tem cadastro de chaves PRÓPRIO (24/11/2026: a chave de produção dá
 *  PLAT-ER8007 na validação). Produção usa as colunas `chave_*`; validação, `chave_val_*`
 *  (db/due_chave_acesso_validacao_2026-11-24.sql). O nome da coluna sai de um mapa fixo — nunca
 *  de texto do usuário. */
const PREFIXO: Record<AmbienteDue, string> = { producao: 'chave_', validacao: 'chave_val_' };
const ambienteDe = (v: unknown): AmbienteDue => (String(v) === 'producao' ? 'producao' : 'validacao');
const colunaInexistente = (e: any) => e?.code === '42703';

/** Estado público da credencial (sem segredo). */
export interface ChaveStatus {
  configurada: boolean;
  client_id_mascarado: string | null;
  cpf_titular: string | null;
  expira_em: string | null;
  atualizada_em: string | null;
  dias_para_expirar: number | null;
  migracao_pendente?: boolean;
}

function mascarar(id: string): string {
  if (!id) return '';
  return id.length <= 8 ? '••••' : `${id.slice(0, 4)}••••${id.slice(-4)}`;
}

async function statusDoAmbiente(db: TenantDB, amb: AmbienteDue): Promise<ChaveStatus> {
  const p = PREFIXO[amb];
  try {
    const r = (await db.query(`
      SELECT ${p}client_id AS client_id, (${p}secret_cifrado IS NOT NULL) AS tem_segredo, ${p}cpf_titular AS cpf,
             to_char(${p}expira_em, 'YYYY-MM-DD') AS expira_em, ${p}atualizada_em AS atualizada_em,
             (${p}expira_em - CURRENT_DATE) AS dias
        FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    const ok = !!(r?.client_id && r?.tem_segredo);
    return {
      configurada: ok,
      client_id_mascarado: ok ? mascarar(r.client_id) : null,
      cpf_titular: r?.cpf ?? null,
      expira_em: r?.expira_em ?? null,
      atualizada_em: r?.atualizada_em ? new Date(r.atualizada_em).toISOString() : null,
      dias_para_expirar: r?.dias == null ? null : Number(r.dias),
    };
  } catch (e) {
    if (colunaInexistente(e)) {
      return { configurada: false, client_id_mascarado: null, cpf_titular: null, expira_em: null, atualizada_em: null, dias_para_expirar: null, migracao_pendente: true };
    }
    throw e;
  }
}

/** Status público das duas chaves (produção e validação) — nunca o segredo. */
export async function statusChave(db: TenantDB): Promise<{ producao: ChaveStatus; validacao: ChaveStatus }> {
  return { producao: await statusDoAmbiente(db, 'producao'), validacao: await statusDoAmbiente(db, 'validacao') };
}

/** Decifra a chave — SÓ para montar o contexto de autenticação. Devolve null se não houver. */
/** QUEM autentica no Portal por esta empresa, neste ambiente — a mesma identidade que o cliente usa
 *  para sessão/trava/limite (`chaveDaCredencial`). Lê só o Client-Id: NÃO decifra o segredo.
 *  Usado pelo cron para contar o limite de acessos por PESSOA, não por empresa (plano DU-E, 2.3). */
export async function identidadeDaCredencial(db: TenantDB, ambiente: AmbienteDue): Promise<string> {
  const p = PREFIXO[ambiente];
  let clientId: string | null = null;
  try {
    clientId = (await db.query(`SELECT ${p}client_id AS client_id FROM config_due WHERE singleton = true LIMIT 1`)).rows[0]?.client_id || null;
  } catch (e) { if (!colunaInexistente(e)) throw e; }
  return chaveDaCredencial({ cnpj: await cnpjDoTenant(db), ambiente, chave: clientId ? { clientId, clientSecret: '' } : undefined });
}

export async function carregarChave(db: TenantDB, ambiente: AmbienteDue): Promise<ChaveAcesso | null> {
  const p = PREFIXO[ambiente];
  try {
    const r = (await db.query(`SELECT ${p}client_id AS client_id, ${p}secret_cifrado AS secret FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    if (!r?.client_id || !r?.secret) return null;
    return { clientId: r.client_id, clientSecret: decryptSecret(r.secret) };
  } catch (e) {
    if (colunaInexistente(e)) return null;
    throw e;
  }
}

async function cnpjDoTenant(db: TenantDB): Promise<string> {
  const r = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
  return soDigitos(r?.cnpj || '');
}

/** PUT /api/due/config/chave — grava a chave (só master, na rota). Corpo:
 *  { client_id, client_secret, cpf_titular, expira_em (YYYY-MM-DD) }. Resposta: só o status público. */
export async function salvarChave(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    const clientId = String(b.client_id ?? '').trim();
    const segredo = String(b.client_secret ?? '').trim();
    const cpf = soDigitos(b.cpf_titular);
    const expira = String(b.expira_em ?? '').trim();
    const amb = ambienteDe(b.ambiente);
    const p = PREFIXO[amb];
    const erros: string[] = [];
    if (!['producao', 'validacao'].includes(String(b.ambiente))) erros.push('Informe o ambiente da chave (produção ou validação).');
    if (!clientId || clientId.length > 200) erros.push('Client-Id obrigatório (até 200 caracteres).');
    if (!segredo || segredo.length > 500) erros.push('Client-Secret obrigatório.');
    if (cpf.length !== 11) erros.push('CPF do titular da chave deve ter 11 dígitos.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expira)) erros.push('Validade da chave obrigatória (a data que o Portal mostrou).');
    if (erros.length) { res.status(400).json({ success: false, message: erros.join(' ') }); return; }

    await req.db!.query(`
      UPDATE config_due SET ${p}client_id = $1, ${p}secret_cifrado = $2, ${p}cpf_titular = $3,
             ${p}expira_em = $4::date, ${p}atualizada_em = now(), atualizado_em = now()
       WHERE singleton = true`, [clientId, encryptSecret(segredo), cpf, expira]);
    invalidarSessoesDoCnpj(await cnpjDoTenant(req.db!)); // nunca reaproveitar sessão da credencial anterior
    res.json({ success: true, data: await statusChave(req.db!) });
  } catch (e) {
    if (colunaInexistente(e)) {
      res.status(409).json({ success: false, message: 'Banco desta empresa ainda sem as colunas da chave de acesso deste ambiente (migration pendente). Avise o suporte SoftHam.' });
      return;
    }
    next(e);
  }
}

/** DELETE /api/due/config/chave — apaga a credencial do AduanExp (só master). Lembrar o usuário de
 *  revogar também no Portal: apagar aqui não invalida a chave lá. */
export async function apagarChave(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!['producao', 'validacao'].includes(String(req.query.ambiente))) {
      res.status(400).json({ success: false, message: 'Informe ?ambiente=producao ou ?ambiente=validacao.' }); return;
    }
    const p = PREFIXO[ambienteDe(req.query.ambiente)];
    await req.db!.query(`
      UPDATE config_due SET ${p}client_id = NULL, ${p}secret_cifrado = NULL, ${p}cpf_titular = NULL,
             ${p}expira_em = NULL, ${p}atualizada_em = now(), atualizado_em = now()
       WHERE singleton = true`);
    invalidarSessoesDoCnpj(await cnpjDoTenant(req.db!));
    res.json({ success: true, data: await statusChave(req.db!) });
  } catch (e) {
    if (colunaInexistente(e)) { res.json({ success: true, data: await statusChave(req.db!) }); return; }
    next(e);
  }
}

/** POST /api/due/config/testar — autentica no Portal com a chave e NÃO faz mais nada (nenhuma DU-E
 *  é lida ou gravada). Body opcional { ambiente: 'validacao'|'producao' } — default o da config.
 *  Respeita o intervalo de 60 s entre autenticações exigido pelo Portal. */
export async function testarChave(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const cfg = (await db.query(`SELECT ambiente, role_type FROM config_due WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const ambiente = ambienteDe(req.body?.ambiente || cfg.ambiente || 'validacao');
    const chave = await carregarChave(db, ambiente);
    if (!chave) { res.status(400).json({ success: false, message: `Nenhuma chave de acesso cadastrada para ${ambiente === 'producao' ? 'produção' : 'validação'}.` }); return; }
    const cnpj = await cnpjDoTenant(db);
    try {
      await autenticar({ cnpj, ambiente, chave, roleType: cfg.role_type || 'IMPEXP' });
      res.json({ success: true, data: { ambiente, autenticado: true, mensagem: `Conectado ao Portal Único (${ambiente === 'producao' ? 'produção' : 'validação'}) com a chave de acesso.` } });
    } catch (e: any) {
      // A mensagem do Portal não contém o segredo (só código/descrição do erro); o corpo bruto não sai.
      const status = e instanceof SiscomexError && e.status === 429 ? 429 : 422;
      res.status(status).json({ success: false, data: { ambiente, autenticado: false }, message: String(e?.message || 'Falha ao autenticar.') });
    }
  } catch (e) { next(e); }
}
