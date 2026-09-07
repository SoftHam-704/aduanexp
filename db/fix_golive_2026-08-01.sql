-- =============================================================================
-- Correções do War Game pré-go-live — 2026-08-01
-- Fase 2 / D-03 / A-04: numeração fiscal duplicada (processos.numero = nº da NF-e).
-- Só a parte de BANCO. O código (advisory lock + tradução de 23505 em 409) está em
-- backend/src/modules/processos/processos.controller.ts (createProcesso, createMemorando).
-- =============================================================================

-- A-04 — processos.numero (= nº da NF-e, herdado do legado man_lancamento) era obtido por
-- MAX+1 sem lock e SEM UNIQUE: dois usuários concorrentes podiam gravar o mesmo número, e a
-- duplicata só apareceria no balcão da aduana. Índice único garante a invariante no banco,
-- mesmo se o advisory lock do backend falhar ou for contornado (número digitado à mão, corrida
-- entre instâncias da aplicação).
-- JÁ APLICADO nos 3 tenants (softhamdev, colorado, cosmos) no primário em 2026-08-01, após
-- checar que NÃO havia duplicatas pré-existentes (nenhuma encontrada). Este arquivo é o
-- registro em código que faltou em 19/07 (A-08) — reaplicar aqui é só para tenant novo/dev
-- que ainda não tenha rodado esta correção. Rodar por tenant:
--   SET search_path TO "<tenant>", public;
--   \i fix_golive_2026-08-01.sql
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero ON processos (numero);

-- Verificação de duplicata (rodar ANTES de criar o índice num tenant onde ainda não exista):
--   SELECT numero, count(*) FROM processos
--    WHERE numero IS NOT NULL
--    GROUP BY numero HAVING count(*) > 1;
-- Se aparecer alguma linha, PARE — dedup é decisão do dono (qual processo mantém o número),
-- não da IA (ver ledger D-03/R-03). Não rodar o CREATE UNIQUE INDEX até resolver.

-- -----------------------------------------------------------------------------
-- A-04 (RESIDUAL) — o nº EFETIVAMENTE transmitido à SEFAZ não é `numero`, e sim
--   `numero_nota || numero`  (processos.controller.ts:695 → payload em :733).
-- Ou seja: o índice acima sozinho NÃO impedia dois processos de transmitirem o mesmo
-- nNF, bastando alguém preencher o campo "Nº Nota Export." (numero_nota) com valor
-- repetido — coluna que não tinha unique em nenhum DDL. Índice PARCIAL porque
-- numero_nota é opcional (NULL = usa-se `numero`), e NULLs não colidem entre si.
-- Autorizado pelo dono e JÁ APLICADO nos 3 tenants em 2026-08-01 (0 preenchidos, 0 duplicatas).
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero_nota
  ON processos (numero_nota) WHERE numero_nota IS NOT NULL;

-- Verificação prévia equivalente:
--   SELECT numero_nota, count(*) FROM processos
--    WHERE numero_nota IS NOT NULL
--    GROUP BY numero_nota HAVING count(*) > 1;
--
-- NOTA (A-18, decisão em aberto): existirem DOIS campos com semântica de "número da nota"
-- (`numero` e `numero_nota`) é a causa-raiz deste residual. A tabela `numeracao_fiscal`
-- existe e NÃO é usada pela emissão. Unificar a origem do número é decisão do dono.
