-- ============================================================================
-- Aduanexp — CONFIGURAÇÃO DO EMITENTE (por TENANT). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE ... IF NOT EXISTS / ALTER ... ADD COLUMN IF NOT EXISTS /
-- CREATE INDEX IF NOT EXISTS / seed com ON CONFLICT DO NOTHING). Re-execução segura.
--
-- Cobertura:
--   config_emitente      (singleton — 1 linha por tenant: dados fiscais + ambiente
--                          + certificado(ref) + RNTRC + logo(url))
--   documentos_emitente  (quais tipos o emitente HABILITA; FK -> catálogo GLOBAL
--                          public.tipos_documento_fiscal)
--   numeracao_fiscal     (série + próximo número; genérico, mas seed/uso SÓ NF-e)
--
-- DECISÕES DO DONO (2026-06-26):
--   D1) Documentos = NF-e Export (55) · MIC · CRT · Fatura Agregada · DU-E.
--       SEM CT-e e SEM MDF-e (transporte é Mercosul via MIC/CRT).
--   D2) Numeração local controlada = SOMENTE NFE_EXPORT. MIC/CRT/DU-E têm
--       numeração própria (waybill Mercosul / Siscomex) -> fora de numeracao_fiscal.
--   D3) Certificado digital = APENAS referência (certificado_alias). NUNCA o
--       .pfx/senha no banco (ficam no cofre ACBr/secrets).
--
-- ISOLAMENTO: nenhuma tabela/índice/extensão GLOBAL é criada aqui. O catálogo de
--   tipos é global e vive em public (db/fase1c_tipos_documento_public.sql),
--   referenciado por FK cross-schema. `public.empresas` (porteiro) NÃO é tocado.
--
-- PRÉ-REQUISITO: db/fase1c_tipos_documento_public.sql JÁ aplicado em public
--   (cria public.tipos_documento_fiscal, alvo da FK de documentos_emitente).
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque "softhamdev" por cada tenant
--   \i db/config_emitente_schema.sql
-- Rode primeiro num tenant de DEV; valide; só então propague aos demais schemas.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Este script NÃO faz "SET search_path". O search_path deve apontar para o
-- schema do tenant (+ public) ANTES do \i (ver cabeçalho).
-- ----------------------------------------------------------------------------


-- ============================================================================
-- 1) config_emitente — SINGLETON (1 linha por tenant)
--    Identidade pública (CNPJ/razão/fantasia/status) continua em public.empresas
--    (porteiro, fonte de verdade). Aqui ficam os dados FISCAIS OPERACIONAIS que a
--    NF-e de exportação/MIC/CRT/DU-E consomem.
-- ============================================================================
CREATE TABLE IF NOT EXISTS config_emitente (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton            boolean NOT NULL DEFAULT true,    -- trava de 1 linha (índice único parcial abaixo)

    -- ── Dados gerais (fiscais) ──
    razao_social         varchar(120) NOT NULL,
    nome_fantasia        varchar(120),
    cnpj                 varchar(18),                      -- cópia p/ conveniência da emissão; verdade = public.empresas
    inscricao_estadual   varchar(14),
    crt                  smallint,                         -- 1=Simples · 2=Simples excesso · 3=Normal
    email                varchar(120),
    telefone             varchar(25),
    telefone2            varchar(25),

    -- ── Endereço fiscal do emitente ──
    endereco             varchar(120),
    numero               varchar(10),
    complemento          varchar(60),
    bairro               varchar(60),
    cidade_id            integer,                          -- -> public.cidades.id (FK lógica cross-schema, padrão do projeto)
    municipio_ibge       char(7),                          -- código IBGE (cMunFG/enderEmit no XML da NF-e)
    uf                   char(2),
    cep                  varchar(10),

    -- ── Ambiente de emissão (homologação × produção) ── (tpAmb da SEFAZ)
    ambiente             smallint NOT NULL DEFAULT 2,      -- 1=PRODUÇÃO · 2=HOMOLOGAÇÃO

    -- ── Certificado digital (D3 revisada 2026-06-26): o .pfx + senha vão DIRETO
    --    à ACBr (PUT /empresas/:cnpj/certificado). NÃO guardamos binário, senha,
    --    NEM alias/referência de cofre — a ACBr é o cofre. Aqui só metadados
    --    NÃO-sensíveis de status (data de envio + validade p/ alertar vencimento).
    certificado_enviado_em timestamptz,                    -- quando foi enviado à ACBr (status)
    certificado_validade   date,                           -- validade do A1 (p/ alertar vencimento)

    -- ── Transporte (Mercosul) ──
    rntrc                varchar(10),                      -- registro ANTT do emitente, quando transportador

    -- ── Logotipo (DANFE) (D3 revisada): o binário vai DIRETO à ACBr
    --    (PUT /empresas/:cnpj/logotipo, embarcado no DANFE). NÃO guardamos arquivo
    --    nem URL — só o status (data de envio).
    logotipo_enviado_em  timestamptz,                      -- quando o logo foi enviado à ACBr (status)

    ativo                boolean NOT NULL DEFAULT true,    -- emitente ativo
    criado_em            timestamptz NOT NULL DEFAULT now(),
    atualizado_em        timestamptz,

    CONSTRAINT chk_config_emitente_crt      CHECK (crt IS NULL OR crt IN (1,2,3)),
    CONSTRAINT chk_config_emitente_ambiente CHECK (ambiente IN (1,2))
);

-- TRAVA DE SINGLETON: no máximo 1 linha por schema de tenant (índice único parcial).
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_emitente_singleton
    ON config_emitente ((singleton)) WHERE singleton = true;
-- FK lógica cidade_id -> public.cidades (indexada).
CREATE INDEX IF NOT EXISTS idx_config_emitente_cidade_id ON config_emitente (cidade_id);

-- Idempotência forward-compatible: adicionar colunas em re-execução de versões antigas.
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS telefone2              varchar(25);
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS rntrc                  varchar(10);
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS certificado_enviado_em timestamptz;
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS certificado_validade   date;
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS logotipo_enviado_em    timestamptz;

-- MIGRAÇÃO da versão anterior (softhamdev já tinha certificado_alias / logotipo_url):
-- o certificado/logo vão DIRETO à ACBr -> nunca guardamos alias/URL. Remover (idempotente).
ALTER TABLE config_emitente DROP COLUMN IF EXISTS certificado_alias;
ALTER TABLE config_emitente DROP COLUMN IF EXISTS logotipo_url;


-- ============================================================================
-- 2) documentos_emitente — quais TIPOS o emitente habilita (só o que é do tenant).
--    Catálogo (codigo/sigla/nome/modelo) é GLOBAL: public.tipos_documento_fiscal.
--    Aqui guardamos apenas `habilitado`, via FK ao catálogo global.
-- ============================================================================
CREATE TABLE IF NOT EXISTS documentos_emitente (
    tipo_documento_codigo varchar(16) PRIMARY KEY
        REFERENCES public.tipos_documento_fiscal (codigo),  -- FK cross-schema ao catálogo global
    habilitado    boolean NOT NULL DEFAULT false,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz
);
-- A PK já indexa a FK; índice explícito por clareza/forward-compat (idempotente).
CREATE INDEX IF NOT EXISTS idx_documentos_emitente_tipo
    ON documentos_emitente (tipo_documento_codigo);

-- SEED idempotente: 1 linha por tipo do catálogo, habilitado=false (o usuário marca na tela).
-- Deriva direto do catálogo global -> nunca diverge da lista oficial.
INSERT INTO documentos_emitente (tipo_documento_codigo, habilitado)
SELECT t.codigo, false
FROM public.tipos_documento_fiscal t
ON CONFLICT (tipo_documento_codigo) DO NOTHING;


-- ============================================================================
-- 3) numeracao_fiscal — série + próximo número por (tipo, série).
--    Modelo GENÉRICO; mas (D2) só NF-e tem numeração local controlada -> seed
--    apenas de NFE_EXPORT. A reserva atômica do próximo número usa
--    `SELECT proximo_numero ... FOR UPDATE` (a SEFAZ rejeita nº repetido/fora de ordem).
-- ============================================================================
CREATE TABLE IF NOT EXISTS numeracao_fiscal (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_documento_codigo varchar(16) NOT NULL
        REFERENCES public.tipos_documento_fiscal (codigo),  -- FK cross-schema ao catálogo global
    serie                 integer NOT NULL DEFAULT 1,
    proximo_numero        integer NOT NULL DEFAULT 1,
    atualizado_em         timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_numeracao_serie    CHECK (serie >= 0),
    CONSTRAINT chk_numeracao_proximo  CHECK (proximo_numero >= 1),
    CONSTRAINT unq_numeracao_tipo_serie UNIQUE (tipo_documento_codigo, serie)
);
-- FK indexada.
CREATE INDEX IF NOT EXISTS idx_numeracao_fiscal_tipo
    ON numeracao_fiscal (tipo_documento_codigo);

-- SEED idempotente: SÓ NFE_EXPORT (série 1, próximo 1). MIC/CRT/DU-E NÃO entram (D2).
INSERT INTO numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
VALUES ('NFE_EXPORT', 1, 1)
ON CONFLICT (tipo_documento_codigo, serie) DO NOTHING;


-- ============================================================================
-- 4) SEED da linha singleton inicial de config_emitente (placeholder editável).
--    Cria 1 linha vazia só se ainda não houver nenhuma (respeita a trava singleton).
--    A tela faz upsert (SELECT ... LIMIT 1 / UPDATE) sobre esta linha.
-- ============================================================================
INSERT INTO config_emitente (razao_social, ambiente, ativo)
SELECT 'A CONFIGURAR', 2, true
WHERE NOT EXISTS (SELECT 1 FROM config_emitente);

-- ============================================================================
-- FIM. Validar num tenant de DEV (softhamdev): trava singleton barra 2ª linha;
-- upsert da config; FKs documentos_emitente/numeracao_fiscal -> public.tipos_documento_fiscal;
-- CHECK de crt/ambiente/serie. Só então propagar aos demais schemas de tenant.
-- ============================================================================
