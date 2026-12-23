-- ============================================================================
-- nfe_entrada_devolucao_2026-12-18.sql
-- NF-e de ENTRADA de devolucao de exportacao, CFOP 3503
-- (docs/war-game/devolucao-3503, fase 1).
--
-- Linha nova em nfes_saida, tipo 'ENTRADA_DEV':
--   nfe_origem_id  = a nota de exportacao devolvida (obrigatorio);
--   processo_id    = NULL e venda_local_id = NULL. O processo e alcancado SO
--                    pela origem, para nenhuma consulta por processo_id
--                    enxergar a entrada.
-- A nota original passa a status 'DEVOLVIDA' (pelo app, so com cStat 100 da
-- entrada). status nao tem CHECK: nada a alterar para aceitar o valor.
--
-- O que o banco NAO garante (regra do app): a origem ser tipo EXPORTACAO e
-- estar AUTORIZADA.
--
-- uq_nfes_saida_numero_export_vivo e recriado: a numeracao de exportacao e a
-- mesma serie da entrada (D-04), e nota DEVOLVIDA continua usando o numero
-- (war game R3). O app (fase 2) precisa contar ENTRADA_DEV e DEVOLVIDA no
-- "proximo numero"; publicar DDL e codigo juntos.
--
-- Como rodar (por tenant, no PRIMARIO -- pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/nfe_entrada_devolucao_2026-12-18.sql
--   -- demais tenants SOMENTE com aprovacao do dono (fase 5):
--   SET search_path TO "colorado",   public; \i db/nfe_entrada_devolucao_2026-12-18.sql
--   SET search_path TO "cosmos",     public; \i db/nfe_entrada_devolucao_2026-12-18.sql
--   SET search_path TO "aquidaban",  public; \i db/nfe_entrada_devolucao_2026-12-18.sql
--
-- Idempotente e atomico (um unico DO). Nao altera dados.
-- Desfazer (so sem linha ENTRADA_DEV e sem status DEVOLVIDA):
--   DROP INDEX uq_nfes_saida_entrada_dev_ativa, idx_nfes_saida_origem_id;
--   recriar chk_nfes_saida_origem (so EXPORTACAO/LOCAL) e
--   uq_nfes_saida_numero_export_vivo (tipo EXPORTACAO; AUTORIZADA/PROCESSANDO);
--   ALTER TABLE nfes_saida DROP COLUMN nfe_origem_id;
-- ============================================================================

DO $mig$
BEGIN
  IF current_schema() IS NULL OR current_schema() = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;

  -- Nao enfileirar a emissao de NF-e atras de um lock: falha e roda de novo.
  PERFORM set_config('lock_timeout', '5s', true);

  ALTER TABLE nfes_saida ADD COLUMN IF NOT EXISTS nfe_origem_id uuid;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'nfes_saida'::regclass
                    AND conname = 'nfes_saida_nfe_origem_id_fkey') THEN
    ALTER TABLE nfes_saida
      ADD CONSTRAINT nfes_saida_nfe_origem_id_fkey
      FOREIGN KEY (nfe_origem_id) REFERENCES nfes_saida (id);
  END IF;

  -- Sempre recriado (rodar de novo corrige versao anterior).
  ALTER TABLE nfes_saida
    DROP CONSTRAINT IF EXISTS chk_nfes_saida_origem,
    ADD CONSTRAINT chk_nfes_saida_origem CHECK (
         (tipo = 'EXPORTACAO'  AND processo_id IS NOT NULL    AND nfe_origem_id IS NULL)
      OR (tipo = 'LOCAL'       AND venda_local_id IS NOT NULL AND nfe_origem_id IS NULL)
      OR (tipo = 'ENTRADA_DEV' AND nfe_origem_id IS NOT NULL  AND nfe_origem_id <> id
                               AND processo_id IS NULL        AND venda_local_id IS NULL)
    );

  -- FK sempre indexada (e "entradas desta nota").
  CREATE INDEX IF NOT EXISTS idx_nfes_saida_origem_id
    ON nfes_saida (nfe_origem_id)
    WHERE nfe_origem_id IS NOT NULL;

  -- No maximo uma entrada viva por nota original (duplo clique / 2 abas).
  CREATE UNIQUE INDEX IF NOT EXISTS uq_nfes_saida_entrada_dev_ativa
    ON nfes_saida (nfe_origem_id)
    WHERE tipo = 'ENTRADA_DEV' AND status IN ('PROCESSANDO', 'AUTORIZADA');

  -- Numero usado nunca volta: inclui a entrada e a original DEVOLVIDA.
  IF NOT EXISTS (SELECT 1 FROM pg_indexes
                  WHERE schemaname = current_schema()
                    AND indexname = 'uq_nfes_saida_numero_export_vivo'
                    AND indexdef LIKE '%ENTRADA_DEV%'
                    AND indexdef LIKE '%DEVOLVIDA%') THEN
    DROP INDEX IF EXISTS uq_nfes_saida_numero_export_vivo;
    CREATE UNIQUE INDEX uq_nfes_saida_numero_export_vivo
      ON nfes_saida (numero)
      WHERE tipo IN ('EXPORTACAO', 'ENTRADA_DEV')
        AND status IN ('AUTORIZADA', 'PROCESSANDO', 'DEVOLVIDA')
        AND numero IS NOT NULL;
  END IF;
END $mig$;
