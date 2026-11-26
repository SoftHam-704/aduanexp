-- =====================================================================================
-- CORREÇÃO DE DADOS — tenant colorado — vencimentos de contas a pagar (26/11/2026)
-- Revisado pelo DBA (só leitura feita no levantamento; NADA aplicado por ele).
--
-- Origem: updateContaPagar (corrigido no commit 6d652cd) refazia as parcelas com
--   new Date(String(Date).slice(0,10)) → "Wed Dec 23" → 23/12/2001.  Cabeçalho ficou certo.
-- + 3 contas com o ano DIGITADO errado (0026 / 0206) no cabeçalho e nas parcelas.
--
-- Escopo: SÓ data_vencimento de colorado.fin_contas_pagar / colorado.fin_parcelas_pagar.
--   Não toca data_pagamento, fin_baixas_pagar.data, livro_caixa_lancamentos (nenhum deles
--   guarda vencimento; nenhuma baixa dessas contas tem lançamento de caixa vinculado).
-- Efeito colateral: o trigger trg_fin_cp_atualizado carimba atualizado_em nas 3 contas do bloco B.
--
-- Rodar no PRIMÁRIO. Uma transação; qualquer contagem fora do esperado → RAISE → ROLLBACK.
-- =====================================================================================

BEGIN;

DO $fix$
DECLARE
  n INT;
BEGIN
  -- trava as linhas do universo (evita edição concorrente pelo app durante a correção)
  PERFORM 1 FROM colorado.fin_contas_pagar
   WHERE id IN (576,590,1180,1181,1324,733,767,785) FOR UPDATE;
  PERFORM 1 FROM colorado.fin_parcelas_pagar
   WHERE id_conta_pagar IN (576,590,1180,1181,1324,733,767,785) FOR UPDATE;

  -- ---------------- PRÉ-CONDIÇÕES (o banco ainda está como no levantamento?) ----------------
  SELECT count(*) INTO n FROM colorado.fin_parcelas_pagar WHERE data_vencimento < DATE '2015-01-01';
  IF n <> 20 THEN RAISE EXCEPTION 'PRE: esperava 20 parcelas com vencimento < 2015, achei %', n; END IF;

  SELECT count(*) INTO n FROM colorado.fin_parcelas_pagar
   WHERE data_vencimento < DATE '2015-01-01'
     AND id_conta_pagar NOT IN (576,590,1180,1181,1324,733,767,785);
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: % parcela(s) < 2015 fora das 8 contas mapeadas', n; END IF;

  SELECT count(*) INTO n FROM colorado.fin_contas_pagar WHERE data_vencimento < DATE '2015-01-01';
  IF n <> 3 THEN RAISE EXCEPTION 'PRE: esperava 3 cabeçalhos com vencimento < 2015, achei %', n; END IF;

  SELECT count(*) INTO n FROM colorado.fin_contas_pagar
   WHERE data_vencimento < DATE '2015-01-01' AND id NOT IN (733,767,785);
  IF n <> 0 THEN RAISE EXCEPTION 'PRE: cabeçalho < 2015 fora de 733/767/785'; END IF;

  -- Bloco A: cabeçalho em 2026, TODAS as parcelas < 2015 e a 1ª parcela com o MESMO dia/mês do
  -- cabeçalho (prova de que a base do defeito foi esse vencimento e de que o offset começa em 0).
  SELECT count(*) INTO n FROM (
    SELECT cp.id
      FROM colorado.fin_contas_pagar cp
      JOIN colorado.fin_parcelas_pagar p ON p.id_conta_pagar = cp.id
     WHERE cp.id IN (576,590,1180,1181,1324)
     GROUP BY cp.id, cp.data_vencimento
    HAVING extract(year FROM cp.data_vencimento) = 2026
       AND max(p.data_vencimento) < DATE '2015-01-01'
       AND to_char(min(p.data_vencimento),'MM-DD') = to_char(cp.data_vencimento,'MM-DD')
  ) x;
  IF n <> 5 THEN RAISE EXCEPTION 'PRE A: só % de 5 contas no padrão esperado', n; END IF;

  -- ---------------- A) defeito 2001: base do cabeçalho + intervalo original ----------------
  UPDATE colorado.fin_parcelas_pagar pp
     SET data_vencimento = b.venc_conta + (pp.data_vencimento - b.p1)
    FROM (SELECT cp.id, cp.data_vencimento AS venc_conta, min(p2.data_vencimento) AS p1
            FROM colorado.fin_contas_pagar cp
            JOIN colorado.fin_parcelas_pagar p2 ON p2.id_conta_pagar = cp.id
           WHERE cp.id IN (576,590,1180,1181,1324)
           GROUP BY cp.id, cp.data_vencimento) b
   WHERE pp.id_conta_pagar = b.id
     AND pp.data_vencimento < DATE '2015-01-01';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 11 THEN RAISE EXCEPTION 'A: esperava 11 parcelas, atualizou %', n; END IF;

  -- ---------------- B) ano digitado errado (0026/0206) → 2026 ----------------
  UPDATE colorado.fin_parcelas_pagar
     SET data_vencimento = make_date(2026, extract(month FROM data_vencimento)::int,
                                           extract(day   FROM data_vencimento)::int)
   WHERE id_conta_pagar IN (733,767,785)
     AND extract(year FROM data_vencimento) IN (26,206);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 9 THEN RAISE EXCEPTION 'B parcelas: esperava 9, atualizou %', n; END IF;

  UPDATE colorado.fin_contas_pagar
     SET data_vencimento = make_date(2026, extract(month FROM data_vencimento)::int,
                                           extract(day   FROM data_vencimento)::int)
   WHERE id IN (733,767,785)
     AND extract(year FROM data_vencimento) IN (26,206);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 3 THEN RAISE EXCEPTION 'B cabeçalhos: esperava 3, atualizou %', n; END IF;

  -- ---------------- PÓS: confere data a data contra o gabarito ----------------
  -- (1181 e 1324 conferidos também contra os <dup><dVenc> do XML das notas 913091 e 1978428)
  SELECT count(*) INTO n
    FROM (VALUES
      (2445,'2026-08-08'),(2444,'2026-08-25'),
      (4290,'2026-11-18'),
      (4291,'2026-11-18'),(4292,'2026-12-18'),(4293,'2027-01-17'),
      (4517,'2026-12-23'),(4518,'2027-01-06'),(4519,'2027-01-20'),(4520,'2027-02-03'),(4521,'2027-02-17'),
      (2422,'2026-09-11'),
      (2588,'2026-09-10'),(2589,'2026-10-08'),(2590,'2026-11-05'),
      (2646,'2026-09-11'),(2647,'2026-09-25'),(2648,'2026-10-09'),(2649,'2026-10-23'),(2650,'2026-11-06')
    ) g(id, venc)
    JOIN colorado.fin_parcelas_pagar p ON p.id = g.id AND p.data_vencimento = g.venc::date;
  IF n <> 20 THEN RAISE EXCEPTION 'POS: só % de 20 parcelas batem com o gabarito', n; END IF;

  SELECT count(*) INTO n
    FROM (VALUES (733,'2026-09-11'),(767,'2026-09-10'),(785,'2026-09-11')) g(id, venc)
    JOIN colorado.fin_contas_pagar cp ON cp.id = g.id AND cp.data_vencimento = g.venc::date;
  IF n <> 3 THEN RAISE EXCEPTION 'POS: só % de 3 cabeçalhos batem com o gabarito', n; END IF;

  SELECT count(*) INTO n FROM colorado.fin_parcelas_pagar WHERE data_vencimento < DATE '2015-01-01';
  IF n <> 0 THEN RAISE EXCEPTION 'POS: ainda há % parcela(s) com vencimento < 2015', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_contas_pagar WHERE data_vencimento < DATE '2015-01-01';
  IF n <> 0 THEN RAISE EXCEPTION 'POS: ainda há % cabeçalho(s) com vencimento < 2015', n; END IF;

  -- 1ª parcela = vencimento do cabeçalho nas 8 contas
  SELECT count(*) INTO n FROM (
    SELECT cp.id FROM colorado.fin_contas_pagar cp
      JOIN colorado.fin_parcelas_pagar p ON p.id_conta_pagar = cp.id
     WHERE cp.id IN (576,590,1180,1181,1324,733,767,785)
     GROUP BY cp.id, cp.data_vencimento
    HAVING min(p.data_vencimento) = cp.data_vencimento) x;
  IF n <> 8 THEN RAISE EXCEPTION 'POS: 1ª parcela ≠ cabeçalho em % conta(s)', 8 - n; END IF;

  RAISE NOTICE 'OK: 20 parcelas e 3 cabeçalhos corrigidos em colorado.';
END $fix$;

COMMIT;


-- =====================================================================================
-- SELECT DE CONFERÊNCIA (rodar depois do COMMIT; leitura)
-- =====================================================================================
/*NO LOAD BALANCE*/
SELECT cp.id AS conta, cp.status AS st_conta,
       to_char(cp.data_emissao,'YYYY-MM-DD')    AS emissao,
       to_char(cp.data_vencimento,'YYYY-MM-DD') AS venc_conta,
       p.id AS parcela, p.numero_parcela AS n, p.status AS st_parc,
       to_char(p.data_vencimento,'YYYY-MM-DD')  AS venc_parc,
       to_char(p.data_pagamento,'YYYY-MM-DD')   AS pagto_parc,   -- tem que estar IGUAL ao de antes
       p.valor, p.valor_pago,
       p.data_vencimento - cp.data_vencimento   AS dias_do_cabecalho
  FROM colorado.fin_contas_pagar cp
  JOIN colorado.fin_parcelas_pagar p ON p.id_conta_pagar = cp.id
 WHERE cp.id IN (576,590,1180,1181,1324,733,767,785)
 ORDER BY cp.id, p.numero_parcela;

/*NO LOAD BALANCE*/
SELECT (SELECT count(*) FROM colorado.fin_contas_pagar   WHERE data_vencimento < DATE '2015-01-01') AS cab_venc_ruim,   -- 0
       (SELECT count(*) FROM colorado.fin_parcelas_pagar WHERE data_vencimento < DATE '2015-01-01') AS parc_venc_ruim,  -- 0
       (SELECT count(*) FROM colorado.fin_contas_pagar   WHERE data_emissao    < DATE '2015-01-01') AS cab_emis_ruim,   -- 1 (conta 1248, fora do escopo)
       (SELECT count(*) FROM colorado.fin_parcelas_pagar WHERE data_pagamento  < DATE '2015-01-01') AS parc_pagto_ruim; -- 1 (parcela 1110, fora do escopo)


-- =====================================================================================
-- OPCIONAL C — conta 1180 — ✅ APLICADO em 26/11/2026 com OK do dono (3 parcelas conforme o XML; soma 7500.73)
-- A NF 913092 (XML) tem 3 duplicatas: 2500.24 em 18/11/2026, 2500.24 em 18/12/2026, 2500.25 em
-- 17/01/2027. No banco ficou 1 parcela de 7500.73: o mesmo defeito de edição também derrubou o
-- nº de parcelas para 1 (é a única conta, das 369 ligadas a XML, com nº de parcelas ≠ nº de <dup>).
-- Conta ABERTO, sem baixa. Sem DELETE: reaproveita a parcela 4290 como nº 1 e insere 2 e 3.
-- =====================================================================================
/*
BEGIN;
DO $c$
DECLARE n INT;
BEGIN
  PERFORM 1 FROM colorado.fin_contas_pagar
   WHERE id = 1180 AND status = 'ABERTO' AND coalesce(valor_pago,0) = 0 AND valor_total = 7500.73
     FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'C: conta 1180 não está mais ABERTO/sem pagamento/7500.73'; END IF;
  SELECT count(*) INTO n FROM colorado.fin_baixas_pagar b
    JOIN colorado.fin_parcelas_pagar p ON p.id = b.id_parcela WHERE p.id_conta_pagar = 1180;
  IF n <> 0 THEN RAISE EXCEPTION 'C: conta 1180 tem % baixa(s)', n; END IF;
  SELECT count(*) INTO n FROM colorado.fin_parcelas_pagar WHERE id_conta_pagar = 1180;
  IF n <> 1 THEN RAISE EXCEPTION 'C: esperava 1 parcela na 1180, achei %', n; END IF;

  UPDATE colorado.fin_parcelas_pagar SET valor = 2500.24, data_vencimento = DATE '2026-11-18'
   WHERE id = 4290 AND id_conta_pagar = 1180 AND numero_parcela = 1 AND status = 'ABERTO';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'C: parcela 4290 não atualizada'; END IF;

  INSERT INTO colorado.fin_parcelas_pagar (id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (1180, 2, 2500.24, DATE '2026-12-18'),
         (1180, 3, 2500.25, DATE '2027-01-17');

  SELECT count(*) INTO n FROM colorado.fin_contas_pagar cp
   WHERE cp.id = 1180
     AND cp.valor_total = (SELECT sum(valor) FROM colorado.fin_parcelas_pagar WHERE id_conta_pagar = 1180);
  IF n <> 1 THEN RAISE EXCEPTION 'C: soma das parcelas ≠ valor_total'; END IF;
  RAISE NOTICE 'OK: conta 1180 com 3 parcelas conforme XML.';
END $c$;
COMMIT;
*/
