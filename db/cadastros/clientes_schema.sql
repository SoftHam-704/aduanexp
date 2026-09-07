-- ============================================================================
-- AduanExp — CADASTRO: clientes (comprador estrangeiro / exportação)
-- Enriquecido com campos do legado v1. Roda no schema do tenant.
-- FKs para tabelas GLOBAIS em public (paises/moedas/incoterms).
-- ============================================================================
CREATE TABLE IF NOT EXISTS clientes (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo               varchar(20) NOT NULL DEFAULT 'IMPORTADOR',  -- IMPORTADOR | EXPORTADOR
    documento          varchar(30),                                -- tax id / EIN
    razao_social       varchar(150) NOT NULL,
    pais_id            integer,                                    -- -> public.paises.id
    moeda_padrao_id    integer,                                    -- -> public.moedas.id
    incoterm_padrao_id integer,                                    -- -> public.incoterms.id
    endereco           varchar(200),
    numero             varchar(10),
    bairro             varchar(80),
    cidade             varchar(100),                               -- texto (exterior, não FK)
    uf                 varchar(20),
    cep                varchar(20),
    email              varchar(150),
    observacoes        varchar(255),
    ativo              boolean NOT NULL DEFAULT true,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz
);
CREATE INDEX IF NOT EXISTS idx_clientes_documento ON clientes (documento);
CREATE INDEX IF NOT EXISTS idx_clientes_pais_id ON clientes (pais_id);
CREATE INDEX IF NOT EXISTS idx_clientes_razao_trgm ON clientes USING gin (razao_social gin_trgm_ops);
