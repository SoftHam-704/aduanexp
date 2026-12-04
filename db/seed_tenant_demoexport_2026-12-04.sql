-- =============================================================================
-- AduanExp — SEED de configuração do tenant `demoexport` (EMPRESA DE DEMONSTRAÇÃO)
--   EXPORTADORA ALVORADA DO SUL LTDA (fantasia ALVORADA EXPORT) — DADOS FICTÍCIOS.
--   CNPJ 97.200.417/0001-30 · IE 280000000 · Ponta Porã/MS. Só para o vídeo de venda.
-- Gerado por DBA em 2026-12-04 (autorização do dono nesta data: "pode fazer o 1 e o 2").
--
-- PRÉ-REQUISITO: db/cria_tenant_demoexport_2026-12-04.sql aplicado (estrutura).
--
-- ESCOPO: SOMENTE o schema demoexport (todo nome QUALIFICADO, não depende de
--   search_path). Leituras de public.cidades e softhamdev.usuarios são só SELECT.
--   1. config_emitente   — singleton fictício; CRT 3 (normal); ambiente=2 (HOMOLOGAÇÃO);
--                          producao_liberada=false; cod_aant BR9990; alfândegas
--                          PONTA PORÃ - MS → PEDRO JUAN CABALLERO - PY (corredor PP_PJC);
--                          limite de peso líquido 32.000 kg (= limite_peso_2026-08-01.sql);
--                          SEM logotipo, SEM rntrc.
--   2. config_nfe        — defaults da exportação + IBS/CBS 410/410004 e devolução 410/410999
--                          (idêntico ao seed do aquidaban).
--   3. config_due        — singleton com defaults: ambiente 'validacao', registro_habilitado
--                          false, conciliacao_modo DESLIGADA, SEM chave de acesso.
--   4. config_cct        — singleton com defaults: ambiente 'validacao',
--                          manifestacao_habilitada false.
--   5. config_mdfe       — singleton vazio (padrões NULL = "não configurado").
--   6. config_email      — singleton vazio (sem SMTP: nada sai por e-mail).
--   7. config_certificado — NENHUMA linha (sem certificado A1, de propósito).
--   8. documentos_emitente — os 7 dos irmãos; MDFE habilitado (o vídeo mostra MDF-e),
--                          CTE não. Só alimenta os checkboxes da tela de Configurações.
--   9. numeracao_fiscal  — PRÓXIMO número a usar: NFE_EXPORT 1, NFE_SAIDA_LOCAL série 2 nº 1,
--                          MIC 1, CRT 1, CTE 1, MDFE 1 (MIC = BR9990 + 00001).
--  10. fin_centro_custo (8) + fin_plano_contas (46) — db/financeiro_seed_plano_modelo.sql.
--  11. 1º usuário        — clone do ADMIN ativo do softhamdev (mesmo nome/sobrenome/usuario/
--                          hash bcrypt; id novo). Os 232 OPERADORES importados NÃO são copiados.
--
-- IDEMPOTENTE: singletons por WHERE NOT EXISTS; tabelas com chave por ON CONFLICT DO NOTHING /
--   WHERE NOT EXISTS. Reexecutar não duplica nem sobrescreve o que a tela tiver alterado.
-- ATÔMICO: BEGIN/COMMIT no próprio arquivo.
-- COMO RODAR (PRIMÁRIO :12998, banco mastersexport):  \i db/seed_tenant_demoexport_2026-12-04.sql
-- =============================================================================

BEGIN;

DO $guard$
BEGIN
  IF pg_is_in_recovery() THEN RAISE EXCEPTION 'conectado na REPLICA -- rode no primario'; END IF;
  IF to_regclass('demoexport.config_emitente') IS NULL THEN
    RAISE EXCEPTION 'demoexport sem estrutura -- rode db/cria_tenant_demoexport_2026-12-04.sql antes';
  END IF;
END $guard$;

-- 1) config_emitente --------------------------------------------------------------
INSERT INTO demoexport.config_emitente (
    singleton, razao_social, nome_fantasia, cnpj, inscricao_estadual, crt,
    email, telefone, endereco, numero, bairro, cidade_id, municipio_ibge, uf, cep,
    ambiente, rntrc, cod_aant, ativo, producao_liberada,
    alfandega_origem, alfandega_destino, limite_peso_liquido_kg)
SELECT true,
       'EXPORTADORA ALVORADA DO SUL LTDA',
       'ALVORADA EXPORT',
       '97.200.417/0001-30',                -- fictício (formato dos irmãos; o app limpa p/ dígitos)
       '280000000',                         -- IE fictícia
       3,                                   -- regime NORMAL
       'contato@alvoradaexport.com.br',     -- fictício
       '(67) 3400-0000',                    -- fictício
       'RUA DAS PALMEIRAS', '1200', 'CENTRO',
       (SELECT id FROM public.cidades WHERE codigo_ibge = '5006606'),  -- Ponta Porã
       '5006606', 'MS',
       '79900-000',
       2,                                   -- HOMOLOGAÇÃO
       NULL,                                -- rntrc
       'BR9990',                            -- Cód. AANT fictício (prefixo do nº do MIC/CRT)
       true,
       false,                               -- produção BLOQUEADA (2ª chave)
       'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY',
       32000                                -- limite de peso líquido (aviso, não trava)
 WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_emitente);

-- 2) config_nfe -------------------------------------------------------------------
INSERT INTO demoexport.config_nfe (
    singleton, cfop_export_padrao, cst_icms_padrao, csosn_padrao, cst_pis_padrao,
    cst_cofins_padrao, cst_ipi_padrao, origem_padrao, informacoes_complementares, ativo,
    ibscbs_cst, ibscbs_cclasstrib, ibscbs_cst_devolucao, ibscbs_cclasstrib_devolucao)
SELECT true, '7501', '41', '300', '07', '07', '54', '0',
       'Mercadoria destinada a exportacao - nao incidencia conforme art. 18 LC 87/96',
       true, '410', '410004', '410', '410999'
 WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_nfe);

-- 3) config_due (validacao, registro desabilitado, sem chave) ----------------------
INSERT INTO demoexport.config_due (singleton, ambiente, registro_habilitado)
SELECT true, 'validacao', false WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_due);

-- 4) config_cct (validacao, manifestação desabilitada) ----------------------------
INSERT INTO demoexport.config_cct (singleton, ambiente, manifestacao_habilitada)
SELECT true, 'validacao', false WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_cct);

-- 5) config_mdfe (vazio) ------------------------------------------------------------
INSERT INTO demoexport.config_mdfe (singleton)
SELECT true WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_mdfe);

-- 6) config_email (vazio) -----------------------------------------------------------
INSERT INTO demoexport.config_email (singleton, ativo)
SELECT true, true WHERE NOT EXISTS (SELECT 1 FROM demoexport.config_email);

-- 7) config_certificado: NENHUMA linha (sem A1, de propósito) ----------------------

-- 8) documentos_emitente --------------------------------------------------------------
INSERT INTO demoexport.documentos_emitente (tipo_documento_codigo, habilitado)
VALUES ('NFE_EXPORT', true), ('MIC', true), ('CRT', true), ('FATURA_AGREGADA', true),
       ('DUE', true), ('CTE', false), ('MDFE', true)
ON CONFLICT (tipo_documento_codigo) DO NOTHING;

-- 9) numeracao_fiscal (proximo_numero = PRÓXIMO número a usar) ---------------------
INSERT INTO demoexport.numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
SELECT v.tipo, v.serie, v.proximo
  FROM (VALUES ('NFE_EXPORT',      1, 1),
               ('NFE_SAIDA_LOCAL', 2, 1),
               ('MIC',             1, 1),
               ('CRT',             1, 1),
               ('CTE',             1, 1),
               ('MDFE',            1, 1)) AS v(tipo, serie, proximo)
 WHERE NOT EXISTS (SELECT 1 FROM demoexport.numeracao_fiscal n
                    WHERE n.tipo_documento_codigo = v.tipo);

-- 10) financeiro: centro de custo + plano de contas (db/financeiro_seed_plano_modelo.sql)
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (1,'VENDAS','Departamento de Vendas',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (2,'ADMIN','Administrativo',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (3,'FINANC','Financeiro',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (4,'MARKETING','Marketing',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (5,'TI','Tecnologia da Informação',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (6,'RH','Recursos Humanos',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (7,'LOGISTICA','Logística',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_centro_custo (id,codigo,descricao,ativo) VALUES (8,'CLOUD','CLOUD',true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('demoexport.fin_centro_custo','id'), (SELECT GREATEST(MAX(id),1) FROM demoexport.fin_centro_custo));
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (1,'1','RECEITAS','R',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (2,'1.1','Vendas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (3,'1.1.01','Vendas de Produtos','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (4,'1.1.02','Vendas de Serviços','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (5,'1.1.03','Revenda de Mercadorias','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (6,'1.2','Receitas Financeiras','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (7,'1.2.01','Juros Recebidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (8,'1.2.02','Descontos Obtidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (9,'1.2.03','Rendimentos de Aplicações','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (10,'1.3','Outras Receitas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (11,'1.3.01','Recuperação de Despesas','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (12,'1.3.02','Venda de Ativos','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (13,'2','DESPESAS','D',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (14,'2.1','Despesas com Pessoal','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (15,'2.1.01','Salários','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (16,'2.1.02','Encargos Sociais','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (17,'2.1.03','Férias','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (18,'2.1.04','13º Salário','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (19,'2.1.05','Vale Transporte','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (20,'2.1.06','Vale Refeição','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (21,'2.1.07','Plano de Saúde','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (22,'2.2','Despesas Administrativas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (23,'2.2.01','Aluguel','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (24,'2.2.02','Energia Elétrica','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (25,'2.2.03','Água e Esgoto','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (26,'2.2.04','Telefone e Internet','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (27,'2.2.05','Material de Escritório','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (28,'2.2.06','Material de Limpeza','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (29,'2.2.07','Correios e Sedex','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (30,'2.3','Despesas com Vendas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (31,'2.3.01','Comissões','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (32,'2.3.02','Propaganda e Marketing','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (33,'2.3.03','Brindes e Amostras','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (34,'2.3.04','Viagens','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (35,'2.4','Despesas Tributárias','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (36,'2.4.01','IRPJ','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (37,'2.4.02','CSLL','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (38,'2.4.03','PIS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (39,'2.4.04','COFINS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (40,'2.4.05','ISS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (41,'2.4.06','ICMS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (42,'2.5','Despesas Financeiras','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (43,'2.5.01','Juros Pagos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (44,'2.5.02','Tarifas Bancárias','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (45,'2.5.03','IOF','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO demoexport.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (46,'2.5.04','Descontos Concedidos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('demoexport.fin_plano_contas','id'), (SELECT GREATEST(MAX(id),1) FROM demoexport.fin_plano_contas));

-- 11) 1º usuário: clone do ADMIN ativo do softhamdev (hash idêntico, id novo) --------
INSERT INTO demoexport.usuarios (nome, sobrenome, usuario, senha, perfil, ativo)
SELECT u.nome, u.sobrenome, u.usuario, u.senha, 'ADMIN', true
  FROM softhamdev.usuarios u
 WHERE u.usuario = 'hamilton' AND u.perfil = 'ADMIN' AND u.ativo
   AND NOT EXISTS (SELECT 1 FROM demoexport.usuarios a
                    WHERE lower(a.nome) = lower(u.nome) AND lower(a.sobrenome) = lower(u.sobrenome));

COMMIT;
