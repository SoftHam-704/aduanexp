import { Request, Response, NextFunction } from 'express';
import { custoAdicionalDoXml, recalcularCustoEVenda } from './custo-adicional';
import { parseNFe, diagnosticarNFe, ehEntradaPropria, contraparteNFe } from './nfe-xml';
import { acharContaPagarDuplicada } from '../../shared/utils/conta-pagar-duplicada';
import * as acbr from '../../services/acbr.service';
import type { Ambiente } from '../../services/acbr.service';
import { marcaEfetivaSql } from '../../shared/utils/marca-item';

// exportados (também usados por processos.controller.ts na defesa em profundidade do T1)
export const digits = (s: string) => String(s || '').replace(/\D/g, '');
export const maskCnpj = (d: string) => d.length === 14
  ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d;
const ambDe = (a: any): Ambiente => (Number(a) === 1 ? 'producao' : 'homologacao');

async function emitenteAcbr(req: Request): Promise<{ cnpj: string; ambiente: Ambiente; dist_ultimo_nsu: number }> {
  const r = await req.db!.query(`SELECT cnpj, ambiente, COALESCE(dist_ultimo_nsu,0) AS nsu FROM config_emitente WHERE singleton = true LIMIT 1`);
  const row = r.rows[0] || {};
  return { cnpj: digits(row.cnpj || (req.user as any)?.cnpj || ''), ambiente: ambDe(row.ambiente), dist_ultimo_nsu: Number(row.nsu) || 0 };
}

async function acharOuCriarFornecedor(client: any, emit: { cnpj: string; nome: string; ie: string; uf: string }): Promise<string> {
  const d = digits(emit.cnpj);
  if (d) {
    const f = await client.query(`SELECT id FROM fornecedores WHERE regexp_replace(cnpj,'[^0-9]','','g') = $1 LIMIT 1`, [d]);
    if (f.rows.length) return f.rows[0].id;
  }
  const ins = await client.query(
    `INSERT INTO fornecedores (cnpj, tipo, inscricao_estadual, nome, uf) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [d ? maskCnpj(d) : null, d.length === 14 ? 'J' : 'F', emit.ie || null, emit.nome || 'FORNECEDOR (importado)', emit.uf || null]);
  return ins.rows[0].id;
}

interface ImportOpts { origem?: string; nsu?: number | null; percentual_acrescimo?: number; custo_adicional?: number | null; id_plano_contas?: any; id_centro_custo?: any; }

/** Motor de importação reutilizável (upload, distribuição, chave). Retorna {duplicada}|{id,...}.
 *  Regra do dono: a compra SEMPRE alimenta o Contas a Pagar no ato; e o % de acréscimo (margem
 *  de exportação) é gravado na ENTRADA → valor de VENDA = custo × (1+%). */

/** Marca GRAVADA no item na importação: só a do VOLUME da NF-e (vol/marca). O restante (marca padrão do fornecedor,
    nome do emitente) é calculado na leitura — ver shared/utils/marca-item.ts — para que mudar o cadastro valha
    também para as faturas já existentes. */
function marcaDoVolume(nf: { vol?: { marca?: string } }): string | null {
  const vol = String(nf.vol?.marca || '').trim();
  return vol && !/^(S\/?M|SEM MARCA|N\/?A|S\/?N|-+|\.+)$/i.test(vol) ? vol.slice(0, 60) : null;
}

export async function importarNFe(db: any, xml: string, opts: ImportOpts = {}): Promise<any> {
  const nf = parseNFe(xml);
  // ── UAT 2026-08-01 / T1 — TRANCA ÚNICA DE ENTRADA ────────────────────────────
  // Esta função é o portão comum dos 4 caminhos de importação (upload avulso em
  // Compras, distribuição SEFAZ, consulta por chave, e "Importar XML" no Processo).
  // Guardar a checagem aqui garante que NENHUM caminho fique de fora — a versão
  // anterior protegia só o caminho do Processo, deixando aberto justamente o mais usado.
  // Não existe caso legítimo de importar NF-e endereçada a OUTRA empresa.
  // Roda ANTES do dedup e de qualquer escrita. Se config_emitente não estiver
  // preenchida não há como comparar → não bloqueia (não inventa impedimento).
  const emitCfg = await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`);
  const tenantCnpj = digits(emitCfg.rows[0]?.cnpj || '');
  const destCnpj = digits(nf.dest?.cnpj || '');
  // Exceção ÚNICA e estreita (23/10/2026): NF-e de ENTRADA PRÓPRIA — emitida pelo próprio tenant
  // (tpNF=0) contra o vendedor, documento de aquisição do bem que sai em exportação direta 7102.
  // Nesse caso o destinatário é o vendedor, e o "fornecedor" passa a ser ele. Ver nfe-xml.ts.
  const propria = ehEntradaPropria(nf, tenantCnpj);
  const parte = contraparteNFe(nf, tenantCnpj);
  if (tenantCnpj && destCnpj && tenantCnpj !== destCnpj && !propria) {
    throw new Error(`Esta NF-e é destinada a ${maskCnpj(destCnpj)}, não à empresa deste tenant (${maskCnpj(tenantCnpj)}). XML incorreto.`);
  }
  const pct = Number(opts.percentual_acrescimo) || 0;
  // Custo adicional (03/09/2026): frete + seguro + outras + IPI + ST − desconto do XML. O
  // operador pode sobrepor com o valor real da carga — ver custo-adicional.ts.
  const custoXml = custoAdicionalDoXml(nf as any);
  const custoAdic = opts.custo_adicional != null ? Math.max(0, Number(opts.custo_adicional) || 0) : custoXml;
  // UAT com o João (05/08/2026): a margem informada era DESCARTADA quando a nota já estava
  // no estoque — o `return` de duplicata saía antes de o `pct` ser usado (ele só entrava no
  // INSERT lá embaixo). Como o botão "Importar XML" DENTRO do processo é o mais usado e a
  // nota costuma já ter entrado por Compras, na prática a margem quase nunca era aplicada.
  // Decisão do dono: aplicar quando a nota está SEM margem; se já tiver outra, avisar e
  // NÃO sobrescrever — a nota pode estar vinculada a outros processos já precificados.
  const dup = await db.query(`SELECT id, percentual_acrescimo FROM notas_entrada WHERE chave = $1`, [nf.chave]);
  if (dup.rows.length) {
    const notaId = dup.rows[0].id;
    const atual = Number(dup.rows[0].percentual_acrescimo) || 0;
    if (pct > 0 && atual === 0) {
      await aplicarAcrescimoNota(db, notaId, pct);
      return { duplicada: true, id: notaId, chave: nf.chave, margem_aplicada: pct };
    }
    if (pct > 0 && atual > 0 && Math.abs(atual - pct) > 1e-9) {
      return { duplicada: true, id: notaId, chave: nf.chave, margem_atual: atual,
        aviso: `Esta nota já está no estoque com margem de ${atual}% — o valor informado (${pct}%) NÃO foi aplicado. Para trocar, use Compras › margem da nota.` };
    }
    return { duplicada: true, id: notaId, chave: nf.chave, margem_atual: atual };
  }

  return db.transaction(async (client: any) => {
    const fornecedorId = await acharOuCriarFornecedor(client, parte);
    let contaPagarId: number | null = null;
    const venc1 = nf.duplicatas[0]?.vencimento || nf.data_emissao;
    // 22/10/2026: se o financeiro já lançou esta nota à mão (mesmo doc, valor e vencimento), a
    // nota passa a apontar para ESSA conta em vez de criar outra — era a dívida contada em dobro.
    // Conta que já pertence a outra nota (veio_de_xml) não é reaproveitada.
    const jaLancada = await acharContaPagarDuplicada(client, {
      numero_documento: nf.numero || nf.chave, valor_total: nf.valor_total || 0, data_vencimento: venc1 });
    if (jaLancada && !jaLancada.veio_de_xml) contaPagarId = jaLancada.id;
    // 15/12/2026: nota SEM cobrança no XML (tPag 90, sem duplicata — bonificação) NÃO gera conta a pagar; os itens entram no estoque do mesmo jeito.
    if (contaPagarId == null && !nf.sem_cobranca) { // compra COM cobrança gera conta a pagar (custo do fabricante) no ato
      const cp = await client.query(
        `INSERT INTO fin_contas_pagar (descricao,id_fornecedor,numero_documento,valor_total,data_emissao,data_vencimento,id_plano_contas,id_centro_custo)
         VALUES ($1,NULL,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [`NF ${nf.numero} · ${parte.nome}`.slice(0, 200), nf.numero || nf.chave, nf.valor_total || 0, nf.data_emissao, venc1, opts.id_plano_contas || null, opts.id_centro_custo || null]);
      contaPagarId = cp.rows[0].id;
      const dups = nf.duplicatas.length ? nf.duplicatas : [{ numero: '1', vencimento: venc1, valor: nf.valor_total }];
      let k = 1;
      for (const dp of dups) await client.query(`INSERT INTO fin_parcelas_pagar (id_conta_pagar,numero_parcela,valor,data_vencimento) VALUES ($1,$2,$3,$4)`, [contaPagarId, k++, Number(dp.valor) || 0, dp.vencimento || venc1]);
    }
    const ne = await client.query(
      `INSERT INTO notas_entrada
        (chave,numero,serie,fornecedor_id,data_emissao,valor_total,valor_produtos,bc_icms,valor_icms,valor_ipi,modalidade_frete,natureza,xml_conteudo,origem,nsu,emitente_cnpj,emitente_nome,emitente_ie,conta_pagar_id,percentual_acrescimo,custo_adicional,custo_adicional_xml)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
      [nf.chave, nf.numero, nf.serie || null, fornecedorId, nf.data_emissao, nf.valor_total, nf.valor_produtos, nf.bc_icms, nf.valor_icms, nf.valor_ipi, nf.modalidade_frete, nf.natureza || null, xml, opts.origem || 'MANUAL', opts.nsu || null, maskCnpj(digits(parte.cnpj)) || null, parte.nome || null, parte.ie || null, contaPagarId, pct,
       // O operador pode ter ajustado o custo na tela ANTES de importar (caminhão que quebrou,
       // taxa de despachante). Sem ajuste, vale o que o XML trouxe.
       custoAdic, custoXml]);
    const notaId = ne.rows[0].id;
    // Marca por item (fatura agregada, 11/11/2026): grava só a do volume; o resto é calculado na leitura.
    const marcaNota = marcaDoVolume(nf as any);
    for (const it of nf.itens) {
      let produtoId: string | null = null;
      if (it.codigo_fornecedor) {
        const p = await client.query(`SELECT id FROM produtos WHERE codigo_fabrica = $1 AND fornecedor_id = $2 LIMIT 1`, [it.codigo_fornecedor, fornecedorId]);
        if (p.rows.length) produtoId = p.rows[0].id;
      }
      // UAT 2026-08-01: unidade_trib/quantidade_trib (uTrib/qTrib do XML) — onde mora o PESO
      // real do item. Aditivo: notas legadas sem uTrib gravam NULL (fallback fica a cargo de
      // vincularCore, que usa a unidade/quantidade comercial quando isto vier vazio).
      await client.query(
        `INSERT INTO notas_entrada_itens (nota_entrada_id,produto_id,numero_item,codigo_fornecedor,descricao,ncm,cfop,unidade,quantidade,valor_unitario,valor_total,valor_icms,valor_ipi,unidade_trib,quantidade_trib,marca)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [notaId, produtoId, it.numero_item, it.codigo_fornecedor || null, it.descricao || null, it.ncm || null, it.cfop || null, it.unidade || null, it.quantidade, it.valor_unitario, it.valor_total, it.valor_icms, it.valor_ipi, it.unidade_trib || null, it.quantidade_trib || null, marcaNota]);
    }
    // valor de VENDA = (produto + rateio do custo adicional) × (1 + %/100).
    // 03/09/2026: antes a margem incidia sobre o valor do produto PURO e o frete/IPI da nota
    // ficava de fora — era isso que o operador refazia à mão. Agora o rateio é do sistema.
    await recalcularCustoEVenda(client, notaId);
    return { id: notaId, conta_pagar_id: contaPagarId, itens: nf.itens.length, chave: nf.chave, sem_cobranca: nf.sem_cobranca };
  });
}

/** POST /api/compras/importar — upload manual de XML. */
/** POST /api/compras/preview — só parseia o XML (sem salvar), p/ a tela escolher itens.
 *  UAT 2026-08-01: recebe opcionalmente `processo_id` (a tela do processo manda) p/ o diagnóstico
 *  T2 (fornecedor do memorando) fazer sentido; sem ele, T2 fica sempre OK (nada pra comparar). */
export async function parsePreview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { xml, processo_id } = req.body as Record<string, any>;
    if (!xml || typeof xml !== 'string') { res.status(400).json({ success: false, message: 'Envie o conteúdo do XML.' }); return; }
    let nf: any;
    try { nf = parseNFe(xml); } catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'XML inválido.' }); return; }
    const ex = await req.db!.query(`SELECT id, percentual_acrescimo FROM notas_entrada WHERE chave = $1 LIMIT 1`, [nf.chave]);

    const emitCfg = await req.db!.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`);
    const tenantCnpj = emitCfg.rows[0]?.cnpj || '';
    let memorandoFornecedorCnpj = '';
    if (processo_id) {
      const mf = await req.db!.query(
        `SELECT f.cnpj FROM processos p JOIN memorandos m ON m.id = p.memorando_id JOIN fornecedores f ON f.id = m.fornecedor_id WHERE p.id = $1`,
        [processo_id]);
      memorandoFornecedorCnpj = mf.rows[0]?.cnpj || '';
    }
    const diagnostico = diagnosticarNFe(nf, { tenantCnpj, memorandoFornecedorCnpj });
    // T1: não existe caso legítimo de importar NF-e endereçada a outra empresa — bloqueia aqui,
    // antes até do operador escolher os itens (nada foi gravado no preview).
    if (!diagnostico.destinatario_ok) {
      res.status(400).json({ success: false, message: `Esta NF-e é destinada a ${maskCnpj(digits(nf.dest.cnpj))}, não à empresa deste tenant (${maskCnpj(digits(tenantCnpj))}). XML incorreto.` });
      return;
    }
    // ── SALDO POR ITEM (14/08/2026) ─────────────────────────────────────────────────────────
    // O preview só lia o XML e devolvia a quantidade COMPRADA. A tela então marcava os itens
    // todos em 100% e o operador só descobria o problema no Confirmar, com a mensagem
    // "Quantidade (12) acima do saldo (0.0000) do item X" — citando um item que muitas vezes
    // nem estava visível na lista. Pior: vincularCore roda em transação, então UM item sem
    // saldo aborta o lote inteiro.
    //
    // Caso real que motivou: processo inteiro montado com a nota; um item não podia ser
    // exportado (NCM); ao refazer, TODOS os itens estavam com saldo zero (presos no primeiro
    // processo) e a tela não dava nenhuma pista disso.
    //
    // Agora o saldo vem junto e a tela decide o que dá para marcar. Nota AINDA NÃO importada
    // não tem linha em v_saldo_entrada — nesse caso o disponível é a própria quantidade do XML
    // (nada foi consumido ainda). Isto é SÓ LEITURA: quem valida de verdade continua sendo o
    // vincularCore, que relê o saldo com lock. A tela informa; o servidor decide.
    const jaImportada = ex.rows.length > 0;
    let saldoPorItem: Record<number, number> = {};
    if (jaImportada) {
      const sal = await req.db!.query(
        `SELECT nei.numero_item, v.qtd_em_estoque
           FROM notas_entrada_itens nei
           JOIN v_saldo_entrada v ON v.nota_entrada_item_id = nei.id
          WHERE nei.nota_entrada_id = $1`, [ex.rows[0].id]);
      saldoPorItem = Object.fromEntries(sal.rows.map((r: any) => [Number(r.numero_item), Number(r.qtd_em_estoque) || 0]));
    }
    const itens = (nf.itens || []).map((it: any) => {
      const n = Number(it.numero_item);
      // Sem linha de saldo numa nota já importada = item que não existe no estoque: 0 é a
      // leitura segura (não convida a marcar algo que o servidor vai recusar).
      const saldo = jaImportada ? (saldoPorItem[n] ?? 0) : Number(it.quantidade) || 0;
      return { ...it, saldo };
    });
    res.json({ success: true, data: {
      chave: nf.chave, numero: nf.numero, serie: nf.serie, data_emissao: nf.data_emissao,
      // Entrada própria: o "fornecedor" mostrado na tela é o VENDEDOR (destinatário da nota).
      emit: diagnostico.entrada_propria ? { ...nf.emit, ...contraparteNFe(nf, tenantCnpj) } : nf.emit,
      entrada_propria: !!diagnostico.entrada_propria,
      valor_produtos: nf.valor_produtos, valor_total: nf.valor_total,
      itens, ja_importada: jaImportada,
      // ── SUGESTÕES PARA A TELA (03/09/2026) ────────────────────────────────────────────────
      // `custo_adicional_xml`: frete + seguro + outras + IPI + ST − desconto que a nota trouxe.
      // `margem_padrao`: o % da empresa, de Configurações. O Amarildo ESQUECIA de informar a
      // margem, e nota importada com 0 vende pelo preço de custo — prejuízo silencioso.
      // Os dois são SUGESTÃO: a tela preenche, o operador ajusta. Vêm daqui e não de uma
      // chamada a /config/emitente porque aquela rota devolve certificado e dados fiscais que
      // a tela de compras não precisa ver.
      custo_adicional_xml: custoAdicionalDoXml(nf as any),
      // 05/10/2026 — Cosmos (Amarildo), processo 18085: "Importar XML" DENTRO do processo nunca
      // lia `margem_padrao` (o campo existia na resposta, mas o modal do processo não o usava —
      // diferente da tela de Compras, que já pré-preenche). Campo de margem nascia sempre em 0,
      // e vincular o SALDO RESTANTE de uma nota já importada (cenário comum: nota grande, um
      // processo pega uma parte, outro processo vem buscar o resto depois) era bloqueado por
      // "informe a margem" — mesmo a nota já tendo margem própria gravada, porque ninguém lia.
      // Prioridade: margem JÁ GRAVADA na nota (`ja_importada`) > padrão da empresa (nota nova).
      margem_padrao: jaImportada && Number(ex.rows[0].percentual_acrescimo) > 0
        ? Number(ex.rows[0].percentual_acrescimo)
        : Number((await req.db!.query(
            `SELECT COALESCE(margem_padrao_percentual,0) AS m FROM config_emitente WHERE singleton = true LIMIT 1`
          )).rows[0]?.m || 0),
      // Quantos itens ainda têm o que vincular — a tela usa para explicar o caso "nada sobrou"
      // em vez de mostrar uma lista inteira desmarcada sem dizer por quê.
      itens_com_saldo: itens.filter((it: any) => Number(it.saldo) > 0).length,
      diagnostico, // T2 (fornecedor) e T3 (CFOP fora de fim específico) — só aviso, tela decide.
    } });
  } catch (e) { next(e); }
}

export async function importarXml(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // 07/12/2026 (dono, 2º pedido): XML não entra sem margem — mesma regra da importação dentro do processo.
    if (!(Number(req.body.percentual_acrescimo) > 0)) { res.status(400).json({ success: false, error: 'MARGEM_OBRIGATORIA', message: 'Informe o (%) de margem antes de importar — sem ele o valor de venda sai igual ao de compra.' }); return; }
    const { xml } = req.body as Record<string, any>;
    if (!xml || typeof xml !== 'string') { res.status(400).json({ success: false, message: 'Envie o conteúdo do XML.' }); return; }
    let r;
    try { r = await importarNFe(req.db!, xml, { origem: 'MANUAL', percentual_acrescimo: req.body.percentual_acrescimo, custo_adicional: req.body.custo_adicional, id_plano_contas: req.body.id_plano_contas, id_centro_custo: req.body.id_centro_custo }); }
    catch (e: any) { res.status(400).json({ success: false, message: e.message }); return; }
    if (r.duplicada) { res.status(409).json({ success: false, message: 'Esta NF-e já foi importada (chave duplicada).', data: r }); return; }
    res.json({ success: true, message: `NF-e importada (${r.itens} item(ns))${r.conta_pagar_id ? ' + conta a pagar gerada' : r.sem_cobranca ? ' (nota sem cobrança: nenhuma conta a pagar gerada)' : ''}.`, data: r });
  } catch (e) { next(e); }
}

/** POST /api/compras/distribuicao/sincronizar — busca NF-e contra o CNPJ (NSU) e importa as completas. */
export async function sincronizarDistribuicao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { cnpj, ambiente, dist_ultimo_nsu } = await emitenteAcbr(req);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Configure o CNPJ do emitente antes (Configurações).' }); return; }
    try { await acbr.configurarDistribuicao(ambiente, cnpj); } catch { /* já habilitada / segue */ }

    let resp: any;
    try { resp = await acbr.distribuirNfe(ambiente, { cpf_cnpj: cnpj, tipo_consulta: 'dist-nsu', dist_nsu: dist_ultimo_nsu }); }
    catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'Falha na distribuição ACBr.' }); return; }

    const docs: any[] = resp?.documentos || [];
    let importadas = 0, duplicadas = 0, resumos = 0, ignoradas = 0;
    for (const d of docs) {
      if (d.resumo || !d.chave_acesso) { resumos++; continue; } // resumo precisa de ciência p/ baixar o completo
      try {
        const xml = await acbr.distribuicaoXml(ambiente, d.id);
        const r = await importarNFe(req.db!, xml, { origem: 'DISTRIBUICAO', nsu: d.nsu });
        if (r.duplicada) duplicadas++; else importadas++;
      } catch { ignoradas++; } // não é NF-e completa (evento etc.) ou erro pontual
    }
    // avança o cursor NSU
    const novoNsu = Number(resp?.ultimo_nsu) || dist_ultimo_nsu;
    const maxNsu = Number(resp?.max_nsu) || 0;
    await req.db!.query(`UPDATE config_emitente SET dist_ultimo_nsu=$1, dist_max_nsu=$2, dist_ultimo_nsu_em=now() WHERE singleton=true`, [novoNsu, maxNsu]);

    const faltam = maxNsu > novoNsu ? maxNsu - novoNsu : 0;
    res.json({ success: true, message: `${importadas} nota(s) importada(s)${duplicadas ? `, ${duplicadas} já existiam` : ''}${resumos ? `, ${resumos} resumo(s) (manifeste ciência p/ baixar)` : ''}.`, data: { importadas, duplicadas, resumos, ignoradas, ultimo_nsu: novoNsu, max_nsu: maxNsu, faltam } });
  } catch (e) { next(e); }
}

/** POST /api/compras/consulta-chave  { chave, gerar_conta_pagar? } */
export async function consultaChave(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // 07/12/2026 (dono, 2º pedido): XML não entra sem margem — mesma regra da importação dentro do processo.
    if (!(Number(req.body.percentual_acrescimo) > 0)) { res.status(400).json({ success: false, error: 'MARGEM_OBRIGATORIA', message: 'Informe o (%) de margem antes de importar — sem ele o valor de venda sai igual ao de compra.' }); return; }
    const chave = digits(String(req.body.chave || ''));
    if (chave.length !== 44) { res.status(400).json({ success: false, message: 'Informe a chave de acesso (44 dígitos).' }); return; }
    const { cnpj, ambiente } = await emitenteAcbr(req);
    if (cnpj.length !== 14) { res.status(400).json({ success: false, message: 'Configure o CNPJ do emitente antes (Configurações).' }); return; }
    let resp: any;
    try { resp = await acbr.distribuirNfe(ambiente, { cpf_cnpj: cnpj, tipo_consulta: 'cons-chave', cons_chave: chave }); }
    catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'Falha na consulta ACBr.' }); return; }
    const doc = (resp?.documentos || []).find((d: any) => !d.resumo && d.chave_acesso) || (resp?.documentos || [])[0];
    if (!doc) { res.status(404).json({ success: false, message: 'NF-e não encontrada na distribuição (ou só há resumo — manifeste ciência).' }); return; }
    if (doc.resumo) { res.status(409).json({ success: false, message: 'Só há o RESUMO desta NF-e — é preciso manifestar ciência p/ obter o XML completo.' }); return; }
    let xml: string;
    try { xml = await acbr.distribuicaoXml(ambiente, doc.id); } catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'Falha ao baixar o XML.' }); return; }
    let r;
    try { r = await importarNFe(req.db!, xml, { origem: 'CHAVE', nsu: doc.nsu, percentual_acrescimo: req.body.percentual_acrescimo, custo_adicional: req.body.custo_adicional, id_plano_contas: req.body.id_plano_contas, id_centro_custo: req.body.id_centro_custo }); }
    catch (e: any) { res.status(400).json({ success: false, message: e.message }); return; }
    if (r.duplicada) { res.status(409).json({ success: false, message: 'Esta NF-e já foi importada.', data: r }); return; }
    res.json({ success: true, message: `NF-e ${r.chave.slice(25, 34)} importada (${r.itens} item(ns)).`, data: r });
  } catch (e) { next(e); }
}

/** GET /api/compras/notas */
/**
 * GET /api/compras/notas — lista de notas de entrada, com busca/filtro opcionais.
 *
 * 10/09/2026: a lista trazia TUDO sem filtro nenhum — em anos de operação real (Colorado/Cosmos)
 * vira uma lista impossível de achar uma nota específica. Filtros por texto (número, chave,
 * fornecedor ou produto de algum item) e por período de emissão; todos opcionais — sem query
 * string, comporta-se exatamente como antes (lista completa).
 */
export async function listNotas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const q = String(req.query.q || '').trim();
    const de = String(req.query.data_de || '').trim() || null;
    const ate = String(req.query.data_ate || '').trim() || null;
    const r = await req.db!.query(`
      SELECT ne.id, ne.chave, ne.numero, ne.serie, ne.data_emissao, ne.data_entrada, ne.valor_total,
             ne.origem, ne.manifestacao, ne.conta_pagar_id, ne.emitente_nome,
             f.nome AS fornecedor_nome,
             (SELECT count(*) FROM notas_entrada_itens i WHERE i.nota_entrada_id = ne.id)::int AS itens
      FROM notas_entrada ne
      LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id
      WHERE ne.ativo = true
        AND ($1::date IS NULL OR ne.data_emissao >= $1::date)
        AND ($2::date IS NULL OR ne.data_emissao <= $2::date)
        AND ($3 = '' OR
             ne.numero ILIKE '%'||$3||'%' OR
             ne.chave ILIKE '%'||$3||'%' OR
             COALESCE(f.nome, ne.emitente_nome, '') ILIKE '%'||$3||'%' OR
             EXISTS (SELECT 1 FROM notas_entrada_itens i
                      WHERE i.nota_entrada_id = ne.id
                        AND (i.descricao ILIKE '%'||$3||'%' OR i.codigo_fornecedor ILIKE '%'||$3||'%')))
      ORDER BY ne.data_emissao DESC NULLS LAST, ne.criado_em DESC`,
      [de, ate, q]);
    res.json({ success: true, data: r.rows });
  } catch (e) { next(e); }
}

/** GET /api/compras/notas/:id  → nota + itens (com saldo de estoque) */
export async function getNota(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const n = await db.query(`SELECT ne.*, f.nome AS fornecedor_nome FROM notas_entrada ne LEFT JOIN fornecedores f ON f.id = ne.fornecedor_id WHERE ne.id = $1`, [req.params.id]);
    if (!n.rows.length) { res.status(404).json({ success: false, message: 'Nota não encontrada.' }); return; }
    const row = n.rows[0]; delete row.xml_conteudo;
    const itens = await db.query(`
      SELECT i.*, s.qtd_exportada, s.qtd_vendida_interna, s.qtd_em_estoque,
             ${marcaEfetivaSql('i', 'ne2', 'f2')} AS marca_efetiva
      FROM notas_entrada_itens i
      JOIN notas_entrada ne2 ON ne2.id = i.nota_entrada_id LEFT JOIN fornecedores f2 ON f2.id = ne2.fornecedor_id
      LEFT JOIN v_saldo_entrada s ON s.nota_entrada_item_id = i.id
      WHERE i.nota_entrada_id = $1 ORDER BY i.numero_item`, [req.params.id]);
    res.json({ success: true, data: { ...row, itens: itens.rows } });
  } catch (e) { next(e); }
}

/** PUT /api/compras/itens/:id/marca { marca } — corrige a marca de UM item da nota de entrada (sai na fatura agregada). */
export async function setMarcaItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const marca = String(req.body?.marca ?? '').trim().slice(0, 60) || null;
    const r = await req.db!.query(`UPDATE notas_entrada_itens SET marca = $1 WHERE id = $2 RETURNING id, marca`, [marca, req.params.id]);
    if (!r.rows.length) { res.status(404).json({ success: false, message: 'Item não encontrado.' }); return; }
    res.json({ success: true, data: r.rows[0] });
  } catch (e) { next(e); }
}

/** GET /api/compras/notas/:id/xml → XML cru (snapshot) */
export async function getNotaXml(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const r = await req.db!.query(`SELECT chave, xml_conteudo FROM notas_entrada WHERE id = $1`, [req.params.id]);
    if (!r.rows.length) { res.status(404).json({ success: false, message: 'Nota não encontrada.' }); return; }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${r.rows[0].chave}.xml"`);
    res.send(r.rows[0].xml_conteudo || '');
  } catch (e) { next(e); }
}

/** Grava a margem na nota e recalcula os valores de VENDA dos itens.
 *  Extraído de setAcrescimo para ser reusado por importarNFe quando a nota já existe
 *  no estoque sem margem (UAT 05/08/2026) — a regra de recálculo vive num lugar só. */
/** Ajusta margem e/ou custo adicional e recalcula o valor de venda dos itens.
 *  `custoAdicional` undefined = não mexe no custo (só a margem mudou). */
export async function aplicarAcrescimoNota(db: any, notaId: string, pct: number,
                                           custoAdicional?: number): Promise<void> {
  await db.transaction(async (client: any) => {
    // 03/09/2026: a fórmula do valor de venda vivia AQUI e também na importação — duas cópias
    // da mesma regra. Agora as duas chamam `recalcularCustoEVenda`, que também rateia o custo
    // adicional. Regra de preço duplicada é regra que diverge no primeiro ajuste.
    const r = custoAdicional != null
      ? await client.query(
          `UPDATE notas_entrada SET percentual_acrescimo = $1, custo_adicional = $2
            WHERE id = $3 RETURNING id`, [pct, Math.max(0, custoAdicional), notaId])
      : await client.query(
          `UPDATE notas_entrada SET percentual_acrescimo = $1 WHERE id = $2 RETURNING id`, [pct, notaId]);
    if (!r.rows.length) throw new Error('Nota não encontrada.');
    await recalcularCustoEVenda(client, notaId);
  });
}

/** PUT /api/compras/notas/:id/acrescimo  { percentual } — ajusta a margem e recalcula valor de venda */
export async function setAcrescimo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const pct = Number(req.body.percentual);
    if (!Number.isFinite(pct) || pct < 0) { res.status(400).json({ success: false, message: 'Percentual inválido.' }); return; }
    // `custo_adicional` opcional: a tela pode mandar só a margem, só o custo, ou os dois.
    // O caso que motivou (03/09): o caminhão quebrou no trajeto e a manutenção virou custo da
    // carga DEPOIS de a nota já estar importada. Sem isto, o operador voltaria a ratear à mão.
    let custo: number | undefined;
    if (req.body.custo_adicional != null && String(req.body.custo_adicional) !== '') {
      custo = Number(req.body.custo_adicional);
      if (!Number.isFinite(custo) || custo < 0) {
        res.status(400).json({ success: false, message: 'Custo adicional inválido — informe um valor maior ou igual a zero.' });
        return;
      }
    }
    await aplicarAcrescimoNota(db, id, pct, custo);
    res.json({ success: true, message: custo != null
      ? `Margem de ${pct}% e custo adicional de R$ ${custo.toFixed(2)} aplicados — o custo foi rateado entre os itens.`
      : `Margem de ${pct}% aplicada.` });
  } catch (e: any) { if (e?.message === 'Nota não encontrada.') { res.status(404).json({ success: false, message: e.message }); return; } next(e); }
}

/** DELETE /api/compras/notas/:id — bloqueia se já consumida (estoque baixado) */
export async function deleteNota(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const consumo = await db.query(`SELECT 1 FROM consumo_entrada ce JOIN notas_entrada_itens i ON i.id = ce.nota_entrada_item_id WHERE i.nota_entrada_id = $1 LIMIT 1`, [id]);
    if (consumo.rows.length) { res.status(400).json({ success: false, message: 'Nota já tem saldo consumido (export/venda) — não pode ser excluída.' }); return; }
    await db.query(`DELETE FROM notas_entrada WHERE id = $1`, [id]);
    res.json({ success: true, message: 'Nota de entrada excluída.' });
  } catch (e) { next(e); }
}
