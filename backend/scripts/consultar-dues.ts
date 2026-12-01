/**
 * Consulta automática das DU-Es no Portal Único (25/11/2026) — o "Consultar" sem clique.
 *
 * Para cada empresa ATIVA do AduanExp (master.empresas com db_nome = DB_NAME), consulta no Portal
 * as DU-Es que ainda andam: com número, NÃO averbadas e NÃO canceladas, registradas nos últimos
 * DIAS dias. Usa exatamente o caminho do botão (sincronizarDue → aplicarConsultaDue + espelho no
 * processo), então a tela mostra a averbação de manhã sem ninguém apertar nada.
 *
 * Uso (no servidor, a partir de backend/):
 *   node dist/scripts/consultar-dues.js                 → só PRODUÇÃO (o que vale perante a Receita)
 *   node dist/scripts/consultar-dues.js --validacao     → inclui as de validação (teste)
 *   node dist/scripts/consultar-dues.js --ensaio        → só lista o que consultaria, sem chamar o Portal
 *
 * Cuidados:
 *   - O Portal limita acessos por hora e funcionalidade (bloqueio 1h → 6h → 24h na reincidência,
 *     e o bloqueio cai no USUÁRIO dono da chave). Teto de MAX_POR_EMPRESA consultas por empresa por
 *     execução e 1 autenticação por empresa (a sessão é reaproveitada pelo siscomex.client).
 *   - Fila que GIRA: ordena por atualizado_em (a consulta bem-sucedida atualiza), então as que acabaram de
 *     ser consultadas vão para o fim e DU-E nova não fica de fora quando há mais que o teto.
 *   - Averbadas: reconsultadas 1×/semana por 30 dias após a averbação (exigência pós-averbação — 26/11/2026).
 *   - NÃO consulta REGISTRADA_LOCAL_PENDENTE: nela um 404 rebaixa a DU-E (decisão que pede gente olhando —
 *     um 404 de gateway de madrugada apagaria o número). Essa fica no botão Consultar.
 *   - Falha numa DU-E não para as outras; credencial recusada ou limite de acessos pulam SÓ a empresa
 *     (cada empresa tem a sua chave, e o bloqueio do Portal é por usuário).
 *   - Uma conexão por pool; tudo encerrado no fim.
 */
import { masterPool, pool, resolvePoolForEmpresa, createTenantDB } from '../src/config/database';
import { env } from '../src/config/env';
import { sincronizarDue } from '../src/modules/due/due.controller';
import { SiscomexError } from '../src/modules/due/siscomex.client';
import { identidadeDaCredencial } from '../src/modules/due/due-credencial';
import { hashPessoa } from '../src/modules/due/due-conciliacao';

const DIAS = 120;
const MAX_POR_EMPRESA = 40;
// 26/11/2026 (plano DU-E, 2.3): o limite de acessos do Portal é POR PESSOA (dona da chave de acesso),
// e uma pessoa pode responder por várias empresas. O orçamento e o bloqueio são contados por pessoa
// ao longo da rodada inteira: se o Portal bloquear a pessoa numa empresa, as outras empresas dela
// também param — insistir agrava o bloqueio (1h → 6h → 24h).
const MAX_POR_PESSOA = 40;
const usoPorPessoa = new Map<string, number>();
const pessoasBloqueadas = new Set<string>();
const args = process.argv.slice(2);
const VALIDACAO = args.includes('--validacao');
const ENSAIO = args.includes('--ensaio');

async function main(): Promise<number> {
  const ini = Date.now();
  console.log(`[consultar-dues] ${new Date().toISOString()} · ${ENSAIO ? 'ENSAIO' : 'CONSULTA'} · ambientes: ${VALIDACAO ? 'produção + validação' : 'produção'}`);
  const empresas = (await masterPool.query(
    `SELECT DISTINCT ON (db_schema) id, cnpj, db_schema FROM empresas
      WHERE db_nome = $1 AND status = 'ATIVO' AND db_schema IS NOT NULL AND db_schema <> ''
      ORDER BY db_schema, id`, [env.DB_NAME])).rows;
  let consultadas = 0, mudaram = 0, falhas = 0;
  for (const emp of empresas) {
    const schema = String(emp.db_schema);
    try {
      const r = await consultarEmpresa(emp, schema);
      consultadas += r.consultadas; mudaram += r.mudaram; falhas += r.falhas;
    } catch (e: any) {
      // Um problema numa empresa não derruba as outras.
      falhas++; console.log(`  ${schema}: ERRO — ${String(e?.message || e).slice(0, 300)}`);
    }
  }
  console.log(`[consultar-dues] fim · consultadas ${consultadas} · mudaram ${mudaram} · falhas ${falhas} · ${Date.now() - ini} ms`);
  return falhas ? 1 : 0;
}

/** Credencial ausente/recusada: vale para a empresa toda. Pelo STATUS e pelos códigos da plataforma,
 *  não por palavra solta ("chave" aparece em mensagem de negócio sobre chave de NF-e). */
const ehCredencial = (e: any) =>
  (e instanceof SiscomexError && (e.status === 401 || e.status === 403 || /PLAT-ER\d+/.test(e.message)))
  || (!(e instanceof SiscomexError) && e?.status === 422);   // montarCtx: sem chave nem certificado
/** Limite de acessos do Portal (PUCX-ER1001 · "Foi atingido o limite de N acessos…"). */
const ehLimite = (e: any) => /PUCX-ER1001|limite de \d+ acessos/i.test(String(e?.message || '') + String(e?.bruto || ''));

async function consultarEmpresa(emp: any, schema: string): Promise<{ consultadas: number; mudaram: number; falhas: number }> {
    let consultadas = 0, mudaram = 0, falhas = 0;
    const tp = await resolvePoolForEmpresa(emp.id, emp.cnpj);
    const db = createTenantDB(schema, tp ?? undefined);
    let dues: any[] = [];
    try {
      dues = (await db.query(`
        SELECT id, numero, status, ambiente FROM due
         WHERE numero IS NOT NULL
           AND status NOT LIKE 'CANCELADA%'
           AND status <> 'REGISTRADA_LOCAL_PENDENTE'
           AND ambiente = ANY($1::text[])
           AND COALESCE(data_registro, criado_em) >= now() - make_interval(days => $2)
           -- 26/11/2026 (plano DU-E, 2.4): averbada NÃO sai de vista na hora — uma exigência fiscal pode
           -- chegar depois da averbação. Reconsulta 1×/semana por 30 dias após a averbação.
           AND (status NOT LIKE 'AVERBADA%'
                OR (COALESCE(data_averbacao, atualizado_em) >= now() - interval '30 days'
                    AND COALESCE(atualizado_em, criado_em) <= now() - interval '7 days'))
         -- em andamento primeiro; as averbadas só usam o que sobrar do orçamento
         ORDER BY (status LIKE 'AVERBADA%'), atualizado_em NULLS FIRST
         LIMIT $3`, [VALIDACAO ? ['producao', 'validacao'] : ['producao'], DIAS, MAX_POR_EMPRESA])).rows;
    } catch (e: any) {
      if (e?.code === '42P01' || e?.code === '42703') { console.log(`  ${schema}: sem tabela de DU-E — pulado`); return { consultadas, mudaram, falhas }; }
      throw e;
    }
    if (!dues.length) { console.log(`  ${schema}: nada a consultar`); return { consultadas, mudaram, falhas }; }
    console.log(`  ${schema}: ${dues.length} DU-E em andamento`);
    const identidades = new Map<string, string>();
    // 30/11/2026 (war game da conciliação, F3b — SOMENTE LEITURA): LIMITE gravado pela conciliação (due_conciliacao) vale também aqui.
    const limitesDaConciliacao = new Set<string>();
    try {
      for (const r of (await db.query(`/*NO LOAD BALANCE*/ SELECT DISTINCT pessoa_hash FROM due_conciliacao WHERE resultado = 'LIMITE' AND pessoa_hash IS NOT NULL AND bloqueado_ate > now()`)).rows) limitesDaConciliacao.add(r.pessoa_hash);
    } catch (e: any) { if (e?.code !== '42P01' && e?.code !== '42703') throw e; }   // tenant sem a tabela da conciliação
    const quem = async (amb: string) => {
      if (!identidades.has(amb)) {
        const id = await identidadeDaCredencial(db, amb === 'producao' ? 'producao' : 'validacao');
        identidades.set(amb, id);
        if (limitesDaConciliacao.has(hashPessoa(id))) { pessoasBloqueadas.add(id); console.log(`    ${schema}: LIMITE do Portal gravado pela conciliação ainda vigente — o responsável fica fora desta rodada`); }
      }
      return identidades.get(amb)!;
    };
    for (const d of dues) {
      if (ENSAIO) { console.log(`    ${d.numero} (${d.ambiente}) ${d.status}`); continue; }
      const pessoa = await quem(d.ambiente);
      if (pessoasBloqueadas.has(pessoa)) { console.log(`    ${schema}: o responsável desta empresa está no LIMITE DO PORTAL (bloqueado em outra empresa) — fica para a próxima rodada`); break; }
      if ((usoPorPessoa.get(pessoa) || 0) >= MAX_POR_PESSOA) { console.log(`    ${schema}: o responsável já fez ${MAX_POR_PESSOA} consultas nesta rodada (somando as empresas dele) — o resto fica para a próxima`); break; }
      usoPorPessoa.set(pessoa, (usoPorPessoa.get(pessoa) || 0) + 1);
      try {
        const r = await sincronizarDue(db, d.id);
        const depois = (await db.query(`SELECT status FROM due WHERE id = $1`, [d.id])).rows[0]?.status;
        consultadas++;
        if (depois !== d.status) mudaram++;
        console.log(`    ${d.numero} (${d.ambiente}) ${d.status} → ${depois}${r === 'numero_nao_encontrado' ? ' · número não encontrado no Portal' : ''}`);
      } catch (e: any) {
        falhas++;
        const msg = String(e?.message || e).slice(0, 300);
        console.log(`    ${d.numero} (${d.ambiente}) FALHOU — ${msg}`);
        if (ehCredencial(e)) { console.log(`    ${schema}: problema de credencial — demais DU-Es desta empresa ficam para a próxima`); break; }
        // Limite do Portal: insistir agrava o bloqueio (1h → 6h → 24h) do responsável DESTA empresa.
        if (ehLimite(e)) { pessoasBloqueadas.add(pessoa); console.log(`    ${schema}: LIMITE DE ACESSOS do Portal atingido — o responsável fica fora desta rodada em TODAS as empresas dele`); break; }
      }
    }
    return { consultadas, mudaram, falhas };
}

main()
  .then(async (code) => { await Promise.allSettled([pool.end(), masterPool.end()]); process.exit(code); })
  .catch(async (e) => { console.error('[consultar-dues] ERRO', e?.message || e); await Promise.allSettled([pool.end(), masterPool.end()]); process.exit(1); });
