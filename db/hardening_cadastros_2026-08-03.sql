-- ============================================================================
--  hardening_cadastros_2026-08-03.sql
--  UNICIDADE DE DOCUMENTO NOS CADASTROS — os 3 tenants.
--
--  POR QUE ISTO EXISTE
--    Em 03/08/2026, ao auditar os tenants antes do go-live em produção, descobriu-se
--    que a proteção contra cadastro duplicado existia em UM lugar só (fornecedores.cnpj)
--    e faltava em todos os outros que identificam alguém por documento.
--
--    O risco não é estético. Uma mesma indústria tem várias FILIAIS com nome IDÊNTICO e
--    CNPJ diferente; um mesmo importador pode acabar com duas fichas. Escolher a errada
--    corrompe o chaveamento (a prova de fim específico que vai à SEFAZ) — e o erro só
--    aparece MESES depois, na conferência. O índice não impede a escolha errada; ele
--    impede que existam DUAS FICHAS para a mesma empresa, que é o que torna a escolha
--    errada fácil de fazer.
--
--  ÍNDICE PARCIAL, e isso é essencial:
--    `WHERE col IS NOT NULL AND col <> ''` — cadastro começado e não terminado é situação
--    normal; um UNIQUE simples travaria o segundo rascunho em branco.
--
--  DÍVIDA QUE ISTO QUITA
--    `uq_fornecedores_cnpj` foi criado ad-hoc um dia e não estava em nenhum db/*.sql.
--    Tenant novo clonado por pg_dump o herda (índice é estrutura), mas quem reconstruísse
--    a partir dos DDLs canônicos ficaria sem. Aqui ele é re-declarado junto dos irmãos.
--
--  /!\ Rodar SEMPRE no PRIMÁRIO gravável. Colorado e Cosmos são EMPRESAS REAIS.
--  /!\ O bloco 1 APAGA linha — mas é GUARDADO: só duplicata sem NENHUMA referência.
--  Idempotente: rodar 2x não faz nada na 2ª vez.
-- ============================================================================


-- ============================================================================
-- 0) PRÉ-CHECAGEM — duplicatas por tenant (guardar a saída)
-- ============================================================================
SELECT s.tenant, 'clientes.documento' AS alvo, x.n FROM (VALUES ('softhamdev'),('colorado'),('cosmos')) s(tenant)
  CROSS JOIN LATERAL (SELECT 0 n) x WHERE false;  -- placeholder; a contagem real vai no bloco 1 via RAISE


-- ============================================================================
-- 1) LIMPEZA GUARDADA das duplicatas
--    Mantém a MAIS ANTIGA de cada documento e remove as cópias que não têm NENHUMA
--    referência. Se sobrar duplicata REFERENCIADA, o bloco ABORTA de propósito — aí é
--    caso de fusão manual, não de DELETE.
--
--    As FKs conferidas foram enumeradas do catálogo (pg_constraint), não presumidas:
--      clientes        ← crt · faturas_agregadas · mic · processos
--      transportadoras ← crt · mic · processos · veiculos
--      veiculos        ← mic_veiculos · processos · veiculos(reboque) · veiculos(semi)
--      motoristas      ← mic_motoristas · veiculos
-- ============================================================================
DO $outer$
DECLARE
  s TEXT; n INT; resta INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['softhamdev','colorado','cosmos'] LOOP

    -- clientes.documento
    EXECUTE format($f$
      WITH dup AS (SELECT id, row_number() OVER (PARTITION BY documento ORDER BY criado_em NULLS LAST, id) rn
                     FROM %I.clientes WHERE documento IS NOT NULL AND documento <> '')
      DELETE FROM %I.clientes c USING dup WHERE c.id = dup.id AND dup.rn > 1
        AND NOT EXISTS (SELECT 1 FROM %I.crt                x WHERE x.cliente_id      = c.id)
        AND NOT EXISTS (SELECT 1 FROM %I.faturas_agregadas  x WHERE x.destinatario_id = c.id)
        AND NOT EXISTS (SELECT 1 FROM %I.mic                x WHERE x.cliente_id      = c.id)
        AND NOT EXISTS (SELECT 1 FROM %I.processos          x WHERE x.cliente_id      = c.id)
    $f$, s,s,s,s,s,s);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '[1] %.clientes: % duplicata(s) sem vínculo removida(s)', s, n; END IF;

    -- transportadoras.cnpj
    EXECUTE format($f$
      WITH dup AS (SELECT id, row_number() OVER (PARTITION BY cnpj ORDER BY criado_em NULLS LAST, id) rn
                     FROM %I.transportadoras WHERE cnpj IS NOT NULL AND cnpj <> '')
      DELETE FROM %I.transportadoras t USING dup WHERE t.id = dup.id AND dup.rn > 1
        AND NOT EXISTS (SELECT 1 FROM %I.crt       x WHERE x.transportadora_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM %I.mic       x WHERE x.transportadora_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM %I.processos x WHERE x.transportadora_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM %I.veiculos  x WHERE x.transportadora_id = t.id)
    $f$, s,s,s,s,s,s);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '[1] %.transportadoras: % removida(s)', s, n; END IF;

    -- veiculos.placa  (atenção: veiculos referencia a SI MESMA em reboque_id/semi_reboque_id)
    EXECUTE format($f$
      WITH dup AS (SELECT id, row_number() OVER (PARTITION BY placa ORDER BY criado_em NULLS LAST, id) rn
                     FROM %I.veiculos WHERE placa IS NOT NULL AND placa <> '')
      DELETE FROM %I.veiculos v USING dup WHERE v.id = dup.id AND dup.rn > 1
        AND NOT EXISTS (SELECT 1 FROM %I.mic_veiculos x WHERE x.veiculo_id      = v.id)
        AND NOT EXISTS (SELECT 1 FROM %I.processos    x WHERE x.veiculo_id      = v.id)
        AND NOT EXISTS (SELECT 1 FROM %I.veiculos     x WHERE x.reboque_id      = v.id)
        AND NOT EXISTS (SELECT 1 FROM %I.veiculos     x WHERE x.semi_reboque_id = v.id)
    $f$, s,s,s,s,s,s);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '[1] %.veiculos: % removido(s)', s, n; END IF;

    -- motoristas.cpf
    EXECUTE format($f$
      WITH dup AS (SELECT id, row_number() OVER (PARTITION BY cpf ORDER BY criado_em NULLS LAST, id) rn
                     FROM %I.motoristas WHERE cpf IS NOT NULL AND cpf <> '')
      DELETE FROM %I.motoristas m USING dup WHERE m.id = dup.id AND dup.rn > 1
        AND NOT EXISTS (SELECT 1 FROM %I.mic_motoristas x WHERE x.motorista_id = m.id)
        AND NOT EXISTS (SELECT 1 FROM %I.veiculos       x WHERE x.motorista_id = m.id)
    $f$, s,s,s,s);
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n > 0 THEN RAISE NOTICE '[1] %.motoristas: % removido(s)', s, n; END IF;

    -- porteiro: sobrou duplicata (logo, REFERENCIADA)? aborta tudo.
    EXECUTE format($f$
      SELECT (SELECT count(*) FROM (SELECT documento FROM %I.clientes        WHERE documento IS NOT NULL AND documento <> '' GROUP BY documento HAVING count(*)>1) q)
           + (SELECT count(*) FROM (SELECT cnpj      FROM %I.transportadoras WHERE cnpj      IS NOT NULL AND cnpj      <> '' GROUP BY cnpj      HAVING count(*)>1) q)
           + (SELECT count(*) FROM (SELECT placa     FROM %I.veiculos        WHERE placa     IS NOT NULL AND placa     <> '' GROUP BY placa     HAVING count(*)>1) q)
           + (SELECT count(*) FROM (SELECT cpf       FROM %I.motoristas      WHERE cpf       IS NOT NULL AND cpf       <> '' GROUP BY cpf       HAVING count(*)>1) q)
    $f$, s,s,s,s) INTO resta;
    IF resta > 0 THEN
      RAISE EXCEPTION '[1] ABORTADO em %: restam % documento(s) duplicado(s) COM vínculo — fundir a mão antes de criar o UNIQUE', s, resta;
    END IF;
  END LOOP;
END $outer$;


-- ============================================================================
-- 2) OS ÍNDICES ÚNICOS PARCIAIS
--    Nome idêntico nos 3 tenants (a paridade de nome é o que a auditoria compara).
-- ============================================================================
DO $outer$
DECLARE s TEXT;
BEGIN
  FOREACH s IN ARRAY ARRAY['softhamdev','colorado','cosmos'] LOOP
    EXECUTE format($f$CREATE UNIQUE INDEX IF NOT EXISTS uq_clientes_documento
        ON %I.clientes (documento) WHERE (documento IS NOT NULL AND documento <> '')$f$, s);
    EXECUTE format($f$CREATE UNIQUE INDEX IF NOT EXISTS uq_transportadoras_cnpj
        ON %I.transportadoras (cnpj) WHERE (cnpj IS NOT NULL AND cnpj <> '')$f$, s);
    EXECUTE format($f$CREATE UNIQUE INDEX IF NOT EXISTS uq_veiculos_placa
        ON %I.veiculos (placa) WHERE (placa IS NOT NULL AND placa <> '')$f$, s);
    EXECUTE format($f$CREATE UNIQUE INDEX IF NOT EXISTS uq_motoristas_cpf
        ON %I.motoristas (cpf) WHERE (cpf IS NOT NULL AND cpf <> '')$f$, s);
    -- re-declara o que existia ad-hoc, para ficar versionado junto dos irmãos
    EXECUTE format($f$CREATE UNIQUE INDEX IF NOT EXISTS uq_fornecedores_cnpj
        ON %I.fornecedores (cnpj) WHERE (cnpj IS NOT NULL AND cnpj <> '')$f$, s);
    RAISE NOTICE '[2] %: 5 índices únicos garantidos', s;
  END LOOP;
END $outer$;


-- ============================================================================
-- 3) PÓS-CHECAGEM — os 5 índices têm que existir nos 3 tenants (15 linhas)
-- ============================================================================
SELECT schemaname AS tenant, indexname
  FROM pg_indexes
 WHERE schemaname IN ('softhamdev','colorado','cosmos')
   AND indexname IN ('uq_clientes_documento','uq_transportadoras_cnpj','uq_veiculos_placa',
                     'uq_motoristas_cpf','uq_fornecedores_cnpj')
 ORDER BY 2, 1;

-- ============================================================================
-- NOTA PARA O PRÓXIMO: a tela ainda não traduz a violação 23505 destes índices em
-- mensagem de negócio. Cadastrar CNPJ repetido vai subir erro cru. É a mesma lição
-- do MIC em 01/08 — traduzir 23505 não é cosmético quando o formulário é longo.
-- ============================================================================
