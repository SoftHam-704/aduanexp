import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { getConfig, saveConfig, testConnection, enviarNfe, listarEnviados, testImap, inbox, inboxMessage } from './email.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/config', getConfig);
router.put('/config', saveConfig);
router.post('/test', testConnection);
router.post('/imap/test', testImap);
router.get('/inbox', inbox);
router.get('/inbox/:uid', inboxMessage);
router.get('/enviados', listarEnviados);
router.post('/nfe/:id', enviarNfe);

export default router;
