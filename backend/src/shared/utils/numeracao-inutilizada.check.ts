// Numeração pula faixas inutilizadas. Roda no tenant DEV softhamdev, dentro de uma transação
// desfeita no fim (nada fica gravado):   npx tsx src/shared/utils/numeracao-inutilizada.check.ts
import { pool } from '../../config/database';
import { foraDasFaixas, NUMERO_OCUPADO } from './numeracao-inutilizada';

let falhas = 0;
function check(nome: string, obtido: unknown, esperado: unknown) {
  if (obtido === esperado) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}: obtido ${obtido}, esperado ${esperado}`); }
}

(async () => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SET LOCAL search_path TO softhamdev, public');
    const faixa = (serie: number, ini: number, fim: number, status: string, amb = 'homologacao') => c.query(
      `INSERT INTO nfe_inutilizacoes (serie, numero_inicial, numero_final, ano, ambiente, justificativa, status)
       VALUES ($1,$2,$3,2026,$4,'teste da numeracao inutilizada',$5)`, [serie, ini, fim, amb, status]);
    const prox = (serie: number, n: number, amb = 'homologacao') => foraDasFaixas(c, serie, amb, n);
    const B = 900000;   // longe de qualquer faixa real
    await faixa(1, B + 10, B + 12, 'HOMOLOGADA');
    await faixa(1, B + 13, B + 13, 'PENDENTE');
    await faixa(1, B + 20, B + 25, 'REJEITADA');
    await faixa(1, B + 30, B + 35, 'ERRO');
    await faixa(1, B + 40, B + 45, 'HOMOLOGADA', 'producao');
    await faixa(2, B + 50, B + 52, 'HOMOLOGADA');

    check('antes da faixa não muda', await prox(1, B + 9), B + 9);
    check('início da faixa, emendada com a pendente', await prox(1, B + 10), B + 14);
    check('meio da faixa', await prox(1, B + 11), B + 14);
    check('faixa lá na frente não faz saltar', await prox(1, B + 1), B + 1);
    check('rejeitada não reserva', await prox(1, B + 22), B + 22);
    check('erro não reserva', await prox(1, B + 31), B + 31);
    check('faixa de produção não vale em homologação', await prox(1, B + 41), B + 41);
    check('faixa de produção vale em produção', await prox(1, B + 41, 'producao'), B + 46);
    check('série 2 (devolução)', await prox(2, B + 50), B + 53);
    check('faixa da série 2 não afeta a 1', await prox(1, B + 50), B + 50);
    check('206 conta como número ocupado', NUMERO_OCUPADO.has(206), true);
  } finally {
    await c.query('ROLLBACK').catch(() => {});
    c.release();
    await pool.end();
  }
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
