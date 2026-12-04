import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listNfes, nfeXml, nfePdf, nfeDanfeDados, reconsultar, cartaCorrecao, cancelar, sinaisCancelamento, listarEventos, eventoPdf } from './fiscal.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/nfe', listNfes);
router.get('/nfe/:id/xml', nfeXml);
router.get('/nfe/:id/pdf', nfePdf);
router.get('/nfe/:id/danfe-dados', nfeDanfeDados);
router.post('/nfe/:id/reconsultar', reconsultar);
router.post('/nfe/:id/carta-correcao', cartaCorrecao);
router.get('/nfe/:id/eventos', listarEventos);
router.get('/nfe/:id/eventos/:eventoId/pdf', eventoPdf);
router.get('/nfe/:id/sinais-cancelamento', sinaisCancelamento);
router.post('/nfe/:id/cancelar', cancelar);

export default router;
