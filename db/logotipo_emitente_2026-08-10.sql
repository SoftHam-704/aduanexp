-- Logotipo do emitente guardado NO TENANT.
--
-- Motivo: até 10/08/2026 o logo era enviado direto à ACBr (config.controller → uploadLogotipo) e
-- descartado aqui — só ficava `logotipo_enviado_em`. Com o DANFE próprio, quem desenha o cabeçalho
-- somos nós, e sem o arquivo o quadro do emitente sai sem marca.
--
-- Guarda a data URL (`data:image/png;base64,...`), que é o mesmo formato que a tela já envia e o
-- mesmo que o <img> do DANFE consome. Aditivo, nullable e idempotente: rodar de novo não faz nada.
--
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/logotipo_emitente_2026-08-10.sql

ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS logotipo text;

COMMENT ON COLUMN config_emitente.logotipo IS
  'Data URL do logotipo do emitente, usada pelo DANFE próprio. Enviada também à ACBr no upload.';
