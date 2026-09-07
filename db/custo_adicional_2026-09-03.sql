-- ============================================================================
-- CUSTO ADICIONAL NA NOTA DE ENTRADA (2026-09-03)
--
-- Motivo (relato do dono sobre o Amarildo, da Cosmos): quando a nota da indústria vem com
-- frete, seguro, IPI ou outras despesas, ele RATEAVA À MÃO esses valores entre os itens para
-- formar um custo final, e só então aplicava o percentual de acréscimo. Sem isso a margem sai
-- sobre o valor do produto puro — e a venda fica barata.
--
-- Medido em dado real: nota 113339 da Colorado, R$ 144,46 de frete que não entraram no custo.
-- A venda saiu de 11.667,96 × 1,08 em vez de 11.812,42 × 1,08 — R$ 156,02 a menos, em silêncio.
--
-- ⚠️ POR QUE UM CAMPO EDITÁVEL, E NÃO SÓ LER O XML: o dono relatou o caso de o caminhão quebrar
-- no trajeto e a manutenção virar despesa da carga. Essa não está em XML nenhum. O campo nasce
-- preenchido com o que a nota trouxer e o operador ajusta — o XML sugere, quem sabe o custo real
-- é quem pagou.
--
-- `custo_adicional`      = o valor TOTAL a ratear (editável)
-- `custo_adicional_xml`  = o que o XML trouxe, guardado para mostrar a origem da sugestão e
--                          permitir "voltar ao valor da nota" depois de o operador ter mexido.
--
-- Idempotente. Rodar por tenant: SET search_path TO "<tenant>", public; \i este arquivo
-- Ordem: softhamdev → colorado → cosmos.
-- ============================================================================

ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS custo_adicional     numeric(15,2) NOT NULL DEFAULT 0;
ALTER TABLE notas_entrada ADD COLUMN IF NOT EXISTS custo_adicional_xml numeric(15,2) NOT NULL DEFAULT 0;

-- Rateio gravado POR ITEM: é ele que sustenta o valor de venda e precisa ser auditável.
-- Recalcular na hora de exibir esconderia divergência de arredondamento — o resíduo do rateio
-- vai no último item, e essa escolha tem que ficar registrada, não ser refeita a cada leitura.
ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS custo_rateado numeric(15,4) NOT NULL DEFAULT 0;

-- ⚠️ ARMADILHA MULTI-TENANT: pg_constraint é GLOBAL. Conferir só o conname faz o 2º tenant
--    PULAR a criação e commitar com a coluna e SEM o CHECK. Escopar por conrelid.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_notas_entrada_custo_adicional'
                   AND conrelid = 'notas_entrada'::regclass) THEN
    -- Negativo seria desconto disfarçado: o desconto do XML já entra abatendo na sugestão.
    ALTER TABLE notas_entrada ADD CONSTRAINT chk_notas_entrada_custo_adicional
      CHECK (custo_adicional >= 0);
  END IF;
END $$;

-- ============================================================================
-- VALIDAÇÃO:
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name = 'notas_entrada'
--      AND column_name LIKE 'custo_adicional%';
--   -- CHECK barra negativo (tem que FALHAR):
--   UPDATE notas_entrada SET custo_adicional = -1 WHERE ativo;
-- ============================================================================
