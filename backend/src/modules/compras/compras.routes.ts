import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { importarXml, parsePreview, sincronizarDistribuicao, consultaChave, listNotas, getNota, getNotaXml, setAcrescimo, setMarcaItem, deleteNota } from './compras.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.post('/importar', importarXml);
router.post('/preview', parsePreview);
router.post('/distribuicao/sincronizar', sincronizarDistribuicao);
router.post('/consulta-chave', consultaChave);
router.get('/notas', listNotas);
router.get('/notas/:id', getNota);
router.get('/notas/:id/xml', getNotaXml);
router.put('/notas/:id/acrescimo', setAcrescimo);
router.put('/itens/:id/marca', setMarcaItem);
router.delete('/notas/:id', deleteNota);

export default router;
