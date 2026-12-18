import { Request, Response, NextFunction } from 'express';
import { parseNotaFiscalCompleta } from './nfe-fiscal';
import { buildDevolucaoPayload, SERIE_DEVOLUCAO } from './devolucao-payload';
import { danfeDaDevolucao } from './danfe-devolucao';
import { nfeAutorizada } from '../../shared/utils/sefaz';
import { foraDasFaixas, ambienteAtual, NUMERO_OCUPADO } from '../../shared/utils/numeracao-inutilizada';
import { extrairDanfe } from '../processos/danfe-dados';
import { emitirNfe as acbrEmitir, consultarNfe as acbrConsultar, getNfeXml, AcbrError, type Ambiente } from '../../services/acbr.service';

// ════════════════════════════════════════════════════════════════════════════════════════════
// DEVOLUÇÃO — rascunho, conferência e emissão.
//
// Separado do `devolucao.controller` (que cuida de ler XML e gravar) porque aqui mora o que
// toca a SEFAZ. A montagem do payload é COMPARTILHADA entre a prévia e a emissão: se a prévia
// recalculasse por conta própria, ela poderia mostrar uma nota e transmitir outra — e a
// conferência não valeria nada.
// ════════════════════════════════════════════════════════════════════════════════════════════

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET /api/devolucao/:id — reabre um rascunho para conferir/emitir depois. */
export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const v = (await db.query(
      // `xml_origem` VAI no retorno: é dele que a tela remonta os impostos ao reabrir o
      // rascunho (o preview é recalculado do XML, nunca de valores guardados — Regra 4).
      // Faltava aqui, e reabrir rascunho quebrava com 400 no /preview (18/08/2026).
      `SELECT v.id, v.numero_nfe, v.chave_referenciada, v.observacoes, v.status, v.total,
              v.xml_origem, to_char(v.data,'DD/MM/YYYY') AS data, v.destinatario_snapshot,
              v.modalidade_frete, v.qtd_volumes, v.especie_volumes, v.marca_volumes,
              v.peso_bruto, v.peso_liquido,
              v.transportadora_nome, v.transportadora_documento, v.transportadora_ie,
              v.transportadora_endereco, v.transportadora_municipio, v.transportadora_uf,
              v.veiculo_placa, v.veiculo_uf, v.veiculo_rntrc,
              ns.status AS nfe_status, ns.numero AS nfe_numero, ns.chave_acesso, ns.motivo_rejeicao
         FROM vendas_locais v
         LEFT JOIN LATERAL (SELECT status, numero, chave_acesso, motivo_rejeicao FROM nfes_saida x
                             WHERE x.venda_local_id = v.id ORDER BY x.criado_em DESC LIMIT 1) ns ON true
        WHERE v.id = $1 AND v.finalidade = 'DEVOLUCAO'`, [id])).rows[0];
    if (!v) { res.status(404).json({ success: false, message: 'Devolução não encontrada.' }); return; }
    const itens = (await db.query(
      `SELECT numero_item_origem, codigo_fabrica, descricao, ncm, unidade, cfop, quantidade,
              valor_unitario, valor_total
         FROM vendas_locais_itens WHERE venda_id = $1 ORDER BY numero_item_origem`, [id])).rows;
    res.json({ success: true, data: { ...v, itens } });
  } catch (e) { next(e); }
}

/** DELETE /api/devolucao/:id — descarta rascunho. Nunca apaga devolução autorizada. */
export async function remover(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    // 01/12/2026: CANCELADA também trava. `nfe_eventos` tem FK ON DELETE CASCADE para `nfes_saida`: excluir a devolução
    // apagava a NF-e cancelada e o evento de cancelamento — o único rastro fiscal da nota.
    const emitida = (await db.query(
      `SELECT status FROM nfes_saida WHERE venda_local_id=$1 AND status IN ('AUTORIZADA','PROCESSANDO','CANCELADA') ORDER BY (status='CANCELADA') LIMIT 1`, [id])).rows[0];
    if (emitida) {
      res.status(409).json({ success: false, message: emitida.status === 'CANCELADA'
        ? 'Esta devolução teve NF-e emitida e cancelada: o histórico fiscal (nota e evento de cancelamento) é mantido e ela não pode ser excluída.'
        : 'Devolução com NF-e autorizada não pode ser excluída. Cancele a nota antes.' });
      return;
    }
    await db.transaction(async (c: any) => {
      await c.query(`DELETE FROM nfes_saida WHERE venda_local_id=$1`, [id]);
      await c.query(`DELETE FROM vendas_locais_itens WHERE venda_id=$1`, [id]);
      await c.query(`DELETE FROM vendas_locais WHERE id=$1 AND finalidade='DEVOLUCAO'`, [id]);
    });
    res.json({ success: true, message: 'Rascunho descartado.' });
  } catch (e) { next(e); }
}

type Montagem =
  | { erro: string; http: number }
  | { faltando: string[]; amb: Ambiente }
  | { payload: any; numero: number; amb: Ambiente; versao: string | null };

/**
 * Monta o payload da devolução. Usado pela PRÉVIA e pela EMISSÃO — um lugar só.
 * `consumirNumero`: a prévia mostra o número PROJETADO sem gastar a série; só a emissão avança
 * o contador (mesmo princípio da prévia da NF-e de exportação).
 */
async function montarDevolucao(db: any, id: string, consumirNumero: boolean): Promise<Montagem> {
  const v = (await db.query(
    `SELECT id, chave_referenciada, xml_origem, observacoes, atualizado_em::text AS versao,
            modalidade_frete, qtd_volumes, especie_volumes, marca_volumes, peso_bruto, peso_liquido,
            transportadora_nome, transportadora_documento, transportadora_ie,
            transportadora_endereco, transportadora_municipio, transportadora_uf,
            veiculo_placa, veiculo_uf, veiculo_rntrc
       FROM vendas_locais WHERE id = $1 AND finalidade = 'DEVOLUCAO'`, [id])).rows[0];
  if (!v) return { erro: 'Devolução não encontrada.', http: 404 };
  if (!v.xml_origem) return { erro: 'Devolução sem o XML de origem — não dá para espelhar o imposto.', http: 400 };

  const ce = (await db.query(
    `SELECT cnpj, razao_social, inscricao_estadual AS ie, crt, endereco, numero, bairro, uf, cep,
            municipio_ibge, telefone AS fone, ambiente, producao_liberada, certificado_enviado_em
       FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
  const amb: Ambiente = Number(ce.ambiente) === 1 ? 'producao' : 'homologacao';

  const faltando: string[] = [];
  if (!ce.cnpj) faltando.push('CNPJ do emitente não configurado.');
  if (!ce.certificado_enviado_em) faltando.push('Certificado A1 não enviado ao ACBr (Configurações).');
  if (amb === 'producao' && ce.producao_liberada !== true) {
    faltando.push('Emissão em PRODUÇÃO não liberada para esta empresa.');
  }
  const itensSel = (await db.query(
    `SELECT numero_item_origem, quantidade, cfop FROM vendas_locais_itens
      WHERE venda_id = $1 ORDER BY numero_item_origem`, [id])).rows;
  if (!itensSel.length) faltando.push('Devolução sem itens.');
  if (faltando.length) return { faltando, amb };

  const municipioNome = (await db.query(
    `SELECT nome FROM public.cidades WHERE codigo_ibge = $1 LIMIT 1`, [ce.municipio_ibge])).rows[0]?.nome || '';
  const nf = parseNotaFiscalCompleta(v.xml_origem);
  const numero = consumirNumero ? await proximoNumero(db) : await numeroProjetado(db);

  // 14/09/2026 — par CST/cClassTrib do IBS/CBS para devolução "fim específico de exportação"
  // (ver comentário grande em devolucao-payload.ts). Configurável em config_nfe; default
  // 410/410999 é aplicado pela migration, mas cai aqui também se a linha ainda não existir.
  const cfgNfe = (await db.query(
    `SELECT ibscbs_cst_devolucao, ibscbs_cclasstrib_devolucao FROM config_nfe LIMIT 1`)).rows[0] || {};
  const ibscbsDevolucao = {
    cst: cfgNfe.ibscbs_cst_devolucao || '410',
    cClassTrib: cfgNfe.ibscbs_cclasstrib_devolucao || '410999',
  };

  const payload = buildDevolucaoPayload({
    nf, numero, ambiente: amb, ibscbsDevolucao,
    sel: itensSel.map((r: any) => ({
      numero_item: Number(r.numero_item_origem), quantidade: Number(r.quantidade), cfop_manual: r.cfop,
    })),
    emit: {
      cnpj: ce.cnpj, razao_social: ce.razao_social, ie: ce.ie, crt: Number(ce.crt) || 3,
      endereco: ce.endereco, numero: ce.numero, bairro: ce.bairro, uf: ce.uf, cep: ce.cep,
      municipio_ibge: ce.municipio_ibge, municipio_nome: municipioNome, fone: ce.fone,
    },
    // Transporte informado pelo operador (21/08). Numa devolução os volumes que voltam NÃO se
    // deduzem da origem — voltam as caixas que foram separadas, não as que vieram.
    transporte: {
      modFrete: v.modalidade_frete ?? '1',
      qVol: v.qtd_volumes ?? undefined,
      esp: v.especie_volumes ?? undefined,
      marca: v.marca_volumes ?? undefined,
      pesoB: v.peso_bruto ?? undefined,
      pesoL: v.peso_liquido ?? undefined,
      transportadora_nome: v.transportadora_nome ?? undefined,
      transportadora_documento: v.transportadora_documento ?? undefined,
      transportadora_ie: v.transportadora_ie ?? undefined,
      transportadora_endereco: v.transportadora_endereco ?? undefined,
      transportadora_municipio: v.transportadora_municipio ?? undefined,
      transportadora_uf: v.transportadora_uf ?? undefined,
      veiculo_placa: v.veiculo_placa ?? undefined,
      veiculo_uf: v.veiculo_uf ?? undefined,
      veiculo_rntrc: v.veiculo_rntrc ?? undefined,
    },
    observacoes: v.observacoes || '',
  });
  return { payload, numero, amb, versao: v.versao };
}

const SQL_PROX = `
  SELECT GREATEST(
           COALESCE((SELECT proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo='NFE_SAIDA_LOCAL'),1),
           -- SÓ o que EXISTE na SEFAZ (02/09/2026): rejeitada não consome numeração — o número
           -- volta a ficar livre e deve ser reenviado. Ver o mesmo ajuste em processos.
           COALESCE((SELECT MAX(numero) FROM nfes_saida
                      WHERE tipo='LOCAL' AND status IN ('AUTORIZADA','PROCESSANDO')),0) + 1
         )::int AS n`;

/** Número PROJETADO — leitura pura, não avança a série. Só a prévia usa. */
async function numeroProjetado(db: any): Promise<number> {
  const n = Number((await db.query(SQL_PROX)).rows[0].n);
  return foraDasFaixas(db, SERIE_DEVOLUCAO, await ambienteAtual(db), n);
}

/** Número REAL — avança a série própria NFE_SAIDA_LOCAL, que nunca disputa com a exportação
 *  (lição de 17/08: número queimado por outro documento gera 539 em looping). */
async function proximoNumero(db: any): Promise<number> {
  return db.transaction(async (c: any) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':nfe_saida_local'))`);
    const n = await numeroProjetado(c);   // já pula as faixas inutilizadas
    await c.query(
      `UPDATE numeracao_fiscal SET proximo_numero=$1, atualizado_em=now()
        WHERE tipo_documento_codigo='NFE_SAIDA_LOCAL' AND proximo_numero <= $2`, [n + 1, n]);
    return n;
  });
}

/** DEVOLVE O NÚMERO À SÉRIE (31/08) — só quando NADA chegou à SEFAZ (ex.: a ACBr recusou o JSON
 *  antes de assinar). Sem isto, cada recusa queima um número e abre buraco na numeração.
 *  A condição `proximo_numero = numero + 1` é a trava: se outra emissão passou no meio-tempo,
 *  o contador dela é que vale e este UPDATE não faz nada. */
async function devolverNumero(db: any, numero: number): Promise<void> {
  await db.query(
    `UPDATE numeracao_fiscal SET proximo_numero=$1, atualizado_em=now()
      WHERE tipo_documento_codigo='NFE_SAIDA_LOCAL' AND proximo_numero = $2`,
    [numero, numero + 1]);
}

/** GET /api/devolucao/:id/danfe — DANFE para CONFERÊNCIA, antes de transmitir.
 *  Não toca a SEFAZ, não grava, não consome número. Erro pego aqui não vira nota cancelada. */
export async function danfePrevia(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const m = await montarDevolucao(db, id, false) as any;
    if (m.erro) { res.status(m.http).json({ success: false, message: m.erro }); return; }
    if (m.faltando) { res.json({ success: true, data: { pronto: false, faltando: m.faltando, ambiente: m.amb } }); return; }

    // Já emitida? Mostra a chave real em vez do campo em branco.
    // `id` e `acbr_id` vão junto: são eles que destravam o DANFE da ACBr em /fiscal/nfe/:id/pdf.
    // Sem eles a tela não teria como oferecer o segundo modelo (escolha do operador, 31/08).
    const ns = (await db.query(
      `SELECT id, acbr_id, acbr_environment, chave_acesso, status, payload FROM nfes_saida
        WHERE venda_local_id=$1 ORDER BY criado_em DESC LIMIT 1`, [id])).rows[0];

    // 01/12/2026 — DEFEITO REAL (Aquidaban, NF-e 10 série 2, fornecedor PDA): depois de emitida,
    // esta rota ainda REMONTAVA a nota com o PRÓXIMO número livre (`numeroProjetado` = 11) e a
    // hora do servidor (UTC), e só trocava a chave pela real (da nº 10). O espelho impresso saía
    // com número ≠ chave e sem protocolo — e é esse espelho que segue para o fornecedor.
    // Regra: nota EMITIDA mostra a nota EMITIDA. Autorizada → XML autorizado da ACBr (número,
    // data e protocolo verdadeiros); se a ACBr falhar, o payload GRAVADO (o que foi transmitido).
    // Em PROCESSANDO, o payload gravado. Só sem nota viva é que vale a prévia projetada — e aí
    // SEM chave: a chave de uma nota cancelada/rejeitada não pertence ao número projetado.
    const emitida = ns && (ns.status === 'AUTORIZADA' || ns.status === 'PROCESSANDO');
    let danfe: any;
    if (emitida) {
      const ambNota = (ns.acbr_environment || m.amb) as Ambiente;
      if (ns.status === 'AUTORIZADA' && ns.acbr_id) {
        try { danfe = { ...extrairDanfe(await getNfeXml(ambNota, ns.acbr_id)), ambiente: ambNota }; }
        catch { /* ACBr fora do ar: cai no payload gravado logo abaixo */ }
      }
      if (!danfe) danfe = danfeDaDevolucao(ns.payload || m.payload, { chave: ns.chave_acesso || '' });
    } else {
      danfe = danfeDaDevolucao(m.payload, { chave: '' });
    }

    res.json({ success: true, data: {
      pronto: true, ambiente: m.amb, emitida: ns?.status === 'AUTORIZADA',
      nfe_id: ns?.id || null,
      // Só há PDF na ACBr se o documento chegou lá (tem acbr_id) E foi autorizado.
      tem_pdf_acbr: !!(ns?.acbr_id && ns?.status === 'AUTORIZADA'),
      danfe,
    } });
  } catch (e) { next(e); }
}

/** POST /api/devolucao/:id/emitir — monta, transmite à ACBr e grava. */
export async function emitir(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;

    const ativa = (await db.query(
      `SELECT 1 FROM nfes_saida WHERE venda_local_id = $1 AND status IN ('AUTORIZADA','PROCESSANDO') LIMIT 1`, [id])).rows;
    if (ativa.length) {
      res.status(409).json({ success: false, error: 'EMISSAO_EM_ANDAMENTO', message: 'Já existe emissão em andamento ou autorizada para esta devolução.' });
      return;
    }

    // ── AUTO-RETRY EM DUPLICIDADE DE NÚMERO (31/08/2026) ──────────────────────────────────
    // A 1ª emissão em produção tomou rejeição 539 contra uma nota da própria Colorado de
    // ABRIL DE 2010, emitida pelo Delphi. A devolução passou para a série 2 (ver
    // SERIE_DEVOLUCAO), mas ninguém sabe daqui o que o legado deixou lá dentro: quem conhece
    // a numeração de verdade é a SEFAZ, não a nossa tabela.
    //
    // Então perguntamos a ela. Em 204/539 o número está queimado — e a nota NÃO foi
    // autorizada, o que torna seguro tentar o próximo. Sem isto o operador clicaria "Emitir"
    // uma vez por nota antiga, sem entender por quê.
    //
    // As tentativas rejeitadas FICAM gravadas: é o rastro de por que o número pulou.
    const MAX_TENTATIVAS = 5;
    const queimados: number[] = [];

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      const m = await montarDevolucao(db, id, true) as any;
      if (m.erro) { res.status(m.http).json({ success: false, message: m.erro }); return; }
      if (m.faltando) { res.json({ success: true, data: { pronto: false, faltando: m.faltando, ambiente: m.amb } }); return; }
      const { payload, numero, amb, versao } = m;

      // Reserva ANTES de transmitir (padrão F1/F2: anti dupla-emissão e anti-órfã).
      // Sob a mesma trava do PUT: o rascunho não pode ter mudado desde que o payload foi montado,
      // senão iria para a SEFAZ um conteúdo diferente do que está gravado. Fecha também o duplo clique.
      const reserva: string | null = await db.transaction(async (c: any) => {
        const v = (await c.query(
          `SELECT atualizado_em::text AS versao FROM vendas_locais WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (!v || v.versao !== versao) return null;
        const viva = (await c.query(
          `SELECT 1 FROM nfes_saida WHERE venda_local_id=$1 AND status IN ('AUTORIZADA','PROCESSANDO') LIMIT 1`, [id])).rows;
        if (viva.length) return null;
        return (await c.query(
          `INSERT INTO nfes_saida (venda_local_id, tipo, status, acbr_environment, numero, payload)
           VALUES ($1,'LOCAL','PROCESSANDO',$2,$3,$4) RETURNING id`,
          [id, amb, numero, JSON.stringify(payload)])).rows[0].id;
      });
      if (!reserva) {
        await devolverNumero(db, numero);
        res.status(409).json({ success: false, error: 'RASCUNHO_MUDOU', message: 'O rascunho mudou ou já há uma emissão em andamento. Nada foi transmitido: reabra a devolução e confira antes de emitir.' });
        return;
      }

      let acbrId = ''; let codigo = 0; let motivo = ''; let chave = '';
      try {
        const reg = await acbrEmitir(amb, payload);
        acbrId = String((reg as any)?.id || '');
        if (acbrId) await db.query(`UPDATE nfes_saida SET acbr_id=$1 WHERE id=$2`, [acbrId, reserva]);
        for (let i = 0; i < 6 && acbrId; i++) {
          const cons: any = await acbrConsultar(amb, acbrId);
          const au = cons?.autorizacao || {};
          codigo = Number(au.codigo_status || 0);
          motivo = au.motivo_status || '';
          chave = au.chave_acesso || '';
          if (codigo) break;
          await sleep(1500);
        }
      } catch (e: any) {
        motivo = e instanceof AcbrError ? e.message : (e?.message || 'Erro ao transmitir à ACBr.');
      }

      if (!codigo && !acbrId) {
        await db.query(`DELETE FROM nfes_saida WHERE id=$1`, [reserva]);
        await devolverNumero(db, numero);   // nada chegou à SEFAZ: o número volta para a série
        res.status(502).json({ success: false, error: 'FALHA_TRANSMISSAO', message: motivo || 'Falha ao transmitir — nada chegou à SEFAZ.' });
        return;
      }

      const autorizada = nfeAutorizada(codigo);
      const status = autorizada ? 'AUTORIZADA' : (codigo ? 'REJEITADA' : 'PROCESSANDO');
      await db.query(
        `UPDATE nfes_saida SET status=$1, acbr_id=$2, acbr_status=$3, chave_acesso=$4, motivo_rejeicao=$5 WHERE id=$6`,
        [status, acbrId || null, codigo || null, chave || null, motivo || null, reserva]);

      if (autorizada) {
        await db.query(`UPDATE vendas_locais SET status='EMITIDA', numero_nfe=$1, atualizado_em=now() WHERE id=$2`, [numero, id]);
        res.json({ success: true, data: {
          pronto: true, emitida: true, status, codigo, motivo, chave, numero, ambiente: amb,
          serie: SERIE_DEVOLUCAO, tentativas: tentativa, numeros_queimados: queimados,
          orientacao: queimados.length
            ? `Os números ${queimados.join(', ')} da série ${SERIE_DEVOLUCAO} já estavam usados na SEFAZ `
              + `(notas antigas da empresa). A nota saiu com o nº ${numero}.`
            : null,
        } });
        return;
      }

      // Número queimado na SEFAZ → tenta o próximo. Qualquer outra rejeição é de CONTEÚDO:
      // repetir com outro número só produziria a mesma recusa com um número a menos.
      if (NUMERO_OCUPADO.has(codigo) && tentativa < MAX_TENTATIVAS) {
        queimados.push(numero);
        continue;
      }

      res.json({ success: true, data: {
        pronto: true, emitida: false, status, codigo, motivo, chave, numero, ambiente: amb,
        serie: SERIE_DEVOLUCAO, tentativas: tentativa, numeros_queimados: queimados,
        orientacao: NUMERO_OCUPADO.has(codigo)
          ? `Tentamos ${MAX_TENTATIVAS} números seguidos da série ${SERIE_DEVOLUCAO} `
            + `(${[...queimados, numero].join(', ')}) e todos já existem na SEFAZ. A série tem `
            + `notas antigas da empresa — ajuste "Próximo nº a emitir" do documento `
            + `NFE_SAIDA_LOCAL em Configurações › NF-e para um número acima do último já usado.`
          : null,
      } });
      return;
    }
  } catch (e) { next(e); }
}
