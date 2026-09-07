-- =============================================================================
-- Limite de peso líquido por aduana (aviso na emissão) — 2026-08-01
-- Ofício do dono (UAT): "O limite de 32t é imposto pela SEFAZ e eles pesam a mercadoria
-- antes de embarcar e somente depois realizam o processo, já com os dados na mão, para
-- evitar erros. Nesses casos [cerâmica em M², sem peso no XML] o João preenche manualmente."
-- Limite é sobre o peso LÍQUIDO. Configurável por tenant porque "podemos atender outra
-- aduana com realidade diferente".
--
-- Consequência de design: o processo é REGISTRO de uma pesagem já feita, não ferramenta de
-- planejamento — a validação em processos.controller.ts (emitirNfe) CONFERE, não IMPEDE
-- (entra em `avisos`, nunca em `faltando`).
--
-- Este arquivo só ADICIONA a coluna e semeia o valor que o dono informou (32000 kg) como
-- DADO — não como constante no código. Cada tenant pode reconfigurar depois via
-- Configurações → Transporte, se a aduana dele tiver outro limite.
--
-- IDEMPOTENTE (ADD COLUMN IF NOT EXISTS). Roda POR TENANT:
--   SET search_path TO "<tenant>", public;
--   \i limite_peso_2026-08-01.sql
--
-- ⚠️ NÃO FOI EXECUTADO por este agente — só o arquivo foi criado, conforme a missão
-- (proibido rodar DDL / escrever no banco). Rodar em DEV antes de propagar (regra 6 do
-- CLAUDE.md), como qualquer migration deste projeto.
-- =============================================================================

ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS limite_peso_liquido_kg numeric(12,3);

UPDATE config_emitente SET limite_peso_liquido_kg = 32000 WHERE limite_peso_liquido_kg IS NULL;

COMMENT ON COLUMN config_emitente.limite_peso_liquido_kg IS 'Limite de peso líquido (kg) da aduana p/ um caminhão — usado só para AVISO na emissão da NF-e 7501 (nunca bloqueia; a pesagem real já foi feita antes do processo). Configurável por tenant/aduana. Semeado com 32000 (limite SEFAZ padrão informado pelo dono).';
