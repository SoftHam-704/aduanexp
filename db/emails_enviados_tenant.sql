-- ============================================================================
-- Aduanexp — EMAILS ENVIADOS (OUTBOX / LOG). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).
-- Re-execução segura.
--
-- Cobertura:
--   emails_enviados  (LOG / OUTBOX — NÃO singleton: 1 linha por e-mail enviado)
--
-- DECISÃO (tabela de log vs coluna em outro lugar):
--   -> TABELA DE LOG `emails_enviados`. Cada envio (NF-e/DANFE, avisos, anexos)
--      gera uma linha. Distinta de `config_email` (INFRA/SMTP, singleton). Quando
--      o e-mail for um envio de NF-e, `nfe_saida_id` aponta para a nota; para
--      e-mails genéricos fica NULL.
--
-- ISOLAMENTO: nenhuma tabela/índice/extensão GLOBAL é criada aqui. Tudo vive no
--   schema do tenant. `public.*` NÃO é tocado.
--
-- FK: nfes_saida.id é uuid (ver db/fase1_nucleo.sql) → tipos casam.
--   ON DELETE SET NULL: apagar a nota não apaga o histórico de e-mail (vira log
--   genérico órfão). FK SEMPRE indexada (regra do projeto).
--
-- DINHEIRO/QUANTIDADE: não há valores monetários aqui.
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/emails_enviados_tenant.sql
-- ============================================================================


-- ============================================================================
-- emails_enviados (LOG / OUTBOX — não singleton)
-- ----------------------------------------------------------------------------
-- destinatario : e-mail de destino (obrigatório).
-- cc           : cópia (CC) opcional.
-- anexos       : jsonb — array de anexos (nome de arquivo / metadados).
-- message_id   : id retornado pelo SMTP (rastreio).
-- status       : ENVIADO | ERRO.
-- erro         : detalhe quando status = ERRO.
-- ============================================================================
CREATE TABLE IF NOT EXISTS emails_enviados (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nfe_saida_id  uuid REFERENCES nfes_saida (id) ON DELETE SET NULL,  -- NULL p/ e-mail genérico
    destinatario  varchar(255) NOT NULL,
    cc            varchar(255),
    assunto       varchar(500),
    corpo         text,
    anexos        jsonb,                                  -- array de anexos (nome/metadados)
    message_id    varchar(255),                           -- retornado pelo SMTP
    status        varchar(20) NOT NULL DEFAULT 'ENVIADO', -- ENVIADO | ERRO
    erro          text,
    criado_em     timestamptz NOT NULL DEFAULT now()
);

-- FK SEMPRE indexada (regra do projeto): lookup do histórico por nota.
CREATE INDEX IF NOT EXISTS idx_emails_enviados_nfe_saida_id
    ON emails_enviados (nfe_saida_id);

-- Listagem ordenada por mais recente.
CREATE INDEX IF NOT EXISTS idx_emails_enviados_criado_em
    ON emails_enviados (criado_em DESC);

-- ============================================================================
-- FIM. Validar num tenant de DEV (softhamdev): inserir alguns logs (com e sem
-- nfe_saida_id), conferir os 2 índices e o ON DELETE SET NULL. Só então propagar
-- aos demais schemas de tenant.
-- ============================================================================
