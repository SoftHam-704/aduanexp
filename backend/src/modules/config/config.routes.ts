import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { getEmitente, saveEmitente, enviarCertificado, enviarLogotipo, diagnosticoAcbr } from './config.controller';

const router = Router();

router.use(authMiddleware, tenantMiddleware);
router.get('/emitente', getEmitente);
router.put('/emitente', saveEmitente);
router.put('/certificado', enviarCertificado);
router.post('/logotipo', enviarLogotipo);
router.get('/acbr/diagnostico', diagnosticoAcbr);

export default router;
