-- =============================================================================
-- envios_contador_mdfes_2026-11-27.sql
-- O envio de XML ao contador (backend/src/modules/email/contador.controller.ts)
-- passa a levar MDF-e alem de NF-e.
--
-- Cria:
--   envios_contador_mdfes  -- juncao N:N envio x mdfe, ESPELHO de envios_contador_nfes
--   envios_contador.qtd_mdfes integer NOT NULL DEFAULT 0  -- cache de exibicao,
--                                     reconferivel por COUNT(*) na juncao (como qtd_notas)
--
-- Regras espelhadas de envios_contador_nfes (db/envios_contador_tenant_2026-09-10.sql,
-- conferidas no catalogo dos 4 tenants em 27/11):
--   PK (envio_id, mdfe_id)          -- mesma nota nao entra 2x no MESMO zip; reenvio em
--                                      outro envio continua valido
--   envio_id -> envios_contador(id) ON DELETE CASCADE   (vinculo vive do envio/log)
--   mdfe_id  -> mdfe(id)            ON DELETE RESTRICT  (documento fiscal: nao some calado)
--   idx no 2o campo da PK (mdfe_id) -- "esse MDF-e ja foi ao contador?"; o 1o campo
--                                      (envio_id) ja e coberto pela PK
-- Nomes de constraint EXPLICITOS (identicos nos 4 tenants -- paridade).
--
-- qtd_mdfes: ADD COLUMN ... NOT NULL DEFAULT 0 no PG 16 = fast default (so catalogo,
-- sem reescrever a tabela). Envios antigos ficam com 0, o que e VERDADE (nao levaram MDF-e).
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/envios_contador_mdfes_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/envios_contador_mdfes_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/envios_contador_mdfes_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/envios_contador_mdfes_2026-11-27.sql
--
-- Idempotente. Guardas com to_regclass(). Tenant sem envios_contador ou sem mdfe:
-- pula com NOTICE (rodar antes db/envios_contador_tenant_2026-09-10.sql / DDL do MDF-e).
-- =============================================================================

DO $mig$
DECLARE
  s    text := current_schema();
  t_ec regclass := to_regclass(format('%I.envios_contador', current_schema()));
  t_md regclass := to_regclass(format('%I.mdfe',            current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_ec IS NULL OR t_md IS NULL THEN
    RAISE NOTICE '[%] envios_contador ou mdfe inexistente neste schema -- nada a fazer', s;
    RETURN;
  END IF;

  EXECUTE format('ALTER TABLE %I.envios_contador ADD COLUMN IF NOT EXISTS qtd_mdfes integer NOT NULL DEFAULT 0', s);

  EXECUTE format('CREATE TABLE IF NOT EXISTS %1$I.envios_contador_mdfes (
      envio_id uuid NOT NULL,
      mdfe_id  uuid NOT NULL,
      CONSTRAINT envios_contador_mdfes_pkey PRIMARY KEY (envio_id, mdfe_id),
      CONSTRAINT envios_contador_mdfes_envio_id_fkey FOREIGN KEY (envio_id)
          REFERENCES %1$I.envios_contador (id) ON DELETE CASCADE,
      CONSTRAINT envios_contador_mdfes_mdfe_id_fkey  FOREIGN KEY (mdfe_id)
          REFERENCES %1$I.mdfe (id) ON DELETE RESTRICT
  )', s);

  -- FK SEMPRE indexada: serve o RESTRICT ao apagar mdfe e o
  -- EXISTS (SELECT 1 FROM envios_contador_mdfes WHERE mdfe_id = m.id) da listagem "ja enviado".
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_envios_contador_mdfes_mdfe_id ON %I.envios_contador_mdfes (mdfe_id)', s);

  EXECUTE format($c$COMMENT ON TABLE %I.envios_contador_mdfes IS
    'Quais MDF-e entraram em cada envio ao contador (espelho de envios_contador_nfes). So FK -- numero/chave/status vem de mdfe por JOIN.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.envios_contador.qtd_mdfes IS
    'Cache de exibicao: quantos MDF-e foram no zip. Reconferivel por COUNT(*) em envios_contador_mdfes. Envios anteriores a 27/11/2026 = 0 (nao levavam MDF-e).'$c$, s);

  RAISE NOTICE '[%] envios_contador.qtd_mdfes + envios_contador_mdfes (PK, 2 FKs, idx mdfe_id) ok', s;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia 1: constraints da juncao nova lado a lado com a de NF-e (esperado:
-- mesmas regras -- CASCADE no envio, RESTRICT no documento)
-- -----------------------------------------------------------------------------
SELECT conrelid::regclass AS tabela, conname, pg_get_constraintdef(oid) AS definicao
  FROM pg_constraint
 WHERE conrelid IN (to_regclass(format('%I.envios_contador_nfes',  current_schema())),
                    to_regclass(format('%I.envios_contador_mdfes', current_schema())))
 ORDER BY 1, 2;

-- -----------------------------------------------------------------------------
-- Conferencia 2: FK sem indice no SCHEMA INTEIRO (esperado: 0 linhas)
-- -----------------------------------------------------------------------------
SELECT c.conrelid::regclass AS tabela, a.attname AS coluna_fk
  FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace
  JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
 WHERE c.contype = 'f'
   AND n.nspname = current_schema()
   AND NOT EXISTS (SELECT 1 FROM pg_index i
                    WHERE i.indrelid = c.conrelid AND i.indkey[0] = a.attnum)
 ORDER BY 1, 2;

-- -----------------------------------------------------------------------------
-- Uso no app (referencia -- nao executa):
--   INSERT INTO envios_contador (..., qtd_notas, qtd_mdfes, ...) VALUES (..., $n, $m, ...);
--   INSERT INTO envios_contador_mdfes (envio_id, mdfe_id) VALUES ($1,$2) ON CONFLICT DO NOTHING;
--   ja enviado?  EXISTS (SELECT 1 FROM envios_contador_mdfes ecm WHERE ecm.mdfe_id = m.id)
-- -----------------------------------------------------------------------------

-- DESFAZER (perde o rastro de quais MDF-e foram ao contador):
--   DROP TABLE IF EXISTS envios_contador_mdfes;
--   ALTER TABLE envios_contador DROP COLUMN IF EXISTS qtd_mdfes;
