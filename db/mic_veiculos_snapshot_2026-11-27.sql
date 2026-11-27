-- =============================================================================
-- mic_veiculos_snapshot_2026-11-27.sql
-- REGRA 4 (documento preservado como emitido) -- Fase 0 de
-- docs/PROPOSTA_PROPRIETARIOS_VEICULO.md.
--
-- Problema: a impressao/reimpressao do MIC (mic.controller.ts getMicPrint) lia
-- RENAVAM, chassi, capacidade e o PROPRIETARIO (nome, documento, cidade, UF,
-- pais) AO VIVO do cadastro (LEFT JOIN veiculos v ON v.id = mv.veiculo_id).
-- Corrigir o dono de um veiculo hoje mudava o MIC de meses atras.
--
-- Solucao: mic_veiculos ganha a copia desses 8 campos (MESMOS nomes e tipos de
-- veiculos) + dados_congelados_em. O codigo (congelarVeiculosMic) grava a copia
-- quando o MIC salva a lista de veiculos; a impressao le a copia quando
-- dados_congelados_em IS NOT NULL, senao o cadastro (como antes).
--
-- Backfill: congela o cadastro DE HOJE (27/11/2026) para todas as linhas com
-- veiculo_id. NAO e o cadastro do dia da emissao -- essa informacao nunca foi
-- guardada e nao existe em lugar nenhum. A partir daqui, para de mudar.
-- Linhas com veiculo_id NULL ficam como estao (nada a copiar; seguem NULL).
--
-- Tipos (conferidos em 27/11 nos 4 tenants, identicos):
--   renavam varchar(15) · chassi varchar(20) · capacidade numeric(12,2)
--   proprietario_nome varchar(120) · proprietario_cpf_cnpj varchar(18)
--   proprietario_cidade varchar(60) · proprietario_uf char(2)
--   proprietario_pais varchar(40)
-- O script ABORTA se o tipo em mic_veiculos divergir do de veiculos no tenant.
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/mic_veiculos_snapshot_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/mic_veiculos_snapshot_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/mic_veiculos_snapshot_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/mic_veiculos_snapshot_2026-11-27.sql
--
-- Idempotente: ADD COLUMN IF NOT EXISTS; backfill so em dados_congelados_em IS
-- NULL (2a execucao congela 0). Um DO block = uma transacao por tenant.
-- Custo: ADD COLUMN nullable sem default = so catalogo (ACCESS EXCLUSIVE breve
-- em mic_veiculos); UPDATE de <=283 linhas. Nenhum indice novo: nenhuma coluna
-- nova e FK nem filtro de busca (a impressao chega por mic_id, ja indexado).
-- =============================================================================

DO $mig$
DECLARE
  s    text := current_schema();
  t_mv regclass := to_regclass(format('%I.mic_veiculos', current_schema()));
  t_v  regclass := to_regclass(format('%I.veiculos',     current_schema()));
  cols text[] := ARRAY['renavam','chassi','capacidade','proprietario_nome','proprietario_cpf_cnpj',
                       'proprietario_cidade','proprietario_uf','proprietario_pais'];
  k    text;
  div  text;
  n    int;
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_mv IS NULL OR t_v IS NULL THEN
    RAISE NOTICE '[%] mic_veiculos ou veiculos inexistente neste schema -- nada a fazer', s;
    RETURN;
  END IF;

  EXECUTE format('ALTER TABLE %I.mic_veiculos
      ADD COLUMN IF NOT EXISTS renavam               varchar(15),
      ADD COLUMN IF NOT EXISTS chassi                varchar(20),
      ADD COLUMN IF NOT EXISTS capacidade            numeric(12,2),
      ADD COLUMN IF NOT EXISTS proprietario_nome     varchar(120),
      ADD COLUMN IF NOT EXISTS proprietario_cpf_cnpj varchar(18),
      ADD COLUMN IF NOT EXISTS proprietario_cidade   varchar(60),
      ADD COLUMN IF NOT EXISTS proprietario_uf       char(2),
      ADD COLUMN IF NOT EXISTS proprietario_pais     varchar(40),
      ADD COLUMN IF NOT EXISTS dados_congelados_em   timestamptz', s);

  -- Tipo da copia = tipo do cadastro (senao o UPDATE trunca/arredonda calado ou quebra com 22001).
  SELECT string_agg(format('%s: mic_veiculos=%s veiculos=%s', k2, a.t, b.t), '; ')
    INTO div
    FROM unnest(cols) AS k2
    LEFT JOIN LATERAL (SELECT format_type(atttypid, atttypmod) t FROM pg_attribute
                        WHERE attrelid = t_mv AND attname = k2 AND NOT attisdropped) a ON true
    LEFT JOIN LATERAL (SELECT format_type(atttypid, atttypmod) t FROM pg_attribute
                        WHERE attrelid = t_v  AND attname = k2 AND NOT attisdropped) b ON true
   WHERE a.t IS DISTINCT FROM b.t;
  IF div IS NOT NULL THEN
    RAISE EXCEPTION '[%] tipo divergente entre mic_veiculos e veiculos -- %', s, div;
  END IF;

  -- Backfill: congela o cadastro de HOJE. So linha ainda nao congelada e com veiculo.
  EXECUTE format('UPDATE %1$I.mic_veiculos mv
                     SET renavam = v.renavam, chassi = v.chassi, capacidade = v.capacidade,
                         proprietario_nome = v.proprietario_nome,
                         proprietario_cpf_cnpj = v.proprietario_cpf_cnpj,
                         proprietario_cidade = v.proprietario_cidade,
                         proprietario_uf = v.proprietario_uf,
                         proprietario_pais = v.proprietario_pais,
                         dados_congelados_em = now()
                    FROM %1$I.veiculos v
                   WHERE v.id = mv.veiculo_id
                     AND mv.dados_congelados_em IS NULL', s);
  GET DIAGNOSTICS n = ROW_COUNT;

  FOREACH k IN ARRAY cols LOOP
    EXECUTE format($c$COMMENT ON COLUMN %I.mic_veiculos.%I IS
      'Copia de veiculos.%s gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).'$c$, s, k, k);
  END LOOP;
  EXECUTE format($c$COMMENT ON COLUMN %I.mic_veiculos.dados_congelados_em IS
    'Quando a copia do cadastro (renavam, chassi, capacidade, proprietario_*) foi gravada. NULL = a impressao ainda le do cadastro ao vivo. Valor de 27/11/2026 = backfill: congelou o cadastro daquele dia, nao o da emissao do MIC.'$c$, s);

  RAISE NOTICE '[%] mic_veiculos: 9 colunas ok; backfill congelou % linha(s)', s, n;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia 1: situacao das linhas (esperado: sem_congelar = sem_veiculo)
-- -----------------------------------------------------------------------------
SELECT current_schema()                                  AS tenant,
       count(*)                                          AS linhas,
       count(*) FILTER (WHERE dados_congelados_em IS NOT NULL) AS congeladas,
       count(*) FILTER (WHERE dados_congelados_em IS NULL)     AS sem_congelar,
       count(*) FILTER (WHERE veiculo_id IS NULL)              AS sem_veiculo
  FROM mic_veiculos;

-- -----------------------------------------------------------------------------
-- Conferencia 2: a copia bate com o cadastro de hoje (esperado: 0 logo apos o
-- backfill; depois disso, divergir e o comportamento CERTO -- e o ponto da regra 4)
-- -----------------------------------------------------------------------------
SELECT count(*) AS divergentes_agora
  FROM mic_veiculos mv JOIN veiculos v ON v.id = mv.veiculo_id
 WHERE mv.dados_congelados_em IS NOT NULL
   AND (mv.renavam, mv.chassi, mv.capacidade, mv.proprietario_nome, mv.proprietario_cpf_cnpj,
        mv.proprietario_cidade, mv.proprietario_uf, mv.proprietario_pais)
       IS DISTINCT FROM
       (v.renavam, v.chassi, v.capacidade, v.proprietario_nome, v.proprietario_cpf_cnpj,
        v.proprietario_cidade, v.proprietario_uf, v.proprietario_pais);

-- DESFAZER (so se necessario; a reimpressao volta a ler o cadastro ao vivo):
--   ALTER TABLE mic_veiculos DROP COLUMN IF EXISTS dados_congelados_em,
--     DROP COLUMN IF EXISTS renavam, DROP COLUMN IF EXISTS chassi, DROP COLUMN IF EXISTS capacidade,
--     DROP COLUMN IF EXISTS proprietario_nome, DROP COLUMN IF EXISTS proprietario_cpf_cnpj,
--     DROP COLUMN IF EXISTS proprietario_cidade, DROP COLUMN IF EXISTS proprietario_uf,
--     DROP COLUMN IF EXISTS proprietario_pais;
--   (Derrubar dados_congelados_em sozinho ja basta: temCongelamento() volta a dar false.)
