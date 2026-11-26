import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requireRole } from '../../middleware/requireRole';
import { notasEntrada, notasExportadas, produtosExportados, historicoProduto, transportes } from './relatorios.controller';

const router = Router();
// Relatórios trazem valores, saldos e histórico do negócio: Gerência ou Master (decisão do dono, 26/11/2026).
// O menu e a rota do front também escondem isso do Operador, mas a trava de verdade é esta.
router.use(authMiddleware, tenantMiddleware, requireRole('gerencia'));

router.get('/notas-entrada', notasEntrada);
router.get('/notas-exportadas', notasExportadas);
router.get('/produtos-exportados', produtosExportados);
router.get('/historico-produto', historicoProduto);
router.get('/transportes', transportes);

export default router;
