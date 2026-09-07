-- ============================================================================
-- AduanExp — CADASTRO: fornecedores (indústria BR) — schema enriquecido
-- (Fase 1 era mínima; campos do legado v1 adicionados). Roda no schema do tenant.
-- ============================================================================
CREATE TABLE IF NOT EXISTS fornecedores (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cnpj               varchar(18),
    tipo               char(1) DEFAULT 'J',          -- J=Jurídica · F=Física
    inscricao_estadual varchar(14),
    nome               varchar(120) NOT NULL,
    nome_fantasia      varchar(120),
    endereco           varchar(120),
    numero             varchar(10),
    bairro             varchar(60),
    cidade_id          integer,                       -- -> public.cidades.id
    uf                 char(2),
    cep                varchar(10),
    telefone           varchar(25),
    telefone2          varchar(25),
    email              varchar(120),
    observacoes        varchar(255),
    ativo              boolean NOT NULL DEFAULT true,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz
);
CREATE INDEX IF NOT EXISTS idx_fornecedores_cnpj ON fornecedores (cnpj);
CREATE INDEX IF NOT EXISTS idx_fornecedores_nome_trgm ON fornecedores USING gin (nome gin_trgm_ops);
