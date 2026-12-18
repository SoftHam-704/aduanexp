// Inutilização de NF-e, no tenant DEV softhamdev.
//   npx tsx src/modules/fiscal/inutilizacao.check.ts            → só regras locais, nada sai nem é gravado
//   npx tsx src/modules/fiscal/inutilizacao.check.ts --enviar   → 2 envios à SEFAZ (só homologação)
import { pool, masterPool, createTenantDB } from '../../config/database';
import { situacaoDoRetorno, situacaoDaFalha } from './inutilizacao-situacao';
import { inutilizar, inutilizarSchema, reconsultarInutilizacao, inutilizacaoXml, inutilizacaoPdf, gravar } from './inutilizacao.controller';
import { foraDasFaixas, ambienteAtual } from '../../shared/utils/numeracao-inutilizada';

let falhas = 0;
function check(nome: string, obtido: unknown, esperado: unknown) {
  if (obtido === esperado) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}: obtido ${obtido}, esperado ${esperado}`); }
}

const db = createTenantDB('softhamdev');
async function chamar(fn: any, body: any = {}, params: any = {}): Promise<{ status: number; body: any }> {
  const out = { status: 200, body: undefined as any };
  const res: any = {
    status(s: number) { out.status = s; return res; }, type() { return res; },
    json(b: any) { out.body = b; return res; }, send(b: any) { out.body = b; return res; },
  };
  await fn({ db, body, params, user: {} }, res, (e: any) => { throw e; });
  return out;
}
const pedido = (ini: number, fim: number, extra: object = {}) =>
  inutilizarSchema.parse({ ambiente: 'homologacao', serie: 1, numero_inicial: ini, numero_final: fim, justificativa: 'Teste de inutilizacao em homologacao', ...extra });

(async () => {
  check('102 homologa', situacaoDoRetorno({ status: 'registrado', codigo_status: 102 }), 'HOMOLOGADA');
  check('563 homologa', situacaoDoRetorno({ status: 'rejeitado', codigo_status: 563 }), 'HOMOLOGADA');
  check('rejeição libera', situacaoDoRetorno({ status: 'rejeitado', codigo_status: 241 }), 'REJEITADA');
  check('erro da ACBr não libera', situacaoDoRetorno({ status: 'erro' }), 'PENDENTE');
  check('pendente', situacaoDoRetorno({ status: 'pendente' }), 'PENDENTE');
  check('400 é erro', situacaoDaFalha(400), 'ERRO');
  check('tempo esgotado fica pendente', situacaoDaFalha(0), 'PENDENTE');
  check('500 fica pendente', situacaoDaFalha(500), 'PENDENTE');

  if (await ambienteAtual(db) !== 'homologacao') throw new Error('softhamdev NÃO está em homologação: abortado.');
  const antes = (await db.query(`SELECT count(*)::int n FROM nfe_inutilizacoes`)).rows[0].n;

  check('ambiente diferente do cadastro é recusado', (await chamar(inutilizar, pedido(999600, 999600, { ambiente: 'producao' }))).body.error, 'AMBIENTE_MUDOU');
  check('final menor que inicial', (await chamar(inutilizar, pedido(10, 9))).body.error, 'FAIXA');
  check('faixa grande pede confirmação', (await chamar(inutilizar, pedido(999000, 999060))).body.error, 'CONFIRMAR_FAIXA');
  check('número com NF-e é recusado', (await chamar(inutilizar, pedido(999901, 999901))).body.error, 'NUMERO_COM_NOTA');
  const proc = (await db.query(
    `SELECT COALESCE(p.numero_nota, p.numero) n FROM processos p WHERE NOT EXISTS (SELECT 1 FROM nfes_saida x
      WHERE x.processo_id = p.id OR x.numero = COALESCE(p.numero_nota, p.numero)) AND COALESCE(p.numero_nota, p.numero) > 0 LIMIT 1`)).rows[0];
  if (proc) check('processo sem nota pede confirmação', (await chamar(inutilizar, pedido(proc.n, proc.n))).body.error, 'CONFIRMAR_PROCESSOS');
  else console.log('- sem processo sem nota no softhamdev: D-02 não testado');
  check('nada gravado pelas recusas', (await db.query(`SELECT count(*)::int n FROM nfe_inutilizacoes`)).rows[0].n, antes);

  // Resposta 563 gravada dentro de uma transação desfeita no fim.
  await db.transaction(async (c) => {
    const id = (await c.query(`INSERT INTO nfe_inutilizacoes (serie, numero_inicial, numero_final, ano, ambiente, justificativa)
      VALUES (1, 999700, 999700, 2026, 'homologacao', 'teste da resposta repetida') RETURNING id`)).rows[0].id;
    const m = 'Rejeicao: Ja existe pedido de Inutilizacao com a mesma faixa de inutilizacao[150260000000001]';
    const g = await gravar(c, id, 'HOMOLOGADA', { id: 'evt_repetido', codigo_status: 563 }, m);
    check('563 não guarda o evento repetido', g.acbr_id, null);
    check('563 tira o protocolo do motivo', g.numero_protocolo, '150260000000001');
    const t = await gravar(c, id, 'HOMOLOGADA', { id: 'evt_original', codigo_status: 102 }, 'homologado');
    check('102 atrasado recupera o XML', t.acbr_id, 'evt_original');
    const u = await gravar(c, id, 'REJEITADA', { id: 'evt_x', codigo_status: 241 }, 'x');
    check('homologada não volta atrás', u.status, 'HOMOLOGADA');
    throw new Error('desfaz');
  }).catch((e) => { if (e.message !== 'desfaz') throw e; });

  if (process.argv.includes('--enviar')) {
    const ini = 999500, fim = 999501;
    const r1 = await chamar(inutilizar, pedido(ini, fim));
    console.log('envio 1:', JSON.stringify(r1.body));
    const id = r1.body?.data?.id;
    check('envio 1 homologado', r1.body?.data?.status, 'HOMOLOGADA');
    check('envio 1 cStat 102', r1.body?.data?.codigo_status, 102);
    if (r1.body?.data?.status === 'HOMOLOGADA') {
      const xml = String((await chamar(inutilizacaoXml, {}, { id })).body);
      check('XML disponível', xml.includes('nInut') || xml.includes('NFIni'), true);
      console.log('ano no XML:', xml.match(/<ano>(\d+)<\/ano>/)?.[1], '· série:', xml.match(/<serie>(\d+)<\/serie>/)?.[1]);
      check('PDF disponível', String((await chamar(inutilizacaoPdf, {}, { id })).body).startsWith('%PDF') , true);
      check('repetição é recusada localmente', (await chamar(inutilizar, pedido(ini, fim))).body.error, 'FAIXA_SOBREPOSTA');
      check('numeração pula a faixa', await foraDasFaixas(db, 1, 'homologacao', ini), fim + 1);
      // Simula o tempo esgotado: o sistema "não soube" da resposta e o operador reconsulta.
      await db.query(`UPDATE nfe_inutilizacoes SET status = 'PENDENTE', acbr_id = NULL, atualizado_em = now() - interval '3 minutes' WHERE id = $1`, [id]);
      const r2 = await chamar(reconsultarInutilizacao, {}, { id });
      console.log('envio 2:', JSON.stringify(r2.body));
      check('reenvio da mesma faixa vira HOMOLOGADA', r2.body?.data?.status, 'HOMOLOGADA');
      check('reenvio não duplica registro', (await db.query(
        `SELECT count(*)::int n FROM nfe_inutilizacoes WHERE numero_inicial = $1 AND ambiente = 'homologacao' AND status <> 'ERRO'`, [ini])).rows[0].n, 1);
    }
  }
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo');
})().catch((e) => { falhas++; console.error(e.message); })
  .finally(async () => { await Promise.allSettled([pool.end(), masterPool.end()]); process.exit(falhas ? 1 : 0); });
