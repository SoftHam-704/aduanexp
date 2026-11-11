-- =============================================================================
-- AduanExp — marca por item + condição de pagamento na fatura agregada (2026-11-11)
-- Decisão do dono: marca POR ITEM; escopo SÓ a fatura agregada.
--   notas_entrada_itens.marca        = marca do item (preenchida na importação do XML; editável)
--   fornecedores.marca_padrao        = marca padrão do fornecedor (ex.: Saint-Gobain -> QUARTZOLIT)
--   faturas_agregadas.condicao_pagamento = condição de pagamento impressa na fatura comercial
--                                      (texto livre curto: "AL CONTADO", "A PLAZO - 30 DIAS")
-- Motivo da 3ª coluna: pedido da agência no Paraguai — Incoterms e a prazo/contado na fatura.
-- Aditivo, NULLABLE, sem default, sem backfill (metadata-only no PG: não reescreve a tabela).
-- Índices: nenhum. Marca e condição só são LIDAS junto da linha já localizada por FK/índice
-- existente; nenhuma query filtra/ordena por elas, e índice em texto sem consulta é custo puro.
-- Idempotente. Rodar por tenant:
--   SET search_path TO "<tenant>", public; \i db/marca_item_2026-11-11.sql
-- (nomes sem schema qualificado, de propósito: dependem do search_path)
-- Aplicar em colorado/cosmos/aquidaban SOMENTE com autorização do dono (produção).
-- =============================================================================
BEGIN;
ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS marca varchar(60);
ALTER TABLE fornecedores        ADD COLUMN IF NOT EXISTS marca_padrao varchar(60);
ALTER TABLE faturas_agregadas   ADD COLUMN IF NOT EXISTS condicao_pagamento varchar(60);
COMMENT ON COLUMN notas_entrada_itens.marca IS
  'Marca do item (fatura agregada). Preenchida na importação do XML da nota de entrada e editável; NULL = sem marca.';
COMMENT ON COLUMN fornecedores.marca_padrao IS
  'Marca padrão do fornecedor, usada como sugestão quando o item não traz marca (ex.: Saint-Gobain -> QUARTZOLIT).';
COMMENT ON COLUMN faturas_agregadas.condicao_pagamento IS
  'Condição de pagamento impressa na fatura comercial (texto livre curto, ex.: AL CONTADO, A PLAZO - 30 DIAS); NULL = não informada.';
COMMIT;
