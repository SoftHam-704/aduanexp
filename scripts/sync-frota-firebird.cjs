/**
 * SINCRONIZA A FROTA do Firebird legado (Delphi) para um tenant do AduanExp.
 *
 * Motivo (02/09/2026): o Amarildo, da Cosmos, reclamou que faltavam caminhões. Faltavam 19 de
 * 736 — e não por bug de importação: a carga foi em **04/07** e ele **seguiu cadastrando no
 * Delphi até ontem**. O legado é a fonte da verdade (decisão do dono); aqui é a cópia.
 *
 * ── POR QUE NÃO É O `import-frota-colorado.cjs` ─────────────────────────────────────────────
 * Aquele APAGA a frota do tenant antes de inserir. Servia para a carga inicial. Aqui não serve:
 * a Cosmos já tem processo apontando para veículo, e apagar quebraria o vínculo de um documento
 * em andamento. Este script é INCREMENTAL — insere o que falta, corrige o que divergiu, e
 * nunca remove.
 *
 * ── O QUE ELE FAZ COM DIVERGÊNCIA ───────────────────────────────────────────────────────────
 * Placa é a chave. Duas placas da Cosmos estavam com UM caractere trocado —
 * `ASV-9F06`/`ASV-9506` e `BYE-8D67`/`BYE-8367`: correções que o Amarildo fez no Delphi depois
 * da carga. Placa errada vai parar no MIC e no CRT, então essas entram como RENOMEAÇÃO, listada
 * uma a uma antes de aplicar.
 *
 * ⚠️ NUNCA APAGA. Veículo que sumiu do legado continua aqui — pode estar num documento antigo.
 *
 * Uso:  node scripts/sync-frota-firebird.cjs <schema> <caminho.fdb>            → ENSAIO
 *       node scripts/sync-frota-firebird.cjs <schema> <caminho.fdb> --commit   → aplica
 */
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const fs = require('fs');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const [, , schema, fdb, ...flags] = process.argv;
const COMMIT = flags.includes('--commit');
if (!schema || !fdb) {
  console.error('uso: node scripts/sync-frota-firebird.cjs <schema> <caminho.fdb> [--commit]');
  process.exit(2);
}

// ⚠️ A máquina tem QUATRO servidores Firebird instalados (2.5, 4.0, 5.0). O .FDB do Delphi é
// ODS 11.2 = Firebird 2.5, e só o fbserver.exe do 2.5 escuta na 3050. Acesso por CAMINHO local
// falha com "unknown ISC error 335545106" porque outro engine intercepta; via `localhost:` o
// servidor certo atende. Custou meia dúzia de tentativas — não trocar por caminho direto.
const ISQL = 'C:/Program Files (x86)/Firebird/Firebird_2_5/bin/isql.exe';
const CONEXAO = 'localhost:' + fdb;

const SEP = '|#|';   // separador improvável nos dados

function consultaFirebird(sql) {
  const arq = path.join(os.tmpdir(), 'fb_' + Date.now() + '.sql');
  fs.writeFileSync(arq, 'SET HEADING OFF;\n' + sql + '\n', 'latin1');
  try {
    const out = execFileSync(ISQL, ['-u', 'SYSDBA', '-p', 'masterkey', '-i', arq, CONEXAO],
      { encoding: 'latin1', maxBuffer: 64 * 1024 * 1024 });
    if (/SQLSTATE|Statement failed/i.test(out)) throw new Error(out.slice(0, 300));
    return out.split('\n').map((l) => l.trim()).filter((l) => l.includes(SEP));
  } finally { try { fs.unlinkSync(arq); } catch { /* */ } }
}

const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = (s) => { const v = String(s == null ? '' : s).trim(); return v === '' ? null : v; };
const int = (s) => { const n = parseInt(String(s == null ? '' : s).replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };
// TRU_TIPO: C=cavalo (tração), R=reboque, S=semi-reboque. Mesmo mapa do import da Colorado.
const TIPO = { C: 'Cavalo', R: 'Reboque', S: 'Semi-reboque' };
/** Placa de reboque do legado: '' e '-' significam "nao ha". Placa de verdade tem >= 6 chars. */
const placaOuNulo = (s) => { const v = txt(s); return v && norm(v).length >= 6 ? v : null; };

const CAMPOS = ['TRIM(TRU_PLACA)', 'COALESCE(TRU_TIPO,\'\')', 'COALESCE(TRIM(TRU_UF),\'\')',
  'COALESCE(TRIM(TRU_MARCA),\'\')', 'COALESCE(CAST(TRU_ANO AS VARCHAR(10)),\'\')',
  'COALESCE(TRIM(TRU_RENAVAM),\'\')', 'COALESCE(TRIM(TRU_DESCRICAO),\'\')',
  'COALESCE(TRIM(TRU_PROPRIET),\'\')', 'COALESCE(TRIM(TRU_CPFCGC),\'\')',
  // Composição do caminhão: o legado guarda as PLACAS do reboque e do semi direto no cavalo.
  'COALESCE(TRIM(TRU_PLACAREB1),\'\')', 'COALESCE(TRIM(TRU_PLACAREB2),\'\')'];

(async () => {
  console.log('schema ' + schema + ' · ' + (COMMIT ? 'COMMIT' : 'ENSAIO (rollback ao final)'));
  console.log('fonte  ' + fdb);
  console.log('='.repeat(76));

  const expr = CAMPOS.join(" || '" + SEP + "' || ");
  const linhas = consultaFirebird('SELECT ' + expr + ' FROM TRUCKS ORDER BY TRU_PLACA;');

  const legado = linhas.map((l) => {
    const p = l.split(SEP);
    return { placa: (p[0] || '').trim(), tipo: TIPO[String(p[1]).trim()] || 'Reboque', uf: txt(p[2]),
             marca: txt(p[3]), ano: int(p[4]), renavam: txt(p[5]), descricao: txt(p[6]),
             proprietario_nome: txt(p[7]), proprietario_cpf_cnpj: txt(p[8]),
             // O Delphi grava '-' no campo de placa quando NÃO há reboque (421 casos no semi).
             // Sem isto o script tentaria resolver uma placa chamada "-" e reportaria 433
             // vínculos quebrados que não existem — ruído que esconderia os quebrados de verdade.
             reb1: placaOuNulo(p[9]), reb2: placaOuNulo(p[10]) };
  }).filter((v) => v.placa);
  console.log('legado: ' + legado.length + ' veículos');
  if (!legado.length) { console.error('✗ nada lido do Firebird — abortado.'); process.exit(1); }

  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false });
  await c.connect();
  await c.query('SET search_path TO "' + schema + '", public');

  const atuais = (await c.query('SELECT id, placa FROM veiculos')).rows;
  const porPlaca = new Map(atuais.map((v) => [norm(v.placa), v]));
  console.log(schema + ': ' + atuais.length + ' veículos\n');

  // ── Renomeações: placa do legado que NÃO existe aqui, mas cuja "quase-igual" existe. ──────
  // Só considera diferença de UM caractere: mais que isso são veículos distintos, e trocar a
  // placa de um veículo que já está num MIC seria estrago, não correção.
  const semCorresp = legado.filter((v) => !porPlaca.has(norm(v.placa)));
  const noLegado = new Set(legado.map((v) => norm(v.placa)));
  const renomear = [];
  const jaUsado = new Set();
  for (const v of semCorresp) {
    const alvo = norm(v.placa);
    const cand = atuais.find((a) => {
      const x = norm(a.placa);
      // Se a placa daqui TAMBÉM existe no legado, ela é um veículo legítimo — não é rename.
      if (x.length !== alvo.length || noLegado.has(x) || jaUsado.has(x)) return false;
      let d = 0;
      for (let i = 0; i < x.length; i++) if (x[i] !== alvo[i]) d++;
      return d === 1;
    });
    if (cand) { renomear.push({ de: cand.placa, para: v.placa, id: cand.id }); jaUsado.add(norm(cand.placa)); }
  }
  const renomeados = new Set(renomear.map((r) => norm(r.para)));
  const inserir = semCorresp.filter((v) => !renomeados.has(norm(v.placa)));

  if (renomear.length) {
    console.log('RENOMEAR (' + renomear.length + ') — o legado corrigiu a placa depois da carga:');
    for (const r of renomear) console.log('   ' + r.de + '  →  ' + r.para);
    console.log('');
  }
  console.log('INSERIR (' + inserir.length + ') — cadastrados no Delphi depois da carga:');
  for (const v of inserir) {
    console.log('   ' + v.placa.padEnd(11) + v.tipo.padEnd(14) + String(v.marca || '').slice(0, 34));
  }

  await c.query('BEGIN');
  for (const r of renomear) {
    await c.query('UPDATE veiculos SET placa=$1, atualizado_em=now() WHERE id=$2', [r.para, r.id]);
  }
  let ins = 0;
  // 27/11/2026 — o dono virou cadastro PRÓPRIO (proprietarios_veiculo). Veículo novo do Delphi: acha o dono pelo
  // documento sem pontuação (doc_chave) ou cria só com documento + nome (o resto se completa na tela/importação de
  // XML), e grava o VÍNCULO. As colunas antigas continuam preenchidas (inofensivo; saem na Fase 5 da proposta).
  const temDono = (await c.query("SELECT to_regclass(format('%I.proprietarios_veiculo', current_schema())) IS NOT NULL AS ok")).rows[0].ok;
  const semVinculo = [];
  for (const v of inserir) {
    let donoId = null;
    const docK = String(v.proprietario_cpf_cnpj || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    // Revisão 27/11 (I4): PROCURA o dono pelo documento primeiro (o Delphi pode mandar o CPF sem o nome de um dono
    // que já existe); o nome só é exigido para CRIAR. Quem ficar sem vínculo vai para o log.
    if (temDono && docK) {
      donoId = (await c.query("SELECT id FROM proprietarios_veiculo WHERE doc_chave = $1", [docK])).rows[0]?.id || null;
    }
    if (temDono && docK && !donoId && !String(v.proprietario_nome || '').trim()) semVinculo.push(v.placa + ' (doc ' + docK + ' sem nome no Delphi)');
    if (temDono && docK && !donoId && String(v.proprietario_nome || '').trim()) {
      const dig = docK.replace(/\D/g, '');
      const docGravar = /^\d+$/.test(docK) && (dig.length === 11 || dig.length === 14)
        ? dig : String(v.proprietario_cpf_cnpj).trim().toUpperCase().replace(/\s+/g, '');
      donoId = (await c.query(
        'INSERT INTO proprietarios_veiculo (documento, nome) VALUES ($1,$2) ' +
        'ON CONFLICT (doc_chave) DO UPDATE SET documento = proprietarios_veiculo.documento RETURNING id',
        [docGravar, String(v.proprietario_nome).trim().slice(0, 120)])).rows[0].id;
    }
    await c.query(
      'INSERT INTO veiculos (placa, tipo, uf, marca, ano, renavam, descricao, ' +
      '                      proprietario_nome, proprietario_cpf_cnpj, ativo' + (temDono ? ', proprietario_id' : '') + ') ' +
      'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true' + (temDono ? ',$10' : '') + ')',
      [v.placa, v.tipo, v.uf, v.marca, v.ano, v.renavam, v.descricao, v.proprietario_nome, v.proprietario_cpf_cnpj, ...(temDono ? [donoId] : [])]);
    ins++;
  }
  if (semVinculo.length) {
    console.log('VEÍCULOS SEM PROPRIETÁRIO VINCULADO (' + semVinculo.length + ') — completar em Cadastros → Proprietários:');
    for (const x of semVinculo) console.log('   ' + x);
  }
  // ── COMPOSICAO: reboque e semi-reboque (02/09/2026) ──────────────────────────────────────
  // A carga de julho trouxe os veiculos mas NAO o vinculo entre eles: 313 cavalos tem reboque
  // no Delphi e nenhum tinha aqui. Na tela do processo os campos "Reboque"/"Semi" vem do
  // cadastro do cavalo — sem o vinculo eles ficavam vazios para sempre, e o operador teria que
  // saber de cor qual carreta anda com qual cavalo.
  // Roda DEPOIS das insercoes: o reboque pode ser um dos veiculos que acabaram de entrar.
  const idPorPlaca = new Map((await c.query('SELECT id, placa FROM veiculos')).rows
    .map((v) => [norm(v.placa), v.id]));
  let vinc = 0; const semAlvo = [];
  for (const v of legado) {
    const id = idPorPlaca.get(norm(v.placa));
    if (!id || (!v.reb1 && !v.reb2)) continue;
    const r1 = v.reb1 ? idPorPlaca.get(norm(v.reb1)) : null;
    const r2 = v.reb2 ? idPorPlaca.get(norm(v.reb2)) : null;
    if (v.reb1 && !r1) semAlvo.push(v.placa + ' -> ' + v.reb1);
    if (v.reb2 && !r2) semAlvo.push(v.placa + ' -> ' + v.reb2);
    if (!r1 && !r2) continue;
    // So grava o que resolveu; nunca apaga um vinculo existente com NULL.
    await c.query(
      'UPDATE veiculos SET reboque_id = COALESCE($1, reboque_id), ' +
      '                    semi_reboque_id = COALESCE($2, semi_reboque_id), atualizado_em = now() ' +
      'WHERE id = $3', [r1 || null, r2 || null, id]);
    vinc++;
  }
  console.log('');
  console.log('COMPOSICAO: ' + vinc + ' veiculo(s) com reboque/semi vinculado.');
  if (semAlvo.length) {
    console.log('  ' + semAlvo.length + ' vinculo(s) apontam para placa que nao existe no cadastro:');
    for (const x of semAlvo.slice(0, 8)) console.log('     ' + x);
  }

  const total = (await c.query('SELECT count(*)::int n FROM veiculos')).rows[0].n;
  console.log('\ninseridos ' + ins + ' · renomeados ' + renomear.length +
              ' · total agora ' + total + ' (legado ' + legado.length + ')');
  if (total !== legado.length) {
    console.log('⚠️  diferença de ' + (total - legado.length) + ': veículos que existem AQUI e não no legado.');
    console.log('    Não são apagados de propósito — podem estar num MIC/CRT antigo.');
  }

  await c.query(COMMIT ? 'COMMIT' : 'ROLLBACK');
  console.log('='.repeat(76));
  console.log(COMMIT ? '✓ COMMIT — frota sincronizada.' : '✓ ENSAIO — nada gravado. Repita com --commit.');
  await c.end();
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
