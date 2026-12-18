import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { inutilizarNfe, consultarInutilizacaoNfe, getInutilizacaoXml, getInutilizacaoPdf, AcbrError, type Ambiente } from '../../services/acbr.service';
import { ambienteAtual, SERIE_EXPORTACAO } from '../../shared/utils/numeracao-inutilizada';
import { SERIE_DEVOLUCAO } from '../devolucao/devolucao-payload';
import { situacaoDoRetorno, situacaoDaFalha, type SituacaoInutilizacao } from './inutilizacao-situacao';

// ════════════════════════════════════════════════════════════════════
// FISCAL · Inutilização de numeração da NF-e (docs/war-game/inutilizacao-nfe)
// O pedido é gravado PENDENTE antes de sair para a ACBr e nunca é apagado.
// ════════════════════════════════════════════════════════════════════

/** D-03: acima disto o operador repete o número final. */
export const FAIXA_GRANDE = 50;

export const inutilizarSchema = z.object({
  /** O ambiente que a tela MOSTROU na conferência; se não for mais o do cadastro, nada sai. */
  ambiente: z.enum(['producao', 'homologacao']),
  serie: z.coerce.number().int().refine((s) => s === SERIE_EXPORTACAO || s === SERIE_DEVOLUCAO, 'Série inválida.'),
  numero_inicial: z.coerce.number().int().min(1).max(999_999_999),
  numero_final: z.coerce.number().int().min(1).max(999_999_999),
  justificativa: z.string().trim().min(15, 'A justificativa precisa de pelo menos 15 caracteres.').max(255),
  ano: z.coerce.number().int().optional(),
  numero_final_confirmacao: z.coerce.number().int().optional(),
  confirmar_processos: z.boolean().optional(),
});

const COLUNAS = `id, serie, numero_inicial, numero_final, ano, ambiente, justificativa, status, codigo_status,
  motivo_status, numero_protocolo, acbr_id, usuario_nome,
  to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') AS criado_em`;

const anoAtual = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));

/** Notas já na SEFAZ (tudo que não foi rejeitado) dentro da faixa. Série e número saem do que foi
 *  emitido (payload ou chave); o tipo só serve de último recurso. */
async function notasNaFaixa(db: any, amb: string, serie: number, ini: number, fim: number): Promise<number[]> {
  const r = await db.query(
    `SELECT DISTINCT numero FROM (
       SELECT COALESCE(ns.numero, NULLIF(ns.payload->'infNFe'->'ide'->>'nNF','')::int,
                       NULLIF(substring(ns.chave_acesso from 26 for 9),'')::int) AS numero,
              COALESCE(NULLIF(ns.payload->'infNFe'->'ide'->>'serie','')::int,
                       NULLIF(substring(ns.chave_acesso from 23 for 3),'')::int,
                       CASE WHEN ns.tipo = 'LOCAL' THEN $5::int ELSE $6::int END) AS serie
         FROM nfes_saida ns
        WHERE ns.status <> 'REJEITADA' AND COALESCE(ns.acbr_environment,'homologacao') = $1
     ) x WHERE serie = $2 AND numero BETWEEN $3 AND $4 ORDER BY numero`,
    [amb, serie, ini, fim, SERIE_DEVOLUCAO, SERIE_EXPORTACAO]);
  return r.rows.map((x: any) => Number(x.numero));
}

/** D-02: processos sem nota cujo número cairia na faixa (série de exportação). */
async function processosNaFaixa(db: any, ini: number, fim: number): Promise<number[]> {
  const r = await db.query(
    `SELECT p.numero FROM processos p
      WHERE p.ativo AND COALESCE(p.numero_nota, p.numero) BETWEEN $1 AND $2
        AND NOT EXISTS (SELECT 1 FROM nfes_saida n WHERE n.processo_id = p.id AND n.status <> 'REJEITADA')
      ORDER BY p.numero`, [ini, fim]);
  return r.rows.map((x: any) => Number(x.numero));
}

/** Envia o pedido já gravado e registra o desfecho. Nunca lança por falha da ACBr.
 *  `reenvio`: o 1º envio pode ter sido homologado, então falha agora nunca libera a faixa. */
async function enviar(db: any, id: string, reenvio = false): Promise<any> {
  const p = (await db.query(`SELECT * FROM nfe_inutilizacoes WHERE id = $1`, [id])).rows[0];
  const emit = (await db.query(`SELECT cnpj FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0] || {};
  try {
    const r = await inutilizarNfe(p.ambiente as Ambiente, {
      cnpj: String(emit.cnpj || '').replace(/\D/g, ''), ano: Number(p.ano), serie: Number(p.serie),
      numero_inicial: Number(p.numero_inicial), numero_final: Number(p.numero_final), justificativa: p.justificativa,
    });
    return gravar(db, id, situacaoDoRetorno(r), r, r?.motivo_status || r?.mensagem || null);
  } catch (e: any) {
    const status = e instanceof AcbrError ? e.status : 0;
    return gravar(db, id, reenvio ? 'PENDENTE' : situacaoDaFalha(status), null, e?.message || 'Falha no envio.');
  }
}

/** Um pedido HOMOLOGADO não volta atrás, aconteça o que acontecer numa consulta posterior.
 *  Num 563 o evento devolvido pela ACBr é o REPETIDO (rejeitado): o XML/PDF dele não comprova nada,
 *  então o id não é guardado e o protocolo da homologação sai do motivo, entre colchetes. */
export async function gravar(db: any, id: string, situacao: SituacaoInutilizacao, r: any, motivo: string | null): Promise<any> {
  const repetido = Number(r?.codigo_status) === 563;
  const protocolo = r?.numero_protocolo || (repetido ? /\[(\d{15})\]/.exec(motivo || '')?.[1] : null) || null;
  const res = await db.query(
    `UPDATE nfe_inutilizacoes SET status = $2, codigo_status = COALESCE($3, codigo_status), motivo_status = $4,
            numero_protocolo = COALESCE($5, numero_protocolo), acbr_id = CASE WHEN $3 = 563 THEN NULL ELSE COALESCE($6, acbr_id) END,
            resposta = COALESCE($7::jsonb, resposta), atualizado_em = now()
      WHERE id = $1 AND (status <> 'HOMOLOGADA' OR (acbr_id IS NULL AND $3 = 102)) RETURNING ${COLUNAS}`,
    [id, situacao, r?.codigo_status || null, motivo, protocolo, repetido ? null : r?.id || null, r ? JSON.stringify(r) : null]);
  return res.rows[0] ?? (await db.query(`SELECT ${COLUNAS} FROM nfe_inutilizacoes WHERE id = $1`, [id])).rows[0];
}

export async function listarInutilizacoes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = (await req.db!.query(`SELECT ${COLUNAS} FROM nfe_inutilizacoes t ORDER BY t.criado_em DESC`)).rows;
    res.json({ success: true, data: rows, ambiente: await ambienteAtual(req.db!) });
  } catch (e) { next(e); }
}

export async function inutilizar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const b = req.body as z.infer<typeof inutilizarSchema>;
    const { serie, numero_inicial: ini, numero_final: fim } = b;
    const falha = (status: number, error: string, message: string, extra?: object) =>
      void res.status(status).json({ success: false, error, message, ...extra });

    if (fim < ini) return falha(400, 'FAIXA', 'O número final não pode ser menor que o inicial.');
    const ano = b.ano ?? anoAtual();
    if (ano !== anoAtual() && ano !== anoAtual() - 1) return falha(400, 'ANO', 'Ano inválido: use o ano atual ou o anterior.');
    if (fim - ini + 1 > FAIXA_GRANDE && b.numero_final_confirmacao !== fim) {
      return falha(409, 'CONFIRMAR_FAIXA', `São ${fim - ini + 1} números. Digite o número final de novo para confirmar.`);
    }

    const ambiente = await ambienteAtual(db);
    if (b.ambiente !== ambiente) {
      return falha(409, 'AMBIENTE_MUDOU', `O ambiente do emitente agora é ${ambiente === 'producao' ? 'PRODUÇÃO' : 'homologação'}. Confira de novo.`);
    }
    // A mesma 2ª chave da emissão: sem ela não sai nada irreversível em produção.
    if (ambiente === 'producao') {
      const ce = (await db.query(`SELECT producao_liberada FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0];
      if (ce?.producao_liberada !== true) return falha(403, 'PRODUCAO_NAO_LIBERADA', 'Inutilização em PRODUÇÃO não liberada para esta empresa.');
    }
    const usadas = await notasNaFaixa(db, ambiente, serie, ini, fim);
    if (usadas.length) {
      return falha(409, 'NUMERO_COM_NOTA', `Já existe NF-e com número nesta faixa: ${usadas.slice(0, 10).join(', ')}${usadas.length > 10 ? '…' : ''}.`);
    }
    if (serie === SERIE_EXPORTACAO && !b.confirmar_processos) {
      const processos = await processosNaFaixa(db, ini, fim);
      if (processos.length) {
        return falha(409, 'CONFIRMAR_PROCESSOS',
          `A faixa atinge ${processos.length} processo(s) sem NF-e neste sistema.`, { processos });
      }
    }

    // Trava por tenant: dois pedidos ao mesmo tempo não podem passar pela checagem de sobreposição.
    const novo = await db.transaction(async (c) => {
      await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':nfe_inutilizacao'))`);
      const outro = (await c.query(
        `SELECT numero_inicial, numero_final, status FROM nfe_inutilizacoes
          WHERE ambiente = $1 AND serie = $2 AND status IN ('HOMOLOGADA','PENDENTE')
            AND numero_inicial <= $4 AND numero_final >= $3 LIMIT 1`, [ambiente, serie, ini, fim])).rows[0];
      if (outro) return { outro };
      const id = (await c.query(
        `INSERT INTO nfe_inutilizacoes (serie, numero_inicial, numero_final, ano, ambiente, justificativa, usuario_id, usuario_nome)
         VALUES ($1,$2,$3,$4,$5,$6,(SELECT id FROM usuarios WHERE id = $7), left($8, 121)) RETURNING id`,
        [serie, ini, fim, ano, ambiente, b.justificativa, req.user?.userId ?? null, req.user?.nome ?? null])).rows[0].id;
      return { id };
    });
    if ('outro' in novo) {
      const o = novo.outro;
      return falha(409, 'FAIXA_SOBREPOSTA', `A faixa cruza com o pedido ${o.numero_inicial}–${o.numero_final} (${o.status}).`);
    }
    res.json({ success: true, data: await enviar(db, novo.id) });
  } catch (e) { next(e); }
}

async function carregar(req: Request): Promise<any> {
  if (!z.string().uuid().safeParse(req.params.id).success) return null;
  return (await req.db!.query(`SELECT * FROM nfe_inutilizacoes WHERE id = $1`, [req.params.id])).rows[0] ?? null;
}

/** Resolve um PENDENTE: consulta pelo id da ACBr; sem id (ou com `erro`), reenvia o MESMO pedido.
 *  Se a SEFAZ já tinha homologado, o reenvio volta 563 e o registro vira HOMOLOGADA. */
export async function reconsultarInutilizacao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!;
    const p = await carregar(req);
    if (!p) { res.status(404).json({ success: false, message: 'Pedido não encontrado.' }); return; }
    if (p.status !== 'PENDENTE') { res.status(409).json({ success: false, message: 'Este pedido já tem resposta.' }); return; }
    if (p.acbr_id) {
      const r = await consultarInutilizacaoNfe(p.ambiente as Ambiente, p.acbr_id);
      if (String(r?.status || '').toLowerCase() !== 'erro') {
        res.json({ success: true, data: await gravar(db, p.id, situacaoDoRetorno(r), r, r?.motivo_status || r?.mensagem || null) });
        return;
      }
    }
    // Não reenvia em cima de um envio ainda em andamento (o POST espera até 90 s).
    const vez = await db.query(
      `UPDATE nfe_inutilizacoes SET atualizado_em = now()
        WHERE id = $1 AND status = 'PENDENTE' AND atualizado_em < now() - interval '2 minutes' RETURNING id`, [p.id]);
    if (!vez.rows[0]) {
      res.status(409).json({ success: false, message: 'Este pedido foi enviado há pouco. Aguarde 2 minutos e reconsulte.' });
      return;
    }
    res.json({ success: true, data: await enviar(db, p.id, true) });
  } catch (e) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}

async function baixar(req: Request, res: Response, next: NextFunction, tipo: 'xml' | 'pdf'): Promise<void> {
  try {
    const p = await carregar(req);
    if (!p?.acbr_id) { res.status(404).json({ success: false, message: 'Pedido sem registro na ACBr.' }); return; }
    if (tipo === 'xml') res.type('application/xml').send(await getInutilizacaoXml(p.ambiente as Ambiente, p.acbr_id));
    else res.type('application/pdf').send(await getInutilizacaoPdf(p.ambiente as Ambiente, p.acbr_id));
  } catch (e) {
    if (e instanceof AcbrError) { res.status(400).json({ success: false, message: e.message }); return; }
    next(e);
  }
}
export const inutilizacaoXml = (req: Request, res: Response, next: NextFunction) => baixar(req, res, next, 'xml');
export const inutilizacaoPdf = (req: Request, res: Response, next: NextFunction) => baixar(req, res, next, 'pdf');
