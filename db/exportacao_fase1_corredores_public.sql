-- ============================================================================
-- AduanExp — EXPORTAÇÃO Fase 1: REFERÊNCIA GLOBAL (public) — corredores + matriz
-- ----------------------------------------------------------------------------
-- Roda em `public` UMA vez no cluster. Referência compartilhada, READ-ONLY p/ o
-- app (regra 1): o app só faz SELECT; manutenção é central (seed/migration).
--
-- Cria:
--   public.corredores            — corredores logísticos de exportação (PK codigo)
--   public.corredor_documentos   — matriz corredor × tipo_documento × obrigatório
--   (estende)  public.tipos_documento_fiscal — + CERT_ORIGEM, PACKING_LIST,
--                                   CONHEC_AQUAV, MIC_DTA
--
-- PRÉ-REQUISITO: db/fase1c_tipos_documento_public.sql JÁ aplicado em public
--   (cria public.tipos_documento_fiscal, estendida aqui e alvo da FK da matriz).
--
-- ORDEM: este arquivo roda ANTES de db/exportacao_fase1_processos_tenant.sql
--   (que cria FK processos.corredor_id -> public.corredores).
--
-- ⚠️ ESCRITA NO PRIMÁRIO (node254556-...:12998). NÃO rodar na réplica. Aplicar só
--    após aprovação. Idempotente: CREATE IF NOT EXISTS + seed ON CONFLICT DO NOTHING.
--
-- COMO RODAR (uma vez, no cluster):
--   SET search_path TO public;
--   \i db/exportacao_fase1_corredores_public.sql
--
-- DU-E NÃO entra nesta fase (due/due_itens/due_eventos = fase posterior).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) ESTENDER public.tipos_documento_fiscal com os tipos de documento de export
--    que faltam (modelo NULL — não têm modelo SEFAZ no sentido da NF-e).
-- ---------------------------------------------------------------------------
INSERT INTO public.tipos_documento_fiscal (codigo, sigla, nome, modelo) VALUES
    ('CERT_ORIGEM',       'Cert.Org', 'Certificado de Origem',                 NULL),
    ('PACKING_LIST',      'Packing',  'Packing List (Romaneio)',               NULL),
    ('CONHEC_AQUAV',      'Aquav',    'Conhecimento de Transporte Aquaviário', NULL),
    ('MIC_DTA',           'MIC/DTA',  'MIC/DTA (Manifesto Internacional / Declaração de Trânsito Aduaneiro)', NULL)
ON CONFLICT (codigo) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2) public.corredores — corredores logísticos de exportação. Chave natural = codigo.
--    `paises` = lista de siglas ISO (texto). `modal_padrao`/`acordo_tarifario`
--    informativos; a matriz §4 (corredor_documentos) é a fonte do checklist.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.corredores (
    codigo            varchar(20) PRIMARY KEY,        -- 'PP_PJC' | 'CORUMBA_BO' | ...
    nome              varchar(120) NOT NULL,
    modal_padrao      varchar(12)  NOT NULL,          -- RODOVIARIO | FLUVIAL | MULTIMODAL
    aduana_saida      varchar(120),                   -- ponto de fronteira / porto
    paises            varchar(60),                    -- siglas ISO destino, ex.: 'PY', 'AR/UY', 'PY-AR-CL'
    acordo_tarifario  varchar(40),                    -- ex.: 'ACE-18', 'ACE-36', 'ATIT/ACE-35'
    ativo             boolean NOT NULL DEFAULT true,
    CONSTRAINT chk_corredores_modal CHECK (modal_padrao IN ('RODOVIARIO','FLUVIAL','MULTIMODAL'))
);
CREATE INDEX IF NOT EXISTS idx_corredores_modal ON public.corredores (modal_padrao);

-- Seed dos 5 corredores (idempotente).
INSERT INTO public.corredores (codigo, nome, modal_padrao, aduana_saida, paises, acordo_tarifario) VALUES
    ('PP_PJC',           'Ponta Porã ↔ Pedro Juan Caballero (fronteira seca)', 'RODOVIARIO', 'Ponta Porã',                     'PY',       'ACE-18'),
    ('CORUMBA_BO',       'Corumbá ↔ Bolívia (Puerto Quijarro)',                'RODOVIARIO', 'Corumbá (Quijarro)',             'BO',       'ACE-36'),
    ('CORUMBA_HIDROVIA', 'Corumbá — Hidrovia Paraguai-Paraná',                 'FLUVIAL',    'Porto Corumbá',                  'AR/UY',    NULL),
    ('BIOCEANICA',       'Bioceânica — Porto Murtinho / Carmelo Peralta',      'RODOVIARIO', 'Porto Murtinho/Carmelo Peralta', 'PY-AR-CL', 'ATIT/ACE-35'),
    ('PM_HIDROVIA',      'Porto Murtinho — Hidrovia',                          'FLUVIAL',    'Porto Murtinho',                 NULL,       NULL)
ON CONFLICT (codigo) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3) public.corredor_documentos — matriz corredor × tipo_documento × obrigatório.
--    É o CHECKLIST DERIVADO: o app deriva os documentos exigidos por corredor.
--    PK composta (corredor_codigo, tipo_documento_codigo). FKs indexadas.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.corredor_documentos (
    corredor_codigo       varchar(20) NOT NULL REFERENCES public.corredores (codigo),
    tipo_documento_codigo varchar(16) NOT NULL REFERENCES public.tipos_documento_fiscal (codigo),
    obrigatorio           boolean NOT NULL DEFAULT true,
    CONSTRAINT pk_corredor_documentos PRIMARY KEY (corredor_codigo, tipo_documento_codigo)
);
-- FK indexada (a outra ponta da PK composta já cobre corredor_codigo).
CREATE INDEX IF NOT EXISTS idx_corredor_documentos_tipo
    ON public.corredor_documentos (tipo_documento_codigo);

-- Seed da matriz (§4 do doc). Comum a TODA exportação: NFE_EXPORT, DUE, FATURA_AGREGADA.
-- Rodoviário Mercosul (PP_PJC, CORUMBA_BO, BIOCEANICA): + CERT_ORIGEM + MIC_DTA + CRT.
-- Fluvial (CORUMBA_HIDROVIA, PM_HIDROVIA): + CONHEC_AQUAV. PACKING_LIST recomendado
-- em todos (obrigatorio=false onde é praxe e não exigência rígida).
INSERT INTO public.corredor_documentos (corredor_codigo, tipo_documento_codigo, obrigatorio) VALUES
    -- PP_PJC (rodoviário, ACE-18)
    ('PP_PJC',           'NFE_EXPORT',       true),
    ('PP_PJC',           'DUE',              true),
    ('PP_PJC',           'FATURA_AGREGADA',  true),
    ('PP_PJC',           'CERT_ORIGEM',      true),
    ('PP_PJC',           'MIC_DTA',          true),
    ('PP_PJC',           'CRT',              true),
    ('PP_PJC',           'PACKING_LIST',     false),
    -- CORUMBA_BO (rodoviário, ACE-36)
    ('CORUMBA_BO',       'NFE_EXPORT',       true),
    ('CORUMBA_BO',       'DUE',              true),
    ('CORUMBA_BO',       'FATURA_AGREGADA',  true),
    ('CORUMBA_BO',       'CERT_ORIGEM',      true),
    ('CORUMBA_BO',       'MIC_DTA',          true),
    ('CORUMBA_BO',       'CRT',              true),
    ('CORUMBA_BO',       'PACKING_LIST',     false),
    -- BIOCEANICA (rodoviário, ATIT/ACE-35)
    ('BIOCEANICA',       'NFE_EXPORT',       true),
    ('BIOCEANICA',       'DUE',              true),
    ('BIOCEANICA',       'FATURA_AGREGADA',  true),
    ('BIOCEANICA',       'CERT_ORIGEM',      true),
    ('BIOCEANICA',       'MIC_DTA',          true),
    ('BIOCEANICA',       'CRT',              true),
    ('BIOCEANICA',       'PACKING_LIST',     false),
    -- CORUMBA_HIDROVIA (fluvial)
    ('CORUMBA_HIDROVIA', 'NFE_EXPORT',       true),
    ('CORUMBA_HIDROVIA', 'DUE',              true),
    ('CORUMBA_HIDROVIA', 'FATURA_AGREGADA',  true),
    ('CORUMBA_HIDROVIA', 'CONHEC_AQUAV',true),
    ('CORUMBA_HIDROVIA', 'CERT_ORIGEM',      false),
    ('CORUMBA_HIDROVIA', 'PACKING_LIST',     false),
    -- PM_HIDROVIA (fluvial)
    ('PM_HIDROVIA',      'NFE_EXPORT',       true),
    ('PM_HIDROVIA',      'DUE',              true),
    ('PM_HIDROVIA',      'FATURA_AGREGADA',  true),
    ('PM_HIDROVIA',      'CONHEC_AQUAV',true),
    ('PM_HIDROVIA',      'CERT_ORIGEM',      false),
    ('PM_HIDROVIA',      'PACKING_LIST',     false)
ON CONFLICT (corredor_codigo, tipo_documento_codigo) DO NOTHING;

-- ============================================================================
-- FIM (public). Próximo: db/exportacao_fase1_processos_tenant.sql (por tenant)
-- enriquece processos com corredor_id (FK -> public.corredores) + parametrização.
-- ============================================================================
