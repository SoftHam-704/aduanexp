-- ============================================================================
--  IBS/CBS configurável para DEVOLUÇÃO (CST + cClassTrib) — 2026-09-14
--  ---------------------------------------------------------------------------
--  Por que: a devolução (`devolucao-payload.ts`, função `espelhaIbsCbs`) espelha
--  CEGAMENTE o CST/cClassTrib da nota de ORIGEM no item devolvido. Isso é correto
--  quando a operação de origem é preservada, mas na devolução de compra "fim
--  específico de exportação" (CFOP miolo 501/504/505 → devolução miolo 503,
--  ver CFOP_DEVOLUCAO em devolucao-payload.ts) o item de origem carrega
--  CST 410 / cClassTrib 410004 (imunidade de EXPORTAÇÃO — código correto na
--  compra, CFOP 5501). A devolução em si NÃO é uma operação de exportação, e a
--  SEFAZ rejeitou com "cStat 1026: Alíquota do IBS da UF inválida" ao herdar
--  410004 no CFOP 5503.
--
--  Pesquisa fiscal (LC 214/2025 art. 17 + convergência da comunidade contábil,
--  sem fonte SEFAZ 100% explícita para este CFOP exato — por isso CONFIGURÁVEL,
--  mesmo motivo que já levou ibscbs_cst/ibscbs_cclasstrib de exportação a existir
--  em 03/08/2026: a tabela oficial pode ter gap ou mudar, e o operador precisa
--  trocar sem esperar deploy) aponta CST 410 / cClassTrib 410999 — "operações
--  não onerosas sem previsão de tributação, não especificadas anteriormente" —
--  como o código correto para a devolução.
--
--  Escopo: SÓ o DDL. A leitura/uso em espelhaIbsCbs (aplicar o override quando o
--  CFOP da devolução for da família fim-específico-de-exportação) fica para o
--  controller de devolução, fora desta migration.
--
--  Idempotente. Rodar primeiro em softhamdev, validar, depois colorado/cosmos.
-- ============================================================================

DO $$
DECLARE
  s text;
BEGIN
  FOREACH s IN ARRAY ARRAY['softhamdev', 'colorado', 'cosmos'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables
                WHERE table_schema = s AND table_name = 'config_nfe') THEN

      EXECUTE format(
        'ALTER TABLE %I.config_nfe ADD COLUMN IF NOT EXISTS ibscbs_cst_devolucao varchar(3)', s);
      EXECUTE format(
        'ALTER TABLE %I.config_nfe ADD COLUMN IF NOT EXISTS ibscbs_cclasstrib_devolucao varchar(6)', s);

      -- Preenche só onde está nulo (não sobrescreve escolha do usuário).
      EXECUTE format(
        'UPDATE %I.config_nfe SET ibscbs_cst_devolucao = ''410'' WHERE ibscbs_cst_devolucao IS NULL', s);
      EXECUTE format(
        'UPDATE %I.config_nfe SET ibscbs_cclasstrib_devolucao = ''410999'' WHERE ibscbs_cclasstrib_devolucao IS NULL', s);

      RAISE NOTICE 'tenant % : config_nfe (devolucao) ok', s;
    ELSE
      RAISE NOTICE 'tenant % : sem config_nfe — ignorado', s;
    END IF;
  END LOOP;
END $$;

-- Conferência
SELECT n.nspname AS tenant,
       (SELECT count(*) FROM information_schema.columns c
         WHERE c.table_schema = n.nspname AND c.table_name = 'config_nfe'
           AND c.column_name IN ('ibscbs_cst_devolucao', 'ibscbs_cclasstrib_devolucao')) AS colunas_novas
  FROM pg_namespace n
 WHERE n.nspname IN ('softhamdev', 'colorado', 'cosmos')
 ORDER BY 1;
