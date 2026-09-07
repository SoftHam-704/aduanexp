-- ============================================================================
-- Aduanexp — FASE 1b: TABELAS DE REFERÊNCIA FALTANTES em public (CFOP, CEST)
-- ----------------------------------------------------------------------------
-- Contexto: investigação no primário (2026-06-26) confirmou que public NÃO tem
--   cfop nem cest, embora o CLAUDE.md as cite como referência compartilhada.
--   itens_venda/notas_entrada_itens/vendas_locais_itens usam ncm/cfop/cest.
--
-- Convenção public: PK integer (serial) + código oficial como chave natural UNIQUE.
-- Idempotente (CREATE ... IF NOT EXISTS). RODA EM public (referência compartilhada).
--
-- ⚠️ ESCRITA NO PRIMÁRIO (node254556-...:12998). Aplicar SÓ após aprovação do dono.
--    NÃO rodar na réplica (read-only). Rodar uma vez (public é compartilhada).
--
-- COMO RODAR:
--   SET search_path TO public;
--   \i fase1b_referencias_public.sql
--
-- SEED: este script só CRIA as estruturas. O povoamento (CFOP oficial da tabela
--   da Receita; CEST conforme os NCM efetivamente trabalhados) é passo separado,
--   a definir a fonte com o dono.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- CFOP — Código Fiscal de Operações e Prestações (4 dígitos). Exportação usa
--   7xxx (ex.: 7501 export indireta fim específico). Chave natural = codigo.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cfop (
    id          serial PRIMARY KEY,
    codigo      varchar(4)  NOT NULL,            -- "7501", "1102", "5102"...
    descricao   text        NOT NULL,
    aplicacao   text,                            -- nota explicativa de uso
    ativo       boolean     NOT NULL DEFAULT true,
    CONSTRAINT unq_cfop_codigo UNIQUE (codigo)
);
CREATE INDEX IF NOT EXISTS idx_cfop_codigo ON public.cfop (codigo);

-- ---------------------------------------------------------------------------
-- CEST — Código Especificador da Substituição Tributária (7 dígitos, formato
--   SS.III.DD). Vincula-se a NCM. Chave natural = codigo.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cest (
    id            serial PRIMARY KEY,
    codigo        varchar(9)  NOT NULL,          -- "01.001.00" ou "0100100"
    ncm_referencia varchar(10),                  -- NCM(s) associados (texto da tabela oficial)
    descricao     text        NOT NULL,
    ativo         boolean     NOT NULL DEFAULT true,
    CONSTRAINT unq_cest_codigo UNIQUE (codigo)
);
CREATE INDEX IF NOT EXISTS idx_cest_codigo ON public.cest (codigo);

-- ============================================================================
-- FIM. Próximo: SEED de CFOP (foco nos 7xxx de exportação + os internos usados
--   na Venda Local) e de CEST (conforme NCM trabalhados). Fonte a confirmar.
-- alfandegas/rotas NÃO entram aqui — são Fase 2 (MIC), modeladas com o transporte.
-- ============================================================================
