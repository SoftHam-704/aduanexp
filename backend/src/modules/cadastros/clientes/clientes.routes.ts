import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../../middleware/auth';
import { tenantMiddleware } from '../../../middleware/tenant';
import { validate } from '../../../middleware/validate';
import { clientesController as c } from './clientes.controller';

const router = Router();
const schema = z.object({ razao_social: z.string().min(1, 'Razão social obrigatória') }).passthrough();

router.use(authMiddleware, tenantMiddleware);
router.get('/', c.list);
router.get('/:id', c.get);
router.post('/', validate(schema), c.create);
router.put('/:id', validate(schema), c.update);
router.delete('/:id', c.remove);

export default router;
