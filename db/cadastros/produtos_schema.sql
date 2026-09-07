-- ============================================================================
-- AduanExp — CADASTRO: produtos. Roda no schema do tenant.
-- fornecedor_id FK ao próprio tenant; ncm/cest p/ fiscal; origem (procedência ICMS).
-- ============================================================================
CREATE TABLE IF NOT EXISTS produtos (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fornecedor_id      uuid NOT NULL REFERENCES fornecedores (id),
    codigo_fabrica     varchar(20),
    codigo_barras      varchar(20),
    nome               varchar(120) NOT NULL,
    descricao          varchar(150),                 -- descrição p/ NF-e
    marca              varchar(25),
    ncm                char(8),
    cest               varchar(10),
    unidade            varchar(6),
    unidade_tributavel varchar(6),
    origem             char(1) DEFAULT '0',          -- procedência ICMS (0..8)
    peso_bruto         numeric(15,4),
    peso_liquido       numeric(15,4),
    preco_venda        numeric(15,4),
    preco_venda2       numeric(15,4),
    margem             numeric(9,4),
    ativo              boolean NOT NULL DEFAULT true,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz,
    CONSTRAINT unq_produto_cod_forn UNIQUE (codigo_fabrica, fornecedor_id)
);
CREATE INDEX IF NOT EXISTS idx_produtos_fornecedor_id ON produtos (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_fabrica ON produtos (codigo_fabrica);
CREATE INDEX IF NOT EXISTS idx_produtos_ncm ON produtos (ncm);
