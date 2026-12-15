import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import {
  listMdfe, percursoSugeridoMdfe, proximoNumeroMdfe, nfesDisponiveisMdfe, localizarChavesMdfe, sugestaoMdfe, getMdfe, previaMdfe,
  createMdfe, updateMdfe, deleteMdfe,
  emitirMdfeCtrl, consultarMdfeCtrl, cancelarMdfeCtrl, encerrarMdfeCtrl, pdfMdfe,
  incluirCondutorCtrl, incluirDocumentoCtrl, trocarVeiculoCtrl, xmlMdfe, emailMdfe, getConfigMdfe, putConfigMdfe,
} from './mdfe.controller';
import { requireRole } from '../../middleware/requireRole';
import { importarXmlMdfeCtrl } from './mdfe-import.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

// Rotas literais ANTES de `/:id` — senão "proximo-numero" seria capturado como id (a mesma
// pegadinha que já mordeu o módulo da DU-E com `/config`).
router.get('/', listMdfe);
router.get('/proximo-numero', proximoNumeroMdfe);
router.get('/percurso-sugerido', percursoSugeridoMdfe);
router.get('/nfes-disponiveis', nfesDisponiveisMdfe);
// Padrões da empresa (seguradora/apólice/descarga) — antes de /:id; só master altera.
router.get('/config', getConfigMdfe);
router.put('/config', requireRole('master'), putConfigMdfe);
router.post('/localizar-chaves', localizarChavesMdfe);   // digitar/bipar chave(s) no passo Documentos (27/11)
router.post('/importar-xml', importarXmlMdfeCtrl);        // XMLs de MDF-e → cadastros (prévia/aplicar) — 27/11
router.post('/sugestao', sugestaoMdfe);   // antes de POST '/' não é necessário, mas mantém o par com o MIC
router.get('/:id/previa', previaMdfe);
router.get('/:id/pdf', pdfMdfe);
router.get('/:id/xml', xmlMdfe);
router.get('/:id', getMdfe);
router.post('/', createMdfe);
router.put('/:id', updateMdfe);
router.delete('/:id', deleteMdfe);
router.post('/:id/emitir', emitirMdfeCtrl);
router.post('/:id/consultar', consultarMdfeCtrl);
router.post('/:id/cancelar', cancelarMdfeCtrl);
router.post('/:id/encerrar', encerrarMdfeCtrl);
router.post('/:id/email', emailMdfe);
router.post('/:id/condutor', incluirCondutorCtrl);
router.post('/:id/incluir-documento', incluirDocumentoCtrl);
router.post('/:id/trocar-veiculo', trocarVeiculoCtrl);

export default router;
