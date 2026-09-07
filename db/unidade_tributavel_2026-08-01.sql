-- =============================================================================
-- Unidade tributável (dupla unidade da NF-e de entrada) — 2026-08-01
-- Achado do UAT: a NF-e do fornecedor traz uCom/qCom (unidade comercial) E uTrib/qTrib
-- (unidade tributável — é onde mora o PESO real do item, ex. uCom=PEC qCom=520 /
-- uTrib=KG qTrib=25376). O parser de compras (nfe-xml.ts) lia só uCom/qCom; a unidade
-- tributável era descartada e o vínculo do processo COMPENSAVA copiando a comercial
-- para a tributável — a NF-e de exportação saía "520 PEC / 520 PEC" quando deveria ser
-- "520 PEC / 25.376 KG", e itens_processo.peso_liquido ficava sempre NULL (causa-raiz
-- do achado A-07 — DU-E sem peso). Evidência: NF 525219 da Saint-Gobain, tenant colorado,
-- em C:\tbsExport\colorado\35260761064838003906550010005252191587357417.xml.
--
-- Este arquivo só cria as DUAS colunas em notas_entrada_itens (onde a NF-e de entrada é
-- gravada). itens_processo já tem unidade_tributaria/quantidade_trib/preco_unitario_trib/
-- peso_liquido/peso_bruto (db/exportacao_fase1_processos_tenant.sql) — nada a fazer lá.
--
-- IDEMPOTENTE (ADD COLUMN IF NOT EXISTS). Roda POR TENANT:
--   SET search_path TO "<tenant>", public;
--   \i unidade_tributavel_2026-08-01.sql
--
-- ⚠️ NÃO FOI EXECUTADO por este agente — só o arquivo foi criado, conforme a missão
-- (proibido rodar DDL / escrever no banco). Rodar em DEV antes de propagar (regra 6 do
-- CLAUDE.md), como qualquer migration deste projeto.
-- =============================================================================

ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS unidade_trib    varchar(6);
ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS quantidade_trib numeric(15,4);

COMMENT ON COLUMN notas_entrada_itens.unidade_trib    IS 'Unidade tributável (NF-e uTrib) — geralmente KG, onde mora o peso real do item. NULL em notas legadas sem uTrib.';
COMMENT ON COLUMN notas_entrada_itens.quantidade_trib IS 'Quantidade tributável (NF-e qTrib) — o peso, quando unidade_trib = KG. NULL em notas legadas sem qTrib.';
