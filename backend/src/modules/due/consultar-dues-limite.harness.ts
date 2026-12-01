/**
 * Arnês do teste 18 (parte consultar-dues) da conciliação — NÃO é produção, só roda a partir do due-conciliacao.check.ts.
 * Executa o scripts/consultar-dues.ts de verdade, mas: (1) restringe a lista de empresas ao tenant DEV softhamdev e
 * (2) troca `https.request` por um contador que SEMPRE falha — nenhuma chamada sai para o Portal (nem para o real).
 * Imprime `HARNESS_HTTPS_TENTATIVAS=<n>` ao sair.
 */
import https from 'https';
import { masterPool } from '../../config/database';

let tentativas = 0;
(https as any).request = () => { tentativas++; throw new Error('HTTPS bloqueado pelo arnês de teste'); };
process.on('exit', () => console.log(`HARNESS_HTTPS_TENTATIVAS=${tentativas}`));

const orig = masterPool.query.bind(masterPool) as any;
(masterPool as any).query = (text: any, params?: any) => {
  if (typeof text === 'string' && /FROM empresas/.test(text) && /db_schema/.test(text) && /DISTINCT ON/.test(text))
    return Promise.resolve({ rows: [{ id: null, cnpj: '0', db_schema: 'softhamdev' }], rowCount: 1 });
  return orig(text, params);
};

process.argv = [process.argv[0], 'consultar-dues'];
require('../../../scripts/consultar-dues');
