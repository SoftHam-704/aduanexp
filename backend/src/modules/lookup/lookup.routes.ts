import { Router, Request, Response, NextFunction } from 'express';
import { authMiddleware } from '../../middleware/auth';

/**
 * Proxy server-side de consulta CNPJ/CEP (BrasilAPI). Evita CORS no navegador
 * e centraliza a fonte. Protegido por auth. Node tem fetch global (>=18).
 */
const router = Router();
router.use(authMiddleware);

async function proxy(url: string, res: Response, next: NextFunction) {
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (AduanExp/1.0; +https://www.aduanexp.com.br)',
        Accept: 'application/json',
      },
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      res.status(r.status === 404 ? 404 : 502).json({ success: false, error: 'LOOKUP_FAIL', status: r.status, detail: body.slice(0, 200) });
      return;
    }
    res.json({ success: true, data: await r.json() });
  } catch (e) { next(e); }
}

router.get('/cnpj/:cnpj', (req: Request, res, next) => {
  const d = String(req.params.cnpj).replace(/\D/g, '');
  proxy(`https://brasilapi.com.br/api/cnpj/v1/${d}`, res, next);
});

router.get('/cep/:cep', (req: Request, res, next) => {
  const d = String(req.params.cep).replace(/\D/g, '');
  proxy(`https://brasilapi.com.br/api/cep/v2/${d}`, res, next);
});

router.get('/ncm/:ncm', (req: Request, res, next) => {
  const d = String(req.params.ncm).replace(/\D/g, '');
  if (d.length !== 8) { res.status(400).json({ success: false, error: 'NCM_INVALIDO' }); return; }
  proxy(`https://brasilapi.com.br/api/ncm/v1/${d}`, res, next);
});

export default router;
