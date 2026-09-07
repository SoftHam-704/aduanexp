-- ============================================================================
-- AduanExp — CADASTRO: veiculos (UMA tabela por tipo: Cavalo/Reboque/Semi-reboque).
-- Cavalo VINCULA reboque/semi por FK ao próprio veículo (sem duplicar dados).
-- Bloco "proprietário" = dados do dono (TAC/ETC + RNTRC) p/ documentos de transporte.
-- Roda no schema do tenant.
-- ============================================================================
CREATE TABLE IF NOT EXISTS veiculos (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo                    varchar(15) NOT NULL DEFAULT 'Cavalo',  -- Cavalo · Reboque · Semi-reboque · Truck
    placa                   varchar(8)  NOT NULL,
    uf                      char(2),
    proprio                 boolean NOT NULL DEFAULT true,
    motorista_id            uuid REFERENCES motoristas (id),
    transportadora_id       uuid REFERENCES transportadoras (id),   -- transp. habilitada
    reboque_id              uuid REFERENCES veiculos (id),          -- só p/ tipo=Cavalo
    semi_reboque_id         uuid REFERENCES veiculos (id),          -- só p/ tipo=Cavalo
    marca                   varchar(40),
    ano                     integer,
    renavam                 varchar(15),
    tipo_rodado             varchar(30),
    tipo_carroceria         varchar(30),
    capacidade              numeric(12,2),
    tara                    numeric(12,2),
    frete                   numeric(15,2),
    descricao               varchar(120),
    -- dados do proprietário
    proprietario_nome       varchar(120),
    proprietario_cpf_cnpj   varchar(18),
    proprietario_ie         varchar(14),
    proprietario_rntrc      varchar(10),
    proprietario_tipo       varchar(20),                            -- TAC · ETC · CTC · TAC-Agregado
    proprietario_uf         char(2),
    proprietario_cidade     varchar(60),
    proprietario_pais       varchar(40) DEFAULT 'BRASIL',
    proprietario_responsavel varchar(120),
    ativo                   boolean NOT NULL DEFAULT true,
    criado_em               timestamptz NOT NULL DEFAULT now(),
    atualizado_em           timestamptz
);
CREATE INDEX IF NOT EXISTS idx_veiculos_placa ON veiculos (placa);
CREATE INDEX IF NOT EXISTS idx_veiculos_tipo ON veiculos (tipo);
CREATE INDEX IF NOT EXISTS idx_veiculos_motorista_id ON veiculos (motorista_id);
CREATE INDEX IF NOT EXISTS idx_veiculos_transportadora_id ON veiculos (transportadora_id);
CREATE INDEX IF NOT EXISTS idx_veiculos_reboque_id ON veiculos (reboque_id);
CREATE INDEX IF NOT EXISTS idx_veiculos_semi_reboque_id ON veiculos (semi_reboque_id);
