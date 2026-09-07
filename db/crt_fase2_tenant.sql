-- ============================================================================
-- AduanExp — FASE 2 (TRANSPORTE): CRT (Conhecimento Rodoviário de Transporte)
-- ----------------------------------------------------------------------------
-- Modelagem limpa do legado CRT (BASEEXP_COLORADO.FDB) — ver docs/LEGADO_CRT.md.
-- CRT = waybill rodoviário internacional (Mercosul). Documento LEGAL.
--   Relação: CRT 1:N MIC (1 CRT agrupa vários MICs). As NF-es de um CRT são
--   DERIVADAS (CRT -> MICs -> mic_nfes_saida) — NÃO há tabela crt_nfes.
--
-- Roda POR TENANT (cria objetos SOMENTE no schema do tenant, nada em public):
--   SET search_path TO "<tenant>", public;
--   \i db/crt_fase2_tenant.sql
--
-- Idempotente: CREATE TABLE/INDEX ... IF NOT EXISTS + ADD CONSTRAINT guardado
--   por bloco DO/pg_constraint (re-rodar é seguro).
--
-- CONVENÇÕES (CLAUDE.md + padrão de mic_fase2_tenant.sql):
--   * FK SEMPRE indexada.
--   * numeric p/ dinheiro/peso (NUNCA double).
--   * timestamptz p/ datas de auditoria.
--   * Referências a tabelas GLOBAIS em public (moedas/cidades) são gravadas como
--     COLUNA integer "<x>_id  -- -> public.<x>.id" SEM FK cruzada, exatamente
--     como faz o MIC (moeda_id / cidade_destino_id). Tenant NÃO cria FK hard
--     apontando p/ public (isolamento de schema; public é referência SELECT-only).
--
-- SNAPSHOT vs FK: partes do CRT (remetente/destinatário/consignatário/notificar/
--   transportador) guardam FK ao cadastro (cliente_id / transportadora_id) para
--   rastreio + colunas snapshot (blocos impressos) — o documento de transporte
--   deve ser preservado COMO EMITIDO (exceção fiscal/documental).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) CRT — cabeçalho do conhecimento rodoviário
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS crt (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    numero                  varchar(15) NOT NULL,                 -- nº do CRT (legado CRT_NUMERO)
    data                    date,                                 -- legado CRT_DATA
    prazo_entrega           date,                                 -- legado CRT_PRAZOENT

    -- vínculo ao processo/memorando (FK tenant) — legado CRT_MEMORANDO (era string)
    memorando_id            uuid REFERENCES memorandos (id),

    -- partes vinculadas a cadastro (FK + snapshot textual)
    cliente_id              uuid REFERENCES clientes (id),        -- legado CRT_CODCLI
    transportadora_id       uuid REFERENCES transportadoras (id), -- legado CRT_CODTRANSP

    -- locais (texto impresso) — legado CRT_LOCEMISSAO / CRT_LOC_RESPONS / CRT_LOCENTREGA
    local_emissao           varchar(40),
    local_responsabilidade  varchar(40),
    local_entrega           varchar(40),

    -- cidades: referências GLOBAIS (public) — coluna integer SEM FK cruzada
    cidade_emissao_id       integer,                              -- -> public.cidades.id (legado CRT_CODCIDEMI)
    cidade_transportador_id integer,                              -- -> public.cidades.id (legado CRT_CODCIDTRANSP)
    cidade_entrega_id       integer,                              -- -> public.cidades.id (legado CRT_CODCIDENTR)

    -- volumes / pesos — legado CRT_QUANTIDADE / CRT_PESOBRUTO / CRT_PESOLIQ / CRT_PESOCU
    quantidade              varchar(200),                         -- descrição de volumes (texto livre)
    peso_bruto              numeric(15,4),
    peso_liquido            numeric(15,4),
    peso_cubado             numeric(15,3),                        -- peso cubado / volume (m³)

    -- moeda: referência GLOBAL (public) — coluna integer SEM FK cruzada
    moeda_id                integer,                              -- -> public.moedas.id (legado CRT_MOEDA)

    -- valores (numeric SEMPRE) — legado CRT_VALOR / CRT_VALORDECLA / CRT_VALORFRETE
    valor                   numeric(15,2),                        -- valor da mercadoria
    valor_declarado         numeric(15,2),
    valor_frete             numeric(15,2),

    -- partes (snapshot impresso) — legado CRT_REMETENTE / CRT_DESTINATARIO /
    --   CRT_CONSIGNATARIO / CRT_NOTIFICAR / CRT_TRANSP (eram BLOB TEXT)
    remetente               text,
    destinatario            text,
    consignatario           text,
    notificar               text,
    transportador           text,

    -- documentos comerciais — legado CRT_DOCSANEXO / CRT_FATCOM
    documentos_anexos       text,
    fatura_comercial        varchar(30),

    -- vínculos de exportação — legado CRT_RES (RE) / CRT_DDES (DD-E / DU-E)
    registro_exportacao     varchar(40),                          -- Registro de Exportação (RE)
    due                     varchar(40),                          -- Declaração de Despacho / DU-E

    observacoes             text,
    ativo                   boolean NOT NULL DEFAULT true,
    criado_em               timestamptz NOT NULL DEFAULT now(),
    atualizado_em           timestamptz NOT NULL DEFAULT now()
);

-- FKs reais → índice obrigatório
CREATE INDEX IF NOT EXISTS idx_crt_memorando_id      ON crt (memorando_id);
CREATE INDEX IF NOT EXISTS idx_crt_cliente_id        ON crt (cliente_id);
CREATE INDEX IF NOT EXISTS idx_crt_transportadora_id ON crt (transportadora_id);
-- consultas usuais
CREATE INDEX IF NOT EXISTS idx_crt_numero            ON crt (numero);
CREATE INDEX IF NOT EXISTS idx_crt_data              ON crt (data DESC);

-- ---------------------------------------------------------------------------
-- 2) FK MIC -> CRT (CRT 1:N MIC), agora que a tabela `crt` existe.
--    mic.crt_id já existe como soft link (mic_fase2_tenant.sql) e idx_mic_crt_id
--    também. ADD CONSTRAINT não tem IF NOT EXISTS → guardar via pg_constraint.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_mic_crt'
          AND conrelid = 'mic'::regclass
    ) THEN
        ALTER TABLE mic
            ADD CONSTRAINT fk_mic_crt
            FOREIGN KEY (crt_id) REFERENCES crt (id) ON DELETE SET NULL;
    END IF;
END $$;

-- ============================================================================
-- NUMERAÇÃO DO CRT: NÃO criamos sequence global aqui (objeto global não mora em
--   schema de tenant). O nº do CRT vem do app/regra (como MIC/NF-e).
--
-- NF-es do CRT são DERIVADAS: crt -> mic (via mic.crt_id) -> mic_nfes_saida.
--   Por isso NÃO existe tabela crt_nfes.
--
-- PRÓXIMOS PASSOS (Fase 2): Fatura Agregada (1:N manifesto); quando public.cidades
--   /public.moedas/public.alfandegas evoluírem, manter o padrão *_id integer.
-- ============================================================================
