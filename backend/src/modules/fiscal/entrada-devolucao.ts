// Entrada de devolução de exportação (CFOP 3503) — regras de status (18/12/2026, war game devolucao-3503).
// A entrada é uma linha própria em nfes_saida (tipo 'ENTRADA_DEV'), sem processo_id: aponta só para a nota
// original (nfe_origem_id). A original vira 'DEVOLVIDA' quando a SEFAZ autoriza a entrada, o que libera o
// processo para nova emissão. A original nunca é apagada e DEVOLVIDA não volta por reconsulta.

import { NUMERO_OCUPADO } from '../../shared/utils/numeracao-inutilizada';

/** O tenant já recebeu a coluna `nfe_origem_id`? O deploy chega antes do DDL em alguns, e a consulta
 *  precisa citar a coluna direto: chegar a ela por `to_jsonb(linha)` custava quadrático na lista. */
export async function temDevolucao(db: any): Promise<boolean> {
  return (await db.query(
    `SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('nfes_saida') AND attname = 'nfe_origem_id' AND NOT attisdropped`)).rows.length > 0;
}

/** Processo de uma nota, inclusive o da entrada (que chega a ele pela original). */
export const processoDaNota = (a: string, tem: boolean): string =>
  tem ? `COALESCE(${a}.processo_id, (SELECT o.processo_id FROM nfes_saida o WHERE o.id = ${a}.nfe_origem_id))` : `${a}.processo_id`;

const OUTRA_EXPORTACAO_ATIVA = `
  SELECT x.id, x.numero FROM nfes_saida o
    JOIN nfes_saida x ON x.processo_id = o.processo_id AND x.id <> o.id
   WHERE o.id = $1 AND x.tipo = 'EXPORTACAO' AND x.status IN ('AUTORIZADA','PROCESSANDO') LIMIT 1`;

/** Chave de acesso do documento que o payload descreve (MOC: 43 dígitos + DV módulo 11). */
export function chaveDoPayload(payload: any): string {
  const nfe = payload?.infNFe; const ide = nfe?.ide;
  const n = (v: any, t: number) => String(v ?? '').replace(/\D/g, '').padStart(t, '0');
  const base = n(ide?.cUF, 2) + String(ide?.dhEmi || '').slice(2, 7).replace('-', '') + n(nfe?.emit?.CNPJ, 14) + n(ide?.mod, 2)
    + n(ide?.serie, 3) + n(ide?.nNF, 9) + n(ide?.tpEmis ?? 1, 1) + n(ide?.cNF, 8);
  if (base.length !== 43) return '';
  const soma = [...base].reverse().reduce((s, d, i) => s + Number(d) * (2 + (i % 8)), 0);
  const resto = soma % 11;
  return base + (resto < 2 ? 0 : 11 - resto);
}

/** Marca da entrada cujo cancelamento foi pedido e a SEFAZ não respondeu (fica em `motivo_rejeicao`). */
export const CANCELAMENTO_PENDENTE = 'Cancelamento sem resposta da SEFAZ';

/** Marca da entrada que foi (ou pode ter sido) enviada mais de uma vez sem resposta: daí em diante uma rejeição
 *  não prova que o envio anterior não valeu. */
export const REENVIO_SEM_CONFIRMACAO = 'Envio sem confirmação';

/** Respostas que dizem existir documento na SEFAZ com o número desta entrada. */
export const existeNaSefaz = (acbrStatus: unknown): boolean => [204, 539].includes(Number(acbrStatus));

/** Aviso de duas notas valendo (ou nota sem lastro): a lista fiscal destaca pelo prefixo e ele não é sobrescrito. */
const ATENCAO = 'ATENÇÃO';

/** Único caminho para mudar o status de uma nota depois de emitida. Devolve o status que ficou. */
export async function aplicarStatusNota(
  db: any, id: string, status: string,
  dados: { acbrStatus?: number | string | null; chave?: string | null; motivo?: string | null; certeza?: boolean } = {},
): Promise<string> {
  return db.transaction(async (c: any) => {
    const nota = (await c.query(`SELECT * FROM nfes_saida WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!nota) return status;
    if (nota.status === 'DEVOLVIDA') return 'DEVOLVIDA';   // o bloco `autorizacao` da SEFAZ segue em 100 para sempre
    const entrada = nota.tipo === 'ENTRADA_DEV';
    const code = Number(dados.acbrStatus || 0);
    const anterior = String(nota.motivo_rejeicao || '');
    const semConfirmacao = entrada && nota.status === 'PROCESSANDO' && anterior.startsWith(REENVIO_SEM_CONFIRMACAO);
    // Dúvida numa entrada: nunca vira rejeição nem ganha número novo. Fica PROCESSANDO, sem o registro da ACBr,
    // até o reenvio ou o desfecho informado pela gerência. São dois casos:
    //  - 204: a SEFAZ diz já ter este documento (o motivo cita o recibo, não a chave, então não autoriza sozinho);
    //  - rejeição de um reenvio: não prova o destino do envio anterior. 539/206 dizem que o número é de outro.
    // `certeza` = quem chama já sabe que nada chegou (esquema recusado, gerência viu no portal).
    const duvida = entrada && nota.status === 'PROCESSANDO' && (code === 204
      || (status === 'REJEITADA' && semConfirmacao && !(NUMERO_OCUPADO.has(code) && code !== 204)
          && (!dados.certeza || existeNaSefaz(nota.acbr_status))));
    const novo = duvida ? 'PROCESSANDO' : status;
    // Cancelamento pedido e sem resposta: "autorizada" numa consulta não diz que ele não vai ser registrado. A
    // original segue AUTORIZADA (o processo não emite outra) até a SEFAZ cancelar ou a gerência informar o desfecho.
    if (entrada && novo === 'AUTORIZADA' && anterior.startsWith(CANCELAMENTO_PENDENTE)) return 'AUTORIZADA';
    // Entrada autorizada só sai desse estado por cancelamento: resposta atrasada ou duplicada não a rebaixa.
    // Reconfirmada AUTORIZADA ela segue adiante, para remarcar a original (cancelamento que ficou sem resposta).
    if (entrada && nota.status === 'AUTORIZADA' && novo !== 'CANCELADA' && novo !== 'AUTORIZADA') return 'AUTORIZADA';
    let motivo = dados.motivo ?? null;
    if (duvida) motivo = `${REENVIO_SEM_CONFIRMACAO}: a SEFAZ respondeu ${code || 'rejeição'}${motivo ? ` (${motivo})` : ''}. Consulte a chave no portal e use "Resolver".`;
    else if (semConfirmacao && novo === 'PROCESSANDO') motivo = `${REENVIO_SEM_CONFIRMACAO}: ${motivo || 'aguardando a SEFAZ'}`;
    else if (anterior.startsWith(ATENCAO)) motivo = anterior;
    // A prova de que existe documento na SEFAZ não é apagada por uma resposta posterior.
    const codigoGravado = duvida && existeNaSefaz(nota.acbr_status) ? nota.acbr_status : dados.acbrStatus ?? null;
    await c.query(
      `UPDATE nfes_saida SET status=$2, acbr_status=COALESCE($3,acbr_status), chave_acesso=COALESCE($4,chave_acesso),
              motivo_rejeicao=$5, acbr_id = CASE WHEN $6 THEN NULL ELSE acbr_id END,
              atualizado_em = now() - CASE WHEN $7 THEN interval '2 minutes' ELSE interval '0' END WHERE id=$1`,
      [id, novo, codigoGravado, (duvida ? null : dados.chave) || null, motivo, duvida, duvida]);
    if (entrada) {
      const avisar = (ids: string[], texto: string) => {
        console.error(`[devolucao] ${texto} (entrada ${id})`);
        return c.query(`UPDATE nfes_saida SET motivo_rejeicao=$2 WHERE id = ANY($1)`, [ids, `${ATENCAO}: ${texto}`]);
      };
      if (novo === 'AUTORIZADA') {
        const r = await c.query(`UPDATE nfes_saida SET status='DEVOLVIDA', atualizado_em=now() WHERE id=$1 AND status='AUTORIZADA'`, [nota.nfe_origem_id]);
        if (!r.rowCount && (await c.query(`SELECT status FROM nfes_saida WHERE id=$1`, [nota.nfe_origem_id])).rows[0]?.status !== 'DEVOLVIDA') {
          await avisar([id, nota.nfe_origem_id], `a entrada de devolução ${nota.numero} foi autorizada, mas a nota original não estava autorizada. Fale com o contador.`);
        }
      } else if (nota.status === 'AUTORIZADA') {
        // Entrada desfeita na SEFAZ: a original volta a valer, a menos que o processo já tenha outra nota.
        const outra = (await c.query(OUTRA_EXPORTACAO_ATIVA, [nota.nfe_origem_id])).rows[0];
        if (!outra) {
          await c.query(`UPDATE nfes_saida SET status='AUTORIZADA', atualizado_em=now() WHERE id=$1 AND status='DEVOLVIDA'`, [nota.nfe_origem_id]);
        } else {
          await avisar([id, nota.nfe_origem_id, outra.id], `a entrada de devolução ${nota.numero} foi cancelada com a NF-e ${outra.numero} já emitida no processo: há duas exportações valendo. Fale com o contador.`);
        }
      }
    }
    return novo;
  });
}

/** Consultado ANTES de pedir o cancelamento à SEFAZ. `null` = pode pedir. */
export async function motivoParaNaoCancelar(db: any, id: string): Promise<string | null> {
  const nota = (await db.query(`SELECT * FROM nfes_saida WHERE id = $1`, [id])).rows[0];
  if (nota?.status === 'DEVOLVIDA') {
    return 'Esta nota já tem entrada de devolução autorizada e não pode mais ser cancelada.';
  }
  if (nota?.tipo === 'EXPORTACAO' && await temDevolucao(db)) {
    const ent = (await db.query(
      `SELECT numero FROM nfes_saida WHERE tipo='ENTRADA_DEV' AND nfe_origem_id=$1 AND status IN ('PROCESSANDO','AUTORIZADA') LIMIT 1`, [id])).rows[0];
    if (ent) return `Há a entrada de devolução ${ent.numero} para esta nota. Resolva a entrada antes (Validar XML ou Reenviar devolução).`;
  }
  return null;
}

/** Cancelar a entrada devolve a validade à original. Ela volta a AUTORIZADA ANTES do pedido à SEFAZ: assim o
 *  índice de uma exportação ativa por processo impede que uma nota nova saia no meio do cancelamento.
 *  `recusa` = já há nota nova. `desfazer` = a SEFAZ recusou o cancelamento. Sem resposta, fica como está
 *  (fechado) e marcada como pendente: só o cancelamento confirmado ou o desfecho informado pela gerência a soltam. */
export async function travarOriginalParaCancelar(db: any, id: string): Promise<{ recusa?: string; pendente?: boolean; desfazer: () => Promise<void> }> {
  const nada = async () => {};
  const nota = (await db.query(`SELECT * FROM nfes_saida WHERE id = $1`, [id])).rows[0];
  if (nota?.tipo !== 'ENTRADA_DEV' || nota.status !== 'AUTORIZADA') return { desfazer: nada };
  const recusa = async () => {
    const n = (await db.query(OUTRA_EXPORTACAO_ATIVA, [nota.nfe_origem_id])).rows[0]?.numero ?? 'nova';
    return { recusa: `O processo já tem a NF-e ${n} emitida depois desta entrada. Cancelar a entrada deixaria duas exportações valendo; fale com o contador.`, desfazer: nada };
  };
  if ((await db.query(OUTRA_EXPORTACAO_ATIVA, [nota.nfe_origem_id])).rows[0]) return recusa();
  const marcar = (texto: string | null) => db.query(`UPDATE nfes_saida SET motivo_rejeicao=$2, atualizado_em=now() WHERE id=$1 AND status='AUTORIZADA'`, [id, texto]);
  try {
    await db.query(`UPDATE nfes_saida SET status='AUTORIZADA', atualizado_em=now() WHERE id=$1 AND status='DEVOLVIDA'`, [nota.nfe_origem_id]);
  } catch (e: any) {
    if (e?.code === '23505') return recusa();
    throw e;
  }
  // Já havia um pedido sem resposta: a recusa deste não diz nada sobre o anterior, então a pendência fica.
  if (String(nota.motivo_rejeicao || '').startsWith(CANCELAMENTO_PENDENTE)) return { pendente: true, desfazer: nada };
  await marcar(`${CANCELAMENTO_PENDENTE}: consulte a nota no portal e use "Resolver".`);
  return { desfazer: async () => {
    await marcar(null);
    await db.query(`UPDATE nfes_saida SET status='DEVOLVIDA', atualizado_em=now() WHERE id=$1 AND status='AUTORIZADA'`, [nota.nfe_origem_id]);
  } };
}

/** Documentos de transporte e despacho que usam a nota: alerta de cancelamento e de devolução. */
export async function vinculosDaNota(db: any, id: string, chave: string | null): Promise<{ tipo: string; numero: string; situacao: string | null }[]> {
  return (await db.query(`
    SELECT 'MIC' AS tipo, m.numero::text AS numero, NULL::text AS situacao
      FROM mic_nfes_saida x JOIN mic m ON m.id = x.mic_id
     WHERE x.nfe_saida_id = $1 AND m.ativo
    UNION ALL
    SELECT DISTINCT 'CRT', c.numero::text, NULL::text
      FROM mic_nfes_saida x JOIN mic m ON m.id = x.mic_id JOIN crt c ON c.id = m.crt_id
     WHERE x.nfe_saida_id = $1 AND m.ativo AND c.ativo
    UNION ALL
    SELECT DISTINCT 'MDF-e', m.numero::text, m.status::text
      FROM mdfe_documentos d JOIN mdfe m ON m.id = d.mdfe_id
     WHERE (d.nfe_saida_id = $1 OR d.chave = $2) AND m.ativo AND m.status IN ('PROCESSANDO','AUTORIZADO','ENCERRADO')
    UNION ALL
    SELECT 'DU-E', COALESCE(d.numero, 'sem número')::text, d.status::text
      FROM due_nfes x JOIN due d ON d.id = x.due_id
     WHERE x.nfe_saida_id = $1 AND x.viva
    UNION ALL
    SELECT 'Manifestação CCT (MIC)', m.numero::text, c.status::text
      FROM mic_nfes_saida x JOIN mic m ON m.id = x.mic_id JOIN mic_manifestacoes_cct c ON c.mic_id = m.id
     WHERE x.nfe_saida_id = $1 AND c.viva`, [id, chave])).rows;
}
