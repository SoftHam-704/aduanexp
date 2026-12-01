/**
 * Conciliação da DU-E com o Portal Único em LOTE e em ROTINA (war game docs/war-game/conciliacao-due, D-23, Fase 3b).
 *
 * Roda NO SERVIDOR (código publicado, usuário nodejs, .env do primário), só com GET. Um tenant por execução.
 *
 * Uso (a partir de backend/):
 *   node dist/scripts/conciliar-dues.js --tenant <schema> --lote <nome> --numeros <arquivo> --ensaio
 *        consulta o Portal (1 GET por DU-E, 9 s de intervalo, ≤ 36 por janela de hora) e grava PROPOSTA/motivo; NÃO adota
 *   node dist/scripts/conciliar-dues.js --tenant <schema> --lote <nome> --adotar [--numeros <arquivo>]
 *        adota as PROPOSTA do lote (ZERO chamadas ao Portal); aborta no primeiro problema; RECUSA (saída 5) o lote com
 *        mais de 3 não adotáveis (D-14), salvo com --forcar-nao-adotaveis
 *   node dist/scripts/conciliar-dues.js --tenant <schema> --lote <nome> --reverter [--numeros <arquivo>]
 *        desfaz as adoções do lote numa transação; recusa as janelas 08 e 09 UTC; SOMENTE sob ordem do dono
 *   node dist/scripts/conciliar-dues.js --tenant <schema>
 *        modo ROTINA (POR_NOTA): só roda se config_due.conciliacao_modo ≠ DESLIGADA (ENSAIO consulta e registra;
 *        AUTOMATICA consulta e adota). ≤ 20 chamadas, intervalo ≥ 5 s. O flock do cron é da F6.
 *
 * Cuidados: recusa rodar com DUE_MOCK; para no primeiro PUCX-ER1001/PLAT-ER2033 (LIMITE persistido em due_conciliacao,
 * lido também pelo consultar-dues); nunca imprime segredo, Client-Id nem chave de NF-e.
 */
import { readFileSync } from 'fs';
import { masterPool, pool, resolvePoolForEmpresa, createTenantDB } from '../src/config/database';
import { env } from '../src/config/env';
import {
  lerArgumentos, numerosDoTexto, ensaioLote, adotarLote, reverter, rotina, comTravaDeExecucao, imprimirResumo, imprimirReversao, limpar, USO,
} from '../src/modules/due/due-conciliacao-lote';

async function main(): Promise<number> {
  let a;
  try { a = lerArgumentos(process.argv.slice(2)); }
  catch (e: any) { console.error(`[conciliar-dues] ${e.message}\n${USO}`); return 2; }
  if (process.env.DUE_MOCK === '1') { console.error('[conciliar-dues] RECUSADO: a conciliação não roda com o Portal simulado (DUE_MOCK=1).'); return 2; }

  const emp = (await masterPool.query(
    `SELECT id, cnpj, db_schema FROM empresas WHERE db_nome = $1 AND status = 'ATIVO' AND db_schema = $2 ORDER BY id LIMIT 1`, [env.DB_NAME, a.tenant])).rows[0];
  if (!emp) { console.error(`[conciliar-dues] tenant "${a.tenant}" não encontrado entre as empresas ativas deste banco.`); return 1; }
  const tp = await resolvePoolForEmpresa(emp.id, emp.cnpj);
  const db = createTenantDB(a.tenant, tp ?? undefined);

  let numeros: string[] | undefined;
  if (a.arquivoNumeros) {
    numeros = numerosDoTexto(readFileSync(a.arquivoNumeros, 'utf8'));
    if (!numeros.length) { console.error('[conciliar-dues] o arquivo de números está vazio.'); return 2; }
  }
  console.log(`[conciliar-dues] ${new Date().toISOString()} · tenant ${a.tenant} · ${a.modo}${a.lote ? ` · lote "${limpar(a.lote)}"` : ''}${numeros ? ` · ${numeros.length} número(s)` : ''}`);

  const r = await comTravaDeExecucao(tp, a.tenant, async () => {
    if (a.modo === 'ENSAIO') return { resumo: await ensaioLote(db, a.lote!, numeros!) };
    if (a.modo === 'ADOTAR') return { resumo: await adotarLote(db, a.lote!, numeros, { forcar: !!a.forcarNaoAdotaveis }) };
    if (a.modo === 'REVERTER') return { reversao: await reverter(db, a.lote!, numeros) };
    return { resumo: await rotina(db) };
  });
  if (r === 'OCUPADO') { console.error('[conciliar-dues] outra execução da conciliação está rodando neste tenant — nada feito.'); return 3; }
  if (r.resumo) { imprimirResumo(r.resumo); if (r.resumo.parado === 'RECUSADO') return 5; return r.resumo.parado === 'PROBLEMA' || r.resumo.parado === 'ERRO_PORTAL' || r.resumo.parado === 'LIMITE' ? 4 : 0; }
  imprimirReversao(r.reversao!);
  return r.reversao!.nao_revertidas.length ? 4 : 0;
}

main()
  .then(async (code) => { await Promise.allSettled([pool.end(), masterPool.end()]); process.exit(code); })
  .catch(async (e) => { console.error('[conciliar-dues] ERRO', limpar(e?.message || e)); await Promise.allSettled([pool.end(), masterPool.end()]); process.exit(1); });
