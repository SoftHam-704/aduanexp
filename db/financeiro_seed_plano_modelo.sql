-- AduanExp — SEED do plano de contas + centro de custo (modelo COPIADO do RepOne public)
-- Roda no schema do tenant. Idempotente (ON CONFLICT). Preserva id/id_pai (hierarquia).
--   SET search_path TO "<tenant>", public; i db/financeiro_seed_plano_modelo.sql

-- centro de custo
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (1,'VENDAS','Departamento de Vendas',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (2,'ADMIN','Administrativo',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (3,'FINANC','Financeiro',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (4,'MARKETING','Marketing',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (5,'TI','Tecnologia da Informação',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (6,'RH','Recursos Humanos',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (7,'LOGISTICA','Logística',true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_centro_custo (id,codigo,descricao,ativo) VALUES (8,'CLOUD','CLOUD',true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('fin_centro_custo','id'), (SELECT GREATEST(MAX(id),1) FROM fin_centro_custo));

-- plano de contas (ordenado por id p/ respeitar id_pai)
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (1,'1','RECEITAS','R',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (2,'1.1','Vendas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (3,'1.1.01','Vendas de Produtos','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (4,'1.1.02','Vendas de Serviços','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (5,'1.1.03','Revenda de Mercadorias','R',3,2,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (6,'1.2','Receitas Financeiras','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (7,'1.2.01','Juros Recebidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (8,'1.2.02','Descontos Obtidos','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (9,'1.2.03','Rendimentos de Aplicações','R',3,6,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (10,'1.3','Outras Receitas','R',2,1,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (11,'1.3.01','Recuperação de Despesas','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (12,'1.3.02','Venda de Ativos','R',3,10,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (13,'2','DESPESAS','D',1,NULL,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (14,'2.1','Despesas com Pessoal','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (15,'2.1.01','Salários','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (16,'2.1.02','Encargos Sociais','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (17,'2.1.03','Férias','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (18,'2.1.04','13º Salário','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (19,'2.1.05','Vale Transporte','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (20,'2.1.06','Vale Refeição','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (21,'2.1.07','Plano de Saúde','D',3,14,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (22,'2.2','Despesas Administrativas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (23,'2.2.01','Aluguel','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (24,'2.2.02','Energia Elétrica','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (25,'2.2.03','Água e Esgoto','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (26,'2.2.04','Telefone e Internet','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (27,'2.2.05','Material de Escritório','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (28,'2.2.06','Material de Limpeza','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (29,'2.2.07','Correios e Sedex','D',3,22,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (30,'2.3','Despesas com Vendas','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (31,'2.3.01','Comissões','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (32,'2.3.02','Propaganda e Marketing','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (33,'2.3.03','Brindes e Amostras','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (34,'2.3.04','Viagens','D',3,30,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (35,'2.4','Despesas Tributárias','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (36,'2.4.01','IRPJ','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (37,'2.4.02','CSLL','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (38,'2.4.03','PIS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (39,'2.4.04','COFINS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (40,'2.4.05','ISS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (41,'2.4.06','ICMS','D',3,35,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (42,'2.5','Despesas Financeiras','D',2,13,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (43,'2.5.01','Juros Pagos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (44,'2.5.02','Tarifas Bancárias','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (45,'2.5.03','IOF','D',3,42,true) ON CONFLICT (id) DO NOTHING;
INSERT INTO fin_plano_contas (id,codigo,descricao,tipo,nivel,id_pai,ativo) VALUES (46,'2.5.04','Descontos Concedidos','D',3,42,true) ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('fin_plano_contas','id'), (SELECT GREATEST(MAX(id),1) FROM fin_plano_contas));
