-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- FACTURA PROFORMA · FASE A — schema (2026-08-08)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/proforma_fase1_tenant.sql
-- Idempotente. Base: docs/PROFORMA_ESTUDO.md e docs/PROFORMA_NCM_LEVANTAMENTO.md
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- 🔴 REGRA QUE GOVERNA ESTE SCHEMA — a proforma é AVULSA (dono, 08/08/2026).
-- Ela não vira processo, não gera NF-e, não movimenta estoque e não entra na prova de fim
-- específico. O isolamento é garantido por AUSÊNCIA: não existe aqui `produto_id`, não existe
-- `nota_entrada_item_id`, não existe `processo_id`. Sem essas colunas não há por onde vazar
-- para o fluxo de exportação — não depende de ninguém lembrar da regra.
--
-- Por isso as partes (importador, fabricante) são TEXTO com FK opcional só para preencher:
-- "produto não cadastrado" e "importador não cadastrado" são o caso NORMAL, não a exceção.
-- Mesmo padrão já usado no MIC, onde remetente/destinatário/consignatário são varchar.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS proformas (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Numeração na máscara 999/9999, a mesma definida para o memorando em 07/08/2026.
    numero          integer     NOT NULL,
    ano             integer     NOT NULL,
    referencia      varchar(12) NOT NULL,          -- "028/2026"
    data            date        NOT NULL DEFAULT CURRENT_DATE,

    -- ── Importador (a quem a proforma é dirigida) ───────────────────────────────────────
    -- FK OPCIONAL: serve para preencher a partir do cadastro; o que vale na impressão é o
    -- snapshot de texto, porque a proforma pode ser feita para quem ainda não é cliente.
    importador_id       uuid REFERENCES clientes (id),
    importador_nome     varchar(150),
    importador_doc      varchar(30),               -- RUC paraguaio, CNPJ, etc.
    importador_endereco varchar(250),

    -- ── Origem do orçamento (a chave da memória de NCM) ─────────────────────────────────
    -- O pedido chega do FABRICANTE (ex.: METALURGICA RAMASSOL, orçamento 554419). Texto, não
    -- FK: fabricante inédito não pode travar a emissão de uma proforma.
    fabricante_nome varchar(150),
    fabricante_doc  varchar(20),
    pedido_origem   varchar(30),                   -- nº do orçamento do fabricante

    -- ── Condições comerciais ────────────────────────────────────────────────────────────
    incoterm_id     integer REFERENCES public.incoterms (id),
    incoterm_sigla  varchar(10),                   -- snapshot ("FCA")
    forma_pagamento varchar(60),
    moeda_id        integer REFERENCES public.moedas (id),
    moeda_simbolo   varchar(10),

    -- ── Logística e totais (o orçamento do fabricante já traz volume e peso) ────────────
    volumes_qtd     numeric(15,4),
    volumes_especie varchar(40),                   -- "CX"
    peso_bruto      numeric(15,4),
    peso_liquido    numeric(15,4),
    transporte      varchar(40),                   -- "RODOVIARIO"
    porto_embarque  varchar(80),
    porto_destino   varchar(80),
    fronteira_cruze varchar(80),
    pais_origem     varchar(40),
    pais_destino    varchar(40),
    valor_frete     numeric(15,2),
    valor_total     numeric(15,2) NOT NULL DEFAULT 0,

    observacoes     text,
    status          varchar(10) NOT NULL DEFAULT 'RASCUNHO',
    ativo           boolean     NOT NULL DEFAULT true,
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz,

    CONSTRAINT chk_proforma_status CHECK (status IN ('RASCUNHO', 'EMITIDA', 'CANCELADA')),
    CONSTRAINT chk_proforma_numero CHECK (numero BETWEEN 1 AND 999),
    CONSTRAINT unq_proforma_numero_ano UNIQUE (numero, ano)
);

-- Itens: texto puro. NENHUMA FK para `produtos` — é o coração da regra do avulso.
CREATE TABLE IF NOT EXISTS proforma_itens (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    proforma_id    uuid NOT NULL REFERENCES proformas (id) ON DELETE CASCADE,
    sequencia      integer NOT NULL DEFAULT 1,
    codigo         varchar(40),                    -- código do fabricante ("1017808")
    descricao      varchar(250) NOT NULL,
    ncm            varchar(8),
    -- De onde veio o NCM. `SUGERIDO_IA` nunca vale como preenchido: a busca por semelhança foi
    -- medida errando (ver PROFORMA_NCM_LEVANTAMENTO.md §2), então só entra confirmada.
    ncm_origem     varchar(12),
    ncm_confirmado boolean NOT NULL DEFAULT false,
    quantidade     numeric(15,4) NOT NULL DEFAULT 0,
    valor_unitario numeric(15,6) NOT NULL DEFAULT 0,
    valor_total    numeric(15,2) NOT NULL DEFAULT 0,
    criado_em      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT chk_proforma_item_ncm_origem
        CHECK (ncm_origem IS NULL OR ncm_origem IN ('MEMORIA','HISTORICO','HISTORICO_D','DIGITADO','SUGERIDO_IA'))
);

-- Memória de NCM DO PRÓPRIO MÓDULO — a fonte nº 1 da cascata.
-- NÃO é cadastro de produto: sem preço, sem estoque, sem fornecedor, e não aparece em nenhuma
-- tela do fluxo de exportação. Responde a uma pergunta só: "que NCM este fabricante usou para
-- este código da última vez?". É o que permite a proforma funcionar sem depender de nada.
CREATE TABLE IF NOT EXISTS proforma_ncm_memoria (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    fabricante_key varchar(80) NOT NULL,           -- CNPJ só-dígitos, ou nome normalizado
    codigo_norm    varchar(40) NOT NULL,           -- código em maiúsculas, só alfanumérico
    ncm            varchar(8)  NOT NULL,
    descricao      varchar(250),
    usos           integer     NOT NULL DEFAULT 1,
    ultima_vez     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unq_proforma_memoria UNIQUE (fabricante_key, codigo_norm)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- ÍNDICES — FK sempre indexada (regra #3 da casa).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_proformas_importador ON proformas (importador_id);
CREATE INDEX IF NOT EXISTS idx_proformas_incoterm   ON proformas (incoterm_id);
CREATE INDEX IF NOT EXISTS idx_proformas_moeda      ON proformas (moeda_id);
CREATE INDEX IF NOT EXISTS idx_proformas_ano_numero ON proformas (ano DESC, numero DESC);
CREATE INDEX IF NOT EXISTS idx_proforma_itens_pf    ON proforma_itens (proforma_id);

-- Fonte 2 da cascata (D-P6): consulta ao histórico de entradas por código do fabricante.
-- SÓ LEITURA — o índice existe para essa consulta não varrer a tabela.
CREATE INDEX IF NOT EXISTS idx_nei_codigo_fornecedor ON notas_entrada_itens (codigo_fornecedor);

-- Conferência
SELECT 'proformas' t, count(*) FROM proformas
UNION ALL SELECT 'proforma_itens', count(*) FROM proforma_itens
UNION ALL SELECT 'proforma_ncm_memoria', count(*) FROM proforma_ncm_memoria;
