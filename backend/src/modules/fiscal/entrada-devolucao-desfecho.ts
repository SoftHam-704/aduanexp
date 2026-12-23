// Saída manual das duas situações em que o sistema não tem como saber o que a SEFAZ fez (18/12/2026):
// entrada presa sem registro na ACBr (queda, duplicidade) e cancelamento de entrada sem resposta. A gerência
// consulta a chave no portal da SEFAZ e informa; nada é adivinhado e nada é transmitido daqui.
import { Request, Response, NextFunction } from 'express';
import { aplicarStatusNota, chaveDoPayload, temDevolucao, CANCELAMENTO_PENDENTE, existeNaSefaz } from './entrada-devolucao';
import { devolverNumero } from './entrada-devolucao-emissao';

async function carregar(db: any, id: string) {
  if (!await temDevolucao(db)) return null;
  const n = (await db.query(
    `SELECT e.id, e.status, e.numero, e.acbr_id, e.acbr_environment, e.chave_acesso, e.payload, e.motivo_rejeicao, e.acbr_status,
            o.numero AS origem_numero
       FROM nfes_saida e JOIN nfes_saida o ON o.id = e.nfe_origem_id
      WHERE e.id = $1 AND e.tipo = 'ENTRADA_DEV'`, [id])).rows[0];
  if (!n) return null;
  const situacao: 'ENVIO' | 'CANCELAMENTO' | null =
    n.status === 'PROCESSANDO' && !n.acbr_id ? 'ENVIO'
    : n.status === 'AUTORIZADA' && String(n.motivo_rejeicao || '').startsWith(CANCELAMENTO_PENDENTE) ? 'CANCELAMENTO' : null;
  return { ...n, situacao, chave: n.chave_acesso || chaveDoPayload(n.payload) };
}

const NADA_A_RESOLVER = { success: false, error: 'NADA_A_RESOLVER', message: 'Esta nota não tem desfecho pendente.' };

/** GET /api/fiscal/nfe/:id/devolucao/desfecho — o que conferir no portal. */
export async function verDesfecho(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const n = await carregar(req.db!, req.params.id);
    if (!n?.situacao) { res.status(409).json(NADA_A_RESOLVER); return; }
    res.json({ success: true, data: {
      situacao: n.situacao, numero: n.numero, origem_numero: n.origem_numero, chave: n.chave,
      ambiente: n.acbr_environment, motivo: n.motivo_rejeicao, existe_na_sefaz: existeNaSefaz(n.acbr_status),
    } });
  } catch (e) { next(e); }
}

/** POST /api/fiscal/nfe/:id/devolucao/desfecho  body: { resultado: 'AUTORIZADA'|'NAO_EXISTE'|'CANCELADA', protocolo? } */
export async function informarDesfecho(req: Request, res: Response, next: NextFunction): Promise<void> {
  const recusar = (http: number, error: string, message: string) => { res.status(http).json({ success: false, error, message }); };
  try {
    const db = req.db!; const { id } = req.params;
    const n = await carregar(db, id);
    if (!n?.situacao) { res.status(409).json(NADA_A_RESOLVER); return; }
    const resultado = String(req.body?.resultado || '');
    const protocolo = String(req.body?.protocolo || '').replace(/\D/g, '');
    const validos = n.situacao === 'ENVIO' ? ['AUTORIZADA', 'NAO_EXISTE'] : ['AUTORIZADA', 'CANCELADA'];
    if (!validos.includes(resultado)) return recusar(400, 'RESULTADO', 'Escolha o que o portal da SEFAZ mostra.');
    if (resultado === 'NAO_EXISTE' && existeNaSefaz(n.acbr_status)) {
      return recusar(409, 'EXISTE_NA_SEFAZ', 'A SEFAZ já respondeu que tem documento com este número. Confira o portal de novo ou reenvie a devolução.');
    }
    const pedeProtocolo = resultado === 'CANCELADA' || (n.situacao === 'ENVIO' && resultado === 'AUTORIZADA');
    if (pedeProtocolo && protocolo.length !== 15) return recusar(400, 'PROTOCOLO', 'Informe o número do protocolo (15 dígitos) que o portal mostra.');

    // Marca atômica: não concorre com um reenvio em andamento nem com outro operador.
    const minha = await db.query(
      `UPDATE nfes_saida SET atualizado_em=now() WHERE id=$1 AND (
         (status='PROCESSANDO' AND acbr_id IS NULL AND atualizado_em <= now() - interval '2 minutes')
         OR (status='AUTORIZADA' AND motivo_rejeicao LIKE $2 AND atualizado_em <= now() - interval '2 minutes')) RETURNING id`, [id, `${CANCELAMENTO_PENDENTE}%`]);
    if (!minha.rows.length) return recusar(409, 'AGUARDE', 'O pedido à SEFAZ ainda pode estar em andamento. Aguarde 2 minutos e consulte o portal de novo.');

    const quem = `informado por ${req.user?.userId || 'gerência'} após consulta no portal${protocolo ? `, protocolo ${protocolo}` : ''}`;
    let status: string;
    if (resultado === 'NAO_EXISTE') {
      status = await aplicarStatusNota(db, id, 'REJEITADA', { motivo: `Não consta na SEFAZ: ${quem}.`, certeza: true });
      await devolverNumero(db, Number(n.numero));
    } else if (resultado === 'CANCELADA') {
      status = await aplicarStatusNota(db, id, 'CANCELADA', { motivo: `Cancelamento ${quem}.` });
    } else {
      if (n.situacao === 'CANCELAMENTO') await db.query(`UPDATE nfes_saida SET motivo_rejeicao=NULL WHERE id=$1`, [id]);
      status = await aplicarStatusNota(db, id, 'AUTORIZADA', { chave: n.chave, motivo: `Autorizada: ${quem}.` });
    }
    res.json({ success: true, data: { status } });
  } catch (e) { next(e); }
}
