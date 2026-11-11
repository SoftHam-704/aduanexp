import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { getMapa, getItens, getMapaXlsx } from './mapa-entradas.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', getMapa);
router.get('/xlsx', getMapaXlsx); // antes de /:id
router.get('/:id/itens', getItens);

export default router;
