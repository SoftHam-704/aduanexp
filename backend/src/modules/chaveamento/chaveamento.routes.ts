import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listChaveamentos, proximoNumero, processosDisponiveis, previewLinhas, getChaveamento, baixarXlsx, createChaveamento, deleteChaveamento } from './chaveamento.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', listChaveamentos);
router.get('/proximo-numero', proximoNumero);
router.get('/processos-disponiveis', processosDisponiveis);
router.post('/linhas', previewLinhas);
// :id/xlsx antes de :id não é necessário no Express 4 (rotas distintas), mas manter a ordem
// específica-antes-de-genérica evita surpresa se alguém trocar por um :id opcional.
router.get('/:id/xlsx', baixarXlsx);
router.get('/:id', getChaveamento);
router.post('/', createChaveamento);
router.delete('/:id', deleteChaveamento);

export default router;
