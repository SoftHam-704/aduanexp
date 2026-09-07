/**
 * ============================================================================
 *  Importa a FROTA REAL da Colorado (legado tbsExport) para o tenant `colorado`.
 *  ---------------------------------------------------------------------------
 *  Fonte: C:\tbsExport\colorado\{caminhoes,reboques,motoristas_funcionarios}.xlsx
 *
 *  POR QUE FILTRAR. O legado tem 279 veículos e 233 "funcionários" (a tabela VEN_
 *  é de vendedores, reaproveitada para motoristas). Mas `reboques.xlsx` — que é o
 *  histórico de qual caminhão foi em cada venda — mostra que nas últimas 300 vendas
 *  rodaram só ~16 placas, com 6 motoristas. Trazer os 279 encheria a seleção do MIC
 *  de caminhão de 1976; o MIC é preenchido com pressa, na fronteira.
 *
 *  O corte é por USO REAL, não por chute: JANELA_VENDAS abaixo.
 *
 *  Uso:   node scripts/import-frota-colorado.cjs           → simula (não grava)
 *         node scripts/import-frota-colorado.cjs --apply   → grava
 *
 *  ⚠️ Com --apply, APAGA motoristas/veiculos/transportadoras do tenant antes de
 *     inserir. Backup do que existia: docs/RECADASTRO-transporte-colorado-2026-08-04.md
 * ============================================================================
 */
// `pg`/`dotenv` vivem em backend/node_modules — o script está fora dali.
const path = require('path');
const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');
const zlib = require('zlib');
const fs = require('fs');

const DIR = 'C:\\tbsExport\\colorado';
const SCHEMA = 'colorado';
const JANELA_VENDAS = 300;   // últimas N vendas que definem "frota em uso"
const APPLY = process.argv.includes('--apply');

// ── leitor de .xlsx (zip + XML), posicionando pela REFERÊNCIA da célula ───────
// Excel OMITE célula vazia: ler por posição desalinha a linha inteira. Tem que
// usar o atributo r ("A1","K1") para saber a coluna. Custou um diagnóstico errado.
function lerXlsx(caminho) {
  const buf = fs.readFileSync(caminho);
  const arquivos = {};
  let p = buf.length - 22;
  while (p >= 0 && buf.readUInt32LE(p) !== 0x06054b50) p--;
  const nEnt = buf.readUInt16LE(p + 10);
  let off = buf.readUInt32LE(p + 16);
  for (let i = 0; i < nEnt; i++) {
    const nLen = buf.readUInt16LE(off + 28), eLen = buf.readUInt16LE(off + 30), cLen = buf.readUInt16LE(off + 32);
    const nome = buf.toString('utf8', off + 46, off + 46 + nLen);
    const lho = buf.readUInt32LE(off + 42);
    const metodo = buf.readUInt16LE(off + 10), tam = buf.readUInt32LE(off + 20);
    const lnLen = buf.readUInt16LE(lho + 26), leLen = buf.readUInt16LE(lho + 28);
    const ini = lho + 30 + lnLen + leLen;
    const bruto = buf.subarray(ini, ini + tam);
    arquivos[nome] = metodo === 0 ? bruto : zlib.inflateRawSync(bruto);
    off += 46 + nLen + eLen + cLen;
  }
  const dec = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
  const compartilhadas = [];
  if (arquivos['xl/sharedStrings.xml']) {
    const x = arquivos['xl/sharedStrings.xml'].toString('utf8');
    for (const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      compartilhadas.push(dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
    }
  }
  const nomeAba = Object.keys(arquivos).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const aba = arquivos[nomeAba].toString('utf8');
  const col = (ref) => { let n = 0; for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const linhas = [];
  for (const lm of aba.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const celulas = {};
    for (const cm of lm[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*)>([\s\S]*?)<\/c>/g)) {
      const v = cm[3].match(/<v>([\s\S]*?)<\/v>/); if (!v) continue;
      const ehTexto = /t="s"/.test(cm[2]);
      celulas[col(cm[1])] = ehTexto ? (compartilhadas[+v[1]] ?? '') : dec(v[1]);
    }
    if (Object.keys(celulas).length) linhas.push(celulas);
  }
  if (!linhas.length) return [];
  const cab = linhas[0];
  const idx = {}; for (const k of Object.keys(cab)) idx[cab[k]] = +k;
  return linhas.slice(1).map(l => {
    const o = {}; for (const nome of Object.keys(idx)) o[nome] = String(l[idx[nome]] ?? '').trim();
    return o;
  });
}

const placa = (s) => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const dig = (s) => String(s || '').replace(/\D/g, '');
const cnpjFmt = (s) => { const d = dig(s); return d.length === 14
  ? `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`
  : (d.length === 11 ? `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}` : (s || null)); };
const nulo = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };
const num = (v) => { const s = String(v ?? '').replace(',', '.').trim(); return s && !isNaN(+s) ? +s : null; };
const TIPO_PROP = { '0': 'TAC-Agregado', '1': 'TAC-Independente', '2': 'Outros' };

(async () => {
  const caminhoes = lerXlsx(`${DIR}\\caminhoes.xlsx`);
  const historico = lerXlsx(`${DIR}\\reboques.xlsx`);
  const pessoas   = lerXlsx(`${DIR}\\motoristas_funcionarios.xlsx`);

  // 1) frota EM USO = placas das últimas N vendas
  const vendas = historico.map(r => +r.REB_VENDA).filter(n => Number.isFinite(n));
  const corte = Math.max(...vendas) - JANELA_VENDAS;
  const emUso = new Set();
  for (const r of historico) {
    if (+r.REB_VENDA < corte) continue;
    for (const c of ['REB_PLACACAV', 'REB_PLACAREB1', 'REB_PLACAREB2', 'REB_PLACAREB3']) {
      if (r[c]) emUso.add(placa(r[c]));
    }
  }
  // 2) inclui reboques que o CAVALO referencia, mesmo fora da janela — senão a
  //    composição cavalo→reboque→semi entra quebrada.
  const porPlaca = new Map(caminhoes.map(v => [placa(v.TRU_PLACA), v]));
  for (const pl of [...emUso]) {
    const v = porPlaca.get(pl); if (!v) continue;
    for (const c of ['TRU_PLACAREB1', 'TRU_PLACAREB2']) {
      if (v[c] && porPlaca.has(placa(v[c]))) emUso.add(placa(v[c]));
    }
  }
  const frota = [...emUso].filter(p => porPlaca.has(p)).map(p => porPlaca.get(p));

  // 3) motoristas e transportadoras derivados da frota
  const idsMot = new Set(frota.map(v => v.TRU_MOTORISTA).filter(Boolean));
  const porCodigo = new Map(pessoas.map(p => [p.VEN_CODIGO, p]));
  const motoristas = [...idsMot].map(id => porCodigo.get(id)).filter(Boolean);
  const transp = new Map();
  for (const v of frota) {
    const nome = nulo(v.TRU_TRANSP); if (!nome) continue;
    const chave = dig(v.TRU_CPFCGC) || nome;
    if (!transp.has(chave)) transp.set(chave, { nome, cnpj: cnpjFmt(v.TRU_CPFCGC), rntrc: nulo(v.TRU_RNTRCPROP), uf: nulo(v.TRU_UFPROP) });
  }

  console.log(`\n=== FROTA EM USO (ultimas ${JANELA_VENDAS} vendas, ate a ${Math.max(...vendas)}) ===`);
  console.log(`  veiculos ....... ${frota.length}  (de ${caminhoes.length} no legado)`);
  console.log(`  motoristas ..... ${motoristas.length}  (de ${pessoas.length})`);
  console.log(`  transportadoras  ${transp.size}\n`);
  console.table(frota.map(v => ({
    placa: placa(v.TRU_PLACA), tipo: v.TRU_TIPO === 'C' ? 'Cavalo' : (/SEMI/i.test(v.TRU_DESCRICAO) ? 'Semi-reboque' : 'Reboque'),
    marca: v.TRU_MARCA, ano: v.TRU_ANO, renavam: v.TRU_RENAVAM,
    reb1: placa(v.TRU_PLACAREB1) || '', reb2: placa(v.TRU_PLACAREB2) || '',
    motorista: (porCodigo.get(v.TRU_MOTORISTA) || {}).VEN_NOME || '—',
    transportadora: (v.TRU_TRANSP || '').slice(0, 26),
  })));
  console.table(motoristas.map(m => ({ cod: m.VEN_CODIGO, nome: m.VEN_NOME, doc: m.VEN_CPF || '(sem)', rg: m.VEN_RG || '', fone: m.VEN_FONE1 || '' })));
  console.table([...transp.values()]);

  if (!APPLY) { console.log('\n>>> SIMULACAO. Nada gravado. Rode com --apply para valer.\n'); return; }

  const c = new Client({ host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER,
    password: process.env.DB_PASSWORD, database: process.env.DB_NAME, connectionTimeoutMillis: 9000 });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SET LOCAL search_path TO ${SCHEMA}, public`);
    const dep = await c.query(`SELECT (SELECT count(*) FROM mic_veiculos)+(SELECT count(*) FROM mic_motoristas) n`);
    if (+dep.rows[0].n > 0) throw new Error(`Existem ${dep.rows[0].n} vinculos em MIC — abortado (apagar quebraria documento emitido).`);

    await c.query('DELETE FROM veiculos');
    await c.query('DELETE FROM motoristas');
    await c.query('DELETE FROM transportadoras');

    const idMot = new Map();
    for (const m of motoristas) {
      const obs = [m.VEN_RG ? `RG/doc: ${m.VEN_RG}` : null, `legado cod. ${m.VEN_CODIGO}`].filter(Boolean).join(' · ');
      const r = await c.query(
        `INSERT INTO motoristas (nome, cpf, telefone, email, observacoes, ativo)
         VALUES ($1,$2,$3,$4,$5,true) RETURNING id`,
        [m.VEN_NOME, nulo(m.VEN_CPF), nulo(m.VEN_FONE1) || nulo(m.VEN_FONE2), nulo(m.VEN_EMAIL), obs]);
      idMot.set(m.VEN_CODIGO, r.rows[0].id);
    }
    const idTr = new Map();
    for (const [chave, t] of transp) {
      const r = await c.query(
        `INSERT INTO transportadoras (nome, cnpj, rntrc, uf, ativo) VALUES ($1,$2,$3,$4,true) RETURNING id`,
        [t.nome, t.cnpj, t.rntrc, t.uf]);
      idTr.set(chave, r.rows[0].id);
    }
    const idVei = new Map();
    for (const v of frota) {
      const tipo = v.TRU_TIPO === 'C' ? 'Cavalo' : (/SEMI/i.test(v.TRU_DESCRICAO) ? 'Semi-reboque' : 'Reboque');
      const chaveTr = dig(v.TRU_CPFCGC) || nulo(v.TRU_TRANSP);
      const r = await c.query(
        `INSERT INTO veiculos (tipo, placa, uf, proprio, motorista_id, transportadora_id, marca, ano, renavam,
                               tipo_rodado, tipo_carroceria, capacidade, tara, frete, descricao,
                               proprietario_nome, proprietario_cpf_cnpj, proprietario_ie, proprietario_rntrc,
                               proprietario_tipo, proprietario_uf, proprietario_cidade, proprietario_pais,
                               proprietario_responsavel, ativo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,true)
         RETURNING id`,
        [tipo, placa(v.TRU_PLACA), nulo(v.TRU_UF), String(v.TRU_VEIPROPRIO || '').toUpperCase() === 'S',
         idMot.get(v.TRU_MOTORISTA) || null, idTr.get(chaveTr) || null,
         nulo(v.TRU_MARCA), num(v.TRU_ANO), nulo(v.TRU_RENAVAM),
         nulo(v.TRU_TIPORODADO), nulo(v.TRU_TIPOCARROCERIA), num(v.TRU_CAPACIDADE), num(v.TRU_TARA), num(v.TRU_VALFRETE),
         nulo(v.TRU_DESCRICAO), nulo(v.TRU_PROPRIET), cnpjFmt(v.TRU_CPFCGC), nulo(v.TRU_IEPROP), nulo(v.TRU_RNTRCPROP),
         TIPO_PROP[String(v.TRU_TIPOPROP)] || nulo(v.TRU_TIPOPROP), nulo(v.TRU_UFPROP),
         nulo(v.TRU_CIDADETRUCK), nulo(v.TRU_PAISTRUCK) || 'BRASIL', nulo(v.TRU_RESPONSAVEL)]);
      idVei.set(placa(v.TRU_PLACA), r.rows[0].id);
    }
    // composição cavalo → reboque / semi-reboque (2ª passada: precisa dos ids)
    let comp = 0;
    for (const v of frota) {
      if (v.TRU_TIPO !== 'C') continue;
      const reb = idVei.get(placa(v.TRU_PLACAREB1)) || null;
      const semi = idVei.get(placa(v.TRU_PLACAREB2)) || null;
      if (!reb && !semi) continue;
      await c.query(`UPDATE veiculos SET reboque_id=$2, semi_reboque_id=$3 WHERE id=$1`,
        [idVei.get(placa(v.TRU_PLACA)), reb, semi]);
      comp++;
    }
    await c.query('COMMIT');
    console.log(`\n>>> GRAVADO: ${idVei.size} veiculos, ${idMot.size} motoristas, ${idTr.size} transportadoras, ${comp} composicoes.\n`);
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('ERRO (rollback aplicado):', e.message);
    process.exitCode = 1;
  } finally { await c.end(); }
})().catch(e => { console.error('ERRO:', e.message); process.exit(1); });
