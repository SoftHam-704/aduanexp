import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate';
import { authMiddleware } from '../../middleware/auth';
import { rateLimit } from '../../middleware/rateLimit';
import { loginHandler, verifyHandler } from './auth.controller';

const router = Router();

const loginSchema = z.object({
  cnpj: z.string().min(11, 'CNPJ obrigatório'),
  nome: z.string().min(1, 'Nome obrigatório'),
  sobrenome: z.string().min(1, 'Sobrenome obrigatório'),
  senha: z.string().min(1, 'Senha obrigatória'),
});

// A1: trava brute-force em DUAS camadas.
//  - por CNPJ (20/10min): protege a conta-alvo mesmo se o IP for spoofável (independe de IP).
//  - por IP (60/10min): limita flood e o crescimento de buckets vindo de um único IP.
const loginPorCnpj = rateLimit({ windowMs: 10 * 60_000, max: 20, keyFn: (req) => 'cnpj:' + String(req.body?.cnpj || '').replace(/\D/g, '') });
const loginPorIp = rateLimit({ windowMs: 10 * 60_000, max: 60, keyFn: (req) => 'ip:' + (req.ip || '') });

router.post('/login', loginPorIp, loginPorCnpj, validate(loginSchema), loginHandler);
router.get('/verify', authMiddleware, verifyHandler);

export default router;
