// Numeração da série 1 (exportação). A NF-e de saída 7501 e a entrada de devolução (3503) disputam a
// mesma série, então quem escolhe o número passa por aqui, com a mesma trava.
import { foraDasFaixas, ambienteAtual, SERIE_EXPORTACAO } from './numeracao-inutilizada';

/** Números já consumidos. DEVOLVIDA segue autorizada na SEFAZ; a entrada, mesmo cancelada, gastou o número. */
export const SQL_NUMERO_OCUPADO_SERIE_EXPORT =
  `((tipo = 'EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO','DEVOLVIDA')) OR (tipo = 'ENTRADA_DEV' AND status <> 'REJEITADA'))`;

/** Próximo número livre: contador configurado, maior nº já emitido e maior nº de processo.
 *  REJEITADA não consome numeração (a SEFAZ não registra o documento). Leitura pura. */
export async function numeroSerieExportProjetado(db: any): Promise<number> {
  const nx = await db.query(`
    SELECT GREATEST(
             COALESCE((SELECT proximo_numero FROM numeracao_fiscal
                        WHERE tipo_documento_codigo = 'NFE_EXPORT'), 0),
             COALESCE((SELECT MAX(numero) FROM nfes_saida WHERE ${SQL_NUMERO_OCUPADO_SERIE_EXPORT}), 0) + 1,
             COALESCE((SELECT MAX(numero) FROM processos), 0) + 1
           )::int AS n`);
  return foraDasFaixas(db, SERIE_EXPORTACAO, await ambienteAtual(db), Number(nx.rows[0].n));
}

/** Reserva o número e avança o contador. `c` PRECISA ser a conexão de uma transação (trava por tenant). */
export async function reservarNumeroSerieExport(c: any): Promise<number> {
  await c.query(`SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':nfe_export_numero'))`);
  const n = await numeroSerieExportProjetado(c);
  // O contador nunca RETROCEDE aqui (mesma regra do MIC/CRT e da criação de processo).
  await c.query(
    `UPDATE numeracao_fiscal SET proximo_numero = $1, atualizado_em = now()
      WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero <= $2`, [n + 1, n]);
  return n;
}

/** O número está preso por uma devolução (nota devolvida ou a própria entrada)? Vale mesmo com o número
 *  fixado no processo: reenviá-lo só bateria no índice único, ou voltaria 539 da SEFAZ. */
export async function numeroPresoPorDevolucao(db: any, numero: number): Promise<boolean> {
  return (await db.query(
    `SELECT 1 FROM nfes_saida WHERE numero = $1 AND (status = 'DEVOLVIDA' OR (tipo = 'ENTRADA_DEV' AND status <> 'REJEITADA')) LIMIT 1`,
    [numero])).rows.length > 0;
}
