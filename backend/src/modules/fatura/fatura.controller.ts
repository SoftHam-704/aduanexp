import { Request, Response, NextFunction } from 'express';
import { marcaEfetivaSql } from '../../shared/utils/marca-item';

// Fatura Agregada (Fatura Comercial Agregada) — Fase 2.
// 1 fatura : N processos (vendas). Pode misturar processos de várias indústrias.
// "Processar" = somatória dos processos selecionados. Ao salvar, cada processo recebe
// numero_fatura (+ fatura_agregada_id). Disponíveis = processos SEM fatura comercial.

const HEADER_COLS = [
  'numero', 'data', 'destinatario_id', 'volumes_total', 'quantidade_total',
  'peso_bruto', 'peso_liquido', 'valor_total', 'marcas', 'especies', 'observacoes', 'condicao_pagamento',
];
const norm = (v: any) => (v === '' ? null : v);

/** GET /api/faturas — lista as faturas agregadas. */
export async function listFaturas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT fa.id, fa.numero, to_char(fa.data,'DD/MM/YYYY') AS data, fa.data AS data_iso,
             fa.peso_bruto, fa.peso_liquido, fa.valor_total, cl.razao_social AS destinatario_nome,
             (SELECT count(*) FROM processos p WHERE p.fatura_agregada_id = fa.id)::int AS processos
      FROM faturas_agregadas fa LEFT JOIN clientes cl ON cl.id = fa.destinatario_id
      WHERE fa.ativo = true ORDER BY fa.data DESC NULLS LAST, fa.numero DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** Sequência da fatura: NN/AAAA, própria de cada ano, reiniciando em 1 na virada
 *  (ofício do dono, 2026-08-01: "é sequencial mas volta ao número 1 no início de cada ano").
 *  Vive aqui em UM lugar só: havia duas cópias — a da rota e a da sugestão — e elas já tinham
 *  divergido (a sugestão devolvia "1/2026" enquanto a rota devolvia "01/2026"). */
async function proximoNumeroFatura(db: any, ano: number): Promise<string> {
  const r = await db.query(`
    SELECT COALESCE(MAX(split_part(numero,'/',1)::int),0)+1 AS prox
      FROM faturas_agregadas
     WHERE split_part(numero,'/',2) = $1
       -- O nº é editável na tela. Sem esta guarda, UMA fatura fora do padrão (ex.: "A/2026")
       -- fazia o ::int explodir e a numeração parava de funcionar pelo ANO INTEIRO.
       AND split_part(numero,'/',1) ~ '^[0-9]+$'`, [String(ano)]);
  return `${String(r.rows[0].prox).padStart(2, '0')}/${ano}`;
}

/** GET /api/faturas/proximo-numero — sequência própria por ano (NN/AAAA). */
export async function proximoNumero(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const proximo = await proximoNumeroFatura(req.db!, new Date().getFullYear());
    res.json({ success: true, data: { proximo } });
  } catch (e) { next(e); }
}

/** GET /api/faturas/processos-disponiveis[?fatura_id=] — só processos SEM fatura comercial (+ os da própria fatura ao editar). */
export async function processosDisponiveis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const fid = String(req.query.fatura_id || '') || null;
    const rows = (await req.db!.query(`
      -- 14/08/2026 (mesma correção do chaveamento): a tela rotula esta linha como a NOTA, então
      -- precisa vir o nº da NF-e AUTORIZADA, não o do processo. Os dois eram iguais até a
      -- reemissão passar a avançar a série fiscal (processo 17370 → NF-e 17374); a partir daí o
      -- operador procura na lista o número que a SEFAZ autorizou e não encontra — o processo
      -- está lá, exibindo o número velho. p.numero segue disponível para conferência.
      SELECT p.id, p.numero, p.numero_nota, ns.numero AS nfe_numero,
             p.crt, to_char(p.data,'DD/MM/YYYY') AS data, p.total_nota,
             p.fatura_agregada_id, p.numero_fatura, c.razao_social AS cliente_nome
      FROM processos p JOIN clientes c ON c.id = p.cliente_id
      LEFT JOIN LATERAL (
        SELECT x.numero FROM nfes_saida x
         WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'AUTORIZADA'
         ORDER BY x.criado_em DESC LIMIT 1) ns ON true
      WHERE p.ativo = true
        -- Ofício do dono (2026-08-01), mesma regra já aplicada a MIC e CRT: editando, aparecem
        -- SÓ os processos DESTA fatura; em fatura nova, só os que ainda não têm fatura.
        -- Antes devolvia "os meus + todos os livres", misturando fechado com solto.
        --
        -- 🔴 CORRIGIDO 06/08/2026: a condição também exigia NULLIF(p.numero_fatura,'') IS NULL,
        -- e numero_fatura é o campo de TEXTO que o operador digita na aba DUE/CRT do processo.
        -- O João anotou "57/2026" nos 10 processos (o número da fatura no controle deles) e
        -- TODOS sumiram da lista — a tela dizia "Nenhum processo disponível" com 9 NF-es
        -- autorizadas esperando fatura. Terceira ocorrência do mesmo defeito no dia (CRT no Hub,
        -- rascunho da DU-E, agora aqui): campo de texto editável usado como fonte de verdade
        -- no lugar da relação. Quem manda é fatura_agregada_id, que só a fatura cria.
        -- O texto continua vindo no retorno, para a tela avisar sem esconder o processo.
        AND (($1::uuid IS NULL AND p.fatura_agregada_id IS NULL)
             OR p.fatura_agregada_id = $1::uuid)
      ORDER BY p.numero`, [fid])).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** POST /api/faturas/sugestao { processo_ids } — "Processar": consolida os processos selecionados. */
export async function sugestao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const ids: string[] = req.body?.processo_ids || [];
    if (!ids.length) { res.json({ success: true, data: {} }); return; }
    const procs = (await db.query(`
      SELECT p.cliente_id, p.total_nota, to_char(p.data,'DD/MM/YYYY') AS data, to_char(p.data,'YYYY-MM-DD') AS data_iso
      FROM processos p WHERE p.id = ANY($1::uuid[])`, [ids])).rows;
    if (!procs.length) { res.json({ success: true, data: {} }); return; }
    // Marcas e Espécies vêm da aba Volumes do processo (processo_volumes), distintas.
    const vol = (await db.query(`
      SELECT COALESCE(SUM(v.quantidade),0) AS volumes, COALESCE(SUM(v.peso_bruto),0) AS pb, COALESCE(SUM(v.peso_liquido),0) AS pl,
             string_agg(DISTINCT NULLIF(upper(v.especie),''), '/') AS especies,
             string_agg(DISTINCT NULLIF(upper(v.marca),''), '/') AS marcas
      FROM processo_volumes v WHERE v.processo_id = ANY($1::uuid[])`, [ids])).rows[0];
    const qtd = (await db.query(`SELECT COALESCE(SUM(quantidade),0) AS q FROM itens_processo WHERE processo_id = ANY($1::uuid[])`, [ids])).rows[0];
    const clientes = [...new Set(procs.map((p: any) => p.cliente_id).filter(Boolean))];
    const numeroSugerido = await proximoNumeroFatura(db, new Date().getFullYear());
    // data_iso agora é texto 'YYYY-MM-DD': ordena cronologicamente e não precisa de recorte.
    const datas = (procs.map((p: any) => p.data_iso).filter(Boolean) as string[]).sort();
    res.json({ success: true, data: {
      numero: numeroSugerido,
      data: datas.length ? datas[datas.length - 1] : null,
      destinatario_id: clientes.length === 1 ? clientes[0] : null,
      volumes_total: Number(vol.volumes) || null,
      quantidade_total: Number(qtd.q) || null,
      peso_bruto: Number(vol.pb) || null,
      peso_liquido: Number(vol.pl) || null,
      valor_total: Number(procs.reduce((s: number, p: any) => s + Number(p.total_nota || 0), 0).toFixed(2)) || null,
      marcas: vol.marcas || '',
      especies: vol.especies || 'VOLUMES',
    } });
  } catch (e) { next(e); }
}

// Valor por extenso (pt-BR, reais/centavos).
function porExtenso(valor: number): string {
  const u = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const c = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const tresc = (n: number): string => {
    if (n === 0) return '';
    if (n === 100) return 'cem';
    const parts: string[] = [];
    const cen = Math.floor(n / 100), dez = Math.floor((n % 100) / 10), un = n % 10;
    if (cen) parts.push(c[cen]);
    if (n % 100 < 20 && n % 100 > 0) parts.push(u[n % 100]);
    else { if (dez) parts.push(d[dez]); if (un) parts.push(u[un]); }
    return parts.join(' e ');
  };
  const inteiro = Math.floor(valor); const cent = Math.round((valor - inteiro) * 100);
  const grupos: string[] = [];
  const milhao = Math.floor(inteiro / 1_000_000), milhar = Math.floor((inteiro % 1_000_000) / 1000), resto = inteiro % 1000;
  if (milhao) grupos.push(`${milhao === 1 ? 'um milhão' : tresc(milhao) + ' milhões'}`);
  if (milhar) grupos.push(`${milhar === 1 ? 'mil' : tresc(milhar) + ' mil'}`);
  if (resto) grupos.push(tresc(resto));
  let txt = grupos.join(' e ') || 'zero';
  txt += inteiro === 1 ? ' real' : ' reais';
  if (cent) txt += ` e ${tresc(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`;
  return txt.toUpperCase();
}

// Amount in words (English) — usado no Remision (remito PY). Ex.: "Two Hundred ... Dollar and Twenty Five cents."
function inWords(valor: number): string {
  const u = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const d = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const tresc = (n: number): string => {
    const parts: string[] = [];
    const cen = Math.floor(n / 100), rem = n % 100;
    if (cen) parts.push(`${u[cen]} Hundred`);
    if (rem) {
      let r = '';
      if (rem < 20) r = u[rem];
      else { r = d[Math.floor(rem / 10)]; if (rem % 10) r += `-${u[rem % 10]}`; }
      parts.push(parts.length ? `and ${r}` : r);
    }
    return parts.join(' ');
  };
  const inteiro = Math.floor(valor); const cent = Math.round((valor - inteiro) * 100);
  const grupos: string[] = [];
  const milhao = Math.floor(inteiro / 1_000_000), milhar = Math.floor((inteiro % 1_000_000) / 1000), resto = inteiro % 1000;
  if (milhao) grupos.push(`${tresc(milhao)} Million`);
  if (milhar) grupos.push(`${tresc(milhar)} Thousand`);
  if (resto) grupos.push(tresc(resto));
  let txt = grupos.join(', ') || 'Zero';
  txt += inteiro === 1 ? ' Dollar' : ' Dollar';
  if (cent) txt += ` and ${tresc(cent)} cents`;
  return `${txt}.`;
}

/** GET /api/faturas/:id/print-doc — dados da Fatura Comercial (itens agrupados por NCM + totais + extenso). */
export async function getFaturaPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const fa = (await db.query(`
      SELECT fa.*, to_char(fa.data,'DD/MM/YYYY') AS data_fmt, fa.data AS data_iso,
             cl.razao_social AS dest_nome, cl.documento AS dest_doc, cl.endereco AS dest_end, cl.numero AS dest_num,
             cl.bairro AS dest_bairro, cl.cidade AS dest_cidade, cl.uf AS dest_uf, pa.nome_pt AS dest_pais
      FROM faturas_agregadas fa LEFT JOIN clientes cl ON cl.id = fa.destinatario_id
      LEFT JOIN public.paises pa ON pa.id = cl.pais_id WHERE fa.id = $1`, [id])).rows[0];
    if (!fa) { res.status(404).json({ success: false, message: 'Fatura não encontrada.' }); return; }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const itens = (await db.query(`
      -- UAT 2026-08-01: a linha MISTURAVA os dois pares — quantidade COMERCIAL com unidade e
      -- preço TRIBUTÁVEIS. Saía impresso "100 KG x 19,16279 = 2.472,00": não multiplica, e diz
      -- que o peso é 100 kg quando o peso real são 129 kg (comercial = 100 PEC x 24,72).
      -- Fatura comercial é documento de VENDA: quantidade, unidade e preço do par COMERCIAL,
      -- os três coerentes entre si. O peso continua nos totais (Peso bruto / Peso líq. total).
      SELECT ip.ncm, ip.descricao, ip.unidade AS und, ip.numero_lote AS lote,
             ip.quantidade, ip.valor_unitario AS vl_unit, ip.valor_total,
            (SELECT string_agg(DISTINCT ${marcaEfetivaSql()}, '/') FROM consumo_entrada ce JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id WHERE ce.item_processo_id = ip.id) AS marca
      FROM itens_processo ip JOIN processos p ON p.id = ip.processo_id
      WHERE p.fatura_agregada_id = $1 ORDER BY ip.ncm NULLS LAST, ip.descricao`, [id])).rows;
    const map = new Map<string, any[]>();
    for (const it of itens) { const k = it.ncm || '—'; if (!map.has(k)) map.set(k, []); map.get(k)!.push(it); }
    const grupos = [...map.entries()].map(([ncm, its]) => ({
      ncm,
      itens: its.map((x: any) => ({ quant: Number(x.quantidade), und: x.und || '', lote: x.lote || '', marca: x.marca || '', descricao: x.descricao, vl_unit: Number(x.vl_unit), total: Number(x.valor_total) })),
      sub_qtd: its.reduce((s: number, x: any) => s + Number(x.quantidade || 0), 0),
      sub_total: its.reduce((s: number, x: any) => s + Number(x.valor_total || 0), 0),
    }));
    // Incoterm vem dos processos da fatura (distintos); condição de pagamento é digitada na fatura (11/11/2026,
    // pedido da agência no Paraguai: "Agregar Incoterms y si es a plazo o contado").
    const incoterm = (await db.query(`SELECT string_agg(DISTINCT inc.codigo, ' / ') AS c FROM processos p JOIN public.incoterms inc ON inc.id = p.incoterm_id WHERE p.fatura_agregada_id = $1`, [id])).rows[0]?.c || '';
    const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    const dias = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const dt = fa.data_iso ? new Date(fa.data_iso) : null;
    const dataExt = dt ? `${dias[dt.getUTCDay()]}, ${dt.getUTCDate()} de ${meses[dt.getUTCMonth()]} de ${dt.getUTCFullYear()}` : '';
    res.json({ success: true, data: {
      numero: fa.numero, data: fa.data_fmt, data_extenso: dataExt, local: em.cidade || '',
      remitente: { nome: em.razao_social, endereco: [em.endereco, em.numero].filter(Boolean).join(', '), bairro: em.bairro,
        cep: em.cep, cidade: em.cidade, uf: em.uf, cnpj: em.cnpj, ie: em.ie },
      destinatario: { nome: fa.dest_nome, ruc: fa.dest_doc || '', endereco: [fa.dest_end, fa.dest_num].filter(Boolean).join(', '),
        cidade: fa.dest_cidade, uf: fa.dest_uf, pais: fa.dest_pais },
      grupos,
      quantidade_total: Number(fa.quantidade_total || 0), volumes_total: Number(fa.volumes_total || 0),
      especies: fa.especies || '', marcas: fa.marcas || '',
      peso_bruto: Number(fa.peso_bruto || 0), peso_liquido: Number(fa.peso_liquido || 0),
      valor_total: Number(fa.valor_total || 0), valor_extenso: porExtenso(Number(fa.valor_total || 0)),
      // Observação digitada na fatura — sai impressa em negrito abaixo da observação automática
      // (pedido do operador, 06/08/2026). A query faz `SELECT fa.*`, mas esta resposta monta um
      // objeto NOVO campo a campo: o que não estiver listado aqui não chega à tela.
      observacoes: fa.observacoes || '',
      incoterm, condicao_pagamento: fa.condicao_pagamento || '',
    } });
  } catch (e) { next(e); }
}

/** GET /api/faturas/:id/packlist — Pack List / Remision (lista corrida c/ EAN, sem agrupar por NCM). */
export async function getFaturaPackList(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const fa = (await db.query(`
      SELECT fa.*, to_char(fa.data,'DD/MM/YYYY') AS data_fmt,
             cl.razao_social AS dest_nome, cl.documento AS dest_doc, cl.endereco AS dest_end, cl.numero AS dest_num,
             cl.bairro AS dest_bairro, cl.cidade AS dest_cidade, cl.uf AS dest_uf, pa.nome_pt AS dest_pais
      FROM faturas_agregadas fa LEFT JOIN clientes cl ON cl.id = fa.destinatario_id
      LEFT JOIN public.paises pa ON pa.id = cl.pais_id WHERE fa.id = $1`, [id])).rows[0];
    if (!fa) { res.status(404).json({ success: false, message: 'Fatura não encontrada.' }); return; }
    const em = (await db.query(`
      SELECT ce.razao_social, ce.cnpj, ce.inscricao_estadual AS ie, ce.endereco, ce.numero, ce.bairro, ce.cep, ce.uf, ci.nome AS cidade
      FROM config_emitente ce LEFT JOIN public.cidades ci ON ci.codigo_ibge = ce.municipio_ibge LIMIT 1`)).rows[0] || {};
    const itens = (await db.query(`
      -- UAT 2026-08-01: a linha MISTURAVA os dois pares — quantidade COMERCIAL com unidade e
      -- preço TRIBUTÁVEIS. Saía impresso "100 KG x 19,16279 = 2.472,00": não multiplica, e diz
      -- que o peso é 100 kg quando o peso real são 129 kg (comercial = 100 PEC x 24,72).
      -- Fatura comercial é documento de VENDA: quantidade, unidade e preço do par COMERCIAL,
      -- os três coerentes entre si. O peso continua nos totais (Peso bruto / Peso líq. total).
      SELECT ip.ncm, ip.descricao, ip.unidade AS und, ip.numero_lote AS lote,
             ip.quantidade, ip.valor_unitario AS vl_unit, ip.valor_total,
             pr.codigo_barras AS ean,
             (SELECT string_agg(DISTINCT ${marcaEfetivaSql()}, '/') FROM consumo_entrada ce JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id WHERE ce.item_processo_id = ip.id) AS marca
      FROM itens_processo ip JOIN processos p ON p.id = ip.processo_id
      LEFT JOIN produtos pr ON pr.id = ip.produto_id
      WHERE p.fatura_agregada_id = $1 ORDER BY ip.ncm NULLS LAST, ip.descricao`, [id])).rows;
    const total = Number(fa.valor_total || 0);
    res.json({ success: true, data: {
      numero: fa.numero, data: fa.data_fmt,
      remitente: { nome: em.razao_social, endereco: [em.endereco, em.numero].filter(Boolean).join(', '), bairro: em.bairro,
        cep: em.cep, cidade: em.cidade, uf: em.uf, cnpj: em.cnpj, ie: em.ie },
      destinatario: { nome: fa.dest_nome, ruc: fa.dest_doc || '', endereco: [fa.dest_end, fa.dest_num].filter(Boolean).join(', '),
        cidade: fa.dest_cidade, uf: fa.dest_uf, pais: fa.dest_pais },
      itens: itens.map((x: any) => ({
        quant: Number(x.quantidade), und: x.und || '', ncm: x.ncm || '', ean: x.ean || '',
        descricao: x.descricao, lote: x.lote || '', marca: x.marca || '', vl_unit: Number(x.vl_unit), total: Number(x.valor_total),
      })),
      cantidad: Number(fa.quantidade_total || 0), especies: fa.especies || '', marcas: fa.marcas || '',
      peso_bruto: Number(fa.peso_bruto || 0), peso_liquido: Number(fa.peso_liquido || 0),
      valor_total: total, valor_extenso_pt: porExtenso(total), valor_extenso_en: inWords(total),
    } });
  } catch (e) { next(e); }
}

async function carregarFatura(db: any, id: string) {
  const fa = (await db.query(`
    SELECT fa.*, cl.razao_social AS destinatario_nome FROM faturas_agregadas fa
    LEFT JOIN clientes cl ON cl.id = fa.destinatario_id WHERE fa.id = $1`, [id])).rows[0];
  if (!fa) return null;
  fa.processos = (await db.query(`SELECT id, numero, numero_nota, crt, to_char(data,'DD/MM/YYYY') AS data, total_nota FROM processos WHERE fatura_agregada_id = $1 ORDER BY numero`, [id])).rows;
  return fa;
}

/** GET /api/faturas/:id */
export async function getFatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const fa = await carregarFatura(req.db!, req.params.id);
    if (!fa) { res.status(404).json({ success: false, message: 'Fatura não encontrada.' }); return; }
    res.json({ success: true, data: fa });
  } catch (e) { next(e); }
}

/** Vincula os processos à fatura (numero_fatura + fatura_agregada_id). */
async function vincular(c: any, faId: string, numero: string, procIds: string[]) {
  await c.query(`UPDATE processos SET numero_fatura = NULL, fatura_agregada_id = NULL, atualizado_em = now() WHERE fatura_agregada_id = $1`, [faId]);
  for (const pid of procIds) await c.query(`UPDATE processos SET numero_fatura = $1, fatura_agregada_id = $2, atualizado_em = now() WHERE id = $3`, [numero, faId, pid]);
}

/** POST /api/faturas — cria e vincula os processos. */
export async function createFatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const body = req.body || {};
    if (!String(body.numero || '').trim()) { res.status(400).json({ success: false, message: 'Informe o número da fatura.' }); return; }
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    const id = await db.transaction(async (c: any) => {
      // A-04 (mesma classe do nº do processo): proximo-numero faz MAX(seq)+1 e NÃO é atômico —
      // dois operadores gravando no mesmo instante leem o mesmo MAX. Serializa por tenant.
      await c.query("SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':faturas_numero'))");
      const ins = await c.query(`INSERT INTO faturas_agregadas (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, cols.map((k) => norm(body[k])));
      const faId = ins.rows[0].id;
      if (Array.isArray(body.processo_ids)) await vincular(c, faId, body.numero, body.processo_ids);
      return faId;
    });
    res.json({ success: true, data: await carregarFatura(db, id) });
  } catch (e: any) {
    // A-10 (UAT 2026-08-01): sem esta tradução o número repetido subia como 500 com a mensagem
    // crua do Postgres e o operador perdia o formulário inteiro. Aconteceu ao vivo no MIC.
    if (e?.code === '23505') {
      res.status(409).json({ success: false, error: 'NUMERO_FATURA_DUPLICADO',
        message: 'Já existe fatura com o número informado. Confira a numeração e tente de novo.' });
      return;
    }
    next(e);
  }
}

/** PUT /api/faturas/:id */
export async function updateFatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params; const body = req.body || {};
    const cols = HEADER_COLS.filter((k) => body[k] !== undefined);
    await db.transaction(async (c: any) => {
      if (cols.length) {
        const set = cols.map((k, i) => `${k} = $${i + 1}`).join(', ');
        await c.query(`UPDATE faturas_agregadas SET ${set}, atualizado_em = now() WHERE id = $${cols.length + 1}`, [...cols.map((k) => norm(body[k])), id]);
      }
      if (Array.isArray(body.processo_ids)) await vincular(c, id, body.numero, body.processo_ids);
    });
    const fa = await carregarFatura(db, id);
    if (!fa) { res.status(404).json({ success: false, message: 'Fatura não encontrada.' }); return; }
    res.json({ success: true, data: fa });
  } catch (e) { next(e); }
}

/** DELETE /api/faturas/:id — desvincula processos e exclui. */
export async function deleteFatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    await db.transaction(async (c: any) => {
      await vincular(c, id, '', []);
      await c.query(`DELETE FROM faturas_agregadas WHERE id = $1`, [id]);
    });
    res.json({ success: true });
  } catch (e) { next(e); }
}
