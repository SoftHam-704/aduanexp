/**
 * Chaves de acesso do Portal Único com perfil TRANSPORT — uma por TRANSPORTADORA e ambiente
 * (`transportadora_chaves_portal`, db/cct_manifestacao_tenant.sql). Quem manifesta a carga no CCT é o
 * transportador; a chave é gerada pelo representante dele (e-CPF) no Portal → Perfil → Chaves de acesso.
 * Provada em 26/11/2026 (docs/due/CCT_MANIFESTACAO_2026-11-26.md).
 *
 * 🔴 MESMAS REGRAS DO SEGREDO DA DU-E (due-credencial.ts):
 *   · entra uma vez (só master), gravado CIFRADO (encryptSecret, AES-256-GCM);
 *   · NUNCA volta em resposta de API — a tela vê "configurada", Client-Id mascarado, CPF e validade;
 *   · NUNCA vai para log nem para mensagem de erro; só `carregarChaveTransportadora` decifra;
 *   · NUNCA se mistura com a chave da DU-E (perfil IMPEXP, do exportador) — tabelas diferentes.
 */
import { Request, Response, NextFunction } from 'express';
import { TenantDB } from '../../config/database';
import { encryptSecret, decryptSecret } from '../../shared/utils/crypto';
import { autenticar, invalidarSessoesDoCnpj, SiscomexError, AmbienteDue, ChaveAcesso } from '../due/siscomex.client';

export const ROLE_TRANSPORT = 'TRANSPORT';
const soDigitos = (s: unknown) => String(s ?? '').replace(/\D/g, '');
const ambienteValido = (v: unknown): v is AmbienteDue => v === 'producao' || v === 'validacao';
const tabelaInexistente = (e: any) => e?.code === '42P01';

function mascarar(id: string): string {
  if (!id) return '';
  return id.length <= 8 ? '••••' : `${id.slice(0, 4)}••••${id.slice(-4)}`;
}

export interface ChaveTransportadoraStatus {
  configurada: boolean;
  client_id_mascarado: string | null;
  cpf_titular: string | null;
  expira_em: string | null;
  dias_para_expirar: number | null;
  atualizada_em: string | null;
}
const VAZIA: ChaveTransportadoraStatus = { configurada: false, client_id_mascarado: null, cpf_titular: null, expira_em: null, dias_para_expirar: null, atualizada_em: null };

/** Lista as transportadoras ativas com o status (sem segredo) das chaves de produção e validação. */
export async function listarChaves(db: TenantDB): Promise<any[]> {
  const transp = (await db.query(`SELECT id, nome, cnpj FROM transportadoras WHERE ativo IS NOT FALSE ORDER BY nome`)).rows;
  let chaves: any[] = [];
  try {
    chaves = (await db.query(`
      SELECT transportadora_id, ambiente, client_id, cpf_titular, to_char(expira_em, 'YYYY-MM-DD') AS expira_em,
             (expira_em - CURRENT_DATE) AS dias, atualizada_em
        FROM transportadora_chaves_portal`)).rows;
  } catch (e) { if (!tabelaInexistente(e)) throw e; }
  return transp.map((t: any) => {
    const st = (amb: AmbienteDue): ChaveTransportadoraStatus => {
      const k = chaves.find((c) => c.transportadora_id === t.id && c.ambiente === amb);
      return k ? {
        configurada: true, client_id_mascarado: mascarar(k.client_id), cpf_titular: k.cpf_titular, expira_em: k.expira_em,
        dias_para_expirar: k.dias == null ? null : Number(k.dias), atualizada_em: k.atualizada_em ? new Date(k.atualizada_em).toISOString() : null,
      } : VAZIA;
    };
    return { transportadora_id: t.id, nome: t.nome, cnpj: t.cnpj, producao: st('producao'), validacao: st('validacao') };
  });
}

/** Decifra a chave — SÓ para autenticar. null se não houver. */
export async function carregarChaveTransportadora(db: TenantDB, transportadoraId: string, ambiente: AmbienteDue):
  Promise<{ chave: ChaveAcesso; cpfTitular: string; cnpj: string } | null> {
  try {
    const r = (await db.query(`
      SELECT k.client_id, k.secret_cifrado, k.cpf_titular, t.cnpj
        FROM transportadora_chaves_portal k JOIN transportadoras t ON t.id = k.transportadora_id
       WHERE k.transportadora_id = $1 AND k.ambiente = $2`, [transportadoraId, ambiente])).rows[0];
    if (!r?.client_id || !r?.secret_cifrado) return null;
    return { chave: { clientId: r.client_id, clientSecret: decryptSecret(r.secret_cifrado) }, cpfTitular: r.cpf_titular, cnpj: soDigitos(r.cnpj) };
  } catch (e) {
    if (tabelaInexistente(e)) return null;
    throw e;
  }
}

/** PUT /api/cct/chaves — { transportadora_id, ambiente, client_id, client_secret, cpf_titular, expira_em }. */
export async function salvarChaveTransportadora(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    const transportadoraId = String(b.transportadora_id ?? '').trim();
    const clientId = String(b.client_id ?? '').trim();
    const segredo = String(b.client_secret ?? '').trim();
    const cpf = soDigitos(b.cpf_titular);
    const expira = String(b.expira_em ?? '').trim();
    const erros: string[] = [];
    if (!/^[0-9a-f-]{36}$/i.test(transportadoraId)) erros.push('Escolha a transportadora.');
    if (!ambienteValido(b.ambiente)) erros.push('Informe o ambiente da chave (produção ou validação).');
    if (!clientId || clientId.length > 200) erros.push('Client-Id obrigatório.');
    if (!segredo || segredo.length > 500) erros.push('Client-Secret obrigatório.');
    if (cpf.length !== 11) erros.push('CPF do titular da chave deve ter 11 dígitos.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expira)) erros.push('Validade da chave obrigatória (a data que o Portal mostrou).');
    if (erros.length) { res.status(400).json({ success: false, message: erros.join(' ') }); return; }

    const t = (await req.db!.query(`SELECT cnpj FROM transportadoras WHERE id = $1`, [transportadoraId])).rows[0];
    if (!t) { res.status(404).json({ success: false, message: 'Transportadora não encontrada.' }); return; }
    await req.db!.query(`
      INSERT INTO transportadora_chaves_portal (transportadora_id, ambiente, client_id, secret_cifrado, cpf_titular, expira_em)
      VALUES ($1, $2, $3, $4, $5, $6::date)
      ON CONFLICT (transportadora_id, ambiente) DO UPDATE
         SET client_id = EXCLUDED.client_id, secret_cifrado = EXCLUDED.secret_cifrado, cpf_titular = EXCLUDED.cpf_titular,
             expira_em = EXCLUDED.expira_em, atualizada_em = now()`,
      [transportadoraId, b.ambiente, clientId, encryptSecret(segredo), cpf, expira]);
    invalidarSessoesDoCnpj(soDigitos(t.cnpj)); // nunca reaproveitar sessão da credencial anterior
    res.json({ success: true, data: await listarChaves(req.db!) });
  } catch (e) {
    if (tabelaInexistente(e)) { res.status(409).json({ success: false, message: 'Banco desta empresa ainda sem a estrutura do CCT (migration pendente). Avise o suporte SoftHam.' }); return; }
    next(e);
  }
}

/** DELETE /api/cct/chaves?transportadora_id=&ambiente= — apaga daqui (revogar no Portal é à parte). */
export async function apagarChaveTransportadora(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { transportadora_id: tid, ambiente } = req.query as any;
    if (!ambienteValido(ambiente) || !tid) { res.status(400).json({ success: false, message: 'Informe transportadora_id e ambiente.' }); return; }
    const t = (await req.db!.query(`SELECT cnpj FROM transportadoras WHERE id = $1`, [tid])).rows[0];
    await req.db!.query(`DELETE FROM transportadora_chaves_portal WHERE transportadora_id = $1 AND ambiente = $2`, [tid, ambiente]);
    if (t) invalidarSessoesDoCnpj(soDigitos(t.cnpj));
    res.json({ success: true, data: await listarChaves(req.db!) });
  } catch (e) {
    if (tabelaInexistente(e)) { res.json({ success: true, data: await listarChaves(req.db!) }); return; }
    next(e);
  }
}

/** POST /api/cct/chaves/testar { transportadora_id, ambiente } — só AUTENTICA (nada é lido nem gravado). */
export async function testarChaveTransportadora(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { transportadora_id: tid, ambiente } = req.body || {};
    if (!ambienteValido(ambiente) || !tid) { res.status(400).json({ success: false, message: 'Informe transportadora_id e ambiente.' }); return; }
    const k = await carregarChaveTransportadora(req.db!, tid, ambiente);
    const rotulo = ambiente === 'producao' ? 'produção' : 'validação';
    if (!k) { res.status(400).json({ success: false, message: `Nenhuma chave de ${rotulo} cadastrada para esta transportadora.` }); return; }
    try {
      await autenticar({ cnpj: k.cnpj, ambiente, chave: k.chave, roleType: ROLE_TRANSPORT });
      res.json({ success: true, data: { ambiente, autenticado: true, mensagem: `Conectado ao Portal Único (${rotulo}) como Transportador.` } });
    } catch (e: any) {
      // A mensagem do Portal não contém o segredo (só código/descrição); o corpo bruto não sai.
      const status = e instanceof SiscomexError && e.status === 429 ? 429 : 422;
      res.status(status).json({ success: false, data: { ambiente, autenticado: false }, message: String(e?.message || 'Falha ao autenticar.') });
    }
  } catch (e) { next(e); }
}
