import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requireRole } from '../../middleware/requireRole';
import { getConfig, putConfig, listarMics, previa, salvarDadosMic, manifestar, consultar, resolverDuvida } from './cct.controller';
import { listarChaves, salvarChaveTransportadora, apagarChaveTransportadora, testarChaveTransportadora } from './cct-credencial';

// CCT — manifestação dos dados de embarque do MIC/DTA (perfil TRANSPORT). Ver cct.controller.ts.
const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/config', getConfig);
router.put('/config', requireRole('master'), putConfig); // só master — liga a manifestação em produção
// Chaves de acesso por transportadora: o segredo entra aqui e nunca mais sai (resposta = status público).
router.get('/chaves', async (req, res, next) => { try { res.json({ success: true, data: await listarChaves(req.db!) }); } catch (e) { next(e); } });
router.put('/chaves', requireRole('master'), salvarChaveTransportadora);
router.delete('/chaves', requireRole('master'), apagarChaveTransportadora);
router.post('/chaves/testar', requireRole('master'), testarChaveTransportadora);

router.get('/mics', listarMics);
router.get('/mics/:id/previa', previa);
router.put('/mics/:id/dados', salvarDadosMic);
router.post('/manifestar', manifestar);
router.post('/manifestacoes/:id/consultar', consultar);
// Saída humana para envio em dúvida (como o resolver-duvida da DU-E) — só master, com motivo registrado.
router.post('/manifestacoes/:id/resolver', requireRole('master'), resolverDuvida);

export default router;
