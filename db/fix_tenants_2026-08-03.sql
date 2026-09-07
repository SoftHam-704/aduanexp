-- ============================================================================
--  fix_tenants_2026-08-03.sql
--  Correcao das divergencias apuradas na AUDITORIA COMPARATIVA DE ESTRUTURA
--  entre softhamdev (referencia) x colorado x cosmos.
--  Relatorio: docs/AUDITORIA-TENANTS-2026-08-03.md
--
--  /!\ ESTE ARQUIVO **NAO FOI EXECUTADO**. A auditoria foi 100% read-only.
--  /!\ Rodar SEMPRE no PRIMARIO gravavel (node254556-...:12998). NUNCA na replica.
--  /!\ Colorado e Cosmos sao EMPRESAS REAIS. Nada aqui apaga dado operacional,
--      exceto o bloco 7 (dedup de fornecedores do cosmos), que e GUARDADO:
--      so remove duplicata SEM nenhuma referencia (notas_entrada/memorandos/produtos).
--
--  Como rodar (uma vez, conectado ao banco, usuario webadmin):
--      \i e:/Sistemas_ia/Aduanexp/db/fix_tenants_2026-08-03.sql
--  Os blocos ja iteram os tenants por dentro (format %I) -> NAO precisa search_path.
--  Tudo e idempotente: rodar 2x nao faz nada na 2a vez.
--
--  RESUMO DO QUE ESTE ARQUIVO CORRIGE
--    A ESTRUTURA (tabela/coluna/indice/constraint/FK/view/trigger) JA ESTA
--    IDENTICA nos 3 tenants -- nenhum DDL das ultimas semanas ficou pelo caminho.
--    O que falta em colorado/cosmos e SEED: as linhas-semente que nascem junto
--    com o DDL e que o clone-de-estrutura (pg_dump --schema-only) nao trouxe.
-- ============================================================================


-- ============================================================================
-- 0) PRE-CHECAGEM -- fotografa o estado ANTES (rodar e guardar a saida)
-- ============================================================================
SELECT 'softhamdev' AS tenant,
       (SELECT count(*) FROM softhamdev.config_emitente)      AS config_emitente,
       (SELECT count(*) FROM softhamdev.config_nfe)           AS config_nfe,
       (SELECT count(*) FROM softhamdev.config_email)         AS config_email,
       (SELECT count(*) FROM softhamdev.documentos_emitente)  AS documentos_emitente,
       (SELECT count(*) FROM softhamdev.numeracao_fiscal)     AS numeracao_fiscal,
       (SELECT count(*) FROM softhamdev.fin_plano_contas)     AS fin_plano_contas,
       (SELECT count(*) FROM softhamdev.fin_centro_custo)     AS fin_centro_custo
UNION ALL
SELECT 'colorado',
       (SELECT count(*) FROM colorado.config_emitente),
       (SELECT count(*) FROM colorado.config_nfe),
       (SELECT count(*) FROM colorado.config_email),
       (SELECT count(*) FROM colorado.documentos_emitente),
       (SELECT count(*) FROM colorado.numeracao_fiscal),
       (SELECT count(*) FROM colorado.fin_plano_contas),
       (SELECT count(*) FROM colorado.fin_centro_custo)
UNION ALL
SELECT 'cosmos',
       (SELECT count(*) FROM cosmos.config_emitente),
       (SELECT count(*) FROM cosmos.config_nfe),
       (SELECT count(*) FROM cosmos.config_email),
       (SELECT count(*) FROM cosmos.documentos_emitente),
       (SELECT count(*) FROM cosmos.numeracao_fiscal),
       (SELECT count(*) FROM cosmos.fin_plano_contas),
       (SELECT count(*) FROM cosmos.fin_centro_custo);
-- Esperado ANTES:  softhamdev = 1,1,1,5,3,46,8  |  colorado/cosmos = 0,0,0,0,2,0,0


-- ============================================================================
-- 1) [BLOQUEANTE] config_emitente -- linha singleton placeholder
--    Sem ela: config.controller.ts:85 faz `UPDATE ... WHERE singleton = true`
--    e afeta 0 linhas -- a tela "salva" e NADA persiste (no-op silencioso).
--    Identico ao seed canonico de db/config_emitente_schema.sql:173.
--    ambiente = 2 (HOMOLOGACAO) -- regra do dono: empresa real nunca em producao.
-- ============================================================================
DO $outer$
DECLARE s TEXT; n INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['colorado','cosmos'] LOOP
    EXECUTE format($f$
      INSERT INTO %I.config_emitente (razao_social, ambiente, ativo)
      SELECT 'A CONFIGURAR', 2, true
      WHERE NOT EXISTS (SELECT 1 FROM %I.config_emitente)
    $f$, s, s);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '[1] %.config_emitente: % linha(s) criada(s)', s, n;
  END LOOP;
END $outer$;


-- ============================================================================
-- 2) [BLOQUEANTE] config_nfe -- linha singleton com os defaults fiscais de export
--    Sem ela a aba "NF-e (modelo 55)" nao persiste nada. O CFOP hoje cai para
--    7501 por queda-segura (processos.controller.ts:885-887), mas configuracao
--    que nao grava e pior que ausente.
--    Valores = seed canonico de db/config_nfe_schema.sql:86 (CFOP 7501, CST 41,
--    CSOSN 300, PIS/COFINS 07, IPI 54, origem 0) -- iguais aos do softhamdev.
-- ============================================================================
DO $outer$
DECLARE s TEXT; n INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['colorado','cosmos'] LOOP
    EXECUTE format($f$
      INSERT INTO %I.config_nfe (
        cfop_export_padrao, cst_icms_padrao, csosn_padrao,
        cst_pis_padrao, cst_cofins_padrao, cst_ipi_padrao, origem_padrao,
        informacoes_complementares)
      SELECT '7501', '41', '300', '07', '07', '54', '0',
             'Mercadoria destinada a exportacao - nao incidencia conforme art. 18 LC 87/96'
      WHERE NOT EXISTS (SELECT 1 FROM %I.config_nfe)
    $f$, s, s);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '[2] %.config_nfe: % linha(s) criada(s)', s, n;
  END LOOP;
END $outer$;


-- ============================================================================
-- 3) [ALTO] config_email -- linha singleton
--    email.controller.ts:27 tambem e UPDATE-only -> sem a linha, a aba E-mail
--    e no-op e o envio da NF-e (PDF+XML) por e-mail nunca fica configuravel.
--    Seed canonico: db/config_email_tenant.sql:92.
-- ============================================================================
DO $outer$
DECLARE s TEXT; n INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['colorado','cosmos'] LOOP
    EXECUTE format($f$
      INSERT INTO %I.config_email (singleton, ativo)
      SELECT true, true
      WHERE NOT EXISTS (SELECT 1 FROM %I.config_email)
    $f$, s, s);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '[3] %.config_email: % linha(s) criada(s)', s, n;
  END LOOP;
END $outer$;


-- ============================================================================
-- 4) [BLOQUEANTE] documentos_emitente -- 5 linhas
--    Sem elas, ConfiguracoesPage.tsx:90-97 esconde as abas "NF-e (modelo 55)",
--    "Certificado & Logo" e "Transporte" -> o operador NAO CONSEGUE subir o
--    certificado A1 -> processos.controller.ts:872 bloqueia a emissao para
--    sempre ("Certificado A1 nao enviado ao ACBr"). Deadlock.
--
--    /!\ NAO derivar de public.tipos_documento_fiscal (o seed original de
--    db/config_emitente_schema.sql:135 fazia isso, mas o catalogo global cresceu
--    de 5 para 9 codigos desde entao). Derivar HOJE criaria 9 linhas em
--    colorado/cosmos contra 5 no softhamdev -- divergencia NOVA. Por isso a
--    lista abaixo e EXPLICITA e espelha exatamente o softhamdev.
-- ============================================================================
DO $outer$
DECLARE s TEXT; n INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['colorado','cosmos'] LOOP
    EXECUTE format($f$
      INSERT INTO %I.documentos_emitente (tipo_documento_codigo, habilitado)
      VALUES ('NFE_EXPORT', true), ('MIC', true), ('CRT', true),
             ('FATURA_AGREGADA', true), ('DUE', true)
      ON CONFLICT (tipo_documento_codigo) DO NOTHING
    $f$, s);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '[4] %.documentos_emitente: % linha(s) criada(s)', s, n;
  END LOOP;
END $outer$;
-- Nota de decisao: habilitado = true nos 5 (paridade EXATA com o softhamdev,
-- que tem os 5 marcados). O seed canonico original criava com false e deixava
-- o usuario marcar na tela -- mas com false as abas NF-e/Certificado continuam
-- escondidas ate alguem marcar, o que reintroduz o atrito no dia do go-live.
-- Colorado e Cosmos emitem exatamente esses 5 documentos.
-- Se preferir o comportamento canonico, troque true por false acima e marque
-- na tela Configuracoes -> Perfil fiscal ANTES de tentar emitir.


-- ============================================================================
-- 5) [MEDIO] numeracao_fiscal -- linha NFE_EXPORT
--    MIC e CRT ja existem nos 3 tenants (db/numeracao_mic_crt_2026-08-01.sql
--    foi aplicado corretamente em todos). Falta so NFE_EXPORT em colorado/cosmos.
--    NAO e bloqueante para emitir: o numero da NF-e vem de
--    processos.numero_nota || processos.numero (processos.controller.ts:905),
--    nao desta tabela. Mas a aba de numeracao da tela fica incompleta e o
--    UPDATE de config.controller.ts:96 vira no-op para a NF-e.
-- ============================================================================
DO $outer$
DECLARE s TEXT; n INT;
BEGIN
  FOREACH s IN ARRAY ARRAY['colorado','cosmos'] LOOP
    EXECUTE format($f$
      INSERT INTO %I.numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
      VALUES ('NFE_EXPORT', 1, 1)
      ON CONFLICT (tipo_documento_codigo, serie) DO NOTHING
    $f$, s);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '[5] %.numeracao_fiscal NFE_EXPORT: % linha(s) criada(s)', s, n;
  END LOOP;
END $outer$;


-- ============================================================================
-- 6) [ALTO -- nao bloqueia o fiscal] Plano de contas + centros de custo
--    softhamdev = 46 contas / 8 centros; colorado e cosmos = 0 / 0.
--    Nao bloqueia a emissao da NF-e, mas trava o Financeiro: o Contas a Pagar
--    gerado pela importacao de XML (compras.controller.ts:61) grava
--    id_plano_contas/id_centro_custo NULL e nao ha o que escolher na tela.
--
--    NAO replico os 54 INSERTs aqui -- a fonte unica ja existe e tem os setval
--    das sequences no fim (db/financeiro_seed_plano_modelo.sql:14 e :63).
--    RODAR, uma vez por tenant:
--
--      SET search_path TO "colorado", public;
--      \i e:/Sistemas_ia/Aduanexp/db/financeiro_seed_plano_modelo.sql
--
--      SET search_path TO "cosmos", public;
--      \i e:/Sistemas_ia/Aduanexp/db/financeiro_seed_plano_modelo.sql
--
--      RESET search_path;
--
--    O arquivo e idempotente (ON CONFLICT (id) DO NOTHING + setval por MAX(id)).
-- ============================================================================


-- ============================================================================
-- 7) [MEDIO -- so cosmos] uq_fornecedores_cnpj + as 21 duplicatas de CNPJ
--
--    Diagnostico: o indice UNIQUE PARCIAL uq_fornecedores_cnpj existe em
--    softhamdev e colorado e NAO existe em cosmos. Ele nao esta versionado em
--    nenhum db/*.sql -- foi criado ad-hoc. Em cosmos ele nao pode ser criado
--    porque o ETL de cadastros (db/etl_cosmos_cadastros.ts) importou 21 CNPJs
--    em duplicata (42 das 188 linhas de fornecedores).
--
--    Verificado: NENHUMA das 42 linhas duplicadas e referenciada por
--    notas_entrada, memorandos ou produtos (as 3 FKs que apontam para
--    fornecedores). Ou seja: apagar a copia mais nova e seguro e nao perde
--    vinculo operacional nenhum.
--
--    O bloco abaixo e GUARDADO: so apaga duplicata (a) que nao e a mais antiga
--    do seu CNPJ e (b) que nao tem NENHUMA referencia. Se aparecer duplicata
--    referenciada (nao e o caso hoje), ela e PRESERVADA e o bloco ABORTA de
--    proposito -- ai e caso de fusao manual, nao de DELETE.
-- ============================================================================
DO $outer$
DECLARE n INT; restantes INT;
BEGIN
  WITH dup AS (
    SELECT f.id,
           row_number() OVER (PARTITION BY f.cnpj ORDER BY f.criado_em NULLS LAST, f.id) AS rn
      FROM cosmos.fornecedores f
     WHERE f.cnpj IS NOT NULL AND f.cnpj <> ''
  )
  DELETE FROM cosmos.fornecedores f
   USING dup
   WHERE f.id = dup.id
     AND dup.rn > 1
     AND NOT EXISTS (SELECT 1 FROM cosmos.notas_entrada x WHERE x.fornecedor_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM cosmos.memorandos    x WHERE x.fornecedor_id = f.id)
     AND NOT EXISTS (SELECT 1 FROM cosmos.produtos      x WHERE x.fornecedor_id = f.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '[7] cosmos.fornecedores: % duplicata(s) sem vinculo removida(s)', n;

  SELECT count(*) INTO restantes FROM (
    SELECT cnpj FROM cosmos.fornecedores
     WHERE cnpj IS NOT NULL AND cnpj <> ''
     GROUP BY cnpj HAVING count(*) > 1) q;
  IF restantes > 0 THEN
    RAISE EXCEPTION '[7] ABORTADO: restam % CNPJ duplicado(s) COM vinculo em cosmos.fornecedores -- fundir a mao antes de criar o UNIQUE', restantes;
  END IF;
END $outer$;

-- Indice identico ao de softhamdev/colorado (UNIQUE PARCIAL, ignora nulo/vazio).
CREATE UNIQUE INDEX IF NOT EXISTS uq_fornecedores_cnpj
    ON cosmos.fornecedores (cnpj)
 WHERE (cnpj IS NOT NULL AND cnpj <> '');

-- Divida tecnica registrada: este indice nao existe em nenhum db/*.sql.
-- Deve entrar no proximo arquivo de hardening para que TENANT NOVO ja nasca com ele.


-- ============================================================================
-- 8) POS-CHECAGEM -- os 3 tenants tem que sair iguais (fora dado operacional)
-- ============================================================================
SELECT 'softhamdev' AS tenant,
       (SELECT count(*) FROM softhamdev.config_emitente)     AS config_emitente,
       (SELECT count(*) FROM softhamdev.config_nfe)          AS config_nfe,
       (SELECT count(*) FROM softhamdev.config_email)        AS config_email,
       (SELECT count(*) FROM softhamdev.documentos_emitente) AS documentos_emitente,
       (SELECT count(*) FROM softhamdev.numeracao_fiscal)    AS numeracao_fiscal,
       (SELECT count(*) FROM softhamdev.fin_plano_contas)    AS fin_plano_contas,
       (SELECT count(*) FROM softhamdev.fin_centro_custo)    AS fin_centro_custo
UNION ALL
SELECT 'colorado',
       (SELECT count(*) FROM colorado.config_emitente),
       (SELECT count(*) FROM colorado.config_nfe),
       (SELECT count(*) FROM colorado.config_email),
       (SELECT count(*) FROM colorado.documentos_emitente),
       (SELECT count(*) FROM colorado.numeracao_fiscal),
       (SELECT count(*) FROM colorado.fin_plano_contas),
       (SELECT count(*) FROM colorado.fin_centro_custo)
UNION ALL
SELECT 'cosmos',
       (SELECT count(*) FROM cosmos.config_emitente),
       (SELECT count(*) FROM cosmos.config_nfe),
       (SELECT count(*) FROM cosmos.config_email),
       (SELECT count(*) FROM cosmos.documentos_emitente),
       (SELECT count(*) FROM cosmos.numeracao_fiscal),
       (SELECT count(*) FROM cosmos.fin_plano_contas),
       (SELECT count(*) FROM cosmos.fin_centro_custo);
-- Esperado DEPOIS (com o bloco 6 rodado): os 3 = 1,1,1,5,3,46,8

-- Paridade de indices (tem que voltar VAZIO):
SELECT t.schemaname AS tenant, d.indexname AS indice_faltando
  FROM pg_indexes d
  CROSS JOIN (SELECT unnest(ARRAY['colorado','cosmos']) AS schemaname) t
 WHERE d.schemaname = 'softhamdev'
   AND NOT EXISTS (SELECT 1 FROM pg_indexes o
                    WHERE o.schemaname = t.schemaname AND o.indexname = d.indexname);

-- ============================================================================
-- FIM. Depois de rodar: abrir Configuracoes em cada tenant, preencher CNPJ/IE/
-- endereco/Cod. AANT/alfandegas, subir o certificado A1 e conferir que a aba
-- "NF-e (modelo 55)" aparece. So entao liberar operacao.
-- ============================================================================
