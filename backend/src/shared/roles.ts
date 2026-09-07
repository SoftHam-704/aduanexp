import { Request, Response, NextFunction } from 'express';

/** RBAC do Hub. Master = perfil ADMIN. */
export const LEVEL = { OPERADOR: 1, GERENCIA: 2, MASTER: 3 } as const;

export const ROLE_LEVEL: Record<string, number> = {
  operador: 1,
  gerencia: 2,
  master: 3,
};

export const levelOf = (role?: string): number => ROLE_LEVEL[role || 'operador'] ?? 1;

export function requireLevel(min: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (levelOf(req.user?.role) < min) {
      res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Sem acesso a este recurso.' });
      return;
    }
    next();
  };
}
