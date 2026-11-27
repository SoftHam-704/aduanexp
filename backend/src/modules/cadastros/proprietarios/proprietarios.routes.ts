import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../../../middleware/auth';
import { tenantMiddleware } from '../../../middleware/tenant';
import { validate } from '../../../middleware/validate';
import { proprietariosController as c } from './proprietarios.controller';
import { listarRevisao, resolverRevisao } from './proprietarios-revisao.controller';

const router = Router();

const schema = z.object({
  // máx. 18: a cópia congelada no MIC (mic_veiculos.proprietario_cpf_cnpj) é varchar(18) — o maior documento real tem 14.
  documento: z.string().min(1, 'Documento (CPF/CNPJ ou documento estrangeiro) obrigatório').max(18, 'Documento com no máximo 18 caracteres')
    .regex(/[0-9A-Za-z]/, 'Documento sem letras nem números — informe o CPF/CNPJ ou o documento estrangeiro'),
  nome: z.string().trim().min(1, 'Nome obrigatório'),
  // validado DEPOIS da normalização (só dígitos): vazio ou exatamente 8
  rntrc: z.string().regex(/^(\d{8})?$/, 'RNTRC deve ter exatamente 8 dígitos (consulte na ANTT)').nullable().optional(),
}).passthrough();

/** Normaliza ANTES de gravar: CPF/CNPJ brasileiro → só dígitos (a chave de unicidade é sem pontuação de qualquer jeito);
 *  documento estrangeiro (RUC PY etc.) fica como no documento — o CCT o envia assim. RNTRC → só dígitos. */
function normalizar(req: Request, _res: Response, next: NextFunction) {
  const b = req.body as Record<string, any>;
  if (b.documento != null) {
    const bruto = String(b.documento).trim().toUpperCase().replace(/\s+/g, '');
    const dig = bruto.replace(/\D/g, '');
    const brasileiro = (dig.length === 11 || dig.length === 14) && /^[\d.\-/]+$/.test(bruto);
    b.documento = brasileiro ? dig : bruto;
  }
  if (b.rntrc != null) b.rntrc = String(b.rntrc).replace(/\D/g, '') || null;
  if (b.uf != null) b.uf = String(b.uf).trim().toUpperCase().slice(0, 2) || null;
  next();
}

router.use(authMiddleware, tenantMiddleware);
router.get('/', c.list);
router.get('/revisao', listarRevisao);                 // antes de /:id — revisão dos proprietários (27/11)
router.post('/:id/resolver', resolverRevisao);
router.get('/:id', c.get);
router.post('/', normalizar, validate(schema), c.create);
router.put('/:id', normalizar, validate(schema), c.update);
router.delete('/:id', c.remove);

export default router;
