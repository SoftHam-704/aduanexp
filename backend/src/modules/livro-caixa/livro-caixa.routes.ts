import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import {
  listContasCaixaHandler, createContaCaixaHandler, updateContaCaixaHandler, deleteContaCaixaHandler,
  resumoCaixaHandler, listLancamentosHandler, createLancamentoHandler, updateLancamentoHandler,
  deleteLancamentoHandler, transferenciaHandler,
} from './livro-caixa.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/contas', listContasCaixaHandler);
router.post('/contas', createContaCaixaHandler);
router.put('/contas/:id', updateContaCaixaHandler);
router.delete('/contas/:id', deleteContaCaixaHandler);

router.get('/resumo', resumoCaixaHandler);

router.get('/lancamentos', listLancamentosHandler);
router.post('/lancamentos', createLancamentoHandler);
router.put('/lancamentos/:id', updateLancamentoHandler);
router.delete('/lancamentos/:id', deleteLancamentoHandler);

router.post('/transferencia', transferenciaHandler);

export default router;
