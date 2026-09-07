-- ============================================================================
--  IBS/CBS configurável (CST + cClassTrib) — 2026-08-03
--  ---------------------------------------------------------------------------
--  Por que: o par CST/cClassTrib estava FIXO no código (`410` / `410004`).
--  Em 03/08/2026 a homologação da SEFAZ-MS passou a recusar o `410004` — que é o
--  código oficial de "Exportações de bens e serviços" e que autorizou normalmente
--  em 01/08 — devolvendo `999 Rejeicao: Erro nao catalogado`, o mesmo retorno que
--  ela dá para código inexistente. Varredura na faixa 410 naquele dia:
--      410001 bonificações .......... 100 AUTORIZADA
--      410002 transferências ........ 100 AUTORIZADA
--      410004 EXPORTAÇÕES ........... 999
--      410008 livros ................ 999
--      410013 export. combustíveis .. 999
--      410027 export. serviço ....... 999
--  Ou seja: tabela carregada pela metade do lado deles, não regra de exportação.
--  Com o par no banco, a troca é do usuário e não exige deploy quando a SEFAZ mexer.
--
--  ⚠️ O padrão continua sendo 410/410004 — o par fiscalmente CORRETO. Trocar para um
--     código que apenas "autoriza" (410001 = bonificações) faria a nota mentir.
--
--  Idempotente. Rodar em CADA tenant.
-- ============================================================================

DO $$
DECLARE
  s text;
BEGIN
  FOREACH s IN ARRAY ARRAY['softhamdev', 'colorado', 'cosmos'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables
                WHERE table_schema = s AND table_name = 'config_nfe') THEN

      EXECUTE format(
        'ALTER TABLE %I.config_nfe ADD COLUMN IF NOT EXISTS ibscbs_cst varchar(3)', s);
      EXECUTE format(
        'ALTER TABLE %I.config_nfe ADD COLUMN IF NOT EXISTS ibscbs_cclasstrib varchar(6)', s);

      -- Preenche só onde está nulo (não sobrescreve escolha do usuário).
      EXECUTE format(
        'UPDATE %I.config_nfe SET ibscbs_cst = ''410'' WHERE ibscbs_cst IS NULL', s);
      EXECUTE format(
        'UPDATE %I.config_nfe SET ibscbs_cclasstrib = ''410004'' WHERE ibscbs_cclasstrib IS NULL', s);

      RAISE NOTICE 'tenant % : config_nfe ok', s;
    ELSE
      RAISE NOTICE 'tenant % : sem config_nfe — ignorado', s;
    END IF;
  END LOOP;
END $$;

-- Conferência
SELECT n.nspname AS tenant,
       (SELECT count(*) FROM information_schema.columns c
         WHERE c.table_schema = n.nspname AND c.table_name = 'config_nfe'
           AND c.column_name IN ('ibscbs_cst', 'ibscbs_cclasstrib')) AS colunas_novas
  FROM pg_namespace n
 WHERE n.nspname IN ('softhamdev', 'colorado', 'cosmos')
 ORDER BY 1;
