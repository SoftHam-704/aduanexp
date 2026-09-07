-- ============================================================================
-- AduanExp — FASE 2 (COMERCIAL): FATURA AGREGADA (fatura comercial agregada)
-- ----------------------------------------------------------------------------
-- Modelagem limpa do legado FATURASAGR (BASEEXP_COLORADO.FDB) — ver
--   docs/LEGADO_FATURA_AGREGADA.md. A Fatura Agregada CONSOLIDA N processos
--   (vendas) num único documento comercial com totais.
--   Relação: 1 fatura : N processos. Os processos agrupados são DERIVADOS via
--   processos.fatura_agregada_id (NÃO há tabela de associação).
--   Ao finalizar, cada processo agrupado recebe processos.numero_fatura = numero
--   da fatura (string) E processos.fatura_agregada_id = id da fatura.
--
-- Roda POR TENANT (cria objetos SOMENTE no schema do tenant, nada em public):
--   SET search_path TO "<tenant>", public;
--   \i db/faturas_agregadas_fase2_tenant.sql
--
-- Idempotente: CREATE TABLE/INDEX ... IF NOT EXISTS + ALTER TABLE ADD COLUMN
--   IF NOT EXISTS + ADD CONSTRAINT guardado por bloco DO/pg_constraint
--   (re-rodar é seguro).
--
-- NOTA — relação com fase1_nucleo.sql:
--   A Fase 1 já cria uma `faturas_agregadas` MÍNIMA (id, numero, data, moeda_id,
--   valor_total, criado_em, UNIQUE(numero)) e já adiciona processos.fatura_agregada_id
--   (FK real) + índice. Esta migration ENRIQUECE a tabela com os campos comerciais
--   da Fatura Agregada (destinatário, volumes, pesos, marcas/espécies, etc.) via
--   ADD COLUMN IF NOT EXISTS — funciona tanto num tenant fresco (CREATE cria tudo)
--   quanto num tenant que já rodou a Fase 1 (CREATE é no-op, ALTERs completam).
--
-- CONVENÇÕES (CLAUDE.md + padrão de mic/crt_fase2_tenant.sql):
--   * FK SEMPRE indexada.
--   * numeric p/ dinheiro/peso (NUNCA double).
--   * timestamptz p/ datas de auditoria.
--   * Referências a tabelas GLOBAIS em public (moedas) são gravadas como COLUNA
--     integer "<x>_id  -- -> public.<x>.id" SEM FK cruzada (isolamento de schema;
--     public é referência SELECT-only). FK do tenant (destinatario_id -> clientes)
--     é FK hard.
--
-- TOTAIS = SNAPSHOT MATERIALIZADO do documento impresso (volumes/qtd/pesos/valor +
--   marcas/espécies). Por ser fatura comercial, são preservados como emitidos e NÃO
--   recalculados silenciosamente. A reconciliação (recompor totais a partir dos
--   processos agrupados) é responsabilidade do APP na (re)geração da fatura.
--
-- NUMERAÇÃO: sequencial PRÓPRIA por ano, formato "NN/AAAA" (ex.: 21/2026) — NÃO é
--   a base AANT. NÃO criamos sequence global aqui (objeto global não mora em schema
--   de tenant); o número é montado pela regra do app (como MIC/CRT/NF-e).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) FATURAS_AGREGADAS — cabeçalho da fatura comercial agregada
--    (tenant fresco: cria tudo; tenant pós-Fase 1: CREATE é no-op).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faturas_agregadas (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    numero            varchar(30) NOT NULL,                 -- formato "NN/AAAA" (legado FAT_NUMERO)
    data              date,                                 -- legado FAT_DATA

    -- destinatário (FK tenant) — legado FAT_DESTINATARIO (era integer)
    destinatario_id   uuid REFERENCES clientes (id),

    -- volumes / quantidades / pesos (snapshot consolidado impresso)
    volumes_total     integer,                              -- legado FAT_VOLUMES
    quantidade_total  numeric(15,3),                        -- legado FAT_QTDTOT
    peso_bruto        numeric(15,4),                        -- legado FAT_PBRUTOTOT
    peso_liquido      numeric(15,4),                        -- legado FAT_PLIQUIDOTOT
    valor_total       numeric(15,2),                        -- legado FAT_VALORTOTAL

    -- marcas / espécies (snapshot consolidado impresso)
    marcas            varchar(120),                         -- legado FAT_MARCAS
    especies          varchar(120),                         -- legado FAT_ESPECIES

    observacoes       text,
    ativo             boolean NOT NULL DEFAULT true,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    atualizado_em     timestamptz NOT NULL DEFAULT now()
);

-- ENRIQUECIMENTO (tenant que já rodou fase1_nucleo.sql tem só id/numero/data/
--   moeda_id/valor_total/criado_em). ADD COLUMN IF NOT EXISTS completa o restante.
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS destinatario_id  uuid REFERENCES clientes (id);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS volumes_total    integer;
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS quantidade_total numeric(15,3);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS peso_bruto       numeric(15,4);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS peso_liquido     numeric(15,4);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS valor_total      numeric(15,2);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS marcas           varchar(120);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS especies         varchar(120);
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS observacoes      text;
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS ativo            boolean NOT NULL DEFAULT true;
ALTER TABLE faturas_agregadas ADD COLUMN IF NOT EXISTS atualizado_em    timestamptz NOT NULL DEFAULT now();

COMMENT ON COLUMN faturas_agregadas.numero       IS 'Numero sequencial PROPRIO por ano, formato "NN/AAAA" (ex.: 21/2026). NAO e a base AANT.';
COMMENT ON COLUMN faturas_agregadas.valor_total  IS 'Total materializado (snapshot do impresso). Reconciliacao a partir dos processos agrupados e responsabilidade do app na (re)geracao.';

-- FK real → índice obrigatório
CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_destinatario_id ON faturas_agregadas (destinatario_id);
-- consultas usuais
CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_numero          ON faturas_agregadas (numero);
CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_data            ON faturas_agregadas (data DESC);

-- ---------------------------------------------------------------------------
-- 2) PROCESSOS -> FATURA AGREGADA (1 fatura : N processos).
--    A coluna processos.numero_fatura (varchar, fatura comercial impressa) JÁ
--    EXISTE (fase1/exportacao_fase1_processos_tenant.sql) — NÃO recriar.
--    A coluna processos.fatura_agregada_id pode já existir como FK real (fase1);
--    aqui garantimos coluna + FK + índice de forma idempotente para tenants que
--    não rodaram a Fase 1 com essa coluna. ON DELETE SET NULL: apagar a fatura
--    não apaga os processos (só desvincula).
-- ---------------------------------------------------------------------------
ALTER TABLE processos ADD COLUMN IF NOT EXISTS fatura_agregada_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_processos_fatura_agregada'
          AND conrelid = 'processos'::regclass
    ) THEN
        ALTER TABLE processos
            ADD CONSTRAINT fk_processos_fatura_agregada
            FOREIGN KEY (fatura_agregada_id) REFERENCES faturas_agregadas (id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_processos_fatura_agregada_id ON processos (fatura_agregada_id);

-- ============================================================================
-- DERIVAÇÃO: os processos de uma fatura = SELECT ... FROM processos
--   WHERE fatura_agregada_id = <id>. Sem tabela de associação (relação 1:N).
--
-- PRÓXIMOS PASSOS (Fase 2): tela /exportacao/fatura-agregada (agrupar processos,
--   gerar numero "NN/AAAA", materializar totais com reconciliacao), impressão.
-- ============================================================================
