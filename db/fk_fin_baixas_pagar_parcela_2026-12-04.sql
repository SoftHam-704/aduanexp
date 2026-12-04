-- =====================================================================================
-- FK fin_baixas_pagar.id_parcela → fin_parcelas_pagar(id) ON DELETE RESTRICT (04/12/2026)
-- Autorizado pelo dono ("pode rodar a FK nas quatro empresas").
--
-- Por quê: a tabela de baixas veio do RepOne SEM FK. Excluir uma conta paga apagava as parcelas
-- (CASCADE a partir de fin_contas_pagar) e deixava a baixa ÓRFÃ — 51 na Colorado (R$ 302 mil),
-- e a gêmea duplicada "voltou a ficar aberta". Com a FK, apagar parcela com baixa passa a ser
-- recusado pelo banco (o app já recusa desde o deploy de 04/12).
--
-- Rodar POR TENANT (search_path no tenant), molde primeiro:
--   cd backend && npx tsx scripts/migrate-tenant.ts <schema> ../db/fk_fin_baixas_pagar_parcela_2026-12-04.sql
-- Idempotente. NOT VALID + VALIDATE só quando não há órfã: na Colorado as 51 órfãs ficam (são a
-- prova da data real dos pagamentos), a FK vale para o que for gravado daqui para frente.
-- Índice da FK: idx_fin_baixas_pagar_parcela (criado se faltar).
-- =====================================================================================
SET lock_timeout = '5s';

DO $fk$
DECLARE
  s text := current_schema();
  orfas int;
BEGIN
  IF s IN ('public') OR s IS NULL THEN RAISE EXCEPTION 'search_path não aponta para um tenant (%)', s; END IF;

  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_parcela ON %I.fin_baixas_pagar (id_parcela)', s);

  IF NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
                  WHERE n.nspname = s AND c.conname = 'fin_baixas_pagar_id_parcela_fkey') THEN
    EXECUTE format('ALTER TABLE %1$I.fin_baixas_pagar ADD CONSTRAINT fin_baixas_pagar_id_parcela_fkey
                      FOREIGN KEY (id_parcela) REFERENCES %1$I.fin_parcelas_pagar(id) ON DELETE RESTRICT NOT VALID', s);
    RAISE NOTICE '[%] FK criada (NOT VALID)', s;
  ELSE
    RAISE NOTICE '[%] FK já existia', s;
  END IF;

  EXECUTE format('SELECT count(*) FROM %1$I.fin_baixas_pagar b
                   WHERE b.id_parcela IS NOT NULL
                     AND NOT EXISTS (SELECT 1 FROM %1$I.fin_parcelas_pagar p WHERE p.id = b.id_parcela)', s) INTO orfas;
  IF orfas = 0 THEN
    IF EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
                WHERE n.nspname = s AND c.conname = 'fin_baixas_pagar_id_parcela_fkey' AND NOT c.convalidated) THEN
      EXECUTE format('ALTER TABLE %I.fin_baixas_pagar VALIDATE CONSTRAINT fin_baixas_pagar_id_parcela_fkey', s);
      RAISE NOTICE '[%] FK validada (0 órfãs)', s;
    END IF;
  ELSE
    RAISE NOTICE '[%] % baixa(s) órfã(s) preservada(s): FK fica NOT VALID (vale para gravações novas)', s, orfas;
  END IF;
END $fk$;

RESET lock_timeout;
