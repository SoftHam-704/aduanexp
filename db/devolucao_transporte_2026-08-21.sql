-- ============================================================================
-- DEVOLUÇÃO — dados de TRANSPORTE (2026-08-21)
--
-- Motivo (retorno da ASTRA, e-mail de Mariana Domingues em 21/08): a NF-e de devolução saiu
-- sem informação de transporte e o fornecedor pediu carta de correção para três coisas:
--   · Frete: opção 1 (por conta do DESTINATÁRIO) — na coleta reversa quem paga é quem recolhe
--   · Peso bruto: a soma das caixas efetivamente devolvidas
--   · Volume: a quantidade de caixas devolvidas
--
-- O builder emitia `transp: { modFrete: 0 }` fixo e NÃO emitia o grupo <vol>. Não é dado que
-- se possa deduzir do XML de origem: numa devolução PARCIAL os volumes que voltam são outros
-- (o fornecedor mandou 91 caixas; voltam as que o operador separou). Por isso são campos do
-- documento, preenchidos por quem embala — o XML só serve de sugestão inicial.
--
-- Idempotente. Rodar por tenant: SET search_path TO "<tenant>", public; \i este arquivo
-- Ordem: softhamdev → colorado → cosmos.
-- ============================================================================

-- modFrete do layout NF-e 4.00:
--   0 = por conta do emitente (remetente)   1 = por conta do destinatário
--   2 = por conta de terceiros   3/4 = transporte próprio   9 = sem transporte
-- Default 1: na devolução/coleta reversa o normal é o fornecedor pagar a coleta. Quem manda
-- é o campo na tela; o default só evita repetir a escolha mais comum.
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS modalidade_frete varchar(1) NOT NULL DEFAULT '1';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendas_locais_modfrete'
                   AND conrelid = 'vendas_locais'::regclass) THEN
    ALTER TABLE vendas_locais ADD CONSTRAINT chk_vendas_locais_modfrete
      CHECK (modalidade_frete IN ('0','1','2','3','4','9'));
  END IF;
END $$;

-- Volumes efetivamente devolvidos. NUMERIC para peso (regra 3 da casa: nunca double).
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS qtd_volumes integer;
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS especie_volumes varchar(60);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS marca_volumes varchar(60);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS peso_bruto numeric(15,3);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS peso_liquido numeric(15,3);

-- ============================================================================
-- VALIDAÇÃO:
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name = 'vendas_locais'
--      AND column_name IN ('modalidade_frete','qtd_volumes','especie_volumes',
--                          'marca_volumes','peso_bruto','peso_liquido');
--   -- CHECK barra modalidade inválida:
--   UPDATE vendas_locais SET modalidade_frete='7' WHERE false;  -- (só para ler o CHECK)
-- ============================================================================
