// Emissão da entrada de devolução de exportação (war game devolucao-3503, fase 3).
// Produção liberada em 23/12/2026 por decisão do dono (CFOP 3503; IBS/CBS repete o da nota original).
// Continua valendo a dupla chave: config_emitente.producao_liberada da empresa.
import { Request, Response, NextFunction } from 'express';
import { emitirNfe as acbrEmitir, consultarNfe as acbrConsultar, AcbrError } from '../../services/acbr.service';
import { nfeAutorizada } from '../../shared/utils/sefaz';
import { ambienteAtual, NUMERO_OCUPADO } from '../../shared/utils/numeracao-inutilizada';
import { reservarNumeroSerieExport, numeroSerieExportProjetado } from '../../shared/utils/numeracao-export';
import { aplicarStatusNota, temDevolucao, vinculosDaNota, REENVIO_SEM_CONFIRMACAO } from './entrada-devolucao';
import { buildEntradaDevolucaoPayload } from './entrada-devolucao-payload';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MAX_ENVIOS = 3;

/** Devolve o número à série quando ele não foi consumido e ninguém pegou o seguinte. Mesma trava da reserva. */
export const devolverNumero = (db: any, numero: number) => db.transaction(async (c: any) => {
  await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':nfe_export_numero'))`);
  await c.query(
    `UPDATE numeracao_fiscal SET proximo_numero=$1, atualizado_em=now()
      WHERE tipo_documento_codigo='NFE_EXPORT' AND proximo_numero=$2`, [numero, numero + 1]);
});

type Avaliacao =
  | { erro: [number, string, string] }
  | { original: any; viva: any; reenvio: boolean; amb: 'homologacao' | 'producao' };

/** As condições para devolver a NF-e. Um lugar só: a conferência da tela e a emissão. */
async function avaliarDevolucao(db: any, id: string): Promise<Avaliacao> {
  const erro = (http: number, codigo: string, msg: string): Avaliacao => ({ erro: [http, codigo, msg] });
  if (!await temDevolucao(db)) return erro(409, 'SEM_ESTRUTURA', 'A devolução de exportação ainda não está disponível para esta empresa.');
  const original = (await db.query(
    `SELECT id, tipo, status, numero, chave_acesso, payload, acbr_environment, processo_id,
            to_char(criado_em AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS data
       FROM nfes_saida WHERE id = $1`, [id])).rows[0];
  if (!original) return erro(404, 'NAO_ENCONTRADA', 'NF-e não encontrada.');
  if (original.tipo !== 'EXPORTACAO' || original.status !== 'AUTORIZADA') {
    return erro(409, 'NOTA_INCOMPATIVEL', 'Só uma NF-e de exportação AUTORIZADA pode ser devolvida.');
  }
  if (String(original.chave_acesso || '').length !== 44 || !original.payload?.infNFe?.det?.length) {
    return erro(409, 'SEM_XML', 'Esta NF-e não tem chave ou conteúdo gravado para espelhar.');
  }
  // 3503 é o par da 7501. Devolver venda direta pede outro CFOP, que só o contador define.
  if (original.payload.infNFe.det.some((d: any) => String(d.prod?.CFOP) !== '7501')) {
    return erro(409, 'CFOP_INCOMPATIVEL', 'A devolução por aqui vale só para nota de fim específico (CFOP 7501). Esta tem outro CFOP: fale com o contador.');
  }
  // O dia que vai no texto da nota é o da emissão original, no fuso em que ela saiu.
  original.data = String(original.payload.infNFe.ide?.dhEmi || '').slice(0, 10) || original.data;
  const amb = await ambienteAtual(db);
  // Dupla chave de produção, a mesma da emissão e da inutilização. Fica mesmo quando a trava de homologação sair.
  if (amb === 'producao') {
    const liberada = (await db.query(`SELECT producao_liberada FROM config_emitente WHERE singleton = true LIMIT 1`)).rows[0]?.producao_liberada;
    if (liberada !== true) return erro(409, 'PRODUCAO_NAO_LIBERADA', 'Emissão em PRODUÇÃO não liberada para esta empresa.');
  }
  if (original.acbr_environment !== amb) return erro(409, 'AMBIENTE_DIFERENTE', 'A NF-e foi emitida em outro ambiente.');

  const viva = (await db.query(
    `SELECT id, status, acbr_id, numero, payload, atualizado_em > now() - interval '2 minutes' AS recente FROM nfes_saida
      WHERE tipo='ENTRADA_DEV' AND nfe_origem_id=$1 AND status IN ('PROCESSANDO','AUTORIZADA')`, [id])).rows[0];
  // Sem acbr_id = o envio anterior caiu na rede. Reenvia o MESMO número e conteúdo: quem deduplica é a SEFAZ.
  const reenvio = viva?.status === 'PROCESSANDO' && !viva.acbr_id;
  if (viva && !reenvio) return erro(409, 'EMISSAO_EM_ANDAMENTO', `Já existe a entrada ${viva.numero} para esta nota. Use "Validar XML" nela.`);
  if (reenvio && viva.recente) {   // idade medida no banco (o relógio do app tem outro fuso)
    return erro(409, 'AGUARDE', 'O envio anterior ainda pode estar em andamento. Aguarde 2 minutos para reenviar.');
  }
  return { original, viva, reenvio, amb };
}

/** GET /api/fiscal/nfe/:id/devolucao — o que o operador confere antes de emitir. Só leitura. */
export async function previaEntradaDevolucao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = req.db!; const { id } = req.params;
    const av = await avaliarDevolucao(db, id);
    if ('erro' in av) { const [http, error, message] = av.erro; res.status(http).json({ success: false, error, message }); return; }
    const { original, viva, reenvio, amb } = av;
    const nfe = original.payload.infNFe;
    const processo = original.processo_id
      ? (await db.query(`SELECT numero FROM processos WHERE id = $1`, [original.processo_id])).rows[0]?.numero ?? null : null;
    res.json({ success: true, data: {
      ambiente: amb, reenvio,
      numero: original.numero, chave: original.chave_acesso, data: original.data, processo,
      destinatario: nfe.dest?.xNome ?? '', valor: Number(nfe.total?.ICMSTot?.vNF) || 0,
      numero_entrada: reenvio ? Number(viva.numero) : await numeroSerieExportProjetado(db),
      itens: nfe.det.map((d: any) => ({ item: d.nItem, codigo: d.prod.cProd, descricao: d.prod.xProd, quantidade: Number(d.prod.qCom), unidade: d.prod.uCom, valor: Number(d.prod.vProd) })),
      vinculos: await vinculosDaNota(db, id, original.chave_acesso),
    } });
  } catch (e) { next(e); }
}

/** POST /api/fiscal/nfe/:id/devolucao  body: { motivo } — emite a entrada que devolve a NF-e :id. */
export async function emitirEntradaDevolucao(req: Request, res: Response, next: NextFunction): Promise<void> {
  const recusar = (http: number, error: string, message: string) => { res.status(http).json({ success: false, error, message }); };
  try {
    const db = req.db!; const { id } = req.params;
    const motivo = String(req.body?.motivo || '').trim();
    if (motivo.length < 15) return recusar(400, 'MOTIVO', 'Informe o motivo da devolução (ao menos 15 caracteres).');

    const av = await avaliarDevolucao(db, id);
    if ('erro' in av) return recusar(...av.erro);
    const { original, viva, reenvio, amb } = av;

    const queimados: number[] = [];
    let reenviando = reenvio;   // vale só para o 1º envio: o retry por número ocupado é uma entrada nova
    for (let envio = 1; envio <= MAX_ENVIOS; envio++) {
      // Reserva ANTES de transmitir (anti dupla-emissão e anti-órfã).
      const reserva: { id: string; numero: number; payload: any } | null = reenviando ? viva : await db.transaction(async (c: any) => {
        const o = (await c.query(`SELECT status FROM nfes_saida WHERE id=$1 FOR UPDATE`, [id])).rows[0];
        if (o?.status !== 'AUTORIZADA') return null;
        const numero = await reservarNumeroSerieExport(c);
        const payload = buildEntradaDevolucaoPayload({
          original: original.payload, chaveOriginal: original.chave_acesso, numeroOriginal: Number(original.numero),
          dataOriginal: original.data, numero, motivo,
        });
        const linha = (await c.query(
          `INSERT INTO nfes_saida (tipo, nfe_origem_id, status, acbr_environment, numero, payload, atualizado_em)
           VALUES ('ENTRADA_DEV',$1,'PROCESSANDO',$2,$3,$4,now()) RETURNING id`, [id, amb, numero, JSON.stringify(payload)])).rows[0];
        return { id: linha.id, numero, payload };
      });
      if (!reserva) return recusar(409, 'NOTA_MUDOU', 'A nota mudou enquanto a devolução era preparada. Nada foi transmitido.');
      const numero = Number(reserva.numero);
      if (reenviando) {
        // Só UM reenvio por vez: quem não conseguir a marca não transmite.
        const minha = await db.query(
          `UPDATE nfes_saida SET atualizado_em=now(), motivo_rejeicao=$2 WHERE id=$1 AND status='PROCESSANDO' AND acbr_id IS NULL
              AND atualizado_em <= now() - interval '2 minutes' RETURNING id`, [reserva.id, `${REENVIO_SEM_CONFIRMACAO}: reenvio em andamento.`]);
        if (!minha.rows.length) return recusar(409, 'EMISSAO_EM_ANDAMENTO', 'Outro reenvio desta entrada está em andamento.');
      }

      let acbrId = ''; let codigo = 0; let textoSefaz = ''; let chave = ''; let incerto = false; let conteudoRecusado = false;
      try {
        const reg: any = await acbrEmitir(amb, reserva.payload);
        acbrId = String(reg?.id || '');
        if (acbrId) await db.query(`UPDATE nfes_saida SET acbr_id=$1 WHERE id=$2 AND acbr_id IS NULL AND status='PROCESSANDO'`, [acbrId, reserva.id]);
        for (let i = 0; i < 6 && acbrId; i++) {
          const au = (await acbrConsultar(amb, acbrId) as any)?.autorizacao || {};
          codigo = Number(au.codigo_status || 0); textoSefaz = au.motivo_status || ''; chave = au.chave_acesso || '';
          if (codigo) break;
          await sleep(1500);
        }
      } catch (e: any) {
        textoSefaz = e?.message || 'Erro ao transmitir à ACBr.';
        incerto = !(e instanceof AcbrError) || e.status === 0 || e.status >= 500;
        conteudoRecusado = e instanceof AcbrError && (e.status === 400 || e.status === 422) && /ValidationFailed/i.test(e.message);
      }

      if (!codigo && !acbrId) {
        // Reenvio do MESMO conteúdo recusado no ESQUEMA: o primeiro envio também não passou dali. Outro 4xx
        // (ex.: documento repetido) não prova nada e a entrada segue presa.
        if (reenviando && conteudoRecusado) {
          if (await aplicarStatusNota(db, reserva.id, 'REJEITADA', { motivo: textoSefaz, certeza: true }) !== 'REJEITADA') {
            return recusar(502, 'TRANSMISSAO_INCERTA', `${textoSefaz} A SEFAZ já tinha respondido duplicidade para a entrada nº ${numero}: consulte a chave no portal e use "Resolver".`);
          }
          await devolverNumero(db, numero);
          return recusar(502, 'FALHA_TRANSMISSAO', `${textoSefaz} A entrada nº ${numero} ficou rejeitada e a nota original continua autorizada.`);
        }
        if (incerto || reenviando) {
          await db.query(`UPDATE nfes_saida SET motivo_rejeicao=$2 WHERE id=$1 AND status='PROCESSANDO'`, [reserva.id, reenviando ? `${REENVIO_SEM_CONFIRMACAO}: ${textoSefaz}` : textoSefaz || null]);
          return recusar(502, 'TRANSMISSAO_INCERTA', `${textoSefaz} A entrada nº ${numero} PODE ter chegado à SEFAZ: ela ficou em processamento. Repita em 2 minutos para reenviar o mesmo número.`);
        }
        await db.query(`DELETE FROM nfes_saida WHERE id=$1`, [reserva.id]);
        await devolverNumero(db, numero);
        return recusar(502, 'FALHA_TRANSMISSAO', textoSefaz || 'Falha ao transmitir: nada chegou à SEFAZ.');
      }

      const pedido = nfeAutorizada(codigo) ? 'AUTORIZADA' : (codigo ? 'REJEITADA' : 'PROCESSANDO');
      const status = await aplicarStatusNota(db, reserva.id, pedido, { acbrStatus: codigo || null, chave, motivo: textoSefaz || null });

      // 539 num número que a gerência declarou inexistente: o documento é a entrada anterior. Ela volta a ficar
      // pendente; número novo aqui seria a segunda entrada da mesma nota.
      if (status === 'REJEITADA' && codigo === 539) {
        const antiga = (await db.query(
          `UPDATE nfes_saida SET status='PROCESSANDO', acbr_id=NULL, acbr_status=539, motivo_rejeicao=$4,
                  atualizado_em=now() - interval '2 minutes'
            WHERE tipo='ENTRADA_DEV' AND nfe_origem_id=$1 AND numero=$2 AND id<>$3 AND status='REJEITADA'
              AND motivo_rejeicao LIKE 'Não consta na SEFAZ%' RETURNING id`,
          [id, numero, reserva.id, `${REENVIO_SEM_CONFIRMACAO}: a SEFAZ tem documento com este número (539). Consulte a chave no portal e use "Resolver".`])).rows[0];
        if (antiga) {
          return recusar(502, 'TRANSMISSAO_INCERTA', `A SEFAZ já tem documento com o nº ${numero}, provavelmente a entrada anterior informada como inexistente. Ela voltou a ficar pendente: consulte a chave no portal e use "Resolver".`);
        }
      }
      if (status === 'REJEITADA') {
        if (NUMERO_OCUPADO.has(codigo)) {
          if (envio < MAX_ENVIOS) { queimados.push(numero); reenviando = false; continue; }
        } else {
          await devolverNumero(db, numero);
        }
      }
      res.json({ success: true, data: {
        emitida: status === 'AUTORIZADA', id: reserva.id, status, codigo, motivo: textoSefaz, chave, numero,
        ambiente: amb, envios: envio, numeros_queimados: queimados,
        orientacao: status === 'PROCESSANDO' && codigo && !nfeAutorizada(codigo) ? 'Consulte a chave no portal da SEFAZ e use "Resolver" na entrada. Não emita outra.' : null,
      } });
      return;
    }
  } catch (e) { next(e); }
}
