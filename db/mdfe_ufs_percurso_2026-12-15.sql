-- MDF-e: UFs intermediarias do percurso (2026-12-15). ADITIVA e idempotente.
-- Uso por tenant:  SET search_path TO "<tenant>", public;  \i db/mdfe_ufs_percurso_2026-12-15.sql
-- (aplicar no PRIMARIO node254556:12998, nunca na replica)
-- NULL = UFs vizinhas, sem percurso. Nenhum dado alterado; sem indice (nao e campo de busca).

ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS ufs_percurso varchar(80);

COMMENT ON COLUMN mdfe.ufs_percurso IS
  'UFs intermediarias do percurso do MDF-e, em ordem, separadas por virgula (ex.: ''SC,PR''). NULL = UFs vizinhas, sem percurso.';

-- Variante para todos os tenants que possuem a tabela mdfe:
-- DO $outer$ DECLARE s TEXT; BEGIN
--   FOR s IN SELECT table_schema FROM information_schema.tables WHERE table_name='mdfe' AND table_type='BASE TABLE' LOOP
--     EXECUTE format('ALTER TABLE %I.mdfe ADD COLUMN IF NOT EXISTS ufs_percurso varchar(80)', s);
--   END LOOP; END $outer$;
