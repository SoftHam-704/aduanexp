-- ============================================================================
-- AduanExp — CADASTRO: clientes_locais (lojista do mercado interno / Venda Local)
-- Enriquecido com campos do legado v1. Roda no schema do tenant.
-- ============================================================================
CREATE TABLE IF NOT EXISTS clientes_locais (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo                 char(1) DEFAULT 'J',          -- J=Jurídica · F=Física
    cpf_cnpj             varchar(18),
    inscricao_estadual   varchar(14),
    nome                 varchar(120) NOT NULL,
    nome_fantasia        varchar(60),
    endereco             varchar(120),
    numero               varchar(10),
    bairro               varchar(60),
    cidade_id            integer,                       -- -> public.cidades.id
    uf                   char(2),
    cep                  varchar(10),
    telefone             varchar(25),
    celular              varchar(25),
    email                varchar(120),
    percentual_acrescimo numeric(6,2) DEFAULT 0,        -- % acréscimo s/ valor base (exportação)
    observacoes          varchar(255),
    ativo                boolean NOT NULL DEFAULT true,
    criado_em            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_clientes_locais_doc ON clientes_locais (cpf_cnpj);
CREATE INDEX IF NOT EXISTS idx_clientes_locais_nome_trgm ON clientes_locais USING gin (nome gin_trgm_ops);
