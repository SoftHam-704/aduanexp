// Dados para a DU-E (nfe-dados-due.ts) — teste puro, sem banco:
//   npx tsx src/modules/fiscal/nfe-dados-due.check.ts
import { montarDadosDue } from './nfe-dados-due';

let falhas = 0;
function check(nome: string, ok: boolean, detalhe?: unknown) {
  if (ok) console.log(`✓ ${nome}`);
  else { falhas++; console.error(`✗ ${nome}${detalhe !== undefined ? ` — ${JSON.stringify(detalhe)}` : ''}`); }
}
const chave = (n: number) => `3526120000000000000055001${String(n).padStart(9, '0')}1000000001`;
const det = (nItem: number, notas: number[], extra: any = {}) => ({ nItem, prod: { CFOP: '7501', NCM: '69072200', xProd: `PISO ${nItem}`, qTrib: 10, uTrib: 'M2',
  detExport: notas.map((x) => ({ exportInd: { chNFe: chave(x), qExport: 10 } })), ...extra } });
const rem = (nota: number, item: number, quantidade: number, extra: any = {}): any => ({ chave: chave(nota), nota_numero: String(nota), numero_item: item,
  quantidade: String(quantidade), fornecedor_nome: 'FORNECEDOR', cfop_remessa: '6501', ncm_remessa: '69072200', ...extra });

const a = montarDadosDue([det(1, [100]), det(2, [100])], new Map([[1, [rem(100, 3, 10)]], [2, [rem(100, 5, 10)]]]));
check('1. chave do fornecedor, item da nota e quantidade', a.itens[0].referencias[0].chave === chave(100) && a.itens[0].referencias[0].item_nota === 3 && a.itens[1].referencias[0].item_nota === 5 && !a.avisos.length, a);

const b = montarDadosDue([det(1, [100, 200])], new Map([[1, [rem(100, 1, 4), rem(200, 2, 6)]]]));
check('2. item com duas notas do fornecedor: uma linha por nota', b.itens[0].referencias.length === 2 && !b.avisos.length, b);

const c = montarDadosDue([det(1, [100])], new Map([[1, [rem(999, 1, 10)]]]));
check('3. estoque mudou depois da emissão: vale a chave da NF-e, sem item nem quantidade', c.itens[0].referencias[0].chave === chave(100) && c.itens[0].referencias[0].item_nota === null && c.itens[0].referencias[0].quantidade === null && c.avisos.length === 1, c);

const d = montarDadosDue([det(1, [])], new Map());
check('4. 7501 sem nota do fornecedor: avisa', !d.itens[0].referencias.length && d.itens[0].exige_nota && d.avisos.length === 1, d);

const e = montarDadosDue([det(1, [100], { CFOP: '7102' })], new Map([[1, [rem(100, 1, 10, { cfop_remessa: '5102' })]]]));
check('5. venda direta (7102): não pede nota referenciada', !e.itens[0].exige_nota && !e.itens[0].referencias.length && !e.avisos.length, e);

const f = montarDadosDue([det(1, [100])], new Map([[1, [rem(100, 1, 12, { cfop_remessa: '5102', ncm_remessa: '94041000' })]]]));
check('6. avisa CFOP que não é de fim específico, NCM diferente e soma maior', f.avisos.length === 3, f.avisos);

const g = montarDadosDue([det(1, [100], { detExport: { exportInd: { chNFe: chave(100) } } })], new Map([[1, [rem(100, 1, 10)]]]));
check('7. detExport como objeto único (não lista)', g.itens[0].referencias.length === 1, g);

const h = montarDadosDue([det(1, [100], { qTrib: 350, uTrib: 'KG' })], new Map([[1, [rem(100, 1, 120, { unidade_remessa: 'PC' })]]]));
check('8. unidade trocada no processo (PC para KG): nunca mostra "120 KG", manda conferir', h.itens[0].referencias[0].quantidade === null && h.itens[0].referencias[0].item_nota === 1 && h.avisos.length === 1 && /PC/.test(h.avisos[0]), h);

const i = montarDadosDue([det(1, [100], { qTrib: 900, uTrib: 'KG' })], new Map([[1, [rem(100, 1, 369.9, { unidade_remessa: 'kg' })]]]));
check('9. notas do fornecedor somam menos que o item: avisa', i.itens[0].referencias[0].quantidade === 369.9 && i.avisos.length === 1, i);

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo'); process.exit(falhas ? 1 : 0);
