-- ============================================================================
-- MARGEM PADRÃO DA EMPRESA (2026-09-03)
--
-- Motivo (relato do dono): o Amarildo ESQUECE de informar o % de lucro ao importar a nota de
-- compra. No Delphi havia um campo nas configurações onde cada empresa informa o percentual
-- interno dela, e a tela de compra puxava esse valor. Aqui não havia — o campo nascia em 0, e
-- nota importada com margem 0 vende pelo preço de custo.
--
-- ⚠️ É SUGESTÃO, NÃO IMPOSIÇÃO: o campo continua editável por nota. Há nota que sai com margem
-- diferente (negociação, cliente, produto), e travar o valor no cadastro obrigaria o operador a
-- ir em Configurações toda vez que fugisse do padrão — ele acabaria deixando errado.
--
-- Fica em `config_emitente` (dado COMERCIAL da empresa) e não em `config_nfe`, que guarda
-- padrões FISCAIS (CFOP, CST, cClassTrib). Margem de lucro não é campo de documento fiscal.
--
-- Idempotente. Rodar por tenant: SET search_path TO "<tenant>", public; \i este arquivo
-- Ordem: softhamdev → colorado → cosmos.
-- ============================================================================

ALTER TABLE config_emitente
  ADD COLUMN IF NOT EXISTS margem_padrao_percentual numeric(7,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN config_emitente.margem_padrao_percentual IS
  'Percentual de acrescimo sugerido ao importar nota de compra. Editavel por nota.';

-- ⚠️ ARMADILHA MULTI-TENANT: pg_constraint é GLOBAL. Conferir só o conname faz o 2º tenant
--    PULAR a criação e commitar com a coluna e SEM o CHECK. Escopar por conrelid.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_config_emitente_margem_padrao'
                   AND conrelid = 'config_emitente'::regclass) THEN
    -- Teto de 1000%: não é limite de negócio, é rede contra dedo escorregado. Quem digita 5000
    -- por engano num campo de margem vende a mercadoria por 50x e só descobre na proforma.
    ALTER TABLE config_emitente ADD CONSTRAINT chk_config_emitente_margem_padrao
      CHECK (margem_padrao_percentual >= 0 AND margem_padrao_percentual <= 1000);
  END IF;
END $$;

-- ============================================================================
-- VALIDAÇÃO:
--   SELECT margem_padrao_percentual FROM config_emitente WHERE singleton;
--   -- CHECK barra valor absurdo (tem que FALHAR):
--   UPDATE config_emitente SET margem_padrao_percentual = 5000 WHERE singleton;
-- ============================================================================
