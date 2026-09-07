import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../../middleware/auth';
import { tenantMiddleware } from '../../../middleware/tenant';
import { validate } from '../../../middleware/validate';
import { transportadorasController as c } from './transportadoras.controller';

const router = Router();

const schema = z.object({
  nome: z.string().min(1, 'Nome obrigatório'),
}).passthrough();

router.use(authMiddleware, tenantMiddleware);
router.get('/', c.list);
router.get('/:id', c.get);
router.post('/', validate(schema), c.create);
router.put('/:id', validate(schema), c.update);
router.delete('/:id', c.remove);

export default router;
