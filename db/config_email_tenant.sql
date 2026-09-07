-- ============================================================================
-- Aduanexp — CONFIGURAÇÃO DE E-MAIL (por TENANT). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE ... IF NOT EXISTS / ALTER ... ADD COLUMN IF NOT EXISTS /
-- CREATE INDEX IF NOT EXISTS / seed guardado por NOT EXISTS). Re-execução segura.
--
-- Cobertura:
--   config_email   (singleton — 1 linha por tenant: SMTP de envio HOJE + IMAP
--                   para a futura "central de e-mails" inbox/outbox)
--
-- DECISÃO (tabela nova vs colunas em config_emitente):
--   -> TABELA NOVA `config_email`. Motivo: e-mail é INFRA de comunicação, coesa
--      entre si (SMTP/IMAP/central) e distinta da IDENTIDADE FISCAL do emitente.
--      Mantém cada singleton focado (separation of concerns), como config_nfe.
--      A central de e-mails (inbox/outbox) vai crescer com tabelas-satélite que
--      apontam para esta config — sem inchar config_emitente.
--
-- ISOLAMENTO: nenhuma tabela/índice/extensão GLOBAL é criada aqui. Tudo vive no
--   schema do tenant. `public.*` NÃO é tocado.
--
-- DINHEIRO/QUANTIDADE: não há valores monetários aqui (só portas integer e flags).
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/config_email_tenant.sql
-- ============================================================================


-- ============================================================================
-- config_email (singleton — 1 linha por tenant)
-- ----------------------------------------------------------------------------
-- smtp_*  : envio de e-mail HOJE (NF-e/DANFE, avisos, anexos).
-- imap_*  : leitura para a CENTRAL DE E-MAILS futura (inbox); central_ativo = liga.
-- senhas  : guardadas aqui por ora (config por tenant). Se virar exigência de
--           cofre, migra-se para secrets como o certificado (config_emitente D3).
-- ============================================================================
CREATE TABLE IF NOT EXISTS config_email (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton            boolean NOT NULL DEFAULT true,    -- trava de 1 linha (índice único parcial abaixo)

    -- ── SMTP (envio) ──
    smtp_host            varchar(255),
    smtp_porta           integer NOT NULL DEFAULT 587,
    smtp_usuario         varchar(255),
    smtp_senha           varchar(255),
    smtp_remetente       varchar(255),                     -- from (endereço de e-mail)
    smtp_remetente_nome  varchar(255),                     -- nome amigável do remetente
    smtp_tls             boolean NOT NULL DEFAULT false,   -- STARTTLS (porta 587)
    smtp_ssl             boolean NOT NULL DEFAULT false,   -- SSL direto (porta 465)
    email_copia          varchar(255),                     -- CC opcional (cópia automática)

    -- ── IMAP (futuro / central de e-mails) ──
    imap_host            varchar(255),
    imap_porta           integer NOT NULL DEFAULT 993,
    imap_ssl             boolean NOT NULL DEFAULT true,
    central_ativo        boolean NOT NULL DEFAULT false,   -- liga a central inbox/outbox

    -- ── Controle ──
    ativo                boolean NOT NULL DEFAULT true,
    criado_em            timestamptz NOT NULL DEFAULT now(),
    atualizado_em        timestamptz NOT NULL DEFAULT now()
);

-- TRAVA DE SINGLETON: no máximo 1 linha por schema de tenant (índice único parcial).
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_email_singleton
    ON config_email ((singleton)) WHERE singleton = true;

-- Idempotência forward-compatible: adicionar colunas em re-execução de versões antigas.
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_host           varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_porta          integer NOT NULL DEFAULT 587;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_usuario        varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_senha          varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_remetente      varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_remetente_nome varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_tls            boolean NOT NULL DEFAULT false;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS smtp_ssl            boolean NOT NULL DEFAULT false;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS email_copia         varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS imap_host           varchar(255);
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS imap_porta          integer NOT NULL DEFAULT 993;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS imap_ssl            boolean NOT NULL DEFAULT true;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS central_ativo       boolean NOT NULL DEFAULT false;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS ativo               boolean NOT NULL DEFAULT true;
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS criado_em           timestamptz NOT NULL DEFAULT now();
ALTER TABLE config_email ADD COLUMN IF NOT EXISTS atualizado_em       timestamptz NOT NULL DEFAULT now();

-- ============================================================================
-- SEED da linha singleton inicial (placeholder editável).
--    Cria 1 linha vazia só se ainda não houver nenhuma (respeita a trava singleton).
--    A tela faz upsert (SELECT ... LIMIT 1 / UPDATE) sobre esta linha.
-- ============================================================================
INSERT INTO config_email (singleton, ativo)
SELECT true, true
WHERE NOT EXISTS (SELECT 1 FROM config_email);

-- ============================================================================
-- FIM. Validar num tenant de DEV (softhamdev): trava singleton barra 2ª linha;
-- seed criou exatamente 1 linha editável; SMTP de envio pronto p/ configurar;
-- IMAP/central_ativo aguardam a central de e-mails. Só então propagar aos demais
-- schemas de tenant.
-- ============================================================================
