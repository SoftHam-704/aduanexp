// Aceite das correções de Contas a Pagar (04/12/2026) — "a baixa voltou a ficar aberta" (Colorado).
//   npx tsx src/modules/financeiro/contas-pagar.check.ts
// Causa real: contas DUPLICADAS (XML + manual) — baixa numa, a gêmea seguia aberta; e a exclusão
// apagava a conta paga sem apagar fin_baixas_pagar (51 baixas órfãs). Roda no tenant DEV softhamdev
// (NUNCA colorado/cosmos/aquidaban), só com contas de documento CHK99…, e apaga tudo no fim.
import { createTenantDB, pool } from '../../config/database';

const TENANT = 'softhamdev';
let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}
function fakeRes() {
  return { statusCode: 200, body: null as any, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
}

(async () => {
  const ctrl = await import('./financeiro.controller');
  const db = createTenantDB(TENANT);
  const q = async (sql: string, a: any[] = []) => (await db.query(sql, a)).rows;
  const um = async (sql: string, a: any[] = []) => (await q(sql, a))[0];
  const chamar = async (fn: any, req: any) => {
    const res = fakeRes(); let err: any = null;
    await fn({ db, params: {}, body: {}, query: {}, ...req }, res as any, (e: any) => { err = e; });
    if (err) { res.statusCode = err.status || 500; res.body = { message: err.message }; }
    return res;
  };
  const limpar = async () => {
    await q(`DELETE FROM fin_baixas_pagar WHERE id_parcela IN (SELECT pp.id FROM fin_parcelas_pagar pp JOIN fin_contas_pagar cp ON cp.id = pp.id_conta_pagar WHERE cp.numero_documento LIKE 'CHK99%')`);
    await q(`DELETE FROM fin_parcelas_pagar WHERE id_conta_pagar IN (SELECT id FROM fin_contas_pagar WHERE numero_documento LIKE 'CHK99%')`);
    await q(`DELETE FROM fin_contas_pagar WHERE numero_documento LIKE 'CHK99%'`);
  };
  const nova = (doc: string, extra: any = {}) => chamar(ctrl.createContaPagar, { body: {
    descricao: `teste ${doc}`, numero_documento: doc, valor_total: 300, data_vencimento: '2030-01-10',
    numero_parcelas: 3, intervalo_dias: 30, ...extra } });
  const idDe = async (doc: string, ordem = 'ASC') => (await um(`SELECT id FROM fin_contas_pagar WHERE numero_documento = $1 ORDER BY id ${ordem} LIMIT 1`, [doc])).id;

  try {
    await limpar();

    // ── 1. trava de duplicidade vale para conta PARCELADA ──
    let r = await nova('CHK990001');
    check('1. 1ª conta parcelada (3×) é criada', r.statusCode === 200, JSON.stringify(r.body));
    r = await nova('CHK990001');
    check('1b. a mesma conta parcelada de novo → 409 CONTA_DUPLICADA', r.statusCode === 409 && r.body?.error === 'CONTA_DUPLICADA', JSON.stringify(r.body));
    r = await nova('CHK990001', { forcar_duplicada: true });
    check('1c. com forcar_duplicada o operador ainda consegue lançar', r.statusCode === 200, JSON.stringify(r.body));
    const A = await idDe('CHK990001', 'ASC');
    const B = await idDe('CHK990001', 'DESC');

    // ── 2. lista, consulta e baixa em lote sinalizam o par ──
    r = await chamar(ctrl.listContasPagar, { query: { busca: 'CHK990001' } });
    const lA = (r.body?.data || []).find((c: any) => c.id === A);
    const lB = (r.body?.data || []).find((c: any) => c.id === B);
    check('2. a lista marca as duas como gêmeas', JSON.stringify(lA?.gemeas) === JSON.stringify([B]) && JSON.stringify(lB?.gemeas) === JSON.stringify([A]), JSON.stringify({ lA: lA?.gemeas, lB: lB?.gemeas }));
    r = await chamar(ctrl.getContaPagar, { params: { id: String(A) } });
    check('2b. a consulta da conta traz as gêmeas e tem_movimento=false', JSON.stringify(r.body?.data?.gemeas) === JSON.stringify([B]) && r.body?.data?.tem_movimento === false, JSON.stringify({ g: r.body?.data?.gemeas, t: r.body?.data?.tem_movimento }));
    r = await chamar(ctrl.parcelasAbertas, { query: { de: '2030-01-01', ate: '2030-12-31' } });
    const abA = (r.body?.data || []).filter((p: any) => p.id_conta_pagar === A);
    check('2c. a baixa em lote traz as parcelas com as gêmeas', abA.length === 3 && abA.every((p: any) => JSON.stringify(p.gemeas) === JSON.stringify([B])), JSON.stringify(abA.map((p: any) => p.gemeas)));

    // ── 3. conta com baixa SEM caixa: não exclui, não refaz parcelas ──
    const p1 = await um(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 AND numero_parcela = 1`, [A]);
    r = await chamar(ctrl.baixaContaPagar, { params: { id: String(A) }, body: { id_parcela: p1.id, data_pagamento: '2030-01-10', valor_pago: 100 } });
    check('3. baixa sem conta de caixa', r.statusCode === 200, JSON.stringify(r.body));
    r = await chamar(ctrl.deleteContaPagar, { params: { id: String(A) } });
    const aindaA = await um(`SELECT count(*)::int n FROM fin_contas_pagar WHERE id = $1`, [A]);
    check('3b. excluir conta paga → 409 e a conta continua', r.statusCode === 409 && r.body?.error === 'CONTA_COM_PAGAMENTO' && aindaA.n === 1, JSON.stringify(r.body));
    const antes = (await q(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 ORDER BY id`, [A])).map((x: any) => x.id).join(',');
    r = await chamar(ctrl.updateContaPagar, { params: { id: String(A) }, body: { descricao: 'teste CHK990001 corrigida', numero_documento: 'CHK990001', valor_total: 300, data_vencimento: '2030-01-10', numero_parcelas: 3 } });
    check('3c. editar valor/vencimento/parcelas de conta paga → 409', r.statusCode === 409, JSON.stringify(r.body));
    r = await chamar(ctrl.updateContaPagar, { params: { id: String(A) }, body: { descricao: 'teste CHK990001 corrigida', numero_documento: 'CHK990001' } });
    const depois = (await q(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 ORDER BY id`, [A])).map((x: any) => x.id).join(',');
    check('3d. editar só a descrição → 200 e as parcelas são as MESMAS', r.statusCode === 200 && antes === depois, `${antes} → ${depois}`);

    // ── 4. estorno: líquido zero, mas o histórico existe → não refaz parcelas; excluir CANCELA ──
    const bx = await um(`SELECT id FROM fin_baixas_pagar WHERE id_parcela = $1 AND tipo = 'BAIXA'`, [p1.id]);
    r = await chamar(ctrl.estornoBaixaPagar, { params: { idBaixa: String(bx.id) } });
    check('4. estorno da baixa', r.statusCode === 200, JSON.stringify(r.body));
    r = await chamar(ctrl.getContaPagar, { params: { id: String(A) } });
    check('4b. tem_movimento=true com pagamento estornado (líquido zero)', r.body?.data?.tem_movimento === true && Number(r.body?.data?.valor_pago) === 0, JSON.stringify({ t: r.body?.data?.tem_movimento, v: r.body?.data?.valor_pago }));
    r = await chamar(ctrl.updateContaPagar, { params: { id: String(A) }, body: { descricao: 'x', valor_total: 999, data_vencimento: '2030-02-10', numero_parcelas: 1 } });
    const depois2 = (await q(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 ORDER BY id`, [A])).map((x: any) => x.id).join(',');
    check('4c. editar valor de conta com estorno → 409 e as parcelas ficam', r.statusCode === 409 && depois2 === antes, JSON.stringify(r.body));
    r = await chamar(ctrl.deleteContaPagar, { params: { id: String(A) } });
    const stA = await um(`SELECT cp.status, (SELECT count(*)::int FROM fin_parcelas_pagar WHERE id_conta_pagar = cp.id AND status = 'CANCELADO') AS canc,
                                 (SELECT count(*)::int FROM fin_baixas_pagar WHERE id_parcela = $2) AS ledger
                            FROM fin_contas_pagar cp WHERE cp.id = $1`, [A, p1.id]);
    check('4d. excluir conta com estorno → CANCELADA, parcelas canceladas, extrato preservado', r.statusCode === 200 && r.body?.cancelada === true && stA?.status === 'CANCELADO' && stA.canc === 3 && stA.ledger === 2, JSON.stringify({ body: r.body, stA }));

    // ── 5. conta cancelada não recebe baixa, e deixa de ser gêmea ──
    const p2 = await um(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1 AND numero_parcela = 2`, [A]);
    r = await chamar(ctrl.baixaContaPagar, { params: { id: String(A) }, body: { id_parcela: p2.id, data_pagamento: '2030-01-10', valor_pago: 100 } });
    check('5. baixa em conta CANCELADA → 409', r.statusCode === 409, JSON.stringify(r.body));
    r = await chamar(ctrl.baixaLoteContasPagar, { body: { parcelas: [p2.id], data_pagamento: '2030-01-10' } });
    check('5b. baixa em lote pula a parcela da conta cancelada', r.statusCode === 200 && r.body?.data?.feitas === 0 && r.body?.data?.puladas?.[0]?.motivo === 'conta cancelada', JSON.stringify(r.body));
    r = await chamar(ctrl.listContasPagar, { query: { busca: 'CHK990001' } });
    const lA2 = (r.body?.data || []).find((c: any) => c.id === A);
    const lB2 = (r.body?.data || []).find((c: any) => c.id === B);
    check('5c. cancelada: saldo 0 na lista e a outra deixa de ser "duplicada"', Number(lA2?.saldo) === 0 && lB2?.gemeas == null, JSON.stringify({ saldo: lA2?.saldo, g: lB2?.gemeas }));

    // ── 6. conta sem movimento nenhum continua sendo excluída de verdade ──
    r = await chamar(ctrl.deleteContaPagar, { params: { id: String(B) } });
    const restoB = await um(`SELECT count(*)::int n FROM fin_contas_pagar WHERE id = $1`, [B]);
    check('6. conta sem movimento → excluída', r.statusCode === 200 && !r.body?.cancelada && restoB.n === 0, JSON.stringify(r.body));

    // ── 7. conta de parcela única continua com a trava de antes ──
    r = await nova('CHK990002', { numero_parcelas: 1 });
    r = await nova('CHK990002', { numero_parcelas: 1 });
    check('7. parcela única duplicada → 409 (como antes)', r.statusCode === 409 && r.body?.error === 'CONTA_DUPLICADA', JSON.stringify(r.body));

    // ── 8. parcela paga EM PARTE no sistema antigo (sem ledger): a baixa do restante não apaga o valor antigo ──
    r = await nova('CHK990003', { numero_parcelas: 1, valor_total: 1000 });
    const C = await idDe('CHK990003');
    const pc = await um(`SELECT id FROM fin_parcelas_pagar WHERE id_conta_pagar = $1`, [C]);
    await q(`UPDATE fin_parcelas_pagar SET valor_pago = 400, data_pagamento = '2030-01-05' WHERE id = $1`, [pc.id]); // como a migração gravou
    r = await chamar(ctrl.baixaContaPagar, { params: { id: String(C) }, body: { id_parcela: pc.id, data_pagamento: '2030-01-10', valor_pago: 600 } });
    const p8 = await um(`SELECT status, valor_pago::numeric AS vp, (SELECT count(*)::int FROM fin_baixas_pagar WHERE id_parcela = $1) AS nb FROM fin_parcelas_pagar WHERE id = $1`, [pc.id]);
    check('8. pago 400 no legado + baixa de 600 → PAGO com 1000 e 2 linhas no extrato', r.statusCode === 200 && p8.status === 'PAGO' && Number(p8.vp) === 1000 && p8.nb === 2, JSON.stringify({ body: r.body, p8 }));
  } catch (e: any) {
    falhas++; console.error('✗ erro inesperado:', e?.message || e);
  } finally {
    await limpar().catch((e) => console.error('limpeza falhou:', e?.message));
    const sobra = await um(`SELECT count(*)::int n FROM fin_contas_pagar WHERE numero_documento LIKE 'CHK99%'`);
    console.log(sobra.n === 0 ? '✓ limpeza: nenhuma conta CHK99 restou' : `✗ limpeza: restaram ${sobra.n}`);
    await pool.end();
    console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO VERDE');
    process.exit(falhas ? 1 : 0);
  }
})();
