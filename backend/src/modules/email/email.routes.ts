import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { getConfig, saveConfig, testConnection, enviarNfe, listarEnviados, testImap, inbox, inboxMessage } from './email.controller';
import { listarPendentes, ultimoDestinatario, listarHistorico, enviarContador, listarFornecedores } from './contador.controller';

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

// Envio de XML ao contador, por período (port do legado Delphi — ver contador.controller.ts).
router.get('/contador/pendentes', listarPendentes);
router.get('/contador/ultimo-destinatario', ultimoDestinatario);
router.get('/contador/historico', listarHistorico);
router.get('/contador/fornecedores', listarFornecedores);
router.post('/contador', enviarContador);

export default router;
