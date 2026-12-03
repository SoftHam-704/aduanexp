// Rateio do peso por nota (due-rateio.ts) — teste puro, sem banco:
//   npx tsx src/modules/due/due-rateio.check.ts
import { ratearNota } from './due-rateio';

let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: string) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe ? ` — ${detalhe}` : ''}`); }
}
const it = (seq: number, unidade: string, quantidade: number) => ({ id: String(seq), sequencia: seq, unidade, quantidade });
const peso = (r: ReturnType<typeof ratearNota>, seq: number) => r.pesos.find((p) => p.sequencia === seq)!.peso;
const perto = (a: number, b: number) => Math.abs(a - b) <= 0.0001;
const erro = (f: () => unknown) => { try { f(); return ''; } catch (e: any) { return e.status === 422 ? e.message : ''; } };

// Valores conferidos no Portal Único (peso por item declarado).
const a = ratearNota({ nfe: 1, pesoNota: 11614.17, itens: [it(39, 'M2', 480), it(40, 'M2', 218.88)] });
check('1. dois itens M2: rateio por quantidade', perto(peso(a, 39), 7976.76511) && perto(peso(a, 40), 3637.40489), JSON.stringify(a.pesos));

const b = ratearNota({ nfe: 2, pesoNota: 404.767, itens: [it(13, 'UN', 10), it(14, 'UN', 3), it(15, 'UN', 2), it(16, 'KG', 9.8891), it(17, 'UN', 5), it(18, 'kg', 4.8693), it(19, 'UN', 6)] });
check('2. nota mista: KG = quantidade; sobra rateada nos UN', perto(peso(b, 16), 9.8891) && perto(peso(b, 18), 4.8693) && perto(peso(b, 13), 150.00331) && perto(peso(b, 14), 45.00099), JSON.stringify(b.pesos));
check('3. a soma fecha exatamente com o peso da nota', Number(b.pesos.reduce((s, p) => s + p.peso, 0).toFixed(4)) === 404.767);

const c = ratearNota({ nfe: 3, pesoNota: 748.825, itens: [it(21, 'KG', 739.225), it(25, 'UN', 60), it(26, 'UN', 20)] });
check('4. critério é quantidade, não valor', perto(peso(c, 25), 7.2) && perto(peso(c, 26), 2.4), JSON.stringify(c.pesos));

const d = ratearNota({ nfe: 4, pesoNota: 0, itens: [it(1, 'KG', 180)] });
check('5. só KG dispensa o peso da nota', peso(d, 1) === 180 && d.aviso === null);
check('6. só KG com nota divergente avisa', !!ratearNota({ nfe: 5, pesoNota: 200, itens: [it(1, 'KG', 180)] }).aviso);
check('7. sem peso da nota e item UN → 422', /sem peso líquido/.test(erro(() => ratearNota({ nfe: 6, pesoNota: 0, itens: [it(1, 'UN', 2)] }))));
check('8. KG já consome a nota → 422', /não sobra peso/.test(erro(() => ratearNota({ nfe: 7, pesoNota: 100, itens: [it(1, 'KG', 100), it(2, 'UN', 2)] }))));
check('9. item sem quantidade → 422', /sem quantidade/.test(erro(() => ratearNota({ nfe: 8, pesoNota: 10, itens: [it(1, 'UN', 0)] }))));

if (falhas) { console.error(`${falhas} falha(s)`); process.exit(1); }
console.log('rateio OK');
