-- ============================================================================
-- Aduanexp — CONCILIACAO DA DU-E: barreira de banco contra ADOCAO DUPLA. 30/11/2026
-- War game docs/war-game/conciliacao-due, Fase 3a (defesa em profundidade; a serializacao principal e o
-- advisory lock por numero + FOR UPDATE + guarda de estado em adotarConciliacao — o codigo funciona COM e SEM este indice).
-- Roda no schema do tenant:  SET search_path TO "<tenant>", public;  \i este_arquivo
-- Idempotente (roda 2x). Requer db/due_conciliacao_2026-11-30.sql ja aplicado.
-- Aplicar: softhamdev (teste) agora; aquidaban -> cosmos -> colorado na Fase 3.5, via dba.
--
--   Uma unica linha ADOTADA por numero_portal. A reversao (REVERTIDA) libera o numero para nova adocao.
--
-- Reversao: DROP INDEX IF EXISTS <schema>.uq_due_conciliacao_adotada_numero;
-- ============================================================================
DO $mig$
DECLARE
  s   text := current_schema();
  t_c regclass := to_regclass(format('%I.due_conciliacao', current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_c IS NULL THEN
    RAISE EXCEPTION '[%] due_conciliacao inexistente -- aplique db/due_conciliacao_2026-11-30.sql antes, PARE', s;
  END IF;
  IF EXISTS (SELECT 1 FROM (SELECT numero_portal FROM due_conciliacao WHERE resultado = 'ADOTADA' GROUP BY numero_portal HAVING count(*) > 1) x) THEN
    RAISE EXCEPTION '[%] ja ha numero com mais de uma linha ADOTADA -- resolver antes de criar o indice, PARE', s;
  END IF;
  PERFORM set_config('lock_timeout', '3s', true);
  EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_due_conciliacao_adotada_numero ON %I.due_conciliacao (numero_portal) WHERE resultado = ''ADOTADA''', s);
  RAISE NOTICE '[%] uq_due_conciliacao_adotada_numero OK', s;
END
$mig$;
