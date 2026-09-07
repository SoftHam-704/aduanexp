import { Request, Response, NextFunction } from 'express';
import { createTenantDB, resolvePoolForEmpresa, TenantDB } from '../config/database';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      db?: TenantDB;
    }
  }
}

// Dedup: evita N resoluções simultâneas ao master p/ a mesma empresa (race pós-restart).
const resolvingEmpresa = new Map<string, Promise<any>>();

/** Resolve o schema (do JWT) + o pool do tenant (multi-DB via master) e injeta req.db. */
export async function tenantMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const schema = req.schema;
  if (!schema) {
    res.status(400).json({ success: false, error: 'NO_TENANT', message: 'Schema do tenant ausente' });
    return;
  }
  try {
    const empresaId = req.user?.empresaId;
    const cnpj = req.user?.cnpj;
    const cacheKey = cnpj || String(empresaId || 'unknown');

    let resolvePromise = resolvingEmpresa.get(cacheKey);
    if (!resolvePromise) {
      resolvePromise = resolvePoolForEmpresa(empresaId, cnpj).finally(() => resolvingEmpresa.delete(cacheKey));
      resolvingEmpresa.set(cacheKey, resolvePromise);
    }
    const tenantPool = (await resolvePromise) ?? undefined;
    req.db = createTenantDB(schema, tenantPool);
    next();
  } catch (err) {
    next(err);
  }
}
