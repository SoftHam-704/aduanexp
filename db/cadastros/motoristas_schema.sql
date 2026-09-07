-- ============================================================================
-- AduanExp — CADASTRO: motoristas (condutor; MIC exige titular + en-lastre).
-- Roda no schema do tenant.
-- ============================================================================
CREATE TABLE IF NOT EXISTS motoristas (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome            varchar(120) NOT NULL,
    cpf             varchar(14),
    telefone        varchar(25),
    cnh             varchar(15),
    cnh_categoria   varchar(3),
    cnh_vencimento  date,
    email           varchar(120),
    observacoes     varchar(255),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_motoristas_nome ON motoristas (nome);
CREATE INDEX IF NOT EXISTS idx_motoristas_cpf ON motoristas (cpf);
