-- ============================================================================
-- AduanExp — COMPRAS (importação de NF-e de ENTRADA). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- NÃO recria o núcleo. REUSA o que já existe em db/fase1_nucleo.sql (aplicado em
-- softhamdev): notas_entrada, notas_entrada_itens, consumo_entrada, v_saldo_entrada.
-- Estoque continua DERIVADO de v_saldo_entrada — a compra é só inserir nota+itens.
--
-- Este script só faz ALTERs idempotentes (3 frentes):
--   1) Cursor NSU da Distribuição DF-e -> colunas em config_emitente (singleton).
--   2) Metadados de importação em notas_entrada (origem, manifestação, vínculo
--      ao financeiro) + SNAPSHOT do emitente do XML (regra 4 — fidelidade fiscal).
--   3) Índices das FKs novas.
--
-- EXCEÇÃO FISCAL (regra 4): notas_entrada.xml_conteudo e os campos de snapshot do
--   emitente são preservados COMO EMITIDOS — NUNCA normalizar via JOIN.
--
-- ISOLAMENTO: nada global novo. Tudo no schema do tenant. config_emitente e
--   notas_entrada já são tabelas do tenant.
--
-- PRÉ-REQUISITOS (já aplicados no tenant): db/fase1_nucleo.sql (notas_entrada,
--   fornecedores) e db/config_emitente_schema.sql (config_emitente singleton) e
--   db/financeiro_schema.sql (fin_contas_pagar — alvo do vínculo opcional).
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/compras_schema.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Este script NÃO faz "SET search_path". O search_path deve apontar p/ o schema
-- do tenant (+ public) ANTES do \i (ver cabeçalho).
-- ----------------------------------------------------------------------------


-- ============================================================================
-- 1) CURSOR NSU da Distribuição DF-e  ->  colunas em config_emitente (singleton)
-- ----------------------------------------------------------------------------
-- DECISÃO: coluna em config_emitente (NÃO tabela própria). A Distribuição DF-e é
-- por CNPJ do EMITENTE; há exatamente 1 emitente por tenant (config_emitente já é
-- singleton). Logo o cursor é atributo 1:1 do emitente -> mora no singleton.
-- Tabela à parte seria satélite de 1 linha sem ganho.
--   dist_ultimo_nsu     = último NSU efetivamente CONSUMIDO (cursor incremental).
--   dist_max_nsu        = maxNSU informado pela SEFAZ no último lote (p/ saber o
--                         quanto falta puxar; não é o consumido).
--   dist_ultimo_nsu_em  = quando o cursor avançou pela última vez (auditoria/UX).
-- ============================================================================
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS dist_ultimo_nsu    bigint NOT NULL DEFAULT 0;
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS dist_max_nsu       bigint NOT NULL DEFAULT 0;
ALTER TABLE config_emitente ADD COLUMN IF NOT EXISTS dist_ultimo_nsu_em timestamptz;

-- ADD CONSTRAINT não tem IF NOT EXISTS no PG -> guard via pg_constraint (idempotente).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_config_emitente_dist_nsu'
      AND conrelid = 'config_emitente'::regclass
  ) THEN
    ALTER TABLE config_emitente
      ADD CONSTRAINT chk_config_emitente_dist_nsu
      CHECK (dist_ultimo_nsu >= 0 AND dist_max_nsu >= 0);
  END IF;
END $$;


-- ============================================================================
-- 2) METADADOS DE IMPORTAÇÃO em notas_entrada
-- ----------------------------------------------------------------------------
-- origem        : como a nota entrou no sistema.
-- manifestacao  : situação da manifestação do destinatário na SEFAZ (NULL = sem
--                 manifestação registrada).
-- conta_pagar_id: vínculo OPCIONAL à conta a pagar gerada da compra (FK indexada).
-- emitente_*    : SNAPSHOT do emitente do XML (regra 4) — independe do registro
--                 em fornecedores (que pode ser editado depois). Fidelidade fiscal.
-- nsu           : NSU do documento na Distribuição (rastreio; NULL p/ CHAVE/MANUAL).
-- ============================================================================
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS origem         varchar(12) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS manifestacao   varchar(16);
-- fin_contas_pagar.id é SERIAL (integer, fiel ao RepOne) → conta_pagar_id é integer, NÃO uuid.
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS conta_pagar_id integer REFERENCES fin_contas_pagar (id);
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS nsu            bigint;

-- SNAPSHOT do emitente do XML (regra 4 — como emitido, nunca normalizar):
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS emitente_cnpj  varchar(18);
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS emitente_nome  varchar(150);
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS emitente_ie    varchar(20);

-- CHECKs dos enums (idempotentes via guard — ADD CONSTRAINT não tem IF NOT EXISTS).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_notas_entrada_origem' AND conrelid = 'notas_entrada'::regclass
  ) THEN
    ALTER TABLE notas_entrada
      ADD CONSTRAINT chk_notas_entrada_origem
      CHECK (origem IN ('DISTRIBUICAO','CHAVE','MANUAL'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_notas_entrada_manifestacao' AND conrelid = 'notas_entrada'::regclass
  ) THEN
    ALTER TABLE notas_entrada
      ADD CONSTRAINT chk_notas_entrada_manifestacao
      CHECK (manifestacao IS NULL OR manifestacao IN
        ('CIENCIA','CONFIRMADA','DESCONHECIMENTO','NAO_REALIZADA'));
  END IF;
END $$;


-- ============================================================================
-- 3) ÍNDICES (FK SEMPRE indexada + buscas da rotina de compras)
-- ============================================================================
-- FK do vínculo financeiro.
CREATE INDEX IF NOT EXISTS idx_notas_entrada_conta_pagar_id ON notas_entrada (conta_pagar_id);
-- Filtro por origem (tela "documentos da distribuição" vs manuais).
CREATE INDEX IF NOT EXISTS idx_notas_entrada_origem ON notas_entrada (origem);
-- "Notas sem manifestação" = fila de ação (índice parcial — poucas linhas).
CREATE INDEX IF NOT EXISTS idx_notas_entrada_sem_manifestacao
    ON notas_entrada (criado_em DESC) WHERE manifestacao IS NULL;
-- Rastreio/dedup por NSU (parcial: só docs vindos da distribuição têm NSU).
CREATE INDEX IF NOT EXISTS idx_notas_entrada_nsu ON notas_entrada (nsu) WHERE nsu IS NOT NULL;
-- Busca por CNPJ do emitente do XML (snapshot) — conferência/auditoria.
CREATE INDEX IF NOT EXISTS idx_notas_entrada_emitente_cnpj ON notas_entrada (emitente_cnpj);

-- ============================================================================
-- FORNECEDOR NA IMPORTAÇÃO — DECISÃO (a): auto-criar/casar pelo CNPJ do emitente.
--   notas_entrada.fornecedor_id continua NOT NULL (invariante do núcleo:
--   memorandos/produtos/v_saldo_entrada dependem dele). O IMPORT (backend) faz
--   SELECT fornecedores por cnpj -> se não achar, INSERT minimal (cnpj+nome do
--   emitente do XML) -> usa o id. NENHUMA mudança de schema é necessária p/ isso.
--   A fidelidade fiscal do emitente fica garantida pelas colunas emitente_* acima
--   (snapshot), independentes de edições futuras no cadastro de fornecedores.
--
--   RESSALVA: fornecedores.cnpj hoje tem ÍNDICE mas NÃO é UNIQUE. O casamento
--   SELECT-or-INSERT é feito pelo backend; se quiser garantir 1 fornecedor por
--   CNPJ no banco, recomendo (passo separado, decisão do dono) um índice único
--   parcial:  CREATE UNIQUE INDEX unq_fornecedores_cnpj ON fornecedores (cnpj)
--             WHERE cnpj IS NOT NULL;
--   NÃO incluído aqui para não alterar tabela de cadastro sem aprovação.
-- ============================================================================

-- ============================================================================
-- FIM. Validar no DEV (softhamdev): colunas dist_* em config_emitente; colunas de
-- import + snapshot em notas_entrada; FK conta_pagar_id indexada; CHECKs de
-- origem/manifestacao barram inválido; v_saldo_entrada continua intacta.
-- ============================================================================
