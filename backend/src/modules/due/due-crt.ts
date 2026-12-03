/**
 * "Qual é o CRT desta DU-E?" — definição única para lista, tela, pacote e elegíveis.
 *
 * due.crt_id guarda o CRT que ORIGINOU a DU-E. Quando ela nasce das NF-e antes de o CRT existir
 * (02/12/2026, DU-E 26BR0022187101), o vínculo é derivado na leitura: NF-e → MIC → CRT. Mesma regra
 * do backfill de db/due_por_crt_2026-11-24.sql: só vale se a cadeia apontar UM CRT (0 ou >1 = não chuta).
 *
 * Expõe a tabela `crt` no JOIN: use crt.id / crt.numero. `d` = alias da tabela due.
 */
export const sqlCrtDaDue = (d: string) => `
  LEFT JOIN LATERAL (
    SELECT COALESCE(${d}.crt_id, (
      SELECT (array_agg(m.crt_id))[1]
        FROM due_nfes dn
        JOIN mic_nfes_saida mn ON mn.nfe_saida_id = dn.nfe_saida_id
        JOIN mic m ON m.id = mn.mic_id AND m.ativo
        JOIN crt c ON c.id = m.crt_id AND c.ativo
       WHERE dn.due_id = ${d}.id
      HAVING count(DISTINCT m.crt_id) = 1)) AS id
  ) cd ON true
  LEFT JOIN crt ON crt.id = cd.id`;
