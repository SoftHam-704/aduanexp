-- ============================================================================
-- AduanExp — processo_volumes (tenant). Espelha `volumetrans` da v1.
-- ----------------------------------------------------------------------------
-- Dados de VOLUME/CARGA do processo de exportação (qtd de volumes, espécie,
-- marca, numeração, pesos, valor da carga e frete) usados nos documentos de
-- transporte. Relação 1:1 com o processo (UNIQUE(processo_id)).
--
-- NÃO copiar o monólito da v1 — apenas reproduzir os campos necessários na
-- arquitetura limpa.
--
-- PRÉ-REQUISITOS:
--   db/fase1_nucleo.sql JÁ aplicado no tenant (cria `processos`, alvo da FK).
--
-- ISOLAMENTO: nada global criado aqui. processo_volumes é tabela do tenant;
--   a FK aponta para processos (mesmo tenant) — FK REAL OK.
--
-- HIGIENE: o índice da FK processo_id é coberto pelo UNIQUE(processo_id) —
--   NÃO criar índice redundante.
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/processo_volumes_tenant.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Este script NÃO faz "SET search_path". O search_path deve apontar p/ o schema
-- do tenant (+ public) ANTES do \i (ver cabeçalho).
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS processo_volumes (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    processo_id     uuid NOT NULL REFERENCES processos (id) ON DELETE CASCADE,
    quantidade      integer,          -- qtd total de volumes
    especie         varchar(35),      -- ex.: 'VOLUMES'
    marca           varchar(35),      -- ex.: 'DIVERSAS'
    numeracao       varchar(35),
    peso_liquido    numeric(15,4),
    peso_bruto      numeric(15,4),
    valor           numeric(15,2),    -- valor da carga
    frete           numeric(15,2),
    criado_em       timestamptz NOT NULL DEFAULT now(),
    atualizado_em   timestamptz,
    CONSTRAINT unq_processo_volumes_processo UNIQUE (processo_id)  -- 1:1 + cobre o índice da FK
);

COMMENT ON TABLE processo_volumes IS
  'Volume/carga do processo de exportacao (espelha volumetrans da v1): qtd de volumes, especie, marca, numeracao, pesos, valor da carga e frete. Relacao 1:1 com processos (UNIQUE processo_id).';

-- ============================================================================
-- FIM (tenant). Validar no DEV (softhamdev): tabela processo_volumes criada;
-- FK processo_id resolve em processos; UNIQUE(processo_id) garante 1:1.
-- ============================================================================
