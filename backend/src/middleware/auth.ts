import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  userId: string;
  username: string;
  role?: string;     // operador | gerencia | master
  schema: string;    // schema do tenant
  nome?: string;
  empresaId?: number; // id no master (p/ resolver o pool do tenant)
  cnpj?: string;      // CNPJ da empresa (fallback p/ resolver o pool)
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: JwtPayload;
      schema?: string;
    }
  }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'UNAUTHORIZED', message: 'Token não fornecido' });
    return;
  }
  try {
    const decoded = jwt.verify(h.slice(7), env.JWT_SECRET) as JwtPayload;
    req.user = decoded;
    req.schema = decoded.schema;
    next();
  } catch {
    res.status(401).json({ success: false, error: 'INVALID_TOKEN', message: 'Token inválido ou expirado' });
  }
}
