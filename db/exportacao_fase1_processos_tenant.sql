-- ============================================================================
-- AduanExp — EXPORTAÇÃO Fase 1: PROCESSO corredor-aware (tenant). Roda no tenant.
-- ----------------------------------------------------------------------------
-- Enriquece `processos` (db/fase1_nucleo.sql) com a parametrização que torna a
-- rotina de exportação GENÉRICA por corredor. Só ALTERs idempotentes — NÃO recria
-- processos nem itens_processo.
--
-- O sistema deriva o CHECKLIST de documentos da matriz GLOBAL
-- public.corredor_documentos (corredor × tipo_documento × obrigatório).
--
-- PRÉ-REQUISITOS (ordem importa — FKs cross-schema):
--   1) db/exportacao_fase1_corredores_public.sql JÁ aplicado em public
--      (cria public.corredores, alvo da FK corredor_codigo).
--   2) db/fase1_nucleo.sql JÁ aplicado no tenant (processos, clientes).
--   public.paises / public.incoterms já existem (referência compartilhada).
--
-- ISOLAMENTO: nada global criado aqui. processos é tabela do tenant; as FKs
--   apontam p/ referência em public (corredores/paises/incoterms) — só leitura.
--
-- DU-E NÃO entra nesta fase (due/due_itens/due_eventos = fase posterior).
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/exportacao_fase1_processos_tenant.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Este script NÃO faz "SET search_path". O search_path deve apontar p/ o schema
-- do tenant (+ public) ANTES do \i (ver cabeçalho).
-- ----------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1) PARAMETRIZAÇÃO corredor-aware em processos (ALTER ADD COLUMN IF NOT EXISTS)
--    corredor_codigo  -> public.corredores.codigo (chave natural varchar(20))
--    pais_destino_id  -> public.paises.id   (FK lógica cross-schema, padrão do projeto)
--    incoterm_id      -> public.incoterms.id (JÁ EXISTE em processos; ADD é no-op)
--    cliente_importador_id -> clientes.id   (cadastro de clientes exportação do tenant)
-- ---------------------------------------------------------------------------
ALTER TABLE processos ADD COLUMN IF NOT EXISTS corredor_codigo        varchar(20)
    REFERENCES public.corredores (codigo);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS modal                  varchar(12);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS regime                 varchar(12);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS tipo_exportacao        varchar(10) DEFAULT 'INDIRETA';
ALTER TABLE processos ADD COLUMN IF NOT EXISTS aduana_despacho        varchar(120);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS aduana_saida           varchar(120);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS pais_destino_id        integer;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS incoterm_id            integer;  -- já existe no núcleo (no-op)
-- Nº da NF-e de exportação (legado VEN_NUMNOTA). Distinto de `numero` (nº do processo,
-- = VEN_LANCAMENTO) embora coincidam neste dataset. Nullable (11/2198 sem valor no legado).
ALTER TABLE processos ADD COLUMN IF NOT EXISTS numero_nota            integer;
-- NOTA: o importador é o `cliente_id` JÁ EXISTENTE em processos (FK→clientes, NOT NULL).
-- Não criamos cliente_importador_id (seria campo zumbi — regra 3).

-- ---------------------------------------------------------------------------
-- 2) CHECKs dos enums (idempotentes via guard — ADD CONSTRAINT não tem IF NOT EXISTS).
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_processos_modal' AND conrelid = 'processos'::regclass) THEN
    ALTER TABLE processos ADD CONSTRAINT chk_processos_modal
      CHECK (modal IS NULL OR modal IN ('RODOVIARIO','FLUVIAL','MULTIMODAL'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_processos_regime' AND conrelid = 'processos'::regclass) THEN
    ALTER TABLE processos ADD CONSTRAINT chk_processos_regime
      CHECK (regime IS NULL OR regime IN ('DEFINITIVA','FICTA','DRAWBACK','TRANSITO'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_processos_tipo_exportacao' AND conrelid = 'processos'::regclass) THEN
    ALTER TABLE processos ADD CONSTRAINT chk_processos_tipo_exportacao
      CHECK (tipo_exportacao IS NULL OR tipo_exportacao IN ('INDIRETA','DIRETA'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3) ÍNDICES (FK SEMPRE indexada).
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_processos_corredor_codigo       ON processos (corredor_codigo);
CREATE INDEX IF NOT EXISTS idx_processos_pais_destino_id       ON processos (pais_destino_id);
CREATE INDEX IF NOT EXISTS idx_processos_incoterm_id           ON processos (incoterm_id);
CREATE INDEX IF NOT EXISTS idx_processos_modal                 ON processos (modal);

-- ---------------------------------------------------------------------------
-- 4) ENRIQUECIMENTO da tela rica da v1 (NÃO copiar o monólito — só campos faltantes).
--    Reproduz, na arquitetura limpa, os dados que a tela de processo da v1 exibia:
--    veículo de tração (cavalo), documentos de transporte (MIC/CRT) como TEXTO,
--    nº da fatura comercial e os dois campos extras do cálculo de totais
--    (% de desconto e outras despesas).
--    JÁ EXISTEM (não recriar): transportadora_id, registro_exportacao,
--    declaracao_despacho, chave_due, observacoes, valor_desconto,
--    fatura_agregada_id, incoterm_id, moeda_id, pais_destino_id, numero_nota.
-- ---------------------------------------------------------------------------
-- veiculo_id: FK REAL p/ veiculos do MESMO tenant (cross-schema NÃO se aplica —
--   veiculos é tabela do tenant). É o veículo de TRAÇÃO (cavalo); reboque/semi
--   derivam de veiculos.reboque_id / veiculos.semi_reboque_id. ON DELETE SET NULL
--   (apagar o veículo não apaga o processo). FK SEMPRE indexada (regra 3).
ALTER TABLE processos ADD COLUMN IF NOT EXISTS veiculo_id  uuid
    REFERENCES veiculos (id) ON DELETE SET NULL;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS mic                 varchar(15);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS crt                 varchar(15);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS numero_fatura       varchar(30);
ALTER TABLE processos ADD COLUMN IF NOT EXISTS percentual_desconto numeric(6,2)  NOT NULL DEFAULT 0;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS outras_despesas     numeric(15,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_processos_veiculo_id ON processos (veiculo_id);

COMMENT ON COLUMN processos.veiculo_id          IS 'Veiculo de tracao (cavalo) do tenant. Reboque/semi saem de veiculos.reboque_id/semi_reboque_id. ON DELETE SET NULL.';
COMMENT ON COLUMN processos.mic                 IS 'Numero do MIC/DTA (texto, como a v1). A relacao estruturada MIC->NF-es vem na Fase 2.';
COMMENT ON COLUMN processos.crt                 IS 'Numero do CRT (texto, como a v1). A relacao estruturada CRT->MIC vem na Fase 2.';
COMMENT ON COLUMN processos.numero_fatura       IS 'Numero da fatura comercial (texto). NAO confundir com fatura_agregada_id (relacao da Fase 2).';
COMMENT ON COLUMN processos.percentual_desconto IS 'Percentual de desconto aplicado no calculo de totais (espelha a tela da v1).';
COMMENT ON COLUMN processos.outras_despesas     IS 'Outras despesas somadas no total da nota (espelha a tela da v1).';

-- ---------------------------------------------------------------------------
-- 5) ITENS_PROCESSO — campos tributáveis + lote (paridade com a tela da v1/Delphi).
--    A tela de itens precisa de: Un. trib, Qtd. trib, Preço un. trib e Nº do lote.
--    Tributável geralmente = comercial (unidade/quantidade/valor_unitario), mas é
--    armazenado próprio porque pode divergir (ex.: vende em CX, tributa em KG).
--    JÁ EXISTEM (não recriar): id, processo_id, produto_id, sequencia,
--    codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario,
--    valor_total, registro_exportacao, peso_bruto, peso_liquido.
--    numeric p/ quantidade/preço (regra 3). Tudo ADD COLUMN IF NOT EXISTS.
-- ---------------------------------------------------------------------------
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS unidade_tributaria   varchar(6);
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS quantidade_trib      numeric(15,4);
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS preco_unitario_trib  numeric(15,6);
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS numero_lote          varchar(50);

COMMENT ON COLUMN itens_processo.unidade_tributaria  IS 'Unidade tributavel (NF-e uTrib). Geralmente = unidade comercial.';
COMMENT ON COLUMN itens_processo.quantidade_trib     IS 'Quantidade tributavel (NF-e qTrib). Geralmente = quantidade comercial.';
COMMENT ON COLUMN itens_processo.preco_unitario_trib IS 'Preco unitario tributavel (NF-e vUnTrib). Geralmente = valor_unitario comercial.';
COMMENT ON COLUMN itens_processo.numero_lote         IS 'Numero do lote do produto (opcional, espelha a tela da v1).';

-- BACKFILL (idempotente): tributável = comercial onde nulo (itens históricos do
-- legado têm esses campos nulos). numero_lote permanece nulo. Roda no search_path
-- do tenant; só toca linhas ainda não preenchidas.
UPDATE itens_processo SET
    unidade_tributaria  = COALESCE(unidade_tributaria, unidade),
    quantidade_trib     = COALESCE(quantidade_trib, quantidade),
    preco_unitario_trib = COALESCE(preco_unitario_trib, valor_unitario)
WHERE unidade_tributaria IS NULL
   OR quantidade_trib IS NULL
   OR preco_unitario_trib IS NULL;

-- ---------------------------------------------------------------------------
-- 6) ITENS_PROCESSO — sequencia_xml: nº do item no XML da nota de ENTRADA.
--    Espelha o legado `ite_seqxml`. É a chave do futuro "mapa entrada↔saída"
--    (confronta itens do XML de entrada com a NF-e de saída).
--    DISTINTO de `sequencia` (ordem do item NO PROCESSO / nItem de SAÍDA) — JÁ
--    EXISTE, não mexer. Tudo ADD COLUMN IF NOT EXISTS / UPDATE com guarda IS NULL.
-- ---------------------------------------------------------------------------
ALTER TABLE itens_processo ADD COLUMN IF NOT EXISTS sequencia_xml integer;

COMMENT ON COLUMN itens_processo.sequencia_xml IS 'nº do item no XML da nota de entrada (<det nItem>); distinto de `sequencia` (ordem do item no processo / nItem de saída). Usado no mapa entrada↔saída.';

-- BACKFILL (idempotente): cada item do processo veio de um item de nota de
-- entrada (consumo_entrada → notas_entrada_itens.numero_item = nItem do XML).
-- MIN() resolve o caso de múltiplos consumos para o mesmo item de processo.
-- Só toca linhas ainda não preenchidas (guarda IS NULL).
UPDATE itens_processo ip
   SET sequencia_xml = sub.nitem
  FROM (SELECT ce.item_processo_id, MIN(nei.numero_item) AS nitem
          FROM consumo_entrada ce
          JOIN notas_entrada_itens nei ON nei.id = ce.nota_entrada_item_id
         WHERE ce.origem = 'EXPORT'
         GROUP BY ce.item_processo_id) sub
 WHERE ip.id = sub.item_processo_id AND ip.sequencia_xml IS NULL;

-- ============================================================================
-- FIM (tenant). Validar no DEV (softhamdev): colunas novas em processos; FK
-- corredor_codigo resolve em public.corredores; FK cliente_importador_id em
-- clientes; CHECKs de modal/regime/tipo_exportacao barram inválido; índices ok.
-- veiculo_id resolve em veiculos (mesmo tenant) e está indexado.
-- itens_processo tem unidade_tributaria/quantidade_trib/preco_unitario_trib/
-- numero_lote, com backfill tributável=comercial nos itens históricos.
-- O checklist é derivado de public.corredor_documentos pelo corredor escolhido.
-- ============================================================================
