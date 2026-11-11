-- =============================================================================
-- AduanExp — config_emitente.exige_doc_importador (2026-11-03)
-- true  (default) = NF-e de exportação exige documento do importador (idEstrangeiro).
-- false           = pode sair com idEstrangeiro VAZIO quando o importador não tem documento.
-- Aplicar SOMENTE em: softhamdev (molde p/ tenants novos) e aquidaban.
-- NÃO aplicar em colorado/cosmos (produção): o código lê a coluna de forma defensiva
-- (to_jsonb(...)->>'exige_doc_importador') e trata ausente como true.
-- Idempotente. Rodar por tenant:
--   SET search_path TO "<tenant>", public; \i db/exige_doc_importador_2026-11-03.sql
-- (os nomes abaixo dependem do search_path; sem schema qualificado, de propósito)
-- =============================================================================
BEGIN;
ALTER TABLE config_emitente
  ADD COLUMN IF NOT EXISTS exige_doc_importador boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN config_emitente.exige_doc_importador IS
  'false = a NF-e de exportação pode sair com idEstrangeiro VAZIO quando o importador não tem documento (prática do legado da Rio Aquidaban: 8.687 notas assim; SEFAZ aceita — provado em homologação, cStat 100)';
COMMIT;
-- Só aquidaban, depois da migration:
--   UPDATE aquidaban.config_emitente SET exige_doc_importador = false WHERE singleton = true;
