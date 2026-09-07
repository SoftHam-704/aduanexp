-- ============================================================================
-- AduanExp — CHAVEAMENTO DE NOTAS
-- ----------------------------------------------------------------------------
-- Reconstrução limpa da rotina "Chaveamento Notas" do legado Delphi
-- (shExport / uChaveamento.pas + tabela CHAVEAMENTOS do Firebird).
--
-- PARA QUE SERVE (ofício do dono, 2026-08-01):
--   "Esse documento é apresentado na SEFAZ para ajudar na conferência se a nota
--    de entrada foi exportada integralmente."
--   A nota da indústria sai com CFOP 5501/6501 — sem ICMS — sob a promessa de
--   exportação (fim específico). O chaveamento é a PROVA, item a item, de que a
--   promessa foi cumprida: cada item da NF-e de exportação apontando para o item
--   exato da nota de compra, com a quantidade tributável.
--
-- O QUE MUDA EM RELAÇÃO AO LEGADO:
--   O legado guardava as notas como TEXTO numa coluna só (CHA_NFS = "16793/16794/…")
--   e reconstruía a lista com uma stored procedure que quebrava a string pelos "/".
--   Consequências que o próprio dono apontou ao rever a tela:
--     • editando um registro, o grid não conseguia filtrar as notas que faziam parte
--       (a relação não existia como dado);
--     • nada impedia a MESMA nota de entrar em dois chaveamentos — ou seja, a mesma
--       exportação declarada duas vezes à SEFAZ.
--   Aqui a relação é real (chaveamento_processos) e o UNIQUE em processo_id fecha
--   a porta da dupla declaração. Regra do dono aplicada hoje a MIC/CRT/Fatura:
--   "em registro novo, só o que ainda não foi usado; editando, só o que é dele".
--
-- SEM COLUNA DE DATA — decisão do dono: "a sequência é controle interno e não
--   precisa ter data". `criado_em` é auditoria, não é a data do documento (a
--   planilha entregue à SEFAZ não traz número nem data, só as 6 colunas).
--
-- Roda POR TENANT:
--   SET search_path TO "<tenant>", public;
--   \i db/chaveamento_2026-08-01.sql
--
-- Idempotente: re-rodar é seguro.
-- ============================================================================

CREATE TABLE IF NOT EXISTS chaveamentos (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  numero     integer     NOT NULL,          -- controle interno, sequencial
  observacao text,
  ativo      boolean     NOT NULL DEFAULT true,
  criado_em  timestamptz NOT NULL DEFAULT now()
);

-- Número é identidade do registro para o operador: não pode repetir.
CREATE UNIQUE INDEX IF NOT EXISTS unq_chaveamento_numero ON chaveamentos (numero);

CREATE TABLE IF NOT EXISTS chaveamento_processos (
  chaveamento_id uuid NOT NULL REFERENCES chaveamentos (id) ON DELETE CASCADE,
  processo_id    uuid NOT NULL REFERENCES processos (id),
  PRIMARY KEY (chaveamento_id, processo_id)
);

-- 🔒 A trava que o legado não tinha: um processo (= uma NF-e de exportação) pertence
--    a NO MÁXIMO UM chaveamento. Sem isto, a mesma nota poderia ser apresentada à
--    SEFAZ em dois lotes distintos, inflando o "exportado" da reconciliação
--    (comprado = exportado + vendido_interno + em_estoque).
CREATE UNIQUE INDEX IF NOT EXISTS unq_chaveamento_processo ON chaveamento_processos (processo_id);

-- FK SEMPRE indexada (CLAUDE.md §3): chaveamento_id já é a 1ª coluna da PK composta.

COMMENT ON TABLE  chaveamentos           IS 'Lote de NF-es de exportação chaveadas — prova de fim específico apresentada à SEFAZ.';
COMMENT ON COLUMN chaveamentos.numero    IS 'Sequencial de controle interno. Não aparece na planilha entregue.';
COMMENT ON TABLE  chaveamento_processos  IS 'Processos (NF-es de exportação) do lote. UNIQUE(processo_id): um processo só entra em um chaveamento.';
