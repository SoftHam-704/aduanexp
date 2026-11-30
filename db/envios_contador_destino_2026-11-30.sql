-- ============================================================================
-- Aduanexp — ENVIO DE XML: destino (contador | fornecedor) + filtro por fornecedor. 30/11/2026
-- Roda no schema do tenant:  SET search_path TO "<tenant>", public;  \i este_arquivo
-- Idempotente. Testar PRIMEIRO no softhamdev (único tenant descartável).
--
-- Contexto: fornecedor do cliente precisa dos XMLs das NF-es de EXPORTAÇÃO que levaram a mercadoria
-- dele (prova de fim específico). A rotina de envio ao contador é reaproveitada; o histórico passa a
-- dizer PARA QUEM foi e, quando for fornecedor, QUAL — sem misturar com os envios ao contador.
--
--   envios_contador.destino_tipo   'CONTADOR' (default — todo envio antigo) | 'FORNECEDOR'
--   envios_contador.fornecedor_id  FK -> fornecedores (só quando destino_tipo = 'FORNECEDOR'); INDEXADA.
--
-- ON DELETE RESTRICT: apagar um fornecedor não pode apagar o rastro do que foi enviado a ele.
-- Nada global (public) é tocado.
-- ============================================================================
DO $mig$
DECLARE
  s    text := current_schema();
  t_ec regclass := to_regclass(format('%I.envios_contador', current_schema()));
  t_fo regclass := to_regclass(format('%I.fornecedores',    current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_ec IS NULL OR t_fo IS NULL THEN
    RAISE NOTICE '[%] envios_contador ou fornecedores inexistente neste schema -- nada a fazer', s;
    RETURN;
  END IF;

  EXECUTE format('ALTER TABLE %I.envios_contador ADD COLUMN IF NOT EXISTS destino_tipo text NOT NULL DEFAULT ''CONTADOR''', s);
  EXECUTE format('ALTER TABLE %I.envios_contador ADD COLUMN IF NOT EXISTS fornecedor_id uuid', s);

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t_ec AND conname = 'envios_contador_destino_tipo_chk') THEN
    EXECUTE format('ALTER TABLE %I.envios_contador ADD CONSTRAINT envios_contador_destino_tipo_chk
                      CHECK (destino_tipo IN (''CONTADOR'',''FORNECEDOR''))', s);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t_ec AND conname = 'envios_contador_fornecedor_id_fkey') THEN
    EXECUTE format('ALTER TABLE %1$I.envios_contador ADD CONSTRAINT envios_contador_fornecedor_id_fkey
                      FOREIGN KEY (fornecedor_id) REFERENCES %1$I.fornecedores (id) ON DELETE RESTRICT', s);
  END IF;
  -- FK SEMPRE indexada.
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_envios_contador_fornecedor_id ON %I.envios_contador (fornecedor_id)', s);

  RAISE NOTICE '[%] envios_contador: destino_tipo + fornecedor_id OK', s;
END
$mig$;
