import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listMic, proximoNumero, nfesDisponiveis, sugestao, sugeridos, getMic, getMicPrint, createMic, updateMic, deleteMic } from './mic.controller';
import { getMicPortal } from './mic-portal';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', listMic);
router.get('/proximo-numero', proximoNumero);
router.get('/nfes-disponiveis', nfesDisponiveis);
router.post('/sugestao', sugestao);
router.get('/sugeridos', sugeridos); // MICs sugeridos: NF-es sem MIC agrupadas pelo veiculo do processo (so leitura, 28/11/2026)
router.get('/:id', getMic);
router.get('/:id/print-doc', getMicPrint);
router.get('/:id/portal', getMicPortal); // situação do MIC no Portal Único (CCT) + divergências — só leitura (26/11/2026)
router.post('/', createMic);
router.put('/:id', updateMic);
router.delete('/:id', deleteMic);

export default router;
