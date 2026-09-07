-- ============================================================================
-- AduanExp — tabela de USUÁRIOS (login por nome+sobrenome+senha; padrão dos
-- outros sistemas SoftHam). Roda DENTRO do schema do tenant.
--   SET search_path TO "<tenant>", public; \i db/usuarios_schema.sql
-- Login: porteiro (public.empresas) resolve o schema pelo CNPJ → aqui valida
-- nome+sobrenome+senha (bcrypt). perfil → role (ADMIN/GERENCIA/OPERADOR).
-- ============================================================================
CREATE TABLE IF NOT EXISTS usuarios (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome          varchar(60) NOT NULL,
    sobrenome     varchar(60) NOT NULL,
    usuario       varchar(40) UNIQUE,
    senha         varchar(100) NOT NULL,             -- hash bcrypt (nunca texto puro)
    perfil        varchar(12) NOT NULL DEFAULT 'OPERADOR', -- ADMIN | GERENCIA | OPERADOR
    ativo         boolean NOT NULL DEFAULT true,
    ultimo_acesso timestamptz,
    criado_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_usuarios_nome ON usuarios (lower(nome), lower(sobrenome));
