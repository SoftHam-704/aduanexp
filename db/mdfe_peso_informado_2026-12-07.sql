-- MDF-e: peso real da carga informado pelo operador (2026-12-07)
-- peso_informado (kg): quando preenchido, substitui a soma dos pesos das notas
-- (caso real: nota de vasilhame conta o peso em dobro). NULL = usa a soma das notas.
-- Rodar por tenant, no PRIMARIO (softhamdev antes):
--   SET search_path TO "<tenant>", public;
--   \i db/mdfe_peso_informado_2026-12-07.sql
-- Tenants: softhamdev, aquidaban, colorado, cosmos, demoexport.
-- Idempotente. So catalogo (coluna nullable sem default); nao toca em dados.
-- Sem indice: nao e FK nem filtro de busca.

SET lock_timeout = '3s';

DO $mig$
DECLARE
  s text := current_schema();
  t regclass := to_regclass(format('%I.mdfe', current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF t IS NULL THEN
    RAISE EXCEPTION '[%] tabela mdfe inexistente: rode db/mdfe_fase1_tenant.sql antes', s;
  END IF;

  EXECUTE format('ALTER TABLE %I.mdfe ADD COLUMN IF NOT EXISTS peso_informado numeric(15,4)', s);

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t AND conname = 'chk_mdfe_peso_informado') THEN
    EXECUTE format('ALTER TABLE %I.mdfe ADD CONSTRAINT chk_mdfe_peso_informado
                      CHECK (peso_informado IS NULL OR peso_informado > 0)', s);
  END IF;

  EXECUTE format($c$COMMENT ON COLUMN %I.mdfe.peso_informado IS
    'Peso real da carga em KG informado pelo operador. Quando preenchido substitui a soma das notas. NULL = soma das notas.'$c$, s);
END $mig$;

RESET lock_timeout;
