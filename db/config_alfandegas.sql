-- AduanExp — Alfândegas de origem/destino padrão do emitente (auto-preenchem o MIC).
-- Aditivo e idempotente. Roda por tenant: SET search_path TO "<tenant>", public; \i
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS alfandega_origem  varchar(120);
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS alfandega_destino varchar(120);
