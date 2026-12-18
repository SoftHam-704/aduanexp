/**
 * Numeração da NF-e × faixas inutilizadas (docs/war-game/inutilizacao-nfe).
 *
 * Todo lugar que escolhe o número de uma NF-e passa por aqui: número inutilizado nunca mais pode
 * ser oferecido. Contam as faixas HOMOLOGADA e também as PENDENTE (D-05): um pedido sem resposta
 * pode ter sido homologado na SEFAZ. REJEITADA e ERRO não reservam nada.
 */

/** Série de cada fluxo de emissão (a devolução define a sua em SERIE_DEVOLUCAO). */
export const SERIE_EXPORTACAO = 1;

/** Rejeições da SEFAZ que significam "este número não serve mais": 204 duplicidade, 539
 *  duplicidade com chave diferente e 206 número já inutilizado. */
export const NUMERO_OCUPADO = new Set([204, 206, 539]);

export async function ambienteAtual(db: any): Promise<'producao' | 'homologacao'> {
  const r = await db.query(`SELECT ambiente FROM config_emitente WHERE singleton = true LIMIT 1`);
  return Number(r.rows[0]?.ambiente) === 1 ? 'producao' : 'homologacao';
}

/** Devolve `numero`, ou o primeiro número acima dele que não está em faixa inutilizada. Só avança
 *  quando o número CAI dentro de uma faixa: uma faixa lá na frente não faz a série saltar. */
export async function foraDasFaixas(db: any, serie: number, ambiente: string, numero: number): Promise<number> {
  let n = numero;
  for (;;) {
    const r = await db.query(
      `SELECT numero_final FROM nfe_inutilizacoes
        WHERE ambiente = $1 AND serie = $2 AND status IN ('HOMOLOGADA', 'PENDENTE')
          AND numero_final >= $3 AND numero_inicial <= $3
        ORDER BY numero_final DESC LIMIT 1`, [ambiente, serie, n]);
    if (!r.rows[0]) return n;
    n = Number(r.rows[0].numero_final) + 1;
  }
}
