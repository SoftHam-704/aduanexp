-- =============================================================================
-- AduanExp — validade do lote por item do processo (2026-11-17)
--   itens_processo.validade_lote = validade do lote do item, impressa na Fatura Comercial
--                                  e na Fatura com Pallets por processo
--   (layouts do legado FatComercial.fr3 / FatComPallet.fr3, campo PED_VALIDADELOTE).
-- Aditivo, NULLABLE, sem default, sem backfill (metadata-only no PG: não reescreve a tabela).
-- Índice: nenhum — a data só é LIDA junto do item já localizado por processo_id (FK indexada);
-- nenhuma query filtra/ordena por validade, e índice sem consulta é custo puro de escrita.
-- Idempotente. Rodar por tenant:
--   SET search_path TO "<tenant>", public; \i db/validade_lote_item_2026-11-17.sql
-- (nomes sem schema qualificado, de propósito: dependem do search_path)
-- Aplicar em colorado/cosmos/aquidaban SOMENTE com autorização do dono (produção).
-- =============================================================================
BEGIN;
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS validade_lote date;
COMMENT ON COLUMN itens_processo.validade_lote IS
  'Validade do lote do item, impressa na Fatura Comercial e na Fatura com Pallets por processo (legado PED_VALIDADELOTE); NULL = não informada.';
COMMIT;
