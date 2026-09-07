-- ============================================================================
-- Aduanexp — BOOTSTRAP: extensões compartilhadas em public (rodar UMA vez)
-- ----------------------------------------------------------------------------
-- Multi-tenant schema-per-tenant: extensões usadas por TODOS os tenants devem
-- viver em `public` (que está sempre no search_path), nunca dentro de um tenant.
--
-- Estado encontrado no primário (2026-06-26):
--   • pg_trgm  -> instalada no schema `colorado` (LEGADO — lugar errado)
--   • pgcrypto -> NÃO instalada (e NÃO é necessária: gen_random_uuid() é built-in PG13+)
-- ✅ APLICADO 2026-06-26: pg_trgm movida p/ `public` (ALTER EXTENSION SET SCHEMA).
--    3 índices (public.cidades, softhamdev.fornecedores, softhamdev.clientes)
--    repassaram a public.gin_trgm_ops por OID — sem reindex. Isolamento restaurado.
--
-- ⚠️ ESCRITA NO PRIMÁRIO + AFETA O TENANT LEGADO `colorado`. Aplicar só com
--    aprovação do dono. NÃO rodar na réplica.
--
-- COMO RODAR (uma vez, como superuser):
--   \i bootstrap_public_extensions.sql
-- ============================================================================

-- pg_trgm: relocar do schema `colorado` para `public` (relocável; índices
-- existentes referenciam o opclass por OID e continuam funcionando após o move).
-- Risco a checar antes: se o app legado chama operadores/funcs trgm (%, similarity)
-- com search_path = só `colorado`, passa a precisar de `public` no search_path.
-- Reversível: ALTER EXTENSION pg_trgm SET SCHEMA colorado;
DO $$
DECLARE cur text;
BEGIN
  SELECT n.nspname INTO cur
    FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
   WHERE e.extname = 'pg_trgm';
  IF cur IS NULL THEN
    CREATE EXTENSION pg_trgm WITH SCHEMA public;
  ELSIF cur <> 'public' THEN
    ALTER EXTENSION pg_trgm SET SCHEMA public;
  END IF;  -- já em public: no-op (idempotente)
END $$;

-- pgcrypto: NÃO instalar — gen_random_uuid() já vem em pg_catalog (PG13+).
-- (Bloco deixado documentado caso uma versão < 13 exija pgcrypto:)
--   CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- Validação:
--   SELECT extname, n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace;
-- Esperado: pg_trgm -> public.
-- ============================================================================
