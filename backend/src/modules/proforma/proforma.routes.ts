import { Router } from 'express';
import multer from 'multer';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import {
  listProforma, proximoNumeroProforma, resolverNcmProforma, getProforma,
  createProforma, updateProforma, emitirProforma, deleteProforma, getProformaPrint,
  magicLoadProforma, statusIA,
} from './proforma.controller';

// Em memória: o arquivo do orçamento é pequeno e não precisa tocar o disco do servidor.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const router = Router();
router.use(authMiddleware, tenantMiddleware);

// Literais antes de `/:id` — senão "proximo-numero" vira id (pegadinha que já mordeu a DU-E).
router.get('/', listProforma);
router.get('/proximo-numero', proximoNumeroProforma);
router.post('/resolver-ncm', resolverNcmProforma);
router.get('/ia/status', statusIA);
router.post('/magic-load', upload.single('file'), magicLoadProforma);
router.get('/:id/print-doc', getProformaPrint);
router.get('/:id', getProforma);
router.post('/', createProforma);
router.put('/:id', updateProforma);
router.post('/:id/emitir', emitirProforma);
router.delete('/:id', deleteProforma);

export default router;
