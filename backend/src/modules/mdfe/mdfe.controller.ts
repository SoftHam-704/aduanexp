/**
 * MDF-e (modelo 58) — módulo DFe. Iniciado em 07/08/2026.
 *
 * O manifesto cobre o trecho BRASILEIRO do transporte (indústria → fronteira); MIC e CRT cobrem
 * o internacional. Na operação da casa o caso normal é `tipo_emitente = 2` (carga própria): o
 * manifesto referencia as NF-es de exportação já autorizadas.
 *
 * Padrões herdados da emissão da NF-e 7501 deste projeto, não reinventados:
 *   · reserva ATÔMICA antes de transmitir (anti dupla-emissão)
 *   · limpeza da reserva quando nada saiu (anti-órfão)
 *   · poll do `codigo_status` com teto de tentativas
 *   · snapshot do payload e da resposta preservados (CLAUDE.md §4)
 */
import { Request, Response, NextFunction } from 'express';
import {
  emitirMdfe as acbrEmitir, consultarMdfe as acbrConsultar, cancelarMdfe as acbrCancelar,
  encerrarMdfe as acbrEncerrar, getMdfeXml as acbrXml, incluirCondutorMdfe as acbrIncluirCondutor, incluirDfeMdfe as acbrIncluirDfe, getMdfePdf as acbrPdf, configurarMdfeEmpresa as acbrConfigurarMdfe, AcbrError, Ambiente,
} from '../../services/acbr.service';
import { buildMdfePayload, MdfeInput } from './mdfe-payload';
import { enviar as enviarEmail, erroAmigavel } from '../email/email.service';
import { validarMdfe, cpfValido, chaveValida } from './mdfe.validator';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COLS = [
  'serie', 'tipo_emitente', 'uf_inicio', 'uf_fim', 'municipio_carga_id', 'municipio_carga_nome',
  'transportadora_id', 'veiculo_id', 'rntrc', 'produto_predominante', 'valor_carga', 'peso_carga',
  'unidade_peso', 'data_emissao', 'data_inicio_viagem', 'observacoes',
];
const norm = (v: any) => (v === '' ? null : v);

/**
 * Recorta do corpo só as colunas que o cliente REALMENTE enviou.
 *
 * 🔴 Por que não mapear COLS inteira: `norm(undefined)` devolve `undefined`, o driver `pg`
 * transmite isso como NULL, e coluna `NOT NULL DEFAULT x` estoura com 23502 — foi exatamente o
 * que derrubou o primeiro POST deste módulo (`unidade_peso` não veio no corpo e virou NULL em
 * vez de assumir o default 1). Mandando só o que veio, o default do banco continua valendo, e a
 * mesma proteção passa a servir para qualquer coluna que entrar aqui no futuro.
 *
 * No UPDATE o ganho é outro e igualmente importante: PUT parcial deixa de apagar os campos
 * ausentes, porque eles simplesmente não entram no SET.
 */
function recortar(body: Record<string, any>, cols: string[]): { cols: string[]; vals: any[] } {
  const presentes = cols.filter((k) => Object.prototype.hasOwnProperty.call(body, k));
  return { cols: presentes, vals: presentes.map((k) => norm(body[k])) };
}

/** GET /api/mdfe — lista. */
export async function listMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT m.id, m.serie, m.numero, m.chave, m.status, m.tipo_emitente,
             m.uf_inicio, m.uf_fim, m.valor_carga, m.peso_carga, m.veiculo_id,
             to_char(m.data_emissao, 'DD/MM/YYYY') AS data_fmt, m.data_emissao AS data_iso,
             m.encerrado_em, t.nome AS transportadora_nome, v.placa,
             (SELECT COUNT(*)::int FROM mdfe_documentos d WHERE d.mdfe_id = m.id) AS documentos
        FROM mdfe m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN veiculos v ON v.id = m.veiculo_id
       WHERE m.ativo
       ORDER BY m.criado_em DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/mdfe/proximo-numero */
export async function proximoNumeroMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const n = (await req.db!.query(
      `SELECT serie, proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo = 'MDFE' ORDER BY serie LIMIT 1`)).rows[0];
    res.json({ success: true, data: { serie: n?.serie ?? 1, proximo: n?.proximo_numero ?? 1 } });
  } catch (e) { next(e); }
}

/** GET /api/mdfe/nfes-disponiveis[?mdfe_id=] — NF-es de exportação AUTORIZADAS.
 *  Mesma regra do MIC: nota já manifestada em OUTRO MDF-e não aparece; as do próprio, sim. */
export async function nfesDisponiveisMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mdfeId = String(req.query.mdfe_id || '') || null;
    const rows = (await req.db!.query(`
      SELECT n.id, n.numero, n.chave_acesso, p.total_nota AS valor, c.razao_social AS cliente,
             (SELECT SUM(i.peso_liquido) FROM itens_processo i WHERE i.processo_id = p.id) AS peso
        FROM nfes_saida n
        JOIN processos p ON p.id = n.processo_id
        LEFT JOIN clientes c ON c.id = p.cliente_id
       WHERE n.tipo = 'EXPORTACAO' AND n.status = 'AUTORIZADA' AND n.chave_acesso IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM mdfe_documentos d
            WHERE d.nfe_saida_id = n.id AND ($1::uuid IS NULL OR d.mdfe_id <> $1::uuid))
       ORDER BY n.numero DESC`, [mdfeId])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/**
 * POST /api/mdfe/sugestao  { nfe_ids: [] } — o que as NF-es escolhidas já sabem sobre o transporte.
 *
 * Criado em 07/08/2026 depois da pergunta do dono: *"caso o MDF-e seja vinculado à NF-e, já está
 * previsto o reaproveitamento de dados?"*. Estava só pela metade — chave, valor e peso vinham das
 * notas, mas veículo, transportadora e condutor eram escolhidos à mão, embora o PROCESSO da nota
 * já os tenha (20 de 21 processos da Colorado têm `veiculo_id`, e os 16 veículos têm
 * `motorista_id`). O MIC faz essa derivação desde o início; o MDF-e nasceu sem ela.
 *
 * A rotina SUGERE — nunca sobrescreve o que o operador já preencheu (o frontend só aplica onde
 * está vazio). E quando as notas discordam entre si (dois veículos, duas transportadoras), ela
 * devolve `divergencia` em vez de escolher uma: manifesto é um caminhão, e duas placas na mesma
 * viagem é erro de seleção, não caso de uso.
 */
export async function sugestaoMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const ids: string[] = Array.isArray((req.body as any)?.nfe_ids) ? (req.body as any).nfe_ids : [];
    if (!ids.length) { res.status(400).json({ success: false, message: 'Selecione as NF-es primeiro.' }); return; }

    const rows = (await db.query(`
      SELECT DISTINCT p.veiculo_id, p.transportadora_id, p.aduana_despacho, p.aduana_saida,
             v.motorista_id, v.proprietario_rntrc,
             m.nome AS motorista_nome, m.cpf AS motorista_cpf
        FROM nfes_saida n
        JOIN processos p ON p.id = n.processo_id
        LEFT JOIN veiculos v ON v.id = p.veiculo_id
        LEFT JOIN motoristas m ON m.id = v.motorista_id
       WHERE n.id = ANY($1::uuid[])`, [ids])).rows;

    const distintos = (k: string) => [...new Set(rows.map((r: any) => r[k]).filter(Boolean))];
    const veiculos = distintos('veiculo_id');
    const transps = distintos('transportadora_id');
    const divergencia: string[] = [];
    if (veiculos.length > 1) divergencia.push('As notas escolhidas estão em processos com VEÍCULOS diferentes — um MDF-e é um caminhão. Separe em manifestos distintos.');
    if (transps.length > 1) divergencia.push('As notas escolhidas têm TRANSPORTADORAS diferentes.');

    // Produto predominante: a descrição do item de MAIOR PESO entre as notas. O XML pede "o que
    // predomina na carga", e peso é o critério que a legislação usa — não valor, não quantidade.
    const pred = (await db.query(`
      SELECT i.descricao, SUM(i.peso_liquido) AS peso
        FROM nfes_saida n
        JOIN itens_processo i ON i.processo_id = n.processo_id
       WHERE n.id = ANY($1::uuid[]) AND i.descricao IS NOT NULL
       GROUP BY i.descricao ORDER BY SUM(i.peso_liquido) DESC NULLS LAST LIMIT 1`, [ids])).rows[0];

    const primeiro: any = rows[0] || {};
    const condutores = rows
      .filter((r: any) => r.motorista_nome)
      .map((r: any) => ({ motorista_id: r.motorista_id, nome: r.motorista_nome, cpf: r.motorista_cpf }))
      // dedup por motorista: várias notas do mesmo caminhão trazem o mesmo condutor
      .filter((c: any, i: number, arr: any[]) => arr.findIndex((x) => x.motorista_id === c.motorista_id) === i);

    res.json({ success: true, data: {
      veiculo_id: veiculos.length === 1 ? veiculos[0] : null,
      transportadora_id: transps.length === 1 ? transps[0] : null,
      rntrc: primeiro.proprietario_rntrc || null,
      produto_predominante: pred?.descricao || null,
      condutores,
      // As alfândegas do processo dizem de onde sai e por onde cruza — a UF vem daí quando dá.
      aduana_despacho: primeiro.aduana_despacho || null,
      aduana_saida: primeiro.aduana_saida || null,
      divergencia,
    } });
  } catch (e) { next(e); }
}

/** GET /api/mdfe/:id */
export async function getMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = (await db.query(`
      SELECT m.*, t.nome AS transportadora_nome, v.placa, ci.nome AS municipio_carga_cidade
        FROM mdfe m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN veiculos v ON v.id = m.veiculo_id
        LEFT JOIN public.cidades ci ON ci.id = m.municipio_carga_id
       WHERE m.id = $1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    const condutores = (await db.query(
      `SELECT id, motorista_id, nome, cpf FROM mdfe_condutores WHERE mdfe_id = $1 ORDER BY criado_em`, [id])).rows;
    const documentos = (await db.query(
      `SELECT d.*, ci.nome AS municipio_descarga_cidade
         FROM mdfe_documentos d
         LEFT JOIN public.cidades ci ON ci.id = d.municipio_descarga_id
        WHERE d.mdfe_id = $1 ORDER BY d.criado_em`, [id])).rows;
    const eventos = (await db.query(
      `SELECT evento, sequencia, protocolo, codigo_status, justificativa, data_evento
         FROM mdfe_eventos WHERE mdfe_id = $1 ORDER BY data_evento DESC`, [id])).rows;
    res.json({ success: true, data: { ...m, condutores, documentos, eventos } });
  } catch (e) { next(e); }
}

/** POST /api/mdfe — cria RASCUNHO com condutores e documentos. */
export async function createMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const b = req.body as Record<string, any>;
    const r = await db.transaction(async (c) => {
      // Número: da sequência fiscal, ou informado (o operador pode retomar numeração do legado).
      let numero = Number(b.numero) || 0;
      let serie = Number(b.serie) || 1;
      if (!numero) {
        const n = (await c.query(
          `SELECT serie, proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='MDFE' ORDER BY serie LIMIT 1`)).rows[0];
        numero = Number(n?.proximo_numero || 1);
        serie = Number(n?.serie ?? serie);
      }
      // `serie` entra sempre (resolvida acima); as demais, só se vieram.
      const rec = recortar(b, COLS.filter((k) => k !== 'serie'));
      const cols = ['numero', 'serie', ...rec.cols];
      const vals = [numero, serie, ...rec.vals];
      const ph = cols.map((_, i) => `$${i + 1}`).join(',');
      const ins = await c.query(
        `INSERT INTO mdfe (${cols.join(',')}) VALUES (${ph}) RETURNING *`, vals);
      const mdfeId = ins.rows[0].id;

      for (const cond of (Array.isArray(b.condutores) ? b.condutores : [])) {
        if (!String(cond.nome || '').trim()) continue;
        await c.query(
          `INSERT INTO mdfe_condutores (mdfe_id, motorista_id, nome, cpf) VALUES ($1,$2,$3,$4)`,
          [mdfeId, norm(cond.motorista_id), cond.nome, norm(cond.cpf)]);
      }
      for (const d of (Array.isArray(b.documentos) ? b.documentos : [])) {
        if (!String(d.chave || '').trim()) continue;
        await c.query(
          `INSERT INTO mdfe_documentos (mdfe_id, tipo, chave, nfe_saida_id, valor, peso, municipio_descarga_id, municipio_descarga_nome)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [mdfeId, d.tipo || 'NFE', String(d.chave).replace(/\D/g, ''), norm(d.nfe_saida_id),
           norm(d.valor), norm(d.peso), norm(d.municipio_descarga_id), norm(d.municipio_descarga_nome)]);
      }
      // Contador avança só depois de gravar, e nunca retrocede (mesma regra do MIC).
      await c.query(
        `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
          WHERE tipo_documento_codigo='MDFE' AND proximo_numero <= $2`, [numero + 1, numero]);
      return ins.rows[0];
    });
    res.status(201).json({ success: true, data: r });
  } catch (e: any) {
    if (e?.code === '23505') { res.status(409).json({ success: false, error: 'NUMERO_DUPLICADO', message: 'Já existe MDF-e com esta série e número. Ajuste a numeração em Configurações → Transporte.' }); return; }
    next(e);
  }
}

/** PUT /api/mdfe/:id — só RASCUNHO ou REJEITADO. Documento transmitido não se edita. */
export async function updateMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    const cur = (await db.query(`SELECT status FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!cur) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    if (!['RASCUNHO', 'REJEITADO'].includes(cur.status)) {
      res.status(409).json({ success: false, error: 'MDFE_TRANSMITIDO', message: `MDF-e com status ${cur.status} não pode ser alterado. Cancele-o e emita outro.` });
      return;
    }
    await db.transaction(async (c) => {
      const rec = recortar(b, COLS);
      if (rec.cols.length) {
        const sets = rec.cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE mdfe SET ${sets}, atualizado_em = now() WHERE id = $${rec.cols.length + 1}`,
          [...rec.vals, id]);
      }
      if (Array.isArray(b.condutores)) {
        await c.query(`DELETE FROM mdfe_condutores WHERE mdfe_id=$1`, [id]);
        for (const cond of b.condutores) {
          if (!String(cond.nome || '').trim()) continue;
          await c.query(`INSERT INTO mdfe_condutores (mdfe_id, motorista_id, nome, cpf) VALUES ($1,$2,$3,$4)`,
            [id, norm(cond.motorista_id), cond.nome, norm(cond.cpf)]);
        }
      }
      if (Array.isArray(b.documentos)) {
        await c.query(`DELETE FROM mdfe_documentos WHERE mdfe_id=$1`, [id]);
        for (const d of b.documentos) {
          if (!String(d.chave || '').trim()) continue;
          await c.query(
            `INSERT INTO mdfe_documentos (mdfe_id, tipo, chave, nfe_saida_id, valor, peso, municipio_descarga_id, municipio_descarga_nome)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [id, d.tipo || 'NFE', String(d.chave).replace(/\D/g, ''), norm(d.nfe_saida_id),
             norm(d.valor), norm(d.peso), norm(d.municipio_descarga_id), norm(d.municipio_descarga_nome)]);
        }
      }
    });
    res.json({ success: true, message: 'MDF-e atualizado.' });
  } catch (e) { next(e); }
}

/** DELETE /api/mdfe/:id — só RASCUNHO. */
export async function deleteMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const cur = (await db.query(`SELECT status FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!cur) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    if (cur.status !== 'RASCUNHO') {
      res.status(409).json({ success: false, message: `Só rascunho pode ser excluído (este está ${cur.status}).` }); return;
    }
    await db.query(`DELETE FROM mdfe WHERE id=$1`, [id]);   // filhas caem por ON DELETE CASCADE
    res.json({ success: true, message: 'MDF-e excluído.' });
  } catch (e) { next(e); }
}

/** Monta o input do builder a partir do banco. Usado pela emissão e pela prévia. */
async function montarInput(db: any, id: string): Promise<MdfeInput> {
  const m = (await db.query(`SELECT * FROM mdfe WHERE id=$1`, [id])).rows[0];
  if (!m) throw new Error('NOT_FOUND');
  const ce = (await db.query(`
    SELECT ce.razao_social, ce.nome_fantasia, ce.cnpj, ce.inscricao_estadual, ce.endereco, ce.numero,
           ce.bairro, ce.cep, ce.uf, ce.telefone, ce.ambiente,
           ci.nome AS cidade_nome, ci.codigo_ibge AS cidade_ibge
      FROM config_emitente ce
      LEFT JOIN public.cidades ci ON ci.id = ce.cidade_id
     WHERE ce.singleton = true LIMIT 1`)).rows[0] || {};
  // `tara`, `tipo_rodado` e `tipo_carroceria` são campos próprios do cadastro — na primeira
  // versão eu li `capacidade` como tara, que é OUTRA coisa (capacidade de carga × peso vazio).
  const v = (await db.query(`
    SELECT placa, uf, tara, renavam, tipo, tipo_rodado, tipo_carroceria,
           proprietario_nome, proprietario_cpf_cnpj, proprietario_ie,
           proprietario_rntrc, proprietario_tipo, proprietario_uf
      FROM veiculos WHERE id=$1`, [m.veiculo_id])).rows[0] || {};
  const condutores = (await db.query(
    `SELECT nome, cpf FROM mdfe_condutores WHERE mdfe_id=$1 ORDER BY criado_em`, [id])).rows;
  const documentos = (await db.query(`
    SELECT d.tipo, d.chave, d.valor, d.peso, d.municipio_descarga_nome,
           ci.codigo_ibge AS municipio_descarga_ibge
      FROM mdfe_documentos d
      LEFT JOIN public.cidades ci ON ci.id = d.municipio_descarga_id
     WHERE d.mdfe_id=$1 ORDER BY d.criado_em`, [id])).rows;
  const mcarga = (await db.query(
    `SELECT nome, codigo_ibge FROM public.cidades WHERE id=$1`, [m.municipio_carga_id])).rows[0] || {};

  return {
    cab: {
      serie: Number(m.serie), numero: Number(m.numero),
      tipo_emitente: Number(m.tipo_emitente) === 1 ? 1 : 2,
      uf_inicio: m.uf_inicio, uf_fim: m.uf_fim,
      municipio_carga_ibge: mcarga.codigo_ibge ? String(mcarga.codigo_ibge) : null,
      municipio_carga_nome: m.municipio_carga_nome || mcarga.nome || null,
      produto_predominante: m.produto_predominante,
      valor_carga: Number(m.valor_carga || 0), peso_carga: Number(m.peso_carga || 0),
      unidade_peso: Number(m.unidade_peso) === 2 ? 2 : 1,
      rntrc: m.rntrc, data_emissao: m.data_emissao, data_inicio_viagem: m.data_inicio_viagem,
      observacoes: m.observacoes,
    },
    emitente: {
      razao_social: ce.razao_social || '', nome_fantasia: ce.nome_fantasia, cnpj: ce.cnpj || '',
      inscricao_estadual: ce.inscricao_estadual, endereco: ce.endereco, numero: ce.numero,
      bairro: ce.bairro, cidade_nome: ce.cidade_nome, cidade_ibge: ce.cidade_ibge ? String(ce.cidade_ibge) : null,
      cep: ce.cep, uf: ce.uf, telefone: ce.telefone,
    },
    veiculo: {
      placa: v.placa || '', uf: v.uf,
      // A conversão tonelada→quilo mora no builder (`taraKg`), perto da regra do XML.
      tara: v.tara != null ? Number(v.tara) : null,
      renavam: v.renavam,
      tipo_rodado: v.tipo_rodado != null ? Number(v.tipo_rodado) : null,
      tipo_carroceria: v.tipo_carroceria != null ? Number(v.tipo_carroceria) : null,
      proprietario_nome: v.proprietario_nome, proprietario_doc: v.proprietario_cpf_cnpj,
      proprietario_ie: v.proprietario_ie, proprietario_rntrc: v.proprietario_rntrc,
      proprietario_tipo: v.proprietario_tipo, proprietario_uf: v.proprietario_uf,
    },
    condutores, documentos,
    ambiente: (ce.ambiente === 1 || ce.ambiente === '1' ? 'producao' : 'homologacao'),
  };
}

/** GET /api/mdfe/:id/previa — payload que SERIA transmitido, sem transmitir, + pendências. */
export async function previaMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = await montarInput(req.db!, req.params.id);
    const erros = validarMdfe(input);
    res.json({ success: true, data: { pendencias: erros, payload: buildMdfePayload(input) } });
  } catch (e: any) {
    if (e?.message === 'NOT_FOUND') { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    next(e);
  }
}

/** POST /api/mdfe/:id/emitir */
export async function emitirMdfeCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const cur = (await db.query(`SELECT status, chave FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!cur) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    // 🔴 A trava de "já tem chave" era cega ao STATUS e travou a retransmissão de um REJEITADO
    // (07/08/2026). A ACBr devolve chave mesmo quando a SEFAZ recusa — mas documento rejeitado
    // NÃO existe na SEFAZ, e reemitir é o caminho normal: o operador corrige o dado e transmite
    // de novo. Só bloqueia quem de fato está lá: autorizado, encerrado ou cancelado.
    if (cur.chave && ['AUTORIZADO', 'ENCERRADO', 'CANCELADO'].includes(cur.status)) {
      res.status(409).json({ success: false, error: 'MDFE_JA_TRANSMITIDO', message: `Este MDF-e já está na SEFAZ com a chave ${cur.chave} (${cur.status}). Use Consultar para sincronizar — não retransmita.` });
      return;
    }
    if (!['RASCUNHO', 'REJEITADO'].includes(cur.status)) {
      res.status(409).json({ success: false, message: `MDF-e com status ${cur.status} não pode ser transmitido.` }); return;
    }
    // Retransmissão de rejeitado começa limpa: a chave anterior morreu com a rejeição, e o
    // `cMDF` aleatório do payload gera outra. Deixar a antiga confundiria a conferência.
    if (cur.status === 'REJEITADO') {
      await db.query(`UPDATE mdfe SET chave=NULL, protocolo=NULL, codigo_status=NULL WHERE id=$1`, [id]);
    }

    const input = await montarInput(db, id);
    const pend = validarMdfe(input);
    if (pend.length) {
      res.status(400).json({ success: false, error: 'PENDENCIAS', message: 'O MDF-e não está pronto para transmitir.', data: { pendencias: pend } });
      return;
    }
    const payload = buildMdfePayload(input);
    const amb = input.ambiente as Ambiente;

    // Reserva atômica: PROCESSANDO antes de sair. Duplo-clique cai no UPDATE condicional.
    const rsv = await db.query(
      `UPDATE mdfe SET status='PROCESSANDO', payload_enviado=$1, ambiente=$2, atualizado_em=now()
        WHERE id=$3 AND status IN ('RASCUNHO','REJEITADO') RETURNING id`,
      [JSON.stringify(payload), amb, id]);
    if (!rsv.rows.length) {
      res.status(409).json({ success: false, error: 'EMISSAO_EM_ANDAMENTO', message: 'Este MDF-e já está sendo transmitido. Use Consultar para ver a situação.' });
      return;
    }

    let acbrId = ''; let codigo = 0; let motivo = ''; let chave = ''; let protocolo = ''; let bruto: any = null;
    try {
      // Habilita o MDF-e para este CNPJ na ACBr antes de transmitir. É idempotente e barato;
      // sem isso a 1ª emissão de cada empresa morre com `ConfigMdfeNotFound`. Mesmo padrão já
      // usado na distribuição de NF-e (`configurarDistribuicao`), pelo mesmo motivo.
      try { await acbrConfigurarMdfe(amb, String(input.emitente.cnpj || '').replace(/\D/g, '')); }
      catch { /* já configurada, ou a conta recusa reconfigurar — segue e deixa a emissão falar */ }
      const reg = await acbrEmitir(amb, payload);
      acbrId = String(reg?.id || '');
      if (acbrId) await db.query(`UPDATE mdfe SET resposta=$1 WHERE id=$2`, [JSON.stringify(reg), id]);
      for (let i = 0; i < 6 && acbrId; i++) {
        const cons = await acbrConsultar(amb, acbrId);
        bruto = cons;
        const au = cons?.autorizacao || {};
        codigo = Number(au.codigo_status || 0);
        motivo = au.motivo_status || '';
        chave = au.chave_acesso || '';
        protocolo = au.protocolo || au.numero_protocolo || '';
        if (codigo) break;
        await sleep(1500);
      }
    } catch (e: any) {
      motivo = e instanceof AcbrError ? e.message : (e?.message || 'Erro ao transmitir à ACBr.');
    }

    if (!codigo && !acbrId) {
      // Nada saiu → devolve ao rascunho para não travar a reemissão (anti-órfão).
      await db.query(`UPDATE mdfe SET status='RASCUNHO', atualizado_em=now() WHERE id=$1`, [id]);
      res.status(502).json({ success: false, error: 'FALHA_TRANSMISSAO', message: motivo || 'Falha ao transmitir à ACBr — nada foi enviado. Tente novamente.' });
      return;
    }
    const autorizado = codigo === 100;
    const status = autorizado ? 'AUTORIZADO' : (codigo ? 'REJEITADO' : 'PROCESSANDO');
    await db.query(
      `UPDATE mdfe SET status=$1, chave=$2, protocolo=$3, codigo_status=$4, motivo_rejeicao=$5,
              resposta=COALESCE($6, resposta), data_emissao=COALESCE(data_emissao, now()), atualizado_em=now()
        WHERE id=$7`,
      [status, chave || null, protocolo || null, codigo || null, motivo || null,
       bruto ? JSON.stringify(bruto) : null, id]);

    res.json({ success: autorizado, data: { status, codigo_status: codigo, chave, protocolo, motivo }, message: autorizado ? 'MDF-e autorizado.' : (motivo || 'Aguardando retorno da SEFAZ.') });
  } catch (e: any) {
    if (e?.message === 'NOT_FOUND') { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    next(e);
  }
}

/** POST /api/mdfe/:id/consultar — sincroniza o status a partir do Portal. */
export async function consultarMdfeCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = (await db.query(`SELECT ambiente, resposta FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    const acbrId = String(m.resposta?.id || '');
    if (!acbrId) { res.status(409).json({ success: false, message: 'Este MDF-e não foi transmitido — não há o que consultar.' }); return; }
    const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
    const cons = await acbrConsultar(amb, acbrId);
    const au = cons?.autorizacao || {};
    const codigo = Number(au.codigo_status || 0);
    // A LIÇÃO DE 05/08/2026 (NF-e): `autorizacao.codigo_status` CONGELA no valor da autorização.
    // Ler só ele fez notas canceladas voltarem a AUTORIZADA. O status raiz manda; o código é
    // desempate quando o raiz não vem.
    const situacao = String(cons?.status || '').trim().toLowerCase();
    let status: string | null = null;
    if (situacao === 'cancelado') status = 'CANCELADO';
    else if (situacao === 'encerrado') status = 'ENCERRADO';
    else if (situacao === 'rejeitado') status = 'REJEITADO';
    else if (codigo === 100) status = 'AUTORIZADO';
    else if (codigo) status = 'REJEITADO';
    if (status) {
      await db.query(
        `UPDATE mdfe SET status=$1, codigo_status=$2, motivo_rejeicao=$3, chave=COALESCE($4, chave),
                resposta=$5, atualizado_em=now() WHERE id=$6`,
        [status, codigo || null, au.motivo_status || null, au.chave_acesso || null, JSON.stringify(cons), id]);
    }
    res.json({ success: true, data: { status, codigo_status: codigo, motivo: au.motivo_status || '' } });
  } catch (e) { next(e); }
}

/** POST /api/mdfe/:id/cancelar */
export async function cancelarMdfeCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const just = String((req.body as any)?.justificativa || '').trim();
    if (just.length < 15) { res.status(400).json({ success: false, message: 'A justificativa do cancelamento precisa de no mínimo 15 caracteres (exigência da SEFAZ).' }); return; }
    const m = (await db.query(`SELECT status, ambiente, resposta FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    if (m.status !== 'AUTORIZADO') { res.status(409).json({ success: false, message: `Só MDF-e AUTORIZADO pode ser cancelado (este está ${m.status}).` }); return; }
    const acbrId = String(m.resposta?.id || '');
    const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
    const r = await acbrCancelar(amb, acbrId, just);
    await db.transaction(async (c) => {
      await c.query(`UPDATE mdfe SET status='CANCELADO', atualizado_em=now() WHERE id=$1`, [id]);
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, justificativa, protocolo, codigo_status, resposta)
         VALUES ($1,'CANCELAMENTO',$2,$3,$4,$5)`,
        [id, just, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r)]);
    });
    res.json({ success: true, message: 'MDF-e cancelado.' });
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(502).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

/** Erro de regra de negócio com o status HTTP que a tela deve receber. */
class ErroMdfe extends Error {
  /** `sefazAceitou`: o evento JÁ vale na SEFAZ; o que falhou foi só o registro aqui. Muda o que se faz depois. */
  constructor(public http: number, msg: string, public sefazAceitou = false) { super(msg); }
}

/**
 * Grava no banco DEPOIS de a SEFAZ já ter aceitado um evento (encerramento, condutor, documento).
 * É o ponto frágil dessas rotinas: a SEFAZ não tem "desfazer", então uma falha de banco logo depois (o pool
 * compartilhado já saturou em produção) deixaria os dois lados divergentes. Por isso: (1) tenta 3 vezes com
 * pausa — a transação anterior foi desfeita, repetir é seguro; (2) se ainda falhar, registra o órfão no log do
 * servidor e devolve uma mensagem que diz o que aconteceu e MANDA NÃO REPETIR o evento.
 */
async function gravarAposSefaz<T>(rotulo: string, ctx: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
  let ultimo: any;
  for (let i = 1; i <= 3; i++) {
    try { return await fn(); } catch (e) { ultimo = e; if (i < 3) await sleep(300 * i); }
  }
  console.error('[MDFE-EVENTO-ORFAO]', rotulo, JSON.stringify(ctx), ultimo?.message);
  throw new ErroMdfe(500, `A SEFAZ ACEITOU o evento (${rotulo}), mas o sistema não conseguiu gravá-lo aqui. NÃO repita a operação: use "Consultar" para sincronizar a situação e avise o suporte.`, true);
}

/** A SEFAZ já tem o manifesto como ENCERRADO? (uma tentativa anterior pode ter encerrado lá e falhado ao gravar aqui). */
async function jaEncerradoNaSefaz(amb: Ambiente, acbrId: string): Promise<boolean> {
  try {
    const cons: any = await acbrConsultar(amb, acbrId);
    return String(cons?.status || '').trim().toLowerCase() === 'encerrado';
  } catch { return false; }
}

/**
 * Encerra o MDF-e na SEFAZ e grava o evento. Compartilhado entre "Encerrar" e "Trocar veículo".
 *  ⚠️ Encerramento não é cosmético: MDF-e autorizado e NÃO encerrado fica pendente na SEFAZ e
 *  impede o próximo manifesto do emitente. É o tropeço clássico do modelo 58. */
async function encerrarNaSefaz(db: any, id: string, municipioIdRaw: unknown): Promise<void> {
  const m = (await db.query(`SELECT status, ambiente, resposta, uf_fim FROM mdfe WHERE id=$1`, [id])).rows[0];
  if (!m) throw new ErroMdfe(404, 'MDF-e não encontrado.');
  if (m.status !== 'AUTORIZADO') throw new ErroMdfe(409, `Só MDF-e AUTORIZADO pode ser encerrado (este está ${m.status}).`);
  const municipioId = norm(municipioIdRaw);
  const cid = municipioId
    ? (await db.query(`SELECT codigo_ibge, uf FROM public.cidades WHERE id=$1`, [municipioId])).rows[0]
    : null;
  if (!cid?.codigo_ibge) throw new ErroMdfe(400, 'Informe o município onde a viagem foi encerrada (o evento exige o código IBGE).');
  const acbrId = String(m.resposta?.id || '');
  const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
  // Nomes exatos do DTO `TMdfePedidoEncerramento`. Chutei `municipio` e a ACBr devolveu
  // `InvalidJsonProperty` (07/08/2026) — é `codigo_municipio`, e a data do encerramento é
  // obrigatória. Conferido no MeuDFe, que encerra MDF-e em produção.
  let r: any;
  try {
    r = await acbrEncerrar(amb, acbrId, {
      codigo_municipio: String(cid.codigo_ibge),
      uf: cid.uf || m.uf_fim,
      data_encerramento: new Date().toISOString().slice(0, 10),
    });
  } catch (e) {
    // Se a SEFAZ JÁ encerrou (tentativa anterior que só falhou ao gravar aqui), a consulta confirma e a gente
    // sincroniza em vez de recusar: o manifesto está mesmo encerrado, só o banco não sabia.
    if (e instanceof AcbrError && await jaEncerradoNaSefaz(amb, acbrId)) r = { reconciliado: true, aviso: e.message };
    else throw e;
  }
  await gravarAposSefaz('encerramento', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
    await c.query(
      `UPDATE mdfe SET status='ENCERRADO', encerrado_em=now(), encerrado_municipio_id=$1, atualizado_em=now() WHERE id=$2`,
      [municipioId, id]);
    await c.query(
      `INSERT INTO mdfe_eventos (mdfe_id, evento, protocolo, codigo_status, resposta)
       VALUES ($1,'ENCERRAMENTO',$2,$3,$4)`,
      [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r)]);
  }));
}

/** Converte erro de negócio / ACBr em resposta HTTP; o resto segue para o errorHandler. */
function responderErro(e: any, res: Response, next: NextFunction): void {
  if (e instanceof ErroMdfe) { res.status(e.http).json({ success: false, message: e.message }); return; }
  if (e instanceof AcbrError) { res.status(502).json({ success: false, message: e.message }); return; }
  next(e);
}

/** POST /api/mdfe/:id/encerrar */
export async function encerrarMdfeCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await encerrarNaSefaz(req.db!, req.params.id, (req.body as any)?.municipio_id);
    res.json({ success: true, message: 'MDF-e encerrado.' });
  } catch (e) { responderErro(e, res, next); }
}

/** Carrega o MDF-e e exige que esteja AUTORIZADO (evento só existe para documento vivo na SEFAZ). */
async function mdfeVivo(db: any, id: string): Promise<{ m: any; acbrId: string; amb: Ambiente }> {
  const m = (await db.query(
    `SELECT id, status, ambiente, resposta, tipo_emitente, municipio_carga_id, municipio_carga_nome
       FROM mdfe WHERE id=$1`, [id])).rows[0];
  if (!m) throw new ErroMdfe(404, 'MDF-e não encontrado.');
  if (m.status !== 'AUTORIZADO') throw new ErroMdfe(409, `Só MDF-e AUTORIZADO aceita este evento (este está ${m.status}).`);
  const acbrId = String(m.resposta?.id || '');
  if (!acbrId) throw new ErroMdfe(409, 'Este MDF-e não tem registro na ACBr — consulte a situação antes.');
  return { m, acbrId, amb: (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente };
}

/** cStat de evento aceito pela SEFAZ: 135 (registrado e vinculado) e 136 (registrado, sem vinculação). */
function eventoRecusado(r: any): string | null {
  const cod = Number(r?.codigo_status ?? r?.cStat ?? 0);
  if (cod && cod !== 135 && cod !== 136) return `A SEFAZ recusou o evento (${cod}): ${r?.motivo_status || r?.motivo || r?.xMotivo || 'sem motivo informado'}.`;
  return null;
}

/** POST /api/mdfe/:id/condutor — INCLUSÃO DE CONDUTOR (evento 110114): o motorista trocou na viagem.
 *  Sem isto a única saída seria encerrar o manifesto e emitir outro. Aceita o motorista do
 *  cadastro (`motorista_id`) ou nome+CPF digitados. */
export async function incluirCondutorCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    let nome = String(b.nome || '').trim(); let cpf = String(b.cpf || '').replace(/\D/g, '');
    const motoristaId = norm(b.motorista_id);
    if (motoristaId) {
      const mo = (await db.query(`SELECT nome, cpf FROM motoristas WHERE id=$1`, [motoristaId])).rows[0];
      if (!mo) throw new ErroMdfe(404, 'Motorista não encontrado.');
      nome = String(mo.nome || '').trim(); cpf = String(mo.cpf || '').replace(/\D/g, '');
    }
    if (nome.length < 2) throw new ErroMdfe(400, 'Informe o nome do condutor.');
    // Mesma pré-checagem da emissão: CPF com dígito verificador — não transmitir o que a SEFAZ recusa.
    if (!cpfValido(cpf)) throw new ErroMdfe(400, 'CPF do condutor inválido.');
    const { acbrId, amb } = await mdfeVivo(db, id);
    const ja = (await db.query(
      `SELECT 1 FROM mdfe_condutores WHERE mdfe_id=$1 AND regexp_replace(COALESCE(cpf,''), '\\D', '', 'g') = $2`, [id, cpf])).rows.length;
    if (ja) throw new ErroMdfe(409, 'Este condutor já consta no manifesto.');

    const r: any = await acbrIncluirCondutor(amb, acbrId, { cpf_condutor: cpf, nome_condutor: nome });
    const recusa = eventoRecusado(r);
    if (recusa) throw new ErroMdfe(422, recusa);
    await gravarAposSefaz('inclusão de condutor', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
      await c.query(`INSERT INTO mdfe_condutores (mdfe_id, motorista_id, nome, cpf) VALUES ($1,$2,$3,$4)`, [id, motoristaId, nome, cpf]);
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, sequencia, protocolo, codigo_status, resposta)
         VALUES ($1,'INCLUSAO_CONDUTOR',(SELECT COALESCE(MAX(sequencia),0)+1 FROM mdfe_eventos WHERE mdfe_id=$1 AND evento='INCLUSAO_CONDUTOR'),$2,$3,$4)`,
        [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r)]);
    }));
    res.json({ success: true, message: `Condutor ${nome} incluído no manifesto.` });
  } catch (e) { responderErro(e, res, next); }
}

/** POST /api/mdfe/:id/incluir-documento — INCLUSÃO DE DF-e (evento 110115): acrescenta NF-e a um
 *  manifesto já autorizado (o caminhão passou noutro cliente e pegou mais carga). O município de
 *  carregamento vem do próprio manifesto. */
export async function incluirDocumentoCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    const brutas: string[] = Array.isArray(b.chaves) ? b.chaves : [b.chave];
    const chaves = [...new Set(brutas.map((c) => String(c ?? '').replace(/\D/g, '')).filter(Boolean))];
    if (!chaves.length) throw new ErroMdfe(400, 'Informe ao menos uma chave de acesso.');
    const ruins = chaves.filter((c) => !chaveValida(c));
    if (ruins.length) throw new ErroMdfe(400, `Chave inválida (44 dígitos com dígito verificador): ${ruins.join(', ')}`);

    const { m, acbrId, amb } = await mdfeVivo(db, id);
    const cid = m.municipio_carga_id
      ? (await db.query(`SELECT nome, codigo_ibge FROM public.cidades WHERE id=$1`, [m.municipio_carga_id])).rows[0] : null;
    const ibge = cid?.codigo_ibge ? String(cid.codigo_ibge) : '';
    const nomeMun = String(m.municipio_carga_nome || cid?.nome || '');
    if (!ibge || !nomeMun) throw new ErroMdfe(409, 'O manifesto não tem município de carregamento definido — não é possível incluir documento.');

    const dup = (await db.query(`SELECT chave FROM mdfe_documentos WHERE mdfe_id=$1 AND chave = ANY($2::text[])`, [id, chaves])).rows;
    if (dup.length) throw new ErroMdfe(409, `Já consta no manifesto: ${dup.map((d: any) => d.chave).join(', ')}`);
    // Nota manifestada em OUTRO MDF-e vivo é erro de operação (a SEFAZ também recusaria).
    const outro = (await db.query(
      `SELECT d.chave, m2.serie, m2.numero FROM mdfe_documentos d JOIN mdfe m2 ON m2.id = d.mdfe_id
        WHERE d.chave = ANY($1::text[]) AND d.mdfe_id <> $2 AND m2.status IN ('AUTORIZADO','PROCESSANDO')`, [chaves, id])).rows;
    if (outro.length) throw new ErroMdfe(409, `Nota já está em outro MDF-e ativo: ${outro.map((o: any) => `${o.chave} (MDF-e ${o.serie}/${o.numero})`).join('; ')}`);

    const tipo = Number(m.tipo_emitente) === 1 ? 'CTE' : 'NFE';
    // ⚠️ STRING nos dois campos de município: a ACBr recusa número aqui ("Invalid string JSON value").
    const r: any = await acbrIncluirDfe(amb, acbrId, {
      codigo_municipio_carrega: ibge, municipio_carrega: nomeMun, documentos: chaves.map((chave) => ({ chave })),
    });
    const recusa = eventoRecusado(r);
    if (recusa) throw new ErroMdfe(422, recusa);
    await gravarAposSefaz('inclusão de documento', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
      for (const chave of chaves) {
        // Se a nota é nossa, guarda o vínculo; se é de terceiro, fica só a chave.
        const nf = (await c.query(`SELECT id FROM nfes_saida WHERE chave_acesso = $1 LIMIT 1`, [chave])).rows[0];
        await c.query(
          `INSERT INTO mdfe_documentos (mdfe_id, tipo, chave, nfe_saida_id) VALUES ($1,$2,$3,$4)`,
          [id, tipo, chave, nf?.id ?? null]);
      }
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, sequencia, protocolo, codigo_status, resposta)
         VALUES ($1,'INCLUSAO_DFE',(SELECT COALESCE(MAX(sequencia),0)+1 FROM mdfe_eventos WHERE mdfe_id=$1 AND evento='INCLUSAO_DFE'),$2,$3,$4)`,
        [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r)]);
    }));
    res.json({ success: true, message: `${chaves.length} documento(s) incluído(s) no manifesto.` });
  } catch (e) { responderErro(e, res, next); }
}

/** POST /api/mdfe/:id/trocar-veiculo — o caminhão quebrou e outro assume a carga.
 *  ⚠️ NÃO existe evento de troca de veículo no MDF-e (sondado pelo MeuDFe em 12/09/2026: 19
 *  endpoints da ACBr, o enum oficial do ACBr Delphi e o layout da SEFAZ). O caminho correto é
 *  ENCERRAR o manifesto atual e EMITIR outro com o veículo novo — fazemos os dois passos guiados.
 *  Devolve o RASCUNHO novo (não transmite): quem opera confere e transmite. */
export async function trocarVeiculoCtrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    const veiculoId = norm(b.veiculo_id);
    if (!veiculoId) throw new ErroMdfe(400, 'Escolha o veículo que assume a carga.');
    const v = (await db.query(`SELECT id, placa FROM veiculos WHERE id=$1`, [veiculoId])).rows[0];
    if (!v) throw new ErroMdfe(404, 'Veículo não encontrado.');
    const orig = (await db.query(`SELECT * FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!orig) throw new ErroMdfe(404, 'MDF-e não encontrado.');
    if (orig.status !== 'AUTORIZADO') throw new ErroMdfe(409, `Só MDF-e AUTORIZADO pode ter o veículo trocado (este está ${orig.status}).`);
    if (String(orig.veiculo_id) === String(veiculoId)) throw new ErroMdfe(400, 'Este já é o veículo do manifesto.');

    // ORDEM (corrigida em 26/11/2026): primeiro o que se DESFAZ — o rascunho novo, que é só uma linha no banco —,
    // depois o que NÃO se desfaz — encerrar o manifesto na SEFAZ. Antes era o contrário: se a criação do rascunho
    // falhasse depois do encerramento, o manifesto antigo ficava encerrado e sem substituto.
    // 1) rascunho novo com TUDO do anterior, só o veículo muda — é a mesma carga noutro caminhão.
    const novo = await db.transaction(async (c: any) => {
      const n = (await c.query(
        `SELECT serie, proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='MDFE' ORDER BY serie LIMIT 1`)).rows[0];
      const numero = Number(n?.proximo_numero || 1); const serie = Number(n?.serie ?? orig.serie);
      const ins = (await c.query(
        `INSERT INTO mdfe (serie, numero, tipo_emitente, uf_inicio, uf_fim, municipio_carga_id, municipio_carga_nome,
                           transportadora_id, veiculo_id, rntrc, produto_predominante, valor_carga, peso_carga,
                           unidade_peso, observacoes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [serie, numero, orig.tipo_emitente, orig.uf_inicio, orig.uf_fim, orig.municipio_carga_id, orig.municipio_carga_nome,
         orig.transportadora_id, veiculoId, orig.rntrc, orig.produto_predominante, orig.valor_carga, orig.peso_carga,
         orig.unidade_peso, orig.observacoes])).rows[0];
      await c.query(`INSERT INTO mdfe_condutores (mdfe_id, motorista_id, nome, cpf)
                     SELECT $1, motorista_id, nome, cpf FROM mdfe_condutores WHERE mdfe_id=$2`, [ins.id, id]);
      await c.query(`INSERT INTO mdfe_documentos (mdfe_id, tipo, chave, nfe_saida_id, valor, peso, municipio_descarga_id, municipio_descarga_nome)
                     SELECT $1, tipo, chave, nfe_saida_id, valor, peso, municipio_descarga_id, municipio_descarga_nome
                       FROM mdfe_documentos WHERE mdfe_id=$2`, [ins.id, id]);
      await c.query(`UPDATE numeracao_fiscal SET proximo_numero=$1, atualizado_em=now()
                      WHERE tipo_documento_codigo='MDFE' AND proximo_numero <= $2`, [numero + 1, numero]);
      return ins;
    });

    // 2) a viagem daquele caminhão terminou de fato ali → encerra na SEFAZ (pede o município do ponto).
    try {
      await encerrarNaSefaz(db, id, b.municipio_id);
    } catch (e) {
      if (e instanceof ErroMdfe && e.sefazAceitou) {
        // O manifesto antigo JÁ está encerrado na SEFAZ — o rascunho novo é a continuação e fica.
        throw new ErroMdfe(500, `${e.message} O rascunho novo (${novo.serie}/${novo.numero}) foi mantido.`, true);
      }
      // O encerramento não aconteceu: o rascunho não serve a ninguém. Descarta e devolve o número, se ninguém o tomou.
      try {
        await db.query(`DELETE FROM mdfe WHERE id = $1 AND status = 'RASCUNHO'`, [novo.id]);
        await db.query(`UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
                         WHERE tipo_documento_codigo='MDFE' AND proximo_numero = $2`, [novo.numero, Number(novo.numero) + 1]);
      } catch (limpeza: any) { console.error('[MDFE-TROCA-VEICULO] falha ao descartar o rascunho', novo.id, limpeza?.message); }
      throw e;
    }
    res.status(201).json({ success: true, data: novo, message: `MDF-e ${orig.serie}/${orig.numero} encerrado. Rascunho ${novo.serie}/${novo.numero} criado com o veículo ${v.placa} — confira e transmita.` });
  } catch (e) { responderErro(e, res, next); }
}

/** GET /api/mdfe/:id/xml — XML do MDF-e (o autorizado, com protocolo). Só existe depois de transmitido. */
export async function xmlMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const m = (await req.db!.query(`SELECT ambiente, resposta, numero, xml FROM mdfe WHERE id=$1`, [req.params.id])).rows[0];
    if (!m) { res.status(404).json({ success: false, message: 'MDF-e não encontrado.' }); return; }
    // Cópia local (quando houver) vale mais que ir à ACBr: é o que foi preservado como emitido.
    let xml: string | null = m.xml ? String(m.xml) : null;
    if (!xml) {
      if (!m.resposta?.id) { res.status(409).json({ success: false, message: 'MDF-e ainda não transmitido — não há XML.' }); return; }
      const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
      xml = await acbrXml(amb, String(m.resposta.id));
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="mdfe-${m.numero}.xml"`);
    res.send(xml);
  } catch (e) { responderErro(e, res, next); }
}

/** POST /api/mdfe/:id/email — envia DAMDFE (PDF) + XML com o SMTP do tenant (Configurações → E-mail).
 *  O envio fica no histórico de e-mails (`emails_enviados`, sem vínculo de NF-e). */
export async function emailMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const b = req.body as Record<string, any>;
    const to = String(b.to || '').trim();
    if (!/.+@.+\..+/.test(to)) throw new ErroMdfe(400, 'Informe um e-mail de destinatário válido.');
    const cfg = (await db.query(`SELECT * FROM config_email WHERE singleton = true LIMIT 1`)).rows[0];
    if (!cfg?.smtp_host || !cfg?.smtp_remetente) throw new ErroMdfe(400, 'Configure o e-mail (SMTP) em Configurações antes de enviar.');
    const m = (await db.query(
      `SELECT m.numero, m.serie, m.chave, m.status, m.ambiente, m.resposta, m.xml, m.uf_inicio, m.uf_fim, v.placa
         FROM mdfe m LEFT JOIN veiculos v ON v.id = m.veiculo_id WHERE m.id=$1`, [id])).rows[0];
    if (!m) throw new ErroMdfe(404, 'MDF-e não encontrado.');
    if (!['AUTORIZADO', 'ENCERRADO'].includes(m.status)) throw new ErroMdfe(409, `Só MDF-e autorizado ou encerrado vai por e-mail (este está ${m.status}).`);
    const acbrId = String(m.resposta?.id || '');
    const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
    const anexos: { filename: string; content: Buffer | string; contentType?: string }[] = [];
    if (acbrId) { try { anexos.push({ filename: `MDFe-${m.numero}.pdf`, content: await acbrPdf(amb, acbrId), contentType: 'application/pdf' }); } catch { /* DAMDFE pode faltar */ } }
    try {
      const xml = m.xml ? String(m.xml) : (acbrId ? await acbrXml(amb, acbrId) : '');
      if (xml) anexos.push({ filename: `MDFe-${m.numero}.xml`, content: Buffer.from(xml, 'utf-8'), contentType: 'application/xml' });
    } catch { /* idem */ }
    if (!anexos.length) throw new ErroMdfe(409, 'MDF-e ainda não tem PDF/XML disponíveis na ACBr.');

    const assunto = `MDF-e nº ${m.numero}${m.chave ? ` · ${m.chave}` : ''}`;
    const extra = String(b.mensagem || '').trim();
    const corpo = extra || `Segue em anexo o MDF-e nº ${m.serie}/${m.numero} (DAMDFE em PDF e XML).\nPercurso: ${m.uf_inicio} → ${m.uf_fim}${m.placa ? ` · Veículo ${m.placa}` : ''}${m.chave ? `\nChave de acesso: ${m.chave}` : ''}`;
    const nomes = anexos.map((a) => a.filename);
    try {
      const info: any = await enviarEmail(cfg, { to, subject: assunto, text: corpo, attachments: anexos });
      await db.query(`INSERT INTO emails_enviados (destinatario, assunto, corpo, anexos, message_id, status) VALUES ($1,$2,$3,$4,$5,'ENVIADO')`,
        [to, assunto, corpo, JSON.stringify(nomes), info?.messageId || null]);
    } catch (sendErr: any) {
      await db.query(`INSERT INTO emails_enviados (destinatario, assunto, corpo, anexos, status, erro) VALUES ($1,$2,$3,$4,'ERRO',$5)`,
        [to, assunto, corpo, JSON.stringify(nomes), erroAmigavel(sendErr)]).catch(() => {});
      throw new ErroMdfe(502, erroAmigavel(sendErr));
    }
    res.json({ success: true, message: `MDF-e enviado para ${to}.` });
  } catch (e) { responderErro(e, res, next); }
}

/** GET /api/mdfe/:id/pdf — DAMDFE. */
export async function pdfMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = (await db.query(`SELECT ambiente, resposta, numero FROM mdfe WHERE id=$1`, [id])).rows[0];
    if (!m?.resposta?.id) { res.status(409).json({ success: false, message: 'MDF-e ainda não transmitido — não há DAMDFE.' }); return; }
    const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
    const pdf = await acbrPdf(amb, String(m.resposta.id));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="damdfe-${m.numero}.pdf"`);
    res.send(pdf);
  } catch (e: any) {
    if (e instanceof AcbrError) { res.status(502).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
