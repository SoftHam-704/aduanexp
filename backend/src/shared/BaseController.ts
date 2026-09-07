import { Request, Response, NextFunction } from 'express';
import { BaseRepository } from './BaseRepository';

/**
 * Controller CRUD genérico. Cada cadastro estende com seu repositório.
 * Handlers usam req.db (tenant, search_path já aplicado) e delegam ao repo.
 */
export class BaseController {
  constructor(protected repo: BaseRepository) {}

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rows = await this.repo.list(req.db!, req.query.q ? String(req.query.q) : undefined);
      res.json({ success: true, data: rows });
    } catch (e) { next(e); }
  };

  get = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const row = await this.repo.getById(req.db!, req.params.id);
      if (!row) { res.status(404).json({ success: false, error: 'NOT_FOUND' }); return; }
      res.json({ success: true, data: row });
    } catch (e) { next(e); }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const row = await this.repo.create(req.db!, req.body);
      res.status(201).json({ success: true, data: row });
    } catch (e) { next(e); }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const row = await this.repo.update(req.db!, req.params.id, req.body);
      res.json({ success: true, data: row });
    } catch (e) { next(e); }
  };

  remove = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.repo.remove(req.db!, req.params.id);
      res.json({ success: true });
    } catch (e) { next(e); }
  };
}
