# F3.5 passo 1 — migration do índice único de adoção (01/12/2026)

Arquivo: `db/due_conciliacao_unico_adotada_2026-11-30.sql` (revisado: idempotente, guardas public/réplica/tabela/duplicata, lock_timeout 3 s, nome do índice ok; tabela vazia nos reais, CREATE instantâneo).
Execução: primário (`pg_is_in_recovery()=false`), 1 transação por tenant, ordem aquidaban, cosmos, colorado. Sem lock timeout, sem erro.

| Tenant | Aplicado | 2ª execução | Índice (UNIQUE parcial `resultado='ADOTADA'`, indisvalid) | Contagens antes = depois | conciliacao_modo |
|---|---|---|---|---|---|
| aquidaban | sim | no-op | sim / true | sim (conc 0, due 0, nfes 0, eventos 0, processos 85) | DESLIGADA |
| cosmos | sim | no-op | sim / true | sim (0, 0, 0, 0, 175) | DESLIGADA |
| colorado | sim | no-op | sim / true | sim (0, 4, 38, 20, 398) | DESLIGADA |
| softhamdev | já existia (só confirmado) | n/a | sim / true | sim (16, 3, 4, 15, 10) | DESLIGADA |

Índices por schema: 313 antes, 314 depois (só +1) em cada real. `public` inalterado (34).
Reversão: `DROP INDEX IF EXISTS <tenant>.uq_due_conciliacao_adotada_numero;`
