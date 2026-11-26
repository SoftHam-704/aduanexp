// Ensaio do FLUXO de manifestação CCT no tenant de DEV, com o Portal SIMULADO (DUE_MOCK=1 — nenhuma rede).
//   DUE_MOCK=1 npx tsx src/modules/cct/cct-fluxo.dev.check.ts
// Cria uma chave FALSA de validação, manifesta um MIC, tenta de novo (duplicidade), tenta com ambiente trocado,
// confere trava do MIC só em produção, e LIMPA tudo no fim (linhas de validação podem ser apagadas).
import 'dotenv/config';
import { createTenantDB } from '../../config/database';
import { encryptSecret } from '../../shared/utils/crypto';
import { manifestar } from './cct.controller';

if (process.env.DUE_MOCK !== '1') { console.error('Rode com DUE_MOCK=1 (Portal simulado).'); process.exit(1); }
const db = createTenantDB('softhamdev');
let falhas = 0;
const ok = (n: string, c: boolean, x = '') => { console.log(`${c ? '✓' : '✗'} ${n}${c ? '' : ` — ${x}`}`); if (!c) falhas++; };
function chamarHandler(h: any, body: any): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const res: any = { statusCode: 200, status(s: number) { this.statusCode = s; return this; }, json(j: any) { resolve({ status: this.statusCode, json: j }); } };
    h({ db, body, params: {}, query: {}, user: { nome: 'ensaio' } }, res, reject);
  });
}

(async () => {
  const m = (await db.query(`SELECT id, transportadora_id FROM mic WHERE numero = 'BR630000001'`)).rows[0];
  const amb = (await db.query(`SELECT ambiente FROM config_cct WHERE singleton`)).rows[0].ambiente;
  ok('config do DEV em validação', amb === 'validacao', amb);
  await db.query(`INSERT INTO transportadora_chaves_portal (transportadora_id, ambiente, client_id, secret_cifrado, cpf_titular, expira_em)
                  VALUES ($1, 'validacao', 'FALSA-ENSAIO', $2, '11144477735', CURRENT_DATE + 30) ON CONFLICT DO NOTHING`, [m.transportadora_id, encryptSecret('falsa')]);
  try {
    const r1 = await chamarHandler(manifestar, { mic_ids: [m.id], ambiente: 'validacao' });
    const res1 = r1.json?.data?.resultados?.[0];
    ok('1º envio → MANIFESTADA (Portal simulado)', r1.status === 200 && res1?.status === 'MANIFESTADA', JSON.stringify(r1.json));
    const linha = (await db.query(`SELECT status, xml_enviado, cpf_responsavel, enviado_por FROM mic_manifestacoes_cct WHERE id = $1`, [res1?.manifestacao_id])).rows[0];
    ok('linha gravada com XML e responsável', linha?.status === 'MANIFESTADA' && linha.xml_enviado.includes('<ManifestacoesExportacaoPreACDMicDTO') && linha.cpf_responsavel === '11144477735' && linha.enviado_por === 'ensaio');
    ok('segredo não aparece no XML gravado', !linha.xml_enviado.includes('falsa') && !linha.xml_enviado.includes('FALSA-ENSAIO'));

    const r2 = await chamarHandler(manifestar, { mic_ids: [m.id, m.id], ambiente: 'validacao' });
    const rs2 = r2.json?.data?.resultados || [];
    ok('2º envio do mesmo MIC → DUPLICADA (1 resultado, ids repetidos removidos)', rs2.length === 1 && rs2[0].status === 'DUPLICADA', JSON.stringify(rs2));

    const r3 = await chamarHandler(manifestar, { mic_ids: [m.id], ambiente: 'producao' });
    ok('ambiente diferente do configurado → 409', r3.status === 409, JSON.stringify(r3.json));
    const r4 = await chamarHandler(manifestar, { mic_ids: [m.id] });
    ok('sem ambiente → 409', r4.status === 409, JSON.stringify(r4.json));

    const vivas = (await db.query(`SELECT count(*)::int n FROM mic_manifestacoes_cct WHERE mic_id = $1 AND viva`, [m.id])).rows[0].n;
    ok('só 1 linha viva do MIC', vivas === 1, String(vivas));
  } finally {
    await db.query(`DELETE FROM mic_manifestacoes_cct WHERE mic_id = $1 AND ambiente = 'validacao'`, [m.id]);
    await db.query(`DELETE FROM transportadora_chaves_portal WHERE client_id = 'FALSA-ENSAIO'`);
    console.log('limpo (linhas de validação e chave falsa apagadas)');
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nFluxo OK.');
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
