-- AduanExp — Cód. AANT (base do número do MIC = registro do exportador, ex.: BR6300).
-- Aditivo e idempotente. Roda por tenant: SET search_path TO "<tenant>", public; \i
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS cod_aant varchar(20);
