import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { preview, list, criar } from './devolucao.controller';
import { getOne, remover, danfePrevia, emitir } from './devolucao-emissao';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.post('/preview', preview);       // lê o XML, não grava nada
router.get('/', list);
router.post('/', criar);                // grava RASCUNHO — emitir depois
router.get('/:id', getOne);             // reabre rascunho
router.delete('/:id', remover);         // descarta rascunho
router.get('/:id/danfe', danfePrevia);  // conferência ANTES de transmitir
router.post('/:id/emitir', emitir);

export default router;
