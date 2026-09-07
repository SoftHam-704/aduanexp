-- ============================================================================
--  Modalidade de frete escolhível + eventos da NF-e (CC-e imprimível) — 2026-08-05
--  ---------------------------------------------------------------------------
--  Pedidos do operador durante o 1º processo real (nº 17313):
--    (2) "Opção de escolher quem pagará o frete (deixe padrão 0-Remetente)"
--    (1) "A carta de correção precisa ser impressa, não apenas registrada"
--
--  IDEMPOTENTE. Roda POR TENANT:
--     SET search_path TO "<tenant>", public;  \i db/frete_e_cce_2026-08-05.sql
-- ============================================================================

\set ON_ERROR_STOP on
BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. processos.modalidade_frete  (modFrete do layout NF-e 4.00)
--    Antes era DERIVADO em nfe-export-payload.ts (`vFrete > 0 ? 1 : 9`) — o
--    operador não tinha como dizer quem paga. Agora é DADO, com default '0'
--    (por conta do Remetente), conforme decisão do dono em 05/08/2026.
--
--    Tabela do layout:
--      0 Remetente (CIF) · 1 Destinatário (FOB) · 2 Terceiros
--      3 Transporte próprio p/ conta do Remetente
--      4 Transporte próprio p/ conta do Destinatário
--      9 Sem ocorrência de transporte
--    char(1) e não smallint: é código de domínio do layout fiscal (que tem '9'
--    fora da sequência), não número sobre o qual se faça aritmética.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE processos
  ADD COLUMN IF NOT EXISTS modalidade_frete char(1) NOT NULL DEFAULT '0';

DO $$ BEGIN
  ALTER TABLE processos ADD CONSTRAINT chk_processos_modalidade_frete
    CHECK (modalidade_frete IN ('0','1','2','3','4','9'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. nfe_eventos — trilha dos eventos da NF-e (CC-e e cancelamento)
--    Motivo: `cartaCorrecao` chamava a ACBr e DESCARTAVA a resposta
--    (`res.json({data: r})` e nada persistido). Sem guardar o id do evento não
--    há como pedir o DACCe depois — GET /nfe/eventos/:eventoId/pdf exige ele.
--
--    `resposta jsonb` guarda o retorno CRU da ACBr: o nome do campo do id do
--    evento não está documentado (o swagger da ACBr não existe no host, ver
--    memória [[uat_golive_2026-08-01]]), então preservamos tudo e extraímos com
--    fallback no código. Se a extração falhar, o dado continua aqui para
--    diagnóstico — nunca se perde o evento por causa de um nome de campo.
--
--    Mesma disciplina da EXCEÇÃO FISCAL do CLAUDE.md (regra 4): o que foi
--    emitido//respondido pela SEFAZ se preserva como veio.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS nfe_eventos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nfe_saida_id     uuid NOT NULL REFERENCES nfes_saida(id) ON DELETE CASCADE,
  tipo             varchar(20)  NOT NULL,          -- 'CCE' | 'CANCELAMENTO'
  acbr_evento_id   varchar(120),                   -- id p/ GET /nfe/eventos/:id/pdf
  sequencia        integer,                        -- nSeqEvento da CC-e (1..20)
  texto            text,                           -- correção / justificativa
  codigo_status    integer,                        -- 135 = evento registrado
  motivo_status    text,
  resposta         jsonb,                          -- retorno cru da ACBr
  criado_em        timestamptz NOT NULL DEFAULT now()
);

-- FK SEMPRE indexada (regra 3 do CLAUDE.md).
CREATE INDEX IF NOT EXISTS ix_nfe_eventos_nfe_saida ON nfe_eventos (nfe_saida_id);
-- Busca "último evento desta nota" (ordem natural da tela).
CREATE INDEX IF NOT EXISTS ix_nfe_eventos_nfe_tipo_data ON nfe_eventos (nfe_saida_id, tipo, criado_em DESC);

COMMIT;

-- ─────────────────────────────────────────────────────────────────────────────
-- CONFERÊNCIA
-- ─────────────────────────────────────────────────────────────────────────────
SELECT 'processos.modalidade_frete' AS objeto,
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = 'processos'
           AND column_name = 'modalidade_frete') AS ok
UNION ALL
SELECT 'nfe_eventos',
       (SELECT count(*) FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = 'nfe_eventos')
UNION ALL
SELECT 'indices nfe_eventos',
       (SELECT count(*) FROM pg_indexes
         WHERE schemaname = current_schema() AND tablename = 'nfe_eventos');
