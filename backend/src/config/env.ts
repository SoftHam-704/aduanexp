import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const schema = z.object({
  PORT: z.coerce.number().default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),

  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_SCHEMA: z.string().default('softhamdev'),

  JWT_SECRET: z.string().min(8),
  JWT_EXPIRES_IN: z.string().default('24h'),

  // Log de consultas lentas (ms). Toda query que passar do limiar é logada com o SQL.
  // 0 desliga. Default 300ms. Sem depender de pg_stat_statements (não precisa restart).
  SLOW_QUERY_MS: z.coerce.number().default(300),

  // ACBr API REST (OAuth2 client_credentials). Um par por ambiente: homologação
  // → hom.acbr.api.br · produção → prod.acbr.api.br. Opcionais: a app sobe sem
  // eles; chamadas ACBr falham com mensagem clara se o ambiente usado não tiver credencial.
  ACBR_CLIENT_ID_HOM: z.string().optional(),
  ACBR_CLIENT_SECRET_HOM: z.string().optional(),

  // ── IA · Magic Load da Factura Proforma (08/08/2026) ──────────────────────────────────
  // Espelhadas do RepOne, que usa as três em produção no módulo `smart-order`.
  // Divisão de papéis herdada de lá, e não é arbitrária:
  //   · OPENAI    → lê o TEXTO extraído do PDF (caminho normal, barato)
  //   · GEMINI    → fallback de VISÃO quando o PDF não tem texto (escaneado). A OpenAI não
  //                 aceita PDF via `image_url`; a Gemini aceita.
  //   · ANTHROPIC → reservada; ainda sem uso aqui.
  // Todas OPCIONAIS: sem chave, o Magic Load se desliga e a colagem manual continua valendo.
  OPENAI_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  // PADRÃO DA FAMÍLIA SoftHam (emissor, salesspot, graficas, studio): o par SEM sufixo é
  // o de PRODUÇÃO; `_HOM` é homologação. O AduanExp tinha inventado `_PROD`, nome que não
  // existe em nenhum outro sistema — e por isso não achava a credencial que já estava no
  // `.env`. `_PROD` fica aceito como override, mas o padrão é o par sem sufixo.
  ACBR_CLIENT_ID: z.string().optional(),
  ACBR_CLIENT_SECRET: z.string().optional(),
  ACBR_CLIENT_ID_PROD: z.string().optional(),
  ACBR_CLIENT_SECRET_PROD: z.string().optional(),

  // Chave de servidor p/ cifrar (AES-256-GCM, shared/utils/crypto.ts) a senha do
  // certificado A1 persistido em config_certificado (mTLS local da DU-E — ver
  // docs/DUE_BLUEPRINT.md §5). ⚠ OBRIGATÓRIO trocar em produção (default é só p/ DEV).
  CERT_SECRET_KEY: z.string().min(16).default('dev-cert-key-troque-em-producao'),

  // ── DU-E (docs/DUE_BLUEPRINT.md §1/§4) ──
  // DUE_MOCK=1 curto-circuita o cliente Siscomex (sem rede/cert) p/ dev/teste.
  // Aceita SÓ '1' de propósito: espelha exatamente o gate do siscomex.client
  // (process.env.DUE_MOCK === '1') — qualquer outro valor = mock desligado.
  DUE_MOCK: z.preprocess((v) => v === '1', z.boolean()),
  // Chave de SERVIDOR da trava dupla do POST /due/:id/registrar (a outra chave é
  // config_due.registro_habilitado, por tenant). Default false — decisão do dono §1.
  DUE_REGISTRO_HABILITADO: z.preprocess((v) => v === '1' || v === 'true' || v === true, z.boolean()),
});

function load() {
  const r = schema.safeParse(process.env);
  if (!r.success) {
    console.error('❌ Variáveis de ambiente inválidas:');
    for (const i of r.error.issues) console.error(`   → ${i.path.join('.')}: ${i.message}`);
    process.exit(1);
  }
  return r.data;
}

export const env = load();
export type Env = z.infer<typeof schema>;
