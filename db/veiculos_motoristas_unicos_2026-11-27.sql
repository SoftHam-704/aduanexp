-- =============================================================================
-- veiculos_motoristas_unicos_2026-11-27.sql
-- Unicidade pela chave NORMALIZADA em veiculos (placa) e motoristas (CPF).
--
-- Por que: uq_veiculos_placa / uq_motoristas_cpf (hardening 03/08) comparam o
-- TEXTO cru -- "HTS-0004" e "HTS0004" passam como veiculos diferentes. Foi o que
-- aconteceu na cosmos (2 linhas do mesmo reboque, criadas no mesmo instante da
-- carga de 04/07). O import de XML do MDF-e (mdfe-import.controller.ts) ja casa
-- pela chave normalizada e segura a corrida com advisory lock "enquanto nao
-- houver indice UNIQUE pela expressao normalizada" -- este e o indice.
--
-- Expressoes = EXATAMENTE as do codigo (mdfe-import.controller.ts PLACA_NORM /
-- CPF_NORM), para o indice tambem servir a busca do import:
--   placa: upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g'))
--   cpf:   regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g')
-- Parciais (chave vazia nao entra): placa '-' / CPF vazio continuam permitidos.
--
-- Passos (UM DO block = uma transacao por tenant; ou tudo, ou nada):
--   (a) SO na cosmos -- autorizado pelo dono em 27/11/2026: apaga o veiculo de
--       placa EXATAMENTE 'HTS-0004' (o duplicado; fica o 'HTS0004', que e o
--       reboque vinculado a um cavalo). Antes, re-confere DENTRO da transacao:
--         1. toda FK (de qualquer schema) que aponta para veiculos(id);
--         2. toda coluna uuid do tenant (pega referencia SEM FK declarada);
--         3. toda coluna texto/json/xml/array do tenant procurando 'HTS-0004'
--            ou o id em texto (mic_veiculos.placa, vendas_locais.veiculo_placa,
--            payloads de mdfe/nfes_saida, XML do CCT, blocos do CRT...).
--       Excluidos da busca: a propria linha, e tabelas de servico _bkp_* / _rev_*.
--       QUALQUER referencia -> RAISE EXCEPTION (nada e apagado).
--       A linha inteira vai para _bkp_veiculos_hts0004_20261127 (jsonb) antes do DELETE.
--   (b) TODOS os tenants: pre-checa duplicados pela chave normalizada (aborta com
--       a lista) e cria uq_veiculos_placa_norm e uq_motoristas_cpf_norm.
--       Indices antigos (uq_veiculos_placa, idx_veiculos_placa, uq_motoristas_cpf,
--       idx_motoristas_cpf) NAO sao derrubados.
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/veiculos_motoristas_unicos_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/veiculos_motoristas_unicos_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/veiculos_motoristas_unicos_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/veiculos_motoristas_unicos_2026-11-27.sql
--
-- Idempotente: 2a execucao na cosmos nao acha 'HTS-0004' (NOTICE, confere o
-- backup); CREATE UNIQUE INDEX IF NOT EXISTS.
-- Custo: indices sobre <=737 / poucas centenas de linhas -> milissegundos com
-- SHARE lock (bloqueia ESCRITA em veiculos/motoristas so durante o build).
-- CONCURRENTLY nao cabe em DO/transacao e nao compensa nesse tamanho.
-- A varredura da cosmos (~500 colunas, tabelas pequenas) leva poucos segundos.
-- =============================================================================

DO $mig$
DECLARE
  s       text := current_schema();
  t_v     regclass := to_regclass(format('%I.veiculos',   current_schema()));
  t_m     regclass := to_regclass(format('%I.motoristas', current_schema()));
  alvo    uuid;
  qtd     int;
  n       bigint;
  refs    text[] := '{}';
  r       record;
  dup_n   int;
  dup_l   text;
  v_placa constant text := 'HTS-0004';
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_v IS NULL OR t_m IS NULL THEN
    RAISE NOTICE '[%] veiculos ou motoristas inexistente neste schema -- nada a fazer', s;
    RETURN;
  END IF;

  -- ===========================================================================
  -- (a) cosmos: apagar o duplicado 'HTS-0004' (autorizado pelo dono, 27/11/2026)
  -- ===========================================================================
  IF s = 'cosmos' THEN
    EXECUTE format('CREATE TABLE IF NOT EXISTS %I._bkp_veiculos_hts0004_20261127 (
        id         uuid        PRIMARY KEY,
        placa      varchar(8)  NOT NULL,
        linha      jsonb       NOT NULL,   -- to_jsonb(veiculos.*) -- a linha inteira
        gravado_em timestamptz NOT NULL DEFAULT now()
      )', s);

    EXECUTE format('SELECT count(*), min(id::text)::uuid FROM %I.veiculos WHERE placa = %L', s, v_placa)
      INTO qtd, alvo;

    IF qtd = 0 THEN
      EXECUTE format('SELECT count(*) FROM %I._bkp_veiculos_hts0004_20261127 WHERE placa = %L', s, v_placa) INTO n;
      RAISE NOTICE '[%] (a) % ja nao existe em veiculos (backup: % linha) -- nada a apagar', s, v_placa, n;
    ELSIF qtd > 1 THEN
      RAISE EXCEPTION '[%] (a) % linhas com placa % -- esperado 1; nada apagado', s, qtd, v_placa;
    ELSE
      -- 1. FKs declaradas (de qualquer schema) apontando para veiculos(id)
      FOR r IN
        SELECT c.conrelid::regclass AS tab, a.attname AS col, array_length(c.conkey, 1) AS ncol
          FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
         WHERE c.contype = 'f' AND c.confrelid = t_v
      LOOP
        IF r.ncol <> 1 THEN
          RAISE EXCEPTION '[%] (a) FK composta em % -- conferir a mao; nada apagado', s, r.tab;
        END IF;
        EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tab, r.col) INTO n USING alvo;
        IF n > 0 THEN refs := refs || format('FK %s.%s = %s linha(s)', r.tab, r.col, n); END IF;
      END LOOP;

      -- 2 e 3. Toda coluna do tenant: uuid = id; texto/json/xml/array contendo a placa ou o id.
      FOR r IN
        SELECT cl.relname AS tab, a.attname AS col,
               (a.atttypid = 'uuid'::regtype) AS eh_uuid
          FROM pg_class cl
          JOIN pg_namespace ns ON ns.oid = cl.relnamespace
          JOIN pg_attribute a  ON a.attrelid = cl.oid AND a.attnum > 0 AND NOT a.attisdropped
          JOIN pg_type t       ON t.oid = a.atttypid
         WHERE ns.nspname = s
           AND cl.relkind IN ('r', 'p')
           AND cl.relname NOT LIKE '\_bkp\_%'
           AND cl.relname NOT LIKE '\_rev\_%'
           AND (a.atttypid = 'uuid'::regtype
                OR t.typcategory IN ('S', 'A')
                OR a.atttypid IN ('json'::regtype, 'jsonb'::regtype, 'xml'::regtype))
           AND NOT (cl.relname = 'veiculos' AND a.attname = 'id')
      LOOP
        IF r.eh_uuid THEN
          EXECUTE format('SELECT count(*) FROM %I.%I WHERE %I = $1', s, r.tab, r.col) INTO n USING alvo;
        ELSE
          EXECUTE format('SELECT count(*) FROM %I.%I WHERE (%I::text ILIKE %L OR %I::text ILIKE %L)%s',
                         s, r.tab, r.col, '%' || v_placa || '%', r.col, '%' || alvo::text || '%',
                         CASE WHEN r.tab = 'veiculos' THEN ' AND id <> $1' ELSE ' AND $1 IS NOT NULL' END)
            INTO n USING alvo;
        END IF;
        IF n > 0 THEN refs := refs || format('%s %s.%s = %s linha(s)',
                                             CASE WHEN r.eh_uuid THEN 'uuid' ELSE 'texto' END, r.tab, r.col, n); END IF;
      END LOOP;

      IF cardinality(refs) > 0 THEN
        RAISE EXCEPTION '[%] (a) veiculo % (id %) TEM referencia -- nada apagado: %',
                        s, v_placa, alvo, array_to_string(refs, '; ');
      END IF;

      EXECUTE format('INSERT INTO %1$I._bkp_veiculos_hts0004_20261127 (id, placa, linha)
                      SELECT v.id, v.placa, to_jsonb(v) FROM %1$I.veiculos v WHERE v.id = $1
                      ON CONFLICT (id) DO NOTHING', s) USING alvo;
      EXECUTE format('DELETE FROM %I.veiculos WHERE id = $1 AND placa = %L', s, v_placa) USING alvo;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n <> 1 THEN
        RAISE EXCEPTION '[%] (a) DELETE afetou % linha(s), esperado 1 -- revertido', s, n;
      END IF;
      RAISE NOTICE '[%] (a) % (id %) sem referencia: copiado para _bkp_veiculos_hts0004_20261127 e apagado', s, v_placa, alvo;
    END IF;
  END IF;

  -- ===========================================================================
  -- (b) todos os tenants: pre-checagem de duplicado normalizado + indices unicos
  -- ===========================================================================
  EXECUTE format($q$
    SELECT count(*)::int, string_agg(k || ' (' || placas || ')', '; ' ORDER BY k)
      FROM (SELECT upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g')) AS k,
                   string_agg(placa, ' | ' ORDER BY placa) AS placas
              FROM %I.veiculos
             WHERE upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g')) <> ''
             GROUP BY 1 HAVING count(*) > 1) d$q$, s) INTO dup_n, dup_l;
  IF dup_n > 0 THEN
    RAISE EXCEPTION '[%] (b) ABORTADO: % placa(s) duplicada(s) pela chave normalizada -- fundir/corrigir antes: %',
                    s, dup_n, dup_l;
  END IF;

  EXECUTE format($q$
    SELECT count(*)::int, string_agg(k || ' (' || nomes || ')', '; ' ORDER BY k)
      FROM (SELECT regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') AS k,
                   string_agg(coalesce(cpf, '') || ' ' || coalesce(nome, ''), ' | ' ORDER BY nome) AS nomes
              FROM %I.motoristas
             WHERE regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') <> ''
             GROUP BY 1 HAVING count(*) > 1) d$q$, s) INTO dup_n, dup_l;
  IF dup_n > 0 THEN
    RAISE EXCEPTION '[%] (b) ABORTADO: % CPF(s) duplicado(s) pela chave normalizada -- fundir/corrigir antes: %',
                    s, dup_n, dup_l;
  END IF;

  -- Serve: INSERT/UPDATE do CRUD de veiculos (barra "ABC-1234" quando ja existe "ABC1234") e a busca do
  -- import de MDF-e `WHERE upper(regexp_replace(placa, ...)) = $1`.
  EXECUTE format($q$CREATE UNIQUE INDEX IF NOT EXISTS uq_veiculos_placa_norm
      ON %I.veiculos ((upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g'))))
      WHERE (upper(regexp_replace(placa, '[^A-Za-z0-9]', '', 'g')) <> '')$q$, s);
  -- Serve: CRUD de motoristas (barra "123.456.789-00" quando ja existe "12345678900") e a busca do import
  -- de MDF-e `WHERE regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') = $1`.
  EXECUTE format($q$CREATE UNIQUE INDEX IF NOT EXISTS uq_motoristas_cpf_norm
      ON %I.motoristas ((regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g')))
      WHERE (regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') <> '')$q$, s);

  RAISE NOTICE '[%] (b) sem duplicado normalizado; uq_veiculos_placa_norm e uq_motoristas_cpf_norm ok', s;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia 1: os 2 indices no schema atual (unicos e validos)
-- -----------------------------------------------------------------------------
SELECT c.relname AS indice, i.indisunique AS unico, i.indisvalid AS valido, pg_get_indexdef(i.indexrelid) AS definicao
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
 WHERE i.indexrelid IN (to_regclass(format('%I.uq_veiculos_placa_norm', current_schema())),
                        to_regclass(format('%I.uq_motoristas_cpf_norm', current_schema())))
 ORDER BY 1;

-- -----------------------------------------------------------------------------
-- Conferencia 2: PARIDADE entre tenants (esperado: 1 definicao distinta por indice;
-- `schemas` cresce a medida que o script e propagado)
-- -----------------------------------------------------------------------------
SELECT indexname,
       count(*)                                                AS schemas,
       count(DISTINCT replace(indexdef, schemaname || '.', '')) AS definicoes_distintas,
       string_agg(schemaname, ', ' ORDER BY schemaname)        AS onde
  FROM pg_indexes
 WHERE indexname IN ('uq_veiculos_placa_norm', 'uq_motoristas_cpf_norm')
 GROUP BY 1 ORDER BY 1;

-- -----------------------------------------------------------------------------
-- DESFAZER
--   indices:  DROP INDEX IF EXISTS uq_veiculos_placa_norm; DROP INDEX IF EXISTS uq_motoristas_cpf_norm;
--   veiculo (so cosmos; volta a duplicar -- derrube uq_veiculos_placa_norm ANTES):
--     SET search_path TO "cosmos", public;
--     INSERT INTO veiculos SELECT (jsonb_populate_record(NULL::veiculos, b.linha)).*
--       FROM _bkp_veiculos_hts0004_20261127 b
--      WHERE NOT EXISTS (SELECT 1 FROM veiculos v WHERE v.id = b.id);
-- LIMPEZA (quando o dono der o ok):  DROP TABLE IF EXISTS cosmos._bkp_veiculos_hts0004_20261127;
-- -----------------------------------------------------------------------------
