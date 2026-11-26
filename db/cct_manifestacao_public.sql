-- ============================================================================
-- AduanExp — CCT / Manifestação de Dados de Embarque (MIC/DTA pré-ACD) — PUBLIC
-- 2026-11-26 · DBA
-- ----------------------------------------------------------------------------
-- Referência CENTRAL (SoftHam). O app só faz SELECT aqui; manutenção = migration.
--   1) public.tipos_embalagem — tabela oficial "Tipo de Embalagem" (CodigoTiposVolumes,
--      XSD TipoSimples: [0-9a-zA-Z]{1,2}). Seed: SÓ o código comprovado numa
--      manifestação real (99 = BULTOS, 24/11/2026). A tabela oficial completa deve
--      ser carregada depois por seed (Portal Único → Tabelas) — NÃO inventar códigos.
--   2) public.cct_rotas — dados de rota/local de saída do XML, FIXOS POR CORREDOR
--      (1:1 com public.corredores; só corredor rodoviário com MIC tem linha).
--      rotasPassagem (opcional no XSD) NÃO modelado: só corredor com país de
--      trânsito (Bioceânica) precisa — vira tabela filha quando ele operar.
--
-- Aditivo e idempotente (CREATE ... IF NOT EXISTS, INSERT ... ON CONFLICT DO NOTHING).
-- NÃO altera nenhum objeto existente. Rodar UMA vez no cluster (primário), ANTES do
-- db/cct_manifestacao_tenant.sql:
--   SET search_path TO public;  \i db/cct_manifestacao_public.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Tipo de embalagem (codigoTiposVolumes do XML)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tipos_embalagem (
    codigo     varchar(2)  PRIMARY KEY,
    descricao  varchar(60) NOT NULL,
    ativo      boolean     NOT NULL DEFAULT true,
    CONSTRAINT chk_tipos_embalagem_codigo CHECK (codigo ~ '^[0-9A-Za-z]{1,2}$')
);
COMMENT ON TABLE public.tipos_embalagem IS
  'Tabela oficial Siscomex "Tipo de Embalagem" (CCT codigoTiposVolumes, 1-2 alfanum). Referencia central, somente leitura p/ o app.';

INSERT INTO public.tipos_embalagem (codigo, descricao) VALUES
    ('99', 'BULTOS')            -- visto na manifestação real da fatura 86/2026 (Portal, 24/11/2026)
ON CONFLICT (codigo) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2) Rota do corredor (blocos infoGeral/localSaida, rota e carga/nomeAduanaDestino)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cct_rotas (
    corredor_codigo          varchar(20)  PRIMARY KEY REFERENCES public.corredores (codigo),
    -- infoGeral/localSaida (Brasil) — mesma URF/RA que config_due.urf_embarque/recinto_embarque
    urf_saida                char(7)      NOT NULL,   -- CodigoURF [0-9]{7} (Portal exibe sem o zero: 147800)
    ra_saida                 varchar(7)   NOT NULL,   -- CodigoRA [A-Za-z0-9]{7}
    -- rota (UN/LOCODE 5 = país ISO-2 + 3)
    cidade_partida           char(5)      NOT NULL,
    cidade_saida             char(5)      NOT NULL,
    cidade_entrada           char(5)      NOT NULL,
    aduana_entrada           varchar(7)   NOT NULL,   -- código da aduana do país vizinho
    lugar_operativo_entrada  varchar(7)   NOT NULL,
    cidade_destino           char(5)      NOT NULL,
    aduana_destino           varchar(7)   NOT NULL,   -- também vai em carga/codigoAduanaDestino
    lugar_operativo_destino  varchar(7)   NOT NULL,
    nome_aduana_destino      varchar(60)  NOT NULL,   -- carga/nomeAduanaDestino (obrigatório no XSD)
    tempo_percurso_h         smallint     NOT NULL,   -- Int_3
    descricao                varchar(500) NOT NULL,   -- descricaoRota
    ativo                    boolean      NOT NULL DEFAULT true,
    atualizado_em            timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT chk_cct_rotas_urf      CHECK (urf_saida ~ '^[0-9]{7}$'),
    CONSTRAINT chk_cct_rotas_ra       CHECK (ra_saida ~ '^[A-Za-z0-9]{7}$'),
    CONSTRAINT chk_cct_rotas_locode   CHECK (
            cidade_partida ~ '^[A-Z]{2}[A-Z2-9]{3}$' AND cidade_saida   ~ '^[A-Z]{2}[A-Z2-9]{3}$'
        AND cidade_entrada ~ '^[A-Z]{2}[A-Z2-9]{3}$' AND cidade_destino ~ '^[A-Z]{2}[A-Z2-9]{3}$'),
    CONSTRAINT chk_cct_rotas_aduanas  CHECK (
            aduana_entrada ~ '^[0-9A-Za-z]{1,7}$' AND lugar_operativo_entrada ~ '^[0-9A-Za-z]{1,7}$'
        AND aduana_destino ~ '^[0-9A-Za-z]{1,7}$' AND lugar_operativo_destino ~ '^[0-9A-Za-z]{1,7}$'),
    CONSTRAINT chk_cct_rotas_tempo    CHECK (tempo_percurso_h BETWEEN 1 AND 999)
);
COMMENT ON TABLE public.cct_rotas IS
  'Rota CCT por corredor (MIC/DTA pre-ACD): local de saida (URF+RA) e rota (UN/LOCODE, aduana/lugar operativo). Resolvida por MIC -> NF-e -> processos.corredor_codigo. Referencia central, somente leitura p/ o app.';
COMMENT ON COLUMN public.cct_rotas.urf_saida IS 'CodigoURF 7 digitos com zero a esquerda (0147800 = ALF Ponta Pora).';

-- Seed: corredor Ponta Porã ↔ Pedro Juan Caballero, conforme a manifestação real de
-- 24/11/2026 (fatura 86/2026). ⚠ A CONFERIR antes de produção, na aba "Dados da Rota de
-- Trânsito" da manifestação real: UN/LOCODE de Ponta Porã (BRPPA, do levantamento) e o
-- texto da descrição (provisório). Correção = nova migration com UPDATE explícito.
INSERT INTO public.cct_rotas (
    corredor_codigo, urf_saida, ra_saida,
    cidade_partida, cidade_saida, cidade_entrada, aduana_entrada, lugar_operativo_entrada,
    cidade_destino, aduana_destino, lugar_operativo_destino, nome_aduana_destino,
    tempo_percurso_h, descricao)
SELECT 'PP_PJC', '0147800', '1941902',
       'BRPPA', 'BRPPA', 'PYPJC', '010', 'ADM4686',
       'PYPJC', '010', 'ADM4686', 'PEDRO JUAN CABALLERO',
       24, 'PONTA PORA/MS (BRASIL) - PEDRO JUAN CABALLERO (PARAGUAI), FRONTEIRA SECA'
 WHERE EXISTS (SELECT 1 FROM public.corredores WHERE codigo = 'PP_PJC')
ON CONFLICT (corredor_codigo) DO NOTHING;

-- ============================================================================
-- Verificação:
--   SELECT * FROM public.tipos_embalagem;   -- 1 linha (99)
--   SELECT * FROM public.cct_rotas;         -- 1 linha (PP_PJC)
-- ============================================================================
