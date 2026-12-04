-- =====================================================================================
-- APLICADO em 04/12/2026 09:26 (Brasília) — COMMIT 12:26:46 UTC — tenant colorado — Contas a Pagar duplicadas
-- DBA, 04/12/2026. Executado pelo executor scratchpad/exec.js (modo commit) com o corpo da PARTE 2 abaixo,
-- após ensaio com ROLLBACK. Conferência pós-COMMIT OK (dentro da transação e de novo no dado gravado).
--
-- DECISÕES DO DONO (04/12)
--   · "nada foi pago duas vezes no banco" (quem paga é a empresa do Paraguai) → pago nas duas = registro em dobro.
--   · "remova as duplicidades" → a duplicata é CANCELADA (nunca DELETE); conta do XML é a válida.
--   · Data: vale a MAIS ANTIGA (pagamento real); a outra foi relançamento (ex.: 11/11).
--
-- REGRA: válida = conta ligada a notas_entrada.conta_pagar_id. Grupo automático = 1 conta XML + 1 duplicata,
--   mesmo CNPJ, mesmo nº de parcelas, todas as parcelas com valor idêntico e mesmo vencimento.
--
-- O QUE FOI APLICADO
--   A) pago só na duplicata: 10 baixas movidas p/ a parcela gêmea do XML · 8 contas · R$ 24.734,59
--   B) pago só no XML: só cancela · 5 pares · R$ 16.003,25
--   C) pago nas duas: cancela · 193 pares · R$ 784.941,75 · datas antecipadas: 64 (ledger × ledger) + 5 (duplicata
--      do legado, data em fin_parcelas_pagar.data_pagamento) — só com 1 BAIXA no XML, sem estorno, mesmo valor
--   X) aberto nas duas: só cancela · 20 pares · R$ 82.845,28
--   D) órfãs: 12 baixas de gêmeas antecipadas p/ a data da órfã (gêmea única, 1 BAIXA); órfãs intocadas
--   → 59 contas CANCELADAS (228 parcelas, R$ 908.524,87); 81 datas trocadas; 101 parcelas e 52 contas recalculadas;
--     ledger 1.688 linhas / R$ 6.109.172,59 antes e depois; 0 DELETE.
--   Relatório de pagas por mês (antes → depois): 08/26 +9.174,03 · 09/26 −151.149,08 · 10/26 +20.615,33 ·
--     11/26 −663.582,03 · soma −784.941,75 (= registro em dobro do bloco C). 03, 06 e 07/26 inalterados.
--   Backup: colorado._bkp_cp_duplicadas_20261204 — 1.347 linhas: 130 contas, 486 parcelas, 422 baixas,
--     81 trocas de data (_datas), 228 pares (_dup_pares). Apagar após 90 dias de conferência.
--   Reversão: PARTE 8 (não executar sem decisão).
-- =====================================================================================


-- =====================================================================================
-- PARTE 1 — MAPA DOS PARES (leitura). Base de tudo; mesma lógica da PARTE 2.
-- =====================================================================================
/*NO LOAD BALANCE*/
WITH g AS (
  SELECT numero_documento AS doc, valor_total FROM colorado.fin_contas_pagar
   WHERE numero_documento IS NOT NULL AND status <> 'CANCELADO'
   GROUP BY 1,2 HAVING count(*) > 1),
c AS (
  SELECT cp.id, cp.numero_documento AS doc, cp.valor_total,
         EXISTS (SELECT 1 FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS xml,
         regexp_replace(COALESCE((SELECT ne.emitente_cnpj FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id LIMIT 1),
                                 f.cpf_cnpj, ''), '\D', '', 'g') AS cnpj,
         (SELECT count(*) FROM colorado.fin_parcelas_pagar p WHERE p.id_conta_pagar = cp.id) AS np
    FROM colorado.fin_contas_pagar cp
    JOIN g ON g.doc = cp.numero_documento AND g.valor_total = cp.valor_total
    LEFT JOIN colorado.fin_fornecedores f ON f.id = cp.id_fornecedor
   WHERE cp.status <> 'CANCELADO'),
k AS (
  SELECT doc, valor_total, min(id) FILTER (WHERE xml) AS keeper, count(*) FILTER (WHERE xml) AS nx, count(*) AS n,
         count(DISTINCT cnpj) FILTER (WHERE cnpj <> '') AS ncnpj, count(DISTINCT np) AS nnp
    FROM c GROUP BY 1,2),
pr AS (
  SELECT k.doc, k.valor_total, k.keeper, d.id AS dup, a.numero_parcela AS n, a.id AS kp, b.id AS dp,
         a.valor AS kv, b.valor AS dv, a.status AS ks, b.status AS ds, a.data_pagamento AS kdt, b.data_pagamento AS ddt,
         (a.valor = b.valor AND a.data_vencimento = b.data_vencimento) AS casa,
         CASE WHEN a.status='PAGO' AND b.status='PAGO' THEN 'C' WHEN b.status='PAGO' THEN 'A'
              WHEN a.status='PAGO' THEN 'B' ELSE 'X' END AS bloco
    FROM k
    JOIN c d ON d.doc = k.doc AND d.valor_total = k.valor_total AND d.id <> k.keeper
    JOIN colorado.fin_parcelas_pagar a ON a.id_conta_pagar = k.keeper
    JOIN colorado.fin_parcelas_pagar b ON b.id_conta_pagar = d.id AND b.numero_parcela = a.numero_parcela),
grp AS (
  SELECT k.doc, k.valor_total, k.keeper,
         (k.nx = 1 AND k.n = 2 AND k.ncnpj <= 1 AND k.nnp = 1 AND bool_and(pr.casa)) AS auto
    FROM k LEFT JOIN pr USING (doc, valor_total, keeper)
   GROUP BY k.doc, k.valor_total, k.keeper, k.nx, k.n, k.ncnpj, k.nnp)
SELECT CASE WHEN g.auto THEN pr.bloco ELSE 'E' END AS bloco, pr.doc, pr.keeper AS conta_xml, pr.dup AS conta_duplicada,
       pr.n AS parcela, pr.kp AS parcela_xml, pr.dp AS parcela_dup, pr.kv AS valor_xml, pr.dv AS valor_dup,
       pr.ks AS status_xml, pr.ds AS status_dup
  FROM pr JOIN grp g USING (doc, valor_total, keeper)
 ORDER BY 1, pr.doc, pr.n;
-- Esperado em 04/12 (linhas de par): A 10 · B 5 · C 193 · X 20 · E 132 = 360.


-- =====================================================================================
-- PARTE 2 — ESCRITA: 59 grupos automáticos (A, B, C, X) + datas (C e D). Uma transação.
-- =====================================================================================
BEGIN;
SET LOCAL lock_timeout = '10s';        -- operador trabalhando: não fica pendurado num lock dele
SET LOCAL statement_timeout = '120s';

DO $fix$
DECLARE
  n INT; v NUMERIC;
  n_led_antes INT; s_led_antes NUMERIC;
  n_led_depois INT; s_led_depois NUMERIC;
BEGIN
  -- ---------------- mapa congelado dos pares (temp da sessão) ----------------
  CREATE TEMP TABLE _dup_pares ON COMMIT DROP AS
  WITH g AS (
    SELECT numero_documento AS doc, valor_total FROM colorado.fin_contas_pagar
     WHERE numero_documento IS NOT NULL AND status <> 'CANCELADO'
     GROUP BY 1,2 HAVING count(*) > 1),
  c AS (
    SELECT cp.id, cp.numero_documento AS doc, cp.valor_total,
           EXISTS (SELECT 1 FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS xml,
           regexp_replace(COALESCE((SELECT ne.emitente_cnpj FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id LIMIT 1),
                                   f.cpf_cnpj, ''), '\D', '', 'g') AS cnpj,
           (SELECT count(*) FROM colorado.fin_parcelas_pagar p WHERE p.id_conta_pagar = cp.id) AS np
      FROM colorado.fin_contas_pagar cp
      JOIN g ON g.doc = cp.numero_documento AND g.valor_total = cp.valor_total
      LEFT JOIN colorado.fin_fornecedores f ON f.id = cp.id_fornecedor
     WHERE cp.status <> 'CANCELADO'),
  k AS (
    SELECT doc, valor_total, min(id) FILTER (WHERE xml) AS keeper, count(*) FILTER (WHERE xml) AS nx, count(*) AS n,
           count(DISTINCT cnpj) FILTER (WHERE cnpj <> '') AS ncnpj, count(DISTINCT np) AS nnp
      FROM c GROUP BY 1,2),
  pr AS (
    SELECT k.doc, k.valor_total, k.keeper, d.id AS dup, a.numero_parcela AS n, a.id AS kp, b.id AS dp,
           a.valor AS kv, b.valor AS dv, a.status AS ks, b.status AS ds,
           (a.valor = b.valor AND a.data_vencimento = b.data_vencimento) AS casa,
           CASE WHEN a.status='PAGO' AND b.status='PAGO' THEN 'C' WHEN b.status='PAGO' THEN 'A'
                WHEN a.status='PAGO' THEN 'B' ELSE 'X' END AS bloco,
           (SELECT count(*) FROM colorado.fin_baixas_pagar x WHERE x.id_parcela = a.id) AS kled,
           (SELECT count(*) FROM colorado.fin_baixas_pagar x WHERE x.id_parcela = b.id) AS dled,
           (SELECT COALESCE(sum(CASE WHEN x.tipo='BAIXA' THEN x.valor_pago + x.desconto ELSE -(x.valor_pago + x.desconto) END),0)
              FROM colorado.fin_baixas_pagar x WHERE x.id_parcela = b.id) AS dliq
      FROM k
      JOIN c d ON d.doc = k.doc AND d.valor_total = k.valor_total AND d.id <> k.keeper
      JOIN colorado.fin_parcelas_pagar a ON a.id_conta_pagar = k.keeper
      JOIN colorado.fin_parcelas_pagar b ON b.id_conta_pagar = d.id AND b.numero_parcela = a.numero_parcela),
  grp AS (
    SELECT k.doc, k.valor_total, k.keeper,
           (k.nx = 1 AND k.n = 2 AND k.ncnpj <= 1 AND k.nnp = 1 AND bool_and(pr.casa)) AS auto
      FROM k LEFT JOIN pr USING (doc, valor_total, keeper)
     GROUP BY k.doc, k.valor_total, k.keeper, k.nx, k.n, k.ncnpj, k.nnp)
  SELECT pr.* FROM pr JOIN grp USING (doc, valor_total, keeper) WHERE grp.auto;

  -- ---------------- trocas de data (regra do dono: vale a MAIS ANTIGA) ----------------
  -- C: par pago nas duas; cada lado com EXATAMENTE 1 linha de ledger (BAIXA, sem estorno), mesmo valor,
  --    e a baixa da duplicata mais antiga que a do XML → a baixa do XML assume a data da duplicata.
  -- D: órfã com gêmea ÚNICA (1 só parcela candidata no critério valor ±1,00 / vencimento ±25 dias,
  --    não disputada por outra órfã, fora das contas canceladas aqui), gêmea com 1 linha de ledger (BAIXA),
  --    órfã mais antiga → a baixa da gêmea assume a data da órfã. A órfã NÃO é tocada.
  --    Fora por decisão: 943, 996 (gêmea ambígua), 291, 1115, 1116, 1118 (casadas só pelo valor).
  --    Órfãs com mais de uma parcela candidata ficam MANUAIS (não se casa pela lacuna de ids).
  CREATE TEMP TABLE _datas ON COMMIT DROP AS
  SELECT 'C'::text AS origem, m.dp AS ref, kb.id AS id_baixa, kb.data AS data_antiga, db.data AS data_nova,
         m.kp AS id_parcela, m.keeper AS id_conta
    FROM _dup_pares m
    JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE tipo='BAIXA') AS nb, min(id) AS id, min(data) AS data, min(valor_pago) AS vp
                    FROM colorado.fin_baixas_pagar WHERE id_parcela = m.kp) kb ON true
    JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE tipo='BAIXA') AS nb, min(id) AS id, min(data) AS data, min(valor_pago) AS vp
                    FROM colorado.fin_baixas_pagar WHERE id_parcela = m.dp) db ON true
   WHERE m.bloco = 'C' AND kb.n = 1 AND kb.nb = 1 AND db.n = 1 AND db.nb = 1 AND kb.vp = db.vp AND db.data < kb.data
  UNION ALL
  -- L: par do bloco C cuja duplicata é do LEGADO (sem ledger): a data antiga está em fin_parcelas_pagar.data_pagamento
  --    da duplicata. XML com 1 linha de ledger (BAIXA), mesmo valor, legado mais antigo → a baixa do XML assume essa data.
  SELECT 'L', m.dp, kb.id, kb.data, dpp.data_pagamento, m.kp, m.keeper
    FROM _dup_pares m
    JOIN colorado.fin_parcelas_pagar dpp ON dpp.id = m.dp
    JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE tipo='BAIXA') AS nb, min(id) AS id, min(data) AS data, min(valor_pago) AS vp
                    FROM colorado.fin_baixas_pagar WHERE id_parcela = m.kp) kb ON true
   WHERE m.bloco = 'C'
     AND NOT EXISTS (SELECT 1 FROM colorado.fin_baixas_pagar x WHERE x.id_parcela = m.dp)
     AND dpp.data_pagamento IS NOT NULL
     AND kb.n = 1 AND kb.nb = 1 AND kb.vp = dpp.valor_pago AND dpp.data_pagamento < kb.data
  UNION ALL
  SELECT 'D', d.orfa, d.bid, d.data_gemea, d.data_orfa, d.pid, p.id_conta_pagar
    FROM (
      WITH o AS (
        SELECT b.id AS orfa, b.data, b.valor_pago FROM colorado.fin_baixas_pagar b
         WHERE NOT EXISTS (SELECT 1 FROM colorado.fin_parcelas_pagar p WHERE p.id = b.id_parcela)),
      cand AS (
        SELECT o.orfa, p.id AS pid FROM o
          JOIN colorado.fin_parcelas_pagar p ON abs(p.valor - o.valor_pago) <= 1.00 AND abs(p.data_vencimento - o.data) <= 25
          JOIN colorado.fin_contas_pagar cp ON cp.id = p.id_conta_pagar
         WHERE cp.status <> 'CANCELADO' AND cp.id NOT IN (SELECT dup FROM _dup_pares)),
      uni AS (SELECT orfa, min(pid) AS pid FROM cand GROUP BY orfa HAVING count(*) = 1)
      SELECT o.orfa, o.data AS data_orfa, u.pid, l.id AS bid, l.data AS data_gemea
        FROM o JOIN uni u USING (orfa)
        JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE tipo='BAIXA') AS nb, min(id) AS id, min(data) AS data
                        FROM colorado.fin_baixas_pagar WHERE id_parcela = u.pid) l ON true
       WHERE o.orfa NOT IN (943, 996, 291, 1115, 1116, 1118)
         AND (SELECT count(DISTINCT c2.orfa) FROM cand c2 WHERE c2.pid = u.pid) = 1
         AND l.n = 1 AND l.nb = 1
         AND o.data < l.data) d
    JOIN colorado.fin_parcelas_pagar p ON p.id = d.pid;

  -- snapshot de status das parcelas do XML (pós-condição: nenhuma PAGO vira ABERTO)
  CREATE TEMP TABLE _st_antes ON COMMIT DROP AS
  SELECT p.id, p.status FROM colorado.fin_parcelas_pagar p
   WHERE p.id IN (SELECT kp FROM _dup_pares UNION SELECT id_parcela FROM _datas);

  -- trava o universo
  PERFORM 1 FROM colorado.fin_contas_pagar
   WHERE id IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares UNION SELECT id_conta FROM _datas) FOR UPDATE;
  PERFORM 1 FROM colorado.fin_parcelas_pagar
   WHERE id_conta_pagar IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares UNION SELECT id_conta FROM _datas) FOR UPDATE;
  PERFORM 1 FROM colorado.fin_baixas_pagar WHERE id IN (SELECT id_baixa FROM _datas) FOR UPDATE;

  -- ---------------- PRÉ-CONDIÇÕES (contagem exata do levantamento de 04/12) ----------------
  IF to_regclass('colorado._bkp_cp_duplicadas_20261204') IS NOT NULL THEN
    RAISE EXCEPTION 'PRE: backup colorado._bkp_cp_duplicadas_20261204 já existe — script já rodou?';
  END IF;
  SELECT count(DISTINCT dup) INTO n FROM _dup_pares;            IF n <> 59  THEN RAISE EXCEPTION 'PRE: esperava 59 duplicatas, achei %', n; END IF;
  SELECT count(DISTINCT keeper) INTO n FROM _dup_pares;         IF n <> 59  THEN RAISE EXCEPTION 'PRE: esperava 59 contas do XML, achei %', n; END IF;
  SELECT count(*) INTO n FROM _dup_pares;                       IF n <> 228 THEN RAISE EXCEPTION 'PRE: esperava 228 pares, achei %', n; END IF;
  SELECT count(*), COALESCE(sum(dv),0) INTO n, v FROM _dup_pares WHERE bloco='A';
  IF n <> 10 OR v <> 24734.59 THEN RAISE EXCEPTION 'PRE A: esperava 10 pares / 24734.59, achei % / %', n, v; END IF;
  SELECT count(*), COALESCE(sum(dv),0) INTO n, v FROM _dup_pares WHERE bloco='B';
  IF n <> 5 OR v <> 16003.25 THEN RAISE EXCEPTION 'PRE B: esperava 5 pares / 16003.25, achei % / %', n, v; END IF;
  SELECT count(*), COALESCE(sum(dv),0) INTO n, v FROM _dup_pares WHERE bloco='C';
  IF n <> 193 OR v <> 784941.75 THEN RAISE EXCEPTION 'PRE C: esperava 193 pares / 784941.75, achei % / %', n, v; END IF;
  SELECT count(*), COALESCE(sum(dv),0) INTO n, v FROM _dup_pares WHERE bloco='X';
  IF n <> 20 OR v <> 82845.28 THEN RAISE EXCEPTION 'PRE X: esperava 20 pares / 82845.28, achei % / %', n, v; END IF;
  SELECT count(*) INTO n FROM _dup_pares WHERE bloco='A' AND (kled <> 0 OR dled = 0 OR dliq < kv - 0.01);
  IF n <> 0 THEN RAISE EXCEPTION 'PRE A: % par(es) com ledger inesperado ou baixa que não quita a parcela do XML', n; END IF;
  SELECT COALESCE(sum(dled),0) INTO n FROM _dup_pares WHERE bloco='A';
  IF n <> 10 THEN RAISE EXCEPTION 'PRE A: esperava 10 linhas de ledger a mover, achei %', n; END IF;
  SELECT count(*) INTO n FROM _datas WHERE origem='C';          IF n <> 64 THEN RAISE EXCEPTION 'PRE C-datas: esperava 64 trocas, achei %', n; END IF;
  SELECT count(*) INTO n FROM _datas WHERE origem='L';          IF n <> 5  THEN RAISE EXCEPTION 'PRE C-legado-datas: esperava 5 trocas, achei %', n; END IF;
  SELECT count(*) INTO n FROM _datas WHERE origem='D';          IF n <> 12 THEN RAISE EXCEPTION 'PRE D-datas: esperava 12 trocas, achei %', n; END IF;
  SELECT count(*) - count(DISTINCT id_baixa) INTO n FROM _datas;
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: % baixa(s) com duas trocas de data', n; END IF;
  SELECT count(*) INTO n FROM _datas WHERE origem='D'
     AND id_conta IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares);
  IF n <> 0 THEN RAISE EXCEPTION 'PRE D: % gêmea(s) de órfã dentro dos 59 grupos', n; END IF;
  SELECT count(*) INTO n FROM _datas WHERE data_nova >= data_antiga;
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: % troca(s) que não antecipam a data', n; END IF;
  SELECT count(*) INTO n FROM colorado.livro_caixa_lancamentos WHERE origem = 'CP';
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: % lançamento(s) CP no livro caixa — o script não os trata', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_contas_pagar WHERE id IN (SELECT dup FROM _dup_pares) AND status = 'CANCELADO';
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: % duplicata(s) já CANCELADA(s)', n; END IF;

  SELECT count(*), COALESCE(sum(valor_pago),0) INTO n_led_antes, s_led_antes FROM colorado.fin_baixas_pagar;

  -- ---------------- BACKUP (antes de qualquer UPDATE) ----------------
  CREATE TABLE colorado._bkp_cp_duplicadas_20261204 (
    tabela     TEXT      NOT NULL,
    id         INTEGER   NOT NULL,
    linha      JSONB     NOT NULL,
    copiado_em TIMESTAMP NOT NULL DEFAULT now(),
    PRIMARY KEY (tabela, id));
  INSERT INTO colorado._bkp_cp_duplicadas_20261204 (tabela, id, linha)
  SELECT 'fin_contas_pagar', cp.id, to_jsonb(cp) FROM colorado.fin_contas_pagar cp
   WHERE cp.id IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares UNION SELECT id_conta FROM _datas);
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 130 THEN RAISE EXCEPTION 'BKP: esperava 130 contas (118 + 12 do D), copiei %', n; END IF;
  INSERT INTO colorado._bkp_cp_duplicadas_20261204 (tabela, id, linha)
  SELECT 'fin_parcelas_pagar', p.id, to_jsonb(p) FROM colorado.fin_parcelas_pagar p
   WHERE p.id_conta_pagar IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares UNION SELECT id_conta FROM _datas);
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'BKP: % parcelas copiadas', n;
  IF n < 468 THEN RAISE EXCEPTION 'BKP: esperava >= 468 parcelas (456 + as das 12 contas do D), copiei %', n; END IF;
  INSERT INTO colorado._bkp_cp_duplicadas_20261204 (tabela, id, linha)
  SELECT 'fin_baixas_pagar', b.id, to_jsonb(b) FROM colorado.fin_baixas_pagar b
   WHERE b.id_parcela IN (SELECT id FROM colorado.fin_parcelas_pagar
                           WHERE id_conta_pagar IN (SELECT keeper FROM _dup_pares UNION SELECT dup FROM _dup_pares UNION SELECT id_conta FROM _datas));
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'BKP: % baixas copiadas', n;
  SELECT count(*) INTO n FROM _datas d WHERE NOT EXISTS (SELECT 1 FROM colorado._bkp_cp_duplicadas_20261204 k
                                                          WHERE k.tabela='fin_baixas_pagar' AND k.id = d.id_baixa);
  IF n <> 0 THEN RAISE EXCEPTION 'BKP: % baixa(s) com data a trocar fora do backup', n; END IF;
  -- a tabela de trocas também fica registrada (é o que permite desfazer só as datas)
  INSERT INTO colorado._bkp_cp_duplicadas_20261204 (tabela, id, linha)
  SELECT '_datas', id_baixa, to_jsonb(d) FROM _datas d;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 81 THEN RAISE EXCEPTION 'BKP: esperava 81 trocas de data, registrei %', n; END IF;
  -- e o mapa dos 228 pares (id = parcela da duplicata) — base da conferência depois do COMMIT
  INSERT INTO colorado._bkp_cp_duplicadas_20261204 (tabela, id, linha)
  SELECT '_dup_pares', dp, to_jsonb(m) FROM _dup_pares m;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 228 THEN RAISE EXCEPTION 'BKP: esperava 228 pares, registrei %', n; END IF;

  -- ---------------- A) move a baixa da duplicata para a parcela gêmea do XML ----------------
  UPDATE colorado.fin_baixas_pagar b
     SET id_parcela  = m.kp,
         observacoes = trim(COALESCE(b.observacoes, '') || ' [04/12/2026 DBA: movida da conta duplicada '
                            || m.dup || ', parcela ' || m.dp || ', para a conta do XML ' || m.keeper || ']')
    FROM _dup_pares m
   WHERE m.bloco = 'A' AND b.id_parcela = m.dp;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 10 THEN RAISE EXCEPTION 'A: esperava mover 10 linhas de ledger, movi %', n; END IF;

  -- ---------------- C/D) data mais antiga ----------------
  UPDATE colorado.fin_baixas_pagar b
     SET data        = d.data_nova,
         observacoes = trim(COALESCE(b.observacoes, '') || ' [04/12/2026 DBA: data ' || to_char(d.data_antiga,'DD/MM/YYYY')
                            || ' -> ' || to_char(d.data_nova,'DD/MM/YYYY') || ', vale a mais antiga (' ||
                            CASE d.origem WHEN 'C' THEN 'baixa da conta duplicada, parcela ' WHEN 'L' THEN 'pagamento do legado na conta duplicada, parcela ' ELSE 'baixa órfã ' END || d.ref || ')]')
    FROM _datas d
   WHERE b.id = d.id_baixa AND b.data = d.data_antiga;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 81 THEN RAISE EXCEPTION 'C/L/D: esperava 81 datas trocadas, troquei %', n; END IF;

  -- ---------------- recálculo das parcelas tocadas (regra de recomputeParcelaFromLedger) ----------------
  UPDATE colorado.fin_parcelas_pagar p
     SET valor_pago     = l.pago,
         status         = CASE WHEN l.quitada THEN 'PAGO' ELSE 'ABERTO' END,
         data_pagamento = CASE WHEN l.quitada THEN l.ult END
    FROM (
      SELECT p2.id,
             COALESCE(sum(CASE WHEN b.tipo='BAIXA' THEN b.valor_pago ELSE -b.valor_pago END),0) AS pago,
             max(b.data) FILTER (WHERE b.tipo='BAIXA') AS ult,
             (COALESCE(sum(CASE WHEN b.tipo='BAIXA' THEN b.valor_pago + b.desconto ELSE -(b.valor_pago + b.desconto) END),0) >= p2.valor - 0.01
              AND COALESCE(sum(CASE WHEN b.tipo='BAIXA' THEN b.valor_pago + b.desconto ELSE -(b.valor_pago + b.desconto) END),0) > 0) AS quitada
        FROM colorado.fin_parcelas_pagar p2
        LEFT JOIN colorado.fin_baixas_pagar b ON b.id_parcela = p2.id
       WHERE p2.id IN (SELECT kp FROM _dup_pares WHERE bloco='A' UNION SELECT dp FROM _dup_pares WHERE bloco='A'
                       UNION SELECT id_parcela FROM _datas)
       GROUP BY p2.id, p2.valor) l
   WHERE p.id = l.id;
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 101 THEN RAISE EXCEPTION 'REC: esperava recalcular 101 parcelas (20 do A + 81 das datas), recalculei %', n; END IF;

  -- ---------------- recálculo das contas válidas tocadas (regra de recomputeContaFromParcelas) ----------------
  UPDATE colorado.fin_contas_pagar cp
     SET valor_pago     = t.total_pago,
         status         = CASE WHEN t.total > 0 AND t.total = t.pagas THEN 'PAGO' ELSE 'ABERTO' END,
         data_pagamento = CASE WHEN t.total > 0 AND t.total = t.pagas THEN t.ult ELSE NULL END
    FROM (SELECT id_conta_pagar, count(*) AS total, count(*) FILTER (WHERE status='PAGO') AS pagas,
                 COALESCE(sum(valor_pago),0) AS total_pago, max(data_pagamento) AS ult
            FROM colorado.fin_parcelas_pagar
           WHERE id_conta_pagar IN (SELECT keeper FROM _dup_pares WHERE bloco='A' UNION SELECT id_conta FROM _datas)
           GROUP BY id_conta_pagar) t
   WHERE cp.id = t.id_conta_pagar;
  GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'REC: % contas válidas recalculadas', n;

  -- ---------------- A + B + C + X) a duplicata vira CANCELADO (sem DELETE; ledger preservado) ----------------
  UPDATE colorado.fin_contas_pagar cp
     SET valor_pago  = COALESCE((SELECT sum(valor_pago) FROM colorado.fin_parcelas_pagar WHERE id_conta_pagar = cp.id),0),
         status      = 'CANCELADO',
         observacoes = trim(COALESCE(cp.observacoes,'') || ' [04/12/2026 DBA: cancelada — duplicata da conta do XML '
                            || (SELECT DISTINCT keeper FROM _dup_pares WHERE dup = cp.id) || ']')
   WHERE cp.id IN (SELECT dup FROM _dup_pares);
  GET DIAGNOSTICS n = ROW_COUNT; IF n <> 59 THEN RAISE EXCEPTION 'CANCELA: esperava 59 duplicatas, cancelei %', n; END IF;

  -- ---------------- PÓS-CONDIÇÕES ----------------
  SELECT count(*), COALESCE(sum(valor_pago),0) INTO n_led_depois, s_led_depois FROM colorado.fin_baixas_pagar;
  IF n_led_depois <> n_led_antes OR s_led_depois <> s_led_antes THEN
    RAISE EXCEPTION 'POS: ledger mudou (% / % -> % / %)', n_led_antes, s_led_antes, n_led_depois, s_led_depois;
  END IF;
  SELECT count(*) INTO n FROM _st_antes s JOIN colorado.fin_parcelas_pagar p ON p.id = s.id
   WHERE s.status = 'PAGO' AND p.status <> 'PAGO';
  IF n <> 0 THEN RAISE EXCEPTION 'POS: % parcela(s) PAGO viraram ABERTO', n; END IF;
  SELECT count(*) INTO n FROM _dup_pares m JOIN colorado.fin_parcelas_pagar p ON p.id = m.kp
   WHERE m.bloco IN ('A','B','C') AND p.status <> 'PAGO';
  IF n <> 0 THEN RAISE EXCEPTION 'POS: % parcela(s) do XML ABERTO apesar de paga em uma das contas', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_baixas_pagar WHERE id_parcela IN (SELECT dp FROM _dup_pares WHERE bloco='A');
  IF n <> 0 THEN RAISE EXCEPTION 'POS: % linha(s) de ledger ainda na parcela da duplicata (bloco A)', n; END IF;
  SELECT count(*) INTO n FROM _datas d JOIN colorado.fin_parcelas_pagar p ON p.id = d.id_parcela
   WHERE p.data_pagamento IS DISTINCT FROM d.data_nova;
  IF n <> 0 THEN RAISE EXCEPTION 'POS: % parcela(s) com data_pagamento diferente da data nova', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_contas_pagar cp
   WHERE cp.id IN (SELECT keeper FROM _dup_pares UNION SELECT id_conta FROM _datas)
     AND abs(COALESCE(cp.valor_pago,0) - (SELECT COALESCE(sum(valor_pago),0) FROM colorado.fin_parcelas_pagar WHERE id_conta_pagar = cp.id)) > 0.005;
  IF n <> 0 THEN RAISE EXCEPTION 'POS: % conta(s) válida(s) com valor_pago incoerente', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_contas_pagar WHERE id IN (SELECT dup FROM _dup_pares) AND status = 'CANCELADO';
  IF n <> 59 THEN RAISE EXCEPTION 'POS: esperava 59 duplicatas CANCELADAS, achei %', n; END IF;
  SELECT count(*) INTO n FROM (SELECT 1 FROM colorado.fin_contas_pagar
                                WHERE numero_documento IS NOT NULL AND status <> 'CANCELADO'
                                GROUP BY numero_documento, valor_total HAVING count(*) > 1) x;
  IF n <> 35 THEN RAISE EXCEPTION 'POS: esperava 35 grupos restantes (bloco E), achei %', n; END IF;

  RAISE NOTICE 'OK: A=10 baixas movidas; 81 datas antecipadas (C=64, C-legado=5, D=12); 59 duplicatas canceladas; ledger intacto (% linhas, R$ %).',
               n_led_depois, s_led_depois;
END $fix$;

COMMIT;


-- =====================================================================================
-- PARTE 3 — BLOCO C: DATAS DA BAIXA NAS DUAS CONTAS (leitura; estado ANTES da PARTE 2).
-- data_pagamento da parcela = data da última baixa (ledger) ou a do legado, quando migrada.
-- =====================================================================================
/*NO LOAD BALANCE*/
WITH g AS (
  SELECT numero_documento AS doc, valor_total FROM colorado.fin_contas_pagar
   WHERE numero_documento IS NOT NULL AND status <> 'CANCELADO' GROUP BY 1,2 HAVING count(*) > 1),
c AS (
  SELECT cp.id, cp.numero_documento AS doc, cp.valor_total,
         EXISTS (SELECT 1 FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS xml,
         regexp_replace(COALESCE((SELECT ne.emitente_cnpj FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id LIMIT 1),
                                 f.cpf_cnpj, ''), '\D', '', 'g') AS cnpj,
         (SELECT count(*) FROM colorado.fin_parcelas_pagar p WHERE p.id_conta_pagar = cp.id) AS np
    FROM colorado.fin_contas_pagar cp
    JOIN g ON g.doc = cp.numero_documento AND g.valor_total = cp.valor_total
    LEFT JOIN colorado.fin_fornecedores f ON f.id = cp.id_fornecedor
   WHERE cp.status <> 'CANCELADO'),
k AS (
  SELECT doc, valor_total, min(id) FILTER (WHERE xml) AS keeper, count(*) FILTER (WHERE xml) AS nx, count(*) AS n,
         count(DISTINCT cnpj) FILTER (WHERE cnpj <> '') AS ncnpj, count(DISTINCT np) AS nnp FROM c GROUP BY 1,2),
pr AS (
  SELECT k.doc, k.valor_total, k.keeper, d.id AS dup, a.numero_parcela AS n, a.id AS kp, b.id AS dp,
         a.status AS ks, b.status AS ds, a.data_pagamento AS kdt, b.data_pagamento AS ddt,
         (a.valor = b.valor AND a.data_vencimento = b.data_vencimento) AS casa
    FROM k
    JOIN c d ON d.doc = k.doc AND d.valor_total = k.valor_total AND d.id <> k.keeper
    JOIN colorado.fin_parcelas_pagar a ON a.id_conta_pagar = k.keeper
    JOIN colorado.fin_parcelas_pagar b ON b.id_conta_pagar = d.id AND b.numero_parcela = a.numero_parcela),
grp AS (
  SELECT k.doc, k.valor_total, k.keeper,
         (k.nx = 1 AND k.n = 2 AND k.ncnpj <= 1 AND k.nnp = 1 AND bool_and(pr.casa)) AS auto
    FROM k LEFT JOIN pr USING (doc, valor_total, keeper)
   GROUP BY k.doc, k.valor_total, k.keeper, k.nx, k.n, k.ncnpj, k.nnp)
SELECT CASE WHEN g.auto THEN 'C' ELSE 'E' END AS bloco, pr.doc, pr.keeper AS conta_xml, pr.dup AS conta_duplicada, pr.n AS parcela,
       pr.kdt AS data_xml, pr.ddt AS data_duplicada,
       CASE WHEN pr.kdt = pr.ddt THEN 'igual' WHEN pr.ddt < pr.kdt THEN 'duplicada mais antiga' ELSE 'XML mais antiga' END AS comparacao,
       abs(pr.kdt - pr.ddt) AS dif_dias,
       (to_char(pr.kdt,'YYYY-MM') <> to_char(pr.ddt,'YYYY-MM')) AS muda_mes
  FROM pr JOIN grp g USING (doc, valor_total, keeper)
 WHERE pr.ks = 'PAGO' AND pr.ds = 'PAGO'
 ORDER BY 1, dif_dias DESC, pr.doc, pr.n;
-- Resumo 04/12:
--   C (automático, 193 pares): 54 iguais · 139 diferentes · duplicada mais antiga 69 · XML mais antiga 70 ·
--     maior diferença 246 dias (doc 42365: XML 11/11/2026 × duplicata 10/03/2026) · média 31,8 dias nos diferentes ·
--     41 acima de 30 dias · 104 em meses diferentes.
--   E (90 pares pagos nas duas, fora da escrita): 25 iguais · 65 diferentes · maior diferença 84 dias · 38 em meses diferentes.


-- =====================================================================================
-- PARTE 4 — BLOCO D: 51 BAIXAS ÓRFÃS (R$ 302.197,38) — mapa (leitura; a troca de data das 12 elegíveis está na PARTE 2).
-- Eram de contas duplicadas EXCLUÍDAS (deleteContaPagar não apagava o ledger). Todas as gêmeas: PAGO.
-- =====================================================================================
/*NO LOAD BALANCE*/
WITH o AS (
  SELECT b.id AS baixa_orfa, b.id_parcela AS parcela_apagada, b.data AS data_real, b.valor_pago, b.created_at
    FROM colorado.fin_baixas_pagar b
   WHERE NOT EXISTS (SELECT 1 FROM colorado.fin_parcelas_pagar p WHERE p.id = b.id_parcela)),
m AS (
  SELECT o.baixa_orfa, p.id AS parcela_gemea, p.id_conta_pagar AS conta_gemea, p.status, p.data_pagamento AS data_registrada,
         row_number() OVER (PARTITION BY o.baixa_orfa
                            ORDER BY abs(p.valor - o.valor_pago) + abs(p.data_vencimento - o.data_real) / 1000.0) AS rk
    FROM o JOIN colorado.fin_parcelas_pagar p
      ON abs(p.valor - o.valor_pago) <= 1.00 AND abs(p.data_vencimento - o.data_real) <= 25)
SELECT o.baixa_orfa, o.parcela_apagada, o.valor_pago, o.data_real, o.created_at AS lancada_em,
       COALESCE(m.conta_gemea, CASE WHEN o.baixa_orfa = 291 THEN 706 END)    AS conta_gemea,
       COALESCE(m.parcela_gemea, CASE WHEN o.baixa_orfa = 291 THEN 2326 END) AS parcela_gemea,
       cp.numero_documento, p.status, p.data_pagamento AS data_registrada,
       CASE WHEN o.data_real = p.data_pagamento THEN 'igual'
            WHEN o.data_real < p.data_pagamento THEN 'real mais antiga' ELSE 'registrada mais antiga' END AS comparacao,
       abs(p.data_pagamento - o.data_real) AS dif_dias
  FROM o
  LEFT JOIN m ON m.baixa_orfa = o.baixa_orfa AND m.rk = 1
  LEFT JOIN colorado.fin_parcelas_pagar p ON p.id = COALESCE(m.parcela_gemea, CASE WHEN o.baixa_orfa = 291 THEN 2326 END)
  LEFT JOIN colorado.fin_contas_pagar cp ON cp.id = p.id_conta_pagar
 ORDER BY o.parcela_apagada;
-- Notas:
--   · 291 → conta 706 parcela 2326 (doc 2015923): par fixado à mão (valor difere R$ 3,00; confirmado pela lacuna de ids).
--   · 1115, 1116, 1118 casam por valor com gêmeas pagas em 16/10 (vencimento > 25 dias): a órfã de 11/11 já era
--     registro em dobro feito na duplicata — aqui a data "real" é a da gêmea (16/10), não a da órfã.
--   · 943 e 996 (1.408,43 em 06/11) apontam ambas para 925/3148; pela lacuna de ids, 943 é da conta excluída 883/884
--     → gêmea provável 911 (doc 905655). Conferir antes de qualquer correção de data.
--   Resumo: 51 órfãs · 48 com gêmea nesta consulta (47 pelo critério + 291 fixado), todas PAGO · 11 com data igual ·
--   37 diferentes (35 com a data real mais antiga, 2 com a registrada mais antiga) · maior diferença 78 dias ·
--   21 mudam de mês. As 3 sem gêmea aqui (1115, 1116, 1118) são o caso descrito acima.
--   NÃO apagar as órfãs: são a prova da data real. Com a FK NOT VALID da PARTE 6 elas continuam toleradas.


-- =====================================================================================
-- PARTE 5 — BLOCO E: 35 GRUPOS PARA OLHO HUMANO (leitura). Fora do script de escrita.
-- =====================================================================================
/*NO LOAD BALANCE*/
WITH g AS (
  SELECT numero_documento AS doc, valor_total FROM colorado.fin_contas_pagar
   WHERE numero_documento IS NOT NULL AND status <> 'CANCELADO' GROUP BY 1,2 HAVING count(*) > 1),
c AS (
  SELECT cp.id, cp.numero_documento AS doc, cp.valor_total,
         EXISTS (SELECT 1 FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id) AS xml,
         regexp_replace(COALESCE((SELECT ne.emitente_cnpj FROM colorado.notas_entrada ne WHERE ne.conta_pagar_id = cp.id LIMIT 1),
                                 f.cpf_cnpj, ''), '\D', '', 'g') AS cnpj,
         (SELECT count(*) FROM colorado.fin_parcelas_pagar p WHERE p.id_conta_pagar = cp.id) AS np
    FROM colorado.fin_contas_pagar cp
    JOIN g ON g.doc = cp.numero_documento AND g.valor_total = cp.valor_total
    LEFT JOIN colorado.fin_fornecedores f ON f.id = cp.id_fornecedor
   WHERE cp.status <> 'CANCELADO'),
k AS (
  SELECT doc, valor_total, min(id) FILTER (WHERE xml) AS keeper, count(*) FILTER (WHERE xml) AS nx, count(*) AS n,
         count(DISTINCT cnpj) FILTER (WHERE cnpj <> '') AS ncnpj, count(DISTINCT np) AS nnp FROM c GROUP BY 1,2),
pr AS (
  SELECT k.doc, k.valor_total, k.keeper, a.valor AS kv, b.valor AS dv, a.data_vencimento AS kvenc, b.data_vencimento AS dvenc,
         CASE WHEN a.status='PAGO' AND b.status='PAGO' THEN 'C' WHEN b.status='PAGO' THEN 'A'
              WHEN a.status='PAGO' THEN 'B' ELSE 'X' END AS bloco
    FROM k
    JOIN c d ON d.doc = k.doc AND d.valor_total = k.valor_total AND d.id <> k.keeper
    JOIN colorado.fin_parcelas_pagar a ON a.id_conta_pagar = k.keeper
    JOIN colorado.fin_parcelas_pagar b ON b.id_conta_pagar = d.id AND b.numero_parcela = a.numero_parcela)
SELECT k.doc, k.keeper AS conta_xml,
       (SELECT string_agg(c.id::text, ',' ORDER BY c.id) FROM c WHERE c.doc = k.doc AND c.valor_total = k.valor_total AND c.id <> k.keeper) AS duplicatas,
       concat_ws('; ',
         CASE WHEN k.nx <> 1 THEN 'contas ligadas ao XML: ' || k.nx END,
         CASE WHEN k.n > 2 THEN k.n || ' contas no grupo' END,
         CASE WHEN k.ncnpj > 1 THEN 'CNPJ divergente' END,
         CASE WHEN k.nnp > 1 THEN 'nº de parcelas diferente' END,
         CASE WHEN k.nnp = 1 AND bool_or(pr.kv <> pr.dv) THEN 'valor da parcela difere (máx R$ ' || max(abs(pr.kv - pr.dv)) || ')' END,
         CASE WHEN k.nnp = 1 AND bool_or(pr.kvenc <> pr.dvenc) THEN 'vencimento difere' END) AS motivo,
       string_agg(DISTINCT pr.bloco, '') AS tipos_de_par
  FROM k LEFT JOIN pr USING (doc, valor_total, keeper)
 GROUP BY k.doc, k.valor_total, k.keeper, k.nx, k.n, k.ncnpj, k.nnp
HAVING NOT (k.nx = 1 AND k.n = 2 AND k.ncnpj <= 1 AND k.nnp = 1
            AND COALESCE(bool_and(pr.kv = pr.dv AND pr.kvenc = pr.dvenc), false))
 ORDER BY motivo, k.doc;
-- Esperado: 35 grupos. CNPJ divergente: 101307, 101371, 20522, 706607 (legado × XML; conferir se é a mesma nota).
--   3 contas + nº de parcelas diferente: 2361226 (811 XML; 733 e 734 manuais).
--   Valor/vencimento: os outros 30 — maioria centavos de rateio (manual dividiu em partes iguais, XML traz o boleto);
--   divergências grandes: 489974 (R$ 315,15), 101916 (R$ 26,64), 1908442 (R$ 184,66), 488826 (R$ 173,50), 536207 (R$ 34,37).


-- =====================================================================================
-- PARTE 6 — HARDENING PROPOSTO (migration multi-tenant à parte, junto com o código novo). Registro apenas.
-- =====================================================================================
-- FK do ledger. NOT VALID = vale para linhas novas e tolera as 51 órfãs antigas. RESTRICT = o banco recusa
-- apagar parcela com baixa (mesma regra do código novo). Índice idx_fin_baixas_pagar_parcela já existe.
--
-- DO $outer$
-- DECLARE s TEXT; tenants TEXT[] := ARRAY['softhamdev','colorado','cosmos','aquidaban']; n INT := 0;
-- BEGIN
--   FOREACH s IN ARRAY tenants LOOP
--     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fin_baixas_pagar_id_parcela_fkey'
--                       AND connamespace = s::regnamespace) THEN
--       EXECUTE format('ALTER TABLE %I.fin_baixas_pagar ADD CONSTRAINT fin_baixas_pagar_id_parcela_fkey
--                       FOREIGN KEY (id_parcela) REFERENCES %I.fin_parcelas_pagar(id) ON DELETE RESTRICT NOT VALID', s, s);
--     END IF;
--     n := n + 1;
--   END LOOP;
--   RAISE NOTICE 'FK aplicada em % tenant(s)', n;
-- END $outer$;


-- =====================================================================================
-- PARTE 7 — LISTA MANUAL DE DATAS (o que ficou para decisão humana) — o que a regra "vale a mais antiga" NÃO aplicou sozinha
-- =====================================================================================
-- C: nenhum (os 5 pares do legado — docs 42365, 185599 ×2, 187656, 245206 — entraram na regra, origem L).
-- D (órfã mais antiga que a gêmea, mas fora da regra):
--   gêmea ambígua (decisão): 943, 996 · casada só pelo valor (decisão): 291 (gêmea provável 706/2326)
--   gêmea disputada por outra órfã: 37, 966, 967, 991, 992, 1049
--   mais de uma parcela candidata no critério: 631, 663, 664, 665, 694, 695, 739, 828, 867, 901, 956, 962, 965, 1050
--   1115, 1116, 1118: órfã MAIS NOVA que a gêmea (registro em dobro de 11/11) → nada a trocar.


-- =====================================================================================
-- PARTE 8 — REVERSÃO A PARTIR DO BACKUP (escrita; NÃO executar sem decisão)
-- Atenção: sobrescreve qualquer alteração feita pelo app nessas linhas DEPOIS da correção.
-- =====================================================================================
/*
BEGIN;
UPDATE colorado.fin_baixas_pagar t
   SET id_parcela = r.id_parcela, data = r.data, observacoes = r.observacoes
  FROM (SELECT (jsonb_populate_record(NULL::colorado.fin_baixas_pagar, linha)).*
          FROM colorado._bkp_cp_duplicadas_20261204 WHERE tabela = 'fin_baixas_pagar') r
 WHERE t.id = r.id;
UPDATE colorado.fin_parcelas_pagar t
   SET valor_pago = r.valor_pago, status = r.status, data_pagamento = r.data_pagamento
  FROM (SELECT (jsonb_populate_record(NULL::colorado.fin_parcelas_pagar, linha)).*
          FROM colorado._bkp_cp_duplicadas_20261204 WHERE tabela = 'fin_parcelas_pagar') r
 WHERE t.id = r.id;
UPDATE colorado.fin_contas_pagar t
   SET valor_pago = r.valor_pago, status = r.status, data_pagamento = r.data_pagamento, observacoes = r.observacoes
  FROM (SELECT (jsonb_populate_record(NULL::colorado.fin_contas_pagar, linha)).*
          FROM colorado._bkp_cp_duplicadas_20261204 WHERE tabela = 'fin_contas_pagar') r
 WHERE t.id = r.id;
COMMIT;
*/
