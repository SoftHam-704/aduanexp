import { Pool, PoolClient } from 'pg';
import { env } from './env';

const IS_DEV = env.NODE_ENV !== 'production';
const INTERNAL_IP_RE = /^10\.|^172\.(1[6-9]|2[0-9]|3[12])\.|^192\.168\./;

// Master (control-plane compartilhado da família SoftHam). Fallback p/ as credenciais
// do banco principal (mesmo servidor) — evita ter que editar o .env do servidor.
const MASTER_DB_HOST = process.env.MASTER_DB_HOST || env.DB_HOST;
const MASTER_DB_PORT = Number(process.env.MASTER_DB_PORT) || env.DB_PORT;
const MASTER_DB_NAME = process.env.MASTER_DB_NAME || 'salesmasters_master';
const MASTER_DB_USER = process.env.MASTER_DB_USER || env.DB_USER;
const MASTER_DB_PASSWORD = process.env.MASTER_DB_PASSWORD || env.DB_PASSWORD;

/**
 * 1. POOL PRINCIPAL (operacional — mastersexport, schema-per-tenant).
 * Cada query roda com `SET search_path TO "<schema>", public`.
 * NUMERIC volta como string do driver pg → normalizar na entrada (ver shared/utils/numeric).
 */
export const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  max: 5, // enxuto: cluster compartilhado (webadmin, 100 conns) — ver database.ts pool hygiene
  idleTimeoutMillis: 120000, // 11/11/2026: era 20s — cada clique após uma pausa reabria conexão e, com o cluster perto dos 100, esperava vaga até o timeout de 6s
  connectionTimeoutMillis: 6000,
});

/**
 * 2. POOL MASTER (porteiro — salesmasters_master.empresas). Resolve CNPJ → tenant.
 */
export const masterPool = new Pool({
  host: MASTER_DB_HOST,
  port: MASTER_DB_PORT,
  database: MASTER_DB_NAME,
  user: MASTER_DB_USER,
  password: MASTER_DB_PASSWORD,
  max: 3, // enxuto: control-plane leve (porteiro)
  idleTimeoutMillis: 120000, // 11/11/2026: era 20s — cada clique após uma pausa reabria conexão e, com o cluster perto dos 100, esperava vaga até o timeout de 6s
  connectionTimeoutMillis: 6000,
});

pool.query('SELECT 1')
  .then(() => console.log(`✅ DB operacional conectado (${env.DB_NAME})`))
  .catch((e) => console.error('❌ Erro DB operacional:', e.message));
masterPool.query('SELECT 1')
  .then(() => console.log(`✅ DB master conectado (${MASTER_DB_NAME})`))
  .catch((e) => console.error('❌ Erro DB master:', e.message));

/**
 * 3. GERENCIADOR DE POOLS DE TENANT — cacheia pools por string de conexão
 *    e indexa por empresaId (do master) p/ o tenantMiddleware reusar.
 */
const tenantPools = new Map<string, Pool>();
const tenantPoolByEmpresa = new Map<number, Pool>();

export function getTenantPool(dbConfig: { host: string; port?: number; database: string; user: string; password?: string }): Pool {
  const key = `${dbConfig.host}:${dbConfig.port || 5432}:${dbConfig.database}:${dbConfig.user}`;
  const cached = tenantPools.get(key);
  if (cached) return cached;
  const np = new Pool({
    host: dbConfig.host,
    port: dbConfig.port || 5432,
    database: dbConfig.database,
    user: dbConfig.user,
    password: dbConfig.password || '',
    max: 4, // enxuto: N tenants × pool no cluster compartilhado (100 conns)
    idleTimeoutMillis: 120000, // 11/11/2026: era 20s — cada clique após uma pausa reabria conexão e, com o cluster perto dos 100, esperava vaga até o timeout de 6s
    connectionTimeoutMillis: 6000,
  });
  tenantPools.set(key, np);
  return np;
}

export function registerTenantPool(empresaId: number, tenantPool: Pool): void {
  tenantPoolByEmpresa.set(empresaId, tenantPool);
}

/** Aplica o redirect DEV (IP interno / host do master → host público). */
export function devHostRedirect(host: string, port: number): { host: string; port: number } {
  if (IS_DEV && (INTERNAL_IP_RE.test(host) || host === MASTER_DB_HOST)) {
    return { host: MASTER_DB_HOST, port: MASTER_DB_PORT };
  }
  return { host, port };
}

/**
 * Resolve o pool do tenant: cache por empresaId → senão busca a config no master
 * pelo CNPJ, aplica o redirect DEV e cria/cacheia o pool. Usado pelo tenantMiddleware.
 */
export async function resolvePoolForEmpresa(empresaId: number | undefined, cnpj: string | undefined): Promise<Pool | null> {
  if (empresaId) {
    const cached = tenantPoolByEmpresa.get(empresaId);
    if (cached) return cached;
  }
  if (!cnpj) return null;
  try {
    const r = await masterPool.query(
      `SELECT id, db_host, db_nome, db_usuario, db_senha, db_porta
         FROM empresas
        WHERE regexp_replace(cnpj,'[^0-9]','','g') = $1 AND status = 'ATIVO' LIMIT 1`,
      [String(cnpj).replace(/\D/g, '')],
    );
    if (!r.rows.length) return null;
    const e = r.rows[0];
    const { host, port } = devHostRedirect(e.db_host, e.db_porta || 5432);
    const rp = getTenantPool({ host, port, database: e.db_nome, user: e.db_usuario, password: e.db_senha || '' });
    const id = empresaId ?? e.id;
    if (id) registerTenantPool(id, rp);
    return rp;
  } catch (err: any) {
    console.error('❌ [TENANT] Falha ao resolver pool:', err.message);
    return null;
  }
}

// Log de consultas lentas (sem pg_stat_statements / sem restart). Limiar = env.SLOW_QUERY_MS (0 desliga).
const SLOW_MS = env.SLOW_QUERY_MS;
const isControle = (t: string) => /^\s*(SET|RESET|BEGIN|COMMIT|ROLLBACK)\b/i.test(t);
function logSlow(text: string, ms: number, schema: string) {
  if (!SLOW_MS || ms < SLOW_MS || isControle(text)) return;
  const sql = text.replace(/\s+/g, ' ').trim().slice(0, 240);
  console.warn(`🐢 SLOW ${ms}ms [${schema}] ${sql}`);
}

export interface TenantDB {
  query: (text: string, params?: any[]) => Promise<any>;
  transaction: <T>(fn: (c: PoolClient) => Promise<T>) => Promise<T>;
}

/** Cria o acesso ao tenant: usa o pool do tenant (multi-DB) se fornecido, senão o pool operacional. */
export function createTenantDB(schema: string, tenantPool?: Pool): TenantDB {
  // I1: defesa em profundidade — o schema é interpolado no SET search_path; só aceita nome simples.
  if (!/^[a-zA-Z0-9_]+$/.test(schema)) throw new Error(`Schema de tenant inválido: "${schema}".`);
  const targetPool = tenantPool ?? pool;
  return {
    query: async (text, params = []) => {
      const c = await targetPool.connect();
      try {
        await c.query(`SET search_path TO "${schema}", public`);
        const t0 = Date.now();
        const r = await c.query(text, params);
        logSlow(text, Date.now() - t0, schema);
        return r;
      } finally {
        await c.query('RESET search_path').catch(() => {});
        c.release();
      }
    },
    transaction: async (fn) => {
      const c = await targetPool.connect();
      // Instrumenta o client da transação p/ cronometrar cada query interna.
      const orig = c.query.bind(c);
      (c as any).query = (text: any, params?: any) => {
        if (typeof text !== 'string') return orig(text, params);
        const t0 = Date.now();
        const p = orig(text, params);
        return Promise.resolve(p).then((r) => { logSlow(text, Date.now() - t0, schema); return r; });
      };
      try {
        await c.query(`SET search_path TO "${schema}", public`);
        await c.query('BEGIN');
        const r = await fn(c);
        await c.query('COMMIT');
        return r;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        (c as any).query = orig;
        await c.query('RESET search_path').catch(() => {});
        c.release();
      }
    },
  };
}
