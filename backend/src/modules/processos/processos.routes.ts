import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import {
  dashboard, dashboardBI, bi,
  listMemorandos, createMemorando, updateMemorando, deleteMemorando,
  listFornecedoresSaldo,
  listProcessos, listPendentesEmissao, getProcesso, createProcesso, updateProcesso, updateNumeroNota, deleteProcesso,
  marcarDocumento, desmarcarDocumento, downloadDocumento,
  listEstoqueDisponivel, vincularItens, importarXmlNoProcesso, desvincularItem, getItemOrigem, updateConsumo, updateQuantidadeTrib, updateQuantidadeTribProcesso, updateItemProcesso, getVolumesXml, getDocsImpressao, gerarObservacoes, getCarta, getEspelho, emitirNfe, getNfeXmlProcesso, getMemorandoExport, getNcmNota, memorandoDefaults, getDanfeProcesso, getDanfeDados,
  auditoriaTribAjustada,
} from './processos.controller';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.put('/itens-entrada/:neiId/quantidade-trib', updateQuantidadeTrib);
// Antes de /memorandos etc. por segurança de rota estática, mas não colide (prefixo distinto).
router.get('/auditoria/trib-ajustada', auditoriaTribAjustada);
router.get('/dashboard', dashboard);
router.get('/dashboard-bi', dashboardBI);
router.get('/bi', bi);
router.get('/memorandos', listMemorandos);
router.post('/memorandos', createMemorando);
router.put('/memorandos/:id', updateMemorando);
router.delete('/memorandos/:id', deleteMemorando);
router.get('/memorandos/:id/defaults', memorandoDefaults);
router.get('/memorandos/:id/export-doc', getMemorandoExport);
router.get('/memorandos/:id/ncm-doc', getNcmNota);

// UAT 2026-08-01: saldo de estoque por fornecedor — alimenta o aviso do MemorandoModal
// (nome + CNPJ + situação de estoque). Somente leitura; precisa vir antes de '/:id'.
router.get('/fornecedores-saldo', listFornecedoresSaldo);

// Fila de emissão (06/10/2026) — processos prontos para emitir de QUALQUER memorando/fornecedor,
// numa lista só. Precisa vir antes de '/:id'.
router.get('/pendentes-emissao', listPendentesEmissao);

router.get('/', listProcessos);
router.post('/', createProcesso);
router.get('/:id', getProcesso);
router.put('/:id', updateProcesso);
router.patch('/:id/numero-nota', updateNumeroNota);
router.delete('/:id', deleteProcesso);

// documentos externos (checklist híbrido — marcar/desmarcar/anexo)
router.post('/:id/documentos', marcarDocumento);
router.delete('/:id/documentos/:codigo', desmarcarDocumento);
router.get('/:id/documentos/:codigo/arquivo', downloadDocumento);

// itens do processo via estoque (consumo_entrada)
router.get('/:id/estoque-disponivel', listEstoqueDisponivel);
router.post('/:id/itens/vincular', vincularItens);
router.post('/:id/itens/importar-xml', importarXmlNoProcesso);
router.get('/:id/volumes-xml', getVolumesXml);
router.get('/:id/docs-impressao', getDocsImpressao);
router.get('/:id/observacoes', gerarObservacoes);
router.get('/:id/carta', getCarta);
router.get('/:id/espelho', getEspelho);
router.post('/:id/emitir-nfe', emitirNfe);
router.get('/:id/nfe-xml', getNfeXmlProcesso);
router.get('/:id/danfe', getDanfeProcesso);
router.get('/:id/danfe-dados', getDanfeDados);
router.get('/:id/itens/:itemId/origem', getItemOrigem);
router.put('/:id/itens/:itemId/origem/:consumoId', updateConsumo);
router.put('/:id/itens/:itemId', updateItemProcesso);
router.put('/:id/itens/:itemId/quantidade-trib', updateQuantidadeTribProcesso);
router.delete('/:id/itens/:itemId', desvincularItem);

export default router;
