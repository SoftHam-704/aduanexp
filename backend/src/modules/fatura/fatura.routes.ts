import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listFaturas, proximoNumero, processosDisponiveis, sugestao, getFatura, getFaturaPrint, getFaturaPackList, createFatura, updateFatura, deleteFatura } from './fatura.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', listFaturas);
router.get('/proximo-numero', proximoNumero);
router.get('/processos-disponiveis', processosDisponiveis);
router.post('/sugestao', sugestao);
router.get('/:id', getFatura);
router.get('/:id/print-doc', getFaturaPrint);
router.get('/:id/packlist', getFaturaPackList);
router.post('/', createFatura);
router.put('/:id', updateFatura);
router.delete('/:id', deleteFatura);

export default router;
