-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- MDF-e · PAGAMENTO DO FRETE (2026-12-11) — grupo infPag (NT 2025.001, rejeição 302)
-- Rodar por tenant (testar no softhamdev ANTES de propagar):
--   SET search_path TO "<tenant>", public;
--   \i db/mdfe_pagamento_2026-12-11.sql
-- Idempotente: pode rodar N vezes. Só ADD COLUMN IF NOT EXISTS + CHECKs nomeados.
-- Não altera dado existente, não dropa nada. Todas as colunas NULLáveis, sem default, sem índice
-- (nenhuma é FK nem campo de busca).
-- Pré-requisito: db/mdfe_fase1_tenant.sql (tabela mdfe).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- O QUE MOTIVOU: a NT 2025.001 torna obrigatório o grupo infPag em MDF-e rodoviário com 1 documento
-- (sem ele a SEFAZ rejeita com 302). O banco não guardava quem paga o frete, o valor do contrato,
-- o componente Frete nem os dados bancários/PIX. Coerência entre campos (ex.: valor_frete <=
-- valor_contrato; indPag a prazo exige parcelas) é validada pelo APP na emissão: o RASCUNHO pode
-- ficar incompleto, por isso tudo é NULL.

-- 0) Guardas
DO $$
BEGIN
  IF current_schema() = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public — rode: SET search_path TO "<tenant>", public;';
  END IF;
  IF to_regclass('mdfe') IS NULL THEN
    RAISE EXCEPTION 'Falta a tabela mdfe neste schema: rode db/mdfe_fase1_tenant.sql antes.';
  END IF;
END $$;

-- 1) Colunas
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_doc            varchar(14);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_nome           varchar(60);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_valor_contrato numeric(15,2);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_valor_frete    numeric(15,2);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_ind            smallint;
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_banco          varchar(3);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_agencia        varchar(10);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_cnpj_ipef      varchar(14);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS pag_pix            varchar(77);

COMMENT ON COLUMN mdfe.pag_doc IS 'infPag/CPF ou CNPJ de quem paga o frete (11 ou 14 digitos, so digitos). NULL = nao informado (app recusa emitir MDF-e rodoviario de 1 documento).';
COMMENT ON COLUMN mdfe.pag_nome IS 'infPag/xNome — nome/razao social de quem paga o frete (XSD <= 60).';
COMMENT ON COLUMN mdfe.pag_valor_contrato IS 'infPag/vContrato — valor total do contrato de transporte (numeric: o pg devolve string, normalizar no app).';
COMMENT ON COLUMN mdfe.pag_valor_frete IS 'infPag/Comp com tpComp = 04 (Frete) — valor do componente Frete.';
COMMENT ON COLUMN mdfe.pag_ind IS 'infPag/indPag: 0 = pagamento a vista, 1 = pagamento a prazo.';
COMMENT ON COLUMN mdfe.pag_banco IS 'infPag/infBanc/codBanco — codigo do banco (3 caracteres).';
COMMENT ON COLUMN mdfe.pag_agencia IS 'infPag/infBanc/codAgencia — codigo da agencia.';
COMMENT ON COLUMN mdfe.pag_cnpj_ipef IS 'infPag/infBanc/CNPJIPEF — CNPJ da instituicao de pagamento eletronico de frete (14 digitos).';
COMMENT ON COLUMN mdfe.pag_pix IS 'infPag/infBanc/PIX — chave PIX (XSD ate 77 caracteres).';

-- 2) CHECKs nomeados (guardados por pg_constraint → idempotente)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('chk_mdfe_pag_doc',
       $c$CHECK (pag_doc IS NULL OR pag_doc ~ '^([0-9]{11}|[0-9]{14})$')$c$),
    ('chk_mdfe_pag_ind',
       $c$CHECK (pag_ind IS NULL OR pag_ind IN (0, 1))$c$),
    ('chk_mdfe_pag_cnpj_ipef',
       $c$CHECK (pag_cnpj_ipef IS NULL OR pag_cnpj_ipef ~ '^[0-9]{14}$')$c$)
  ) v(con, def)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conname = r.con AND conrelid = to_regclass('mdfe')) THEN
      EXECUTE format('ALTER TABLE mdfe ADD CONSTRAINT %I %s', r.con, r.def);
    END IF;
  END LOOP;
END $$;
