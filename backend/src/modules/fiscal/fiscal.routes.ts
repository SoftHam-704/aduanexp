import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { listNfes, nfeXml, nfePdf, nfeDanfeDados, reconsultar, cartaCorrecao, cancelar, sinaisCancelamento, listarEventos, eventoPdf } from './fiscal.controller';

import { nfeDadosDue } from './nfe-dados-due';
import { requireRole } from '../../middleware/requireRole';
import { emitirEntradaDevolucao, previaEntradaDevolucao } from './entrada-devolucao-emissao';
import { verDesfecho, informarDesfecho } from './entrada-devolucao-desfecho';
import { validate } from '../../middleware/validate';
import { inutilizarSchema, listarInutilizacoes, inutilizar, reconsultarInutilizacao, inutilizacaoXml, inutilizacaoPdf } from './inutilizacao.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/nfe', listNfes);
router.get('/nfe/:id/xml', nfeXml);
router.get('/nfe/:id/pdf', nfePdf);
router.get('/nfe/:id/danfe-dados', nfeDanfeDados);
router.get('/nfe/:id/dados-due', nfeDadosDue);   // o que se digita no Portal: a nota do fornecedor de cada item
router.post('/nfe/:id/reconsultar', reconsultar);
router.post('/nfe/:id/carta-correcao', cartaCorrecao);
router.get('/nfe/:id/eventos', listarEventos);
router.get('/nfe/:id/eventos/:eventoId/pdf', eventoPdf);
router.get('/nfe/:id/sinais-cancelamento', sinaisCancelamento);
router.post('/nfe/:id/cancelar', cancelar);

// Inutilização de numeração: só gerência e master (D-01).
const gerencia = requireRole('gerencia');
router.get('/nfe/:id/devolucao', gerencia, previaEntradaDevolucao);
router.get('/nfe/:id/devolucao/desfecho', gerencia, verDesfecho);
router.post('/nfe/:id/devolucao/desfecho', gerencia, informarDesfecho);
router.post('/nfe/:id/devolucao', gerencia, emitirEntradaDevolucao);   // D-02: gerência e master
router.get('/nfe/inutilizacoes', gerencia, listarInutilizacoes);
router.post('/nfe/inutilizacoes', gerencia, validate(inutilizarSchema), inutilizar);
router.post('/nfe/inutilizacoes/:id/reconsultar', gerencia, reconsultarInutilizacao);
router.get('/nfe/inutilizacoes/:id/xml', gerencia, inutilizacaoXml);
router.get('/nfe/inutilizacoes/:id/pdf', gerencia, inutilizacaoPdf);

export default router;
