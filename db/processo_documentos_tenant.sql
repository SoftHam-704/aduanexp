-- ============================================================================
-- AduanExp — TENANT: processo_documentos (checklist manual de docs EXTERNOS)
-- ----------------------------------------------------------------------------
-- Schema NOVO, limpo. PT + snake_case + uuid PK (tenant).
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE ... IF NOT EXISTS) e seguro p/ re-execução.
--
-- PROPÓSITO
--   No Hub de Processos, cada processo tem um CHECKLIST de documentos exigidos
--   pelo corredor logístico (matriz public.corredor_documentos).
--   • Documentos EMITIDOS pelo sistema (NF-e 7501 -> nfes_saida; DU-E ->
--     processos.chave_due) têm status DERIVADO de outras tabelas e NÃO entram aqui.
--   • Documentos EXTERNOS (Certificado de Origem na câmara de comércio, CRT da
--     transportadora, Packing List, MIC/DTA, etc.) são providenciados FORA do
--     sistema. O operador "marca como pronto" e anexa o PDF/imagem.
--   Esta tabela guarda SOMENTE essas marcações manuais:
--     1 linha = aquele documento daquele processo foi providenciado.
--   DESMARCAR = apagar a linha (DELETE). Não há "soft delete" aqui — a ausência
--   da linha É o estado "pendente".
--
-- RELAÇÃO COM A REFERÊNCIA GLOBAL
--   tipo_documento_codigo aponta para public.tipos_documento_fiscal.codigo
--   (chave natural varchar(16)). O CHECKLIST exigido por corredor vive em
--   public.corredor_documentos; esta tabela apenas REGISTRA o cumprimento manual.
--   NÃO há FK real cross-schema para public.* (objetos globais não podem ser
--   referenciados por FK de tenant — lição pg_trgm). Validação do código contra
--   public.tipos_documento_fiscal é responsabilidade da camada de aplicação.
--
-- ANEXO
--   Upload é base64 no JSON (limite 10mb). O binário é snapshot do doc externo,
--   guardado como bytea NA PRÓPRIA TABELA (não normalizar). Guardamos também
--   nome e mime do arquivo. O anexo é OPCIONAL (pode-se marcar como pronto e
--   anexar o PDF depois).
--
-- COMO RODAR POR TENANT (não há runner multi-schema automático):
--   SET search_path TO "colorado", public;   -- troque "colorado" por cada tenant
--   \i db/processo_documentos_tenant.sql
-- Rode primeiro num tenant de DEV; valide; só então propague a TODOS os schemas.
--
-- PRÉ-REQUISITOS NO MESMO SCHEMA: processos (db/fase1_nucleo.sql) e usuarios.
-- ============================================================================

CREATE TABLE IF NOT EXISTS processo_documentos (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    processo_id           uuid NOT NULL REFERENCES processos (id) ON DELETE CASCADE,
    tipo_documento_codigo varchar(16) NOT NULL,   -- -> public.tipos_documento_fiscal.codigo (FK lógica; cross-schema)
    numero                varchar(60),            -- nº do doc externo (ex.: nº do Certificado de Origem)
    observacao            text,
    -- Anexo do doc externo (snapshot; base64 no JSON -> bytea). Opcional.
    arquivo_nome          varchar(255),
    arquivo_mime          varchar(100),
    arquivo_dados         bytea,
    -- Quem marcou. usuarios é do PRÓPRIO tenant -> FK real OK (indexada abaixo).
    marcado_por           uuid REFERENCES usuarios (id) ON DELETE SET NULL,
    marcado_em            timestamptz NOT NULL DEFAULT now(),
    -- Um registro por documento por processo (marcar = inserir; desmarcar = deletar).
    CONSTRAINT unq_processo_documento UNIQUE (processo_id, tipo_documento_codigo),
    -- Coerência do anexo: ou não há arquivo, ou há nome+mime+dados juntos.
    CONSTRAINT chk_processo_documento_arquivo CHECK (
        (arquivo_dados IS NULL AND arquivo_nome IS NULL AND arquivo_mime IS NULL)
     OR (arquivo_dados IS NOT NULL AND arquivo_nome IS NOT NULL AND arquivo_mime IS NOT NULL)
    )
);

-- FK indexada (regra de higiene). processo_id NÃO recebe índice próprio:
-- o UNIQUE (processo_id, tipo_documento_codigo) já o cobre como prefixo.
CREATE INDEX IF NOT EXISTS idx_processo_documentos_marcado_por
    ON processo_documentos (marcado_por);
-- Busca/agrupamento por tipo de documento entre processos (ex.: "todos os CRT").
CREATE INDEX IF NOT EXISTS idx_processo_documentos_tipo
    ON processo_documentos (tipo_documento_codigo);

COMMENT ON TABLE processo_documentos IS
  'Marcacoes manuais de documentos EXTERNOS providenciados por processo (checklist do corredor). 1 linha = doc providenciado; ausencia = pendente; desmarcar = DELETE. Docs emitidos pelo sistema (NF-e/DU-E) NAO entram aqui (status derivado).';
COMMENT ON COLUMN processo_documentos.tipo_documento_codigo IS
  'FK logica -> public.tipos_documento_fiscal.codigo (cross-schema; sem constraint real). Checklist exigido vem de public.corredor_documentos.';
COMMENT ON COLUMN processo_documentos.arquivo_dados IS
  'Snapshot do PDF/imagem do doc externo (base64 no JSON -> bytea). NAO normalizar. Opcional.';

-- ============================================================================
-- FIM. Validar num tenant de DEV (insert/delete, UNIQUE, CHECK do anexo) ANTES
-- de propagar a todos os schemas de tenant.
-- ============================================================================
