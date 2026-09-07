import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../../middleware/auth';
import { tenantMiddleware } from '../../../middleware/tenant';
import { requireRole } from '../../../middleware/requireRole';
import { validate } from '../../../middleware/validate';
import { usuariosController as c } from './usuarios.controller';

const router = Router();

const schema = z.object({
  nome: z.string().min(1, 'Nome obrigatório'),
  sobrenome: z.string().min(1, 'Sobrenome obrigatório'),
}).passthrough();

router.use(authMiddleware, tenantMiddleware);
router.get('/', c.list);
router.get('/:id', c.get);
// M1: só master cria/edita/exclui usuários (impede OPERADOR de criar/auto-promover ADMIN).
router.post('/', requireRole('master'), validate(schema), c.create);
router.put('/:id', requireRole('master'), validate(schema), c.update);
router.delete('/:id', requireRole('master'), c.remove);

export default router;
