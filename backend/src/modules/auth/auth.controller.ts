import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { masterPool, getTenantPool, registerTenantPool, createTenantDB, devHostRedirect } from '../../config/database';
import { env } from '../../config/env';

// perfil (no tenant) → role (RBAC, shared/roles.ts)
const ROLE_BY_PERFIL: Record<string, string> = {
  ADMIN: 'master',
  GERENCIA: 'gerencia',
  OPERADOR: 'operador',
};

/**
 * Porteiro: CNPJ → salesmasters_master.empresas (control-plane da família SoftHam;
 * resolve db_host/db_nome/db_schema do tenant, multi-DB, igual RepOne) →
 * pool do tenant (redirect DEV p/ IP interno) → usuarios (nome+sobrenome+senha bcrypt) → JWT.
 */
export async function loginHandler(req: Request, res: Response): Promise<void> {
  const { cnpj, nome, sobrenome, senha } = req.body as {
    cnpj: string; nome: string; sobrenome: string; senha: string;
  };
  const cnpjDigits = String(cnpj || '').replace(/\D/g, '');

  // 1) Empresa no PORTEIRO = salesmasters_master.empresas (control-plane da família SoftHam)
  const emp = await masterPool.query(
    `SELECT id, cnpj, razao_social, nome_fantasia, status,
            db_host, db_nome, db_schema, db_usuario, db_senha, db_porta,
            COALESCE(bloqueio_ativo,'N') AS bloqueio_ativo, ramoatv
       FROM empresas
      WHERE regexp_replace(cnpj,'[^0-9]','','g') = $1 AND status = 'ATIVO'
      LIMIT 1`,
    [cnpjDigits],
  );
  if (!emp.rows.length) {
    // A2: resposta genérica idêntica à de credenciais inválidas — não revela se o CNPJ é cliente (anti-enumeração).
    res.status(401).json({ success: false, error: 'CREDENCIAIS_INVALIDAS', message: 'Usuário ou senha inválidos.' });
    return;
  }
  const empresa = emp.rows[0];
  if (empresa.bloqueio_ativo === 'S') {
    res.status(403).json({ success: false, error: 'EMPRESA_BLOQUEADA', message: 'Empresa bloqueada. Entre em contato com o suporte.' });
    return;
  }
  const schema = (empresa.db_schema as string) || 'public';

  // 2) Pool do tenant (multi-DB) resolvido do master + redirect DEV (IP interno → host público)
  const { host, port } = devHostRedirect(empresa.db_host, empresa.db_porta || 5432);
  const tenantPool = getTenantPool({ host, port, database: empresa.db_nome, user: empresa.db_usuario, password: empresa.db_senha || '' });
  registerTenantPool(empresa.id, tenantPool);
  const db = createTenantDB(schema, tenantPool);
  const ur = await db.query(
    `SELECT id, nome, sobrenome, usuario, senha, perfil, ativo
       FROM usuarios
      WHERE lower(nome) = lower($1) AND lower(sobrenome) = lower($2) AND ativo = true
      LIMIT 1`,
    [nome, sobrenome],
  );
  if (!ur.rows.length) {
    res.status(401).json({ success: false, error: 'CREDENCIAIS_INVALIDAS', message: 'Usuário ou senha inválidos.' });
    return;
  }
  const user = ur.rows[0];

  // 3) Senha (bcrypt)
  const ok = await bcrypt.compare(String(senha || ''), String(user.senha || ''));
  if (!ok) {
    res.status(401).json({ success: false, error: 'CREDENCIAIS_INVALIDAS', message: 'Usuário ou senha inválidos.' });
    return;
  }

  const role = ROLE_BY_PERFIL[String(user.perfil || '').toUpperCase()] || 'operador';

  // 4) JWT
  const token = jwt.sign(
    {
      userId: user.id,
      username: user.usuario || `${user.nome} ${user.sobrenome}`,
      nome: `${user.nome} ${user.sobrenome}`,
      role,
      schema,
      empresaId: empresa.id,
      cnpj: empresa.cnpj,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as any },
  );

  // marca último acesso (não bloqueia o login se falhar)
  db.query(`UPDATE usuarios SET ultimo_acesso = now() WHERE id = $1`, [user.id]).catch(() => {});

  res.json({
    success: true,
    token,
    user: {
      id: user.id,
      nome: user.nome,
      sobrenome: user.sobrenome,
      role,
      perfil: user.perfil,
      schema,
      cnpj: empresa.cnpj,
      empresa: empresa.nome_fantasia || empresa.razao_social,
    },
  });
}

/** Valida o token e devolve o usuário (usado pelo front no boot). */
export async function verifyHandler(req: Request, res: Response): Promise<void> {
  res.json({ success: true, user: req.user });
}
