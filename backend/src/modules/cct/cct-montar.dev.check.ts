// Ensaio da montagem CCT contra o tenant de DEV (só leitura, transação READ ONLY + ROLLBACK).
//   npx tsx src/modules/cct/cct-montar.dev.check.ts [tenant=softhamdev]
// Não chama o Portal. Mostra, por MIC, as pendências em português ou o resumo/XML que seria enviado.
import 'dotenv/config';
import { Client } from 'pg';
import { montarManifestacao } from './cct-montar';

(async () => {
  const tenant = process.argv[2] || 'softhamdev';
  if (!/^[a-z0-9_]+$/.test(tenant)) throw new Error('tenant inválido');
  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  await c.connect();
  await c.query(`SET search_path TO "${tenant}", public`);
  await c.query('BEGIN READ ONLY');
  const db: any = { query: (s: string, p?: any[]) => c.query(s, p) };
  try {
    const mics = (await c.query(`SELECT id, numero FROM mic ORDER BY data DESC LIMIT 10`)).rows;
    for (const m of mics) {
      const r = await montarManifestacao(db, m.id, 'validacao');
      console.log(`\n== MIC ${m.numero}: ${r.pendencias.length ? `${r.pendencias.length} pendência(s)` : 'PRONTO'}`);
      for (const p of r.pendencias) console.log('   -', p);
      if (r.resumo) console.log('  ', JSON.stringify(r.resumo));
    }
  } finally {
    await c.query('ROLLBACK'); await c.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
