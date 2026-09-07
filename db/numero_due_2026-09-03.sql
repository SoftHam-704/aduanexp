-- ============================================================================
-- NÚMERO DA DU-E (2026-09-03)
--
-- Motivo (dono, com o legado Delphi à vista): a DU-E tem DOIS identificadores distintos e a
-- aba DUE/CRT só tinha um campo. No Delphi existem os dois, separados:
--     DUE           26BR000610445-0     ← o NÚMERO da declaração
--     Chave da DUE  26CEF164987944      ← a chave de acesso
--
-- Aqui só havia `chave_due`, e o operador acabou usando o campo para OUTRA coisa: nos processos
-- 17337 e 17342 da Colorado ele está preenchido com "RESTANTE DA NOTA FISCAL --". Quando falta o
-- campo certo, o dado não some — ele se instala no campo errado, e passa a sair impresso como
-- se fosse número oficial.
--
-- `registro_exportacao` (RE) fica no schema mas SAI DA TELA: 114 processos, ZERO preenchidos.
-- É do regime anterior à DU-E e não se emite mais. A coluna não é removida porque o builder da
-- NF-e ainda a lê para montar o <nRE> (12 zeros quando vazia, que é o caso real e correto).
--
-- Idempotente. Rodar por tenant: SET search_path TO "<tenant>", public; \i este arquivo
-- Ordem: softhamdev → colorado → cosmos.
-- ============================================================================

-- Formato Siscomex: AABRnnnnnnnnn-D (ex.: 26BR000610445-0). varchar(20) cobre com folga.
ALTER TABLE processos ADD COLUMN IF NOT EXISTS numero_due varchar(20);

COMMENT ON COLUMN processos.numero_due IS
  'Numero da DU-E no Siscomex (ex.: 26BR000610445-0). Diferente de chave_due.';
COMMENT ON COLUMN processos.chave_due IS
  'Chave de acesso da DU-E (ex.: 26CEF164987944). Diferente de numero_due.';

-- ⚠️ ARMADILHA MULTI-TENANT: pg_constraint é GLOBAL. Conferir só o conname faz o 2º tenant
--    PULAR a criação e commitar com a coluna e SEM o CHECK. Escopar por conrelid.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_processos_numero_due'
                   AND conrelid = 'processos'::regclass) THEN
    -- Aceita vazio (a DU-E nasce depois da NF-e) ou o formato do Siscomex. Sem isto, anotação
    -- livre volta a entrar aqui — foi exatamente o que aconteceu com `chave_due`.
    ALTER TABLE processos ADD CONSTRAINT chk_processos_numero_due
      CHECK (numero_due IS NULL OR numero_due = '' OR numero_due ~ '^[0-9]{2}[A-Z]{2}[0-9]{9}-?[0-9]$');
  END IF;
END $$;

-- ============================================================================
-- VALIDAÇÃO:
--   SELECT numero_due, chave_due FROM processos WHERE numero_due IS NOT NULL;
--   -- CHECK barra anotação livre (tem que FALHAR):
--   UPDATE processos SET numero_due = 'RESTANTE DA NOTA' WHERE false;
-- ============================================================================
