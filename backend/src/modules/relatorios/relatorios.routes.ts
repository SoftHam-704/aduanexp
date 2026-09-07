import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { notasEntrada, notasExportadas, produtosExportados, historicoProduto, transportes } from './relatorios.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/notas-entrada', notasEntrada);
router.get('/notas-exportadas', notasExportadas);
router.get('/produtos-exportados', produtosExportados);
router.get('/historico-produto', historicoProduto);
router.get('/transportes', transportes);

export default router;
