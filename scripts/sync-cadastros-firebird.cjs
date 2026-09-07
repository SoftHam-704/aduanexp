/**
 * SINCRONIZA CADASTROS do Firebird legado (Delphi) para um tenant do AduanExp.
 *
 * Irmão do `sync-frota-firebird.cjs`, mesma causa (02/09/2026): a carga inicial foi em 04/07 e
 * o cliente CONTINUOU cadastrando no Delphi até virar para produção. Tudo que nasceu no meio
 * ficou de fora. O legado é a fonte da verdade; aqui é a cópia.
 *
 * Cobre FORNECEDORES, MOTORISTAS (VENDEDORES no legado) e TRANSPORTADORAS.
 *
 * ── O QUE NÃO ESTÁ AQUI, E POR QUÊ ──────────────────────────────────────────────────────────
 * · CLIENTES: no legado a tabela mistura importador e indústria brasileira — 24 dos 25 da
 *   Cosmos são fornecedores com CNPJ e país BRASIL (o único importador real é a UNIVERSO, do
 *   Paraguai). No AduanExp `clientes` é QUEM RECEBE A EXPORTAÇÃO. Copiar tudo encheria a busca
 *   do processo de opções erradas. Separar os dois cadastros é uma das razões da reconstrução —
 *   não dá para desfazer isso por atalho.
 * · ITENS: o produto do AduanExp nasce do XML da nota de entrada, não de cadastro digitado.
 *   Copiar 5.614 itens criaria um cadastro paralelo que ninguém alimenta e que pode divergir
 *   da nota fiscal. Precisa de decisão, não de script.
 *
 * ⚠️ NUNCA APAGA e nunca sobrescreve registro existente: só INSERE o que falta. Um cadastro
 * pode ter sido editado aqui depois da carga, e o Delphi não sabe disso.
 *
 * Uso:  node scripts/sync-cadastros-firebird.cjs <schema> <caminho.fdb>            → ENSAIO
 *       node scripts/sync-cadastros-firebird.cjs <schema> <caminho.fdb> --commit   → aplica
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
  console.error('uso: node scripts/sync-cadastros-firebird.cjs <schema> <caminho.fdb> [--commit]');
  process.exit(2);
}

// Ver o comentário longo em sync-frota-firebird.cjs: a máquina tem 4 engines Firebird e só o
// 2.5 abre este ODS; acesso por caminho local é interceptado, via localhost: funciona.
const ISQL = 'C:/Program Files (x86)/Firebird/Firebird_2_5/bin/isql.exe';
const CONEXAO = 'localhost:' + fdb;
const SEP = '|#|';

function consulta(sql) {
  const arq = path.join(os.tmpdir(), 'fb_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.sql');
  fs.writeFileSync(arq, 'SET HEADING OFF;\n' + sql + '\n', 'latin1');
  try {
    const out = execFileSync(ISQL, ['-u', 'SYSDBA', '-p', 'masterkey', '-i', arq, CONEXAO],
      { encoding: 'latin1', maxBuffer: 64 * 1024 * 1024 });
    if (/SQLSTATE|Statement failed/i.test(out)) throw new Error(out.slice(0, 300));
    return out.split('\n').map((l) => l.trim()).filter((l) => l.includes(SEP)).map((l) => l.split(SEP))
      // Linha sem NOME não vira cadastro: o legado tem registro em branco (1 em VENDEDORES da
      // Cosmos) e `nome` é NOT NULL aqui. Cadastro sem identificação não serve para ninguém —
      // apareceria no combo como uma opção vazia que o operador não consegue nem ler.
      .filter((p) => String(p[0] || '').trim() !== '');
  } finally { try { fs.unlinkSync(arq); } catch { /* */ } }
}

const txt = (s, max) => { const v = String(s == null ? '' : s).trim(); return v === '' ? null : v.slice(0, max || 200); };
const dig = (s) => { const v = String(s == null ? '' : s).replace(/\D/g, ''); return v === '' ? null : v; };
/** Chave de comparação: documento quando existe, senão o nome normalizado. CNPJ é o mais
 *  confiável; nome varia com acento, ponto e abreviação entre os dois sistemas. */
const chaveDoc = (d) => (d ? 'D:' + d : null);
const chaveNome = (n) => 'N:' + String(n || '').toUpperCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');

function montaCampos(campos) {
  return campos.map((c) => (c.startsWith('TRIM(') || c.startsWith('COALESCE') ? c : "COALESCE(TRIM(" + c + "),'')"))
    .join(" || '" + SEP + "' || ");
}

(async () => {
  console.log('schema ' + schema + ' · ' + (COMMIT ? 'COMMIT' : 'ENSAIO (rollback ao final)'));
  console.log('fonte  ' + fdb);
  console.log('='.repeat(78));

  const c = new Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ssl: false });
  await c.connect();
  await c.query('SET search_path TO "' + schema + '", public');
  await c.query('BEGIN');

  const resumo = [];

  // ── FORNECEDORES ──────────────────────────────────────────────────────────────────────────
  {
    const legado = consulta('SELECT ' + montaCampos(
      ['FOR_NOME', 'FOR_CNPJ', 'FOR_ENDERECO', 'FOR_BAIRRO', 'FOR_CIDADE', 'FOR_CEP', 'FOR_UF',
       'FOR_FONE', 'FOR_EMAIL', 'FOR_INSCRICAO']) + ' FROM FORNECEDORES ORDER BY FOR_NOME;');
    const atuais = (await c.query('SELECT nome, cnpj FROM fornecedores')).rows;
    const vistos = new Set();
    for (const a of atuais) { const d = chaveDoc(dig(a.cnpj)); if (d) vistos.add(d); vistos.add(chaveNome(a.nome)); }

    // ⚠️ O legado tem CNPJ REPETIDO (a Cosmos tem 2 casos) — la nao ha unique. Aqui ha, e esta
    // certo: dois fornecedores com o mesmo CNPJ sao a mesma empresa cadastrada duas vezes, e o
    // consumo de estoque por fornecedor ficaria dividido entre os dois. Fica o PRIMEIRO e o
    // duplicado e reportado para o cliente decidir — nao e o script que resolve cadastro sujo.
    const dupsLegado = [];
    const novos = []; const cnpjNovo = new Set();
    for (const r of legado) {
      const d = chaveDoc(dig(r[1]));
      if ((d && vistos.has(d)) || vistos.has(chaveNome(r[0]))) continue;
      if (d && cnpjNovo.has(d)) { dupsLegado.push(r); continue; }
      if (d) cnpjNovo.add(d);
      novos.push(r);
    }
    for (const r of novos) {
      // `cidade` no AduanExp e FK (cidade_id) para a tabela global de cidades; o legado guarda
      // texto livre. Resolver a FK por nome erraria em homonimo de municipio, entao a cidade vai
      // para observacoes — dado preservado, sem inventar vinculo. O operador completa se precisar.
      await c.query(
        'INSERT INTO fornecedores (nome, cnpj, endereco, bairro, cep, uf, telefone, email, inscricao_estadual, observacoes, ativo) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true)',
        [txt(r[0], 120), dig(r[1]), txt(r[2], 120), txt(r[3], 60), dig(r[5]),
         txt(r[6], 2), txt(r[7], 30), txt(r[8], 120), txt(r[9], 30),
         txt(r[4]) ? 'Cidade (legado): ' + txt(r[4], 60) : null]);
    }
    resumo.push(['FORNECEDORES', legado.length, atuais.length, novos.length]);
    if (dupsLegado.length) {
      console.log('');
      console.log('⚠️  FORNECEDORES com CNPJ DUPLICADO no legado — NAO importados (o 1o de cada ficou):');
      for (const r of dupsLegado) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + dig(r[1]));
      console.log('   → conferir com o cliente qual cadastro vale; o outro deve ser desativado no Delphi.');
    }
    if (novos.length) {
      console.log('\nFORNECEDORES — inserindo ' + novos.length + ':');
      for (const r of novos) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + (dig(r[1]) || 'sem CNPJ'));
    }
  }

  // ── MOTORISTAS (VENDEDORES no legado) ─────────────────────────────────────────────────────
  // A tabela VEN_ do Delphi é de "vendedores", reaproveitada para motoristas — mesma leitura
  // que o import da Colorado fez em agosto.
  {
    const legado = consulta('SELECT ' + montaCampos(
      ['VEN_NOME', 'VEN_CPF', 'VEN_RG', 'VEN_FONE1', 'VEN_ENDERECO', 'VEN_CIDADE', 'VEN_UF'])
      + ' FROM VENDEDORES ORDER BY VEN_NOME;');
    const cols = (await c.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='motoristas'"))
      .rows.map((r) => r.column_name);
    const atuais = (await c.query('SELECT nome, cpf FROM motoristas')).rows;
    const vistos = new Set();
    for (const a of atuais) { const d = chaveDoc(dig(a.cpf)); if (d) vistos.add(d); vistos.add(chaveNome(a.nome)); }

    // Mesma armadilha dos fornecedores: o legado repete CPF (nao ha unique la), e aqui ha.
    const dupsMot = [];
    const novos = []; const cpfNovo = new Set();
    for (const r of legado) {
      const d = chaveDoc(dig(r[1]));
      if ((d && vistos.has(d)) || vistos.has(chaveNome(r[0]))) continue;
      if (d && cpfNovo.has(d)) { dupsMot.push(r); continue; }
      if (d) cpfNovo.add(d);
      novos.push(r);
    }
    for (const r of novos) {
      // O cadastro de motorista do AduanExp e enxuto de proposito (nome/CPF/CNH/contato) — nao
      // tem endereco. O que o legado guarda a mais (endereco, cidade, UF) vira observacao em vez
      // de ser descartado: e dado do cliente, e quem apaga dado alheio devolve trabalho pra ele.
      const extra = [r[4], r[5], r[6]].map((x) => txt(x, 60)).filter(Boolean).join(' · ');
      const campos = ['nome']; const vals = [txt(r[0], 120)];
      const add = (col, v) => { if (cols.includes(col)) { campos.push(col); vals.push(v); } };
      add('cpf', dig(r[1])); add('rg_cedula', txt(r[2], 30)); add('telefone', txt(r[3], 30));
      add('observacoes', extra ? 'Legado: ' + extra : null);
      if (cols.includes('ativo')) { campos.push('ativo'); vals.push(true); }
      await c.query('INSERT INTO motoristas (' + campos.join(',') + ') VALUES (' +
        campos.map((_, i) => '$' + (i + 1)).join(',') + ')', vals);
    }
    resumo.push(['MOTORISTAS', legado.length, atuais.length, novos.length]);
    if (dupsMot.length) {
      console.log('');
      console.log('⚠️  MOTORISTAS com CPF DUPLICADO no legado — NAO importados (o 1o de cada ficou):');
      for (const r of dupsMot) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + dig(r[1]));
    }
    if (novos.length) {
      console.log('\nMOTORISTAS — inserindo ' + novos.length + ':');
      for (const r of novos) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + (dig(r[1]) || 'sem CPF'));
    }
  }

  // ── TRANSPORTADORAS ───────────────────────────────────────────────────────────────────────
  {
    const legado = consulta('SELECT ' + montaCampos(
      ['TRA_NOME', 'TRA_CNPJ', 'TRA_ENDERECO', 'TRA_BAIRRO', 'TRA_CIDADE', 'TRA_CEP', 'TRA_UF',
       'TRA_CONTATO', 'TRA_EMAIL', 'TRA_TELEFONE1', 'TRA_TELEFONE2', 'TRA_FAX', 'TRA_IEST'])
      + ' FROM TRANSPORTADORA ORDER BY TRA_NOME;');
    const atuais = (await c.query('SELECT nome, cnpj FROM transportadoras')).rows;
    const vistos = new Set();
    for (const a of atuais) { const d = chaveDoc(dig(a.cnpj)); if (d) vistos.add(d); vistos.add(chaveNome(a.nome)); }

    const dupsTra = [];
    const novos = []; const docNovo = new Set();
    for (const r of legado) {
      const d = chaveDoc(dig(r[1]));
      if ((d && vistos.has(d)) || vistos.has(chaveNome(r[0]))) continue;
      if (d && docNovo.has(d)) { dupsTra.push(r); continue; }
      if (d) docNovo.add(d);
      novos.push(r);
    }
    for (const r of novos) {
      await c.query(
        'INSERT INTO transportadoras (nome, cnpj, endereco, bairro, cep, uf, contato, email, ' +
        '                             telefone, telefone2, fax, inscricao_estadual, observacoes, ativo) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true)',
        [txt(r[0], 120), dig(r[1]), txt(r[2], 120), txt(r[3], 60), dig(r[5]), txt(r[6], 2),
         txt(r[7], 60), txt(r[8], 120), txt(r[9], 30), txt(r[10], 30), txt(r[11], 30), txt(r[12], 30),
         txt(r[4]) ? 'Cidade (legado): ' + txt(r[4], 60) : null]);
    }
    resumo.push(['TRANSPORTADORAS', legado.length, atuais.length, novos.length]);
    if (dupsTra.length) {
      console.log('');
      console.log('⚠️  TRANSPORTADORAS com CNPJ DUPLICADO no legado — NAO importadas:');
      for (const r of dupsTra) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + dig(r[1]));
    }
    if (novos.length) {
      console.log('\nTRANSPORTADORAS — inserindo ' + novos.length + ':');
      for (const r of novos) console.log('   ' + String(r[0]).slice(0, 52).padEnd(54) + (dig(r[1]) || 'sem CNPJ'));
    }
  }

  console.log('\n' + '='.repeat(78));
  console.log('  cadastro           legado   antes   inseridos   depois');
  for (const [nome, leg, antes, ins] of resumo) {
    console.log('  ' + nome.padEnd(18) + String(leg).padStart(6) + String(antes).padStart(8) +
                String(ins).padStart(12) + String(antes + ins).padStart(9));
  }

  await c.query(COMMIT ? 'COMMIT' : 'ROLLBACK');
  console.log('='.repeat(78));
  console.log(COMMIT ? '✓ COMMIT — cadastros sincronizados.' : '✓ ENSAIO — nada gravado. Repita com --commit.');
  await c.end();
})().catch((e) => { console.error('ERRO', e.message); process.exit(1); });
