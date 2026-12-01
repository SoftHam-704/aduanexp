// Aceite do cancelamento de NF-e (01/12/2026) — a SEFAZ RECUSA dentro de um HTTP 200.
//   npx tsx src/modules/fiscal/cancelamento.check.ts
// Defeito real: Colorado, NF-e 17707 — cancelada fora do prazo, a SEFAZ recusou (501), e o sistema gravou
// CANCELADA porque a chamada à ACBr "deu certo". Roda no tenant DEV softhamdev (NUNCA colorado/cosmos/aquidaban)
// com a ACBr SIMULADA (fetch trocado): nada sai para a SEFAZ. Semeia NF-e de mentira (990901..) e limpa tudo.
import { createTenantDB, pool } from '../../config/database';
import { env } from '../../config/env';

const TENANT = 'softhamdev';
let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}
function fakeRes() {
  return { statusCode: 200, body: null as any, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
}

const roteiro = { cancelamento: { status: 200, body: {} as any }, cce: { status: 200, body: {} as any }, consulta: { status: 200, body: {} as any } };
function instalarFetch() {
  (globalThis as any).fetch = async (url: any) => {
    const u = String(url);
    const resp = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (!u.includes('/nfe/')) return resp(200, { access_token: 'token-simulado', expires_in: 3600 });
    if (u.includes('/cancelamento')) {
      if (roteiro.cancelamento.status === -1) throw new TypeError('fetch failed');   // queda de rede
      return resp(roteiro.cancelamento.status, roteiro.cancelamento.body);
    }
    if (u.includes('/carta-correcao')) return resp(roteiro.cce.status, roteiro.cce.body);
    return resp(roteiro.consulta.status, roteiro.consulta.body);   // GET /nfe/{id}
  };
}

(async () => {
  (env as any).ACBR_CLIENT_ID_HOM = (env as any).ACBR_CLIENT_ID_HOM || 'check';
  (env as any).ACBR_CLIENT_SECRET_HOM = (env as any).ACBR_CLIENT_SECRET_HOM || 'check';
  instalarFetch();
  const ctrl = await import('./fiscal.controller');
  const db = createTenantDB(TENANT);
  const q = async (sql: string, a: any[] = []) => (await db.query(sql, a)).rows;
  const um = async (sql: string, a: any[] = []) => (await q(sql, a))[0];
  const NUMS = [990901, 990902];
  const limpar = () => q(`DELETE FROM nfes_saida WHERE tipo = 'EXPORTACAO' AND numero = ANY($1::int[]) AND acbr_id LIKE 'chk-%'`, [NUMS]);
  // nota de EXPORTAÇÃO exige processo_id (chk_nfes_saida_origem) — o caso real (17707); usa processos sem nota ativa
  const procs = await q(`SELECT p.id FROM processos p WHERE NOT EXISTS (SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id AND n.status IN ('AUTORIZADA','PROCESSANDO')) ORDER BY p.id LIMIT 2`);
  if (procs.length < 2) { console.error('softhamdev precisa de 2 processos sem nota ativa'); process.exit(1); }
  let ip = 0;
  const semear = async (n: number) => (await um(
    `INSERT INTO nfes_saida (tipo, processo_id, status, acbr_id, acbr_status, acbr_environment, numero, motivo_rejeicao)
     VALUES ('EXPORTACAO',$3,'AUTORIZADA',$1,'100','homologacao',$2,'Autorizado o uso da NF-e') RETURNING id`, [`chk-${n}`, n, procs[ip++].id])).id;
  const chamar = async (id: string) => {
    const res = fakeRes(); let err: any = null;
    await ctrl.cancelar({ db, params: { id }, body: { justificativa: 'Teste de cancelamento recusado pela SEFAZ' } } as any, res as any, (e: any) => { err = e; });
    if (err) { res.statusCode = 500; res.body = { message: err.message }; }
    return res;
  };

  try {
    await limpar();

    // ── 1. SEFAZ recusa (501, fora do prazo) dentro de HTTP 200 → 422, nota continua AUTORIZADA, evento gravado ──
    const n1 = await semear(990901);
    roteiro.cancelamento = { status: 200, body: { status: 'rejeitado', codigo_status: 501, motivo_status: 'Rejeição: Prazo de Cancelamento superior ao previsto na Legislação' } };
    let r = await chamar(n1);
    const s1 = await um(`SELECT status, motivo_rejeicao FROM nfes_saida WHERE id=$1`, [n1]);
    check('1. recusa 501 em HTTP 200 → 422 com o motivo', r.statusCode === 422 && /501/.test(r.body?.message || '') && /continua AUTORIZADA/.test(r.body?.message || ''), JSON.stringify(r.body));
    check('1b. a nota continua AUTORIZADA (motivo intacto)', s1.status === 'AUTORIZADA' && s1.motivo_rejeicao === 'Autorizado o uso da NF-e', JSON.stringify(s1));
    const e1 = await um(`SELECT tipo, codigo_status FROM nfe_eventos WHERE nfe_saida_id=$1`, [n1]);
    check('1c. a resposta da SEFAZ ficou em nfe_eventos (CANCELAMENTO, 501)', e1?.tipo === 'CANCELAMENTO' && e1?.codigo_status === 501, JSON.stringify(e1));

    // ── 2. SEFAZ registra (135) → 200 e CANCELADA ──
    const n2 = await semear(990902);
    roteiro.cancelamento = { status: 200, body: { status: 'registrado', codigo_status: 135, motivo_status: 'Evento registrado e vinculado a NF-e', id: 'evt_chk' } };
    r = await chamar(n2);
    const s2 = await um(`SELECT status FROM nfes_saida WHERE id=$1`, [n2]);
    const e2 = await um(`SELECT codigo_status, acbr_evento_id FROM nfe_eventos WHERE nfe_saida_id=$1`, [n2]);
    check('2. cancelamento registrado (135) → 200 e CANCELADA', r.statusCode === 200 && s2.status === 'CANCELADA', JSON.stringify({ r: r.body, s2 }));
    check('2b. evento 135 gravado', e2?.codigo_status === 135, JSON.stringify(e2));

    // ── 3. CC-e RECUSADA dentro de HTTP 200 → 422, rastro 'CCE_RECUSADA' (fora da lista imprimível) ──
    const cce = async (id: string) => {
      const res = fakeRes(); let err: any = null;
      await ctrl.cartaCorrecao({ db, params: { id }, body: { correcao: 'Placa do veículo correta: ABC1D23' } } as any, res as any, (e: any) => { err = e; });
      if (err) { res.statusCode = 500; res.body = { message: err.message }; }
      return res;
    };
    roteiro.cce = { status: 200, body: { status: 'rejeitado', codigo_status: 596, motivo_status: 'Rejeição de teste da CC-e' } };
    r = await cce(n1);
    const e3 = await um(`SELECT tipo, codigo_status FROM nfe_eventos WHERE nfe_saida_id=$1 AND tipo LIKE 'CCE%'`, [n1]);
    check('3. CC-e recusada (596) em HTTP 200 → 422 "SEM essa correção"', r.statusCode === 422 && /596/.test(r.body?.message || '') && /SEM essa correção/.test(r.body?.message || ''), JSON.stringify(r.body));
    check('3b. rastro gravado como CCE_RECUSADA', e3?.tipo === 'CCE_RECUSADA' && e3?.codigo_status === 596, JSON.stringify(e3));

    // ── 4. CC-e aceita (formato real: status registrado, 135) → 200, imprimível, tipo 'CCE' ──
    roteiro.cce = { status: 200, body: { id: 'evt_chk_cce', status: 'registrado', codigo_status: 135, motivo_status: 'Evento registrado e vinculado a NF-e' } };
    r = await cce(n1);
    const e4 = await um(`SELECT tipo, acbr_evento_id FROM nfe_eventos WHERE nfe_saida_id=$1 AND tipo='CCE'`, [n1]);
    check('4. CC-e aceita (135) → 200 e imprimível', r.statusCode === 200 && r.body?.data?.imprimivel === true, JSON.stringify(r.body));
    check('4b. gravada como CCE com o id do evento', e4?.tipo === 'CCE' && e4?.acbr_evento_id === 'evt_chk_cce', JSON.stringify(e4));

    // ── 5. resposta SEM veredito (pendente, sem código) → INDETERMINADO: 409, nota mantida, rastro, manda reconsultar ──
    roteiro.cancelamento = { status: 200, body: { status: 'pendente' } };
    roteiro.consulta = { status: 200, body: { status: 'autorizado' } };
    r = await chamar(n1);
    const s5 = await um(`SELECT status FROM nfes_saida WHERE id=$1`, [n1]);
    const e5 = await um(`SELECT count(*)::int n FROM nfe_eventos WHERE nfe_saida_id=$1 AND tipo='CANCELAMENTO'`, [n1]);
    check('5. sem veredito (pendente) → 409 "não confirmou nem recusou" e a nota fica como está', r.statusCode === 409 && /não confirmou nem recusou/.test(r.body?.message || '') && s5.status === 'AUTORIZADA', JSON.stringify(r.body));
    check('5b. o rastro da tentativa indeterminada foi gravado', e5.n >= 2, JSON.stringify(e5));

    // ── 6. falha de REDE → mensagem manda reconsultar (o evento PODE ter sido registrado), nota intacta ──
    roteiro.cancelamento = { status: -1, body: {} };
    r = await chamar(n1);
    check('6. queda de rede → "PODE ter sido registrado… Reconsultar"', r.statusCode === 400 && /ACBr rede/.test(r.body?.message || '') && /PODE ter sido registrado/.test(r.body?.message || ''), JSON.stringify(r.body));

    // ── 7. duplicidade de evento (573): o 1º envio valeu e a resposta se perdeu → a CONSULTA decide ──
    roteiro.cancelamento = { status: 200, body: { status: 'rejeitado', codigo_status: 573, motivo_status: 'Rejeição: Duplicidade de evento' } };
    roteiro.consulta = { status: 200, body: { status: 'cancelado' } };
    r = await chamar(n1);
    const s7 = await um(`SELECT status FROM nfes_saida WHERE id=$1`, [n1]);
    check('7. 573 + consulta diz "cancelado" → 200 e CANCELADA (não diz que continua autorizada)', r.statusCode === 200 && s7.status === 'CANCELADA', JSON.stringify({ r: r.body, s7 }));
  } finally {
    await limpar();
    await pool.end().catch(() => {});
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS ACEITES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
