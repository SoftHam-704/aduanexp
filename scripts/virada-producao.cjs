/**
 * VIRADA PARA PRODUÇÃO — Rio Aquidaban (schema `aquidaban`).   Criado em 03/11/2026.
 *
 * Faz, NUMA transação, tudo que é BANCO na hora de virar:
 *   1. confere as pré-condições (certificado enviado, ambiente ainda em homologação, nenhuma NF-e
 *      de PRODUÇÃO ainda emitida);
 *   2. remove os cadastros de TESTE (cliente "HOMOLOG…", fornecedor da nota de teste) — o movimento de
 *      teste sai ANTES, por `scripts/limpar-tenant-testes.cjs aquidaban --commit`;
 *   3. grava os contadores fiscais com o ÚLTIMO número do legado + 1 (NF-e, MIC, CRT);
 *   4. completa o cadastro da própria transportadora (IE, cidade, CEP) — sai no grupo `transporta`;
 *   5. liga a produção: config_emitente.ambiente = 1 e producao_liberada = true (a "segunda chave").
 * E, DEPOIS do commit, ajusta o ambiente da empresa na ACBr de PRODUÇÃO (PUT /empresas/{cnpj}/nfe).
 *
 * ⚠️ Os números NÃO são adivinhados: o legado continua emitindo até o último minuto. Informe o MAIOR
 * número já emitido (consulte no sistema atual ou na SEFAZ) — o script grava o seguinte.
 *
 * Uso (ENSAIO — nada é gravado):
 *   node scripts/virada-producao.cjs --nfe-ultimo 10412 --mic-ultimo 8420 --crt-ultimo 8420
 * Aplicar:  acrescente --commit
 */
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const SCHEMA = 'aquidaban';
const CNPJ = '11807017000171';
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : undefined; };
const COMMIT = process.argv.includes('--commit');
const nfeUlt = Number(arg('nfe-ultimo')), micUlt = Number(arg('mic-ultimo')), crtUlt = Number(arg('crt-ultimo'));
// MIC e CRT: a Rio Aquidaban fazia no Excel, sem numeração prévia — começa do 1 (informe --mic-ultimo 0).
for (const [k, v, min] of [['nfe-ultimo', nfeUlt, 1], ['mic-ultimo', micUlt, 0], ['crt-ultimo', crtUlt, 0]]) {
  if (!Number.isInteger(v) || v < min) { console.error(`✗ informe --${k} <último número já emitido> (inteiro >= ${min})`); process.exit(2); }
}
if (nfeUlt < 10340) { console.error('✗ --nfe-ultimo menor que 10340 (a NF-e 10.340 de 03/11/2026 já existe no legado) — número errado?'); process.exit(2); }

(async () => {
  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432, database: process.env.DB_NAME,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false });
  await c.connect();
  if ((await c.query('SELECT pg_is_in_recovery() r')).rows[0].r) throw new Error('conectado na RÉPLICA — abortado');
  await c.query(`SET search_path TO "${SCHEMA}", public`);
  console.log(`schema ${SCHEMA} · modo ${COMMIT ? 'COMMIT' : 'ENSAIO (rollback ao final)'}\n${'═'.repeat(66)}`);

  // ── 1. pré-condições ────────────────────────────────────────────────────────────────────────
  const em = (await c.query(`SELECT cnpj, ambiente, producao_liberada, certificado_enviado_em, cod_aant,
                                    (to_jsonb(config_emitente.*)->>'exige_doc_importador') AS exige_doc
                               FROM config_emitente WHERE singleton = true`)).rows[0];
  const erros = [];
  if (!em) erros.push('config_emitente ausente');
  else {
    if (String(em.cnpj).replace(/\D/g, '') !== CNPJ) erros.push(`CNPJ do emitente (${em.cnpj}) não é o da Rio Aquidaban`);
    if (!em.certificado_enviado_em) erros.push('certificado A1 não consta como enviado');
    if (em.cod_aant !== 'BR585') erros.push(`cod_aant = ${em.cod_aant} (esperado BR585)`);
    if (em.exige_doc !== 'false') erros.push('exige_doc_importador não está em false (a coluna foi criada?)');
  }
  const prod = (await c.query(`SELECT count(*)::int n FROM nfes_saida WHERE COALESCE(acbr_environment,'producao') <> 'homologacao' AND (acbr_id IS NOT NULL OR chave_acesso IS NOT NULL)`)).rows[0].n;
  if (prod) erros.push(`${prod} NF-e de PRODUÇÃO já existe(m) — esta virada é só para tenant sem produção`);
  const mov = (await c.query(`SELECT (SELECT count(*) FROM processos)::int p, (SELECT count(*) FROM nfes_saida)::int n, (SELECT count(*) FROM notas_entrada)::int e`)).rows[0];
  if (mov.p || mov.n || mov.e) erros.push(`ainda há movimento de teste (processos ${mov.p}, NF-e ${mov.n}, entradas ${mov.e}) — rode antes: node scripts/limpar-tenant-testes.cjs ${SCHEMA} --commit`);
  if (erros.length) { console.error('✗ ABORTADO:\n  - ' + erros.join('\n  - ')); process.exit(1); }
  console.log(`✓ pré-condições ok (ambiente atual: ${em.ambiente === 1 ? 'PRODUÇÃO' : 'homologação'}, produção liberada: ${em.producao_liberada})\n`);

  await c.query('BEGIN');
  try {
    // ── 2. cadastros de teste ────────────────────────────────────────────────────────────────
    const t1 = await c.query(`DELETE FROM clientes WHERE documento LIKE 'HOMOLOG%' OR razao_social ILIKE '%(REMOVER)%'`);
    const t2 = await c.query(`DELETE FROM fornecedores WHERE regexp_replace(cnpj,'\\D','','g') = '08727060000112'`);   // Fertiquímica (nota de teste)
    console.log(`2. cadastros de teste removidos: clientes ${t1.rowCount}, fornecedores ${t2.rowCount}`);

    // ── 3. contadores fiscais (último do legado + 1) ─────────────────────────────────────────
    for (const [cod, ult] of [['NFE_EXPORT', nfeUlt], ['MIC', micUlt], ['CRT', crtUlt]]) {
      const r = await c.query(`UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now() WHERE tipo_documento_codigo = $2`, [ult + 1, cod]);
      if (r.rowCount !== 1) throw new Error(`numeracao_fiscal ${cod}: ${r.rowCount} linha(s) atualizada(s) (esperado 1)`);
      console.log(`3. ${cod.padEnd(11)} próximo nº = ${ult + 1}${cod === 'NFE_EXPORT' ? '  (série 1)' : ''}`);
    }

    // ── 4. a própria transportadora (grupo `transporta` da NF-e, MIC e CRT) ──────────────────
    const tr = await c.query(`UPDATE transportadoras SET inscricao_estadual = '28.358.601-0', cidade_id = 1, uf = 'MS', cep = '79906-072',
                                   numero = COALESCE(numero, '751'), bairro = COALESCE(bairro, 'FLANBOYANT RESIDENCIAL PARK'), atualizado_em = now()
                               WHERE regexp_replace(cnpj,'\\D','','g') = $1`, [CNPJ]);
    console.log(`4. transportadora Rio Aquidaban completada: ${tr.rowCount} linha(s)`);

    // ── 5. liga a produção (as duas chaves) ──────────────────────────────────────────────────
    const lp = await c.query(`UPDATE config_emitente SET ambiente = 1, producao_liberada = true, producao_liberada_em = now(),
                                   producao_liberada_por = 'dono — virada para produção 04/11/2026', atualizado_em = now() WHERE singleton = true`);
    if (lp.rowCount !== 1) throw new Error('config_emitente não atualizada');
    console.log('5. config_emitente: ambiente = 1 (PRODUÇÃO) · producao_liberada = true');

    await c.query(COMMIT ? 'COMMIT' : 'ROLLBACK');
  } catch (e) { await c.query('ROLLBACK'); throw e; }
  console.log('\n' + '═'.repeat(66));
  console.log(COMMIT ? '✓ BANCO atualizado.' : '✓ ENSAIO OK — nada gravado. Repita com --commit.');

  // ── ACBr de PRODUÇÃO: ambiente de NF-e da empresa ────────────────────────────────────────────
  if (COMMIT) {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
    const e = process.env, id = e.ACBR_CLIENT_ID_PROD || e.ACBR_CLIENT_ID, sec = e.ACBR_CLIENT_SECRET_PROD || e.ACBR_CLIENT_SECRET;
    const tr = await fetch('https://auth.acbr.api.br/realms/ACBrAPI/protocol/openid-connect/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: sec, scope: 'empresa nfe' }) });
    const tk = (await tr.json()).access_token;
    const put = await fetch(`https://prod.acbr.api.br/empresas/${CNPJ}/nfe`, { method: 'PUT', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ ambiente: 'producao' }) });
    console.log(`ACBr produção: PUT /empresas/${CNPJ}/nfe {ambiente:'producao'} → HTTP ${put.status}`);
    const chk = await (await fetch(`https://prod.acbr.api.br/empresas/${CNPJ}/nfe`, { headers: { Authorization: 'Bearer ' + tk } })).json();
    console.log('ACBr produção agora:', JSON.stringify(chk));
  }
  await c.end();
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
