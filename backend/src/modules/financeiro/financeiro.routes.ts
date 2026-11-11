import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import {
  dashboardSummary,
  listPlanoContas, createPlanoContas, updatePlanoContas, deletePlanoContas,
  listCentroCusto, createCentroCusto, updateCentroCusto, deleteCentroCusto,
  listContasPagar, getContaPagar, createContaPagar, deleteContaPagar, deleteContasPagarLote, updateContaPagar,
  baixaContaPagar, estornoBaixaPagar, extratoContaPagar, relatorioContasPagar, listFornecedoresComConta, parcelasAbertas, baixaLoteContasPagar,
} from './financeiro.controller';

const router = Router();

router.use(authMiddleware, tenantMiddleware);
router.get('/dashboard/summary', dashboardSummary);

router.get('/plano-contas', listPlanoContas);
router.post('/plano-contas', createPlanoContas);
router.put('/plano-contas/:id', updatePlanoContas);
router.delete('/plano-contas/:id', deletePlanoContas);

router.get('/centro-custo', listCentroCusto);
router.post('/centro-custo', createCentroCusto);
router.put('/centro-custo/:id', updateCentroCusto);
router.delete('/centro-custo/:id', deleteCentroCusto);

router.get('/contas-pagar', listContasPagar);
router.post('/contas-pagar', createContaPagar);
router.post('/contas-pagar/baixa/:idBaixa/estornar', estornoBaixaPagar);
router.post('/contas-pagar/:id/baixa', baixaContaPagar);
router.get('/fornecedores', listFornecedoresComConta);
router.get('/contas-pagar/abertas', parcelasAbertas);
router.post('/contas-pagar/baixa-lote', baixaLoteContasPagar);
router.post('/contas-pagar/excluir-lote', deleteContasPagarLote);
router.get('/contas-pagar/relatorio', relatorioContasPagar);
router.get('/contas-pagar/:id/extrato', extratoContaPagar);
router.get('/contas-pagar/:id', getContaPagar);
router.put('/contas-pagar/:id', updateContaPagar);
router.delete('/contas-pagar/:id', deleteContaPagar);

export default router;
