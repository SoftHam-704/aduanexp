import { Request, Response, NextFunction } from 'express';

// Rate limiter simples em memória — SEM dependência externa (o deploy não instala pacote
// novo no servidor). Suficiente para travar brute-force de login. Chave configurável
// (por padrão o IP; no /login usamos IP+CNPJ pois atrás do proxy o IP pode ser único).
const buckets = new Map<string, { count: number; reset: number }>();
const MAX_BUCKETS = 50_000; // teto anti-DoS de memória (flood de chaves distintas na janela)

export function rateLimit(opts: { windowMs: number; max: number; keyFn?: (req: Request) => string }) {
  const { windowMs, max } = opts;
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = opts.keyFn ? opts.keyFn(req) : (req.ip || 'unknown');
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || now > b.reset) {
      // ao criar chave nova com o Map grande, purga os expirados antes (limita memória).
      if (buckets.size > MAX_BUCKETS) { for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k); }
      b = { count: 0, reset: now + windowMs }; buckets.set(key, b);
    }
    b.count++;
    if (b.count > max) {
      res.set('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
      res.status(429).json({ success: false, error: 'RATE_LIMITED', message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
      return;
    }
    next();
  };
}

// Limpeza periódica dos buckets expirados (evita crescimento de memória).
setInterval(() => { const now = Date.now(); for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k); }, 60_000).unref?.();
