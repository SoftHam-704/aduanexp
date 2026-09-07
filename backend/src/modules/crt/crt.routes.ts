import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listCrt, micsDisponiveis, proximoNumero, sugestao, getCrt, getCrtPrint, createCrt, updateCrt, deleteCrt } from './crt.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', listCrt);
router.get('/mics-disponiveis', micsDisponiveis);
router.get('/proximo-numero', proximoNumero);
router.post('/sugestao', sugestao);
router.get('/:id', getCrt);
router.get('/:id/print-doc', getCrtPrint);
router.post('/', createCrt);
router.put('/:id', updateCrt);
router.delete('/:id', deleteCrt);

export default router;
