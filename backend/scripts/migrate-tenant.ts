/**
 * Aplica um arquivo SQL (DDL) dentro do schema de UM tenant.
 * Uso:  tsx scripts/migrate-tenant.ts <schema> <arquivo.sql>
 * Ex.:  tsx scripts/migrate-tenant.ts softhamdev ../db/fase1_nucleo.sql
 *
 * Pré-requisito (uma vez, em public): db/bootstrap_public_extensions.sql (pg_trgm em public).
 */
import fs from 'fs';
import path from 'path';
import { pool } from '../src/config/database';

async function main() {
  const [schema, file] = process.argv.slice(2);
  if (!schema || !file) {
    console.error('Uso: tsx scripts/migrate-tenant.ts <schema> <arquivo.sql>');
    process.exit(1);
  }
  const sql = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
  const c = await pool.connect();
  try {
    await c.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
    await c.query(`SET search_path TO "${schema}", public`);
    await c.query(sql);
    console.log(`✅ Aplicado "${file}" em "${schema}"`);
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => { console.error('❌', e.message); process.exit(1); });
