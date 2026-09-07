-- ============================================================================
-- DEVOLUÇÃO — TRANSPORTADORA e VEÍCULO (2026-08-31)
--
-- Motivo: o espelho (prévia do DANFE) mostrava a faixa TRANSPORTADOR / VOLUMES
-- praticamente vazia — só a modalidade do frete. O João precisa MANDAR esse espelho
-- para o fornecedor, e documento com faixa em branco é documento que gera pergunta.
--
-- A migration de 21/08 (devolucao_transporte) resolveu metade: frete, volumes e pesos.
-- Faltava QUEM leva. Numa coleta reversa a transportadora normalmente é a que o
-- fornecedor manda, então o dado não existe em lugar nenhum do sistema — é digitado.
--
-- ⚠️ Não basta imprimir: estes campos vão para o grupo <transporta>/<veicTransp> do XML.
-- Espelho que mostra o que a nota não carrega é pior que espelho vazio.
--
-- Tamanhos = os do layout NF-e 4.00 (xNome 60, xEnder 60, xMun 60, IE 14, placa 7, RNTC 20).
--
-- Idempotente. Rodar por tenant: SET search_path TO "<tenant>", public; \i este arquivo
-- Ordem: softhamdev → colorado → cosmos.
-- ============================================================================

ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_nome       varchar(60);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_documento  varchar(14);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_ie         varchar(14);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_endereco   varchar(60);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_municipio  varchar(60);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS transportadora_uf         varchar(2);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS veiculo_placa             varchar(7);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS veiculo_uf                varchar(2);
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS veiculo_rntrc             varchar(20);

-- ⚠️ ARMADILHA MULTI-TENANT (lição de 21/08): pg_constraint é GLOBAL. Conferir só o
--    conname faz o 2º tenant PULAR a criação e commitar com a coluna e SEM o CHECK.
--    Sempre escopar por conrelid = 'tabela'::regclass.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendas_locais_veiculo_uf'
                   AND conrelid = 'vendas_locais'::regclass) THEN
    ALTER TABLE vendas_locais ADD CONSTRAINT chk_vendas_locais_veiculo_uf
      CHECK (veiculo_uf IS NULL OR veiculo_uf ~ '^[A-Z]{2}$');
  END IF;
END $$;

-- ============================================================================
-- VALIDAÇÃO:
--   SELECT column_name FROM information_schema.columns
--    WHERE table_schema = current_schema() AND table_name = 'vendas_locais'
--      AND column_name LIKE 'transportadora%' OR column_name LIKE 'veiculo%';
--   -- CHECK barra UF inválida (tem que FALHAR):
--   INSERT INTO vendas_locais (finalidade, data, veiculo_uf) VALUES ('DEVOLUCAO', CURRENT_DATE, 'xx');
-- ============================================================================
