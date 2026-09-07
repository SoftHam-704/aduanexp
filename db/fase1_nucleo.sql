-- ============================================================================
-- Aduanexp (ex-MastersExport) — FASE 1: NÚCLEO DO PROCESSO DE EXPORTAÇÃO
-- ----------------------------------------------------------------------------
-- Schema NOVO, limpo. PT + snake_case + uuid PK (tenant) / integer (public).
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE ... IF NOT EXISTS) e seguro p/ re-execução.
--
-- Cobertura da Fase 1 (núcleo):
--   memorandos -> processos (base da NF-e de exportação) -> itens_processo
--   notas_entrada -> notas_entrada_itens
--   vendas_locais -> vendas_locais_itens          (mercado interno; alvo do 2o caminho)
--   consumo_entrada  (FK REAL por ITEM e QUANTIDADE, cobre EXPORT + INTERNO)
--   nfes_saida       (snapshot fiscal — EXCEÇÃO FISCAL, intocável)
--   faturas_agregadas
--   VIEW v_saldo_entrada  (3 destinos: exportado + vendido_interno + em_estoque)
--
-- FORA da Fase 1 (Fase 2): MIC, mic_veiculos, mic_motoristas, mic_nfes_saida,
--   CRT (placeholder 1:N MIC), veiculos/motoristas/transportadoras re-modelados.
--   Cadastros fornecedores/clientes detalhados ficam mínimos aqui (só o que o
--   núcleo referencia por FK); o resto vem na fase de cadastros.
--
-- EXCEÇÃO FISCAL (NÃO violar): nfes_saida.payload / chave_acesso / itens como
--   emitidos e notas_entrada.xml_conteudo são SNAPSHOT LEGAL. Nunca normalizar.
--
-- COMO RODAR POR TENANT (não há runner multi-schema automático):
--   \set tenant 'colorado'
--   SET search_path TO "colorado", public;   -- troque "colorado" por cada tenant
--   \i fase1_nucleo.sql
-- Rode primeiro num tenant de DEV; valide; só então propague a TODOS os schemas.
-- ============================================================================

-- EXTENSÕES: NÃO são criadas aqui (eram um defeito — criar com search_path no
--   tenant instalaria a extensão DENTRO do schema do tenant). São pré-requisito
--   ÚNICO em `public` (compartilhado por todos os tenants) — ver
--   `db/bootstrap_public_extensions.sql`. Notas:
--   • gen_random_uuid() é BUILT-IN do Postgres 13+ (pg_catalog) → pgcrypto NÃO é necessário.
--   • pg_trgm DEVE viver em `public` para que `gin_trgm_ops` resolva no search_path
--     de qualquer tenant (hoje, no legado, está em `colorado` — corrigir no bootstrap).

-- ----------------------------------------------------------------------------
-- IMPORTANTE: este script NÃO faz "SET search_path". O search_path deve estar
-- apontando para o schema do tenant ANTES do \i (ver cabeçalho). Assim o mesmo
-- arquivo cria o núcleo idêntico em cada tenant, sem hardcode de schema.
-- ----------------------------------------------------------------------------


-- ============================================================================
-- 1) CADASTROS MÍNIMOS referenciados pelo núcleo (versão enxuta — detalhe vem depois)
--    Mantidos com uuid PK p/ já casar com as FKs do núcleo. As tabelas de
--    referência (public.paises, public.moedas, public.incoterms, public.cidades,
--    public.ncm) NÃO são criadas aqui — vivem em public.
-- ============================================================================

-- Fornecedor: indústria brasileira que vende a mercadoria comprada no Brasil.
CREATE TABLE IF NOT EXISTS fornecedores (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cnpj            varchar(18),
    inscricao_estadual varchar(14),
    nome            varchar(120) NOT NULL,
    nome_fantasia   varchar(120),
    cidade_id       integer,          -- -> public.cidades.id (FK lógica; cross-schema)
    uf              char(2),
    email           varchar(120),
    telefone        varchar(25),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_fornecedores_cnpj ON fornecedores (cnpj);
CREATE INDEX IF NOT EXISTS idx_fornecedores_nome_trgm ON fornecedores USING gin (nome gin_trgm_ops);

-- Cliente estrangeiro (comprador da exportação).
CREATE TABLE IF NOT EXISTS clientes (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo            varchar(20) NOT NULL DEFAULT 'IMPORTADOR', -- EXPORTADOR/IMPORTADOR
    documento       varchar(30) NOT NULL,                      -- tax id / EIN
    razao_social    varchar(150) NOT NULL,
    pais_id         integer,          -- -> public.paises.id
    moeda_padrao_id integer,          -- -> public.moedas.id
    incoterm_padrao_id integer,       -- -> public.incoterms.id
    endereco        varchar(200),
    cidade          varchar(100),
    uf              varchar(20),
    email           varchar(150),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_clientes_documento ON clientes (documento);
CREATE INDEX IF NOT EXISTS idx_clientes_pais_id ON clientes (pais_id);
CREATE INDEX IF NOT EXISTS idx_clientes_razao_trgm ON clientes USING gin (razao_social gin_trgm_ops);

-- Cliente local (lojista do mercado interno — alvo da Venda Local).
CREATE TABLE IF NOT EXISTS clientes_locais (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cpf_cnpj        varchar(18),
    inscricao_estadual varchar(14),
    nome            varchar(120) NOT NULL,
    nome_fantasia   varchar(60),
    cidade_id       integer,          -- -> public.cidades.id
    uf              char(2),
    email           varchar(120),
    telefone        varchar(25),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_clientes_locais_doc ON clientes_locais (cpf_cnpj);

-- Produto. MANTÉM preço/margem de venda (a Venda Local usa como base). Sem PDV/kardex.
CREATE TABLE IF NOT EXISTS produtos (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fornecedor_id   uuid NOT NULL REFERENCES fornecedores (id),
    codigo_fabrica  varchar(20),
    codigo_barras   varchar(20),
    nome            varchar(120) NOT NULL,
    marca           varchar(25),
    ncm             char(8),
    cest            varchar(10),
    unidade         varchar(6),
    peso_bruto      numeric(15,4),
    peso_liquido    numeric(15,4),
    -- preço/margem de venda interna (NÃO são zumbis — Venda Local usa):
    preco_venda     numeric(15,4),
    preco_venda2    numeric(15,4),
    margem          numeric(9,4),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz,
    CONSTRAINT unq_produto_cod_forn UNIQUE (codigo_fabrica, fornecedor_id)
);
CREATE INDEX IF NOT EXISTS idx_produtos_fornecedor_id ON produtos (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_fabrica ON produtos (codigo_fabrica);
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_barras ON produtos (codigo_barras);

-- Transportadora (mínima; re-modelagem completa fica p/ Fase 2 junto do MIC).
CREATE TABLE IF NOT EXISTS transportadoras (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cnpj            varchar(18),
    nome            varchar(120) NOT NULL,
    rntrc           varchar(20),
    uf              char(2),
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transportadoras_cnpj ON transportadoras (cnpj);


-- ============================================================================
-- 2) MEMORANDO -> PROCESSO (base da NF-e de exportação) -> ITENS_PROCESSO  (FKs REAIS)
-- ============================================================================

-- Cabeçalho do processo, amarrado a um FORNECEDOR. Ref. "8204/2026".
CREATE TABLE IF NOT EXISTS memorandos (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    numero          integer NOT NULL,
    ano             integer NOT NULL,
    referencia      varchar(15) NOT NULL,       -- derivável de numero/ano; mantida p/ exibição/busca
    data            date NOT NULL,
    fornecedor_id   uuid NOT NULL REFERENCES fornecedores (id),
    status          char(1) NOT NULL DEFAULT 'A',  -- A=Ativo, I=Inativo
    funcionario_id  uuid,                       -- -> usuarios.id (fase de cadastros)
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz,
    CONSTRAINT unq_memorando_numero_ano UNIQUE (numero, ano)   -- chave real (referencia é derivada)
);
CREATE INDEX IF NOT EXISTS idx_memorandos_fornecedor_id ON memorandos (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_memorandos_criado_em ON memorandos (criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_memorandos_referencia ON memorandos (referencia);

-- Fatura agregada (consolidação de faturas do processo). Era man_numfatagr (string solta).
CREATE TABLE IF NOT EXISTS faturas_agregadas (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    numero          varchar(30) NOT NULL,
    data            date,
    moeda_id        integer,          -- -> public.moedas.id
    valor_total     numeric(15,2),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unq_fatura_agregada_numero UNIQUE (numero)
);

-- PROCESSO = base da NF-e de exportação. memorando_id é FK REAL (era man_memorando string).
CREATE TABLE IF NOT EXISTS processos (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    memorando_id      uuid NOT NULL REFERENCES memorandos (id) ON DELETE RESTRICT, -- ★ FK real (era string)
    numero            integer,                 -- nº sequencial do processo (era man_lancamento)
    data              date NOT NULL,
    status            char(1) NOT NULL DEFAULT 'A',
    cliente_id        uuid NOT NULL REFERENCES clientes (id),
    transportadora_id uuid REFERENCES transportadoras (id),
    vendedor_id       uuid,                    -- -> usuarios.id (fase de cadastros)
    moeda_id          integer,                 -- -> public.moedas.id
    incoterm_id       integer,                 -- -> public.incoterms.id
    fatura_agregada_id uuid REFERENCES faturas_agregadas (id), -- ★ era man_numfatagr string
    registro_exportacao varchar(60),
    declaracao_despacho varchar(60),
    chave_due         varchar(44),
    observacoes       text,
    -- TOTAIS materializados (recalculáveis de itens_processo — reconciliação documentada):
    total_produtos    numeric(15,2) NOT NULL DEFAULT 0,
    total_nota        numeric(15,2) NOT NULL DEFAULT 0,
    valor_desconto    numeric(15,2) NOT NULL DEFAULT 0,
    ativo             boolean NOT NULL DEFAULT true,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    atualizado_em     timestamptz
);
CREATE INDEX IF NOT EXISTS idx_processos_memorando_id ON processos (memorando_id);
CREATE INDEX IF NOT EXISTS idx_processos_cliente_id ON processos (cliente_id);
CREATE INDEX IF NOT EXISTS idx_processos_transportadora_id ON processos (transportadora_id);
CREATE INDEX IF NOT EXISTS idx_processos_fatura_agregada_id ON processos (fatura_agregada_id);
CREATE INDEX IF NOT EXISTS idx_processos_data ON processos (data DESC);
CREATE INDEX IF NOT EXISTS idx_processos_status ON processos (status);
CREATE INDEX IF NOT EXISTS idx_processos_criado_em ON processos (criado_em DESC);
-- D-03/A-04 (war game 2026-08-01): numero = nº da NF-e; sem UNIQUE, dois processos concorrentes
-- podiam nascer com o mesmo número (numeração fiscal duplicada). Tenant novo já nasce protegido.
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero ON processos (numero);
-- A-04 residual: o nº transmitido à SEFAZ é `numero_nota || numero` (processos.controller.ts:695).
-- numero_nota sobrepõe numero, então precisa da mesma unicidade. Parcial porque é opcional.
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero_nota
  ON processos (numero_nota) WHERE numero_nota IS NOT NULL;

-- Itens do processo (base dos itens da NF-e de exportação).
CREATE TABLE IF NOT EXISTS itens_processo (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    processo_id    uuid NOT NULL REFERENCES processos (id) ON DELETE CASCADE,
    produto_id      uuid REFERENCES produtos (id),
    sequencia       integer NOT NULL,
    codigo_fabrica  varchar(20) NOT NULL,
    descricao       varchar(120),
    ncm             char(8),
    quantidade      numeric(15,4) NOT NULL,
    unidade         varchar(6),
    valor_unitario  numeric(15,6) NOT NULL,
    valor_total     numeric(15,2) NOT NULL,
    registro_exportacao varchar(20),
    peso_bruto      numeric(15,4),
    peso_liquido    numeric(15,4)
);
CREATE INDEX IF NOT EXISTS idx_itens_processo_processo_id ON itens_processo (processo_id);
CREATE INDEX IF NOT EXISTS idx_itens_processo_produto_id ON itens_processo (produto_id);
CREATE INDEX IF NOT EXISTS idx_itens_processo_ncm ON itens_processo (ncm);


-- ============================================================================
-- 3) NOTAS DE ENTRADA (compras de NF-e do fabricante no Brasil) + ITENS
-- ============================================================================

CREATE TABLE IF NOT EXISTS notas_entrada (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chave           char(44) NOT NULL,         -- chave NF-e: exatamente 44
    numero          varchar(20) NOT NULL,
    serie           varchar(5),
    fornecedor_id   uuid NOT NULL REFERENCES fornecedores (id),
    data_emissao    date,
    data_entrada    date DEFAULT now(),
    valor_total     numeric(12,2),
    valor_produtos  numeric(12,2),
    bc_icms         numeric(12,2),
    valor_icms      numeric(12,2),
    valor_ipi       numeric(12,2),
    modalidade_frete char(1),
    natureza        varchar(150),
    xml_conteudo    text,                       -- ★ XML completo da NF-e de entrada — SNAPSHOT LEGAL
    ativo           boolean NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unq_notas_entrada_chave UNIQUE (chave)  -- dedup da NF-e de entrada por chave
);
CREATE INDEX IF NOT EXISTS idx_notas_entrada_fornecedor_id ON notas_entrada (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_notas_entrada_data_emissao ON notas_entrada (data_emissao DESC);

CREATE TABLE IF NOT EXISTS notas_entrada_itens (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nota_entrada_id uuid NOT NULL REFERENCES notas_entrada (id) ON DELETE CASCADE,
    produto_id      uuid REFERENCES produtos (id),
    numero_item     integer,
    codigo_fornecedor varchar(60),
    descricao       varchar(150),               -- como na NF-e de entrada (snapshot)
    ncm             char(8),
    cfop            varchar(5),
    unidade         varchar(6),
    quantidade      numeric(15,4) NOT NULL,      -- ★ NUMERIC (era double): base do saldo
    valor_unitario  numeric(12,4),
    valor_total     numeric(12,2),
    bc_icms         numeric(12,2),
    valor_icms      numeric(12,2),
    valor_ipi       numeric(12,2),
    -- ★ SALDO materializado POR DESTINO (default 0; reconciliado por rotina — VIEW é a verdade):
    quantidade_exportada       numeric(15,4) NOT NULL DEFAULT 0,
    quantidade_vendida_interna numeric(15,4) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_nota_id ON notas_entrada_itens (nota_entrada_id);
CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_produto_id ON notas_entrada_itens (produto_id);
CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_ncm ON notas_entrada_itens (ncm);


-- ============================================================================
-- 4) VENDA LOCAL (mercado interno) — 2o caminho de baixa da nota de entrada
--    Saldo não-exportado é vendido a lojistas (NF-e doméstica). uuid PK.
-- ============================================================================

CREATE TABLE IF NOT EXISTS vendas_locais (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id      uuid REFERENCES clientes_locais (id),
    data            date DEFAULT now(),
    percentual_acrescimo numeric(6,2) NOT NULL DEFAULT 0,  -- acréscimo s/ valor base (exportação)
    subtotal        numeric(15,2) NOT NULL DEFAULT 0,
    total           numeric(15,2) NOT NULL DEFAULT 0,
    observacoes     text,
    status          varchar(16) NOT NULL DEFAULT 'ABERTA',  -- ABERTA | FATURADA | CANCELADA
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_cliente_id ON vendas_locais (cliente_id);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_data ON vendas_locais (data DESC);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_status ON vendas_locais (status);

CREATE TABLE IF NOT EXISTS vendas_locais_itens (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venda_id        uuid NOT NULL REFERENCES vendas_locais (id) ON DELETE CASCADE,
    produto_id      uuid REFERENCES produtos (id),
    codigo_fabrica  varchar(20),
    descricao       varchar(120),
    ncm             char(8),
    unidade         varchar(6),
    cfop            varchar(4),
    quantidade      numeric(15,4) NOT NULL,
    valor_base      numeric(15,4),               -- valor base (referência exportação)
    valor_unitario  numeric(15,4),               -- = base * (1 + % acréscimo)
    valor_total     numeric(15,2)
);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_itens_processo_id ON vendas_locais_itens (venda_id);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_itens_produto_id ON vendas_locais_itens (produto_id);


-- ============================================================================
-- 5) ★ CONSUMO_ENTRADA — reconciliação POR ITEM/QUANTIDADE, 2 caminhos de baixa
--    Substitui o vínculo-por-string do legado (manifesto_itens.ite_nferef /
--    itens_nfe_vinculos.det_nferef). origem distingue EXPORT x INTERNO.
--    CHECK garante exatamente UM alvo coerente com a origem.
-- ============================================================================

CREATE TABLE IF NOT EXISTS consumo_entrada (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    origem               varchar(8) NOT NULL,    -- 'EXPORT' | 'INTERNO'
    nota_entrada_item_id uuid NOT NULL REFERENCES notas_entrada_itens (id) ON DELETE RESTRICT,
    item_processo_id     uuid REFERENCES itens_processo (id) ON DELETE CASCADE,      -- origem EXPORT
    item_venda_local_id  uuid REFERENCES vendas_locais_itens (id) ON DELETE CASCADE, -- origem INTERNO
    quantidade           numeric(15,4) NOT NULL,
    registro_exportacao  varchar(20),            -- só faz sentido em EXPORT
    criado_em            timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_consumo_origem CHECK (
        (origem = 'EXPORT'  AND item_processo_id IS NOT NULL AND item_venda_local_id IS NULL)
     OR (origem = 'INTERNO' AND item_venda_local_id IS NOT NULL AND item_processo_id IS NULL)
    ),
    CONSTRAINT chk_consumo_qtd_pos CHECK (quantidade > 0)
);
-- idempotência do vínculo: mesma entrada não some duas vezes no mesmo item de venda.
-- (índices únicos PARCIAIS porque o alvo é NULL conforme a origem)
CREATE UNIQUE INDEX IF NOT EXISTS unq_consumo_entrada_export
    ON consumo_entrada (nota_entrada_item_id, item_processo_id)
    WHERE origem = 'EXPORT';
CREATE UNIQUE INDEX IF NOT EXISTS unq_consumo_entrada_interno
    ON consumo_entrada (nota_entrada_item_id, item_venda_local_id)
    WHERE origem = 'INTERNO';
CREATE INDEX IF NOT EXISTS idx_consumo_entrada_nota_item ON consumo_entrada (nota_entrada_item_id);
CREATE INDEX IF NOT EXISTS idx_consumo_entrada_item_processo ON consumo_entrada (item_processo_id);
CREATE INDEX IF NOT EXISTS idx_consumo_entrada_item_local ON consumo_entrada (item_venda_local_id);


-- ============================================================================
-- 6) NF-e DE SAÍDA (exportação) — EXCEÇÃO FISCAL (snapshot legal, intocável)
--    Era outbound_invoices. payload/chave_acesso/itens emitidos NUNCA normalizar.
-- ============================================================================

CREATE TABLE IF NOT EXISTS nfes_saida (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    processo_id    uuid REFERENCES processos (id),            -- venda de exportação
    venda_local_id  uuid REFERENCES vendas_locais (id),         -- quando tipo=LOCAL
    tipo            varchar(12) NOT NULL DEFAULT 'EXPORTACAO',   -- EXPORTACAO | LOCAL
    status          varchar(40) NOT NULL DEFAULT 'PENDING_ACBR',
    acbr_id         varchar(255),
    acbr_status     varchar(50),
    acbr_environment varchar(20),
    xml_url         varchar(500),
    pdf_url         varchar(500),
    chave_acesso    char(44),                  -- ★ SNAPSHOT LEGAL — NUNCA normalizar
    numero          integer,                   -- nº da NF-e autorizada
    motivo_rejeicao text,
    payload         jsonb,                     -- ★ SNAPSHOT LEGAL (infNFe emitido) — NUNCA tocar
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz,
    CONSTRAINT chk_nfes_saida_origem CHECK (
        (tipo = 'EXPORTACAO' AND processo_id IS NOT NULL)
     OR (tipo = 'LOCAL'      AND venda_local_id IS NOT NULL)
    )
);
-- job de sync varre só as pendentes -> índice PARCIAL (poucas linhas).
CREATE INDEX IF NOT EXISTS idx_nfes_saida_status_pending
    ON nfes_saida (status) WHERE status = 'PENDING_ACBR';
CREATE INDEX IF NOT EXISTS idx_nfes_saida_acbr_id ON nfes_saida (acbr_id);
CREATE INDEX IF NOT EXISTS idx_nfes_saida_processo_id ON nfes_saida (processo_id);
CREATE INDEX IF NOT EXISTS idx_nfes_saida_venda_local_id ON nfes_saida (venda_local_id);
CREATE INDEX IF NOT EXISTS idx_nfes_saida_chave_acesso ON nfes_saida (chave_acesso);
CREATE INDEX IF NOT EXISTS idx_nfes_saida_criado_em ON nfes_saida (criado_em DESC);


-- ============================================================================
-- 7) VIEW v_saldo_entrada — 3 DESTINOS: exportado + vendido_interno + em_estoque
--    Fonte de verdade do saldo (kg/un) por item de nota de entrada.
--    comprado = exportado + vendido_interno + em_estoque
-- ============================================================================

CREATE OR REPLACE VIEW v_saldo_entrada AS
SELECT
    nei.id              AS nota_entrada_item_id,
    nei.nota_entrada_id,
    nei.produto_id,
    nei.ncm,
    nei.quantidade      AS qtd_comprada,
    COALESCE(SUM(ce.quantidade) FILTER (WHERE ce.origem = 'EXPORT'),  0) AS qtd_exportada,
    COALESCE(SUM(ce.quantidade) FILTER (WHERE ce.origem = 'INTERNO'), 0) AS qtd_vendida_interna,
    nei.quantidade - COALESCE(SUM(ce.quantidade), 0)                     AS qtd_em_estoque
FROM notas_entrada_itens nei
LEFT JOIN consumo_entrada ce ON ce.nota_entrada_item_id = nei.id
GROUP BY nei.id, nei.nota_entrada_id, nei.produto_id, nei.ncm, nei.quantidade;

COMMENT ON VIEW v_saldo_entrada IS
  'Saldo por item de nota de entrada (3 destinos): comprado = exportado + vendido_interno + em_estoque. Fonte de verdade; colunas materializadas em notas_entrada_itens sao reconciliadas a partir daqui.';

-- ============================================================================
-- FIM DA FASE 1. Validar num tenant de DEV (contagens, somatorios por processo,
-- saldo entrada x saida) ANTES de propagar a todos os schemas de tenant.
-- Fase 2: MIC (+ veiculos/motoristas/N:N), CRT (1:N MIC), re-modelagem de
-- transportadoras/veiculos, cadastros completos, financeiro.
-- ============================================================================
