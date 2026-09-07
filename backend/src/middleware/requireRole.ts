import { Request, Response, NextFunction } from 'express';

// RBAC enforçado no servidor. O `role` vem do JWT assinado (auth.controller: perfil → role).
// Ordem: operador < gerencia < master. Use nas rotas administrativas (gestão de usuários,
// exclusões sensíveis, config do emitente, emissão fiscal).
const ORDEM: Record<string, number> = { operador: 1, gerencia: 2, master: 3 };

export function requireRole(min: 'gerencia' | 'master') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = String(req.user?.role || 'operador');
    if ((ORDEM[role] || 0) >= ORDEM[min]) { next(); return; }
    res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Permissão insuficiente para esta ação.' });
  };
}
