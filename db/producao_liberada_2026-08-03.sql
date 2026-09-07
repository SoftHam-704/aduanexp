-- ============================================================================
--  Liberação de PRODUÇÃO por tenant — dupla chave (2026-08-03)
--  ---------------------------------------------------------------------------
--  Antes: `if (amb === 'producao') faltando.push(...)` — trava fixa no código.
--  Apagar aquela linha resolveria o dia e deixaria Colorado e Cosmos emitindo
--  nota fiscal REAL sem que ninguém tivesse decidido isso explicitamente.
--
--  Agora são DUAS chaves, e as duas ficam em lugares diferentes de propósito:
--    1ª  config_emitente.ambiente = 1        → escolha na tela (reversível, do usuário)
--    2ª  config_emitente.producao_liberada   → só por este SQL (deliberada, com trilha)
--  Emissão em produção exige as duas. O padrão é FALSE: tenant novo nasce travado.
--
--  Mesmo padrão de dupla chave já usado na DU-E (docs/DUE_BLUEPRINT.md).
--  Regra que continua valendo: [[regra_nunca_producao]] — homologação é o normal;
--  produção é exceção autorizada caso a caso pelo dono.
--
--  Idempotente.
-- ============================================================================

DO $$
DECLARE s text;
BEGIN
  FOREACH s IN ARRAY ARRAY['softhamdev', 'colorado', 'cosmos'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables
                WHERE table_schema = s AND table_name = 'config_emitente') THEN
      EXECUTE format('ALTER TABLE %I.config_emitente
        ADD COLUMN IF NOT EXISTS producao_liberada boolean NOT NULL DEFAULT false', s);
      EXECUTE format('ALTER TABLE %I.config_emitente
        ADD COLUMN IF NOT EXISTS producao_liberada_em timestamptz', s);
      EXECUTE format('ALTER TABLE %I.config_emitente
        ADD COLUMN IF NOT EXISTS producao_liberada_por text', s);
      RAISE NOTICE 'tenant % : trava de produção instalada (padrão = travado)', s;
    END IF;
  END LOOP;
END $$;

-- ─────────────────────────────────────────────────────────────────────────────
--  PARA LIBERAR UM TENANT (rodar CONSCIENTEMENTE, um de cada vez):
--
--     UPDATE colorado.config_emitente
--        SET producao_liberada = true,
--            producao_liberada_em = now(),
--            producao_liberada_por = '<quem autorizou>'
--      WHERE singleton = true;
--
--  PARA TRAVAR DE VOLTA (imediato, não precisa de deploy):
--
--     UPDATE colorado.config_emitente SET producao_liberada = false WHERE singleton = true;
-- ─────────────────────────────────────────────────────────────────────────────

SELECT n.nspname AS tenant,
       (SELECT count(*) FROM information_schema.columns c
         WHERE c.table_schema = n.nspname AND c.table_name = 'config_emitente'
           AND c.column_name LIKE 'producao_liberada%') AS colunas
  FROM pg_namespace n
 WHERE n.nspname IN ('softhamdev', 'colorado', 'cosmos')
 ORDER BY 1;
