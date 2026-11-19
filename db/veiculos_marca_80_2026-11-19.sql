-- =============================================================================
-- AduanExp — marca do veículo: varchar(40) -> varchar(80) (2026-11-19)
--   Incidente 18/11/2026 21h: POST /api/cadastros/veiculos falhou 3x com
--   "value too long for type character varying(40)" — o operador digita marca + modelo
--   (ex.: "MERCEDES-BENZ AXOR 2544 S 6X2 CABINE LEITO" = 42 car.).
--
--   veiculos.marca      -> varchar(80)  (cadastro)
--   mic_veiculos.marca  -> varchar(80)  (snapshot do veículo no MIC: mic.controller.ts copia
--                                        veiculos.marca para cá; sem isto o erro só mudaria de
--                                        lugar — da tela de Veículos para a criação do MIC)
--   veiculos.proprietario_pais segue varchar(40) (fora do incidente).
--
-- Só AUMENTA: varchar(n) -> varchar(m>n), mesma collation, é metadata-only no PG >= 9.2
-- (não reescreve a tabela nem reconstrói índice; só ACCESS EXCLUSIVE breve no catálogo).
-- Sem view/regra/índice/trigger dependente de veiculos.marca nem de mic_veiculos.marca
-- (verificado nos 4 tenants em 2026-11-19).
-- Índice: nenhum novo — a busca da tela usa ILIKE em marca sobre um cadastro pequeno
-- (máx. ~740 linhas, cosmos); índice aqui é custo de escrita sem ganho.
--
-- Idempotente: só altera se o tamanho atual < 80 (nunca encolhe). Rodar por tenant:
--   SET search_path TO "<tenant>", public; \i db/veiculos_marca_80_2026-11-19.sql
-- (nomes sem schema qualificado, de propósito: dependem do search_path)
-- Aplicar em colorado/cosmos/aquidaban SOMENTE com autorização do dono (produção).
-- =============================================================================
BEGIN;

DO $mig$
DECLARE
  alvo  RECORD;
  atual INT;
BEGIN
  FOR alvo IN SELECT * FROM (VALUES ('veiculos','marca'), ('mic_veiculos','marca')) v(tabela, coluna) LOOP
    SELECT character_maximum_length INTO atual
      FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name   = alvo.tabela
       AND column_name  = alvo.coluna;

    IF atual IS NULL THEN
      RAISE EXCEPTION '%.%.% não encontrada (ou já sem limite) — conferir o search_path',
        current_schema(), alvo.tabela, alvo.coluna;
    ELSIF atual < 80 THEN
      EXECUTE format('ALTER TABLE %I.%I ALTER COLUMN %I TYPE varchar(80)',
                     current_schema(), alvo.tabela, alvo.coluna);
      RAISE NOTICE '%.%.%: varchar(%) -> varchar(80)', current_schema(), alvo.tabela, alvo.coluna, atual;
    ELSE
      RAISE NOTICE '%.%.%: já varchar(%) — nada a fazer', current_schema(), alvo.tabela, alvo.coluna, atual;
    END IF;
  END LOOP;
END $mig$;

COMMENT ON COLUMN veiculos.marca IS
  'Marca e modelo do veículo como o operador digita (ex.: "MERCEDES-BENZ AXOR 2544 S 6X2 CABINE LEITO"); impresso no campo marca/número do MIC. varchar(80) desde 2026-11-19 (incidente 18/11).';
COMMENT ON COLUMN mic_veiculos.marca IS
  'Snapshot de veiculos.marca no momento do MIC (documento emitido — não normalizar via JOIN). Mesmo tamanho de veiculos.marca: varchar(80).';

COMMIT;
