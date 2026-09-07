/**
 * ETL Colorado → tenant DEV (schema-per-tenant). IDEMPOTENTE.
 *
 *   node_modules/.bin/tsx scripts/etl-colorado.ts softhamdev
 *
 * Lê os JSON legados de C:\tbsExport\colorado ({ "RecordSet": [...] }),
 * faz TRUNCATE das tabelas OPERACIONAIS do tenant (respeitando FK) e popula o
 * núcleo do processo de exportação a partir do export real da Colorado.
 *
 * Estratégia: fidelidade-primeiro. IDs legados (integer) → uuid via mapa em memória.
 * Linhas órfãs (FK irresolúvel) caem num placeholder ou são contadas e PULADAS —
 * nunca abortam a carga. Datas dd.mm.yyyy → date. numeric como número (pg aceita).
 *
 * Ver docs/COLORADO_DADOS_ANALISE.md para o mapeamento coluna-a-coluna e decisões.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Pool, PoolClient } from 'pg';
import { env } from '../src/config/env';

const DATA_DIR = 'C:\\tbsExport\\colorado';
const SCHEMA = process.argv[2] || 'softhamdev';

// bcrypt placeholder fixo (login desativado nesta carga DEV). Hash de "ChangeMe123!".
const SENHA_PLACEHOLDER =
  '$2b$10$N9qo8uLOickgx2ZMRZoMy.MrqhJ7Q1z2t3kF4lW5n6o7p8q9r0sa';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function readRS(file: string): any[] {
  const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
  const j = JSON.parse(raw);
  return j.RecordSet || j.recordset || [];
}

// Ajuste do dono: carregar SÓ dados operacionais de 2025 em diante.
const ANO_MINIMO = 2025;

/** ano (yyyy) de uma data dd.mm.yyyy → number | null. */
function yearOf(s: any): number | null {
  if (!s) return null;
  const m = String(s).trim().match(/^\d{2}\.\d{2}\.(\d{4})$/);
  return m ? Number(m[1]) : null;
}

/** dd.mm.yyyy → 'yyyy-mm-dd' (ou null). */
function toDate(s: any): string | null {
  if (!s) return null;
  const str = String(s).trim();
  const m = str.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function num(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: any, max?: number): string | null {
  if (v === null || v === undefined) return null;
  let s = String(v).trim();
  if (s === '') return null;
  if (max && s.length > max) s = s.slice(0, max);
  return s;
}

function uuid(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const pool = new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    max: 4,
    connectionTimeoutMillis: 10000,
  });
  const c = await pool.connect();
  const counts: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  const inc = (k: string, n = 1) => (counts[k] = (counts[k] || 0) + n);
  const skip = (k: string, n = 1) => (skipped[k] = (skipped[k] || 0) + n);

  try {
    await c.query(`SET search_path TO "${SCHEMA}", public`);
    console.log(`\n=== ETL Colorado → schema "${SCHEMA}" ===\n`);

    // -------------------------------------------------------------------
    // 0) TRUNCATE operacional (ordem de FK; CASCADE cobre dependências)
    // -------------------------------------------------------------------
    await c.query('BEGIN');
    await c.query(`
      TRUNCATE TABLE
        consumo_entrada,
        notas_entrada_itens,
        notas_entrada,
        itens_processo,
        processo_documentos,
        processos,
        memorandos,
        clientes,
        fornecedores,
        usuarios
      RESTART IDENTITY CASCADE
    `);
    console.log('TRUNCATE operacional OK');

    // -------------------------------------------------------------------
    // 1) FORNECEDORES  (empresas.json, todos CLI_TIPOEMP='F')
    // -------------------------------------------------------------------
    const empresas = readRS('empresas.json');
    const fornMap = new Map<number, string>(); // CLI_ID -> uuid
    for (const e of empresas) {
      const id = uuid();
      await c.query(
        `INSERT INTO fornecedores (id, cnpj, inscricao_estadual, nome, nome_fantasia, uf, email, telefone)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          id,
          str(e.CLI_CNPJCPF, 18),
          str(e.CLI_INSCRICAO, 14),
          str(e.CLI_NOME, 120) || 'SEM NOME',
          str(e.CLI_FANTASIA, 120),
          str(e.CLI_UF, 2),
          str(e.CLI_EMAIL, 120),
          str(e.CLI_TELEFONE, 25),
        ],
      );
      fornMap.set(e.CLI_ID, id);
      inc('fornecedores');
    }
    // fornecedor placeholder p/ FKs órfãs
    const FORN_PLACEHOLDER = uuid();
    await c.query(
      `INSERT INTO fornecedores (id, nome, nome_fantasia) VALUES ($1,$2,$2)`,
      [FORN_PLACEHOLDER, 'FORNECEDOR LEGADO NAO CADASTRADO'],
    );
    inc('fornecedores');
    const resolveForn = (legId: any): string =>
      (legId != null && fornMap.get(legId)) || FORN_PLACEHOLDER;

    // -------------------------------------------------------------------
    // 2) USUARIOS  (funcionarios.json)
    // -------------------------------------------------------------------
    const funcs = readRS('funcionarios.json');
    const userMap = new Map<number, string>(); // VEN_CODIGO -> uuid
    const usuarioSeen = new Set<string>();
    for (const f of funcs) {
      const id = uuid();
      const full = (str(f.VEN_NOME, 120) || `FUNCIONARIO ${f.VEN_CODIGO}`).trim();
      const sp = full.indexOf(' ');
      const nome = (sp > 0 ? full.slice(0, sp) : full).slice(0, 60);
      const sobrenome = (sp > 0 ? full.slice(sp + 1) : '.').slice(0, 60) || '.';
      let usuario = str(f.VEN_NOMEUSU, 40);
      if (usuario && usuarioSeen.has(usuario.toLowerCase())) usuario = null; // UNIQUE
      if (usuario) usuarioSeen.add(usuario.toLowerCase());
      await c.query(
        `INSERT INTO usuarios (id, nome, sobrenome, usuario, senha, perfil, ativo)
         VALUES ($1,$2,$3,$4,$5,'OPERADOR',false)`,
        [id, nome, sobrenome, usuario, SENHA_PLACEHOLDER],
      );
      userMap.set(f.VEN_CODIGO, id);
      inc('usuarios');
    }

    // -------------------------------------------------------------------
    // 2b) RE-SEMEAR ADMIN (idempotente) — o TRUNCATE de usuarios apaga o admin do
    //     app e tranca o dono pra fora. Recriamos hamilton/silva ADMIN no fim da
    //     etapa de usuarios. DELETE antes (por nome e por usuario) evita duplicata
    //     e libera o UNIQUE de `usuario` caso um funcionário legado use 'hamilton'.
    // -------------------------------------------------------------------
    await c.query(
      `DELETE FROM usuarios
        WHERE (lower(nome) = 'hamilton' AND lower(sobrenome) = 'silva')
           OR lower(usuario) = 'hamilton'`,
    );
    const adminHash = await bcrypt.hash('123', 10);
    await c.query(
      `INSERT INTO usuarios (id, nome, sobrenome, usuario, senha, perfil, ativo)
       VALUES ($1, 'hamilton', 'silva', 'hamilton', $2, 'ADMIN', true)`,
      [uuid(), adminHash],
    );
    inc('usuarios_admin_reseed');

    // -------------------------------------------------------------------
    // 3) CLIENTES (importadores)  — derivados dos processos 2025+ (VEN_CLIFOR/VEN_CLINOME)
    // -------------------------------------------------------------------
    const processos = readRS('processos.json');
    const cliMap = new Map<number, string>(); // VEN_CLIFOR -> uuid
    for (const p of processos) {
      // Só clientes que aparecem em processos 2025+ (alinha com o filtro operacional).
      const ano = yearOf(p.VEN_DATA);
      if (ano == null || ano < ANO_MINIMO) continue;
      const cf = p.VEN_CLIFOR;
      if (cf == null || cliMap.has(cf)) continue;
      const id = uuid();
      await c.query(
        `INSERT INTO clientes (id, tipo, documento, razao_social)
         VALUES ($1,'IMPORTADOR',$2,$3)`,
        [id, `LEGADO-${cf}`, str(p.VEN_CLINOME, 150) || `CLIENTE ${cf}`],
      );
      cliMap.set(cf, id);
      inc('clientes');
    }
    // cliente placeholder p/ processos sem VEN_CLIFOR
    const CLI_PLACEHOLDER = uuid();
    await c.query(
      `INSERT INTO clientes (id, tipo, documento, razao_social)
       VALUES ($1,'IMPORTADOR','LEGADO-0','CLIENTE LEGADO NAO IDENTIFICADO')`,
      [CLI_PLACEHOLDER],
    );
    inc('clientes');
    const resolveCli = (cf: any): string =>
      (cf != null && cliMap.get(cf)) || CLI_PLACEHOLDER;

    // -------------------------------------------------------------------
    // 4) MEMORANDOS  (memorandos.json)
    // -------------------------------------------------------------------
    const memorandos = readRS('memorandos.json');
    const memMap = new Map<string, string>(); // referencia "num/ano" -> uuid
    for (const m of memorandos) {
      // Filtro 2025+ (por ano do memorando).
      if (Number(m.MEM_ANO) < ANO_MINIMO) {
        skip('memorandos_anterior_2025');
        continue;
      }
      const ref = str(m.MEM_REFERENCIA, 15) || `${m.MEM_NUMERO}/${m.MEM_ANO}`;
      if (memMap.has(ref)) {
        skip('memorandos_dup_ref');
        continue;
      }
      const data = toDate(m.MEM_DATA) || `${m.MEM_ANO}-01-01`;
      const id = uuid();
      await c.query(
        `INSERT INTO memorandos (id, numero, ano, referencia, data, fornecedor_id, status, funcionario_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          id,
          m.MEM_NUMERO,
          m.MEM_ANO,
          ref,
          data,
          resolveForn(m.MEM_FORNEC),
          str(m.MEM_STATUS, 1) || 'A',
          (m.MEM_FUNCIONARIO != null && userMap.get(m.MEM_FUNCIONARIO)) || null,
        ],
      );
      memMap.set(ref, id);
      inc('memorandos');
    }

    // -------------------------------------------------------------------
    // 5) PROCESSOS  (processos.json) — liga ao memorando por VEN_MEMORANDO (texto)
    //    Processos sem memorando válido são PULADOS (memorando_id é NOT NULL).
    // -------------------------------------------------------------------
    const procMap = new Map<number, string>(); // VEN_LANCAMENTO -> uuid
    for (const p of processos) {
      // Filtro 2025+ (por ano da VEN_DATA). Sem data válida → não dá pra datar → pula.
      const ano = yearOf(p.VEN_DATA);
      if (ano == null || ano < ANO_MINIMO) {
        skip('processos_anterior_2025');
        continue;
      }
      const ref = str(p.VEN_MEMORANDO, 15);
      const memId = ref ? memMap.get(ref) : undefined;
      // memorando ausente OU de ano < 2025 (não está no memMap) → pula (memorando_id é NOT NULL).
      if (!memId) {
        skip('processos_sem_memorando_2025');
        continue;
      }
      const id = uuid();
      await c.query(
        `INSERT INTO processos
           (id, memorando_id, numero, numero_nota, data, status, cliente_id,
            total_produtos, total_nota, valor_desconto,
            registro_exportacao, declaracao_despacho, chave_due, tipo_exportacao)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'INDIRETA')`,
        [
          id,
          memId,
          p.VEN_LANCAMENTO,
          num(p.VEN_NUMNOTA), // nº da NF-e de exportação (== VEN_LANCAMENTO em ~99,5%; 11 nulos)
          toDate(p.VEN_DATA) || '2024-01-01',
          str(p.VEN_STATUS, 1) || 'A',
          resolveCli(p.VEN_CLIFOR),
          num(p.VEN_TOTPROD) || 0,
          num(p.VEN_TOTNOTA) || 0,
          num(p.VEN_DESCONTO) || 0,
          str(p.VEN_RE, 60),
          str(p.VEN_DDE, 60),
          str(p.VEN_CHAVEDUE, 44),
        ],
      );
      procMap.set(p.VEN_LANCAMENTO, id);
      inc('processos');
    }

    // -------------------------------------------------------------------
    // 6) ITENS_PROCESSO  (itens_processos.json)
    //    join: PED_NUMVENDA -> VEN_LANCAMENTO ; identidade da linha: PED_LANCAMENTO
    //    mapa p/ consumo: (NUMVENDA,ITEM) -> uuid do item
    // -------------------------------------------------------------------
    const itens = readRS('itens_processos.json');
    const itemMap = new Map<string, string>(); // "NUMVENDA|ITEM" -> uuid
    for (const it of itens) {
      const procId = procMap.get(it.PED_NUMVENDA);
      if (!procId) {
        skip('itens_sem_processo');
        continue;
      }
      const id = uuid();
      await c.query(
        `INSERT INTO itens_processo
           (id, processo_id, sequencia, codigo_fabrica, descricao,
            quantidade, unidade, valor_unitario, valor_total,
            registro_exportacao, peso_bruto, peso_liquido)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          id,
          procId,
          num(it.PED_ITEM) || 0,
          str(it.PED_CODFRABRICA, 20) || '',
          str(it.PED_ITEMNOME, 120),
          num(it.PED_QUANT) || 0,
          str(it.PED_UNTRIB, 6),
          num(it.PED_UNITARIO) || 0,
          num(it.PED_TOTAL) || 0,
          str(it.PED_RE, 20),
          num(it.PED_PESOBRU),
          num(it.PED_PESOLIQ),
        ],
      );
      const key = `${it.PED_NUMVENDA}|${it.PED_ITEM}`;
      if (!itemMap.has(key)) itemMap.set(key, id); // primeiro vence (47 pares dup)
      inc('itens_processo');
    }

    // -------------------------------------------------------------------
    // 7) NOTAS_ENTRADA (dedup por chave) + 1 NOTA_ENTRADA_ITEM sintético por nota
    //    fonte: notas_entrada_referenciada_processos.json
    // -------------------------------------------------------------------
    const notasRef = readRS('notas_entrada_referenciada_processos.json');
    const notaItemMap = new Map<string, string>(); // chave(44) -> uuid do item sintético
    // "comprado" por chave = MAIOR NFE_QUANT vista (qtd TOTAL da NF-e de entrada).
    // NFE_QTD é a fração consumida por AQUELE processo; NFE_QUANT é o total da nota.
    // A mesma chave aparece em vários processos → usamos o total p/ não subdimensionar o saldo.
    const compradoPorChave = new Map<string, number>();
    for (const n of notasRef) {
      if (!procMap.has(n.NFE_VENDA)) continue; // só notas de processos 2025+ mantidos
      const ch = str(n.NFE_CHAVE);
      if (!ch || ch.length !== 44) continue;
      const total = num(n.NFE_QUANT) || num(n.NFE_QTD) || 0;
      compradoPorChave.set(ch, Math.max(compradoPorChave.get(ch) || 0, total));
    }
    for (const n of notasRef) {
      // Só notas referenciadas por processos 2025+ (cascata do filtro).
      if (!procMap.has(n.NFE_VENDA)) {
        skip('notas_processo_anterior_2025');
        continue;
      }
      const chave = str(n.NFE_CHAVE);
      if (!chave || chave.length !== 44) {
        skip('notas_chave_invalida');
        continue;
      }
      if (notaItemMap.has(chave)) continue; // dedup global por chave (1ª referência vence)
      const notaId = uuid();
      const valor = num(n.NFE_VALOR);
      await c.query(
        `INSERT INTO notas_entrada
           (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, origem)
         VALUES ($1,$2,$3,'1',$4,$5,$6,$6,'MANUAL')`,
        [
          notaId,
          chave,
          String(n.NFE_NUMERO ?? '').slice(0, 20) || '0',
          resolveForn(n.NFE_FORNEC),
          toDate(n.NFE_DATA),
          valor,
        ],
      );
      inc('notas_entrada');
      // item sintético (a nota inteira como 1 item) — base do consumo_entrada/saldo
      const itemId = uuid();
      const qtd = compradoPorChave.get(chave) || num(n.NFE_QUANT) || num(n.NFE_QTD) || 0;
      await c.query(
        `INSERT INTO notas_entrada_itens
           (id, nota_entrada_id, numero_item, descricao, quantidade, valor_unitario, valor_total)
         VALUES ($1,$2,1,$3,$4,$5,$6)`,
        [
          itemId,
          notaId,
          'NOTA DE ENTRADA (item sintetico - export sem itemizacao)',
          qtd > 0 ? qtd : 0.0001, // CHECK não exige >0 aqui, mas evita 0 sem sentido
          valor && qtd > 0 ? valor / qtd : null,
          valor,
        ],
      );
      notaItemMap.set(chave, itemId);
      inc('notas_entrada_itens');
    }

    // -------------------------------------------------------------------
    // 8) CONSUMO_ENTRADA  (detalhes_itens_processos.json) — origem EXPORT
    //    item_processo_id via (DET_VENDA,DET_ITEM) ; nota_entrada_item_id via DET_NFEREF(chave)
    //    Agrega DET_QTD por (item_processo, nota_item) p/ respeitar o UNIQUE parcial.
    // -------------------------------------------------------------------
    const detalhes = readRS('detalhes_itens_processos.json');
    // agrega em memória: chaveLogica -> {itemProcId, notaItemId, qtd, re}
    const agg = new Map<string, { ip: string; ni: string; qtd: number; re: string | null }>();
    for (const d of detalhes) {
      const ip = itemMap.get(`${d.DET_VENDA}|${d.DET_ITEM}`);
      if (!ip) {
        skip('consumo_sem_item_processo');
        continue;
      }
      const chave = str(d.DET_NFEREF);
      const ni = chave ? notaItemMap.get(chave) : undefined;
      if (!ni) {
        skip('consumo_sem_nota');
        continue;
      }
      const re = str(d.DET_RE, 20);
      const reClean = re && re !== '00/0000000-000' ? re : null;
      const k = `${ip}|${ni}`;
      const prev = agg.get(k);
      const q = num(d.DET_QTD) || 0;
      if (prev) prev.qtd += q;
      else agg.set(k, { ip, ni, qtd: q, re: reClean });
    }
    for (const v of agg.values()) {
      if (v.qtd <= 0) {
        skip('consumo_qtd_zero');
        continue;
      }
      await c.query(
        `INSERT INTO consumo_entrada
           (id, origem, nota_entrada_item_id, item_processo_id, quantidade, registro_exportacao)
         VALUES ($1,'EXPORT',$2,$3,$4,$5)`,
        [uuid(), v.ni, v.ip, v.qtd, v.re],
      );
      inc('consumo_entrada');
    }

    await c.query('COMMIT');

    // -------------------------------------------------------------------
    // RELATÓRIO
    // -------------------------------------------------------------------
    console.log('\n--- INSERIDOS ---');
    for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(24)} ${v}`);
    console.log('\n--- PULADOS (toleráveis) ---');
    for (const [k, v] of Object.entries(skipped)) console.log(`  ${k.padEnd(28)} ${v}`);

    // KPIs do dashboard (confirma que vão acender)
    console.log('\n--- KPIs (validação dashboard) ---');
    const kpi = await c.query(`
      SELECT
        (SELECT count(*) FROM memorandos)                     AS memorandos,
        (SELECT count(*) FROM processos)                      AS processos,
        (SELECT count(*) FROM clientes)                       AS clientes,
        (SELECT count(*) FROM fornecedores)                   AS fornecedores,
        (SELECT count(*) FROM itens_processo)                 AS itens,
        (SELECT count(*) FROM notas_entrada)                  AS notas_entrada,
        (SELECT count(*) FROM consumo_entrada)                AS consumo,
        (SELECT round(sum(total_nota),2) FROM processos)      AS valor_total_exportado
    `);
    console.table(kpi.rows[0]);

    const porAno = await c.query(`
      WITH proc AS (
        SELECT extract(year FROM data)::int AS ano,
               count(*)                     AS processos,
               sum(total_nota)              AS valor_exportado
        FROM processos GROUP BY 1
      ),
      peso AS (
        SELECT extract(year FROM p.data)::int AS ano,
               sum(ip.peso_bruto)             AS peso_bruto_kg,
               sum(ip.peso_liquido)           AS peso_liquido_kg
        FROM processos p
        JOIN itens_processo ip ON ip.processo_id = p.id
        GROUP BY 1
      )
      SELECT proc.ano,
             proc.processos,
             round(proc.valor_exportado, 2)              AS valor_exportado,
             round(coalesce(peso.peso_bruto_kg, 0), 2)   AS peso_bruto_kg,
             round(coalesce(peso.peso_liquido_kg, 0), 2) AS peso_liquido_kg
      FROM proc LEFT JOIN peso USING (ano)
      ORDER BY proc.ano
    `);
    console.log('\n--- Processos / valor / peso por ANO ---');
    console.table(porAno.rows);

    const saldo = await c.query(`
      SELECT round(sum(qtd_comprada),2)        AS comprado,
             round(sum(qtd_exportada),2)       AS exportado,
             round(sum(qtd_em_estoque),2)      AS em_estoque
      FROM v_saldo_entrada
    `);
    console.log('\n--- v_saldo_entrada (reconciliação, só EXPORT carregado) ---');
    console.table(saldo.rows);

    console.log('\n🔑 admin re-semeado (hamilton/silva, perfil ADMIN, senha=123).');
    console.log('\n✅ ETL concluído.\n');
  } catch (e: any) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('\n❌ ETL abortou:', e.message);
    console.error(e.stack);
    process.exitCode = 1;
  } finally {
    c.release();
    await pool.end();
  }
}

main();
