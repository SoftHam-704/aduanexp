-- ============================================================================
-- AduanExp — MÓDULO FINANCEIRO (cópia FIEL do RepOne). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- Estrutura reproduzida EXATAMENTE como no RepOne (mesmas tabelas, colunas,
-- tipos, constraints, índices, sequences e seeds). NÃO redesenhado, NÃO renomeado,
-- NÃO "melhorado". Fonte:
--   • RepOne/backend/src/modules/financeiro/financeiro_schema.sql  (canônico)
--   • migrations 059 (despesas), 063 (livro_caixa), 064 (parcelas_pagar imposto),
--     pgadmin_068 (fin_nfse + fin_nfse_aliquotas), 052/053 (fin_nfse servicos +
--     protocolo TEXT), pgadmin_069/070 (ledger baixas pagar/receber),
--     pgadmin_071 (centro_custo.codigo nullable),
--     pgadmin_072/073 + copia_modelo (seed plano/centro + sequences locais).
--
-- COMO O RepOne ORGANIZA (entendido e replicado):
--   O RepOne tem um "financeiro modelo" em public.fin_plano_contas /
--   public.fin_centro_custo, copiado PARA CADA TENANT (072/073/copia_modelo).
--   No RepOne esse modelo public é só FONTE de cópia; as tabelas operacionais
--   ficam DENTRO do schema do tenant. No AduanExp seguimos o MESMO destino
--   (tabelas fin_* no schema do tenant) — ver §SEED abaixo p/ o modelo.
--
-- PADRÃO DE EXECUÇÃO (igual ao provision_tenant do RepOne): faz-se
--   SET search_path TO "<tenant>", public  ANTES do \i. Assim todo SERIAL cria a
--   sequence implícita JÁ no schema do tenant (local, qualificada, OWNED BY a
--   coluna) — exatamente o que o RepOne garante via 072/073. Não há CREATE
--   SEQUENCE manual nem LIKE INCLUDING DEFAULTS (foi o que torceu sequences lá).
--
-- Idempotente: CREATE TABLE/INDEX IF NOT EXISTS, ALTER ADD COLUMN IF NOT EXISTS,
--   CREATE OR REPLACE FUNCTION, triggers guardados por pg_trigger, seed por
--   WHERE NOT EXISTS / ON CONFLICT DO NOTHING.
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/financeiro_schema.sql
-- Rode primeiro num tenant de DEV; valide; só então propague aos demais.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Este script NÃO faz "SET search_path". O search_path deve apontar p/ o schema
-- do tenant (+ public) ANTES do \i (ver cabeçalho). Assim os SERIAL nascem com a
-- sequence local correta no schema do tenant.
-- ----------------------------------------------------------------------------


-- ============================================================
-- 1. PLANO DE CONTAS (Hierárquico)   [financeiro_schema.sql]
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_plano_contas (
    id          SERIAL PRIMARY KEY,
    codigo      VARCHAR(20)  UNIQUE NOT NULL,
    descricao   VARCHAR(200) NOT NULL,
    tipo        CHAR(1)      NOT NULL CHECK (tipo IN ('R', 'D')),
    nivel       INTEGER      NOT NULL CHECK (nivel BETWEEN 1 AND 3),
    id_pai      INTEGER      REFERENCES fin_plano_contas(id),
    ativo       BOOLEAN      DEFAULT true,
    criado_em   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP  DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_plano_tipo  ON fin_plano_contas(tipo);
CREATE INDEX IF NOT EXISTS idx_fin_plano_ativo ON fin_plano_contas(ativo);
CREATE INDEX IF NOT EXISTS idx_fin_plano_pai   ON fin_plano_contas(id_pai);

-- ============================================================
-- 2. CENTRO DE CUSTO   [financeiro_schema.sql + 071: codigo nullable]
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_centro_custo (
    id          SERIAL PRIMARY KEY,
    codigo      VARCHAR(20) UNIQUE,
    descricao   VARCHAR(100) NOT NULL,
    ativo       BOOLEAN      DEFAULT true,
    criado_em   TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP  DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_centro_ativo ON fin_centro_custo(ativo);
-- 071: codigo é nullable (drift fix do RepOne). Idempotente: se a tabela já
-- existir com codigo NOT NULL (de versão antiga), afrouxa.
ALTER TABLE fin_centro_custo ALTER COLUMN codigo DROP NOT NULL;

-- ============================================================
-- 3. CLIENTES FINANCEIROS (separado de clientes da representação)
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_clientes (
    id           SERIAL PRIMARY KEY,
    tipo_pessoa  CHAR(1)      NOT NULL CHECK (tipo_pessoa IN ('F', 'J')),
    cpf_cnpj     VARCHAR(18),
    nome_razao   VARCHAR(200) NOT NULL,
    nome_fantasia VARCHAR(200),
    endereco     VARCHAR(200),
    numero       VARCHAR(20),
    complemento  VARCHAR(100),
    bairro       VARCHAR(100),
    cidade       VARCHAR(100),
    uf           CHAR(2),
    cep          VARCHAR(10),
    telefone     VARCHAR(20),
    celular      VARCHAR(20),
    email        VARCHAR(100),
    observacoes  TEXT,
    ativo        BOOLEAN      DEFAULT true,
    criado_em    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP   DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_cli_nome  ON fin_clientes(nome_razao);
CREATE INDEX IF NOT EXISTS idx_fin_cli_ativo ON fin_clientes(ativo);

-- ============================================================
-- 4. FORNECEDORES FINANCEIROS (separado das indústrias)
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_fornecedores (
    id           SERIAL PRIMARY KEY,
    tipo_pessoa  CHAR(1)      NOT NULL CHECK (tipo_pessoa IN ('F', 'J')),
    cpf_cnpj     VARCHAR(18),
    nome_razao   VARCHAR(200) NOT NULL,
    nome_fantasia VARCHAR(200),
    endereco     VARCHAR(200),
    numero       VARCHAR(20),
    complemento  VARCHAR(100),
    bairro       VARCHAR(100),
    cidade       VARCHAR(100),
    uf           CHAR(2),
    cep          VARCHAR(10),
    telefone     VARCHAR(20),
    celular      VARCHAR(20),
    email        VARCHAR(100),
    observacoes  TEXT,
    ativo        BOOLEAN      DEFAULT true,
    criado_em    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP   DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_for_nome  ON fin_fornecedores(nome_razao);
CREATE INDEX IF NOT EXISTS idx_fin_for_ativo ON fin_fornecedores(ativo);

-- ============================================================
-- 5. CONTAS A PAGAR
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_contas_pagar (
    id               SERIAL PRIMARY KEY,
    descricao        VARCHAR(200) NOT NULL,
    id_fornecedor    INTEGER      REFERENCES fin_fornecedores(id),
    numero_documento VARCHAR(50),
    valor_total      DECIMAL(15,2) NOT NULL CHECK (valor_total >= 0),
    valor_pago       DECIMAL(15,2) DEFAULT 0,
    data_emissao     DATE          NOT NULL,
    data_vencimento  DATE          NOT NULL,
    data_pagamento   DATE,
    status           VARCHAR(20)   DEFAULT 'ABERTO' CHECK (status IN ('ABERTO','PAGO','VENCIDO','CANCELADO')),
    observacoes      TEXT,
    id_plano_contas  INTEGER       REFERENCES fin_plano_contas(id),
    id_centro_custo  INTEGER       REFERENCES fin_centro_custo(id),
    criado_em        TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
    criado_por       VARCHAR(100),
    atualizado_em    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_cp_vencimento ON fin_contas_pagar(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_cp_status     ON fin_contas_pagar(status);
CREATE INDEX IF NOT EXISTS idx_fin_cp_fornecedor ON fin_contas_pagar(id_fornecedor);

-- ============================================================
-- 6. PARCELAS DE CONTAS A PAGAR   [+064: split sem/com imposto]
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_parcelas_pagar (
    id              SERIAL PRIMARY KEY,
    id_conta_pagar  INTEGER       NOT NULL REFERENCES fin_contas_pagar(id) ON DELETE CASCADE,
    numero_parcela  INTEGER       NOT NULL,
    valor           DECIMAL(15,2) NOT NULL,
    data_vencimento DATE          NOT NULL,
    data_pagamento  DATE,
    valor_pago      DECIMAL(15,2),
    juros           DECIMAL(15,2) DEFAULT 0,
    desconto        DECIMAL(15,2) DEFAULT 0,
    status          VARCHAR(20)   DEFAULT 'ABERTO' CHECK (status IN ('ABERTO','PAGO','VENCIDO','CANCELADO')),
    observacoes     TEXT,
    criado_em       TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_pp_conta      ON fin_parcelas_pagar(id_conta_pagar);
CREATE INDEX IF NOT EXISTS idx_fin_pp_vencimento ON fin_parcelas_pagar(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_pp_status     ON fin_parcelas_pagar(status);
-- 064: metadado fiscal por parcela (reforma tributária).
ALTER TABLE fin_parcelas_pagar ADD COLUMN IF NOT EXISTS valor_com_imposto NUMERIC(14,2) DEFAULT 0;
ALTER TABLE fin_parcelas_pagar ADD COLUMN IF NOT EXISTS valor_sem_imposto NUMERIC(14,2) DEFAULT 0;

-- ============================================================
-- 7. CONTAS A RECEBER
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_contas_receber (
    id               SERIAL PRIMARY KEY,
    descricao        VARCHAR(200) NOT NULL,
    id_cliente       INTEGER      REFERENCES fin_clientes(id),
    numero_documento VARCHAR(50),
    valor_total      DECIMAL(15,2) NOT NULL CHECK (valor_total >= 0),
    valor_recebido   DECIMAL(15,2) DEFAULT 0,
    data_emissao     DATE          NOT NULL,
    data_vencimento  DATE          NOT NULL,
    data_recebimento DATE,
    status           VARCHAR(20)   DEFAULT 'ABERTO' CHECK (status IN ('ABERTO','RECEBIDO','VENCIDO','CANCELADO')),
    observacoes      TEXT,
    id_plano_contas  INTEGER       REFERENCES fin_plano_contas(id),
    id_centro_custo  INTEGER       REFERENCES fin_centro_custo(id),
    criado_em        TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
    criado_por       VARCHAR(100),
    atualizado_em    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_cr_vencimento ON fin_contas_receber(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_cr_status     ON fin_contas_receber(status);
CREATE INDEX IF NOT EXISTS idx_fin_cr_cliente    ON fin_contas_receber(id_cliente);

-- ============================================================
-- 8. PARCELAS DE CONTAS A RECEBER
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_parcelas_receber (
    id               SERIAL PRIMARY KEY,
    id_conta_receber INTEGER       NOT NULL REFERENCES fin_contas_receber(id) ON DELETE CASCADE,
    numero_parcela   INTEGER       NOT NULL,
    valor            DECIMAL(15,2) NOT NULL,
    data_vencimento  DATE          NOT NULL,
    data_recebimento DATE,
    valor_recebido   DECIMAL(15,2),
    juros            DECIMAL(15,2) DEFAULT 0,
    desconto         DECIMAL(15,2) DEFAULT 0,
    status           VARCHAR(20)   DEFAULT 'ABERTO' CHECK (status IN ('ABERTO','RECEBIDO','VENCIDO','CANCELADO')),
    observacoes      TEXT,
    criado_em        TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_pr_conta      ON fin_parcelas_receber(id_conta_receber);
CREATE INDEX IF NOT EXISTS idx_fin_pr_vencimento ON fin_parcelas_receber(data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_pr_status     ON fin_parcelas_receber(status);

-- ============================================================
-- 9. LIVRO CAIXA — contas + lançamentos   [migration 063]
--    Saldo = saldo_inicial + Σ lançamentos (sempre calculado).
-- ============================================================
CREATE TABLE IF NOT EXISTS livro_caixa_contas (
    id                 SERIAL PRIMARY KEY,
    conta_nome         VARCHAR(100) NOT NULL,
    conta_tipo         VARCHAR(20)  NOT NULL DEFAULT 'caixa',
    saldo_inicial      NUMERIC(14,2) NOT NULL DEFAULT 0,
    data_saldo_inicial DATE         NOT NULL DEFAULT CURRENT_DATE,
    ativo              BOOLEAN      NOT NULL DEFAULT true,
    criado_em          TIMESTAMP    DEFAULT now()
);

CREATE TABLE IF NOT EXISTS livro_caixa_lancamentos (
    id                SERIAL PRIMARY KEY,
    conta_id          INTEGER NOT NULL REFERENCES livro_caixa_contas(id),
    data              DATE    NOT NULL,
    historico         TEXT    NOT NULL,
    tipo              CHAR(1) NOT NULL CHECK (tipo IN ('C','D')),
    valor             NUMERIC(14,2) NOT NULL CHECK (valor > 0),
    id_plano_contas   INTEGER NULL,
    id_centro_custo   INTEGER NULL,
    documento         VARCHAR(60) NULL,
    origem            CHAR(2) NOT NULL DEFAULT 'MA',
    id_parcela_origem INTEGER NULL,
    id_transferencia  INTEGER NULL,
    criado_em         TIMESTAMP DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lc_lanc_conta_data ON livro_caixa_lancamentos (conta_id, data, id);
CREATE INDEX IF NOT EXISTS idx_lc_lanc_origem     ON livro_caixa_lancamentos (origem, id_parcela_origem);

-- ============================================================
-- 13. LEDGER de baixas — CONTAS A PAGAR   [pgadmin_069]
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_baixas_pagar (
    id                 SERIAL PRIMARY KEY,
    id_parcela         INTEGER       NOT NULL,
    tipo               VARCHAR(8)    NOT NULL DEFAULT 'BAIXA'
                         CHECK (tipo IN ('BAIXA','ESTORNO')),
    data               DATE          NOT NULL,
    valor_pago         NUMERIC(15,2) NOT NULL DEFAULT 0,
    juros              NUMERIC(15,2) NOT NULL DEFAULT 0,
    desconto           NUMERIC(15,2) NOT NULL DEFAULT 0,
    valor_com_imposto  NUMERIC(14,2) NOT NULL DEFAULT 0,
    valor_sem_imposto  NUMERIC(14,2) NOT NULL DEFAULT 0,
    id_conta_caixa     INTEGER       NULL,
    id_lancamento_caixa INTEGER      NULL,
    estorno_de         INTEGER       NULL,
    observacoes        TEXT          NULL,
    created_by         INTEGER       NULL,
    created_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_parcela ON fin_baixas_pagar (id_parcela);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_data    ON fin_baixas_pagar (data);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_lancto  ON fin_baixas_pagar (id_lancamento_caixa);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_estorno ON fin_baixas_pagar (estorno_de) WHERE estorno_de IS NOT NULL;
-- NOTA: backfill da 069 (espelho de parcelas PAGO -> ledger) é dados, não
-- estrutura. Tenant AduanExp nasce vazio -> backfill seria no-op. Omitido.

-- ============================================================
-- 14. LEDGER de baixas — CONTAS A RECEBER   [pgadmin_070]
--     (coluna de valor = valor_recebido, espelho da 069)
-- ============================================================
CREATE TABLE IF NOT EXISTS fin_baixas_receber (
    id                 SERIAL PRIMARY KEY,
    id_parcela         INTEGER       NOT NULL,
    tipo               VARCHAR(8)    NOT NULL DEFAULT 'BAIXA'
                         CHECK (tipo IN ('BAIXA','ESTORNO')),
    data               DATE          NOT NULL,
    valor_recebido     NUMERIC(15,2) NOT NULL DEFAULT 0,
    juros              NUMERIC(15,2) NOT NULL DEFAULT 0,
    desconto           NUMERIC(15,2) NOT NULL DEFAULT 0,
    valor_com_imposto  NUMERIC(14,2) NOT NULL DEFAULT 0,
    valor_sem_imposto  NUMERIC(14,2) NOT NULL DEFAULT 0,
    id_conta_caixa     INTEGER       NULL,
    id_lancamento_caixa INTEGER      NULL,
    estorno_de         INTEGER       NULL,
    observacoes        TEXT          NULL,
    created_by         INTEGER       NULL,
    created_at         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_parcela ON fin_baixas_receber (id_parcela);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_data    ON fin_baixas_receber (data);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_lancto  ON fin_baixas_receber (id_lancamento_caixa);
CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_estorno ON fin_baixas_receber (estorno_de) WHERE estorno_de IS NOT NULL;

-- ============================================================
-- 15. DESPESAS de viagem   [migration 059/060]
--     (bundled no provisionamento financeiro do RepOne — provision_tenant)
-- ============================================================
CREATE TABLE IF NOT EXISTS despesas (
    desp_id          SERIAL PRIMARY KEY,
    desp_vendedor    INTEGER NOT NULL,
    desp_data        DATE NOT NULL,
    desp_categoria   VARCHAR(30) NOT NULL,
    desp_valor       NUMERIC(12,2) NOT NULL,
    desp_descricao   TEXT,
    desp_km          INTEGER,
    desp_comprovante VARCHAR(255),
    desp_criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_despesas_vendedor ON despesas (desp_vendedor);
CREATE INDEX IF NOT EXISTS idx_despesas_data     ON despesas (desp_data);

-- ============================================================
-- TRIGGER atualizar_timestamp() + triggers das 4 tabelas com atualizado_em
--   [financeiro_schema.sql / provision_tenant]
-- A função vive no schema corrente (tenant). Fiel ao RepOne, que a recria
-- CREATE OR REPLACE em cada provisionamento. (Ver ressalva no .md.)
-- ============================================================
CREATE OR REPLACE FUNCTION atualizar_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fin_plano_atualizado') THEN
    CREATE TRIGGER trg_fin_plano_atualizado BEFORE UPDATE ON fin_plano_contas FOR EACH ROW EXECUTE FUNCTION atualizar_timestamp();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fin_centro_atualizado') THEN
    CREATE TRIGGER trg_fin_centro_atualizado BEFORE UPDATE ON fin_centro_custo FOR EACH ROW EXECUTE FUNCTION atualizar_timestamp();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fin_cp_atualizado') THEN
    CREATE TRIGGER trg_fin_cp_atualizado BEFORE UPDATE ON fin_contas_pagar FOR EACH ROW EXECUTE FUNCTION atualizar_timestamp();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fin_cr_atualizado') THEN
    CREATE TRIGGER trg_fin_cr_atualizado BEFORE UPDATE ON fin_contas_receber FOR EACH ROW EXECUTE FUNCTION atualizar_timestamp();
  END IF;
END $$;

-- ============================================================
-- SEED do MODELO (plano de contas + centro de custo)
-- ------------------------------------------------------------
-- No RepOne o conteúdo-modelo do plano de contas (46 linhas hierárquicas) e do
-- centro de custo (8 linhas) vive em public.fin_plano_contas / public.fin_centro_custo
-- e é COPIADO para cada tenant (072/073/copia_modelo), preservando ids.
--
-- No AduanExp NÃO existe esse modelo em public ainda (e o dono mandou cópia FIEL
-- da ESTRUTURA, não trouxe os dados-modelo). Portanto o SEED de conteúdo do plano
-- NÃO é incluído aqui — fica como passo separado quando o dono fornecer/aprovar o
-- conteúdo-modelo (ver ressalva no .md). As tabelas nascem VAZIAS, prontas.
-- ============================================================

-- ============================================================
-- FIM. Validar num tenant de DEV (softhamdev): 16 tabelas + função/triggers,
-- sequences locais (SERIAL sob search_path do tenant), FKs e CHECKs.
-- ============================================================
