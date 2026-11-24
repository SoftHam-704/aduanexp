import { Request, Response, NextFunction } from 'express';
import { env } from '../../config/env';
import { TenantDB } from '../../config/database';
import { CFG_DUE_COLS, carregarChave, statusChave } from './due-credencial';
import { decryptSecret } from '../../shared/utils/crypto';
import { buildDueXml, DueXmlInput, DueXmlItem } from './due-xml-builder';
import { chamar, SiscomexError, SiscomexCtx, AmbienteDue } from './siscomex.client';

// DU-E (Declaração Única de Exportação — Siscomex Portal Único). Fase E do blueprint
// (docs/DUE_BLUEPRINT.md §4.1/§4.3). Integração DIRETA (não passa pela ACBr).
// Máquina de estados espelha o emitirNfe endurecido (processos.controller.ts):
//   RASCUNHO ─registrar→ REGISTRANDO ─200→ REGISTRADA | ─422→ REJEITADA | ─rede/5xx→ ERRO
//   REGISTRADA ─consultar→ status = último evento Siscomex VERBATIM.
// A "reserva" anti-corrida é a linha RASCUNHO + índice único parcial unq_due_processo_viva
// (papel do idx_nfes_saida_processo_ativo na NF-e — lição F1 do war game).
// SNAPSHOT FISCAL IMUTÁVEL: xml_enviado/json_retorno NUNCA são reescritos após gravados.

// Status LOCAIS que NÃO contam como DU-E "viva". DEVE espelhar o predicado do índice
// unq_due_processo_viva (db/due_fase3_tenant.sql) — mudou lá, muda aqui.
const STATUS_MORTOS = [
  'REJEITADA', 'ERRO',
  'CANCELADA_PELO_EXPORTADOR', 'CANCELADA_POR_EXPIRACAO_DE_PRAZO',
  'CANCELADA_PELA_RFB', 'CANCELADA_PELA_RFB_A_PEDIDO_DO_EXPORTADOR',
];
const SQL_MORTOS = STATUS_MORTOS.map((s) => `'${s}'`).join(',');

// Enquadramento default do rascunho (80000 = exportação definitiva comum). É PARÂMETRO
// operacional em aberto (⚠ A3 do blueprint) — editável no rascunho via PUT /:id.
const ENQUADRAMENTO_DEFAULT = ['80000'];

// Espelha o gate do siscomex.client (mockAtivo) — DUE_MOCK=1 EXATO, p/ nunca divergir
// do curto-circuito do cliente (env.DUE_MOCK aceita só '1' pelo mesmo motivo).
const mockAtivo = () => process.env.DUE_MOCK === '1';

const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');
const normNum = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  return String(v).trim().replace(',', '.'); // NUMERIC do pg chega/vai como string
};

function httpErr(status: number, message: string): Error & { status: number } {
  const e = new Error(message) as Error & { status: number };
  e.status = status;
  return e;
}

/** GET /api/due — lista as DU-Es do tenant (join processos/clientes). */
export async function listDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT d.id, d.status, d.numero, d.ruc, d.ambiente, d.situacao_siscomex, d.canal,
             to_char(d.data_registro,'DD/MM/YYYY') AS data_registro, d.motivo_rejeicao,
             to_char(d.criado_em,'DD/MM/YYYY') AS criado_em, d.criado_em AS criado_em_iso,
             p.numero AS processo, c.razao_social AS cliente_nome
      FROM due d
      JOIN processos p ON p.id = d.processo_id
      LEFT JOIN clientes c ON c.id = p.cliente_id
      ORDER BY d.criado_em DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** GET /api/due/config — READ-ONLY p/ a tela desabilitar "Registrar" com tooltip informativo
 *  (trava dupla §1 do blueprint). NÃO altera nenhum estado, NÃO participa da máquina de estados —
 *  só espelha as duas chaves que registrarDue já confere: config_due.registro_habilitado (tenant)
 *  e env.DUE_REGISTRO_HABILITADO (servidor). */
export async function getDueConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cfg = (await req.db!.query(`
      SELECT ambiente, registro_habilitado, role_type, urf_despacho, recinto_despacho, tipo_recinto_despacho,
             urf_embarque, recinto_embarque, tipo_recinto_embarque, forma_exportacao, via_transporte_especial
      FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    res.json({
      success: true,
      data: {
        registro_habilitado: !!cfg?.registro_habilitado,
        registro_habilitado_env: !!env.DUE_REGISTRO_HABILITADO,
        // `pode_registrar` = a MESMA conta que `registrarDue` faz, para a tela não precisar
        // remontar a regra e divergir dela. Em validação basta a chave da empresa; em produção
        // valem as duas (07/08/2026).
        pode_registrar: !!cfg?.registro_habilitado
          && (String(cfg?.ambiente || 'validacao') !== 'producao' || !!env.DUE_REGISTRO_HABILITADO),
        ambiente: cfg?.ambiente || 'validacao',
        role_type: cfg?.role_type ?? null,
        urf_despacho: cfg?.urf_despacho ?? null,
        recinto_despacho: cfg?.recinto_despacho ?? null,
        tipo_recinto_despacho: cfg?.tipo_recinto_despacho ?? null,
        urf_embarque: cfg?.urf_embarque ?? null,
        recinto_embarque: cfg?.recinto_embarque ?? null,
        tipo_recinto_embarque: cfg?.tipo_recinto_embarque ?? null,
        forma_exportacao: cfg?.forma_exportacao ?? null,
        via_transporte_especial: cfg?.via_transporte_especial ?? null,
        // Credencial do Portal: SÓ o status público (nunca o segredo) — ver due-credencial.ts.
        chave_acesso: await statusChave(req.db!),
      },
    });
  } catch (e) { next(e); }
}

// Tamanhos do DDL (db/due_fase3_tenant.sql) — validados aqui p/ nunca estourar a coluna
// (erro claro pro usuário em vez de 500 do Postgres). Campo vazio ('' / undefined) vira NULL.
const TAMANHOS_CONFIG_DUE: Record<string, number> = {
  role_type: 12, urf_despacho: 7, recinto_despacho: 7, tipo_recinto_despacho: 3,
  urf_embarque: 7, recinto_embarque: 7, tipo_recinto_embarque: 3,
  forma_exportacao: 5, via_transporte_especial: 5,
};

/** PUT /api/due/config — edita os parâmetros operacionais do singleton (só master — requireRole
 *  na rota). NÃO participa da máquina de estados da DU-E; só grava config_due. Sem segredo aqui
 *  (o PFX mora em config_certificado, fora desta tela). */
export async function updateDueConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const b = req.body || {};
    if (b.ambiente !== undefined && !['validacao', 'producao'].includes(String(b.ambiente))) {
      res.status(400).json({ success: false, message: "ambiente inválido — use 'validacao' ou 'producao'." });
      return;
    }
    for (const campo of Object.keys(TAMANHOS_CONFIG_DUE)) {
      const v = b[campo];
      if (v !== undefined && v !== null && v !== '' && String(v).length > TAMANHOS_CONFIG_DUE[campo]) {
        res.status(400).json({ success: false, message: `${campo} excede o tamanho máximo (${TAMANHOS_CONFIG_DUE[campo]} caracteres).` });
        return;
      }
    }
    const strOuNull = (v: unknown): string | null => (v === undefined || v === null || v === '') ? null : String(v).trim();

    await req.db!.query(`
      UPDATE config_due SET
        ambiente                = COALESCE($1, ambiente),
        registro_habilitado     = COALESCE($2, registro_habilitado),
        role_type               = COALESCE($3, role_type),
        urf_despacho            = $4,
        recinto_despacho        = $5,
        tipo_recinto_despacho   = COALESCE($6, tipo_recinto_despacho),
        urf_embarque            = $7,
        recinto_embarque        = $8,
        tipo_recinto_embarque   = COALESCE($9, tipo_recinto_embarque),
        forma_exportacao        = COALESCE($10, forma_exportacao),
        via_transporte_especial = $11,
        atualizado_em           = now()
      WHERE singleton = true`,
      [
        b.ambiente !== undefined ? String(b.ambiente) : null,
        typeof b.registro_habilitado === 'boolean' ? b.registro_habilitado : null,
        strOuNull(b.role_type), strOuNull(b.urf_despacho), strOuNull(b.recinto_despacho),
        strOuNull(b.tipo_recinto_despacho), strOuNull(b.urf_embarque), strOuNull(b.recinto_embarque),
        strOuNull(b.tipo_recinto_embarque), strOuNull(b.forma_exportacao), strOuNull(b.via_transporte_especial),
      ]);
    // Reusa o mesmo SELECT do GET p/ devolver o estado atualizado (sem duplicar a lista de campos).
    await getDueConfig(req, res, next);
  } catch (e) { next(e); }
}

/** GET /api/due/processos-elegiveis — processos com NF-e 7501 AUTORIZADA e sem DU-E "viva". */
export async function processosElegiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT p.id, p.numero, p.numero_nota, p.total_nota, c.razao_social AS cliente_nome,
             ns.numero AS nfe_numero, ns.chave_acesso,
             due_viva.id AS due_id, due_viva.status AS due_status
      FROM processos p
      LEFT JOIN clientes c ON c.id = p.cliente_id
      JOIN LATERAL (
        SELECT numero, chave_acesso FROM nfes_saida
        WHERE processo_id = p.id AND tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND chave_acesso IS NOT NULL
        ORDER BY criado_em DESC LIMIT 1
      ) ns ON true
      -- UAT 05/08/2026 — "ficou muito confuso": o processo que JÁ TINHA rascunho era removido
      -- desta lista, e a tela de "Nova DU-E" aparecia VAZIA sem dizer por quê. O operador criou
      -- 9 rascunhos, voltou para criar a DU-E e os processos tinham sumido — o rascunho que os
      -- escondia estava noutra tela. Filtro invisível é pior que filtro ausente.
      -- Agora o processo CONTINUA na lista, trazendo a DU-E viva junto: o front oferece "abrir"
      -- em vez de "criar" e o operador enxerga o motivo.
      LEFT JOIN LATERAL (
        SELECT id, status FROM due d
         WHERE d.processo_id = p.id AND d.status NOT IN (${SQL_MORTOS})
         ORDER BY d.criado_em DESC LIMIT 1
      ) due_viva ON true
      WHERE p.ativo
      ORDER BY (due_viva.id IS NOT NULL), p.numero`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

async function carregarDue(db: TenantDB, id: string) {
  const d = (await db.query(`
    SELECT d.*, p.numero AS processo, c.razao_social AS cliente_nome
    FROM due d JOIN processos p ON p.id = d.processo_id
    LEFT JOIN clientes c ON c.id = p.cliente_id WHERE d.id = $1`, [id])).rows[0];
  if (!d) return null;
  d.itens = (await db.query(`SELECT * FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [id])).rows;
  d.notas_ref = (await db.query(`
    SELECT id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id
    FROM due_notas_ref WHERE due_id = $1 ORDER BY tipo, chave, item_nota NULLS FIRST`, [id])).rows;
  d.eventos = (await db.query(`
    SELECT id, evento, motivo, detalhes, informacoes_adicionais, responsavel, data_evento, origem
    FROM due_eventos WHERE due_id = $1 ORDER BY data_evento, criado_em`, [id])).rows;
  return d;
}

/** GET /api/due/:id — detalhe: due + itens + notas_ref + eventos ordenados. */
export async function getDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const d = await carregarDue(req.db!, req.params.id);
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    res.json({ success: true, data: d });
  } catch (e) { next(e); }
}

/** POST /api/due { processo_id } — monta o RASCUNHO (a "reserva"): cabeçalho + due_itens
 *  (de itens_processo) + due_notas_ref (EXPORT da nfes_saida; REMESSA do consumo_entrada),
 *  tudo na MESMA transação. Dupla DU-E viva → 23505 do unq_due_processo_viva → 409. */
export async function createDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const processoId = String(req.body?.processo_id || '').trim();
    if (!processoId) { res.status(400).json({ success: false, message: 'Informe processo_id.' }); return; }

    const dueId = await db.transaction(async (c) => {
      const proc = (await c.query(`
        SELECT p.id, p.ativo, p.moeda_id, p.incoterm_id, p.tipo_exportacao, COALESCE(p.pais_destino_id, cl.pais_id) AS pais_id
        FROM processos p LEFT JOIN clientes cl ON cl.id = p.cliente_id
        WHERE p.id = $1`, [processoId])).rows[0];
      if (!proc) throw httpErr(404, 'Processo não encontrado.');
      // Exportação DIRETA (CFOP 7102, 23/10/2026): a nota de entrada é uma COMPRA comum (5101/5102 da
      // indústria, ou NF-e de entrada própria) — NÃO é remessa com fim específico, então não pode
      // ser declarada ao Siscomex como "REMESSA"/ReferencedInvoice. Sem as REMESSA a DU-E segue o
      // caso que o builder e a trava `comRef` já aceitam (zero referenciadas em todos os itens).
      const direta = proc.tipo_exportacao === 'DIRETA';
      if (!proc.ativo) throw httpErr(422, 'Processo inativo — não é possível criar DU-E (mesma regra da lista de elegíveis).');
      const nfe = (await c.query(`
        SELECT id, chave_acesso FROM nfes_saida
        WHERE processo_id = $1 AND tipo = 'EXPORTACAO' AND status = 'AUTORIZADA' AND chave_acesso IS NOT NULL
        ORDER BY criado_em DESC LIMIT 1`, [processoId])).rows[0];
      if (!nfe) throw httpErr(422, 'Processo sem NF-e 7501 AUTORIZADA — emita a NF-e de exportação antes da DU-E.');
      const itens = (await c.query(`
        SELECT id, sequencia, ncm, descricao, quantidade, valor_total, peso_liquido
        FROM itens_processo WHERE processo_id = $1 ORDER BY sequencia`, [processoId])).rows;
      if (!itens.length) throw httpErr(422, 'Processo sem itens — vincule do estoque antes de criar a DU-E.');

      // D: consumo de EXPORT com nota SEM chave de 44 díg seria descartado em silêncio na montagem
      // das REMESSA → DU-E indireta sem a nota do produtor (falso aceite). Barra explicitamente aqui.
      const semChave = (await c.query(`
        SELECT DISTINCT ip.sequencia
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
        WHERE ce.origem = 'EXPORT' AND (ne.chave IS NULL OR length(ne.chave) <> 44)
        ORDER BY ip.sequencia`, [processoId])).rows;
      if (!direta && semChave.length) throw httpErr(422, `Consumo de nota de entrada SEM chave de 44 dígitos nos itens ${semChave.map((r: any) => r.sequencia).join(', ')} — a exportação indireta exige a chave da NF-e do produtor (remessa 5501/6501). Corrija a nota de entrada.`);

      const cfg = (await c.query(`SELECT ambiente FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
      const emit = (await c.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
      const moeda = proc.moeda_id
        ? (await c.query(`SELECT codigo FROM public.moedas WHERE id = $1`, [proc.moeda_id])).rows[0]?.codigo : null;
      const paisIso = proc.pais_id
        ? (await c.query(`SELECT codigo_iso FROM public.paises WHERE id = $1`, [proc.pais_id])).rows[0]?.codigo_iso : null;

      // Cabeçalho — aqui o unq_due_processo_viva barra a 2ª DU-E ativa (23505 → 409 no catch)
      const id = (await c.query(`
        INSERT INTO due (processo_id, nfe_saida_id, ambiente, status, declarante_cnpj, moeda)
        VALUES ($1,$2,$3,'RASCUNHO',$4,$5) RETURNING id`,
        [processoId, nfe.id, cfg?.ambiente || 'validacao', soDigitos(emit?.cnpj) || null, moeda])).rows[0].id;

      // due_itens espelham itens_processo (§3): invoice_line = sequencia (nItem da 7501);
      // valores = valor_total (± frete conforme incoterm é ⚠ A3 — editável no rascunho).
      const dueItemPorItem = new Map<string, string>();
      for (const it of itens) {
        const di = (await c.query(`
          INSERT INTO due_itens (due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar,
                                 valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica,
                                 pais_destino_iso, enquadramentos)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          [id, it.sequencia, it.id, it.sequencia, it.ncm, it.descricao || null,
           it.valor_total, it.valor_total, it.peso_liquido, it.quantidade, paisIso, ENQUADRAMENTO_DEFAULT])).rows[0];
        dueItemPorItem.set(it.id, di.id);
      }

      // EXPORT nível-nota: a NF-e 7501 (Invoice TypeCode 388)
      await c.query(`INSERT INTO due_notas_ref (due_id, tipo, chave) VALUES ($1,'EXPORT',$2)`, [id, nfe.chave_acesso]);

      // REMESSA (exportação indireta): consumo_entrada → notas_entrada.chave + fornecedores.cnpj.
      // Nível-nota (due_item_id NULL, dedup por chave) + nível-item (numero_item + quantidade).
      const consumos = (await c.query(`
        SELECT ce.item_processo_id, ce.quantidade, nei.numero_item, ne.id AS nota_id, ne.chave,
               f.cnpj AS fornecedor_cnpj
        FROM consumo_entrada ce
        JOIN itens_processo ip ON ip.id = ce.item_processo_id AND ip.processo_id = $1
        JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
        JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
        JOIN fornecedores f ON f.id = ne.fornecedor_id
        WHERE ce.origem = 'EXPORT' AND ne.chave IS NOT NULL
        ORDER BY ip.sequencia, ne.chave, nei.numero_item`, [processoId])).rows;
      const remessaVista = new Set<string>();
      for (const cs of (direta ? [] : consumos)) {
        if (!remessaVista.has(cs.chave)) {
          remessaVista.add(cs.chave);
          await c.query(`
            INSERT INTO due_notas_ref (due_id, tipo, chave, emitente_documento, nota_entrada_id)
            VALUES ($1,'REMESSA',$2,$3,$4)`, [id, cs.chave, soDigitos(cs.fornecedor_cnpj) || null, cs.nota_id]);
        }
        await c.query(`
          INSERT INTO due_notas_ref (due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
          VALUES ($1,$2,'REMESSA',$3,$4,$5,$6,$7)`,
          [id, dueItemPorItem.get(cs.item_processo_id), cs.chave,
           soDigitos(cs.fornecedor_cnpj) || null, cs.numero_item, cs.quantidade, cs.nota_id]);
      }
      return id as string;
    });

    const d = await carregarDue(db, dueId);
    res.status(201).json({ success: true, data: d });
  } catch (e: any) {
    // SÓ o 23505 do índice de vivacidade vira 409 — o resto propaga sem mascarar (lição do war game).
    if (e?.code === '23505' && e?.constraint === 'unq_due_processo_viva') {
      res.status(409).json({ success: false, error: 'DUE_ATIVA_EXISTENTE', message: 'Já existe DU-E ativa para este processo. Consulte/atualize a DU-E atual antes de criar outra.' });
      return;
    }
    next(e);
  }
}

/** PUT /api/due/:id — edita o rascunho (valores/enquadramentos/atributos dos itens).
 *  Só status RASCUNHO/REJEITADA (§4.1). Body: { itens: [{ id, ...campos editáveis }] }. */
export async function updateDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT id, status FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!['RASCUNHO', 'REJEITADA'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E com status ${d.status} não pode ser editada — só RASCUNHO ou REJEITADA.` });
      return;
    }
    const itens: any[] = Array.isArray(req.body?.itens) ? req.body.itens : [];
    await db.transaction(async (c) => {
      for (const it of itens) {
        if (!it?.id) continue;
        await c.query(`
          UPDATE due_itens SET
            valor_local_embarque   = COALESCE($1, valor_local_embarque),
            valor_condicao_venda   = COALESCE($2, valor_condicao_venda),
            peso_liquido           = COALESCE($3, peso_liquido),
            quantidade_estatistica = COALESCE($4, quantidade_estatistica),
            descricao_complementar = COALESCE($5, descricao_complementar),
            enquadramentos         = COALESCE($6, enquadramentos),
            atributos              = COALESCE($7, atributos)
          WHERE id = $8 AND due_id = $9`,
          [normNum(it.valor_local_embarque), normNum(it.valor_condicao_venda), normNum(it.peso_liquido),
           normNum(it.quantidade_estatistica), it.descricao_complementar ?? null,
           Array.isArray(it.enquadramentos) ? it.enquadramentos : null,
           it.atributos !== undefined ? JSON.stringify(it.atributos) : null, it.id, id]);
      }
      await c.query(`UPDATE due SET atualizado_em = now() WHERE id = $1`, [id]);
    });
    const out = await carregarDue(db, id);
    res.json({ success: true, data: out });
  } catch (e) { next(e); }
}

/** Monta o DueXmlInput a partir do que está MATERIALIZADO (due + due_itens + due_notas_ref
 *  + config_due + incoterm do processo). Exportado p/ preview, registrar, retificar e checks. */
export async function montarXmlInput(db: TenantDB, dueId: string): Promise<{ due: any; cfg: any; input: DueXmlInput }> {
  const d = (await db.query(`
    SELECT d.*, p.incoterm_id FROM due d JOIN processos p ON p.id = d.processo_id
    WHERE d.id = $1`, [dueId])).rows[0];
  if (!d) throw httpErr(404, 'DU-E não encontrada.');
  const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
  if (!cfg) throw httpErr(422, 'config_due ausente — configure a DU-E em Configurações.');
  const faltas: string[] = [];
  for (const [campo, rotulo] of [
    ['urf_despacho', 'URF de despacho'], ['recinto_despacho', 'recinto de despacho'],
    ['urf_embarque', 'URF de embarque'], ['recinto_embarque', 'recinto de embarque'],
    ['forma_exportacao', 'forma de exportação (CUS)'],
    // via_transporte_especial (TRA) é OPCIONAL — a DU-E real da Colorado tem esse campo vazio.
  ] as const) if (!cfg[campo]) faltas.push(rotulo);
  if (faltas.length) throw httpErr(422, `Configuração da DU-E incompleta: ${faltas.join(', ')} (Configurações → DU-E).`);
  if (!d.declarante_cnpj) throw httpErr(422, 'DU-E sem CNPJ do declarante — verifique config_emitente.');
  if (!d.moeda) throw httpErr(422, 'DU-E sem moeda — informe a moeda no processo.');
  const incoterm = d.incoterm_id
    ? (await db.query(`SELECT codigo FROM public.incoterms WHERE id = $1`, [d.incoterm_id])).rows[0]?.codigo : null;
  if (!incoterm) throw httpErr(422, 'Processo sem Incoterm — exigido no TradeTerms da DU-E.');

  const itens = (await db.query(`SELECT * FROM due_itens WHERE due_id = $1 ORDER BY sequencia`, [dueId])).rows;
  if (!itens.length) throw httpErr(422, 'DU-E sem itens.');
  // A-07 (UAT 2026-08-01): itens_processo.peso_liquido nunca é gravado hoje, então o builder
  // (due-xml-builder.ts) recebia pesoLiquido nulo, virava a string "null" e estourava numa regex
  // — Error sem .status, o errorHandler devolvia 500 opaco. Barrar ANTES do builder, no mesmo
  // padrão 422 das demais checagens desta função, com mensagem de negócio acionável.
  const faltasPeso: string[] = [];
  for (const it of itens) if (!(Number(it.peso_liquido) > 0)) faltasPeso.push(`Item ${it.sequencia} sem peso líquido — informe na tela da DU-E.`);
  if (faltasPeso.length) throw httpErr(422, faltasPeso.join(' '));
  const refs = (await db.query(`
    SELECT due_item_id, tipo, chave, emitente_documento, item_nota, quantidade
    FROM due_notas_ref WHERE due_id = $1 ORDER BY criado_em`, [dueId])).rows;
  const chaveExport = refs.find((r: any) => r.tipo === 'EXPORT' && !r.due_item_id)?.chave;
  if (!chaveExport) throw httpErr(422, 'DU-E sem a NF-e de exportação referenciada (nota EXPORT).');
  const emitentePorChave = new Map<string, string>();
  for (const r of refs) if (r.tipo === 'REMESSA' && !r.due_item_id && r.emitente_documento) emitentePorChave.set(r.chave, r.emitente_documento);

  const xmlItens: DueXmlItem[] = itens.map((it: any) => ({
    sequencia: Number(it.sequencia),
    ncm: it.ncm || undefined,
    valorLocalEmbarque: it.valor_local_embarque,
    valorCondicaoVenda: it.valor_condicao_venda,
    pesoLiquido: it.peso_liquido,
    paisDestino: it.pais_destino_iso || '',
    quantidadeEstatistica: it.quantidade_estatistica,
    invoiceLine: Number(it.invoice_line),
    descricaoComplementar: it.descricao_complementar ?? undefined,
    atributos: Array.isArray(it.atributos) ? it.atributos : undefined,
    enquadramentos: it.enquadramentos || ENQUADRAMENTO_DEFAULT,
    referenciadas: refs
      .filter((r: any) => r.tipo === 'REMESSA' && r.due_item_id === it.id)
      .map((r: any) => ({
        chave: r.chave,
        submitterCnpj: r.emitente_documento || emitentePorChave.get(r.chave) || '',
        itemNota: Number(r.item_nota),
        quantidade: r.quantidade,
      })),
  }));

  // D (ponta): exportação indireta = TODO item precisa da nota de remessa do produtor. Se ALGUNS itens
  // têm referenciadas e outros não (ex.: consumo removido depois do vínculo), é inconsistente → barra.
  // (Exportação direta legítima tem zero em todos → não dispara.)
  const comRef = xmlItens.filter((i) => (i.referenciadas?.length ?? 0) > 0).length;
  if (comRef > 0 && comRef < xmlItens.length) {
    const semRef = xmlItens.filter((i) => !(i.referenciadas?.length)).map((i) => i.sequencia).join(', ');
    throw httpErr(422, `Itens ${semRef} sem nota de remessa do produtor, mas outros itens têm — a exportação indireta exige a remessa (5501/6501) em TODOS. Revincule o consumo do estoque.`);
  }

  const input: DueXmlInput = {
    declaranteCnpj: soDigitos(d.declarante_cnpj),
    ulDespacho: { codigo: cfg.urf_despacho, recinto: cfg.recinto_despacho, tipoRecinto: cfg.tipo_recinto_despacho },
    ulEmbarque: { codigo: cfg.urf_embarque, recinto: cfg.recinto_embarque, tipoRecinto: cfg.tipo_recinto_embarque },
    formaExportacao: cfg.forma_exportacao,
    viaTransporte: cfg.via_transporte_especial || undefined,
    moeda: d.moeda,
    incoterm,
    ruc: d.ruc || undefined,
    notas: [{ chave44: chaveExport, itens: xmlItens }],
  };
  return { due: d, cfg, input };
}

/** GET /api/due/:id/xml — preview do XML via builder (NÃO transmite). ?retificacao=1 inclui <UCR>. */
export async function getDueXmlPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { input } = await montarXmlInput(req.db!, req.params.id);
    const retificacao = String(req.query.retificacao || '') === '1';
    const xml = buildDueXml(input, retificacao ? { retificacao: true } : undefined);
    res.json({ success: true, xml });
  } catch (e) { next(e); }
}

/** Contexto Siscomex do tenant: certificado local (config_certificado, senha via
 *  decryptSecret) + ambiente da DU-E + Role-Type. NUNCA logar pfx/senha. */
async function montarCtx(db: TenantDB, d: { ambiente: string; declarante_cnpj: string | null }, cfg: any): Promise<SiscomexCtx> {
  const ambiente = (d.ambiente === 'producao' ? 'producao' : 'validacao') as AmbienteDue;
  const roleType = cfg?.role_type || 'IMPEXP';
  // Sob DUE_MOCK o cliente curto-circuita antes de qualquer rede/cert → NÃO carrega/decifra o PFX
  // (evita 500 se o certificado local foi cifrado com outra CERT_SECRET_KEY, ex.: dump de outro ambiente).
  if (mockAtivo()) {
    return { cnpj: soDigitos(d.declarante_cnpj || ''), ambiente, cert: undefined, roleType };
  }
  // 24/11/2026 — 1ª opção: CHAVE DE ACESSO do responsável legal (IMPEXP só aceita e-CPF; o e-CNPJ
  // do tenant dá PLAT-ER2008). O certificado local fica como alternativa legada.
  const chave = await carregarChave(db, ambiente);
  if (chave) {
    const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
    return { cnpj: soDigitos(d.declarante_cnpj || emit?.cnpj || ''), ambiente, chave, roleType };
  }
  const cert = (await db.query(`SELECT cnpj, pfx, senha_cifrada FROM config_certificado WHERE singleton = true LIMIT 1`)).rows[0];
  if (!cert?.pfx?.length || !cert?.senha_cifrada) {
    throw httpErr(422, 'Certificado digital (PFX) não está armazenado localmente — reenvie o certificado em Configurações (o mTLS da DU-E exige o PFX no servidor).');
  }
  return {
    cnpj: soDigitos(d.declarante_cnpj || cert.cnpj || ''),
    ambiente,
    cert: { pfx: cert.pfx, passphrase: decryptSecret(cert.senha_cifrada) },
    roleType,
  };
}

/** POST /api/due/:id/registrar — TRAVA DUPLA → claim REGISTRANDO → transmite → grava.
 *  200 → REGISTRADA (numero/ruc/xml_enviado SNAPSHOT/json_retorno + espelho processos.chave_due).
 *  422 Siscomex → REJEITADA (re-registrável). Rede/5xx/timeout/200-sem-nº → EM_DUVIDA (in-doubt: pode
 *  ter registrado; NÃO re-transmite — resolver por Consultar/resolver-duvida). Gravação local pós-200
 *  falha → REGISTRADA_LOCAL_PENDENTE (número preservado). Guard `if(numero)` impede dupla emissão. */
export async function registrarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT * FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    // Guard anti dupla-emissão (F1 reencarnada no domínio DU-E): se a linha JÁ tem número do
    // Portal, JAMAIS re-transmitir — a 1ª já registrou. Sincroniza via Consultar.
    if (d.numero) {
      res.status(409).json({ success: false, error: 'DUE_JA_NO_PORTAL', message: `DU-E já possui número no Portal (${d.numero}). Não re-registre — use Consultar para sincronizar o status.` });
      return;
    }
    if (!['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status)) {
      res.status(409).json({ success: false, message: `DU-E com status ${d.status} não pode ser registrada novamente (estados "em dúvida"/registrados não re-transmitem).` });
      return;
    }

    // ── TRAVA POR AMBIENTE (reescrita em 2026-08-07) ───────────────────────────────
    // A trava original era DUPLA para qualquer registro, com a justificativa: "a DU-E exige
    // NF-e autorizada em PRODUÇÃO e o AduanExp emite apenas em homologação".
    //
    // 🔴 Essa premissa CAIU: a Colorado virou para produção em 04/08 e as 10 NF-es 7501 de
    // 05/08 são reais e autorizadas. Pior, a trava protegia a coisa errada — ela impedia
    // *registrar*, não *registrar em produção*. Para testar em validação era preciso abrir as
    // duas chaves, e a partir daí só `config_due.ambiente` (um seletor de tela, reversível pelo
    // usuário) separava o teste do Siscomex de verdade. É o mesmo defeito encontrado no tenant
    // `softhamdev` no mesmo dia: dupla chave que vira chave única quando alguém precisa testar.
    //
    // Agora a exigência acompanha o risco:
    //   validacao → 1 chave  (registro_habilitado do tenant) — ambiente de teste do Portal Único
    //   producao  → 2 chaves (tenant + DUE_REGISTRO_HABILITADO no servidor) — irreversível
    const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    const ambienteDue = String(cfg?.ambiente || 'validacao');
    const ehProducao = ambienteDue === 'producao';
    if (!cfg?.registro_habilitado) {
      res.status(409).json({
        success: false, error: 'REGISTRO_TRAVADO',
        message: 'Registro de DU-E desabilitado para esta empresa. Ligue "Registro habilitado" em Configurações → DU-E (exige perfil master).',
      });
      return;
    }
    if (ehProducao && !env.DUE_REGISTRO_HABILITADO) {
      res.status(409).json({
        success: false, error: 'REGISTRO_TRAVADO',
        message: 'Registro de DU-E em PRODUÇÃO exige a segunda chave: a variável DUE_REGISTRO_HABILITADO=true no servidor. Em produção a DU-E é irreversível — teste antes no ambiente de validação, que precisa apenas da chave da empresa.',
      });
      return;
    }

    // Monta XML e contexto ANTES do claim — falha de config/cert não deixa a DU-E em REGISTRANDO.
    const { input } = await montarXmlInput(db, id);
    const xml = buildDueXml(input);
    const ctx = await montarCtx(db, d, cfg);

    // ── Claim atômico (a "reserva" do emitirNfe): RASCUNHO/REJEITADA/ERRO → REGISTRANDO.
    // Reviver REJEITADA/ERRO com outra DU-E viva no processo → 23505 do unq_due_processo_viva.
    try {
      const up = await db.query(
        `UPDATE due SET status = 'REGISTRANDO', atualizado_em = now()
         WHERE id = $1 AND status IN ('RASCUNHO','REJEITADA','ERRO') AND numero IS NULL`, [id]);
      if (!up.rowCount) {
        // A mensagem antiga era "(duplo clique?)" — culpava o operador por um estado do sistema.
        // Na prática o caso comum é a DU-E ter ficado presa em REGISTRANDO numa tentativa que
        // falhou, e daí não há saída óbvia. Agora o texto DIZ o que fazer (UAT 05/08/2026).
        res.status(409).json({ success: false, error: 'REGISTRO_EM_ANDAMENTO',
          message: 'Esta DU-E já está em processo de registro e não pode ser enviada de novo agora. Use "Consultar" para trazer a situação atual do Portal — se ela ficou presa sem número, o botão de resolver dúvida libera o caminho.' });
        return;
      }
    } catch (e: any) {
      if (e?.code === '23505' && e?.constraint === 'unq_due_processo_viva') {
        res.status(409).json({ success: false, error: 'DUE_ATIVA_EXISTENTE',
          message: 'Este processo já tem outra DU-E ativa. Abra a lista de DU-E, localize a do processo e trabalhe nela — ou exclua o rascunho antigo (ícone de lixeira) antes de registrar esta.' });
        return;
      }
      throw e; // outros erros NÃO são mascarados como 409
    }

    // ── Transmite (POST /due/api/ext/due; body XML). DUE_MOCK=1 → retorno fake, mesmo fluxo.
    let resposta;
    try {
      resposta = await chamar('POST', '/due/api/ext/due', xml, ctx);
    } catch (e: any) {
      if (e instanceof SiscomexError && e.status === 422) {
        // Rejeição de negócio → REJEITADA (editável e re-registrável). Motivo parseado + bruto.
        await db.query(`UPDATE due SET status = 'REJEITADA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
          [`${e.message}\n---\n${e.bruto}`.slice(0, 8000), id]);
        res.status(422).json({ success: false, error: 'DUE_REJEITADA', message: e.message });
        return;
      }
      // Rede/5xx/auth/timeout → situação INDETERMINADA: o Portal PODE ter registrado. NÃO auto-retry.
      // EM_DUVIDA NÃO está em STATUS_MORTOS → conta como "viva" (não re-registrável, some dos elegíveis).
      // Resolver via Consultar / confirmação manual no Portal antes de nova tentativa (evita dupla DU-E).
      const msg = e instanceof SiscomexError ? e.message : (e?.message || 'Falha ao transmitir a DU-E ao Portal Único.');
      await db.query(`UPDATE due SET status = 'EM_DUVIDA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`, [String(msg).slice(0, 8000), id]);
      res.status(502).json({ success: false, error: 'TRANSMISSAO_INDETERMINADA', message: `${msg} — situação INDETERMINADA; NÃO re-registre antes de confirmar no Portal (Consultar).` });
      return;
    }

    // ── 200 → PucomexReturn { due, ruc } ───────────────────────────────────────────
    const numero: string = resposta.json?.due || '';
    const ruc: string = resposta.json?.ruc || '';
    if (!numero) {
      // 200 sem número = INDETERMINADO (pode ter registrado sem devolver o nº). EM_DUVIDA (viva), sem auto-retry.
      await db.query(`UPDATE due SET status = 'EM_DUVIDA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
        [`Retorno 200 sem número da DU-E (PucomexReturn inesperado): ${resposta.body.slice(0, 2000)}`, id]);
      res.status(502).json({ success: false, error: 'RETORNO_INDETERMINADO', message: 'Portal devolveu 200 sem o número da DU-E — situação INDETERMINADA. NÃO re-registre; verifique no Portal (Consultar).' });
      return;
    }
    try {
      await db.transaction(async (c) => {
        // xml_enviado/json_retorno = SNAPSHOT FISCAL IMUTÁVEL: COALESCE garante escrita única.
        await c.query(`
          UPDATE due SET status = 'REGISTRADA', numero = $1, ruc = $2,
                 xml_enviado = COALESCE(xml_enviado, $3), json_retorno = COALESCE(json_retorno, $4),
                 motivo_rejeicao = NULL, data_registro = now(), atualizado_em = now()
          WHERE id = $5`, [numero, ruc || null, xml, JSON.stringify(resposta.json), id]);
        // Espelho de compatibilidade: telas/checklist leem processos.chave_due (blueprint §3).
        //
        // ⚠️ SÓ EM PRODUÇÃO (21/08/2026). Em validação o número é de TESTE e não vale nada perante
        // a Receita — mas `processos.chave_due` é lido como se fosse fato consumado em três lugares:
        //   · o Hub conta "exportados" por chave_due preenchida (processos.controller :494)
        //   · o checklist marca a etapa DU-E como concluída (:600)
        //   · o MIC imprime esse número no campo 36, que vai para a aduana paraguaia
        // Espelhar um número de validação faria o painel mentir e o MIC sair com DU-E que não
        // existe. É a mesma classe do incidente de 10/08, quando um recado digitado neste campo
        // foi impresso no MIC como se fosse número oficial.
        //
        // Em validação o número continua visível onde deve: na própria tela da DU-E (due.numero).
        if (ehProducao) {
          await c.query(`UPDATE processos SET chave_due = $1, atualizado_em = now() WHERE id = $2`, [numero, d.processo_id]);
        }
      });
    } catch (e: any) {
      // Portal REGISTROU (temos numero/ruc) mas a finalização local falhou. Grava numero/ruc nas COLUNAS
      // + status REGISTRADA_LOCAL_PENDENTE: NÃO está em STATUS_MORTOS → "viva" → o guard `if (d.numero)`
      // e o índice bloqueiam qualquer re-transmissão. Recupera-se via Consultar (que promove a REGISTRADA).
      console.error(`[DUE] Registro ${numero} OK no Portal mas gravação local falhou (due ${id}):`, e?.message);
      await db.query(`
        UPDATE due SET status = 'REGISTRADA_LOCAL_PENDENTE', numero = $1, ruc = $2,
               xml_enviado = COALESCE(xml_enviado, $3), json_retorno = COALESCE(json_retorno, $4),
               motivo_rejeicao = $5, data_registro = COALESCE(data_registro, now()), atualizado_em = now()
        WHERE id = $6`,
        [numero, ruc || null, xml, JSON.stringify(resposta.json),
         `Registrada no Portal (nº ${numero}, RUC ${ruc}); finalização local falhou: ${e?.message}. Use Consultar para sincronizar.`.slice(0, 8000), id]).catch(() => {});
      res.status(502).json({ success: false, error: 'REGISTRADA_LOCAL_PENDENTE', message: `DU-E registrada no Portal (nº ${numero}) mas a gravação local falhou — NÃO registre de novo; use Consultar para sincronizar.` });
      return;
    }
    res.json({ success: true, data: { id, status: 'REGISTRADA', numero, ruc } });
  } catch (e) { next(e); }
}

/** Aplica o retorno da consulta (DUERemoteDTO): situação/canal/datas/json_consulta +
 *  upsert idempotente de due_eventos (UNIQUE due_id+evento+data_evento, ON CONFLICT
 *  DO NOTHING) + status ← último evento VERBATIM. Exportado p/ o check de aceite. */
export async function aplicarConsultaDue(db: TenantDB, dueId: string, json: any): Promise<void> {
  const situacao = json?.situacao ?? json?.situacaoDUE ?? null;
  const canal = json?.canal ?? json?.canalConferencia ?? null;
  const eventos: any[] = Array.isArray(json?.eventosDoHistorico) ? json.eventosDoHistorico : [];
  await db.transaction(async (c) => {
    await c.query(`
      UPDATE due SET situacao_siscomex = COALESCE($1, situacao_siscomex),
             canal = COALESCE($2, canal), json_consulta = $3, atualizado_em = now()
      WHERE id = $4`,
      [situacao != null && !Number.isNaN(Number(situacao)) ? Number(situacao) : null,
       canal ? String(canal).slice(0, 10) : null, JSON.stringify(json ?? null), dueId]);
    let ultimo: { evento: string; data: string } | null = null;
    for (const ev of eventos) {
      const nome = String(ev?.evento || '').trim();
      const data = ev?.dataEHoraDoEvento || ev?.data;
      if (!nome || !data) continue; // evento sem identidade não entra (UNIQUE exige os dois)
      await c.query(`
        INSERT INTO due_eventos (due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, data_evento, origem, payload)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'CONSULTA',$8)
        ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
        [dueId, nome.slice(0, 150), ev?.motivo ? String(ev.motivo).slice(0, 150) : null,
         ev?.detalhes ? String(ev.detalhes).slice(0, 400) : null, ev?.informacoesAdicionais || null,
         ev?.responsavel ? String(ev.responsavel).slice(0, 100) : null, data, JSON.stringify(ev)]);
      if (!ultimo || String(data) >= String(ultimo.data)) ultimo = { evento: nome, data: String(data) };
      // Datas de marcos: preenchidas UMA vez a partir do próprio evento (COALESCE preserva).
      if (nome.includes('DESEMBARACADA')) await c.query(`UPDATE due SET data_desembaraco = COALESCE(data_desembaraco, $1) WHERE id = $2`, [data, dueId]);
      if (nome.startsWith('AVERBADA')) await c.query(`UPDATE due SET data_averbacao = COALESCE(data_averbacao, $1) WHERE id = $2`, [data, dueId]);
    }
    // status ← último evento Siscomex VERBATIM (§4.3). varchar(60) — nomes CANCELADA_* cabem.
    if (ultimo) await c.query(`UPDATE due SET status = $1 WHERE id = $2`, [ultimo.evento.slice(0, 60), dueId]);
  });
}

/** POST /api/due/:id/consultar — polling sob demanda no Portal (GET numero-da-due/{numero}). */
export async function consultarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT id, processo_id, numero, ambiente, declarante_cnpj FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!d.numero) { res.status(409).json({ success: false, message: 'DU-E ainda não registrada — não há número para consultar.' }); return; }
    const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    const ctx = await montarCtx(db, d, cfg);
    const resposta = await chamar('GET', `/due/api/ext/due/numero-da-due/${encodeURIComponent(d.numero)}`, undefined, ctx);
    await aplicarConsultaDue(db, id, resposta.json);
    // Recuperação do caminho REGISTRADA_LOCAL_PENDENTE: consultar OK confirma que o Portal tem a DU-E
    // → preenche o RUC (necessário p/ retificar), promove a REGISTRADA (se não veio evento posterior)
    // e garante o espelho processos.chave_due.
    if (resposta.json?.ruc) await db.query(`UPDATE due SET ruc = COALESCE(ruc, $1) WHERE id = $2`, [resposta.json.ruc, id]);
    await db.query(`UPDATE due SET status = 'REGISTRADA' WHERE id = $1 AND status = 'REGISTRADA_LOCAL_PENDENTE'`, [id]);
    // ⚠️ Mesmo cuidado do registrarDue (21/08/2026): número de VALIDAÇÃO não entra em
    // `processos.chave_due`. Este caminho é o de recuperação, e sem a guarda ele reabriria por
    // trás exatamente o vazamento que o registro fechou — o Hub contaria como exportado e o MIC
    // imprimiria uma DU-E de teste no campo 36.
    // Usa `d.ambiente` (o ambiente em que a DU-E FOI registrada), não a config de agora: a
    // configuração pode ter mudado depois, o fato não muda.
    if (String(d.ambiente || 'validacao') === 'producao') {
      await db.query(`UPDATE processos SET chave_due = $1, atualizado_em = now() WHERE id = $2 AND chave_due IS DISTINCT FROM $1`, [d.numero, d.processo_id]);
    }
    const out = await carregarDue(db, id);
    res.json({ success: true, data: out });
  } catch (e: any) {
    if (e instanceof SiscomexError) {
      // 404 numa REGISTRADA_LOCAL_PENDENTE = o número (informado na resolução manual) não existe no
      // Portal → rebaixa a EM_DUVIDA limpando o número, devolvendo o caminho de resolução (não trava
      // o processo). Uma REGISTRADA de verdade não é afetada (WHERE restringe ao status pendente).
      if (e.status === 404) {
        const dem = await req.db!.query(
          `UPDATE due SET status = 'EM_DUVIDA', numero = NULL,
             motivo_rejeicao = 'Consulta não encontrou a DU-E no Portal (número inexistente?). Revertida para EM_DUVIDA — confira o número no Portal e reinforme em resolver-duvida.',
             atualizado_em = now()
           WHERE id = $1 AND status = 'REGISTRADA_LOCAL_PENDENTE' RETURNING id`, [req.params.id]);
        if (dem.rowCount) {
          res.status(409).json({ success: false, error: 'NUMERO_NAO_ENCONTRADO', message: 'Número não encontrado no Portal — a DU-E voltou para "em dúvida". Confira o número no Portal e reinforme.' });
          return;
        }
      }
      res.status(502).json({ success: false, error: 'FALHA_CONSULTA', message: e.message });
      return;
    }
    next(e);
  }
}

/** PUT /api/due/:id/retificar — regenera o XML COM <UCR> e PUT /due/api/ext/due/{numero}.
 *  Snapshot do registro (xml_enviado/json_retorno) permanece intocado; a retificação
 *  fica auditada em due_eventos (origem SISTEMA). */
export async function retificarDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const d = (await db.query(`SELECT * FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (!d.numero || !d.ruc) {
      res.status(409).json({ success: false, message: 'Só DU-E registrada (com número e RUC) pode ser retificada.' });
      return;
    }
    const cfg = (await db.query(`SELECT ${CFG_DUE_COLS} FROM config_due WHERE singleton = true LIMIT 1`)).rows[0];
    // Retificação também transmite ao Portal → mesma trava dupla do registro (§1).
    if (!cfg?.registro_habilitado || !env.DUE_REGISTRO_HABILITADO) {
      res.status(409).json({ success: false, error: 'REGISTRO_TRAVADO', message: 'Retificação de DU-E TRAVADA — mesmas duas chaves do registro (config_due.registro_habilitado + DUE_REGISTRO_HABILITADO).' });
      return;
    }
    const { input } = await montarXmlInput(db, id);
    const xml = buildDueXml(input, { retificacao: true });
    const ctx = await montarCtx(db, d, cfg);
    let resposta;
    try {
      resposta = await chamar('PUT', `/due/api/ext/due/${encodeURIComponent(d.numero)}`, xml, ctx);
    } catch (e: any) {
      if (e instanceof SiscomexError && e.status === 422) {
        res.status(422).json({ success: false, error: 'RETIFICACAO_REJEITADA', message: e.message });
        return;
      }
      if (e instanceof SiscomexError) { res.status(502).json({ success: false, error: 'FALHA_TRANSMISSAO', message: e.message }); return; }
      throw e;
    }
    await db.query(`
      INSERT INTO due_eventos (due_id, evento, data_evento, origem, payload)
      VALUES ($1,'RETIFICACAO_ENVIADA', now(),'SISTEMA',$2)
      ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
      [id, JSON.stringify({ xml_enviado: xml, retorno: resposta.json ?? resposta.body?.slice(0, 2000) ?? null })]);
    await db.query(`UPDATE due SET atualizado_em = now() WHERE id = $1`, [id]);
    res.json({ success: true, data: resposta.json ?? null });
  } catch (e) { next(e); }
}

/** POST /api/due/:id/resolver-duvida — escape do EM_DUVIDA por CONFIRMAÇÃO HUMANA.
 *  O sistema não sabe se o Portal registrou (in-doubt); o operador verifica no Portal e decide:
 *   - { decisao:'NAO_REGISTRADA' } → confirma que NÃO há DU-E no Portal → status REJEITADA (morto →
 *     libera o processo e permite re-registrar a MESMA linha). Responsabilidade do operador.
 *   - { decisao:'REGISTRADA', numero } → informa o nº visto no Portal → REGISTRADA_LOCAL_PENDENTE
 *     (Consultar depois sincroniza/promove a REGISTRADA). Fecha o "funil do delete" que reabria dupla DU-E. */
export async function resolverDuvidaDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const decisao = String(req.body?.decisao || '').toUpperCase();
    const numeroInf = String(req.body?.numero || '').trim().toUpperCase();
    const quem = (req.user as any)?.nome || (req.user as any)?.username || 'operador';
    const d = (await db.query(`SELECT id, status FROM due WHERE id = $1`, [id])).rows[0];
    if (!d) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
    if (d.status !== 'EM_DUVIDA') {
      res.status(409).json({ success: false, message: `Resolução só se aplica a DU-E EM_DUVIDA (status atual: ${d.status}).` });
      return;
    }
    // Auditoria: a decisão é humana e PODE causar dupla DU-E se errada → registra QUEM e O QUÊ.
    const auditar = (evento: string, info: string) =>
      db.query(`INSERT INTO due_eventos (due_id, evento, informacoes_adicionais, responsavel, data_evento, origem)
                VALUES ($1,$2,$3,$4, now(),'SISTEMA') ON CONFLICT (due_id, evento, data_evento) DO NOTHING`,
        [id, evento.slice(0, 150), info, String(quem).slice(0, 100)]);

    if (decisao === 'NAO_REGISTRADA') {
      const up = await db.query(`UPDATE due SET status = 'REJEITADA', motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2 AND status = 'EM_DUVIDA'`,
        [`Resolução manual (${quem}): confirmou no Portal que a DU-E NÃO foi registrada. Liberada para novo registro.`, id]);
      if (!up.rowCount) { res.status(409).json({ success: false, message: 'DU-E já não está mais EM_DUVIDA (resolvida por outra ação). Recarregue.' }); return; }
      await auditar('RESOLUCAO_DUVIDA_NAO_REGISTRADA', `Operador ${quem} confirmou que o Portal NÃO registrou.`);
      res.json({ success: true, data: { id, status: 'REJEITADA' } });
      return;
    }
    if (decisao === 'REGISTRADA') {
      if (!/^[0-9]{2}[A-Z]{2}[0-9]{10}$/.test(numeroInf)) {
        res.status(400).json({ success: false, message: 'Informe o número da DU-E visto no Portal (formato NNAANNNNNNNNNN, ex.: 19BR0000056196).' });
        return;
      }
      try {
        const up = await db.query(`UPDATE due SET status = 'REGISTRADA_LOCAL_PENDENTE', numero = $1, motivo_rejeicao = $2, data_registro = COALESCE(data_registro, now()), atualizado_em = now() WHERE id = $3 AND status = 'EM_DUVIDA'`,
          [numeroInf, `Resolução manual (${quem}): informou o nº ${numeroInf} do Portal. Use Consultar para sincronizar (confirma o número e traz o RUC).`, id]);
        if (!up.rowCount) { res.status(409).json({ success: false, message: 'DU-E já não está mais EM_DUVIDA (resolvida por outra ação). Recarregue.' }); return; }
      } catch (e: any) {
        if (e?.code === '23505') { res.status(409).json({ success: false, message: `Já existe DU-E com o número ${numeroInf}.` }); return; }
        throw e;
      }
      await auditar('RESOLUCAO_DUVIDA_REGISTRADA', `Operador ${quem} informou o nº ${numeroInf} do Portal (a confirmar via Consultar).`);
      res.json({ success: true, data: { id, status: 'REGISTRADA_LOCAL_PENDENTE', numero: numeroInf } });
      return;
    }
    res.status(400).json({ success: false, message: "decisao inválida — use 'NAO_REGISTRADA' ou 'REGISTRADA' (com numero)." });
  } catch (e) { next(e); }
}

/** DELETE /api/due/:id — apaga SÓ rascunho/rejeitada sem número (nunca linha que chegou ao Portal). */
export async function deleteDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    // Nunca apaga linha que PODE ter chegado ao Portal. EM_DUVIDA é in-doubt → NÃO é deletável
    // (tem rota própria: resolver-duvida). `numero IS NULL` protege qualquer registro emitido.
    const del = await db.query(`DELETE FROM due WHERE id = $1 AND status IN ('RASCUNHO','REJEITADA','ERRO') AND numero IS NULL RETURNING id`, [id]);
    if (!del.rowCount) {
      const existe = (await db.query(`SELECT status, numero FROM due WHERE id = $1`, [id])).rows[0];
      if (!existe) { res.status(404).json({ success: false, message: 'DU-E não encontrada.' }); return; }
      const dica = existe.status === 'EM_DUVIDA' ? ' Use "resolver dúvida" (confirme no Portal se registrou).' : ' Registros que chegaram ao Portal são preservados.';
      res.status(409).json({ success: false, message: `DU-E com status ${existe.status}${existe.numero ? ` e número ${existe.numero}` : ''} não pode ser excluída.${dica}` });
      return;
    }
    res.json({ success: true });
  } catch (e) { next(e); }
}
