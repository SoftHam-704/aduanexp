// Editar a quantidade do item no processo: a tributável, o preço e o peso acompanham a nota do fornecedor.
// Chama o handler real (updateConsumo) no tenant DEV softhamdev, dentro de uma transação que SEMPRE é desfeita:
//   npx tsx src/modules/processos/item-quantidade.check.ts
import { pool } from '../../config/database';
import { updateConsumo } from './processos.controller';

let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: unknown) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome} — ${JSON.stringify(detalhe)}`); }
}

async function main() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SET LOCAL search_path TO "softhamdev", public');
    const alvo = (await c.query(`
      SELECT ce.id AS consumo, ce.item_processo_id AS item, ip.processo_id AS proc, ce.nota_entrada_item_id AS nei
        FROM consumo_entrada ce JOIN itens_processo ip ON ip.id = ce.item_processo_id
       WHERE ce.origem = 'EXPORT'
         AND NOT EXISTS (SELECT 1 FROM nfes_saida s WHERE s.processo_id = ip.processo_id AND s.status IN ('AUTORIZADA','PROCESSANDO'))
         AND (SELECT count(*) FROM consumo_entrada x WHERE x.nota_entrada_item_id = ce.nota_entrada_item_id) = 1
         AND (SELECT count(*) FROM consumo_entrada x WHERE x.item_processo_id = ce.item_processo_id) = 1
       LIMIT 1`)).rows[0];
    if (!alvo) throw new Error('softhamdev não tem item de processo sem NF-e para o teste.');

    const db = { query: (s: string, a?: any[]) => c.query(s, a), transaction: async (fn: any) => {
      await c.query('SAVEPOINT h');
      try { const r = await fn(c); await c.query('RELEASE h'); return r; } catch (e) { await c.query('ROLLBACK TO h'); throw e; }
    } };
    // nota: 30 UN; tributável e unidade variam por cenário. Item vinculado por inteiro.
    const preparar = async (trib: number | null, unid: string | null, item: { trib: number; unid: string; peso: number | null; original?: number }) => {
      await c.query(`UPDATE notas_entrada_itens SET quantidade = 30, unidade = 'UN', quantidade_trib = $2, unidade_trib = $3 WHERE id = $1`, [alvo.nei, trib, unid]);
      await c.query(`UPDATE consumo_entrada SET quantidade = 30 WHERE id = $1`, [alvo.consumo]);
      await c.query(`UPDATE itens_processo SET quantidade = 30, unidade = 'UN', valor_unitario = 139.0517, valor_total = 4171.55, quantidade_trib = $2,
        unidade_tributaria = $3, peso_liquido = $4, quantidade_trib_original = $5, preco_unitario_trib = 1 WHERE id = $1`, [alvo.item, item.trib, item.unid, item.peso, item.original ?? null]);
    };
    // FOR UPDATE na leitura: depois de um ROLLBACK TO, o balanceador do cluster pode mandar um SELECT simples para a réplica.
    const editar = async (q: number) => {
      const res: any = { statusCode: 200, status(s: number) { this.statusCode = s; return this; }, json(b: any) { this.body = b; return this; } };
      let erro: any = null;
      await updateConsumo({ db, params: { id: alvo.proc, itemId: alvo.item, consumoId: alvo.consumo }, body: { quantidade: q } } as any, res, (e: any) => { erro = e; });
      const i = (await c.query(`SELECT quantidade::float q, quantidade_trib::float t, unidade_tributaria u, peso_liquido::float p, valor_total::float v, preco_unitario_trib::float pu FROM itens_processo WHERE id = $1 FOR UPDATE`, [alvo.item])).rows[0];
      return { ...i, status: erro ? String(erro.message) : res.statusCode };
    };
    const igual = (a: any, b: any) => Object.keys(b).every((k) => a[k] === b[k]);

    await preparar(411, 'KG', { trib: 411, unid: 'KG', peso: 411 });
    let r = await editar(27);
    check('1. 30 UN = 411 KG reduzido para 27 UN vira 369,9 KG, com peso e preço junto', igual(r, { status: 200, q: 27, t: 369.9, u: 'KG', p: 369.9, v: 3754.4, pu: 10.149770 }), r);
    r = await editar(30);
    check('2. voltar para 30 UN devolve os 411 KG', igual(r, { status: 200, q: 30, t: 411, p: 411 }), r);

    await preparar(411, 'KG', { trib: 30, unid: 'KG', peso: 411 });
    r = await editar(10);
    check('3. item já estragado pelo defeito antigo se conserta na próxima edição', igual(r, { status: 200, q: 10, t: 137, p: 137 }), r);

    await preparar(30, 'UN', { trib: 30, unid: 'UN', peso: 55 });
    r = await editar(12);
    check('4. nota na mesma unidade: tributável = comercial, peso digitado não muda', igual(r, { status: 200, q: 12, t: 12, u: 'UN', p: 55 }), r);

    await preparar(null, null, { trib: 30, unid: 'UN', peso: null });
    r = await editar(12);
    check('5. nota sem tributável: usa a comercial', igual(r, { status: 200, q: 12, t: 12, u: 'UN', p: null }), r);

    await preparar(411, 'KG', { trib: 328.8, unid: 'KG', peso: 328.8, original: 411 });
    r = await editar(15);
    check('6. correção manual do operador é mantida na proporção', igual(r, { status: 200, q: 15, t: 164.4, u: 'KG', p: 164.4 }), r);

    await preparar(411, 'KG', { trib: 411, unid: 'KG', peso: 411 });
    r = await editar(31);
    check('7. acima do saldo é recusado e nada muda', igual(r, { status: 400, q: 30, t: 411, p: 411 }), r);
  } finally {
    await c.query('ROLLBACK').catch(() => {});
    c.release();
    await pool.end();
  }
  console.log(falhas ? `${falhas} falha(s)` : 'Tudo certo');
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
