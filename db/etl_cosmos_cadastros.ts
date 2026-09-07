// ETL — carga dos cadastros legados (Firebird → JSON) no tenant `cosmos`. 2026-07-04.
// UF=EX -> clientes (exportação); resto -> clientes_locais; funcionarios (motoristas+staff)
// -> motoristas (cadastro ÚNICO, decisão do dono); veiculos.motorista_id via mapa VEN_CODIGO->uuid.
// Idempotente (DELETE nos alvos) + atômico (BEGIN/COMMIT). Rodar: cd backend && node_modules/.bin/tsx ../db/etl_cosmos_cadastros.ts
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), '.env') }); // rodar de dentro de backend/
const DIR = 'C:/tbsNewExport/Migração/';
const load = (f: string) => { const j = JSON.parse(fs.readFileSync(DIR + f, 'utf8')); return (Array.isArray(j) ? j : (j.data || j.rows || Object.values(j).find((v: any) => Array.isArray(v)))) as any[]; };
const digits = (s: any) => { if (s == null) return null; const t = String(s).replace(/\D/g, ''); return t === '' ? null : t; };
const clean = (s: any) => { if (s == null) return null; const t = String(s).trim(); return (t === '' || t === '-') ? null : t; };
const num = (s: any) => { if (s == null || s === '') return null; const n = Number(String(s).replace(',', '.')); return isNaN(n) ? null : n; };
const norm = (s: any) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const cut = (s: any, n: number) => { const v = clean(s); return v == null ? null : v.slice(0, n); };
// inscrição estadual: normaliza p/ dígitos (cabe em varchar(14)); preserva texto tipo "ISENTO"
const ie = (s: any) => { const d = digits(s); if (d) return d.slice(0, 14); const t = clean(s); return t ? t.slice(0, 14) : null; };
const paisId = (nome: any) => { const n = norm(nome); if (n.includes('PARAGUAI')) return 586; if (n.includes('BRASIL')) return 1; return null; };

const p = new Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
(async () => {
  const c = await p.connect();
  try {
    await c.query('SET search_path TO cosmos, public');
    // resolvedores de cidade
    const cid = (await c.query('SELECT id, codigo_ibge, nome, uf FROM public.cidades')).rows;
    const byIbge = new Map<string, number>(), byNameUf = new Map<string, number>();
    for (const r of cid) { if (r.codigo_ibge) byIbge.set(String(r.codigo_ibge), r.id); byNameUf.set(norm(r.nome) + '|' + (r.uf || ''), r.id); }
    const resolveCidade = (ibge: any, nome: any, uf: any) => {
      if (ibge != null && byIbge.has(String(ibge))) return byIbge.get(String(ibge));
      const k = norm(nome) + '|' + String(uf || '').toUpperCase().trim();
      return byNameUf.get(k) ?? null;
    };
    let cidMiss = 0;

    const cli = load('clientes.json'), forn = load('fornecedores.json'), fun = load('funcionarios.json'), tra = load('transportadoras.json'), vei = load('veiculos.json');
    const vTipo = (t: any) => { const m: any = { C: 'Cavalo', R: 'Reboque', S: 'Semi-reboque', T: 'Truck', V: 'Veículo' }; const k = String(t || '').toUpperCase().trim(); return m[k] || (clean(t) ? String(t) : 'Cavalo'); };

    await c.query('BEGIN');
    // limpa alvos (tabelas vazias; DELETE evita o check de FK do TRUNCATE). Ordem: filhos antes.
    for (const t of ['veiculos', 'motoristas', 'transportadoras', 'clientes', 'clientes_locais', 'fornecedores']) await c.query(`DELETE FROM cosmos.${t}`);

    // 1) fornecedores
    for (const r of forn) {
      const ci = resolveCidade(null, r.FOR_CIDADE, r.FOR_UF); if (ci == null && clean(r.FOR_CIDADE)) cidMiss++;
      await c.query(`INSERT INTO fornecedores (cnpj, inscricao_estadual, nome, cidade_id, uf, email, telefone, endereco, bairro, cep, observacoes, tipo, ativo)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'J',true)`,
        [digits(r.FOR_CNPJ), ie(r.FOR_INSCRICAO), clean(r.FOR_NOME) || 'SEM NOME', ci, cut(r.FOR_UF, 2), clean(r.FOR_EMAIL), clean(r.FOR_FONE), clean(r.FOR_ENDERECO), clean(r.FOR_BAIRRO), cut(r.FOR_CEP, 10), clean(r.FOR_OBS)]);
    }
    // 2) transportadoras
    for (const r of tra) {
      const ci = resolveCidade(r.TRA_IDCIDADE, r.TRA_CIDADE, r.TRA_UF); if (ci == null && clean(r.TRA_CIDADE)) cidMiss++;
      await c.query(`INSERT INTO transportadoras (cnpj, inscricao_estadual, nome, endereco, bairro, cidade_id, uf, cep, contato, email, telefone, telefone2, fax, ativo)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true)`,
        [digits(r.TRA_CNPJ), ie(r.TRA_IEST), clean(r.TRA_NOME) || 'SEM NOME', clean(r.TRA_ENDERECO), clean(r.TRA_BAIRRO), ci, cut(r.TRA_UF, 2), cut(r.TRA_CEP, 10), clean(r.TRA_CONTATO), clean(r.TRA_EMAIL), clean(r.TRA_TELEFONE1), clean(r.TRA_TELEFONE2), clean(r.TRA_FAX)]);
    }
    // 3) clientes (UF=EX -> exportação) e 4) clientes_locais (resto)
    let nExp = 0, nLoc = 0;
    for (const r of cli) {
      const isEx = String(r.CLI_UF).toUpperCase() === 'EX';
      if (isEx) {
        await c.query(`INSERT INTO clientes (tipo, documento, razao_social, pais_id, endereco, cidade, uf, email, numero, bairro, cep, observacoes, ativo)
          VALUES ('IMPORTADOR',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true)`,
          [digits(r.CLI_CNPJ) || digits(r.CLI_CPF) || clean(r.CLI_INSCRICAO) || '', clean(r.CLI_NOME) || 'SEM NOME', paisId(r.CLI_NOMEPAIS) ?? 586, clean(r.CLI_ENDERECO), clean(r.CLI_CIDADE), clean(r.CLI_UF), clean(r.CLI_EMAIL), null, clean(r.CLI_BAIRRO), clean(r.CLI_CEP), clean(r.CLI_APELIDO)]);
        nExp++;
      } else {
        const ci = resolveCidade(r.CLI_CODCIDADE, r.CLI_CIDADE, r.CLI_UF); if (ci == null && clean(r.CLI_CIDADE)) cidMiss++;
        await c.query(`INSERT INTO clientes_locais (cpf_cnpj, inscricao_estadual, nome, cidade_id, uf, email, telefone, endereco, bairro, cep, celular, percentual_acrescimo, observacoes, tipo, ativo)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'J',true)`,
          [digits(r.CLI_CNPJ) || digits(r.CLI_CPF), ie(r.CLI_INSCRICAO), clean(r.CLI_NOME) || 'SEM NOME', ci, cut(r.CLI_UF, 2), clean(r.CLI_EMAIL), clean(r.CLI_TELEFONE), clean(r.CLI_ENDERECO), clean(r.CLI_BAIRRO), cut(r.CLI_CEP, 10), clean(r.CLI_CELULAR), num(r.CLI_PERACRES) ?? 0, clean(r.CLI_APELIDO)]);
        nLoc++;
      }
    }
    // 5) motoristas (TODOS os 254 = cadastro único) + mapa VEN_CODIGO -> uuid
    const mapMot = new Map<number, string>();
    for (const r of fun) {
      const obsParts: string[] = [];
      const end = [clean(r.VEN_ENDERECO), clean(r.VEN_BAIRRO), clean(r.VEN_CIDADE), clean(r.VEN_UF)].filter(Boolean).join(', ');
      if (end) obsParts.push('END: ' + end);
      if (clean(r.VEN_RG)) obsParts.push('RG: ' + clean(r.VEN_RG));
      if (clean(r.VEN_CTPS)) obsParts.push('CTPS: ' + clean(r.VEN_CTPS));
      if (clean(r.VEN_PIS)) obsParts.push('PIS: ' + clean(r.VEN_PIS));
      if (num(r.VEN_COMISSAO)) obsParts.push('COMISSAO: ' + r.VEN_COMISSAO);
      if (clean(r.VEN_FILIACAO)) obsParts.push('FILIACAO: ' + clean(r.VEN_FILIACAO));
      const ins = await c.query(`INSERT INTO motoristas (nome, cpf, telefone, email, observacoes, ativo) VALUES ($1,$2,$3,$4,$5,true) RETURNING id`,
        [clean(r.VEN_NOME) || 'SEM NOME', digits(r.VEN_CPF), clean(r.VEN_FONE1), clean(r.VEN_EMAIL), obsParts.join(' | ') || null]);
      mapMot.set(Number(r.VEN_CODIGO), ins.rows[0].id);
    }
    // 6) veiculos (dedupe por placa; motorista_id via mapa)
    const seen = new Set<string>(); let dupPlaca = 0, motLinked = 0;
    for (const r of vei) {
      const placa = cut(r.TRU_PLACA, 8); if (!placa) { continue; }
      if (seen.has(placa.toUpperCase())) { dupPlaca++; continue; } seen.add(placa.toUpperCase());
      const motId = mapMot.get(Number(r.TRU_MOTORISTA)) ?? null; if (motId) motLinked++;
      await c.query(`INSERT INTO veiculos (placa, tipo, uf, proprio, motorista_id, marca, ano, renavam, tipo_rodado, tipo_carroceria, capacidade, tara, descricao,
          proprietario_nome, proprietario_cpf_cnpj, proprietario_ie, proprietario_rntrc, proprietario_tipo, proprietario_uf, proprietario_cidade, proprietario_pais, ativo)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,true)`,
        [placa, cut(vTipo(r.TRU_TIPO), 15), cut(r.TRU_UF, 2), String(r.TRU_VEIPROPRIO || '').toUpperCase() === 'N' ? false : true, motId, clean(r.TRU_MARCA), Number.isInteger(r.TRU_ANO) ? r.TRU_ANO : null, cut(r.TRU_RENAVAM, 15),
         r.TRU_TIPORODADO != null ? String(r.TRU_TIPORODADO) : null, r.TRU_TIPOCARROCERIA != null ? String(r.TRU_TIPOCARROCERIA) : null, num(r.TRU_CAPACIDADE), num(r.TRU_TARA), clean(r.TRU_DESCRICAO),
         clean(r.TRU_PROPRIET), digits(r.TRU_CPFCGC), ie(r.TRU_IEPROP), cut(r.TRU_RNTRCPROP, 10), r.TRU_TIPOPROP != null ? String(r.TRU_TIPOPROP) : null, cut(r.TRU_UFPROP, 2), clean(r.TRU_CIDADETRUCK), clean(r.TRU_PAISTRUCK) || 'BRASIL']);
    }
    await c.query('COMMIT');

    // verificação
    const cnt = async (t: string) => (await c.query(`SELECT count(*)::int n FROM cosmos.${t}`)).rows[0].n;
    console.log('=== CARGA OK ===');
    console.log('fornecedores:', await cnt('fornecedores'), '(esperado 188)');
    console.log('transportadoras:', await cnt('transportadoras'), '(esperado 16)');
    console.log('clientes (exportação):', await cnt('clientes'), '(esperado 1) | clientes_locais:', await cnt('clientes_locais'), '(esperado 23)');
    console.log('motoristas:', await cnt('motoristas'), '(esperado 254)');
    console.log('veiculos:', await cnt('veiculos'), '| placas duplicadas puladas:', dupPlaca, '| com motorista vinculado:', motLinked);
    console.log('cidades não resolvidas (cidade_id null c/ nome preenchido):', cidMiss);
    const orf = (await c.query("SELECT count(*)::int n FROM cosmos.veiculos v WHERE v.motorista_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cosmos.motoristas m WHERE m.id=v.motorista_id)")).rows[0].n;
    console.log('FK veiculos->motoristas órfãs:', orf);
    await c.query('ANALYZE');
  } catch (e: any) { await c.query('ROLLBACK').catch(() => {}); console.log('ERR (rollback):', e.message); } finally { c.release(); await p.end(); }
})();
