/**
 * Importador do catálogo OFICIAL "atributos por NCM" do Portal Único Siscomex → schema public.
 *
 * Tabelas (DDL: db/public_atributos_ncm_2026-11-24.sql, aplicar antes uma vez):
 *   public.atributos, public.atributos_dominio, public.atributos_condicionados,
 *   public.ncm_atributos, public.atributos_importacao (log).
 *
 * Uso:
 *   node scripts/import-atributos-ncm.cjs                    → BAIXA o ZIP oficial de PRODUÇÃO
 *   node scripts/import-atributos-ncm.cjs arquivo.zip|.json  → usa arquivo local
 * Opções:
 *   --ensaio          faz tudo e dá ROLLBACK no final (mostra o que mudaria, não grava)
 *   --forcar          ignora as travas de sanidade (arquivo pequeno demais / queda grande de vínculos)
 *   --salvar <arq>    grava o que foi baixado (ZIP bruto) em <arq>, para auditoria
 *
 * Fonte: https://portalunico.siscomex.gov.br/cadatributos/api/atributo-ncm/download/json
 * (ZIP com 1 JSON, regerado à meia-noite). O arquivo de VALIDAÇÃO (val.portalunico...) tem
 * outros códigos — este script nunca o baixa; não importe esse arquivo por caminho local.
 *
 * Garantias:
 *   - Só PRIMÁRIO: todas as sentenças levam /*NO LOAD BALANCE*\/ (o :12998 é pgpool com
 *     balanceamento) e o script aborta se pg_is_in_recovery() ou transaction_read_only.
 *   - UMA transação: atributos → domínio → condicionados → vínculos → log. Qualquer erro = ROLLBACK,
 *     o banco fica exatamente como estava.
 *   - Idempotente: o UPSERT só regrava linha que de fato mudou (IS DISTINCT FROM); rodar 2× o mesmo
 *     arquivo dá alteracoes = 0 em tudo (o log ganha 1 linha por execução, de propósito).
 *   - Sem tabela temporária: o "staging" é jsonb_to_recordset($1) dentro de cada sentença (tabela
 *     temporária atrás de pgpool com load balance é armadilha — a leitura pode ir para a réplica).
 *   - Atributo que some do arquivo: MARCADO (removido_em), não apagado; vínculos e regras de
 *     condição são snapshot exato (o que sumiu é apagado). Justificativa no DDL.
 *   - Download: se não vier o catálogo (ex.: o Portal responde 200 com um JSON de aviso), registra o que
 *     veio e tenta de novo (4×, a cada 10 min; NCM_ESPERA_SEG muda o intervalo). Esgotou = sai com erro
 *     sem tocar no banco. Até 26/12/2026 o job das 04:30 UTC falhou 30 vezes seguidas e o log não dizia o que tinha vindo.
 *   - Uma conexão só (cluster compartilhado), encerrada no fim. Trava contra execução simultânea
 *     com pg_advisory_xact_lock.
 *
 * Conexão: backend/.env (DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD); variáveis já definidas
 * no ambiente têm precedência (dotenv não sobrescreve).
 */
'use strict';
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');

const BACK = path.join(__dirname, '..', 'backend');
const req = (m) => require(path.join(BACK, 'node_modules', m));
req('dotenv').config({ path: path.join(BACK, '.env') });
const { Client } = req('pg');

const URL_OFICIAL = 'https://portalunico.siscomex.gov.br/cadatributos/api/atributo-ncm/download/json';
const NLB = '/*NO LOAD BALANCE*/ ';
const MODALIDADES = new Set(['EXPORTACAO', 'IMPORTACAO']);
// Travas de sanidade: o arquivo de 24/11/2026 tem 10.573 NCMs, 1.308 atributos, 62.741 vínculos.
// Um arquivo muito menor que isso é download truncado/errado, não "o governo apagou tudo".
const TENTATIVAS = 4, ESPERA_MS = (Number(process.env.NCM_ESPERA_SEG) || 600) * 1000;
const MIN_NCM = 5000, MIN_ATRIBUTOS = 500, MAX_QUEDA_VINCULOS = 0.2;

// ----------------------------------------------------------------------------- argumentos
const args = process.argv.slice(2);
const ENSAIO = args.includes('--ensaio');
const FORCAR = args.includes('--forcar');
const iSalvar = args.indexOf('--salvar');
const SALVAR = iSalvar >= 0 ? args[iSalvar + 1] : null;
const ARQUIVO = args.find((a, i) => !a.startsWith('--') && !(iSalvar >= 0 && i === iSalvar + 1)) || null;

// ----------------------------------------------------------------------------- leitura
/** Descompacta o 1º .json de um ZIP usando só zlib (lê o diretório central — robusto a data descriptor). */
function jsonDoZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP inválido: fim do diretório central não encontrado');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (p === 0xffffffff) throw new Error('ZIP64 não suportado');
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP inválido: entrada do diretório central');
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const tamOrig = buf.readUInt32LE(p + 24);
    const lNome = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lCom = buf.readUInt16LE(p + 32);
    const offLocal = buf.readUInt32LE(p + 42);
    const nome = buf.subarray(p + 46, p + 46 + lNome).toString('utf8');
    p += 46 + lNome + lExtra + lCom;
    if (!/\.json$/i.test(nome)) continue;
    if (buf.readUInt32LE(offLocal) !== 0x04034b50) throw new Error('ZIP inválido: cabeçalho local');
    const ini = offLocal + 30 + buf.readUInt16LE(offLocal + 26) + buf.readUInt16LE(offLocal + 28);
    const dados = buf.subarray(ini, ini + tamComp);
    let out;
    if (metodo === 0) out = dados;
    else if (metodo === 8) out = zlib.inflateRawSync(dados);
    else throw new Error(`ZIP: método de compressão ${metodo} não suportado`);
    if (out.length !== tamOrig) throw new Error(`ZIP: tamanho descompactado ${out.length} ≠ ${tamOrig}`);
    return { nome, json: out };
  }
  throw new Error('ZIP sem arquivo .json');
}

const ehZip = (buf) => buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50;

/** Baixa o catálogo oficial. Só aceita o que parece catálogo (ZIP, ou JSON com listaNcm). */
async function baixar() {
  for (let t = 1; ; t++) {
    let motivo;
    try {
      const r = await fetch(URL_OFICIAL, { signal: AbortSignal.timeout(180000) });
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.ok && (ehZip(buf) || buf.includes('"listaNcm"'))) return buf;
      motivo = `HTTP ${r.status} · ${r.headers.get('content-type') || 'sem content-type'} · ${buf.length} bytes · `
        + `${r.url} · começo: ${JSON.stringify(buf.subarray(0, 200).toString('utf8'))}`;
    } catch (e) { motivo = `${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`; }
    console.error(`${new Date().toISOString()} tentativa ${t}/${TENTATIVAS}: o catálogo não veio — ${motivo}`);
    if (t >= TENTATIVAS) throw new Error('o Siscomex não entregou o catálogo; nada foi gravado');
    await new Promise((ok) => setTimeout(ok, ESPERA_MS));
  }
}

async function obterArquivo() {
  let buf, origem, nome;
  if (ARQUIVO) {
    buf = fs.readFileSync(ARQUIVO); origem = path.resolve(ARQUIVO); nome = path.basename(ARQUIVO);
  } else {
    console.log(`${new Date().toISOString()} baixando ${URL_OFICIAL} ...`);
    buf = await baixar(); origem = URL_OFICIAL; nome = 'download';
    if (SALVAR) { fs.writeFileSync(SALVAR, buf); console.log(`download salvo em ${SALVAR}`); }
  }
  if (ehZip(buf)) {
    const z = jsonDoZip(buf); return { origem, nome: z.nome, json: z.json };
  }
  return { origem, nome, json: buf };
}

// ----------------------------------------------------------------------------- normalização
const data = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const texto = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const modalidade = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z]+/g, '_').replace(/^_|_$/g, '');
// Chaves do objeto de atributo que viram coluna/tabela. O resto vai para `detalhes`.
const MODELADAS = new Set(['codigo', 'nome', 'nomeApresentacao', 'definicao', 'orientacaoPreenchimento',
  'formaPreenchimento', 'tamanhoMaximo', 'casasDecimais', 'mascara', 'dataInicioVigencia', 'dataFimVigencia',
  'orgaos', 'objetivos', 'atributoCondicionante', 'dominio', 'condicionados',
  // obrigatorio/multivalorado dentro de um condicionado pertencem à RELAÇÃO (atributos_condicionados)
  'obrigatorio', 'multivalorado']);

function normalizar(raw) {
  const j = JSON.parse(raw.toString('utf8'));
  if (!j || !Array.isArray(j.listaNcm) || !Array.isArray(j.detalhesAtributos)) {
    const veio = j && typeof j === 'object' ? Object.keys(j).slice(0, 10).join(', ') || 'vazio' : typeof j;
    throw new Error(`JSON fora do formato esperado (faltam listaNcm/detalhesAtributos; veio: ${veio})`);
  }
  const atributos = new Map(); // codigo → linha (nível superior tem prioridade sobre condicionado)
  const dominio = new Map();   // codigo → [{c, d}]
  const condic = new Map();    // pai>filho → linha
  const erros = [];

  const linhaAtributo = (a) => {
    const det = {};
    for (const [k, v] of Object.entries(a)) {
      if (MODELADAS.has(k)) continue;
      if (Array.isArray(v) && v.length === 0) continue; // filtros/listaSubatributos vazios
      det[k] = v;
    }
    return {
      codigo: String(a.codigo).trim(),
      nome: texto(a.nome) ?? '',
      nome_apresentacao: texto(a.nomeApresentacao) ?? texto(a.nome) ?? '',
      definicao: texto(a.definicao),
      orientacao_preenchimento: texto(a.orientacaoPreenchimento),
      forma_preenchimento: String(a.formaPreenchimento || '').trim(),
      tamanho_maximo: a.tamanhoMaximo ?? null,
      casas_decimais: a.casasDecimais ?? null,
      mascara: texto(a.mascara),
      data_inicio_vigencia: data(a.dataInicioVigencia),
      data_fim_vigencia: data(a.dataFimVigencia),
      orgaos: Array.isArray(a.orgaos) ? a.orgaos.map(String) : [],
      objetivos: Array.isArray(a.objetivos) ? a.objetivos : [],
      condicionante: !!a.atributoCondicionante,
      detalhes: det,
    };
  };
  const registrar = (a, nivelSuperior) => {
    const l = linhaAtributo(a);
    if (!atributos.has(l.codigo) || nivelSuperior) {
      atributos.set(l.codigo, l);
      dominio.set(l.codigo, (a.dominio || []).map((x) => ({ c: String(x.codigo).trim(), d: String(x.descricao ?? '').trim() })));
    }
  };
  const percorrer = (pai, conds) => {
    for (const c of conds || []) {
      const filho = c.atributo; if (!filho || !filho.codigo) { erros.push(`condicionado sem atributo em ${pai}`); continue; }
      registrar(filho, false);
      const k = `${pai}>${filho.codigo}`;
      const linha = {
        atributo_codigo: pai, condicionado_codigo: String(filho.codigo).trim(),
        obrigatorio: !!c.obrigatorio, multivalorado: !!c.multivalorado,
        descricao_condicao: texto(c.descricaoCondicao), condicao: c.condicao ?? {},
        data_inicio_vigencia: data(c.dataInicioVigencia), data_fim_vigencia: data(c.dataFimVigencia),
      };
      if (condic.has(k) && JSON.stringify(condic.get(k)) !== JSON.stringify(linha)) erros.push(`regra ${k} repetida com conteúdo diferente`);
      condic.set(k, linha);
      percorrer(filho.codigo, filho.condicionados);
    }
  };
  for (const a of j.detalhesAtributos) registrar(a, true);
  for (const a of j.detalhesAtributos) percorrer(String(a.codigo).trim(), a.condicionados);

  const vinculos = []; const chaves = new Set(); const modsDesconhecidas = new Set(); const ncms = new Set(); const ncmsComVinculo = new Set();
  for (const n of j.listaNcm) {
    const ncm = String(n.codigoNcm || '').replace(/\D/g, '');
    if (ncm.length !== 8) { erros.push(`NCM inválida: ${n.codigoNcm}`); continue; }
    ncms.add(ncm);
    for (const v of n.listaAtributos || []) {
      const mod = modalidade(v.modalidade);
      if (!MODALIDADES.has(mod)) { modsDesconhecidas.add(v.modalidade); continue; }
      const cod = String(v.codigo).trim();
      if (!atributos.has(cod)) { erros.push(`vínculo ${ncm}/${cod}: atributo sem definição no arquivo`); continue; }
      const k = `${ncm}|${mod}|${cod}`;
      if (chaves.has(k)) { erros.push(`vínculo duplicado ${k}`); continue; }
      chaves.add(k); ncmsComVinculo.add(ncm);
      vinculos.push({
        ncm, modalidade: mod, atributo_codigo: cod, obrigatorio: !!v.obrigatorio, multivalorado: !!v.multivalorado,
        data_inicio_vigencia: data(v.dataInicioVigencia), data_fim_vigencia: data(v.dataFimVigencia),
        informacao_adicional: texto(v.informacaoAdicional),
      });
    }
  }
  if (modsDesconhecidas.size) erros.push(`modalidade(s) desconhecida(s): ${[...modsDesconhecidas].join(', ')} — revisar CHECK ncm_atributos_modalidade_ck`);
  for (const l of atributos.values()) {
    if (!/^ATT_\d+$/.test(l.codigo)) erros.push(`código de atributo fora do padrão: ${l.codigo}`);
    if (!l.data_inicio_vigencia) erros.push(`${l.codigo} sem dataInicioVigencia`);
    if (!l.forma_preenchimento) erros.push(`${l.codigo} sem formaPreenchimento`);
  }
  const domLinhas = [];
  for (const [cod, lst] of dominio) {
    const vistos = new Set();
    for (const x of lst) {
      if (vistos.has(x.c)) { erros.push(`domínio duplicado ${cod}/${x.c}`); continue; }
      vistos.add(x.c); domLinhas.push({ atributo_codigo: cod, codigo: x.c, descricao: x.d });
    }
  }
  if (erros.length) throw new Error(`arquivo recusado (${erros.length} problema(s)):\n  - ${erros.slice(0, 20).join('\n  - ')}`);

  return {
    versao: String(j.versao ?? ''),
    qtdNcm: ncms.size,                 // todas as NCMs do arquivo (inclusive lista vazia = não exige atributo)
    qtdNcmComVinculo: ncmsComVinculo.size, // as que geram linha em ncm_atributos
    qtdAtributosTopo: j.detalhesAtributos.length,
    atributos: [...atributos.values()],
    dominio: domLinhas,
    condicionados: [...condic.values()],
    vinculos,
  };
}

// ----------------------------------------------------------------------------- SQL
// Cada sentença: CTE "src" lê o lote ($1 jsonb) → apaga o que sumiu → upsert só do que mudou.
// Os CTEs de escrita atuam em linhas DISJUNTAS (apagadas = fora do lote; upsert = dentro), então
// rodar na mesma sentença é seguro. Contagem: xmax = 0 → linha inserida; senão → alterada.

const SQL_ATRIBUTOS = `${NLB}
WITH src AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
    codigo varchar, nome text, nome_apresentacao text, definicao text, orientacao_preenchimento text,
    forma_preenchimento varchar, tamanho_maximo integer, casas_decimais smallint, mascara varchar,
    data_inicio_vigencia date, data_fim_vigencia date, orgaos text[], objetivos jsonb,
    condicionante boolean, detalhes jsonb)
), marca AS (
  UPDATE public.atributos a SET removido_em = now(), atualizado_em = now()
   WHERE a.removido_em IS NULL AND NOT EXISTS (SELECT 1 FROM src WHERE src.codigo = a.codigo)
  RETURNING 1
), up AS (
  INSERT INTO public.atributos AS a (codigo, nome, nome_apresentacao, definicao, orientacao_preenchimento,
    forma_preenchimento, tamanho_maximo, casas_decimais, mascara, data_inicio_vigencia, data_fim_vigencia,
    orgaos, objetivos, condicionante, detalhes, removido_em, atualizado_em)
  SELECT codigo, nome, nome_apresentacao, definicao, orientacao_preenchimento, forma_preenchimento,
         tamanho_maximo, casas_decimais, mascara, data_inicio_vigencia, data_fim_vigencia,
         COALESCE(orgaos, '{}'), COALESCE(objetivos, '[]'), condicionante, COALESCE(detalhes, '{}'), NULL, now()
    FROM src
  ON CONFLICT (codigo) DO UPDATE SET
    nome = EXCLUDED.nome, nome_apresentacao = EXCLUDED.nome_apresentacao, definicao = EXCLUDED.definicao,
    orientacao_preenchimento = EXCLUDED.orientacao_preenchimento, forma_preenchimento = EXCLUDED.forma_preenchimento,
    tamanho_maximo = EXCLUDED.tamanho_maximo, casas_decimais = EXCLUDED.casas_decimais, mascara = EXCLUDED.mascara,
    data_inicio_vigencia = EXCLUDED.data_inicio_vigencia, data_fim_vigencia = EXCLUDED.data_fim_vigencia,
    orgaos = EXCLUDED.orgaos, objetivos = EXCLUDED.objetivos, condicionante = EXCLUDED.condicionante,
    detalhes = EXCLUDED.detalhes, removido_em = NULL, atualizado_em = now()
  WHERE (a.nome, a.nome_apresentacao, a.definicao, a.orientacao_preenchimento, a.forma_preenchimento,
         a.tamanho_maximo, a.casas_decimais, a.mascara, a.data_inicio_vigencia, a.data_fim_vigencia,
         a.orgaos, a.objetivos, a.condicionante, a.detalhes, a.removido_em)
    IS DISTINCT FROM
        (EXCLUDED.nome, EXCLUDED.nome_apresentacao, EXCLUDED.definicao, EXCLUDED.orientacao_preenchimento,
         EXCLUDED.forma_preenchimento, EXCLUDED.tamanho_maximo, EXCLUDED.casas_decimais, EXCLUDED.mascara,
         EXCLUDED.data_inicio_vigencia, EXCLUDED.data_fim_vigencia, EXCLUDED.orgaos, EXCLUDED.objetivos,
         EXCLUDED.condicionante, EXCLUDED.detalhes, NULL::timestamptz)
  RETURNING (xmax = 0) AS ins
)
SELECT (SELECT count(*) FROM up WHERE ins)::int AS inseridos,
       (SELECT count(*) FROM up WHERE NOT ins)::int AS alterados,
       (SELECT count(*) FROM marca)::int AS removidos`;

// Domínio: só é substituído para atributos PRESENTES no arquivo ($2); atributo removido mantém o
// domínio congelado (exibição de DU-E antiga).
const SQL_DOMINIO = `${NLB}
WITH src AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(atributo_codigo varchar, codigo varchar, descricao text)
), del AS (
  DELETE FROM public.atributos_dominio d
   WHERE d.atributo_codigo = ANY($2::varchar[])
     AND NOT EXISTS (SELECT 1 FROM src WHERE src.atributo_codigo = d.atributo_codigo AND src.codigo = d.codigo)
  RETURNING 1
), up AS (
  INSERT INTO public.atributos_dominio AS d (atributo_codigo, codigo, descricao)
  SELECT atributo_codigo, codigo, descricao FROM src
  ON CONFLICT (atributo_codigo, codigo) DO UPDATE SET descricao = EXCLUDED.descricao
  WHERE d.descricao IS DISTINCT FROM EXCLUDED.descricao
  RETURNING (xmax = 0) AS ins
)
SELECT (SELECT count(*) FROM up WHERE ins)::int AS inseridos,
       (SELECT count(*) FROM up WHERE NOT ins)::int AS alterados,
       (SELECT count(*) FROM del)::int AS removidos`;

const SQL_CONDICIONADOS = `${NLB}
WITH src AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(atributo_codigo varchar, condicionado_codigo varchar,
    obrigatorio boolean, multivalorado boolean, descricao_condicao text, condicao jsonb,
    data_inicio_vigencia date, data_fim_vigencia date)
), del AS (
  DELETE FROM public.atributos_condicionados t
   WHERE NOT EXISTS (SELECT 1 FROM src WHERE src.atributo_codigo = t.atributo_codigo
                                         AND src.condicionado_codigo = t.condicionado_codigo)
  RETURNING 1
), up AS (
  INSERT INTO public.atributos_condicionados AS t (atributo_codigo, condicionado_codigo, obrigatorio,
    multivalorado, descricao_condicao, condicao, data_inicio_vigencia, data_fim_vigencia)
  SELECT atributo_codigo, condicionado_codigo, obrigatorio, multivalorado, descricao_condicao, condicao,
         data_inicio_vigencia, data_fim_vigencia FROM src
  ON CONFLICT (atributo_codigo, condicionado_codigo) DO UPDATE SET
    obrigatorio = EXCLUDED.obrigatorio, multivalorado = EXCLUDED.multivalorado,
    descricao_condicao = EXCLUDED.descricao_condicao, condicao = EXCLUDED.condicao,
    data_inicio_vigencia = EXCLUDED.data_inicio_vigencia, data_fim_vigencia = EXCLUDED.data_fim_vigencia
  WHERE (t.obrigatorio, t.multivalorado, t.descricao_condicao, t.condicao, t.data_inicio_vigencia, t.data_fim_vigencia)
    IS DISTINCT FROM
        (EXCLUDED.obrigatorio, EXCLUDED.multivalorado, EXCLUDED.descricao_condicao, EXCLUDED.condicao,
         EXCLUDED.data_inicio_vigencia, EXCLUDED.data_fim_vigencia)
  RETURNING (xmax = 0) AS ins
)
SELECT (SELECT count(*) FROM up WHERE ins)::int AS inseridos,
       (SELECT count(*) FROM up WHERE NOT ins)::int AS alterados,
       (SELECT count(*) FROM del)::int AS removidos`;

const SQL_VINCULOS = `${NLB}
WITH src AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(ncm char(8), modalidade varchar, atributo_codigo varchar,
    obrigatorio boolean, multivalorado boolean, data_inicio_vigencia date, data_fim_vigencia date,
    informacao_adicional text)
), del AS (
  DELETE FROM public.ncm_atributos t
   WHERE NOT EXISTS (SELECT 1 FROM src WHERE src.ncm = t.ncm AND src.modalidade = t.modalidade
                                         AND src.atributo_codigo = t.atributo_codigo)
  RETURNING 1
), up AS (
  INSERT INTO public.ncm_atributos AS t (ncm, modalidade, atributo_codigo, obrigatorio, multivalorado,
    data_inicio_vigencia, data_fim_vigencia, informacao_adicional)
  SELECT ncm, modalidade, atributo_codigo, obrigatorio, multivalorado, data_inicio_vigencia,
         data_fim_vigencia, informacao_adicional FROM src
  ON CONFLICT (ncm, modalidade, atributo_codigo) DO UPDATE SET
    obrigatorio = EXCLUDED.obrigatorio, multivalorado = EXCLUDED.multivalorado,
    data_inicio_vigencia = EXCLUDED.data_inicio_vigencia, data_fim_vigencia = EXCLUDED.data_fim_vigencia,
    informacao_adicional = EXCLUDED.informacao_adicional
  WHERE (t.obrigatorio, t.multivalorado, t.data_inicio_vigencia, t.data_fim_vigencia, t.informacao_adicional)
    IS DISTINCT FROM
        (EXCLUDED.obrigatorio, EXCLUDED.multivalorado, EXCLUDED.data_inicio_vigencia,
         EXCLUDED.data_fim_vigencia, EXCLUDED.informacao_adicional)
  RETURNING (xmax = 0) AS ins
)
SELECT (SELECT count(*) FROM up WHERE ins)::int AS inseridos,
       (SELECT count(*) FROM up WHERE NOT ins)::int AS alterados,
       (SELECT count(*) FROM del)::int AS removidos`;

// ----------------------------------------------------------------------------- execução
(async () => {
  const t0 = Date.now();
  const arq = await obterArquivo();
  const sha256 = crypto.createHash('sha256').update(arq.json).digest('hex');
  const d = normalizar(arq.json);
  const exp = d.vinculos.filter((v) => v.modalidade === 'EXPORTACAO').length;
  console.log(`arquivo ${arq.nome} · versão ${d.versao} · sha256 ${sha256.slice(0, 16)}…`);
  console.log(`  NCMs ${d.qtdNcm} (${d.qtdNcmComVinculo} com atributo) · atributos ${d.qtdAtributosTopo} (+${d.atributos.length - d.qtdAtributosTopo} só condicionados) · `
    + `domínio ${d.dominio.length} · condicionados ${d.condicionados.length} · vínculos ${d.vinculos.length} (exportação ${exp})`);

  if (!FORCAR && (d.qtdNcm < MIN_NCM || d.qtdAtributosTopo < MIN_ATRIBUTOS)) {
    throw new Error(`arquivo pequeno demais (NCMs ${d.qtdNcm} < ${MIN_NCM} ou atributos ${d.qtdAtributosTopo} < ${MIN_ATRIBUTOS}) — download truncado? Use --forcar se for intencional.`);
  }

  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    ssl: false, application_name: 'aduanexp-import-atributos-ncm',
  });
  await c.connect();
  const q = async (sql, p) => (await c.query(sql.startsWith(NLB) ? sql : NLB + sql, p)).rows;
  console.log(`banco ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME} · modo ${ENSAIO ? 'ENSAIO (rollback)' : 'GRAVAR'}`);

  try {
    await q('BEGIN');
    const [st] = await q(`SELECT pg_is_in_recovery() AS replica, current_setting('transaction_read_only') AS ro`);
    if (st.replica || st.ro === 'on') throw new Error('conexão caiu na RÉPLICA / read-only — abortado (escrita só no primário)');
    await q(`SET LOCAL statement_timeout = '300s'`);
    await q(`SET LOCAL lock_timeout = '15s'`);
    await q(`SELECT pg_advisory_xact_lock(hashtext('aduanexp.import-atributos-ncm'))`);

    const [tb] = await q(`SELECT to_regclass('public.atributos') a, to_regclass('public.atributos_dominio') b,
      to_regclass('public.atributos_condicionados') c, to_regclass('public.ncm_atributos') d,
      to_regclass('public.atributos_importacao') e`);
    if (Object.values(tb).some((v) => !v)) {
      throw new Error('tabelas ausentes em public — aplique antes db/public_atributos_ncm_2026-11-24.sql');
    }

    const [atual] = await q(`SELECT count(*)::int AS n FROM public.ncm_atributos`);
    if (!FORCAR && atual.n > 0 && d.vinculos.length < atual.n * (1 - MAX_QUEDA_VINCULOS)) {
      throw new Error(`vínculos cairiam de ${atual.n} para ${d.vinculos.length} (>${MAX_QUEDA_VINCULOS * 100}%) — arquivo suspeito. Use --forcar se for real.`);
    }

    const alteracoes = {};
    const codigos = d.atributos.map((a) => a.codigo);
    [alteracoes.atributos] = await q(SQL_ATRIBUTOS, [JSON.stringify(d.atributos)]);
    [alteracoes.atributos_dominio] = await q(SQL_DOMINIO, [JSON.stringify(d.dominio), codigos]);
    [alteracoes.atributos_condicionados] = await q(SQL_CONDICIONADOS, [JSON.stringify(d.condicionados)]);
    [alteracoes.ncm_atributos] = await q(SQL_VINCULOS, [JSON.stringify(d.vinculos)]);

    // Conferência dentro da transação: o banco tem que espelhar o arquivo.
    const [cnt] = await q(`SELECT
        (SELECT count(*) FROM public.atributos WHERE removido_em IS NULL)::int AS atributos,
        (SELECT count(*) FROM public.atributos_dominio WHERE atributo_codigo = ANY($1::varchar[]))::int AS dominio,
        (SELECT count(*) FROM public.atributos_condicionados)::int AS condicionados,
        (SELECT count(*) FROM public.ncm_atributos)::int AS vinculos,
        (SELECT count(DISTINCT ncm) FROM public.ncm_atributos)::int AS ncms`, [codigos]);
    const esperado = { atributos: d.atributos.length, dominio: d.dominio.length, condicionados: d.condicionados.length,
      vinculos: d.vinculos.length, ncms: d.qtdNcmComVinculo };
    const diverg = Object.keys(esperado).filter((k) => cnt[k] !== esperado[k]);
    if (diverg.length) {
      throw new Error(`conferência falhou: ${diverg.map((k) => `${k} banco=${cnt[k]} arquivo=${esperado[k]}`).join('; ')}`);
    }

    const duracao = Date.now() - t0;
    const [log] = await q(`INSERT INTO public.atributos_importacao (versao, nome_arquivo, origem, sha256, qtd_ncm,
        qtd_atributos, qtd_condicionados, qtd_vinculos, qtd_dominio, alteracoes, duracao_ms)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [d.versao, arq.nome, arq.origem, sha256, d.qtdNcm, d.qtdAtributosTopo, d.condicionados.length,
        d.vinculos.length, d.dominio.length, JSON.stringify(alteracoes), duracao]);

    for (const [t, a] of Object.entries(alteracoes)) {
      console.log(`  ${t.padEnd(24)} +${a.inseridos} ~${a.alterados} -${a.removidos}`);
    }
    if (ENSAIO) {
      await q('ROLLBACK');
      console.log(`\nENSAIO OK — conferência bateu, nada gravado (${duracao} ms).`);
    } else {
      await q('COMMIT');
      console.log(`\nOK — import #${log.id} gravado (${duracao} ms). Conferência: ${JSON.stringify(cnt)}`);
    }
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch { /* conexão pode já ter caído */ }
    throw e;
  } finally {
    await c.end();
  }
})().catch((e) => {
  console.error(`\nERRO: ${e.message}`);
  process.exit(1);
});
