-- ============================================================================
-- Aduanexp — FASE 1c: CATÁLOGO GLOBAL DE TIPOS DE DOCUMENTO FISCAL (public)
-- ----------------------------------------------------------------------------
-- Contexto: a tela "Configuração do Emitente" precisa de um catálogo dos tipos
--   de documento que o emitente pode habilitar. Esse catálogo (codigo/sigla/
--   nome/modelo) é IDÊNTICO em todos os tenants -> pela regra inegociável #1
--   (objeto global vai em `public`, NUNCA dentro do schema do tenant) ele vive
--   aqui, em public, como referência compartilhada.
--
--   O tenant guarda apenas O QUE É DELE: quais tipos estão HABILITADOS
--   (tabela `documentos_emitente` em db/config_emitente_schema.sql), via FK a
--   este catálogo.
--
-- Convenção public: chave natural como PK (codigo) — espelha o padrão das demais
--   referências compartilhadas. Idempotente (CREATE ... IF NOT EXISTS; seed com
--   ON CONFLICT DO NOTHING).
--
-- DECISÃO DO DONO (2026-06-26): documentos do emitente AduanExp =
--   NF-e Exportação (modelo 55) · MIC · CRT · Fatura Agregada · DU-E.
--   SEM CT-e e SEM MDF-e (transporte é Mercosul via MIC/CRT).
--
-- ⚠️ ESCRITA NO PRIMÁRIO (node254556-...:12998). Rodar UMA vez (public é
--    compartilhada). NÃO rodar na réplica (read-only). Aplicar SÓ após aprovação.
--
-- COMO RODAR (uma vez, no cluster):
--   SET search_path TO public;
--   \i db/fase1c_tipos_documento_public.sql
--
-- ORDEM: este arquivo roda ANTES de db/config_emitente_schema.sql (que cria a FK
--   `documentos_emitente.tipo_documento_codigo -> public.tipos_documento_fiscal`).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- tipos_documento_fiscal — catálogo dos documentos que um emitente pode habilitar.
--   `modelo` = modelo SEFAZ quando houver (NF-e = '55'); NULL para documentos
--   sem modelo SEFAZ no mesmo sentido (MIC/CRT = waybill Mercosul; DU-E =
--   Siscomex Portal Único; Fatura Agregada = consolidação interna).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tipos_documento_fiscal (
    codigo   varchar(16) PRIMARY KEY,        -- 'NFE_EXPORT' | 'MIC' | 'CRT' | 'FATURA_AGREGADA' | 'DUE'
    sigla    varchar(8)  NOT NULL,           -- exibição curta (UI)
    nome     varchar(80) NOT NULL,           -- nome por extenso
    modelo   varchar(4),                     -- modelo SEFAZ ('55' p/ NF-e); NULL p/ os demais
    ativo    boolean     NOT NULL DEFAULT true
);

-- Seed idempotente das 5 linhas (sem CT-e/MDF-e, por decisão do dono).
INSERT INTO public.tipos_documento_fiscal (codigo, sigla, nome, modelo) VALUES
    ('NFE_EXPORT',      'NF-e',   'NF-e de Exportação (modelo 55)',             '55'),
    ('MIC',             'MIC',    'Manifesto Internacional de Carga',            NULL),
    ('CRT',             'CRT',    'Conhecimento Rodoviário de Transporte',       NULL),
    ('FATURA_AGREGADA', 'Fatura', 'Fatura Agregada',                             NULL),
    ('DUE',             'DU-E',   'Declaração Única de Exportação (Siscomex)',   NULL)
ON CONFLICT (codigo) DO NOTHING;

-- ============================================================================
-- FIM. Próximo: db/config_emitente_schema.sql (por tenant) cria a config do
-- emitente, `documentos_emitente` (FK a este catálogo) e `numeracao_fiscal`.
-- ============================================================================
