// Aceite da robustez do MDF-e (26/11/2026) — falha PARCIAL entre a SEFAZ e o banco.
//   npx tsx src/modules/mdfe/mdfe.check.ts
// Roda no tenant DEV softhamdev (NUNCA colorado/cosmos/aquidaban) com a ACBr SIMULADA (fetch trocado): nada sai
// para a SEFAZ. Semeia MDF-e AUTORIZADOS de mentira (números 9900xx), exercita os handlers reais e limpa tudo.
import { createTenantDB, pool, TenantDB } from '../../config/database';
import { env } from '../../config/env';

const TENANT = 'softhamdev';
let falhas = 0;
const erroReal = console.error.bind(console);   // o check troca console.error para capturar o log de órfão; as falhas precisam aparecer
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; erroReal(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}

function fakeRes() {
  return { statusCode: 200, body: null as any, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
}
async function call(handler: any, db: TenantDB, req: Partial<{ params: any; body: any }>) {
  const res = fakeRes();
  let err: any = null;
  await handler({ db, params: {}, body: {}, query: {}, ...req } as any, res as any, (e: any) => { err = e; });
  if (err) { res.statusCode = err.status || 500; res.body = { success: false, message: err.message }; }
  return res;
}

/** db cujo `transaction` falha N vezes a partir da (permitir+1)-ésima chamada — simula o pool caindo. */
function dbInstavel(db: TenantDB, permitir: number, falhar: number): TenantDB {
  let n = 0;
  return {
    query: db.query.bind(db),
    transaction: async (fn: any) => {
      n += 1;
      if (n > permitir && n <= permitir + falhar) throw new Error('pool saturado (simulado)');
      return db.transaction(fn);
    },
  } as any;
}

// ── ACBr simulada ────────────────────────────────────────────────────────────────────────────
const roteiro = {
  encerramento: { status: 200, body: { protocolo: '135000000000001', codigo_status: 135 } as any },
  condutor: { status: 200, body: { protocolo: '135000000000002', codigo_status: 135 } as any },
  dfe: { status: 200, body: { protocolo: '135000000000003', codigo_status: 135 } as any },
  consulta: { status: 200, body: { status: 'autorizado' } as any },
};
const chamadas: string[] = [];
function instalarFetch() {
  (globalThis as any).fetch = async (url: any, init?: any) => {
    const u = String(url); const metodo = String(init?.method || 'GET').toUpperCase();
    const resp = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (!u.includes('/mdfe/')) return resp(200, { access_token: 'token-simulado', expires_in: 3600 });
    chamadas.push(`${metodo} ${u.split('/mdfe/')[1]}`);
    if (u.includes('/encerramento')) return resp(roteiro.encerramento.status, roteiro.encerramento.body);
    if (u.includes('/inclusao-condutor')) return resp(roteiro.condutor.status, roteiro.condutor.body);
    if (u.includes('/inclusao-dfe')) return resp(roteiro.dfe.status, roteiro.dfe.body);
    return resp(roteiro.consulta.status, roteiro.consulta.body);   // GET /mdfe/{id}
  };
}

// chave de 44 com DV válido (fixture)
function chaveComDv(base43: string): string {
  const { chaveValida } = require('./mdfe.validator');
  for (let d = 0; d < 10; d++) if (chaveValida(base43 + d)) return base43 + d;
  throw new Error('sem DV');
}

(async () => {
  // credenciais de MENTIRA só neste processo (a ACBr é simulada): o `env` já foi lido, então se ajusta o objeto
  (env as any).ACBR_CLIENT_ID_HOM = (env as any).ACBR_CLIENT_ID_HOM || 'check';
  (env as any).ACBR_CLIENT_SECRET_HOM = (env as any).ACBR_CLIENT_SECRET_HOM || 'check';
  instalarFetch();
  const ctrl = await import('./mdfe.controller');
  const db = createTenantDB(TENANT);
  const q = async (sql: string, a: any[] = []) => (await db.query(sql, a)).rows;
  const um = async (sql: string, a: any[] = []) => (await q(sql, a))[0];

  const veic = await q(`SELECT id FROM veiculos ORDER BY id LIMIT 2`);
  const cidade = await um(`SELECT id FROM public.cidades WHERE uf = 'MS' ORDER BY id LIMIT 1`);
  if (veic.length < 2 || !cidade) { console.error('softhamdev precisa de 2 veículos e 1 cidade MS'); process.exit(1); }
  const contador0 = (await um(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='MDFE' ORDER BY serie LIMIT 1`))?.proximo_numero;

  const NUMS = [990001, 990002, 990003, 990004, 990005, 990006, 990007, 990008];
  const limpar = async () => {
    await q(`DELETE FROM mdfe WHERE numero = ANY($1::int[]) OR (numero >= $2 AND numero < $2 + 10 AND observacoes IS NULL AND status = 'RASCUNHO' AND veiculo_id = $3)`, [NUMS, Number(contador0 || 1), veic[1].id]);
    if (contador0 != null) await q(`UPDATE numeracao_fiscal SET proximo_numero = $1 WHERE tipo_documento_codigo='MDFE'`, [contador0]);
  };
  await limpar();
  const semear = async (numero: number) => (await um(
    // 27/11/2026: com município de DESCARGA — a inclusão de documento agora o exige (antes usava o de carga).
    `INSERT INTO mdfe (serie, numero, tipo_emitente, uf_inicio, uf_fim, municipio_carga_id, municipio_carga_nome, municipio_descarga_id, veiculo_id, status, ambiente, resposta, valor_carga, peso_carga)
     VALUES (1,$1,2,'MS','MS',$2,'CIDADE TESTE',$2,$3,'AUTORIZADO','homologacao','{"id":"mdf_check"}',0,0) RETURNING id`,
    [numero, cidade.id, veic[0].id])).id as string;

  const erros: string[] = []; const ce = console.error;
  console.error = (...a: any[]) => { erros.push(a.map(String).join(' ')); };

  try {
    // ── 1. incluir condutor: caminho feliz ──
    const m1 = await semear(990001);
    let r = await call(ctrl.incluirCondutorCtrl, db, { params: { id: m1 }, body: { nome: 'Motorista Teste', cpf: '52998224725' } });
    check('1. condutor: SEFAZ aceita e grava → 200', r.statusCode === 200, JSON.stringify(r.body));
    check('1b. condutor gravado + evento registrado', Number((await um(`SELECT count(*) c FROM mdfe_condutores WHERE mdfe_id=$1`, [m1])).c) === 1
      && Number((await um(`SELECT count(*) c FROM mdfe_eventos WHERE mdfe_id=$1 AND evento='INCLUSAO_CONDUTOR'`, [m1])).c) === 1);

    // ── 2. banco cai 3× DEPOIS de a SEFAZ aceitar → mensagem clara, nada gravado pela metade, órfão no log ──
    erros.length = 0;
    r = await call(ctrl.incluirCondutorCtrl, dbInstavel(db, 0, 3), { params: { id: m1 }, body: { nome: 'Outro Motorista', cpf: '11144477735' } });
    check('2. banco falha 3× pós-SEFAZ → 500 que diz "ACEITOU" e manda NÃO repetir', r.statusCode === 500 && /ACEITOU/.test(String(r.body?.message)) && /NÃO repita/.test(String(r.body?.message)), JSON.stringify(r.body));
    check('2b. nada foi gravado pela metade', Number((await um(`SELECT count(*) c FROM mdfe_condutores WHERE mdfe_id=$1`, [m1])).c) === 1);
    check('2c. o órfão ficou no log do servidor', erros.some((l) => l.includes('[MDFE-EVENTO-ORFAO]')));

    // ── 3. banco falha 1× e se recupera → o retry salva ──
    r = await call(ctrl.incluirCondutorCtrl, dbInstavel(db, 0, 1), { params: { id: m1 }, body: { nome: 'Outro Motorista', cpf: '11144477735' } });
    check('3. banco falha 1× e volta → retry grava → 200', r.statusCode === 200 && Number((await um(`SELECT count(*) c FROM mdfe_condutores WHERE mdfe_id=$1`, [m1])).c) === 2, JSON.stringify(r.body));

    // ── 4. incluir documento: caminho feliz ──
    const chave = chaveComDv('5026080152462800015955001000099901100009990');
    r = await call(ctrl.incluirDocumentoCtrl, db, { params: { id: m1 }, body: { chaves: [chave] } });
    check('4. documento: SEFAZ aceita e grava → 200', r.statusCode === 200 && Number((await um(`SELECT count(*) c FROM mdfe_documentos WHERE mdfe_id=$1`, [m1])).c) === 1, JSON.stringify(r.body));

    // ── 5. encerrar: a SEFAZ responde "já encerrado" e a consulta confirma → sincroniza ──
    const m2 = await semear(990002);
    roteiro.encerramento = { status: 422, body: { error: { message: 'MDF-e já encerrado' } } };
    roteiro.consulta = { status: 200, body: { status: 'encerrado' } };
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m2 }, body: { municipio_id: cidade.id } });
    check('5. SEFAZ já tinha encerrado (tentativa anterior sem gravar) → sincroniza → 200', r.statusCode === 200 && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m2])).status === 'ENCERRADO', JSON.stringify(r.body));

    // ── 6. encerrar: erro de verdade (a consulta NÃO diz encerrado) → recusa, nada muda ──
    const m3 = await semear(990003);
    roteiro.consulta = { status: 200, body: { status: 'autorizado' } };
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m3 }, body: { municipio_id: cidade.id } });
    check('6. erro real da SEFAZ → 502 e o manifesto continua AUTORIZADO', r.statusCode === 502 && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m3])).status === 'AUTORIZADO', JSON.stringify(r.body));

    // ── 6b (01/12/2026). HTTP 200 com o evento RECUSADO pela SEFAZ (codigo ≠ 135) → 422, nada muda ──
    // Defeito real visto no cancelamento de NF-e: a ACBr devolve 200 e a recusa vem dentro do corpo.
    const encOk = roteiro.encerramento;
    roteiro.encerramento = { status: 200, body: { status: 'rejeitado', codigo_status: 609, motivo_status: 'Rejeição de teste' } as any };
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m3 }, body: { municipio_id: cidade.id } });
    check('6b. encerramento 200 mas RECUSADO (609) → 422 e continua AUTORIZADO', r.statusCode === 422 && /609/.test(r.body?.message || '') && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m3])).status === 'AUTORIZADO', JSON.stringify(r.body));
    roteiro.encerramento = encOk;

    // ── 6c (01/12/2026). encerramento SEM veredito (pendente, sem código) → 409, consulta não diz "encerrado" → fica AUTORIZADO ──
    roteiro.encerramento = { status: 200, body: { status: 'pendente' } as any };
    roteiro.consulta = { status: 200, body: { status: 'autorizado' } };
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m3 }, body: { municipio_id: cidade.id } });
    check('6c. encerramento sem veredito → 409 "não confirmou nem recusou" e continua AUTORIZADO', r.statusCode === 409 && /não confirmou nem recusou/.test(r.body?.message || '') && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m3])).status === 'AUTORIZADO', JSON.stringify(r.body));
    check('6d. a recusa/indeterminação deixou rastro em mdfe_eventos', Number((await um(`SELECT count(*) c FROM mdfe_eventos WHERE mdfe_id=$1 AND evento LIKE 'ENCERRAMENTO_%'`, [m3])).c) >= 2);
    // duplicidade (631) + consulta "encerrado" → reconcilia (a SEFAZ já tinha encerrado). Manifesto PRÓPRIO: o m3 segue
    // AUTORIZADO para o teste 7.
    const m3e = await semear(990008);
    roteiro.encerramento = { status: 200, body: { status: 'rejeitado', codigo_status: 631, motivo_status: 'Duplicidade de evento' } as any };
    roteiro.consulta = { status: 200, body: { status: 'encerrado' } };
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m3e }, body: { municipio_id: cidade.id } });
    check('6e. 631 + consulta "encerrado" → 200 e ENCERRADO', r.statusCode === 200 && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m3e])).status === 'ENCERRADO', JSON.stringify(r.body));
    roteiro.encerramento = encOk;
    roteiro.consulta = { status: 200, body: { status: 'autorizado' } };

    // ── 7. trocar veículo, encerramento FALHA → nenhum rascunho órfão, numeração intacta ──
    const antesN = Number((await um(`SELECT count(*) c FROM mdfe`)).c);
    const antesC = (await um(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='MDFE' ORDER BY serie LIMIT 1`)).proximo_numero;
    r = await call(ctrl.trocarVeiculoCtrl, db, { params: { id: m3 }, body: { veiculo_id: veic[1].id, municipio_id: cidade.id } });
    const depoisN = Number((await um(`SELECT count(*) c FROM mdfe`)).c);
    const depoisC = (await um(`SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='MDFE' ORDER BY serie LIMIT 1`)).proximo_numero;
    check('7. troca de veículo com encerramento recusado → 502', r.statusCode === 502, JSON.stringify(r.body));
    check('7b. o rascunho novo foi DESCARTADO e o número devolvido', depoisN === antesN && String(depoisC) === String(antesC), `${antesN}->${depoisN} · ${antesC}->${depoisC}`);

    // ── 8. trocar veículo: tudo certo ──
    roteiro.encerramento = { status: 200, body: { protocolo: '135000000000009', codigo_status: 135 } };
    const m4 = await semear(990004);
    r = await call(ctrl.trocarVeiculoCtrl, db, { params: { id: m4 }, body: { veiculo_id: veic[1].id, municipio_id: cidade.id } });
    const novo8 = r.body?.data;
    check('8. troca de veículo → 201, antigo ENCERRADO, rascunho novo com o veículo novo',
      r.statusCode === 201 && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m4])).status === 'ENCERRADO'
      && novo8?.status === 'RASCUNHO' && String(novo8?.veiculo_id) === String(veic[1].id), JSON.stringify(r.body).slice(0, 200));

    // ── 9. trocar veículo: SEFAZ encerra, mas o banco cai ao gravar → o rascunho FICA e a mensagem avisa ──
    const m5 = await semear(990005);
    erros.length = 0;
    r = await call(ctrl.trocarVeiculoCtrl, dbInstavel(db, 1, 3), { params: { id: m5 }, body: { veiculo_id: veic[1].id, municipio_id: cidade.id } });
    const rascunhos = Number((await um(`SELECT count(*) c FROM mdfe WHERE status='RASCUNHO' AND veiculo_id=$1 AND numero >= $2`, [veic[1].id, Number(contador0 || 1)])).c);
    check('9. banco cai depois do encerramento aceito → 500 "ACEITOU" e avisa que o rascunho foi mantido',
      r.statusCode === 500 && /ACEITOU/.test(String(r.body?.message)) && /foi mantido/.test(String(r.body?.message)), JSON.stringify(r.body));
    check('9b. o rascunho novo continua lá (a SEFAZ já encerrou o antigo)', rascunhos >= 2, `rascunhos=${rascunhos}`);

    // ── 10 (04/12/2026). AUTORIZADO sem id da ACBr → Cancelar e Encerrar recusam SEM chamar a ACBr ──
    // Achado no tenant de demonstração: a chamada ia para `/mdfe//cancelamento` e `/mdfe//encerramento`.
    const m6 = (await um(
      `INSERT INTO mdfe (serie, numero, tipo_emitente, uf_inicio, uf_fim, municipio_carga_id, municipio_carga_nome, municipio_descarga_id, veiculo_id, status, ambiente, resposta, valor_carga, peso_carga)
       VALUES (1,990006,2,'MS','MS',$1,'CIDADE TESTE',$1,$2,'AUTORIZADO','homologacao',NULL,0,0) RETURNING id`,
      [cidade.id, veic[0].id])).id as string;
    const antesCh = chamadas.length;
    r = await call(ctrl.cancelarMdfeCtrl, db, { params: { id: m6 }, body: { justificativa: 'Teste de cancelamento sem registro na ACBr' } });
    check('10. cancelar sem id da ACBr → 409 e continua AUTORIZADO', r.statusCode === 409 && /registro na ACBr/.test(r.body?.message || '') && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m6])).status === 'AUTORIZADO', JSON.stringify(r.body));
    r = await call(ctrl.encerrarMdfeCtrl, db, { params: { id: m6 }, body: { municipio_id: cidade.id } });
    check('10b. encerrar sem id da ACBr → 409 e continua AUTORIZADO', r.statusCode === 409 && /registro na ACBr/.test(r.body?.message || '') && (await um(`SELECT status FROM mdfe WHERE id=$1`, [m6])).status === 'AUTORIZADO', JSON.stringify(r.body));
    check('10c. nenhuma chamada saiu para a ACBr', chamadas.length === antesCh, chamadas.slice(antesCh).join(' | '));
  } finally {
    console.error = ce;
    await limpar();
    await pool.end();
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS ACEITES PASSARAM');
  process.exit(falhas ? 1 : 0);
})().catch(async (e) => { console.error('ERRO FATAL:', e); try { await pool.end(); } catch { /* */ } process.exit(1); });
