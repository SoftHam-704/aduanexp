import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requireRole } from '../../middleware/requireRole';
import { validate } from '../../middleware/validate';
import {
  listDue, processosElegiveis, crtsElegiveis, getDue, createDue, updateDue, getDueConfig, updateDueConfig,
  getDueXmlPreview, registrarDue, consultarDue, retificarDue, deleteDue, resolverDuvidaDue, procurarNoPortal,
} from './due.controller';

// DU-E (Siscomex Portal Único) — contrato §4.1 do docs/DUE_BLUEPRINT.md.
// SEM rota de cancelar: a API externa DUEX não tem endpoint de cancelamento
// (item 2.1#2 do blueprint) — o cancelamento aparece pelos eventos da consulta.
import { distribuirPeso } from './due-peso';
import { ratearPeso } from './due-rateio';
import { pacoteDue } from './due-pacote';
import { informarRegistroDue } from './due-informar';
import { consultarConciliacaoHttp, adotarConciliacaoHttp, consultarSchema, adotarSchema } from './due-conciliacao';
import { salvarChave, apagarChave, testarChave } from './due-credencial';
import { listarAtributos, incluirAtributo, excluirAtributo, atributosExigidos } from './due-atributos';

const router = Router();
router.use(authMiddleware, tenantMiddleware);

router.get('/', listDue);
router.get('/processos-elegiveis', processosElegiveis);
router.get('/crts-elegiveis', crtsElegiveis); // NF-e 7501 elegíveis AGRUPADAS por CRT (DU-E por CRT = N NF-e)
router.get('/config', getDueConfig); // ANTES de /:id — senão "config" seria capturado como :id
router.put('/config', requireRole('master'), updateDueConfig); // só master — trava registro_habilitado
// Chave de acesso do Portal Único (Client-Id/Secret do responsável legal) — só master; o segredo
// entra aqui e nunca mais sai (resposta = status público). Ver due-credencial.ts.
router.put('/config/chave', requireRole('master'), salvarChave);
router.delete('/config/chave', requireRole('master'), apagarChave);
router.post('/config/testar', requireRole('master'), testarChave);
// Atributos ATT_* por NCM (padrão da empresa, preenchidos sozinhos ao criar a DU-E) — antes de /:id.
router.get('/atributos/exigidos', atributosExigidos);
router.get('/atributos', listarAtributos);
router.post('/atributos', requireRole('master'), incluirAtributo);
router.delete('/atributos/:id', requireRole('master'), excluirAtributo);
// Conciliação com o Portal Único (war game 30/11/2026, D-16): ANTES de qualquer /:id (senão 'conciliacao' viraria :id).
// Mesmo papel do "Informar" (sem requireRole); o tenant vem do middleware.
router.post('/conciliacao/consultar', validate(consultarSchema), consultarConciliacaoHttp);
router.post('/conciliacao/adotar', validate(adotarSchema), adotarConciliacaoHttp);
router.get('/:id/xml', getDueXmlPreview);
router.get('/:id/pacote', pacoteDue); // CSV de conferência p/ quem registra — não transmite
router.get('/:id', getDue);
router.post('/', createDue);
router.put('/:id/retificar', retificarDue);
router.put('/:id', updateDue);
router.post('/:id/ratear-peso', ratearPeso); // por nota, proporcional à quantidade (itens em KG = quantidade)
router.post('/:id/distribuir-peso', distribuirPeso); // preenche peso dos itens pelo peso do processo
router.post('/:id/registrar', registrarDue);
router.post('/:id/procurar-no-portal', procurarNoPortal);  // DU-E registrada fora: acha pela chave da NF-e e adota se as NF-e baterem (26/11/2026)
router.post('/:id/informar-registro', informarRegistroDue); // DU-E registrada FORA do sistema (despachante): traz o número de volta
router.post('/:id/consultar', consultarDue);
router.post('/:id/resolver-duvida', resolverDuvidaDue); // escape do EM_DUVIDA (confirmação humana)
router.delete('/:id', deleteDue);

export default router;
