/**
 * Conciliação da DU-E com o Portal — Fase 3b do war game: orquestração do script `scripts/conciliar-dues.ts`
 * (D-23). Fica aqui, e não no script, para ser TESTÁVEL com o Portal injetado (o script só lê argumentos, resolve o
 * tenant e imprime). Usa os serviços da F3a (consultarConciliacao/adotarConciliacao) e reverterLote; nada de SQL novo
 * de conciliação além da seleção de candidatos da rotina.
 *
 * Orçamento (D-01): lote ≤ 36 chamadas por janela de hora, intervalo 9 s; rotina ≤ 20 por execução, intervalo ≥ 5 s;
 * PARA no primeiro LIMITE/ERRO_PORTAL (a lógica já está em consultarConciliacao). Nunca imprime segredo, Client-Id nem
 * chave de NF-e de 44 dígitos.
 */
import type { Pool } from 'pg';
import { pool, TenantDB } from '../../config/database';
import { ChamarPortal, chamarPortalReal, SQL_NFES_BASE, sqlNfeLivre } from './due.controller';
import { consultarConciliacao, adotarConciliacao, reverterLote, RelatorioReversao, LinhaConciliacao } from './due-conciliacao';
import { normalizarNumeroDue } from './due-informar';

export const MAX_NAO_ADOTAVEIS = 3;   // D-14
// não contam como "não adotável": o que já está resolvido (número já local / já adotada)
const NAO_CONTAM = new Set(['PROPOSTA', 'NUMERO_JA_LOCAL', 'JA_ADOTADA', 'ADOTADA']);
const naoAdotaveis = (porResultado: Record<string, number>): number =>
  Object.entries(porResultado).filter(([k]) => !NAO_CONTAM.has(k)).reduce((s, [, v]) => s + v, 0);
export const ORCAMENTO_LOTE = 36;
export const INTERVALO_LOTE_MS = 9000;
export const ORCAMENTO_ROTINA = 20;
export const INTERVALO_ROTINA_MS = 5000;
const USUARIO = 'conciliar-dues';

export const USO = `Uso: node dist/scripts/conciliar-dues.js --tenant <schema> [modo]
  --lote <nome> --numeros <arquivo> --ensaio    consulta o Portal (1 GET por DU-E) e grava PROPOSTA/motivo; NÃO adota
  --lote <nome> --adotar [--numeros <arquivo>] [--forcar-nao-adotaveis]  adota as PROPOSTA do lote (0 chamadas ao Portal);
                                                recusa o lote com mais de 3 não adotáveis, salvo com a flag
  --lote <nome> --reverter [--numeros <arquivo>] desfaz as adoções do lote (fora das janelas 08 e 09 UTC)
  (sem --lote)                                  modo rotina: só roda se config_due.conciliacao_modo ≠ DESLIGADA
  --numeros: arquivo texto, um número de DU-E por linha.`;

export interface Argumentos {
  tenant: string; modo: 'ENSAIO' | 'ADOTAR' | 'REVERTER' | 'ROTINA';
  lote: string | null; arquivoNumeros: string | null; forcarNaoAdotaveis?: boolean;
}

/** Valida a combinação de flags (lança Error com a mensagem para o operador). */
export function lerArgumentos(argv: string[]): Argumentos {
  const val = (f: string): string | null => {
    const i = argv.indexOf(f);
    if (i < 0) return null;
    const v = argv[i + 1];
    if (!v || v.startsWith('--')) throw new Error(`${f} exige um valor.`);
    return v;
  };
  const conhecidas = new Set(['--tenant', '--lote', '--numeros', '--ensaio', '--adotar', '--reverter', '--forcar-nao-adotaveis']);
  const valores = new Set(['--tenant', '--lote', '--numeros']);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && !conhecidas.has(argv[i])) throw new Error(`Flag desconhecida: ${argv[i]}`);
    if (valores.has(argv[i])) i++;
  }
  const tenant = val('--tenant'); const lote = val('--lote'); const arquivoNumeros = val('--numeros');
  const ensaio = argv.includes('--ensaio'); const adotar = argv.includes('--adotar'); const reverter = argv.includes('--reverter');
  if (!tenant || !/^[a-zA-Z0-9_]+$/.test(tenant)) throw new Error('--tenant <schema> é obrigatório (nome simples).');
  const forcarNaoAdotaveis = argv.includes('--forcar-nao-adotaveis');
  if (forcarNaoAdotaveis && !adotar) throw new Error('--forcar-nao-adotaveis só vale com --adotar.');
  if ([ensaio, adotar, reverter].filter(Boolean).length > 1) throw new Error('Use só um entre --ensaio, --adotar e --reverter.');
  if (ensaio || adotar || reverter) {
    if (!lote) throw new Error('--ensaio, --adotar e --reverter exigem --lote <nome>.');
    if (ensaio && !arquivoNumeros) throw new Error('--ensaio exige --numeros <arquivo>.');
    return { tenant, modo: ensaio ? 'ENSAIO' : adotar ? 'ADOTAR' : 'REVERTER', lote, arquivoNumeros, forcarNaoAdotaveis };
  }
  if (lote || arquivoNumeros) throw new Error('--lote/--numeros pedem um modo: --ensaio, --adotar ou --reverter.');
  return { tenant, modo: 'ROTINA', lote: null, arquivoNumeros: null };
}

/** Um número por linha; normaliza (hífen/maiúsculas); formato inválido segue como veio (a consulta o marca NAO_RECONHECIDA). */
export const numerosDoTexto = (txt: string): string[] =>
  [...new Set(txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => normalizarNumeroDue(l) ?? l.slice(0, 40)))];

/** Nunca imprimir chave de NF-e (44 dígitos) nem o que se pareça com um segredo. */
export const limpar = (s: unknown): string => String(s ?? '').replace(/\d{44}/g, '[chave]').replace(/\s+/g, ' ').slice(0, 300);

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Espaça as chamadas ao Portal: a 1ª sai na hora, as seguintes esperam `ms`. */
export function espacar(chamar: ChamarPortal, ms: number, sleep: (ms: number) => Promise<void> = dormir): ChamarPortal {
  let primeira = true;
  return async (m, p, ctx) => { if (!primeira) await sleep(ms); primeira = false; return chamar(m, p, ctx); };
}

export interface Resumo {
  modo: string; chamadas: number; porResultado: Record<string, number>;
  parado: string | null; puladas: number; linhas: string[]; avisos: string[]; aviso_modo?: string;
}
const novoResumo = (modo: string): Resumo => ({ modo, chamadas: 0, porResultado: {}, parado: null, puladas: 0, linhas: [], avisos: [] });
const contar = (r: Resumo, resultado: string) => { r.porResultado[resultado] = (r.porResultado[resultado] || 0) + 1; };
const anota = (r: Resumo, l: LinhaConciliacao) => { contar(r, l.resultado); r.linhas.push(`${l.numero_portal ?? '(por NF-e)'} ${l.resultado}${l.erro ? ` — ${limpar(l.erro)}` : ''}`); };

export interface Deps { chamarPortal?: ChamarPortal; sleep?: (ms: number) => Promise<void>; intervaloMs?: number }

/** Chamadas que a ORIGEM já gastou na última hora (a janela do Portal é por hora): desconta do teto da execução. */
async function gastoNaJanela(db: TenantDB, origem: 'BACKFILL' | 'ROTINA'): Promise<number> {
  const r = await db.query(`/*NO LOAD BALANCE*/ SELECT COALESCE(sum(chamadas), 0)::int AS n FROM due_conciliacao WHERE origem = $1 AND criado_em > now() - interval '1 hour'`, [origem]);
  return Number(r.rows[0]?.n ?? 0);
}

/** --ensaio: só CONSULTA (grava PROPOSTA/motivo em due_conciliacao); nenhuma adoção. */
export async function ensaioLote(db: TenantDB, lote: string, numeros: string[], d: Deps = {}): Promise<Resumo> {
  const res = novoResumo('ENSAIO');
  const max = ORCAMENTO_LOTE - await gastoNaJanela(db, 'BACKFILL');
  if (max <= 0) { res.parado = 'ORCAMENTO'; res.puladas = numeros.length; res.avisos.push(`A janela de hora já tem ${ORCAMENTO_LOTE} chamadas do lote. Rode em outra janela.`); return res; }
  const chamar = espacar(d.chamarPortal ?? chamarPortalReal, d.intervaloMs ?? INTERVALO_LOTE_MS, d.sleep);
  const r = await consultarConciliacao(db, { modo: 'POR_NUMERO', numeros, origem: 'BACKFILL', usuario: USUARIO, lote }, chamar, { max });
  res.chamadas = r.chamadas; res.parado = r.parado; res.puladas = r.puladas.length;
  r.linhas.forEach((l) => anota(res, l));
  if (r.parado === 'ORCAMENTO') res.avisos.push('O teto de chamadas da janela acabou: o restante fica para outra janela.');
  const nao = naoAdotaveis(res.porResultado);
  if (nao > MAX_NAO_ADOTAVEIS) res.avisos.push(`AVISO: ${nao} DU-E não adotáveis neste ensaio (mais de ${MAX_NAO_ADOTAVEIS}). O --adotar do lote será recusado sem --forcar-nao-adotaveis; revise o lote.`);
  return res;
}

/** --adotar: adota as PROPOSTA do lote (a ÚLTIMA linha por número, de qualquer resultado — só adota se for PROPOSTA). 0 Portal.
 *  D-14: mais de 3 não adotáveis → recusa o lote inteiro (nada é adotado) salvo `forcar`. Aborta no primeiro que não adotar. */
export async function adotarLote(db: TenantDB, lote: string, numeros?: string[], opts: { forcar?: boolean } = {}): Promise<Resumo> {
  const res = novoResumo('ADOTAR');
  const filtro = numeros ? numeros.map((n) => normalizarNumeroDue(n)).filter(Boolean) as string[] : null;
  const ultimas = (await db.query(`/*NO LOAD BALANCE*/
    SELECT DISTINCT ON (numero_portal) id, numero_portal, resultado FROM due_conciliacao
     WHERE lote = $1 AND numero_portal IS NOT NULL AND ($2::text[] IS NULL OR numero_portal = ANY($2::text[]))
     ORDER BY numero_portal, COALESCE(consultado_em, criado_em) DESC, criado_em DESC`, [lote, filtro])).rows;
  const contagem: Record<string, number> = {};
  ultimas.forEach((u: any) => { contagem[u.resultado] = (contagem[u.resultado] || 0) + 1; });
  const nao = naoAdotaveis(contagem);
  if (nao > MAX_NAO_ADOTAVEIS && !opts.forcar) {
    res.parado = 'RECUSADO';
    res.avisos.push(`RECUSADO: ${nao} DU-E não adotáveis no lote (limite ${MAX_NAO_ADOTAVEIS}; ${Object.entries(contagem).filter(([k]) => !NAO_CONTAM.has(k)).map(([k, v]) => `${k}=${v}`).join(' ')}). Nada foi adotado. Revise o ensaio ou use --forcar-nao-adotaveis.`);
    return res;
  }
  const propostas = ultimas.filter((u: any) => u.resultado === 'PROPOSTA');
  for (let i = 0; i < propostas.length; i++) {
    const p = propostas[i];
    const r = await adotarConciliacao(db, p.id, USUARIO);
    contar(res, r.resultado); res.linhas.push(`${p.numero_portal} ${r.resultado}${r.ok ? '' : ` — ${limpar(r.message)}`}`);
    if (!r.ok) { res.parado = 'PROBLEMA'; res.puladas = propostas.length - i - 1; res.avisos.push('Adoção interrompida no primeiro problema; o restante não foi tentado.'); break; }
  }
  return res;
}

/** --reverter: delega a reverterLote (uma transação). Devolve o relatório cru. */
export const reverter = (db: TenantDB, lote: string, numeros?: string[], agora?: Date): Promise<RelatorioReversao> => reverterLote(db, lote, numeros, { agora });

/** Modo rotina (POR_NOTA, sem lote). DESLIGADA → não faz nada; ENSAIO → consulta e registra; AUTOMATICA → consulta e adota. */
export async function rotina(db: TenantDB, d: Deps = {}): Promise<Resumo> {
  const res = novoResumo('ROTINA');
  let modo = 'DESLIGADA';
  try { modo = String((await db.query(`/*NO LOAD BALANCE*/ SELECT conciliacao_modo FROM config_due WHERE singleton = true`)).rows[0]?.conciliacao_modo || 'DESLIGADA'); }
  catch (e: any) { if (e?.code !== '42P01' && e?.code !== '42703') throw e; }
  res.aviso_modo = modo;
  if (modo === 'DESLIGADA') { res.avisos.push('conciliacao_modo = DESLIGADA: nada a fazer.'); return res; }
  let restante = ORCAMENTO_ROTINA - await gastoNaJanela(db, 'ROTINA');
  if (restante <= 0) { res.parado = 'ORCAMENTO'; res.avisos.push('O teto da rotina já foi usado nesta hora.'); return res; }

  // Cadência (D-01): D+1 a D+7 diária, D+8 a D+45 semanal; já tentada no período → fora (inclusive a NF-e só coberta por DU-E achada via outra semente).
  const cand = (await db.query(`/*NO LOAD BALANCE*/ ${SQL_NFES_BASE} ${sqlNfeLivre(1)}
     AND ns.criado_em <= now() - interval '1 day' AND ns.criado_em > now() - interval '45 days'
     AND NOT EXISTS (SELECT 1 FROM due_conciliacao dc
                      WHERE (dc.nfe_saida_id = ns.id OR dc.chaves_locais ? ns.chave_acesso) AND dc.resultado NOT IN ('LIMITE','SEM_CREDENCIAL')
                        AND dc.criado_em > now() - CASE WHEN ns.criado_em > now() - interval '8 days' THEN interval '20 hours' ELSE interval '6 days' END)
     ORDER BY ns.criado_em DESC LIMIT 200`, ['producao'])).rows;
  const chamar = espacar(d.chamarPortal ?? chamarPortalReal, d.intervaloMs ?? INTERVALO_ROTINA_MS, d.sleep);
  const cobertas = new Set<string>();
  for (let i = 0; i < cand.length && restante > 0; i++) {
    const n = cand[i];
    if (cobertas.has(n.chave_acesso)) continue;
    cobertas.add(n.chave_acesso);
    let r;
    try { r = await consultarConciliacao(db, { modo: 'POR_NOTA', nfe_saida_id: n.nfe_saida_id, origem: 'ROTINA', usuario: USUARIO }, chamar, { max: restante }); }
    catch (e: any) { if (e?.status === 422) continue; throw e; }   // deixou de ser elegível entre a seleção e a consulta
    restante -= r.chamadas; res.chamadas += r.chamadas;
    for (const l of r.linhas) {
      (l.chaves_portal ?? []).forEach((c) => cobertas.add(c));
      if (modo === 'AUTOMATICA' && l.resultado === 'PROPOSTA' && l.id) {
        const a = await adotarConciliacao(db, l.id, USUARIO);
        contar(res, a.ok ? a.resultado : `ADOCAO_${a.resultado}`); res.linhas.push(`${l.numero_portal} ${a.resultado}${a.ok ? '' : ` — ${limpar(a.message)}`}`);
      } else { anota(res, l); }
    }
    if (r.parado) { res.parado = r.parado; res.puladas += r.puladas.length; break; }
  }
  return res;
}

/** Trava de execução por tenant (pg_try_advisory_lock de SESSÃO num client dedicado): duas execuções não se atropelam. */
export async function comTravaDeExecucao<T>(p: Pool | null, schema: string, fn: () => Promise<T>): Promise<T | 'OCUPADO'> {
  const c = await (p ?? pool).connect();
  try {
    const ok = (await c.query(`/*NO LOAD BALANCE*/ SELECT pg_try_advisory_lock(hashtext('due-conciliacao-run'), hashtext($1)) AS ok`, [schema])).rows[0]?.ok;
    if (!ok) return 'OCUPADO';
    try { return await fn(); }
    finally { await c.query(`/*NO LOAD BALANCE*/ SELECT pg_advisory_unlock(hashtext('due-conciliacao-run'), hashtext($1))`, [schema]).catch(() => {}); }
  } finally { c.release(); }
}

export function imprimirResumo(r: Resumo, out: (s: string) => void = console.log): void {
  out(`[conciliar-dues] ${r.modo}${r.aviso_modo ? ` (conciliacao_modo=${r.aviso_modo})` : ''} · chamadas ao Portal: ${r.chamadas}${r.parado ? ` · PARADO: ${r.parado}` : ''}${r.puladas ? ` · não tentadas: ${r.puladas}` : ''}`);
  const cont = Object.entries(r.porResultado).map(([k, v]) => `${k}=${v}`).join(' ');
  if (cont) out(`  resultados: ${cont}`);
  r.linhas.forEach((l) => out(`  ${limpar(l)}`));
  r.avisos.forEach((a) => out(`  ! ${limpar(a)}`));
}
export function imprimirReversao(r: RelatorioReversao, out: (s: string) => void = console.log): void {
  out(`[conciliar-dues] REVERTER lote "${limpar(r.lote)}" · revertidas ${r.revertidas.length} · não revertidas ${r.nao_revertidas.length} · ignoradas ${r.ignoradas.length}`);
  r.revertidas.forEach((x) => out(`  ${x.numero} REVERTIDA (${x.tipo})`));
  r.nao_revertidas.forEach((x) => out(`  ${x.numero} NÃO REVERTIDA — ${limpar(x.motivo)}`));
  r.avisos.forEach((a) => out(`  ! ${limpar(a)}`));
  r.ignoradas.forEach((n) => out(`  ${limpar(n)} ignorada (sem linha ADOTADA neste lote)`));
}
