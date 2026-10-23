-- =============================================================================
-- AduanExp — SEED inicial do tenant `aquidaban`
--   Rio Aquidaban Importadora e Exportadora Ltda — empresa REAL
--   CNPJ 11.807.017/0001-71 — Ponta Porã/MS
-- Gerado por DBA em 2026-10-23. Autorização do dono (Hamilton): "vamos começar no
--   ambiente de homologação com a nota inicial número 200, depois passaremos para
--   produção com o número real".
--
-- PRÉ-REQUISITO: db/cria_tenant_aquidaban.sql já aplicado (estrutura).
--
-- ESCOPO (somente schema aquidaban — todo nome é QUALIFICADO, não depende de
--   search_path; leituras de public.* e softhamdev.usuarios são só SELECT):
--   1. config_emitente   — singleton com os dados reais; ambiente=2 (HOMOLOGAÇÃO),
--                          producao_liberada=false; cod_aant/rntrc NULL (da empresa).
--   2. config_nfe        — defaults da exportação (config_nfe_schema.sql) + IBS/CBS
--                          410/410004 e devolução 410/410999 (= Colorado).
--   3. config_due        — singleton com defaults (due_fase3_tenant.sql).
--   4. config_email      — singleton vazio (config_email_tenant.sql).
--   5. documentos_emitente — os 7 dos tenants irmãos.
--   6. numeracao_fiscal  — 6 linhas. NFE_EXPORT proximo_numero=200: a coluna guarda o
--                          PRÓXIMO número a usar (processos.controller.ts: numero =
--                          GREATEST(proximo_numero, MAX(processos.numero)+1) e depois
--                          proximo_numero := numero+1), logo 200 => 1ª NF-e nº 200.
--                          NFE_SAIDA_LOCAL série 2 (como os irmãos).
--   7. fin_centro_custo (8) + fin_plano_contas (46) — financeiro_seed_plano_modelo.sql
--                          com setval das sequences.
--   8. 1º usuário        — clone do hamilton ADMIN do softhamdev (mesmo nome/sobrenome/
--                          hash bcrypt; id novo), mesmo procedimento de colorado/cosmos.
--
-- IDEMPOTENTE: singletons por WHERE NOT EXISTS; tabelas com chave por ON CONFLICT DO
--   NOTHING / WHERE NOT EXISTS. Reexecutar não duplica nem sobrescreve o que a tela
--   já tiver alterado.
-- ATÔMICO: BEGIN/COMMIT no próprio arquivo.
--
-- ⚠️ ANTES DE PRODUÇÃO: trocar NFE_EXPORT (e MIC/CRT/NFE_SAIDA_LOCAL) pelos números
--   reais do legado/SEFAZ, preencher cod_aant/rntrc, URF/recinto da DU-E, certificado
--   A1, e só então liberar produção pela tela (producao_liberada).
-- =============================================================================

BEGIN;

-- 1) config_emitente --------------------------------------------------------------
INSERT INTO aquidaban.config_emitente (
    singleton, razao_social, nome_fantasia, cnpj, inscricao_estadual, crt,
    email, telefone, endereco, numero, bairro, cidade_id, municipio_ibge, uf, cep,
    ambiente, rntrc, cod_aant, ativo, producao_liberada,
    alfandega_origem, alfandega_destino)
SELECT true,
       'RIO AQUIDABAN IMPORTADORA E EXPORTADORA LTDA',
       'RIO AQUIDABAN IMPORTADORA E EXPORTADORA',
       '11.807.017/0001-71',
       '28.358.601-0',
       3,                                   -- regime NORMAL (confirmado pelo dono)
       'ra.exportadora@hotmail.com',
       '(67) 3431-2311',
       'R DIGNO TORRES GIMENES', '751', 'FLANBOYANT RESIDENCIAL PARK',
       (SELECT id FROM public.cidades WHERE codigo_ibge = '5006606'),  -- Ponta Porã
       '5006606', 'MS',
       '79906-072',                         -- formato dos irmãos (o payload limpa p/ dígitos)
       2,                                   -- HOMOLOGAÇÃO
       NULL, NULL,                          -- rntrc / cod_aant: são DA EMPRESA, não copiar
       true,
       false,                               -- produção BLOQUEADA (empresa real)
       'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY'
 WHERE NOT EXISTS (SELECT 1 FROM aquidaban.config_emitente);

-- 2) config_nfe -------------------------------------------------------------------
INSERT INTO aquidaban.config_nfe (
    singleton, cfop_export_padrao, cst_icms_padrao, csosn_padrao, cst_pis_padrao,
    cst_cofins_padrao, cst_ipi_padrao, origem_padrao, informacoes_complementares, ativo,
    ibscbs_cst, ibscbs_cclasstrib, ibscbs_cst_devolucao, ibscbs_cclasstrib_devolucao)
SELECT true, '7501', '41', '300', '07', '07', '54', '0',
       'Mercadoria destinada a exportacao - nao incidencia conforme art. 18 LC 87/96',
       true, '410', '410004', '410', '410999'
 WHERE NOT EXISTS (SELECT 1 FROM aquidaban.config_nfe);

-- 3) config_due (defaults: validacao, registro desabilitado, IMPEXP, 281, 1001) ----
INSERT INTO aquidaban.config_due (singleton)
SELECT true WHERE NOT EXISTS (SELECT 1 FROM aquidaban.config_due);

-- 4) config_email (vazio, configura-se na tela) -----------------------------------
INSERT INTO aquidaban.config_email (singleton, ativo)
SELECT true, true WHERE NOT EXISTS (SELECT 1 FROM aquidaban.config_email);

-- 5) documentos_emitente (os 7 dos irmãos) ----------------------------------------
INSERT INTO aquidaban.documentos_emitente (tipo_documento_codigo, habilitado)
VALUES ('NFE_EXPORT', true), ('MIC', true), ('CRT', true), ('FATURA_AGREGADA', true),
       ('DUE', true), ('CTE', false), ('MDFE', false)
ON CONFLICT (tipo_documento_codigo) DO NOTHING;

-- 6) numeracao_fiscal (proximo_numero = PRÓXIMO número a usar) ---------------------
INSERT INTO aquidaban.numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
SELECT v.tipo, v.serie, v.proximo
  FROM (VALUES ('NFE_EXPORT',      1, 200),   -- homologação: 1ª NF-e = 200
               ('NFE_SAIDA_LOCAL', 2, 1),
               ('MIC',             1, 1),
               ('CRT',             1, 1),
               ('CTE',             1, 1),
               ('MDFE',            1, 1)) AS v(tipo, serie, proximo)
 WHERE NOT EXISTS (SELECT 1 FROM aquidaban.numeracao_fiscal n
                    WHERE n.tipo_documento_codigo = v.tipo);

-- 7) financeiro: centro de custo + plano de contas (db/financeiro_seed_plano_modelo.sql)
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (1,'VENDAS','Departamento de Vendas',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (2,'ADMIN','Administrativo',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (3,'FINANC','Financeiro',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (4,'MARKETING','Marketing',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (5,'TI','Tecnologia da Informação',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (6,'RH','Recursos Humanos',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (7,'LOGISTICA','Logística',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_centro_custo (id,codigo,descricao,ativo) VALUES (8,'CLOUD','CLOUD',true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('aquidaban.fin_centro_custo','id'), (SELECT GREATEST(MAX(id),1) FROM aquidaban.fin_centro_custo));

INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (1,'1','RECEITAS','R',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (2,'1.1','Vendas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (3,'1.1.01','Vendas de Produtos','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (4,'1.1.02','Vendas de Serviços','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (5,'1.1.03','Revenda de Mercadorias','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (6,'1.2','Receitas Financeiras','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (7,'1.2.01','Juros Recebidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (8,'1.2.02','Descontos Obtidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (9,'1.2.03','Rendimentos de Aplicações','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (10,'1.3','Outras Receitas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (11,'1.3.01','Recuperação de Despesas','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (12,'1.3.02','Venda de Ativos','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (13,'2','DESPESAS','D',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (14,'2.1','Despesas com Pessoal','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (15,'2.1.01','Salários','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (16,'2.1.02','Encargos Sociais','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (17,'2.1.03','Férias','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (18,'2.1.04','13º Salário','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (19,'2.1.05','Vale Transporte','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (20,'2.1.06','Vale Refeição','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (21,'2.1.07','Plano de Saúde','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (22,'2.2','Despesas Administrativas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (23,'2.2.01','Aluguel','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (24,'2.2.02','Energia Elétrica','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (25,'2.2.03','Água e Esgoto','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (26,'2.2.04','Telefone e Internet','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (27,'2.2.05','Material de Escritório','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (28,'2.2.06','Material de Limpeza','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (29,'2.2.07','Correios e Sedex','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (30,'2.3','Despesas com Vendas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (31,'2.3.01','Comissões','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (32,'2.3.02','Propaganda e Marketing','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (33,'2.3.03','Brindes e Amostras','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (34,'2.3.04','Viagens','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (35,'2.4','Despesas Tributárias','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (36,'2.4.01','IRPJ','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (37,'2.4.02','CSLL','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (38,'2.4.03','PIS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (39,'2.4.04','COFINS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (40,'2.4.05','ISS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (41,'2.4.06','ICMS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (42,'2.5','Despesas Financeiras','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (43,'2.5.01','Juros Pagos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (44,'2.5.02','Tarifas Bancárias','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (45,'2.5.03','IOF','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO aquidaban.fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (46,'2.5.04','Descontos Concedidos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('aquidaban.fin_plano_contas','id'), (SELECT GREATEST(MAX(id),1) FROM aquidaban.fin_plano_contas));

-- 8) 1º usuário: clone do hamilton ADMIN do softhamdev (hash idêntico, id novo) -----
INSERT INTO aquidaban.usuarios (nome, sobrenome, usuario, senha, perfil, ativo)
SELECT u.nome, u.sobrenome, u.usuario, u.senha, 'ADMIN', true
  FROM softhamdev.usuarios u
 WHERE u.usuario = 'hamilton' AND u.perfil = 'ADMIN' AND u.ativo
   AND NOT EXISTS (SELECT 1 FROM aquidaban.usuarios a
                    WHERE lower(a.nome) = lower(u.nome) AND lower(a.sobrenome) = lower(u.sobrenome));

COMMIT;
