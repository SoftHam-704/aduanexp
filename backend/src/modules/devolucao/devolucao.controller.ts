import { Request, Response, NextFunction } from 'express';
import { parseNotaFiscalCompleta, conferirContraTotais } from './nfe-fiscal';
import { buildDevolucaoPayload, cfopDevolucao, type ItemDevolucao } from './devolucao-payload';
import { emitirNfe as acbrEmitir, consultarNfe as acbrConsultar, AcbrError, type Ambiente } from '../../services/acbr.service';

// ════════════════════════════════════════════════════════════════════════════
// DEVOLUÇÃO DE COMPRA — saída não-exportação, finNFe=4.
//
// Caso que originou (17/08/2026): a nota da ASTRA nunca deu entrada no sistema — é AVULSA.
// Por isso o fluxo NÃO parte do estoque: parte do XML que o operador sobe. Quando a nota de
// origem existir em notas_entrada, a baixa de saldo passa a ser possível (caminho opcional,
// ainda não ligado — ver war game, Fase 4).
//
// Regras fiscais aplicadas (pesquisadas em fonte, ver devolucao-payload.ts):
//   · ICMS-ST retido → NOS CAMPOS DE ST (modBCST/vBCST/pICMSST/vICMSST), com o CST da origem — corrigido em
//     31/08/2026 (a versão de 17/08 mandava a ST para vOutro e a nota não saía; ver devolucao-payload.ts)
//   · IPI devolvido  → impostoDevol{pDevol, IPI.vIPIDevol} e compõe o vNF (Rej. 610/863)
//   · referência à nota de origem ITEM A ITEM (det/DFeReferenciado, NT 2025.002); o NFref do cabeçalho NÃO é
//     enviado; tPag 90 / vPag 0
// ════════════════════════════════════════════════════════════════════════════

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Texto do formulário -> coluna: corta no tamanho do layout NF-e e transforma vazio em NULL. */
const lim = (v: unknown, max: number) => { const t = String(v ?? '').trim().slice(0, max); return t || null; };
const soDigitos = (v: unknown) => { const t = String(v ?? '').replace(/[^0-9]/g, ''); return t || null; };
const siglaUf = (v: unknown) => { const t = String(v ?? '').trim().toUpperCase().slice(0, 2); return /^[A-Z]{2}$/.test(t) ? t : null; };

/** POST /api/devolucao/preview { xml } — lê o XML e devolve o que dá para devolver.
 *  NÃO grava nada. É aqui que o operador confere antes de qualquer coisa. */
export async function preview(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { xml } = req.body as Record<string, any>;
    if (!xml || typeof xml !== 'string') { res.status(400).json({ success: false, message: 'Envie o conteúdo do XML.' }); return; }

    let nf;
    try { nf = parseNotaFiscalCompleta(xml); }
    catch (e: any) { res.status(400).json({ success: false, message: e?.message || 'XML inválido.' }); return; }

    const emit = (await req.db!.query(
      `SELECT cnpj, uf FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
    const digits = (s: any) => String(s || '').replace(/\D/g, '');

    // A nota tem que ser destinada a ESTE tenant — senão estaríamos devolvendo o que não
    // compramos. Mesma trava T1 que a importação de compra já faz.
    const destOk = !emit.cnpj || digits(nf.dest.CNPJ) === digits(emit.cnpj);
    const interestadual = !!nf.emit_ender.UF && !!emit.uf && nf.emit_ender.UF !== emit.uf;

    // Já existe devolução para esta chave? Evita o operador emitir duas vezes sem perceber.
    const jaTem = (await req.db!.query(
      `SELECT id, numero_nfe FROM vendas_locais WHERE chave_referenciada = $1 AND finalidade = 'DEVOLUCAO'`,
      [nf.chave])).rows;

    res.json({ success: true, data: {
      chave: nf.chave, numero: nf.numero, serie: nf.serie, dhEmi: nf.dhEmi, natOp: nf.natOp,
      fornecedor: {
        cnpj: nf.emit.CNPJ, nome: nf.emit.xNome, ie: nf.emit.IE,
        uf: nf.emit_ender.UF, municipio: nf.emit_ender.xMun,
      },
      destinatario_confere: destOk,
      destinatario_cnpj: nf.dest.CNPJ,
      interestadual,
      totais: nf.totais,
      ja_devolvida: jaTem,
      // Volumes da ORIGEM — servem só de SUGESTÃO para a tela. O que volta é o que foi separado,
      // não o que veio: numa devolução parcial os números são outros e quem sabe é quem embala.
      volumes_origem: {
        qVol: nf.vol?.qVol ?? null, esp: nf.vol?.esp ?? null, marca: nf.vol?.marca ?? null,
        pesoB: nf.vol?.pesoB ?? null, pesoL: nf.vol?.pesoL ?? null,
      },
      // Quem TROUXE — sugestão para quem vai levar de volta. Na coleta reversa costuma ser a
      // mesma transportadora, e digitar razão social e CNPJ à mão é onde nasce erro de digitação.
      transportadora_origem: nf.transporta ? {
        nome: nf.transporta.xNome ?? null,
        documento: nf.transporta.CNPJ ?? nf.transporta.CPF ?? null,
        ie: nf.transporta.IE ?? null,
        endereco: nf.transporta.xEnder ?? null,
        municipio: nf.transporta.xMun ?? null,
        uf: nf.transporta.UF ?? null,
      } : null,
      itens: nf.itens.map((it) => ({
        numero_item: it.numero_item, codigo: it.cProd, descricao: it.xProd, ncm: it.NCM,
        cfop_origem: it.CFOP, cfop_devolucao: cfopDevolucao(it.CFOP, interestadual),
        unidade: it.uCom, quantidade: it.qCom, valor_unitario: it.vUnCom, valor_total: it.vProd,
        icms_grupo: it.icms_grupo, cst: it.icms.CST || it.icms.CSOSN || '',
        vICMS: Number(it.icms.vICMS || 0),
        vST: Number(it.icms.vICMSST || 0),
        vIPI: Number(it.ipi?.vIPI || 0),
        tem_ibscbs: !!it.ibscbs,
      })),
      // Conferência do extrator: soma dos itens x ICMSTot. Vazio = fiel à origem.
      divergencias: conferirContraTotais(nf),
    } });
  } catch (e) { next(e); }
}

/** GET /api/devolucao — lista as devoluções. */
export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`
      SELECT v.id, v.numero_nfe, v.chave_referenciada, to_char(v.data,'DD/MM/YYYY') AS data,
             v.data AS data_iso, v.total, v.status, v.observacoes,
             v.destinatario_snapshot->>'nome' AS fornecedor_nome,
             (SELECT count(*) FROM vendas_locais_itens i WHERE i.venda_id = v.id)::int AS itens,
             ns.status AS nfe_status, ns.numero AS nfe_numero, ns.chave_acesso, ns.motivo_rejeicao
        FROM vendas_locais v
        LEFT JOIN LATERAL (
          SELECT status, numero, chave_acesso, motivo_rejeicao FROM nfes_saida x
           WHERE x.venda_local_id = v.id ORDER BY x.criado_em DESC LIMIT 1) ns ON true
       WHERE v.finalidade = 'DEVOLUCAO'
       ORDER BY v.criado_em DESC`)).rows;
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

/** Recusa de negócio ao gravar o rascunho: vira resposta com este status, não erro 500. */
class Recusa extends Error { constructor(public http: number, message: string) { super(message); } }

/** POST /api/devolucao (novo) e PUT /api/devolucao/:id (rascunho já gravado) { xml, itens[], observacoes, transporte }.
 *  O PUT atualiza o MESMO registro, numa transação: antes a tela apagava e criava outro, o que podia
 *  deixar um segundo rascunho emitível de uma nota ainda em processamento. */
async function gravar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const { xml, itens, observacoes, transporte } = req.body as Record<string, any>;
    if (!xml || typeof xml !== 'string') { res.status(400).json({ success: false, message: 'Envie o XML da nota de origem.' }); return; }
    if (!Array.isArray(itens) || !itens.length) { res.status(400).json({ success: false, message: 'Selecione ao menos um item para devolver.' }); return; }

    let nf;
    try { nf = parseNotaFiscalCompleta(xml); }
    catch (e: any) { res.status(400).json({ success: false, message: e?.message }); return; }

    const porItem = new Map(nf.itens.map((i) => [i.numero_item, i]));
    const sel = (itens as ItemDevolucao[]).filter((i) => Number(i.quantidade) > 0);
    if (!sel.length) { res.status(400).json({ success: false, message: 'Nenhum item com quantidade.' }); return; }

    const alvo = req.params.id;
    const id = await db.transaction(async (c: any) => {
      if (alvo) {
        // Mesma trava da reserva em emitir(), que ainda confere se `atualizado_em` mudou.
        const v = (await c.query(
          `SELECT id FROM vendas_locais WHERE id = $1 AND finalidade = 'DEVOLUCAO' FOR UPDATE`, [alvo])).rows[0];
        if (!v) throw new Recusa(404, 'Devolução não encontrada.');
        const viva = (await c.query(
          `SELECT 1 FROM nfes_saida WHERE venda_local_id = $1 AND status IN ('AUTORIZADA','PROCESSANDO') LIMIT 1`, [alvo])).rows;
        if (viva.length) throw new Recusa(409, 'Esta devolução já tem NF-e autorizada ou em processamento: não pode ser alterada.');
      }
      const campos = [nf.chave, xml,
         JSON.stringify({ cnpj: nf.emit.CNPJ, nome: nf.emit.xNome, ie: nf.emit.IE,
                          uf: nf.emit_ender.UF, municipio: nf.emit_ender.xMun }),
         observacoes || null,
         String(transporte?.modFrete ?? '1'),
         transporte?.qVol ? Number(transporte.qVol) : null,
         transporte?.esp || null,
         transporte?.marca || null,
         transporte?.pesoB ? Number(transporte.pesoB) : null,
         transporte?.pesoL ? Number(transporte.pesoL) : null,
         // Quem leva (31/08). Campo vazio vira NULL: string em branco gravada aqui viraria
         // grupo declarado e vazio no XML, que o schema da NF-e rejeita.
         lim(transporte?.transportadora_nome, 60),
         soDigitos(transporte?.transportadora_documento),
         lim(transporte?.transportadora_ie, 14),
         lim(transporte?.transportadora_endereco, 60),
         lim(transporte?.transportadora_municipio, 60),
         siglaUf(transporte?.transportadora_uf),
         lim(String(transporte?.veiculo_placa || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), 7),
         siglaUf(transporte?.veiculo_uf),
         lim(transporte?.veiculo_rntrc, 20)];
      // Transporte (21/08): modalidade do frete + volumes que efetivamente voltam. Sem isso a
      // nota saiu sem peso e sem volume, e a ASTRA pediu carta de correção.
      let vendaId = alvo;
      if (alvo) {
        await c.query(
          `UPDATE vendas_locais SET chave_referenciada = $1, xml_origem = $2, destinatario_snapshot = $3,
                  data = CURRENT_DATE, observacoes = $4, modalidade_frete = $5, qtd_volumes = $6,
                  especie_volumes = $7, marca_volumes = $8, peso_bruto = $9, peso_liquido = $10,
                  transportadora_nome = $11, transportadora_documento = $12, transportadora_ie = $13,
                  transportadora_endereco = $14, transportadora_municipio = $15, transportadora_uf = $16,
                  veiculo_placa = $17, veiculo_uf = $18, veiculo_rntrc = $19, atualizado_em = now()
            WHERE id = $20`, [...campos, alvo]);
        await c.query(`DELETE FROM vendas_locais_itens WHERE venda_id = $1`, [alvo]);
      } else {
        const ins = await c.query(
          `INSERT INTO vendas_locais (finalidade, chave_referenciada, xml_origem, destinatario_snapshot,
                                      data, observacoes, status, subtotal, total,
                                      modalidade_frete, qtd_volumes, especie_volumes, marca_volumes,
                                      peso_bruto, peso_liquido,
                                      transportadora_nome, transportadora_documento, transportadora_ie,
                                      transportadora_endereco, transportadora_municipio, transportadora_uf,
                                      veiculo_placa, veiculo_uf, veiculo_rntrc)
           VALUES ('DEVOLUCAO', $1, $2, $3, CURRENT_DATE, $4, 'ABERTA', 0, 0,
                   $5, $6, $7, $8, $9, $10,
                   $11, $12, $13, $14, $15, $16, $17, $18, $19) RETURNING id`, campos);
        vendaId = ins.rows[0].id;
      }

      let subtotal = 0;
      for (const s of sel) {
        const o = porItem.get(Number(s.numero_item));
        if (!o) throw new Recusa(400, `Item ${s.numero_item} não existe na nota de origem.`);
        const q = Number(s.quantidade);
        if (q > Number(o.qCom) + 1e-9) throw new Recusa(400, `Item ${s.numero_item}: devolvendo ${q} de ${o.qCom} comprados.`);
        const f = q / Number(o.qCom);
        const vTotal = Number((Number(o.vProd) * f).toFixed(2));
        subtotal += vTotal;
        await c.query(
          `INSERT INTO vendas_locais_itens (venda_id, numero_item_origem, codigo_fabrica, descricao,
                                            ncm, unidade, cfop, quantidade, valor_unitario, valor_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [vendaId, o.numero_item, o.cProd, o.xProd, o.NCM, o.uCom,
           s.cfop_manual || cfopDevolucao(o.CFOP, false) || o.CFOP, q, o.vUnCom, vTotal]);
      }
      await c.query(`UPDATE vendas_locais SET subtotal=$1, total=$1 WHERE id=$2`, [Number(subtotal.toFixed(2)), vendaId]);
      return vendaId;
    });

    res.json({ success: true, data: { id }, message: 'Devolução gravada. Confira e emita.' });
  } catch (e: any) {
    if (e instanceof Recusa) { res.status(e.http).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

export const criar = gravar;
export const atualizar = gravar;
