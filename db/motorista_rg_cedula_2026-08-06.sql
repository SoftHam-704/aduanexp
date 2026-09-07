-- ============================================================================
--  motoristas.rg_cedula — documento de identidade do motorista — 2026-08-06
--  ---------------------------------------------------------------------------
--  POR QUE: o campo 36 do MIC ("Documentos anexos") imprime o documento de
--  identidade do motorista. O MIC do Delphi mostra:
--
--      DERLIS ALFREDO GROESSINGER BENITEZ
--      RG 2.335.230  CPF:
--
--  O 2.335.230 é a CÉDULA DE IDENTIDAD paraguaia — motorista paraguaio não tem
--  RG nem CPF (confirmado pelo dono em 06/08/2026). A tabela só tinha `cpf`, e
--  o campo já vinha sendo usado como depósito: ROBERTO ROJAS SANABRIA está com
--  `cpf = '3219492'`, que é cédula, não CPF.
--
--  POR QUE NÃO reaproveitar o `cpf`: a tela aplica `mask: 'cpf'`, que corta em
--  11 dígitos e força 000.000.000-00 — uma cédula de 7 dígitos sai deformada.
--  E o MIC precisa dos DOIS campos separados para imprimir "RG x  CPF: y".
--
--  POR QUE NÃO chamar de `rg`: seria mentira para metade dos motoristas. O campo
--  guarda RG (Brasil) OU Cédula de Identidad (Paraguai) — o nome diz os dois.
--
--  IDEMPOTENTE. Roda POR TENANT:
--     SET search_path TO "<tenant>", public;  \i db/motorista_rg_cedula_2026-08-06.sql
-- ============================================================================

\set ON_ERROR_STOP on
BEGIN;

ALTER TABLE motoristas ADD COLUMN IF NOT EXISTS rg_cedula varchar(30);

COMMENT ON COLUMN motoristas.rg_cedula IS
  'Documento de identidade: RG (Brasil) ou Cédula de Identidad (Paraguai). Campo 36 do MIC.';

-- Migra o que já estava no lugar errado: valor em `cpf` que NÃO é CPF (11 dígitos)
-- é documento de identidade e vai para a coluna nova, liberando o `cpf`.
-- Só age quando `rg_cedula` ainda está vazio — não sobrescreve o que alguém digitou.
UPDATE motoristas
   SET rg_cedula = cpf,
       cpf = NULL,
       atualizado_em = now()
 WHERE rg_cedula IS NULL
   AND NULLIF(cpf, '') IS NOT NULL
   AND length(regexp_replace(cpf, '\D', '', 'g')) <> 11;

\echo '--- motoristas depois ---'
SELECT nome,
       COALESCE(NULLIF(cpf, ''), '—')       AS cpf,
       COALESCE(NULLIF(rg_cedula, ''), '—') AS rg_cedula
  FROM motoristas ORDER BY nome;

COMMIT;
