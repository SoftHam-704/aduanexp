-- ============================================================================
-- Aduanexp — REVERSAO de db/due_conciliacao_2026-11-30.sql. 30/11/2026
-- Roda no schema do tenant:  SET search_path TO "<tenant>", public;  \i este_arquivo
-- Uma transacao (rodar inteiro). Idempotente.
--
-- DROP COLUMN config_due.conciliacao_modo: permitido (so um ajuste de modo, sem perda de dado fiscal).
-- DROP TABLE due_conciliacao: SO se NAO houver linha ADOTADA nao revertida. O script checa e RECUSA
-- (aborta, nada e desfeito). Uma ADOTADA nao revertida = numero de DU-E gravado no processo/DU-E por
-- adocao; apagar a auditoria perderia o estado anterior necessario para desfazer.
-- Se inevitavel: reverter as adocoes pelo script de reversao da F3, ou criar _bkp e obter OK do dono.
-- ============================================================================
DO $rev$
DECLARE
  s    text := current_schema();
  t_dc regclass := to_regclass(format('%I.due_conciliacao', current_schema()));
  n    bigint;
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  PERFORM set_config('lock_timeout', '3s', true);

  IF t_dc IS NOT NULL THEN
    -- ADOTADA "nao revertida": a linha ainda esta em ADOTADA (reversao muda para REVERTIDA)
    EXECUTE format('SELECT count(*) FROM %I.due_conciliacao WHERE resultado = ''ADOTADA''', s) INTO n;
    IF n > 0 THEN
      RAISE EXCEPTION '[%] RECUSADO: % linha(s) ADOTADA nao revertida(s) em due_conciliacao -- reverta as adocoes antes', s, n;
    END IF;
    EXECUTE format('DROP TABLE %I.due_conciliacao', s);
  END IF;

  -- a constraint cai junto com a coluna
  EXECUTE format('ALTER TABLE %I.config_due DROP COLUMN IF EXISTS conciliacao_modo', s);
  RAISE NOTICE '[%] reversao concluida', s;
END
$rev$;
