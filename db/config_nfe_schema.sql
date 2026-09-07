-- ============================================================================
-- Aduanexp — PADRÕES FISCAIS DA NF-e (modelo 55) de EXPORTAÇÃO (por TENANT).
-- ----------------------------------------------------------------------------
-- Singleton (1 linha por tenant) com os DEFAULTS fiscais que a emissão da NF-e
-- de exportação usa para pré-preencher itens/cabeçalho. Roda DENTRO do schema
-- do tenant. Idempotente (CREATE/ALTER/INSERT ... IF NOT EXISTS / WHERE NOT EXISTS).
--
-- DECISÃO (tabela nova vs colunas em config_emitente):
--   -> TABELA NOVA `config_nfe`. Motivo: são padrões ESPECÍFICOS do documento
--      NF-e modelo 55 (CFOP/CST/CSOSN/IPI/PIS/COFINS/origem/info compl.), coesos
--      entre si e distintos da IDENTIDADE/ENDEREÇO/AMBIENTE do emitente. Separar
--      mantém cada singleton focado (separation of concerns) e escala: se MIC/CRT
--      precisarem de padrões próprios amanhã, viram config_mic/config_crt sem
--      inchar config_emitente. Mantém a higiene de schema (regra #2/#3).
--
-- NÃO DUPLICA (vivem em outras tabelas, NÃO repetir aqui):
--   • série / próximo número  -> numeracao_fiscal (NFE_EXPORT)
--   • ambiente (tpAmb)        -> config_emitente.ambiente
--
-- REGRA FISCAL (CLAUDE.md + skill nfe-routines): exportação é imune/sem imposto;
--   os códigos ficam no CFOP. Defaults típicos de export: CFOP 7501 (export
--   indireta), CST ICMS 41, CSOSN 300, PIS 07, COFINS 07, IPI 54, Origem 0.
--   `detExport` é POR ITEM (não é default global) -> NÃO entra aqui.
--   Snapshot da NF-e emitida (nfes_saida.payload/chave) NUNCA é normalizado a partir
--   destes padrões: aqui são só DEFAULTS de preenchimento, não a verdade da nota.
--
-- ISOLAMENTO: nada global é criado. `config_nfe` é por-tenant. Nenhuma FK externa
--   necessária (são apenas códigos fiscais texto).
--
-- PRÉ-REQUISITO: db/config_emitente_schema.sql já aplicado no tenant (ordem lógica;
--   tecnicamente independente, mas a tela trata as duas configs juntas).
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/config_nfe_schema.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- config_nfe — SINGLETON (1 linha por tenant): padrões fiscais da NF-e export.
--   Tipos: varchar curtos p/ CFOP(4)/CST(2)/CSOSN(3); char(1) p/ origem; text p/
--   info complementar. NUNCA double (não há valores monetários aqui — só códigos).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_nfe (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton                   boolean NOT NULL DEFAULT true,  -- trava de 1 linha (índice único parcial abaixo)

    -- ── CFOP padrão de exportação ──
    cfop_export_padrao          varchar(4),                     -- ex.: '7501' (export indireta); ou 7101/7102

    -- ── CST/CSOSN padrão (exportação é imune; código carrega a desoneração) ──
    cst_icms_padrao             varchar(2),                     -- ex.: '41' (não tributada) — regime normal (CRT 3)
    csosn_padrao                varchar(3),                     -- ex.: '300' (imune) — Simples Nacional (CRT 1/2)
    cst_pis_padrao              varchar(2),                     -- ex.: '07' (operação isenta)
    cst_cofins_padrao           varchar(2),                     -- ex.: '07' (operação isenta)
    cst_ipi_padrao              varchar(2),                     -- ex.: '54' (imune)
    origem_padrao               char(1),                        -- ex.: '0' (nacional) — dígito de origem da mercadoria

    -- ── Informações complementares fixas da nota (texto livre p/ o campo infCpl) ──
    informacoes_complementares  text,

    ativo                       boolean NOT NULL DEFAULT true,
    criado_em                   timestamptz NOT NULL DEFAULT now(),
    atualizado_em               timestamptz,

    -- CHECKs frouxos: campos opcionais (NULL ok); quando preenchidos, comprimento coerente.
    CONSTRAINT chk_config_nfe_cfop   CHECK (cfop_export_padrao IS NULL OR cfop_export_padrao ~ '^[0-9]{4}$'),
    CONSTRAINT chk_config_nfe_origem CHECK (origem_padrao IS NULL OR origem_padrao ~ '^[0-8]$')
);

-- TRAVA DE SINGLETON: no máximo 1 linha por schema de tenant (índice único parcial).
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_nfe_singleton
    ON config_nfe ((singleton)) WHERE singleton = true;

-- Idempotência forward-compatible (re-execução de versões antigas).
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS cfop_export_padrao         varchar(4);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS cst_icms_padrao            varchar(2);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS csosn_padrao               varchar(3);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS cst_pis_padrao             varchar(2);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS cst_cofins_padrao          varchar(2);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS cst_ipi_padrao             varchar(2);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS origem_padrao              char(1);
ALTER TABLE config_nfe ADD COLUMN IF NOT EXISTS informacoes_complementares text;

-- SEED da linha singleton inicial com os DEFAULTS fiscais de export recomendados
-- (skill nfe-routines). Só insere se ainda não houver linha (respeita o singleton).
INSERT INTO config_nfe (
    cfop_export_padrao, cst_icms_padrao, csosn_padrao,
    cst_pis_padrao, cst_cofins_padrao, cst_ipi_padrao, origem_padrao
)
SELECT '7501', '41', '300', '07', '07', '54', '0'
WHERE NOT EXISTS (SELECT 1 FROM config_nfe);

-- ============================================================================
-- FIM. Validar no DEV (softhamdev): trava singleton barra 2ª linha; CHECKs de
-- cfop/origem barram valor inválido; seed carregou os defaults de export.
-- ============================================================================
