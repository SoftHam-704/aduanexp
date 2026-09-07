-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Memorando — máscara `999/9999` na referência (2026-08-07)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/memorando_mascara_2026-08-07.sql
--
-- O dono definiu que o número do memorando passa a ser DIGITADO pelo usuário, na máscara de três
-- dígitos + ano. `memorandos.referencia` guardava o inteiro cru ("7/2026"); sem normalizar, a lista
-- fica com "7/2026" convivendo com "008/2026". Idempotente — só toca o que ainda não está no padrão.
-- Reverter é trivial: `referencia = numero || '/' || ano`.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

UPDATE memorandos
   SET referencia = lpad(numero::text, 3, '0') || '/' || ano
 WHERE numero BETWEEN 1 AND 999
   AND referencia IS DISTINCT FROM lpad(numero::text, 3, '0') || '/' || ano;

-- Conferência
SELECT numero, ano, referencia FROM memorandos ORDER BY ano DESC, numero DESC LIMIT 10;
