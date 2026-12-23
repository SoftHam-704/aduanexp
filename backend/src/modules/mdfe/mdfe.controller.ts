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
import { ufsDoPercurso } from "./mdfe-percurso";
import {
  emitirMdfe as acbrEmitir, consultarMdfe as acbrConsultar, cancelarMdfe as acbrCancelar,
  encerrarMdfe as acbrEncerrar, getMdfeXml as acbrXml, incluirCondutorMdfe as acbrIncluirCondutor, incluirDfeMdfe as acbrIncluirDfe, getMdfePdf as acbrPdf, configurarMdfeEmpresa as acbrConfigurarMdfe, AcbrError, Ambiente,
} from '../../services/acbr.service';
import { buildMdfePayload, MdfeInput, MdfePayloadError, normalizarCiot } from './mdfe-payload';
import { enviar as enviarEmail, erroAmigavel } from '../email/email.service';
import { validarMdfe, cpfValido, chaveValida } from './mdfe.validator';
import { autorDe, type Autor } from '../../shared/utils/autor';
import { vereditoEvento, descreve, type Veredito } from '../../shared/utils/veredito-evento';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const COLS = [
  'serie', 'tipo_emitente', 'uf_inicio', 'uf_fim', 'municipio_carga_id', 'municipio_carga_nome',
  'transportadora_id', 'veiculo_id', 'rntrc', 'produto_predominante', 'valor_carga', 'peso_carga', 'peso_informado',
  'unidade_peso', 'data_emissao', 'data_inicio_viagem', 'observacoes',
  // 27/11/2026 — dados REAIS que antes eram inventados (db/mdfe_dados_reais_2026-11-27.sql).
  'municipio_descarga_id', 'seg_resp', 'seg_resp_doc', 'seg_nome', 'seg_cnpj', 'seg_apolice', 'seg_averbacoes',
  'contratante_nome', 'contratante_doc', 'ciot', 'ciot_doc',
  'tipo_carga', 'ncm_predominante', 'cep_carrega', 'cep_descarrega',
  // 11/12/2026 — infPag (NT 2025.001, rejeição 302): pagamento do frete (db/mdfe_pagamento_2026-12-11.sql).
  'pag_doc', 'pag_nome', 'pag_valor_contrato', 'pag_valor_frete', 'pag_ind', 'pag_banco', 'pag_agencia', 'pag_cnpj_ipef', 'pag_pix',
  // 15/12/2026 — UFs intermediárias do percurso (infPercurso, rejeição 663): db/mdfe_ufs_percurso_2026-12-15.sql.
  'ufs_percurso',
];
const norm = (v: any) => (v === '' ? null : v);

/** Normaliza no SERVIDOR (defesa em profundidade — a tela também limpa): documentos só com dígitos,
 *  CIOT com a trava do MeuDFe (12 dígitos, sem a verificação depois da barra), averbações sem vazios
 *  (lista vazia vira NULL — o banco recusa array vazio). Só mexe nas chaves que vieram no corpo. */
function sanear(b: Record<string, any>): Record<string, any> {
  const o = { ...b };
  const tem = (k: string) => Object.prototype.hasOwnProperty.call(o, k);
  for (const k of ['seg_resp_doc', 'seg_cnpj', 'contratante_doc', 'ciot_doc', 'pag_doc', 'pag_banco', 'pag_cnpj_ipef']) if (tem(k)) o[k] = String(o[k] ?? '').replace(/\D/g, '') || null;
  if (tem('ciot')) o.ciot = normalizarCiot(o.ciot) || null;
  if (tem('pag_ind')) o.pag_ind = o.pag_ind === '' || o.pag_ind == null ? null : Number(o.pag_ind) === 1 ? 1 : Number(o.pag_ind) === 0 ? 0 : null;
  for (const k of ['pag_nome', 'pag_agencia', 'pag_pix']) if (tem(k)) o[k] = String(o[k] ?? '').trim() || null;
  for (const k of ['pag_valor_contrato', 'pag_valor_frete']) if (tem(k)) o[k] = o[k] === '' || o[k] == null ? null : Number(o[k]);
  if (tem('seg_resp')) o.seg_resp = [1, 2].includes(Number(o.seg_resp)) ? Number(o.seg_resp) : null;
  for (const k of ['seg_nome', 'seg_apolice', 'contratante_nome']) if (tem(k)) o[k] = String(o[k] ?? '').trim() || null;
  if (tem('seg_averbacoes')) {
    const lista = (Array.isArray(o.seg_averbacoes) ? o.seg_averbacoes : String(o.seg_averbacoes ?? '').split(/[\n;,]+/))
      .map((a: any) => String(a ?? '').trim()).filter(Boolean);
    o.seg_averbacoes = lista.length ? lista : null;
  }
  // 07/12/2026 — peso real da carga digitado pelo operador (kg); vazio = soma das notas (nota de vasilhame dobrava o peso).
  if (tem('peso_informado')) o.peso_informado = Number(o.peso_informado) > 0 ? Number(o.peso_informado) : null;
  if (tem('municipio_descarga_id')) o.municipio_descarga_id = Number(o.municipio_descarga_id) || null;
  for (const k of ['ncm_predominante', 'cep_carrega', 'cep_descarrega']) if (tem(k)) o[k] = String(o[k] ?? '').replace(/\D/g, '') || null;
  if (tem('tipo_carga')) o.tipo_carga = /^\d{1,2}$/.test(String(o.tipo_carga ?? '')) ? String(o.tipo_carga).padStart(2, '0') : null;
  return o;
}

/** Reboques do manifesto (até 3, na ordem informada). Nunca o próprio veículo de tração. */
async function salvarReboques(c: any, mdfeId: string, reboques: any, tracaoId: any): Promise<void> {
  if (!Array.isArray(reboques)) return;
  await c.query(`DELETE FROM mdfe_reboques WHERE mdfe_id=$1`, [mdfeId]);
  const ids = [...new Set(reboques.map((r: any) => String(r?.veiculo_id ?? r ?? '')).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x) && x !== String(tracaoId || '')))];
  if (ids.length > 3) throw Object.assign(new Error('O MDF-e aceita no máximo 3 reboques.'), { status: 400 });
  for (let i = 0; i < ids.length; i++) {
    await c.query(`INSERT INTO mdfe_reboques (mdfe_id, veiculo_id, ordem) VALUES ($1,$2,$3)`, [mdfeId, ids[i], i + 1]);
  }
}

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
             (SELECT COUNT(*)::int FROM mdfe_documentos d WHERE d.mdfe_id = m.id) AS documentos,
             -- 27/11 (benchmark SimplesCTe): o encerramento em lote pré-preenche o município de DESCARGA de cada
             -- manifesto; a coluna Seguro e o alerta de "não encerrado há N dias" leem daqui.
             m.municipio_descarga_id, cd.nome AS municipio_descarga_nome, cd.uf AS municipio_descarga_uf,
             (m.seg_apolice IS NOT NULL) AS tem_seguro,
             (CURRENT_DATE - m.data_emissao::date) AS dias_emitido
        FROM mdfe m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN veiculos v ON v.id = m.veiculo_id
        LEFT JOIN public.cidades cd ON cd.id = m.municipio_descarga_id
       WHERE m.ativo
       ORDER BY m.criado_em DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/mdfe/proximo-numero */
/** Sugestão (NÃO grava) das UFs intermediárias entre início e fim: caminho mais curto pela vizinhança. O operador confirma na tela. */
export async function percursoSugeridoMdfe(req: Request, res: Response): Promise<void> {
  const ini = String(req.query.ini || "").toUpperCase(); const fim = String(req.query.fim || "").toUpperCase();
  res.json({ success: true, data: { ufs: ufsDoPercurso(ini, fim).join(",") } });
}

export async function proximoNumeroMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const n = (await req.db!.query(
      `SELECT serie, proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo = 'MDFE' ORDER BY serie LIMIT 1`)).rows[0];
    res.json({ success: true, data: { serie: n?.serie ?? 1, proximo: n?.proximo_numero ?? 1 } });
  } catch (e) { next(e); }
}

// Colunas das notas que o MDF-e manifesta — UMA definição para a lista e para a busca por chave (27/11), para a nota
// "bipada" chegar com exatamente os mesmos dados (peso do XML, CEPs, NCM) da nota ticada na lista.
// qCarga é PESO BRUTO (revisão 27/11: somava o líquido da exportação com o bruto da compra).
//
// PESO DA NF-e DE EXPORTAÇÃO = o que a PRÓPRIA NOTA AUTORIZADA declara (soma de transp.vol[].pesoB do payload
// transmitido — snapshot fiscal, nunca muda depois de emitido). Decidido em 27/11 com dados reais:
//   · itens_processo.peso_bruto (fonte anterior) estava vazio em 100% das notas → o MDF-e de exportação nunca tinha peso;
//   · processo_volumes.peso_bruto está preenchido, mas foi EDITADO DEPOIS da nota autorizada em 3 notas da Cosmos
//     (18097/18098 trocaram peso entre si; 18157 caiu 41 kg) — usá-lo faria o MDF-e declarar peso diferente da NF-e
//     que ele manifesta. A nota de compra já seguia esta regra (pesoB do XML dela).
const PESO_NFE_EXPORTACAO = (alias: string) =>
  `(SELECT SUM((v->>'pesoB')::numeric) FROM jsonb_array_elements(COALESCE(${alias}.payload->'infNFe'->'transp'->'vol', '[]'::jsonb)) v)`;
/** Peso bruto da nota de COMPRA: soma de <vol><pesoB> do XML importado (XML ruim → NULL, nunca erro). */
const PESO_NFE_ENTRADA = (alias: string) =>
  `(SELECT SUM(x::text::numeric) FROM unnest(xpath('//*[local-name()="vol"]/*[local-name()="pesoB"]/text()',
      CASE WHEN xml_is_well_formed_document(${alias}.xml_conteudo) THEN ${alias}.xml_conteudo::xml END)) AS x)`;
const COLS_EXPORTACAO = `n.id, n.numero, n.chave_acesso, p.total_nota AS valor, c.razao_social AS cliente, 'EXPORTACAO' AS origem,
             ${PESO_NFE_EXPORTACAO('n')} AS peso,
             NULL::text AS modalidade_frete, NULL::text AS cep_emit, NULL::text AS cep_dest, NULL::text AS ncm
        FROM nfes_saida n
        JOIN processos p ON p.id = n.processo_id
        LEFT JOIN clientes c ON c.id = p.cliente_id`;
const COLS_ENTRADA = `ne.id, ne.numero, ne.chave AS chave_acesso, ne.valor_total AS valor, ne.emitente_nome AS cliente, 'ENTRADA' AS origem,
             ne.modalidade_frete,
             (SELECT SUM(x::text::numeric) FROM unnest(xpath('//*[local-name()="vol"]/*[local-name()="pesoB"]/text()', x.doc)) AS x) AS peso,
             (xpath('//*[local-name()="enderEmit"]/*[local-name()="CEP"]/text()', x.doc))[1]::text AS cep_emit,
             (xpath('//*[local-name()="enderDest"]/*[local-name()="CEP"]/text()', x.doc))[1]::text AS cep_dest,
             (xpath('//*[local-name()="det"][1]/*[local-name()="prod"]/*[local-name()="NCM"]/text()', x.doc))[1]::text AS ncm
        FROM notas_entrada ne
        CROSS JOIN LATERAL (SELECT CASE WHEN xml_is_well_formed_document(ne.xml_conteudo) THEN ne.xml_conteudo::xml END AS doc) x`;
/** Manifesto ATIVO (não cancelado/rejeitado) que já leva a chave — exceto o próprio rascunho em edição ($2). */
const emMdfe = (col: string) => `(SELECT m.serie || '/' || m.numero FROM mdfe_documentos d JOIN mdfe m ON m.id = d.mdfe_id
            WHERE d.chave = ${col} AND m.ativo AND m.status NOT IN ('CANCELADO','REJEITADO')
              AND ($2::uuid IS NULL OR d.mdfe_id <> $2::uuid) LIMIT 1)`;

/** DV da chave de acesso (módulo 11, pesos 2..9 da direita para a esquerda; resto 0 ou 1 → DV 0). */
export function chaveDvOk(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0, peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(chave[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return (r < 2 ? 0 : 11 - r) === Number(chave[43]);
}

const FRETE_POR_CONTA: Record<string, string> = { '0': 'do fornecedor (remetente)', '2': 'de terceiros', '3': 'do fornecedor, em veículo próprio', '9': 'de ninguém (sem frete)' };

/**
 * POST /api/mdfe/localizar-chaves { chaves: string[] | texto, mdfe_id? } — digitar ou BIPAR (leitor de código de barras
 * do DANFE) as chaves das notas da carga (27/11, benchmark SimplesCTe). Só LOCALIZA no que o AduanExp já tem e diz,
 * nota a nota, se pode entrar e por que não. NÃO importa nada: nota de compra que ainda não está no sistema vai por
 * Compras (que cria a conta a pagar à vista do operador) — o MDF-e não dispara efeito financeiro escondido.
 * Mesmas regras da lista (exportação AUTORIZADA; compra com frete do destinatário 1/4; fora de MDF-e ativo), sem o
 * recorte de 90 dias — quem bipa a chave já sabe qual nota quer.
 */
export async function localizarChavesMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body as Record<string, any>;
    const mdfeId = norm(b.mdfe_id) || null;
    const brutas: string[] = Array.isArray(b.chaves) ? b.chaves.map(String) : String(b.chaves || '').split(/[\n,;]+/);
    const chaves = [...new Set(brutas.map((c) => c.replace(/\D/g, '')).filter(Boolean))].slice(0, 100);
    const out: any[] = [];
    const validas: string[] = [];
    for (const c of chaves) {
      if (c.length !== 44) out.push({ chave: c, situacao: 'invalida', motivo: `A chave tem ${c.length} dígitos — são 44.` });
      else if (!chaveDvOk(c)) out.push({ chave: c, situacao: 'invalida', motivo: 'O dígito verificador não confere — confira a digitação ou a leitura.' });
      else if (c.slice(20, 22) !== '55') out.push({ chave: c, situacao: 'invalida', motivo: c.slice(20, 22) === '57' ? 'É um CT-e (modelo 57), não uma NF-e.' : `Não é NF-e (modelo ${c.slice(20, 22)}).` });
      else validas.push(c);
    }
    if (validas.length) {
      const db = req.db!;
      const exp = (await db.query(
        `SELECT n.status, n.tipo, ${emMdfe('n.chave_acesso')} AS em_mdfe, ${COLS_EXPORTACAO}
          WHERE n.chave_acesso = ANY($1)`, [validas, mdfeId])).rows;
      const ent = (await db.query(
        `SELECT ${emMdfe('ne.chave')} AS em_mdfe, ${COLS_ENTRADA}
          WHERE ne.chave = ANY($1) AND ne.ativo IS NOT FALSE`, [validas, mdfeId])).rows;
      for (const c of validas) {
        const e = exp.find((r: any) => r.chave_acesso === c);
        const n = ent.find((r: any) => r.chave_acesso === c);
        if (e) {
          const { status, tipo, em_mdfe, ...doc } = e;
          if (tipo !== 'EXPORTACAO') out.push({ chave: c, situacao: 'bloqueada', motivo: `É uma NF-e de ${tipo === 'ENTRADA_DEV' ? 'entrada (devolução)' : String(tipo).toLowerCase()}, não de exportação.` });
          else if (status === 'DEVOLVIDA') out.push({ chave: c, situacao: 'bloqueada', motivo: `A NF-e ${doc.numero} foi devolvida (tem entrada de devolução). Use a NF-e de saída nova.` });
          else if (status !== 'AUTORIZADA') out.push({ chave: c, situacao: 'bloqueada', motivo: `A NF-e ${doc.numero} ainda não está autorizada (situação: ${status}).` });
          else if (em_mdfe) out.push({ chave: c, situacao: 'bloqueada', motivo: `A NF-e ${doc.numero} já está no MDF-e ${em_mdfe}.` });
          else out.push({ chave: c, situacao: 'disponivel', doc });
        } else if (n) {
          const { em_mdfe, ...doc } = n;
          const mf = String(n.modalidade_frete ?? '');
          if (!['1', '4'].includes(mf)) out.push({ chave: c, situacao: 'bloqueada', motivo: `Nota ${doc.numero}: frete por conta ${FRETE_POR_CONTA[mf] || `não informado (modFrete ${mf || 'vazio'})`} — não é carga que a empresa transporta.` });
          else if (em_mdfe) out.push({ chave: c, situacao: 'bloqueada', motivo: `A nota ${doc.numero} já está no MDF-e ${em_mdfe}.` });
          else out.push({ chave: c, situacao: 'disponivel', doc });
        } else {
          out.push({ chave: c, situacao: 'nao_importada', motivo: 'Ainda não está no AduanExp. Se é nota de compra, importe em Compras pela chave e volte.' });
        }
      }
    }
    res.json({ success: true, data: out });
  } catch (e) { next(e); }
}

/** GET /api/mdfe/nfes-disponiveis[?mdfe_id=] — NF-es de exportação AUTORIZADAS.
 *  Mesma regra do MIC: nota já manifestada em OUTRO MDF-e não aparece; as do próprio, sim. */
export async function nfesDisponiveisMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mdfeId = String(req.query.mdfe_id || '') || null;
    const rows = (await req.db!.query(`
      SELECT ${COLS_EXPORTACAO}
       WHERE n.tipo = 'EXPORTACAO' AND n.status = 'AUTORIZADA' AND n.chave_acesso IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM mdfe_documentos d JOIN mdfe m ON m.id = d.mdfe_id
            WHERE d.chave = n.chave_acesso AND m.ativo AND m.status NOT IN ('CANCELADO','REJEITADO')
              AND ($1::uuid IS NULL OR d.mdfe_id <> $1::uuid))
       ORDER BY n.numero DESC`, [mdfeId])).rows;
    // 27/11/2026 — NF-e de COMPRA (entrada): é o trecho fornecedor → exportadora (ex.: MDF-e 149 da Aquidaban,
    // SP → Ponta Porã, nota do fornecedor). Carga própria (tpEmit 2) manifesta NF-e de terceiro de que a empresa é
    // dona. Peso = soma de <vol><pesoB> do XML importado (dado da própria nota, não estimativa); sem <vol>, fica vazio.
    // Revisão 27/11: SÓ frete por conta do DESTINATÁRIO (modFrete 1 = contratado pelo destinatário; 4 = transporte
    // próprio do destinatário). Nota com frete do fornecedor (0/3), de terceiro (2) ou sem frete (9) NÃO é carga
    // que a empresa transporta — manifestá-la como "carga própria" afirmaria fato falso. XML conferido linha a linha
    // (xml_is_well_formed_document): uma nota com XML ruim não apaga a lista inteira.
    const entradas = (await req.db!.query(`
      SELECT ${COLS_ENTRADA}
       WHERE ne.ativo IS NOT FALSE AND length(ne.chave) = 44 AND ne.xml_conteudo IS NOT NULL
         AND ne.modalidade_frete IN ('1','4')
         AND ne.data_emissao >= CURRENT_DATE - 90
         AND NOT EXISTS (
           SELECT 1 FROM mdfe_documentos d JOIN mdfe m ON m.id = d.mdfe_id
            WHERE d.chave = ne.chave AND m.ativo AND m.status NOT IN ('CANCELADO','REJEITADO')
              AND ($1::uuid IS NULL OR d.mdfe_id <> $1::uuid))
       ORDER BY ne.data_emissao DESC, ne.numero DESC`, [mdfeId])).rows;
    res.json({ success: true, data: [...rows, ...entradas] });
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
        LEFT JOIN veiculos_com_dono v ON v.id = p.veiculo_id   -- dono resolvido pelo cadastro de proprietários (27/11)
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
      // Revisão 27/11: o RNTRC do infANTT é do EMITENTE — o do proprietário do veículo não serve aqui.
      rntrc: null,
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
      SELECT m.*, t.nome AS transportadora_nome, v.placa, ci.nome AS municipio_carga_cidade,
             cd.nome AS municipio_descarga_cidade, cd.uf AS municipio_descarga_uf
        FROM mdfe m
        LEFT JOIN transportadoras t ON t.id = m.transportadora_id
        LEFT JOIN veiculos v ON v.id = m.veiculo_id
        LEFT JOIN public.cidades ci ON ci.id = m.municipio_carga_id
        LEFT JOIN public.cidades cd ON cd.id = m.municipio_descarga_id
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
      `SELECT e.evento, e.sequencia, e.protocolo, e.codigo_status, e.justificativa, e.data_evento,
              -- snapshot do nome (sobrevive à exclusão do usuário); sem ele, o nome atual do cadastro
              COALESCE(e.usuario_nome, NULLIF(trim(concat_ws(' ', u.nome, u.sobrenome)), '')) AS usuario_nome
         FROM mdfe_eventos e LEFT JOIN usuarios u ON u.id = e.usuario_id
        WHERE e.mdfe_id = $1 ORDER BY e.data_evento DESC`, [id])).rows;
    const reboques = (await db.query(
      `SELECT r.veiculo_id, r.ordem, v.placa FROM mdfe_reboques r JOIN veiculos v ON v.id = r.veiculo_id
        WHERE r.mdfe_id = $1 ORDER BY r.ordem`, [id])).rows;
    res.json({ success: true, data: { ...m, condutores, documentos, eventos, reboques } });
  } catch (e) { next(e); }
}

/** POST /api/mdfe — cria RASCUNHO com condutores e documentos. */
export async function createMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const b = sanear(req.body as Record<string, any>);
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
      await salvarReboques(c, mdfeId, b.reboques, ins.rows[0].veiculo_id);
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
    const db = req.db!; const { id } = req.params; const b = sanear(req.body as Record<string, any>);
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
      if (Array.isArray(b.reboques)) {
        const tr = (await c.query(`SELECT veiculo_id FROM mdfe WHERE id=$1`, [id])).rows[0]?.veiculo_id;
        await salvarReboques(c, id, b.reboques, tr);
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
  // 27/11/2026: tara e capacidade nas colunas com a UNIDADE no nome (`tara`/`capacidade` legadas misturam
  // t e kg — a "conversão por palpite" saiu). Reboques vêm de mdfe_reboques, com os mesmos dados do cadastro.
  const COLS_VEIC = `placa, uf, tara_kg, capacidade_kg, renavam, tipo, tipo_rodado, tipo_carroceria,
           proprietario_nome, proprietario_cpf_cnpj, proprietario_ie,
           proprietario_rntrc, proprietario_tipo, proprietario_uf`;
  const v = (await db.query(`SELECT ${COLS_VEIC} FROM veiculos_com_dono WHERE id=$1`, [m.veiculo_id])).rows[0] || {};   // dono pelo cadastro próprio (27/11)
  const rebs = (await db.query(`SELECT ${COLS_VEIC.split(',').map((x) => `v.${x.trim()}`).join(', ')}
      FROM mdfe_reboques r JOIN veiculos_com_dono v ON v.id = r.veiculo_id WHERE r.mdfe_id=$1 ORDER BY r.ordem`, [id])).rows;
  const mdesc = (await db.query(
    `SELECT nome, codigo_ibge, uf FROM public.cidades WHERE id=$1`, [m.municipio_descarga_id])).rows[0] || {};
  const veic = (x: any) => ({
    placa: x.placa || '', uf: x.uf, renavam: x.renavam,
    tara_kg: x.tara_kg != null ? Number(x.tara_kg) : null,
    capacidade_kg: x.capacidade_kg != null ? Number(x.capacidade_kg) : null,
    tipo_rodado: x.tipo_rodado ?? null, tipo_carroceria: x.tipo_carroceria ?? null,
    proprietario_nome: x.proprietario_nome, proprietario_doc: x.proprietario_cpf_cnpj,
    proprietario_ie: x.proprietario_ie, proprietario_rntrc: x.proprietario_rntrc,
    proprietario_tipo: x.proprietario_tipo, proprietario_uf: x.proprietario_uf,
  });
  const condutores = (await db.query(
    `SELECT nome, cpf FROM mdfe_condutores WHERE mdfe_id=$1 ORDER BY criado_em`, [id])).rows;
  // 27/11: o peso de cada documento é RELIDO DA NOTA aqui (Conferência e emissão passam por esta função) — o servidor
  // não confia no peso que a tela gravou no rascunho. Só sem nota localizável cai no gravado (e o validador barra se 0).
  const documentos = (await db.query(`
    SELECT d.tipo, d.chave, d.valor,
           COALESCE(
             (SELECT ${PESO_NFE_EXPORTACAO('n')} FROM nfes_saida n WHERE n.chave_acesso = d.chave AND n.status = 'AUTORIZADA' LIMIT 1),
             (SELECT ${PESO_NFE_ENTRADA('ne')} FROM notas_entrada ne WHERE ne.chave = d.chave AND ne.ativo IS NOT FALSE LIMIT 1),
             d.peso) AS peso,
           d.municipio_descarga_nome,
           ci.codigo_ibge AS municipio_descarga_ibge
      FROM mdfe_documentos d
      LEFT JOIN public.cidades ci ON ci.id = d.municipio_descarga_id
     WHERE d.mdfe_id=$1 ORDER BY d.criado_em`, [id])).rows;
  // Peso total = soma dos documentos (a mesma fonte); sem documentos, fica o gravado (o validador exige > 0).
  const pesoDocs = documentos.reduce((a: number, d: any) => a + (Number(d.peso) || 0), 0);
  const mcarga = (await db.query(
    `SELECT nome, codigo_ibge, uf FROM public.cidades WHERE id=$1`, [m.municipio_carga_id])).rows[0] || {};

  return {
    cab: {
      serie: Number(m.serie), numero: Number(m.numero),
      tipo_emitente: Number(m.tipo_emitente) === 1 ? 1 : 2,
      uf_inicio: m.uf_inicio, uf_fim: m.uf_fim, ufs_percurso: m.ufs_percurso || null,
      municipio_carga_ibge: mcarga.codigo_ibge ? String(mcarga.codigo_ibge) : null,
      municipio_carga_nome: m.municipio_carga_nome || mcarga.nome || null,
      municipio_descarga_ibge: mdesc.codigo_ibge ? String(mdesc.codigo_ibge) : null,
      municipio_descarga_nome: mdesc.nome || null,
      municipio_carga_uf: mcarga.uf || null, municipio_descarga_uf: mdesc.uf || null,
      produto_predominante: m.produto_predominante,
      tipo_carga: m.tipo_carga, ncm_predominante: m.ncm_predominante, cep_carrega: m.cep_carrega, cep_descarrega: m.cep_descarrega,
      valor_carga: Number(m.valor_carga || 0), peso_carga: Number(m.peso_informado) > 0 ? Number(m.peso_informado) : documentos.length ? Number(pesoDocs.toFixed(4)) : Number(m.peso_carga || 0),
      unidade_peso: Number(m.unidade_peso) === 2 ? 2 : 1,
      rntrc: m.rntrc, data_emissao: m.data_emissao, data_inicio_viagem: m.data_inicio_viagem,
      observacoes: m.observacoes,
      seguro: m.seg_resp ? {
        resp: Number(m.seg_resp) === 2 ? 2 : 1, resp_doc: m.seg_resp_doc,
        seguradora_nome: m.seg_nome, seguradora_cnpj: m.seg_cnpj, apolice: m.seg_apolice, averbacoes: m.seg_averbacoes || [],
      } : null,
      contratante: m.contratante_doc ? { nome: m.contratante_nome, doc: m.contratante_doc } : null,
      ciot: m.ciot || m.ciot_doc ? { numero: m.ciot, doc: m.ciot_doc } : null,
      pagamento: m.pag_doc || m.pag_valor_frete || m.pag_valor_contrato || m.pag_pix || m.pag_banco || m.pag_cnpj_ipef ? {
        doc: m.pag_doc, nome: m.pag_nome, valor_contrato: m.pag_valor_contrato, valor_frete: m.pag_valor_frete,
        ind: m.pag_ind === 0 || m.pag_ind === 1 ? m.pag_ind : null, banco: m.pag_banco, agencia: m.pag_agencia, cnpj_ipef: m.pag_cnpj_ipef, pix: m.pag_pix,
      } : null,
    },
    emitente: {
      razao_social: ce.razao_social || '', nome_fantasia: ce.nome_fantasia, cnpj: ce.cnpj || '',
      inscricao_estadual: ce.inscricao_estadual, endereco: ce.endereco, numero: ce.numero,
      bairro: ce.bairro, cidade_nome: ce.cidade_nome, cidade_ibge: ce.cidade_ibge ? String(ce.cidade_ibge) : null,
      cep: ce.cep, uf: ce.uf, telefone: ce.telefone,
    },
    veiculo: veic(v),
    reboques: rebs.map(veic),
    condutores, documentos,
    ambiente: (ce.ambiente === 1 || ce.ambiente === '1' ? 'producao' : 'homologacao'),
  };
}

/** GET /api/mdfe/:id/previa — payload que SERIA transmitido, sem transmitir, + pendências. */
export async function previaMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = await montarInput(req.db!, req.params.id);
    const erros = validarMdfe(input);
    // Com pendência não há payload: o builder RECUSA dado faltante (27/11/2026) em vez de inventar.
    let payload: any = null;
    if (!erros.length) {
      try { payload = buildMdfePayload(input); }
      catch (e) { if (e instanceof MdfePayloadError) erros.push({ campo: 'payload', mensagem: e.message }); else throw e; }
    }
    // Avisa, não bloqueia: a NF-e devolvida segue autorizada na SEFAZ.
    const avisos = (await req.db!.query(
      `SELECT DISTINCT n.numero FROM mdfe_documentos d JOIN nfes_saida n ON n.chave_acesso = d.chave
        WHERE d.mdfe_id = $1 AND n.status = 'DEVOLVIDA'`, [req.params.id])).rows
      .map((r: any) => `A NF-e ${r.numero} foi devolvida (há entrada de devolução). Troque-a pela nota de saída nova antes de transmitir.`);
    res.json({ success: true, data: { pendencias: erros, payload, avisos } });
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
    // Revisão 27/11: a mesma NF-e não pode estar em dois manifestos vivos (A rejeitado → B autorizado → A retransmitido).
    const outro = (await db.query(
      `SELECT d.chave, m2.serie, m2.numero, m2.status FROM mdfe_documentos d JOIN mdfe m2 ON m2.id = d.mdfe_id
        WHERE d.mdfe_id <> $1 AND m2.status IN ('AUTORIZADO','PROCESSANDO')
          AND d.chave IN (SELECT chave FROM mdfe_documentos WHERE mdfe_id = $1)`, [id])).rows;
    for (const o of outro) pend.push({ campo: 'documentos', mensagem: `A NF-e …${String(o.chave).slice(-8)} já está no MDF-e ${o.serie}/${o.numero} (${o.status}). Encerre ou cancele aquele antes.` });
    if (pend.length) {
      res.status(400).json({ success: false, error: 'PENDENCIAS', message: 'O MDF-e não está pronto para transmitir.', data: { pendencias: pend } });
      return;
    }
    let payload: Record<string, unknown>;
    try { payload = buildMdfePayload(input); }
    catch (e) {
      if (e instanceof MdfePayloadError) { res.status(400).json({ success: false, error: 'PENDENCIAS', message: e.message, data: { pendencias: [{ campo: 'payload', mensagem: e.message }] } }); return; }
      throw e;
    }
    const amb = input.ambiente as Ambiente;

    // Reserva atômica: PROCESSANDO antes de sair. Duplo-clique cai no UPDATE condicional.
    // peso_carga gravado = o que vai na SEFAZ (relido das notas em montarInput) — lista e DAMDFE não divergem do enviado.
    const rsv = await db.query(
      `UPDATE mdfe SET status='PROCESSANDO', payload_enviado=$1, ambiente=$2, peso_carga=$4, atualizado_em=now()
        WHERE id=$3 AND status IN ('RASCUNHO','REJEITADO') RETURNING id`,
      [JSON.stringify(payload), amb, id, input.cab.peso_carga]);
    if (!rsv.rows.length) {
      res.status(409).json({ success: false, error: 'EMISSAO_EM_ANDAMENTO', message: 'Este MDF-e já está sendo transmitido. Use Consultar para ver a situação.' });
      return;
    }

    let acbrId = ''; let codigo = 0; let motivo = ''; let chave = ''; let protocolo = ''; let bruto: any = null; let sit = '';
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
        sit = String(cons?.status || '').trim().toLowerCase();
        // `erro`/`rejeitado` da ACBr é TERMINAL (a NF-e já trata desde 19/08): sem este break o loop esperava à toa.
        if (codigo || sit === 'erro' || sit === 'rejeitado') break;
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
    // 01/12/2026: `erro` sem código deixava o MDF-e PROCESSANDO para sempre — sem retransmitir (só RASCUNHO/REJEITADO
    // podem), sem excluir, sem cancelar, e as NF-e dele travadas em qualquer outro manifesto. REJEITADO libera a reemissão.
    const falhaTerminal = !codigo && (sit === 'erro' || sit === 'rejeitado');
    if (falhaTerminal && !motivo) motivo = String(bruto?.autorizacao?.motivo_status || bruto?.motivo || ('ACBr devolveu situação "' + sit + '" sem código'));
    const status = autorizado ? 'AUTORIZADO' : (codigo || falhaTerminal ? 'REJEITADO' : 'PROCESSANDO');
    await db.query(
      `UPDATE mdfe SET status=$1, chave=$2, protocolo=$3, codigo_status=$4, motivo_rejeicao=$5,
              resposta=COALESCE($6, resposta), data_emissao=COALESCE(data_emissao, now()), atualizado_em=now()
        WHERE id=$7`,
      [status, chave || null, protocolo || null, codigo || null, motivo || null,
       bruto ? JSON.stringify(bruto) : null, id]);
    // Histórico (27/11): a emissão não deixava rastro em mdfe_eventos — agora a timeline começa pela autorização
    // (ou pela rejeição), com quem transmitiu. PROCESSANDO não é evento: o resultado vem depois, pela consulta.
    if (codigo || falhaTerminal) {
      const quem = autorDe(req);
      await db.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, justificativa, protocolo, codigo_status, resposta, usuario_id, usuario_nome)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, autorizado ? 'AUTORIZACAO' : 'REJEICAO', autorizado ? null : (motivo || null), protocolo || null, codigo || null,
         bruto ? JSON.stringify(bruto) : null, quem.id, quem.nome]);
    }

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
    const m = (await db.query(`SELECT ambiente, resposta, status AS status_antes FROM mdfe WHERE id=$1`, [id])).rows[0];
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
    else if (situacao === 'rejeitado' || situacao === 'erro') status = 'REJEITADO';
    else if (codigo === 100) status = 'AUTORIZADO';
    else if (codigo) status = 'REJEITADO';
    if (status) {
      await db.query(
        `UPDATE mdfe SET status=$1, codigo_status=$2, motivo_rejeicao=$3, chave=COALESCE($4, chave),
                resposta=$5, atualizado_em=now() WHERE id=$6`,
        [status, codigo || null, au.motivo_status || null, au.chave_acesso || null, JSON.stringify(cons), id]);
      // Só quando o status MUDOU (consultar 10x um manifesto autorizado não pode gerar 10 eventos).
      if (status !== m.status_antes) {
        const quem = autorDe(req);
        await db.query(
          `INSERT INTO mdfe_eventos (mdfe_id, evento, justificativa, codigo_status, resposta, usuario_id, usuario_nome)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [id, `CONSULTA_${status}`, `Situação sincronizada pela consulta: ${m.status_antes} → ${status}.`, codigo || null,
           JSON.stringify(cons), quem.id, quem.nome]);
      }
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
    // 04/12/2026: sem o id da ACBr a chamada ia para `/mdfe//cancelamento` (achado no tenant de demonstração).
    if (!acbrId) { res.status(409).json({ success: false, message: 'Este MDF-e não tem registro na ACBr — não há como cancelá-lo por aqui. Use "Consultar" para ver a situação.' }); return; }
    const amb = (m.ambiente === 'producao' ? 'producao' : 'homologacao') as Ambiente;
    const r = await acbrCancelar(amb, acbrId, just);
    // 01/12/2026 — a ACBr responde 200 mesmo com o evento RECUSADO (defeito visto ao vivo no cancelamento de NF-e da
    // Colorado): sem esta checagem o MDF-e virava CANCELADO aqui e seguia vivo na SEFAZ. Veredito único em
    // veredito-evento.ts; duplicidade (631) e "não sei" são decididos pela consulta.
    let v = vereditoEvento(r);
    if (v.tipo === 'DUPLICADO' || v.tipo === 'INDETERMINADO') {
      if (await sefazJaEstaEm(amb, acbrId, 'cancelado')) v = { tipo: 'OK', codigo: v.codigo };
    }
    if (v.tipo !== 'OK') {
      await registrarRecusa(db, id, 'CANCELAMENTO', v, just, r, autorDe(req));
      const indef = v.tipo !== 'RECUSADO';
      res.status(indef ? 409 : 422).json({ success: false,
        message: indef
          ? `A SEFAZ não confirmou nem recusou o cancelamento (${descreve(v as any)}). O MDF-e foi mantido como está: use "Consultar" para ver a situação real antes de tentar de novo.`
          : `A SEFAZ NÃO cancelou o MDF-e (${descreve(v as any)}). Ele continua AUTORIZADO.`, data: r });
      return;
    }
    await db.transaction(async (c) => {
      await c.query(`UPDATE mdfe SET status='CANCELADO', atualizado_em=now() WHERE id=$1`, [id]);
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, justificativa, protocolo, codigo_status, resposta, usuario_id, usuario_nome)
         VALUES ($1,'CANCELAMENTO',$2,$3,$4,$5,$6,$7)`,
        [id, just, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r), autorDe(req).id, autorDe(req).nome]);
    });
    res.json({ success: true, message: 'MDF-e cancelado.' });
  } catch (e: any) {
    if (e instanceof AcbrError) {
      const rede = e.message.startsWith('[ACBr rede]');
      res.status(502).json({ success: false, message: rede ? `${e.message} O cancelamento PODE ter sido registrado: use "Consultar" antes de repetir.` : e.message });
      return;
    }
    next(e);
  }
}

/** Rastro de um evento que a SEFAZ NÃO aceitou (recusado/indeterminado): sem isso o operador via "não deu" e o histórico
 *  ficava mudo (a NF-e grava sempre; o MDF-e não gravava). Nunca derruba a resposta ao operador. */
async function registrarRecusa(db: any, id: string, evento: string, v: Veredito, just: string | null, r: any, autor: Autor): Promise<void> {
  try {
    const desc = descreve(v as any);
    await db.query(
      `INSERT INTO mdfe_eventos (mdfe_id, evento, justificativa, codigo_status, resposta, usuario_id, usuario_nome)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, `${evento}_${v.tipo === 'RECUSADO' ? 'RECUSADO' : 'INDETERMINADO'}`.slice(0, 40), just ? `${just} — ${desc}` : desc, v.codigo, JSON.stringify(r ?? null), autor.id, autor.nome]);
  } catch (err) { console.error('[mdfe] recusa do evento NÃO gravada em mdfe_eventos:', evento, err); }
}

/** DUPLICADO (631) e INDETERMINADO: quem decide é a CONSULTA (situação atual da raiz), não o palpite.
 *  Devolve true se a SEFAZ já está no estado que o evento pretendia (cancelado/encerrado). */
async function sefazJaEstaEm(amb: Ambiente, acbrId: string, esperado: 'cancelado' | 'encerrado'): Promise<boolean> {
  try {
    const cons: any = await acbrConsultar(amb, acbrId);
    return String(cons?.status || '').trim().toLowerCase() === esperado;
  } catch { return false; }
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
async function encerrarNaSefaz(db: any, id: string, municipioIdRaw: unknown, autor: Autor): Promise<void> {
  const m = (await db.query(`SELECT status, ambiente, resposta, uf_fim FROM mdfe WHERE id=$1`, [id])).rows[0];
  if (!m) throw new ErroMdfe(404, 'MDF-e não encontrado.');
  if (m.status !== 'AUTORIZADO') throw new ErroMdfe(409, `Só MDF-e AUTORIZADO pode ser encerrado (este está ${m.status}).`);
  const municipioId = norm(municipioIdRaw);
  const cid = municipioId
    ? (await db.query(`SELECT codigo_ibge, uf FROM public.cidades WHERE id=$1`, [municipioId])).rows[0]
    : null;
  if (!cid?.codigo_ibge) throw new ErroMdfe(400, 'Informe o município onde a viagem foi encerrada (o evento exige o código IBGE).');
  const acbrId = String(m.resposta?.id || '');
  // 04/12/2026: sem o id da ACBr a chamada ia para `/mdfe//encerramento` (achado no tenant de demonstração).
  if (!acbrId) throw new ErroMdfe(409, 'Este MDF-e não tem registro na ACBr — não há como encerrá-lo por aqui. Use "Consultar" para ver a situação.');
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
  if (!r?.reconciliado) {
    // 01/12/2026: a reconciliação por consulta só rodava no caminho de EXCEÇÃO; como a ACBr responde 200 na recusa, ela
    // nunca rodava aqui. Duplicidade (631) e "não sei" agora passam pela consulta antes de dizer que não encerrou.
    let v = vereditoEvento(r);
    if (v.tipo === 'DUPLICADO' || v.tipo === 'INDETERMINADO') {
      if (await sefazJaEstaEm(amb, acbrId, 'encerrado')) { v = { tipo: 'OK', codigo: v.codigo }; r = { ...r, reconciliado: true }; }
    }
    if (v.tipo !== 'OK') {
      await registrarRecusa(db, id, 'ENCERRAMENTO', v, null, r, autor);
      throw new ErroMdfe(v.tipo === 'RECUSADO' ? 422 : 409, v.tipo === 'RECUSADO'
        ? `A SEFAZ NÃO encerrou o MDF-e (${descreve(v as any)}). Ele continua AUTORIZADO.`
        : `A SEFAZ não confirmou nem recusou o encerramento (${descreve(v as any)}). Use "Consultar" para ver a situação real antes de tentar de novo.`);
    }
  }
  await gravarAposSefaz('encerramento', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
    await c.query(
      `UPDATE mdfe SET status='ENCERRADO', encerrado_em=now(), encerrado_municipio_id=$1, atualizado_em=now() WHERE id=$2`,
      [municipioId, id]);
    await c.query(
      `INSERT INTO mdfe_eventos (mdfe_id, evento, protocolo, codigo_status, resposta, usuario_id, usuario_nome)
       VALUES ($1,'ENCERRAMENTO',$2,$3,$4,$5,$6)`,
      [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r), autor.id, autor.nome]);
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
    await encerrarNaSefaz(req.db!, req.params.id, (req.body as any)?.municipio_id, autorDe(req));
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
    const v = vereditoEvento(r);
    if (v.tipo !== 'OK') {
      await registrarRecusa(db, id, 'INCLUSAO_CONDUTOR', v, nome, r, autorDe(req));
      throw new ErroMdfe(v.tipo === 'RECUSADO' ? 422 : 409, v.tipo === 'RECUSADO'
        ? `A SEFAZ recusou a inclusão do condutor (${descreve(v as any)}).`
        : `A SEFAZ não confirmou a inclusão do condutor (${descreve(v as any)}). Use "Consultar" e confira a lista de condutores antes de tentar de novo.`);
    }
    await gravarAposSefaz('inclusão de condutor', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
      await c.query(`INSERT INTO mdfe_condutores (mdfe_id, motorista_id, nome, cpf) VALUES ($1,$2,$3,$4)`, [id, motoristaId, nome, cpf]);
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, sequencia, protocolo, codigo_status, resposta, usuario_id, usuario_nome)
         VALUES ($1,'INCLUSAO_CONDUTOR',(SELECT COALESCE(MAX(sequencia),0)+1 FROM mdfe_eventos WHERE mdfe_id=$1 AND evento='INCLUSAO_CONDUTOR'),$2,$3,$4,$5,$6)`,
        [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r), autorDe(req).id, autorDe(req).nome]);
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
    // Descarga: a do manifesto (ou a informada no pedido) — nunca o município de carga.
    const descId = Number(b.municipio_descarga_id) || (await db.query(`SELECT municipio_descarga_id FROM mdfe WHERE id=$1`, [id])).rows[0]?.municipio_descarga_id;
    const desc = descId ? (await db.query(`SELECT nome, codigo_ibge FROM public.cidades WHERE id=$1`, [descId])).rows[0] : null;
    if (!desc?.codigo_ibge) throw new ErroMdfe(409, 'Informe o município de DESCARREGAMENTO dos documentos incluídos (o manifesto não tem).');
    const prot = (await db.query(`SELECT protocolo FROM mdfe WHERE id=$1`, [id])).rows[0]?.protocolo;
    // ⚠️ STRING nos campos de município: a ACBr recusa número aqui ("Invalid string JSON value").
    const r: any = await acbrIncluirDfe(amb, acbrId, {
      codigo_municipio_carrega: ibge, municipio_carrega: nomeMun,
      ...(prot ? { protocolo_autorizacao: String(prot) } : {}),
      documentos: chaves.map((chave) => ({ codigo_municipio_descarga: String(desc.codigo_ibge), municipio_descarga: String(desc.nome), chave_acesso_nfe: chave })),
    });
    const v = vereditoEvento(r);
    if (v.tipo !== 'OK') {
      await registrarRecusa(db, id, 'INCLUSAO_DFE', v, chaves.join(','), r, autorDe(req));
      throw new ErroMdfe(v.tipo === 'RECUSADO' ? 422 : 409, v.tipo === 'RECUSADO'
        ? `A SEFAZ recusou a inclusão do documento (${descreve(v as any)}).`
        : `A SEFAZ não confirmou a inclusão do documento (${descreve(v as any)}). Use "Consultar" e confira os documentos do manifesto antes de tentar de novo.`);
    }
    await gravarAposSefaz('inclusão de documento', { id, protocolo: r?.protocolo ?? null }, () => db.transaction(async (c: any) => {
      for (const chave of chaves) {
        // Se a nota é nossa, guarda o vínculo; se é de terceiro, fica só a chave.
        const nf = (await c.query(`SELECT id FROM nfes_saida WHERE chave_acesso = $1 LIMIT 1`, [chave])).rows[0];
        await c.query(
          `INSERT INTO mdfe_documentos (mdfe_id, tipo, chave, nfe_saida_id, municipio_descarga_id, municipio_descarga_nome) VALUES ($1,$2,$3,$4,$5,$6)`,
          [id, tipo, chave, nf?.id ?? null, descId, desc.nome]);
      }
      await c.query(
        `INSERT INTO mdfe_eventos (mdfe_id, evento, sequencia, protocolo, codigo_status, resposta, usuario_id, usuario_nome)
         VALUES ($1,'INCLUSAO_DFE',(SELECT COALESCE(MAX(sequencia),0)+1 FROM mdfe_eventos WHERE mdfe_id=$1 AND evento='INCLUSAO_DFE'),$2,$3,$4,$5,$6)`,
        [id, r?.protocolo || null, Number(r?.codigo_status || 0) || null, JSON.stringify(r), autorDe(req).id, autorDe(req).nome]);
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
                           unidade_peso, observacoes, municipio_descarga_id, seg_resp, seg_resp_doc, seg_nome, seg_cnpj,
                           seg_apolice, seg_averbacoes, contratante_nome, contratante_doc, ciot, ciot_doc)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
        [serie, numero, orig.tipo_emitente, orig.uf_inicio, orig.uf_fim, orig.municipio_carga_id, orig.municipio_carga_nome,
         orig.transportadora_id, veiculoId, orig.rntrc, orig.produto_predominante, orig.valor_carga, orig.peso_carga,
         orig.unidade_peso, orig.observacoes, orig.municipio_descarga_id, orig.seg_resp, orig.seg_resp_doc, orig.seg_nome,
         // CIOT NÃO acompanha (revisão 27/11): é do contrato com o dono do caminhão ANTERIOR — o novo informa o dele.
         orig.seg_cnpj, orig.seg_apolice, orig.seg_averbacoes, orig.contratante_nome, orig.contratante_doc, null,
         null])).rows[0];
      await c.query(`UPDATE mdfe SET tipo_carga=$2, ncm_predominante=$3, cep_carrega=$4, cep_descarrega=$5, ufs_percurso=$6 WHERE id=$1`,
        [ins.id, orig.tipo_carga, orig.ncm_predominante, orig.cep_carrega, orig.cep_descarrega, orig.ufs_percurso || null]);
      // Mesma carreta, outro cavalo: os reboques acompanham (menos se o novo tração for um deles).
      await c.query(`INSERT INTO mdfe_reboques (mdfe_id, veiculo_id, ordem)
                     SELECT $1, veiculo_id, ordem FROM mdfe_reboques WHERE mdfe_id=$2 AND veiculo_id <> $3`, [ins.id, id, veiculoId]);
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
      await encerrarNaSefaz(db, id, b.municipio_id, autorDe(req));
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

// ── Padrões do MDF-e por empresa (config_mdfe, 27/11/2026) ─────────────────────────────────────
// A Aquidaban usa sempre a mesma seguradora/apólice e descarrega em Ponta Porã: o padrão vem preenchido no
// manifesto NOVO, e o operador confere/ajusta. Dado real cadastrado UMA vez — nunca inventado.
const CFG_MDFE_COLS = ['seg_resp', 'seg_resp_doc', 'seg_nome', 'seg_cnpj', 'seg_apolice', 'municipio_descarga_padrao_id', 'tipo_carga_padrao'];

/** GET /api/mdfe/config */
export async function getConfigMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = (await req.db!.query(`
      SELECT c.seg_resp, c.seg_resp_doc, c.seg_nome, c.seg_cnpj, c.seg_apolice, c.municipio_descarga_padrao_id, c.tipo_carga_padrao,
             ci.nome AS municipio_descarga_padrao_nome, ci.uf AS municipio_descarga_padrao_uf
        FROM config_mdfe c LEFT JOIN public.cidades ci ON ci.id = c.municipio_descarga_padrao_id
       WHERE c.singleton LIMIT 1`)).rows[0] || {};
    res.json({ success: true, data: r });
  } catch (e: any) {
    if (e?.code === '42P01') { res.json({ success: true, data: {}, migracao_pendente: true }); return; }
    next(e);
  }
}

/** PUT /api/mdfe/config (master) */
export async function putConfigMdfe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const corpo = req.body || {};
    const b = sanear(corpo);
    if (Object.prototype.hasOwnProperty.call(corpo, 'municipio_descarga_padrao_id')) b.municipio_descarga_padrao_id = Number(corpo.municipio_descarga_padrao_id) || null;
    if (Object.prototype.hasOwnProperty.call(corpo, 'tipo_carga_padrao')) b.tipo_carga_padrao = /^\d{1,2}$/.test(String(corpo.tipo_carga_padrao ?? '')) ? String(corpo.tipo_carga_padrao).padStart(2, '0') : null;
    const presentes = CFG_MDFE_COLS.filter((k) => Object.prototype.hasOwnProperty.call(b, k));
    if (!presentes.length) { res.status(400).json({ success: false, message: 'Nada para salvar.' }); return; }
    await req.db!.query(`UPDATE config_mdfe SET ${presentes.map((k, i) => `${k} = $${i + 1}`).join(', ')}, atualizado_em = now() WHERE singleton`,
      presentes.map((k) => norm(b[k])));
    res.json({ success: true });
  } catch (e: any) {
    if (e?.code === '42P01') { res.status(409).json({ success: false, message: 'Banco desta empresa ainda sem a estrutura nova do MDF-e (migration pendente).' }); return; }
    next(e);
  }
}
