import { Request, Response, NextFunction } from 'express';
import { lerMdfeXml, camposDoVeiculo, compararCampos, separarForaDaFaixa, type MdfeXml, type VeicXml } from './mdfe-xml-import';

/**
 * POST /api/mdfe/importar-xml { xmls: [{nome, xml}], aplicar?: boolean } — 27/11/2026, benchmark SimplesCTe.
 * aplicar=false → PRÉVIA (nada gravado). aplicar=true → grava numa transação.
 *
 * Regras do DBA (27/11):
 *  - casa pela chave NORMALIZADA: placa = upper(sem não-alfanuméricos) — a Cosmos tem 733 de 737 placas COM hífen e o
 *    XML vem sem; buscar `placa = $1` criaria 733 duplicados. Motorista: CPF só dígitos.
 *  - registro novo nasce normalizado (placa sem hífen, CPF só dígitos);
 *  - só PREENCHE campo vazio; nunca troca tipo, próprio, ativo, placa nem nome do motorista; não vincula motorista ao veículo;
 *  - advisory lock por tenant (duas importações simultâneas) — desde 27/11 há também UNIQUE pela expressão normalizada
 *    (uq_veiculos_placa_norm / uq_motoristas_cpf_norm); o lock evita que a 2ª importação aborte com 23505.
 */
const dig = (v: any) => String(v ?? '').replace(/\D/g, '');
const PLACA_NORM = `upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g'))`;
const CPF_NORM = `regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g')`;
const COLS_VEIC = ['tipo', 'uf', 'renavam', 'tara_kg', 'capacidade_kg', 'tipo_rodado', 'tipo_carroceria', 'proprio',
  'proprietario_cpf_cnpj', 'proprietario_nome', 'proprietario_ie', 'proprietario_uf', 'proprietario_rntrc', 'proprietario_tipo'];

const CAMPOS_DONO = new Set(['proprietario_cpf_cnpj', 'proprietario_nome', 'proprietario_ie', 'proprietario_uf', 'proprietario_rntrc', 'proprietario_tipo']);
const TP_DO_TIPO: Record<string, number> = { 'TAC-Agregado': 0, 'TAC-Independente': 1, Outros: 2 };
const DOC_CHAVE = (expr: string) => `upper(regexp_replace(${expr}, '[^0-9A-Za-z]', '', 'g'))`;

/** Proprietário pelo documento (chave sem pontuação): cria se não existe; se existe, só PREENCHE campo vazio.
 *  RNTRC fora de 8 dígitos não é gravado (o banco recusaria) — vira aviso. `aplicar=false` só diz o que faria. */
async function planejarDono(q: (sql: string, p?: any[]) => Promise<any>,
  d: { doc: string; nome?: string; ie?: string; uf?: string; rntrc?: string | null; tp: number | null }, aplicar: boolean) {
  const avisos: string[] = [];
  const rntrc = d.rntrc && /^\d{8}$/.test(d.rntrc) ? d.rntrc : null;
  if (d.rntrc && !rntrc) avisos.push(`RNTRC ${d.rntrc} do proprietário não tem 8 dígitos — não gravado`);
  const docGravar = /^\d+$/.test(dig(d.doc)) && [11, 14].includes(dig(d.doc).length) ? dig(d.doc) : String(d.doc).trim().toUpperCase();
  const ex = (await q(`SELECT id, nome, ie, uf, rntrc, tp_prop FROM proprietarios_veiculo WHERE doc_chave = ${DOC_CHAVE('$1')}`, [d.doc])).rows[0];
  if (!ex) {
    if (!d.nome) return { id: null, acao: 'nada', avisos: [...avisos, 'proprietário sem nome no XML — não criado'] };
    if (!aplicar) return { id: null, acao: 'criar', avisos };
    const r = await q(`INSERT INTO proprietarios_veiculo (documento, nome, ie, uf, rntrc, tp_prop) VALUES ($1,$2,$3,$4,$5,$6)
                       ON CONFLICT (doc_chave) DO UPDATE SET documento = proprietarios_veiculo.documento RETURNING id`,
      [docGravar, String(d.nome).slice(0, 120), d.ie || null, d.uf ? String(d.uf).slice(0, 2) : null, rntrc, d.tp]);
    return { id: r.rows[0].id, acao: 'criar', avisos };
  }
  const vazio = (x: any) => x == null || String(x).trim() === '';
  const completa: Record<string, any> = {};
  if (vazio(ex.ie) && d.ie) completa.ie = d.ie;
  if (vazio(ex.uf) && d.uf) completa.uf = String(d.uf).slice(0, 2);
  if (vazio(ex.rntrc) && rntrc) completa.rntrc = rntrc;
  if (ex.tp_prop == null && d.tp != null) completa.tp_prop = d.tp;
  if (aplicar) {
    for (const [k, val] of Object.entries(completa)) {
      await q(`UPDATE proprietarios_veiculo SET ${k} = $1, atualizado_em = now() WHERE id = $2 AND (${k} IS NULL ${k === 'tp_prop' ? '' : `OR trim(${k}::text) = ''`})`, [val, ex.id]);
    }
  }
  return { id: ex.id, acao: Object.keys(completa).length ? 'completar' : 'nada', avisos };
}

interface VeicPlano { placa: string; campos: Record<string, any>; mdfes: number; ultimo: string; avisos: string[] }

/** Junta o que os XMLs dizem de cada placa: o MDF-e MAIS RECENTE manda; os mais antigos só completam o que faltou. */
function consolidar(lidos: MdfeXml[]) {
  const veics = new Map<string, VeicPlano>();
  const mots = new Map<string, string>();
  const ordenados = [...lidos].sort((a, b) => String(b.dhEmi).localeCompare(String(a.dhEmi)));
  const somar = (v: VeicXml, tpRodTracao: string, dh: string) => {
    const campos = camposDoVeiculo(v, tpRodTracao);
    for (const k of Object.keys(campos)) if (campos[k] == null) delete campos[k];
    const ja = veics.get(v.placa);
    if (!ja) { veics.set(v.placa, { placa: v.placa, campos, mdfes: 1, ultimo: dh.slice(0, 10), avisos: [] }); return; }
    ja.mdfes++;
    for (const [k, val] of Object.entries(campos)) if (ja.campos[k] == null) ja.campos[k] = val;
  };
  for (const m of ordenados) {
    const tpRodTracao = m.tracao?.tpRod || '';
    if (m.tracao) somar(m.tracao, tpRodTracao, m.dhEmi);
    for (const r of m.reboques) somar(r, tpRodTracao, m.dhEmi);
    for (const c of m.condutores) if (!mots.has(c.cpf)) mots.set(c.cpf, c.nome);
  }
  for (const v of veics.values()) v.avisos = separarForaDaFaixa(v.campos);
  return { veics: [...veics.values()], mots: [...mots.entries()].map(([cpf, nome]) => ({ cpf, nome })) };
}

export async function importarXmlMdfeCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body as Record<string, any>;
    const xmls: { nome: string; xml: string }[] = Array.isArray(b.xmls) ? b.xmls.slice(0, 2000) : [];
    if (!xmls.length) { res.status(400).json({ success: false, message: 'Envie ao menos um XML de MDF-e.' }); return; }
    const aplicar = b.aplicar === true;
    const db = req.db!;
    const emit = (await db.query(`SELECT cnpj, razao_social, inscricao_estadual, uf FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const cnpj = dig(emit.cnpj);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Configure o CNPJ do emitente (Configurações) antes de importar.' }); return; }

    const ignorados: { nome: string; motivo: string }[] = [];
    const lidos: MdfeXml[] = []; const chaves = new Set<string>();
    for (const a of xmls) {
      const r = lerMdfeXml(String(a?.xml || ''), cnpj);
      if (!r.ok) { ignorados.push({ nome: String(a?.nome || '?'), motivo: r.motivo }); continue; }
      // Sem chave legível (Id fora do padrão), o mesmo MDF-e ainda é reconhecido por série/número.
      const id = r.mdfe.chave || `${r.mdfe.serie}/${r.mdfe.numero}`;
      if (chaves.has(id)) { ignorados.push({ nome: String(a?.nome || '?'), motivo: 'XML repetido (o mesmo MDF-e de outro arquivo).' }); continue; }
      chaves.add(id); lidos.push(r.mdfe);
    }
    const { veics, mots } = consolidar(lidos);

    const executar = async (q: (sql: string, p?: any[]) => Promise<any>) => {
      const veiculos: any[] = []; const motoristas: any[] = [];
      for (const v of veics) {
        // Lê da view: os campos do dono já vêm do cadastro de proprietários (27/11).
        const cad = (await q(`SELECT id, proprietario_id, ${COLS_VEIC.join(', ')} FROM veiculos_com_dono WHERE ${PLACA_NORM} = $1 ORDER BY ativo DESC, criado_em LIMIT 1`, [v.placa])).rows[0] || null;
        const { preencher, divergencias } = compararCampos(v.campos, cad, cnpj);
        // Dados do DONO vão para proprietarios_veiculo; os do VEÍCULO, para veiculos.
        const doVeiculo = Object.fromEntries(Object.entries(preencher).filter(([k]) => !CAMPOS_DONO.has(k)));
        // Dono que o XML afirma: o <prop>; sem <prop>, o próprio emitente (regra 740/745: veículo dele).
        const donoXml = v.campos.proprietario_cpf_cnpj
          ? { doc: String(v.campos.proprietario_cpf_cnpj), nome: v.campos.proprietario_nome, ie: v.campos.proprietario_ie, uf: v.campos.proprietario_uf,
              rntrc: v.campos.proprietario_rntrc, tp: TP_DO_TIPO[String(v.campos.proprietario_tipo)] ?? null }
          : (v.campos.proprio === true ? { doc: cnpj, nome: emit.razao_social, ie: emit.inscricao_estadual, uf: emit.uf, rntrc: null, tp: null } : null);
        const vincular = !!donoXml && !cad?.proprietario_id && !(cad && dig(cad.proprietario_cpf_cnpj) && dig(cad.proprietario_cpf_cnpj) !== dig(donoXml.doc));
        const mudaDono = donoXml ? await planejarDono(q, donoXml, false) : null;
        const temAlgo = Object.keys(doVeiculo).length > 0 || vincular || (mudaDono && mudaDono.acao !== 'nada');
        const acao = !cad ? 'criar' : (temAlgo ? 'completar' : 'nada');
        if (aplicar && acao !== 'nada') {
          const donoId = donoXml ? (await planejarDono(q, donoXml, true))?.id ?? null : null;
          if (acao === 'criar') {
            const campos: Record<string, any> = { ...doVeiculo, ...(donoId ? { proprietario_id: donoId } : {}) };
            const cols = ['placa', ...Object.keys(campos)];
            await q(`INSERT INTO veiculos (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, [v.placa, ...Object.values(campos)]);
          } else {
            // WHERE repete "ainda vazio" campo a campo — se alguém preencheu entre a prévia e a gravação, não é sobrescrito.
            for (const k of Object.keys(doVeiculo)) {
              await q(`UPDATE veiculos SET ${k} = $1 WHERE id = $2 AND (${k} IS NULL OR trim(${k}::text) = '' ${['tipo_carroceria', 'tipo_rodado'].includes(k) ? `OR trim(${k}::text) = '0'` : ''})`, [doVeiculo[k], cad.id]);
            }
            if (vincular && donoId) await q(`UPDATE veiculos SET proprietario_id = $1 WHERE id = $2 AND proprietario_id IS NULL`, [donoId, cad.id]);
          }
        }
        veiculos.push({ placa: v.placa, acao, campos: preencher, divergencias, avisos: [...v.avisos, ...(mudaDono?.avisos || [])], mdfes: v.mdfes, ultimo: v.ultimo,
          dono: mudaDono ? { doc: donoXml!.doc, acao: mudaDono.acao } : null });
      }
      for (const m of mots) {
        const cad = (await q(`SELECT id, nome FROM motoristas WHERE ${CPF_NORM} = $1 LIMIT 1`, [m.cpf])).rows[0];
        const acao = cad ? 'existe' : 'criar';
        if (aplicar && !cad && m.nome) await q(`INSERT INTO motoristas (nome, cpf) VALUES ($1, $2)`, [m.nome.slice(0, 120), m.cpf]);
        motoristas.push({ cpf: m.cpf, nome: m.nome, acao });
      }
      return { veiculos, motoristas };
    };

    let out: { veiculos: any[]; motoristas: any[] };
    if (aplicar) {
      out = await db.transaction(async (c: any) => {
        await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':import-mdfe'))`);
        return executar((sql, p) => c.query(sql, p));
      });
    } else {
      out = await executar((sql, p) => db.query(sql, p));
    }
    res.json({ success: true, data: { lidos: lidos.length, ignorados, aplicado: aplicar, ...out } });
  } catch (e) { next(e); }
}
