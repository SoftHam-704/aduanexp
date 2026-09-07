import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = ['nome', 'sobrenome', 'usuario', 'perfil', 'ativo', 'senha'];
const PERFIS = ['ADMIN', 'GERENCIA', 'OPERADOR'];

/**
 * Usuários: igual aos demais cadastros, MAS senha é tratada à parte
 * (bcrypt, nunca devolvida; no update, vazio = manter a atual).
 */
class UsuariosController extends BaseController {
  constructor() {
    super(new BaseRepository('usuarios', COLS, {
      searchCols: ['nome', 'sobrenome', 'usuario'],
      orderBy: 'nome',
    }));
  }

  private clean(r: any) { if (r) delete r.senha; return r; }
  private normPerfil(p: any) {
    const v = String(p || '').toUpperCase();
    return PERFIS.includes(v) ? v : 'OPERADOR';
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rows = await this.repo.list(req.db!, req.query.q ? String(req.query.q) : undefined);
      res.json({ success: true, data: rows.map((r) => this.clean(r)) });
    } catch (e) { next(e); }
  };

  get = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const row = await this.repo.getById(req.db!, req.params.id);
      if (!row) { res.status(404).json({ success: false, error: 'NOT_FOUND' }); return; }
      res.json({ success: true, data: this.clean(row) });
    } catch (e) { next(e); }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const b = req.body as Record<string, any>;
      if (!b.senha) { res.status(400).json({ success: false, message: 'Senha é obrigatória.' }); return; }
      b.perfil = this.normPerfil(b.perfil);
      b.senha = await bcrypt.hash(String(b.senha), 10);
      const row = await this.repo.create(req.db!, b);
      res.status(201).json({ success: true, data: this.clean(row) });
    } catch (e) { next(e); }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const b = req.body as Record<string, any>;
      if (b.perfil) b.perfil = this.normPerfil(b.perfil);
      if (b.senha) b.senha = await bcrypt.hash(String(b.senha), 10);
      else delete b.senha; // vazio = mantém a senha atual
      const row = await this.repo.update(req.db!, req.params.id, b);
      res.json({ success: true, data: this.clean(row) });
    } catch (e) { next(e); }
  };
}

export const usuariosController = new UsuariosController();
