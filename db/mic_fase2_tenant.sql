-- ============================================================================
-- AduanExp — FASE 2 (TRANSPORTE): MIC (Manifesto Internacional de Cargas)
-- ----------------------------------------------------------------------------
-- Modelagem limpa do legado MIC (BASEEXP_COLORADO.FDB) — ver docs/LEGADO_MIC.md.
-- MIC = manifesto de transporte rodoviário internacional (Mercosul). Agrupa 1+
--   NF-es de exportação autorizadas (N:N) e vincula-se a 1 CRT (N MICs : 1 CRT).
--
-- Roda POR TENANT (cria objetos SOMENTE no schema do tenant, nada em public):
--   SET search_path TO "<tenant>", public;
--   \i db/mic_fase2_tenant.sql
--
-- Idempotente: CREATE TABLE/INDEX ... IF NOT EXISTS (re-rodar é seguro).
--
-- CONVENÇÕES (CLAUDE.md + padrão dos cadastros existentes):
--   * FK SEMPRE indexada.
--   * numeric p/ dinheiro/peso (NUNCA double).
--   * timestamptz p/ datas de auditoria.
--   * Referências a tabelas GLOBAIS em public (moedas/cidades/paises) são gravadas
--     como COLUNA integer "<x>_id  -- -> public.<x>.id" SEM FK cruzada, exatamente
--     como já fazem cadastros/transportadoras (cidade_id), cadastros/clientes
--     (pais_id/moeda_padrao_id) e exportacao_fase1_processos (pais_destino_id).
--     Motivo: tenant NÃO cria FK hard apontando p/ public (isolamento de schema;
--     public é referência compartilhada SELECT-only). A integridade da referência
--     é garantida em app/seed, não por FK cruzada.
--
-- TABELAS DE REFERÊNCIA AUSENTES (não existem no banco hoje) → coluna simples:
--   * alfandegas / postos de fronteira  → alfandega_origem / alfandega_destino
--     gravados como VARCHAR (snapshot do nome impresso no MIC). Quando a Fase 2
--     criar public.alfandegas, dá p/ adicionar *_id integer ao lado (sem quebrar).
--   * rotas → rota_id integer NULL (-- -> futura rotas.id) SEM FK; tabela rotas
--     ainda não existe (ver nota em fase1b_referencias_public.sql).
--
-- CRT: o CRT ainda NÃO foi modelado nesta fase. Gravamos:
--   * crt_numero / conhecimento (VARCHAR) = snapshot impresso (legado MIC_CRTNUM /
--     MIC_CONHECIMENTO) — sempre úteis p/ o documento.
--   * crt_id uuid NULL, SEM FK (soft link). Quando a tabela `crt` existir, basta
--     adicionar a FK + índice numa migration incremental (a coluna já está pronta).
--   Decisão: coluna soft agora > bloquear a migration do MIC esperando o CRT.
--
-- SNAPSHOT vs FK: para partes/veículos/motoristas guardamos FK ao cadastro
--   (rastreio) + colunas snapshot (placa/marca/ano/nome/documento) com o que foi
--   IMPRESSO no MIC — o documento de transporte deve ser preservado como emitido.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) MIC — cabeçalho do manifesto
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mic (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    numero              varchar(15) NOT NULL,                 -- nº do MIC (legado MIC_NUMERO)
    data                date,                                 -- legado MIC_DATA
    data_retorno        date,                                 -- legado MIC_DATARETORNO

    -- locais (texto, legado MIC_LOCORIGEM / MIC_LOCDESTINO)
    local_origem        varchar(60),
    local_destino       varchar(60),

    -- partes vinculadas a cadastro (FK + snapshot textual)
    transportadora_id   uuid REFERENCES transportadoras (id), -- legado MIC_CODTRANSP
    cliente_id          uuid REFERENCES clientes (id),        -- legado MIC_CODCLI

    -- referências GLOBAIS (public) — coluna integer SEM FK cruzada (ver header)
    moeda_id            integer,                              -- -> public.moedas.id (legado MIC_MOEDA)
    cidade_destino_id   integer,                              -- -> public.cidades.id (legado MIC_CODCIDDEST)

    -- origem da mercadoria (ex.: BRASILEIRA) — legado MIC_ORIGEMMERC
    origem_mercadoria   varchar(40),

    -- valores (numeric SEMPRE) — legado MIC_VALOR / MIC_FRETE / MIC_SEGURO
    valor               numeric(15,2),
    frete               numeric(15,2),
    seguro              numeric(15,2),

    -- volumes / pesos — legado MIC_TIPOVOLUMES / MIC_VOLUMES / MIC_MARCAVOLUMES / MIC_PESO / MIC_PESOLIQ
    tipo_volumes        varchar(80),
    qtd_volumes         integer,
    marca_volumes       varchar(400),
    peso_bruto          numeric(15,4),
    peso_liquido        numeric(15,4),

    -- partes (snapshot impresso) — legado MIC_REMETENTE / MIC_DESTINATARIO / MIC_CONSIG
    remetente           varchar(120),
    destinatario        varchar(120),
    consignatario       varchar(120),

    -- transporte — legado MIC_CAPACIDADE / MIC_DOCTRANSP / MIC_TRANADUANEIRO
    capacidade          varchar(20),
    doc_transporte      varchar(120),
    transito_aduaneiro  boolean NOT NULL DEFAULT false,

    -- vínculo CRT (soft, snapshot) — legado MIC_CRTNUM / MIC_CONHECIMENTO
    crt_numero          varchar(15),
    conhecimento        varchar(15),
    crt_id              uuid,                                 -- soft link; FK quando a tabela `crt` existir

    -- documentos comerciais — legado MIC_FATCOM / MIC_RE
    fatura_comercial    varchar(40),
    registro_exportacao varchar(20),

    -- alfândegas (tabela ainda não existe → snapshot texto) — legado MIC_CODALFAORI / MIC_CODALFADES
    alfandega_origem    varchar(120),
    alfandega_destino   varchar(120),

    -- rota (tabela `rotas` ainda não existe → coluna soft) — legado MIC_IDROTA
    rota_id             integer,                              -- -> futura rotas.id (sem FK hoje)

    observacoes         text,
    ativo               boolean NOT NULL DEFAULT true,
    criado_em           timestamptz NOT NULL DEFAULT now(),
    atualizado_em       timestamptz NOT NULL DEFAULT now()
);

-- FKs reais → índice obrigatório
CREATE INDEX IF NOT EXISTS idx_mic_transportadora_id ON mic (transportadora_id);
CREATE INDEX IF NOT EXISTS idx_mic_cliente_id        ON mic (cliente_id);
-- consultas usuais
CREATE INDEX IF NOT EXISTS idx_mic_numero            ON mic (numero);
CREATE INDEX IF NOT EXISTS idx_mic_data              ON mic (data DESC);
CREATE INDEX IF NOT EXISTS idx_mic_crt_id            ON mic (crt_id);

-- ---------------------------------------------------------------------------
-- 2) MIC_VEICULOS — 1 MIC : N veículos por papel (cavalo/reboque/semi/substituto)
--    Legado: 4 colunas de placa (CAV/REB/SEMI/SUBST) + ano/marca texto → linhas.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mic_veiculos (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mic_id      uuid NOT NULL REFERENCES mic (id) ON DELETE CASCADE,
    papel       varchar(12) NOT NULL
                CHECK (papel IN ('cavalo','reboque','semi','substituto')),
    veiculo_id  uuid REFERENCES veiculos (id),                -- FK cadastro (nullable)
    -- snapshot do que foi IMPRESSO no MIC
    placa       varchar(8),
    marca       varchar(40),
    ano         varchar(30)                                   -- legado MIC_ANOVEI (texto)
);
CREATE INDEX IF NOT EXISTS idx_mic_veiculos_mic_id     ON mic_veiculos (mic_id);
CREATE INDEX IF NOT EXISTS idx_mic_veiculos_veiculo_id ON mic_veiculos (veiculo_id);

-- ---------------------------------------------------------------------------
-- 3) MIC_MOTORISTAS — 1 MIC : N motoristas por papel (titular / en_lastre)
--    Legado: MIC_FUNCIONARIO (titular, FK) + MIC_MOTORISTAVOLTA (en lastre, texto).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mic_motoristas (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mic_id       uuid NOT NULL REFERENCES mic (id) ON DELETE CASCADE,
    papel        varchar(10) NOT NULL
                 CHECK (papel IN ('titular','en_lastre')),
    motorista_id uuid REFERENCES motoristas (id),             -- FK cadastro (nullable)
    -- snapshot impresso
    nome         varchar(120),
    documento    varchar(25)
);
CREATE INDEX IF NOT EXISTS idx_mic_motoristas_mic_id       ON mic_motoristas (mic_id);
CREATE INDEX IF NOT EXISTS idx_mic_motoristas_motorista_id ON mic_motoristas (motorista_id);

-- ---------------------------------------------------------------------------
-- 4) MIC_NFES_SAIDA — N:N MIC <-> NF-es de exportação autorizadas
--    1 MIC agrupa 1+ NF-es. ⚠️ CORRIGIDO 2026-08-01 (ofício do dono): 1 NF-e NÃO pode
--    constar em manifestos distintos. MIC = 1 CAMINHÃO, e a nota acompanha fisicamente a
--    carga — não existe meia nota viajando em outro veículo. Se a carga não couber inteira,
--    o exportador AJUSTA OS ITENS DO PROCESSO e exporta o que cabe; o resto fica em estoque
--    para o próximo processo (é a razão de ser da equação comprado = exportado +
--    vendido_interno + em_estoque). Por isso o UNIQUE em nfe_saida_id está CORRETO.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mic_nfes_saida (
    mic_id       uuid NOT NULL REFERENCES mic (id)        ON DELETE CASCADE,
    nfe_saida_id uuid NOT NULL REFERENCES nfes_saida (id) ON DELETE CASCADE,
    PRIMARY KEY (mic_id, nfe_saida_id)
);
-- PK já indexa (mic_id, nfe_saida_id); falta o índice do 2º lado da N:N.
CREATE INDEX IF NOT EXISTS idx_mic_nfes_saida_mic_id       ON mic_nfes_saida (mic_id);
CREATE INDEX IF NOT EXISTS idx_mic_nfes_saida_nfe_saida_id ON mic_nfes_saida (nfe_saida_id);

-- ============================================================================
-- NUMERAÇÃO DO MIC: NÃO criamos sequence global aqui (objeto global não mora em
--   schema de tenant). O nº do MIC vem do app/regra fiscal (como a NF-e). Se uma
--   sequência por tenant for desejada no futuro, criar dentro do schema do tenant
--   numa migration própria (ex.: CREATE SEQUENCE IF NOT EXISTS seq_mic_numero;).
--
-- PRÓXIMOS PASSOS (Fase 2): modelar `crt` (→ FK mic.crt_id), `public.alfandegas`
--   (→ *_id ao lado dos snapshots) e `rotas` (→ FK mic.rota_id); Fatura Agregada.
-- ============================================================================
