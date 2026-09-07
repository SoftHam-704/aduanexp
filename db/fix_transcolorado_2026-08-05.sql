-- ============================================================================
--  Correção do cadastro da COLORADO TRANSPORTES — 2026-08-05
--  ---------------------------------------------------------------------------
--  FONTE: XML de NF-e emitida pela própria transportadora, fornecido pelo dono.
--  Substitui dados que o preflight (db/preflight_colorado_2026-08-05.sql) gravou
--  por INFERÊNCIA: assumi que "empresas do mesmo dono" significava mesmo endereço,
--  e copiei número e CEP da exportadora. Estão na MESMA RUA, em números DIFERENTES.
--
--    <CNPJ>32488581000149</CNPJ>  <IE>284364258</IE>
--    <xNome>COLORADO TRANSPORTES LTDA</xNome>  <xFant>TRANSCOLORADO</xFant>
--    <xLgr>RUA ALEXANDRE GUSMAO</xLgr> <nro>173</nro> <xCpl>SALA B</xCpl>
--    <xBairro>CENTRO</xBairro> <cMun>5006606</cMun> <CEP>79904726</CEP> <UF>MS</UF>
--
--  Estes campos vão para `transporta` da NF-e (faixa TRANSPORTADOR do DANFE) e para
--  o campo 1 do MIC / campo 3 do CRT — documentos que a aduana paraguaia confere.
--  IDEMPOTENTE.
-- ============================================================================
\set ON_ERROR_STOP on
BEGIN;
SET search_path TO colorado, public;

\echo '--- ANTES ---'
SELECT nome, nome_fantasia, numero, cep, inscricao_estadual FROM transportadoras
 WHERE regexp_replace(cnpj,'\D','','g') IN ('32488581000149','01524628000159') ORDER BY nome;

-- COLORADO TRANSPORTES: número e CEP vinham da exportadora (inferência errada minha).
UPDATE transportadoras SET
    numero            = '173',
    cep               = '79904-726',
    nome_fantasia     = 'TRANSCOLORADO',
    inscricao_estadual = '284364258',
    atualizado_em     = now()
 WHERE regexp_replace(cnpj,'\D','','g') = '32488581000149';

-- COMERCIAL EXPORTADORA COLORADO (a própria empresa como transportadora): o CEP
-- também ficou com o 79490-000 errado. O correto é o do config_emitente.
UPDATE transportadoras SET cep = '79904-726', atualizado_em = now()
 WHERE regexp_replace(cnpj,'\D','','g') = '01524628000159';

\echo '--- DEPOIS ---'
SELECT nome, nome_fantasia, endereco, numero, bairro, cep, uf, inscricao_estadual
  FROM transportadoras WHERE regexp_replace(cnpj,'\D','','g') IN ('32488581000149','01524628000159') ORDER BY nome;

COMMIT;
