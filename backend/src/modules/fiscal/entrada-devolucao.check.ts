// Aceite da fase 2 da devolução de exportação (18/12/2026, war game devolucao-3503).
//   npx tsx src/modules/fiscal/entrada-devolucao.check.ts
// Roda SÓ no tenant DEV softhamdev, com a ACBr SIMULADA (fetch trocado): nada sai para a SEFAZ.
// Semeia notas 990911.. e limpa tudo no fim.
import { createTenantDB, pool } from '../../config/database';
import { env } from '../../config/env';
import { SQL_SALDO_EFETIVO_CTE } from '../../shared/utils/saldo-efetivo';
import { SQL_NUMERO_OCUPADO_SERIE_EXPORT } from '../../shared/utils/numeracao-export';

const TENANT = 'softhamdev';
let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: any) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe !== undefined ? ` — ${JSON.stringify(detalhe)}` : ''}`); }
}
function fakeRes() {
  return { statusCode: 200, body: null as any, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
}
const roteiro = { consulta: {} as any, cancelamento: {} as any, chamadasCancelamento: 0, emissao: { status: 200, body: {} as any }, enviados: [] as any[] };

(async () => {
  (env as any).ACBR_CLIENT_ID_HOM = (env as any).ACBR_CLIENT_ID_HOM || 'check';
  process.env.ACBR_CLIENT_ID_HOM = process.env.ACBR_CLIENT_ID_HOM || 'check';
  (env as any).ACBR_CLIENT_SECRET_HOM = (env as any).ACBR_CLIENT_SECRET_HOM || 'check';
  (globalThis as any).fetch = async (url: any, opt: any) => {
    const u = String(url);
    const resp = (body: any, st = 200) => new Response(JSON.stringify(body), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (u.endsWith('/nfe') && opt?.method === 'POST') {
      roteiro.enviados.push(JSON.parse(opt.body));
      if (roteiro.emissao.status === -1) throw new TypeError('fetch failed');   // queda de rede
      return resp(roteiro.emissao.body, roteiro.emissao.status);
    }
    if (!u.includes('/nfe/')) return resp({ access_token: 'token-simulado', expires_in: 3600 });
    if (u.includes('/cancelamento')) { roteiro.chamadasCancelamento++; return resp(roteiro.cancelamento); }
    return resp(roteiro.consulta);
  };
  const fiscal = await import('./fiscal.controller');
  const contador = await import('../email/contador.controller');
  const db = createTenantDB(TENANT);
  const q = async (sql: string, a: any[] = []) => (await db.query(sql, a)).rows;
  const um = async (sql: string, a: any[] = []) => (await q(sql, a))[0];
  const limpar = async () => {
    await q(`DELETE FROM nfes_saida WHERE tipo = 'ENTRADA_DEV' AND nfe_origem_id IN (SELECT id FROM nfes_saida WHERE acbr_id LIKE 'chkdev-%')`);
    await q(`DELETE FROM nfe_eventos WHERE nfe_saida_id IN (SELECT id FROM nfes_saida WHERE acbr_id LIKE 'chkdev-%')`);
    await q(`DELETE FROM nfes_saida WHERE acbr_id LIKE 'chkdev-%' AND tipo = 'ENTRADA_DEV'`);
    await q(`DELETE FROM nfes_saida WHERE acbr_id LIKE 'chkdev-%'`);
  };
  const chamar = async (fn: any, req: any) => {
    const res = fakeRes(); let err: any = null;
    await fn({ db, params: {}, query: {}, body: {}, user: { role: 'gerencia' }, ...req } as any, res as any, (e: any) => { err = e; });
    if (err) { res.statusCode = 500; res.body = { message: err.message }; }
    return res;
  };
  const status = async (id: string) => (await um(`SELECT status FROM nfes_saida WHERE id = $1`, [id])).status;
  const reconsultar = (id: string) => chamar(fiscal.reconsultar, { params: { id } });
  const cancelar = (id: string) => chamar(fiscal.cancelar, { params: { id }, body: { justificativa: 'Teste da entrada de devolucao de exportacao' } });
  const autorizado = (c: number) => ({ status: 'autorizado', autorizacao: { codigo_status: c, motivo_status: 'Autorizado o uso da NF-e' } });

  await limpar();
  try {
    // processo sem nota ativa, de preferência com mercadoria vinculada (para conferir o saldo)
    const proc = await um(`
      SELECT p.id, p.numero,
             EXISTS (SELECT 1 FROM itens_processo ip JOIN consumo_entrada ce ON ce.item_processo_id = ip.id AND ce.origem='EXPORT' WHERE ip.processo_id = p.id) AS com_consumo
        FROM processos p
       WHERE NOT EXISTS (SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id AND n.status IN ('AUTORIZADA','PROCESSANDO'))
       ORDER BY com_consumo DESC, p.numero LIMIT 1`);
    if (!proc) throw new Error('softhamdev precisa de um processo sem nota ativa');
    const exportado = async () => Number((await um(`
      WITH ${SQL_SALDO_EFETIVO_CTE}
      SELECT COALESCE(SUM(s.exp_ok), 0) AS q FROM saldo s
       WHERE s.id IN (SELECT ce.nota_entrada_item_id FROM consumo_entrada ce JOIN itens_processo ip ON ip.id = ce.item_processo_id WHERE ip.processo_id = $1)`, [proc.id])).q);
    const antes = await exportado();

    const exportacao = (num: number, st = 'AUTORIZADA') => um(
      `INSERT INTO nfes_saida (tipo, processo_id, status, acbr_id, acbr_environment, numero, chave_acesso, payload)
       VALUES ('EXPORTACAO',$1,$2,$3,'homologacao',$4,$5,'{"infNFe":{"total":{"ICMSTot":{"vNF":123.45}}}}') RETURNING id`,
      [proc.id, st, `chkdev-${num}`, num, String(num).padStart(44, '9')]).then((r) => r.id as string);
    const entrada = (origem: string, num: number) => um(
      `INSERT INTO nfes_saida (tipo, nfe_origem_id, status, acbr_id, acbr_environment, numero, chave_acesso, payload)
       VALUES ('ENTRADA_DEV',$1,'PROCESSANDO',$2,'homologacao',$3,$4,'{"infNFe":{"total":{"ICMSTot":{"vNF":123.45}}}}') RETURNING id`,
      [origem, `chkdev-${num}`, num, String(num).padStart(44, '9')]).then((r) => r.id as string);

    const original = await exportacao(990911);
    const comOriginal = await exportado();
    const ent = await entrada(original, 990912);
    check('1. entrada em processamento não mexe na original', (await status(original)) === 'AUTORIZADA');

    roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 225, motivo_status: 'Rejeição: falha de schema' } };
    await reconsultar(ent);
    check('2. entrada rejeitada deixa a original intacta', (await status(original)) === 'AUTORIZADA' && (await status(ent)) === 'REJEITADA');
    await q(`UPDATE nfes_saida SET status='PROCESSANDO' WHERE id=$1`, [ent]);

    roteiro.consulta = autorizado(100);
    await reconsultar(ent);
    check('3. entrada autorizada → original DEVOLVIDA', (await status(original)) === 'DEVOLVIDA' && (await status(ent)) === 'AUTORIZADA');

    const r4 = await reconsultar(original);
    check('4. reconsulta da original NÃO a ressuscita', (await status(original)) === 'DEVOLVIDA' && r4.body?.data?.status === 'DEVOLVIDA', r4.body);

    if (proc.com_consumo) check('5. mercadoria volta ao estoque', comOriginal > antes && (await exportado()) === antes, { antes, comOriginal });
    else console.log('– 5. saldo não conferido: o processo de teste não tem mercadoria vinculada');

    const maximo = Number((await um(`SELECT MAX(numero) AS n FROM nfes_saida WHERE ${SQL_NUMERO_OCUPADO_SERIE_EXPORT}`)).n);
    check('6. o próximo número passa da entrada e da devolvida', maximo >= 990912, maximo);
    let repetiu = false;
    try { await exportacao(990911, 'PROCESSANDO'); repetiu = true; } catch { /* índice único */ }
    check('7. o número da nota devolvida não pode ser reusado', !repetiu);

    roteiro.chamadasCancelamento = 0;
    const r8 = await cancelar(original);
    check('8. cancelar a devolvida: recusado sem chamar a SEFAZ', r8.statusCode === 409 && roteiro.chamadasCancelamento === 0, r8.body);

    const lista = await chamar(fiscal.listNfes, { query: { operacao: 'EXPORTACAO', q: '9999999999' } });
    const linhas: any[] = lista.body?.data || [];
    const doTeste = (id: string) => linhas.find((l) => l.id === id);
    check('9. lista fiscal mostra a devolvida e a entrada, no mesmo processo',
      doTeste(original)?.status === 'DEVOLVIDA' && doTeste(ent)?.processo_id === proc.id, lista.body);
    check('9b. valor vem do XML emitido e o resumo não soma a entrada',
      Number(doTeste(original)?.valor) === 123.45 && !(lista.body?.resumo || []).some((s: any) => s.status === 'AUTORIZADA' && Number(s.valor) > 0), lista.body?.resumo);

    const hoje = new Date();
    const dia = (d: number) => new Date(hoje.getTime() + d * 86400000).toISOString().slice(0, 10);
    const pend = await chamar(contador.listarPendentes, { query: { data_de: dia(-1), data_ate: dia(1) } });
    const ids = (pend.body?.data || []).map((n: any) => n.id);
    check('10. o contador recebe a devolvida e a entrada', ids.includes(original) && ids.includes(ent), pend.body);

    roteiro.chamadasCancelamento = 0;
    const semPapel = await chamar(fiscal.cancelar, { params: { id: ent }, user: { role: 'operador' }, body: { justificativa: 'Teste da entrada de devolucao de exportacao' } });
    check('10b. operador não cancela entrada', semPapel.statusCode === 403 && roteiro.chamadasCancelamento === 0, semPapel.body);
    roteiro.cancelamento = { status: 'rejeitado', codigo_status: 501, motivo_status: 'Rejeição: prazo de cancelamento superior ao previsto' };
    const recusado = await cancelar(ent);
    check('10c. SEFAZ recusa o cancelamento da entrada: original segue DEVOLVIDA',
      recusado.statusCode === 422 && (await status(original)) === 'DEVOLVIDA' && (await status(ent)) === 'AUTORIZADA', recusado.body);
    roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 539, motivo_status: 'Duplicidade' } };
    await reconsultar(ent);
    check('10d. resposta atrasada não rebaixa a entrada autorizada', (await status(ent)) === 'AUTORIZADA' && (await status(original)) === 'DEVOLVIDA');
    roteiro.consulta = autorizado(100);

    // entrada cancelada na SEFAZ: a original volta a valer
    roteiro.cancelamento = { status: 'registrado', codigo_status: 135, motivo_status: 'Evento registrado' };
    const r11 = await cancelar(ent);
    check('11. cancelar a entrada devolve a original para AUTORIZADA', r11.statusCode === 200 && (await status(original)) === 'AUTORIZADA' && (await status(ent)) === 'CANCELADA', r11.body);

    // reemissão: original devolvida libera o processo; aí a entrada não pode mais ser cancelada
    const ent2 = await entrada(original, 990913);
    await reconsultar(ent2);
    const nova = await exportacao(990914);
    check('12. processo liberado para nova NF-e', !!nova && (await status(original)) === 'DEVOLVIDA');
    roteiro.chamadasCancelamento = 0;
    const r13 = await cancelar(ent2);
    check('13. entrada com nota nova emitida: cancelamento recusado sem chamar a SEFAZ', r13.statusCode === 409 && roteiro.chamadasCancelamento === 0, r13.body);

    // ── fase 3: emissão (ACBr simulada) ──
    await limpar();
    const base = await um(`SELECT payload FROM nfes_saida WHERE tipo='EXPORTACAO' AND payload #> '{infNFe,det}' IS NOT NULL AND acbr_environment='homologacao' ORDER BY criado_em DESC LIMIT 1`);
    const emis = await import('./entrada-devolucao-emissao');
    for (const d of base.payload.infNFe.det) d.prod.CFOP = '7501';
    const orig = await exportacao(990915);
    await q(`UPDATE nfes_saida SET payload = $2 WHERE id = $1`, [orig, JSON.stringify(base.payload)]);
      const direta = JSON.parse(JSON.stringify(base.payload));
      direta.infNFe.det[0].prod.CFOP = '7102';
      await q(`UPDATE nfes_saida SET payload = $2 WHERE id = $1`, [orig, JSON.stringify(direta)]);
      const r7102 = await chamar(emis.emitirEntradaDevolucao, { params: { id: orig }, body: { motivo: 'Carga nao coube na carreta (teste)' } });
      check('13b. nota 7102 não é devolvida com 3503', r7102.body?.error === 'CFOP_INCOMPATIVEL' && !roteiro.enviados.length, r7102.body);
      await q(`UPDATE nfes_saida SET payload = $2 WHERE id = $1`, [orig, JSON.stringify(base.payload)]);
    const emitir = () => chamar(emis.emitirEntradaDevolucao, { params: { id: orig }, body: { motivo: 'Carga nao coube na carreta (teste)' } });
    const entradas = () => q(`SELECT id, status, numero, acbr_id FROM nfes_saida WHERE nfe_origem_id = $1 ORDER BY criado_em`, [orig]);
    const contadorSerie = async () => Number((await um(`SELECT proximo_numero AS n FROM numeracao_fiscal WHERE tipo_documento_codigo='NFE_EXPORT'`)).n);
    const serieAntes = await contadorSerie();
    try {
      roteiro.emissao = { status: 400, body: { error: { message: 'ValidationFailed' } } };
      let e = await emitir();
      check('14. ACBr recusa o JSON: nada fica gravado e o número volta', e.statusCode === 502 && !(await entradas()).length && (await status(orig)) === 'AUTORIZADA', e.body);

      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-rej' } };
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 225, motivo_status: 'Rejeição: falha de schema' } };
      e = await emitir();
      check('15. SEFAZ rejeita: entrada REJEITADA, original intacta', e.body?.data?.status === 'REJEITADA' && (await status(orig)) === 'AUTORIZADA', e.body);

      roteiro.emissao = { status: -1, body: {} };
      e = await emitir();
      const presa = (await entradas()).find((x: any) => x.status === 'PROCESSANDO');
      check('16. queda de rede: entrada fica PROCESSANDO', e.statusCode === 502 && !!presa && (await status(orig)) === 'AUTORIZADA', e.body);
      const imediato = await emitir();
      check('17. reenvio imediato é recusado', imediato.statusCode === 409, { http: imediato.statusCode, ...imediato.body });
      await q(`UPDATE nfes_saida SET atualizado_em = now() - interval '5 minutes' WHERE id = $1`, [presa?.id]);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-ok' } };
      roteiro.consulta = autorizado(100);
      roteiro.enviados = [];
      e = await emitir();
      const p = roteiro.enviados[0]?.infNFe;
      check('18. reenvio usa o MESMO número e autoriza; original DEVOLVIDA', e.body?.data?.emitida === true && e.body.data.numero === Number(presa?.numero) && (await status(orig)) === 'DEVOLVIDA', e.body);
      check('19. payload: entrada, finNFe 4, CFOP 3503, sem exporta e só a original referenciada',
        p?.ide?.tpNF === 0 && p?.ide?.finNFe === 4 && !p.exporta && p.det.every((d: any) => d.prod.CFOP === '3503') && p.ide.NFref.length === 1 && p.ide.NFref[0].refNFe === String(990915).padStart(44, '9'), p?.ide);

      // 204 no reenvio: a SEFAZ já tinha a entrada
      const nova204 = async (num: number) => {
        await limpar();
        const id = await exportacao(num);
        await q(`UPDATE nfes_saida SET payload=$2 WHERE id=$1`, [id, JSON.stringify(base.payload)]);
        return id;
      };
      const emitirDe = (id: string) => chamar(emis.emitirEntradaDevolucao, { params: { id }, body: { motivo: 'Carga nao coube na carreta (teste)' } });
      const entradaDe = (id: string) => um(`SELECT id, status, numero, acbr_id FROM nfes_saida WHERE nfe_origem_id=$1 ORDER BY criado_em DESC LIMIT 1`, [id]);
      const envelhecer = (id: string) => q(`UPDATE nfes_saida SET atualizado_em = now() - interval '5 minutes' WHERE id=$1`, [id]);
      const presaDe = async (id: string) => {
        roteiro.emissao = { status: -1, body: {} };
        await emitirDe(id);
        const e = await entradaDe(id);
        await envelhecer(e.id);
        roteiro.enviados = [];
        return e;
      };

      let o = await nova204(990917);
      await presaDe(o);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-204' } };
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 204, motivo_status: 'Rejeição: Duplicidade de NF-e' } };
      e = await emitirDe(o);
      let en = await entradaDe(o);
      check('21. reenvio com 204: não autoriza sozinho, fica PROCESSANDO e a original intacta',
        e.body?.data?.emitida === false && en.status === 'PROCESSANDO' && en.acbr_id === null && (await status(o)) === 'AUTORIZADA', { r: e.body, en });
      const desfechos = await import('./entrada-devolucao-desfecho');
      const resolver = (id: string, resultado: string, protocolo = '') => chamar(desfechos.informarDesfecho, { params: { id }, body: { resultado, protocolo } });
      const cedo = await (async () => { await q(`UPDATE nfes_saida SET atualizado_em=now() WHERE id=$1`, [en.id]); return resolver(en.id, 'AUTORIZADA', '150260000000001'); })();
      await envelhecer(en.id);
      const semProt = await resolver(en.id, 'AUTORIZADA');
      const ver = await chamar(desfechos.verDesfecho, { params: { id: en.id } });
      check('22. desfecho: mostra a chave, exige protocolo e espera o envio em andamento',
        ver.body?.data?.situacao === 'ENVIO' && ver.body.data.chave?.length === 44 && semProt.statusCode === 400 && cedo.statusCode === 409, { ver: ver.body, semProt: semProt.body, cedo: cedo.body });
      await resolver(en.id, 'AUTORIZADA', '150260000000001');
      check('22b. informada autorizada: entrada AUTORIZADA, original DEVOLVIDA e não sai segunda entrada',
        (await status(en.id)) === 'AUTORIZADA' && (await status(o)) === 'DEVOLVIDA' && (await emitirDe(o)).statusCode === 409 && (await resolver(en.id, 'AUTORIZADA', '150260000000001')).statusCode === 409);

      o = await nova204(990925);
      const presa22 = await presaDe(o);
      const serie22 = await contadorSerie();
      await resolver(presa22.id, 'NAO_EXISTE');
      check('22c. informada inexistente: entrada REJEITADA, número volta, original intacta',
        (await status(presa22.id)) === 'REJEITADA' && serie22 === Number(presa22.numero) + 1 && (await contadorSerie()) === Number(presa22.numero) && (await status(o)) === 'AUTORIZADA');

      o = await nova204(990918);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-erro' } };
      roteiro.consulta = { status: 'registrado' };
      await emitirDe(o);
      en = await entradaDe(o);
      roteiro.consulta = { status: 'erro' };
      await reconsultar(en.id);
      en = await entradaDe(o);
      check('23. ACBr "erro" sem código: entrada segue PROCESSANDO e reenviável', en.status === 'PROCESSANDO' && en.acbr_id === null, en);
      roteiro.consulta = autorizado(100);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-23' } };
      roteiro.enviados = [];
      const juntos = await Promise.all([emitirDe(o), emitirDe(o)]);
      check('24. dois reenvios ao mesmo tempo: só um transmite', roteiro.enviados.length === 1 && juntos.filter((r) => r.statusCode === 409).length === 1,
        { enviados: roteiro.enviados.length, http: juntos.map((r) => r.statusCode) });

      o = await nova204(990919);
      const presa25 = await presaDe(o);
      roteiro.chamadasCancelamento = 0;
      const r25 = await cancelar(o);
      check('25. original com entrada pendente não pode ser cancelada', r25.statusCode === 409 && roteiro.chamadasCancelamento === 0, r25.body);
      const serie25 = await contadorSerie();
      roteiro.emissao = { status: 400, body: { error: { message: 'ValidationFailed' } } };
      e = await emitirDe(o);
      check('26. reenvio recusado na validação: entrada REJEITADA e número devolvido',
        (await status(presa25.id)) === 'REJEITADA' && serie25 === Number(presa25.numero) + 1 && (await contadorSerie()) === Number(presa25.numero), e.body);

      // 204 logo no 1º envio: pode ser a própria entrada (retransmissão da ACBr). Nada de número novo.
      o = await nova204(990921);
      roteiro.enviados = [];
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-1o' } };
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 204, motivo_status: 'Rejeição: Duplicidade de NF-e' } };
      e = await emitirDe(o);
      en = await entradaDe(o);
      check('31. 204 no 1º envio: um envio só, fica pendente, original intacta',
        roteiro.enviados.length === 1 && en.status === 'PROCESSANDO' && en.acbr_id === null && (await status(o)) === 'AUTORIZADA', { n: roteiro.enviados.length, r: e.body });
      await envelhecer(en.id);
      const nao = await resolver(en.id, 'NAO_EXISTE');
      check('31b. com 204 gravado, "não existe" é recusado', nao.body?.error === 'EXISTE_NA_SEFAZ' && (await status(en.id)) === 'PROCESSANDO', nao.body);
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 228, motivo_status: 'Data de emissão atrasada' } };
      await emitirDe(o);
      await envelhecer(en.id);
      const depois228 = await resolver(en.id, 'NAO_EXISTE');
      check('31c. reenvio rejeitado depois do 204 segue pendente e a prova não se apaga',
        (await status(en.id)) === 'PROCESSANDO' && depois228.body?.error === 'EXISTE_NA_SEFAZ', depois228.body);

      o = await nova204(990926);
      const presa41 = await presaDe(o);
      const serie41 = await contadorSerie();
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-41' } };
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 228, motivo_status: 'Data de emissão atrasada' } };
      await emitirDe(o);
      check('41. reenvio rejeitado pela SEFAZ: fica pendente e o número não volta',
        (await status(presa41.id)) === 'PROCESSANDO' && (await contadorSerie()) === serie41 && (await status(o)) === 'AUTORIZADA', await status(presa41.id));

      o = await nova204(990927);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-42' } };
      roteiro.consulta = { status: 'registrado' };
      await emitirDe(o);
      en = await entradaDe(o);
      const serie42 = await contadorSerie();
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 225, motivo_status: 'Rejeição: falha de schema' } };
      await reconsultar(en.id);
      await reconsultar(en.id);
      check('42. rejeição vista na reconsulta devolve o número, uma vez só',
        serie42 === Number(en.numero) + 1 && (await contadorSerie()) === Number(en.numero), { serie42, agora: await contadorSerie() });

      // "não existe" informado cedo demais: o 539 seguinte reabre a anterior em vez de sair outra
      o = await nova204(990928);
      const presa43 = await presaDe(o);
      await resolver(presa43.id, 'NAO_EXISTE');
      roteiro.enviados = [];
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-43' } };
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 539, motivo_status: 'Duplicidade com diferença na chave' } };
      await emitirDe(o);
      check('43. 539 sobre número declarado inexistente: reabre a anterior e não usa número novo',
        roteiro.enviados.length === 1 && (await status(presa43.id)) === 'PROCESSANDO' && (await status(o)) === 'AUTORIZADA', { n: roteiro.enviados.length });

      o = await nova204(990922);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-lenta' } };
      roteiro.consulta = { status: 'registrado' };
      await emitirDe(o);
      en = await entradaDe(o);
      roteiro.consulta = { status: 'rejeitado', autorizacao: { codigo_status: 204, motivo_status: 'Rejeição: Duplicidade de NF-e' } };
      await reconsultar(en.id);
      en = await entradaDe(o);
      check('32. 204 visto só na reconsulta: fica reenviável, sem autorizar', en.status === 'PROCESSANDO' && en.acbr_id === null && (await status(o)) === 'AUTORIZADA', en);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-32' } };
      e = await emitirDe(o);
      const { chaveDoPayload } = await import('./entrada-devolucao');
      check('33. o reenvio que repete 204 continua sem autorizar', (await status(en.id)) === 'PROCESSANDO' && (await status(o)) === 'AUTORIZADA', e.body);
      await envelhecer(en.id);
      await resolver(en.id, 'AUTORIZADA', '150260000000002');
      en = await um(`SELECT status, chave_acesso, payload FROM nfes_saida WHERE id=$1`, [en.id]);
      check('33b. o desfecho grava a chave calculada', en.status === 'AUTORIZADA' && en.chave_acesso === chaveDoPayload(en.payload), en.status);
      const real = await um(`SELECT chave_acesso, payload FROM nfes_saida WHERE length(chave_acesso)=44 AND payload #>> '{infNFe,ide,cNF}' IS NOT NULL
                             AND acbr_environment='homologacao' AND acbr_id NOT LIKE 'chkdev-%' ORDER BY criado_em DESC LIMIT 1`);
      if (real) check('34. a chave calculada é a que a SEFAZ deu a uma nota real', chaveDoPayload(real.payload) === real.chave_acesso, { calc: chaveDoPayload(real.payload), real: real.chave_acesso });
      else console.log('– 34. sem nota real para conferir a chave');
      // SMTP falso só para passar da validação: sem XML, nada chega a ser enviado.
      const smtp = await um(`SELECT smtp_host, smtp_remetente FROM config_email WHERE singleton = true`);
      if (smtp && !smtp.smtp_host) {
        await q(`UPDATE config_email SET smtp_host='smtp.invalid', smtp_remetente='teste@exemplo.test' WHERE singleton = true`);
        try {
          const semXml = await chamar(contador.enviarContador, { body: { data_de: dia(-1), data_ate: dia(1), to: 'teste@exemplo.test',
            nfe_ids: [(await entradaDe(o)).id] } });
          check('35. entrada sem XML não é dada como enviada ao contador', semXml.statusCode === 404 && /sem XML/.test(semXml.body?.message || ''), semXml.body);
        } finally {
          await q(`UPDATE config_email SET smtp_host=$1, smtp_remetente=$2 WHERE singleton = true`, [smtp.smtp_host, smtp.smtp_remetente]);
        }
      } else console.log('– 35. não testado: precisa de config_email sem SMTP no tenant de teste');

      o = await nova204(990923);
      const presa36 = await presaDe(o);
      roteiro.emissao = { status: 400, body: { error: { message: 'Documento ja existente' } } };
      await emitirDe(o);
      check('36. reenvio com outro erro 400 não rejeita nem libera o número', (await status(presa36.id)) === 'PROCESSANDO');

      // cancelamento sem resposta: a reconsulta da entrada conserta
      o = await nova204(990924);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-37' } };
      roteiro.consulta = autorizado(100);
      await emitirDe(o);
      en = await entradaDe(o);
      roteiro.cancelamento = { status: 'pendente' };
      const semResposta = await cancelar(en.id);
      const noMeio = await status(o);
      await reconsultar(en.id);
      check('37. cancelamento sem resposta: consultar NÃO libera o processo',
        semResposta.statusCode === 409 && noMeio === 'AUTORIZADA' && (await status(o)) === 'AUTORIZADA' && (await status(en.id)) === 'AUTORIZADA', { http: semResposta.statusCode, noMeio });
      const cedoCanc = await resolver(en.id, 'AUTORIZADA');
      check('37b. desfecho do cancelamento espera 2 minutos', cedoCanc.statusCode === 409, cedoCanc.body);
      roteiro.cancelamento = { status: 'rejeitado', codigo_status: 501, motivo_status: 'Rejeição: prazo' };
      await cancelar(en.id);
      check('37c. segundo pedido recusado não apaga a pendência', (await status(o)) === 'AUTORIZADA'
        && /^Cancelamento sem resposta/.test((await um(`SELECT motivo_rejeicao AS m FROM nfes_saida WHERE id=$1`, [en.id])).m || ''));
      roteiro.cancelamento = { status: 'pendente' };
      await envelhecer(en.id);
      await resolver(en.id, 'AUTORIZADA');
      check('38. informado que não cancelou: original volta a DEVOLVIDA', (await status(o)) === 'DEVOLVIDA');
      await cancelar(en.id);
      await envelhecer(en.id);
      await resolver(en.id, 'CANCELADA', '150260000000003');
      check('39. informado que cancelou: entrada CANCELADA, original AUTORIZADA', (await status(en.id)) === 'CANCELADA' && (await status(o)) === 'AUTORIZADA');
      await q(`UPDATE nfes_saida SET status='CANCELADA' WHERE id=$1`, [en.id]);
      await emitirDe(o);
      en = await entradaDe(o);
      await cancelar(en.id);
      roteiro.consulta = { status: 'cancelado' };
      await reconsultar(en.id);
      check('40. cancelamento aceito depois: a consulta cancela a entrada e a original segue valendo',
        (await status(en.id)) === 'CANCELADA' && (await status(o)) === 'AUTORIZADA', await status(en.id));
      roteiro.consulta = autorizado(100);

      // cancelamento que se confirma depois de sair a nota nova: aviso gravado nas notas
      o = await nova204(990929);
      roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-44' } };
      await emitirDe(o);
      en = await entradaDe(o);
      const nova44 = await exportacao(990930);
      roteiro.consulta = { status: 'cancelado' };
      await reconsultar(en.id);
      await reconsultar(en.id);
      const avisos = await q(`SELECT motivo_rejeicao AS m FROM nfes_saida WHERE id = ANY($1)`, [[en.id, o, nova44]]);
      check('44. duas exportações valendo: o aviso fica nas três notas', avisos.length === 3 && avisos.every((x: any) => /^ATENÇÃO/.test(x.m || '')), avisos);
      roteiro.consulta = autorizado(100);

      // o fluxo inteiro: devolver → ajustar → emitir de novo pela função real
      await limpar();
      const processos = await import('../processos/processos.controller');
      const alvo = await um(`SELECT n.processo_id AS id, p.numero_nota, p.total_nota FROM nfes_saida n JOIN processos p ON p.id = n.processo_id
                              WHERE n.tipo='EXPORTACAO' AND n.payload #> '{infNFe,det}' IS NOT NULL AND n.acbr_environment='homologacao'
                                AND NOT EXISTS (SELECT 1 FROM nfes_saida x WHERE x.processo_id = n.processo_id AND x.status IN ('AUTORIZADA','PROCESSANDO'))
                              ORDER BY n.criado_em DESC LIMIT 1`);
      const ultimaRejeitada = (await um(`SELECT COALESCE(MAX(criado_em), now()) AS t FROM nfes_saida`)).t;
      try {
        const velha = await um(
          `INSERT INTO nfes_saida (tipo, processo_id, status, acbr_id, acbr_environment, numero, chave_acesso, payload)
           VALUES ('EXPORTACAO',$1,'AUTORIZADA','chkdev-990920','homologacao',990920,$2,$3) RETURNING id`,
          [alvo.id, String(990920).padStart(44, '9'), JSON.stringify(base.payload)]);
        await q(`UPDATE processos SET numero_nota = 990920 WHERE id = $1`, [alvo.id]);
        roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-dev' } };
        roteiro.consulta = autorizado(100);
        await emitirDe(velha.id);
        const espelho = await chamar(processos.getEspelho, { params: { id: alvo.id } });
        check('27. o espelho mostra número novo, não o da devolvida',
          Number(espelho.body?.data?.numero) > 990920 && espelho.body.data.numero_projetado === true, espelho.body?.data?.numero ?? espelho.body);
        roteiro.emissao = { status: 200, body: { id: 'chkdev-acbr-nova' } };
        const reemissao = await chamar(processos.emitirNfe, { params: { id: alvo.id } });
        check('28. emissão real depois da devolução: autorizada com número novo',
          reemissao.body?.data?.emitida === true && Number(reemissao.body.data.numero_nfe) > 990920 && (await status(velha.id)) === 'DEVOLVIDA', reemissao.body);

        // DU-E e MDF-e avisam
        const due = await import('../due/due.controller');
        const mdfe = await import('../mdfe/mdfe.controller');
        const d = await um(`SELECT dn.due_id, dn.nfe_saida_id FROM due_nfes dn LIMIT 1`);
        if (d) {
          const antesSt = await status(d.nfe_saida_id);
          try {
            await q(`UPDATE nfes_saida SET status='DEVOLVIDA' WHERE id=$1`, [d.nfe_saida_id]);
            const r = await chamar(due.getDue, { params: { id: d.due_id } });
            check('29. a DU-E avisa da nota devolvida', r.body?.data?.avisos?.length === 1, r.body?.data?.avisos ?? r.body);
          } finally { await q(`UPDATE nfes_saida SET status=$2 WHERE id=$1`, [d.nfe_saida_id, antesSt]); }
        } else console.log('– 29. sem DU-E no tenant de teste');
        const m = await um(`SELECT d.mdfe_id, d.id FROM mdfe_documentos d LIMIT 1`);
        if (m) {
          const chaveAntes = (await um(`SELECT chave FROM mdfe_documentos WHERE id=$1`, [m.id])).chave;
          try {
            await q(`UPDATE mdfe_documentos SET chave=$2 WHERE id=$1`, [m.id, String(990920).padStart(44, '9')]);
            const r = await chamar(mdfe.previaMdfe, { params: { id: m.mdfe_id } });
            check('30. o MDF-e avisa da nota devolvida', r.body?.data?.avisos?.length === 1, r.body);
          } finally { await q(`UPDATE mdfe_documentos SET chave=$2 WHERE id=$1`, [m.id, chaveAntes]); }
        } else console.log('– 30. sem MDF-e no tenant de teste');
      } finally {
        await q(`DELETE FROM nfes_saida WHERE tipo='ENTRADA_DEV' AND nfe_origem_id IN (SELECT id FROM nfes_saida WHERE acbr_id='chkdev-990920')`);
        await q(`DELETE FROM nfes_saida WHERE acbr_id LIKE 'chkdev-%' AND processo_id=$1`, [alvo.id]);
        await q(`UPDATE processos SET numero_nota=$2 WHERE id=$1`, [alvo.id, alvo.numero_nota]);
      }

      const ambienteAntes = (await um(`SELECT ambiente FROM config_emitente WHERE singleton = true`)).ambiente;
      await q(`UPDATE config_emitente SET ambiente = 1 WHERE singleton = true`);
      try {
        await limpar();
        const outra = await exportacao(990916);
        await q(`UPDATE nfes_saida SET payload=$2 WHERE id=$1`, [outra, JSON.stringify(base.payload)]);
        roteiro.enviados = [];
        const prod = await chamar(emis.emitirEntradaDevolucao, { params: { id: outra }, body: { motivo: 'Carga nao coube na carreta (teste)' } });
        check('20. produção recusada sem transmitir', prod.statusCode === 409 && !roteiro.enviados.length, prod.body);
        const liberadaAntes = (await um(`SELECT producao_liberada FROM config_emitente WHERE singleton = true`)).producao_liberada;
        try {
          await q(`UPDATE config_emitente SET producao_liberada = false WHERE singleton = true`);
          const semChave = await chamar(emis.emitirEntradaDevolucao, { params: { id: outra }, body: { motivo: 'Carga nao coube na carreta (teste)' } });
          check('20b. produção sem a 2ª chave é recusada por ela', semChave.body?.error === 'PRODUCAO_NAO_LIBERADA' && !roteiro.enviados.length, semChave.body);
        } finally {
          await q(`UPDATE config_emitente SET producao_liberada = $1 WHERE singleton = true`, [liberadaAntes]);
        }
      } finally {
        await q(`UPDATE config_emitente SET ambiente = $1 WHERE singleton = true`, [ambienteAntes]);
      }
    } finally {
      await q(`UPDATE numeracao_fiscal SET proximo_numero=$1 WHERE tipo_documento_codigo='NFE_EXPORT'`, [serieAntes]);
    }
  } catch (e: any) {
    check('execução sem erro inesperado', false, e.message);
  } finally {
    await limpar();
    await pool.end();
  }
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})();
