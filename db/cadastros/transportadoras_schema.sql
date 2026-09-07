-- ============================================================================
-- AduanExp — CADASTRO: transportadoras (transportadora habilitada p/ MIC/CRT).
-- rntrc = registro ANTT (obrigatório nos documentos de transporte). Roda no tenant.
-- ============================================================================
CREATE TABLE IF NOT EXISTS transportadoras (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cnpj               varchar(18),
    inscricao_estadual varchar(14),
    rntrc              varchar(10),                   -- registro ANTT
    nome               varchar(120) NOT NULL,         -- razão social
    nome_fantasia      varchar(120),
    endereco           varchar(120),
    numero             varchar(10),
    bairro             varchar(60),
    cidade_id          integer,                       -- -> public.cidades.id
    uf                 char(2),
    cep                varchar(10),
    contato            varchar(80),
    email              varchar(120),
    telefone           varchar(25),
    telefone2          varchar(25),
    fax                varchar(25),
    observacoes        varchar(255),
    ativo              boolean NOT NULL DEFAULT true,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz
);
CREATE INDEX IF NOT EXISTS idx_transportadoras_cnpj ON transportadoras (cnpj);
CREATE INDEX IF NOT EXISTS idx_transportadoras_nome ON transportadoras (nome);
