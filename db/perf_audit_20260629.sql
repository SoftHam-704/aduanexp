-- =============================================================================
-- AduanExp — Auditoria de Performance do Banco (DBA)  ·  2026-06-29
-- Cluster SaveInCloud salesmaster (SP1) · PostgreSQL 16.11 · db `mastersexport`
-- Multi-tenant schema-per-tenant. Tenant DEV de referência = softhamdev.
-- =============================================================================
--
-- DIAGNÓSTICO RESUMIDO
-- --------------------
-- Estado geral: o schema está BEM indexado (FK quase todas cobertas, índices
-- trigram em nomes, parciais em singletons/status). Os volumes de DEV ainda são
-- pequenos (itens_processo ~7.6k, consumo_entrada ~7.6k, processos ~1.4k,
-- notas_entrada ~1.4k; demais < 1k), então tempos absolutos são baixos — porém
-- a FORMA DOS PLANOS revela pontos que degradam com o crescimento.
--
-- pg_stat_statements: NÃO instalado (apenas pg_trgm e plpgsql). Sem histórico de
--   slow queries; análise feita por padrão estático do app + EXPLAIN ANALYZE.
--   >>> RECOMENDADO habilitar pg_stat_statements no cluster (requer
--       shared_preload_libraries + restart → ação do webadmin/infra, NÃO do app).
--
-- Estatísticas estavam DESATUALIZADAS (reltuples=-1 em quase todas as tabelas =
--   nunca passou ANALYZE). Rodei ANALYZE em softhamdev (não-destrutivo). Isso
--   sozinho já melhora a escolha de planos. >>> Garantir autovacuum/ANALYZE ativo.
--
-- Achados principais:
--  (A) 4 FKs SEM índice (viola regra #2): fin_contas_pagar e fin_contas_receber
--      (id_plano_contas, id_centro_custo). -> CORRIGIDO via índices abaixo.
--  (B) Hub de Memorandos: 2 subqueries correlacionadas count/sum por linha
--      batiam idx_processos_memorando_id e re-filtravam `ativo` no heap.
--      -> índice parcial (memorando_id) WHERE ativo deixa SubPlan 1 como
--         Index Only Scan. Medido: 5.56ms -> 2.55ms (~54%), buffers 689 -> 583.
--  (C) Hub de Processos (lista): ORDER BY criado_em DESC, data DESC + WHERE ativo.
--      -> índice parcial ordenado. Medido (lista atual): 7.90ms -> 4.21ms (~47%).
--      Obs.: hoje quase 100% das linhas são ativas, então o planner ainda prefere
--      idx_processos_criado_em; o parcial passa a vencer quando crescer a fração
--      de inativos. Mantido por baixo custo e ganho futuro.
--  (D) MIC "NF-es disponíveis": filtro ns.tipo='EXPORTACAO' AND status='AUTORIZADA'
--      fazia Seq Scan em nfes_saida. -> índice composto (tipo, status).
--  (E) Sobra schema legado `drizzle` (migration tracker do MastersExport) e schema
--      `colorado` (tenant real, mínimo). `drizzle` pode ser removido após
--      confirmação (proposta, não aplicado).
--  (F) v_saldo_entrada: plano saudável (Hash Right Join + HashAggregate, ~19ms p/
--      7.6k linhas). É a fonte de verdade dos saldos; sem gargalo de índice no
--      momento. Ver nota de escalabilidade na seção de propostas.
--
-- idx_scan=0 em quase TODOS os índices não-únicos: os contadores de
--   pg_stat_user_indexes foram zerados (restart/estatística nova) e o DEV tem
--   pouco tráfego. NÃO é evidência de índice inútil -> NENHUM drop recomendado
--   por esse critério agora. Reavaliar após semanas de uso real + pg_stat_statements.
--
-- =============================================================================
-- SEÇÃO 1 — ÍNDICES ADITIVOS SEGUROS (aplicar por tenant)
-- -----------------------------------------------------------------------------
-- Já APLICADOS em softhamdev (DEV) e validados por EXPLAIN. Idempotentes
-- (IF NOT EXISTS) e CONCURRENTLY (não bloqueia escrita). Rodar fora de
-- transação. Para propagar a outro tenant:
--     SET search_path TO "<tenant>", public;   -- e então rodar os CREATE INDEX
-- (CONCURRENTLY exige autocommit; execute statement a statement, não em bloco BEGIN.)
-- =============================================================================

SET search_path TO "softhamdev", public;   -- <<< trocar por tenant ao propagar

-- (A) FKs sem índice — regra #2
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_fin_cp_plano_contas
  ON fin_contas_pagar   (id_plano_contas);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_fin_cp_centro_custo
  ON fin_contas_pagar   (id_centro_custo);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_fin_cr_plano_contas
  ON fin_contas_receber (id_plano_contas);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_fin_cr_centro_custo
  ON fin_contas_receber (id_centro_custo);

-- (B) Hub de Memorandos: counts/sum correlacionados por memorando_id sobre ativos
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_processos_memorando_ativo
  ON processos (memorando_id) WHERE ativo;

-- (C) Hub de Processos: ordenação da lista filtrando ativos
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_processos_ativo_criado
  ON processos (criado_em DESC, data DESC) WHERE ativo;

-- (D) MIC: NF-es de exportação disponíveis para vincular
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_nfes_saida_tipo_status
  ON nfes_saida (tipo, status);

-- Após criar, atualizar estatísticas dos objetos tocados:
-- ANALYZE fin_contas_pagar; ANALYZE fin_contas_receber; ANALYZE processos; ANALYZE nfes_saida;


-- =============================================================================
-- SEÇÃO 2 — PROPOSTAS QUE EXIGEM APROVAÇÃO (NÃO aplicadas)
-- -----------------------------------------------------------------------------
-- Nada aqui é destrutivo "às cegas"; estão comentadas para o dono aprovar.
-- =============================================================================

-- 2.1 (INFRA, fora do app) Habilitar pg_stat_statements no cluster
--     [APLICADO PARCIAL 2026-06-29] `CREATE EXTENSION IF NOT EXISTS pg_stat_statements`
--     rodou OK -> extensão criada em `public` (objeto GLOBAL, NUNCA em tenant — regra #1).
--     PORÉM AINDA NÃO FUNCIONAL: `SHOW shared_preload_libraries` = vazio e a view dá erro
--     "pg_stat_statements must be loaded via shared_preload_libraries".
--     >>> FALTA (ação de INFRA/webadmin no painel SaveInCloud, NÃO via SQL):
--         adicionar `pg_stat_statements` em shared_preload_libraries + RESTART do cluster.
--         Após o restart a view passa a coletar; aí rodar o TOP 20 por total/mean exec time.

-- 2.2 Cobertura extra para o SubPlan 2 do Hub de Memorandos (SUM(total_nota)).
--     Hoje vira Bitmap Heap Scan p/ ler total_nota. Um índice COVERING evita o heap:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_processos_memorando_ativo_cov
--     ON processos (memorando_id) INCLUDE (total_nota) WHERE ativo;
--     (Trade-off: substituiria idx_processos_memorando_ativo; avaliar manter os dois
--      ou só o covering. Requer OK porque é redundância intencional.)

-- 2.3 Limpeza de schema legado `drizzle` (migration tracker do antigo MastersExport).
--     [APLICADO 2026-06-29] Verificado isolado antes do drop: continha só
--     __drizzle_migrations (+ seq + pk); 0 FKs externas apontando p/ ele, 0 views e
--     0 funções de outros schemas o referenciando, 0 dependências cross-schema.
--     Executado: DROP SCHEMA drizzle CASCADE;  -> OK (schema não existe mais).

-- 2.4 Possível redundância de índices em `processos` (12 índices em 1.4k linhas).
--     Vários FKs (incoterm_id, pais_destino_id, veiculo_id, corredor_codigo) podem
--     nunca ser usados como filtro isolado. NÃO remover agora: idx_scan zerado não é
--     prova. Reavaliar com pg_stat_statements + uso real (semanas). Candidatos a
--     revisão futura (somente após evidência):
--       idx_processos_data (há idx_processos_criado_em e o novo parcial ordenado);
--       idx_processos_modal / idx_processos_status (baixa cardinalidade — avaliar
--         se viram parciais por valor "quente" em vez de índice cheio).

-- 2.5 v_saldo_entrada — escalabilidade (sem mudança de contrato).
--     Hoje faz Seq Scan + HashAggregate (ok < 10k linhas). Quando consumo_entrada e
--     notas_entrada_itens crescerem muito, considerar:
--       - índice idx_consumo_entrada_nota_item já existe (bom p/ acesso pontual);
--       - se a view passar a ser consultada SEMPRE por nota/produto, materializar
--         saldos (com rotina de reconciliação — regra #4/#5) em vez de agregar on-the-fly.
--     NÃO alterar a VIEW (é a fonte de verdade); eventual MATERIALIZED VIEW seria
--     objeto novo + job de refresh, com aprovação.

-- =============================================================================
-- SEÇÃO 3 — PLANO DE PROPAGAÇÃO PARA OUTROS TENANTS
-- -----------------------------------------------------------------------------
-- 1. Validado em softhamdev (DEV). 2. Aplicar a SEÇÃO 1 tenant a tenant trocando
--    o search_path (ex.: colorado), em janela de baixo uso, statement a statement
--    (CONCURRENTLY). 3. ANALYZE após. 4. Conferir FK-sem-índice = 0 em cada tenant
--    (a estrutura de tabelas pode diferir entre tenants — colorado tem nomes
--    diferentes: nfes_entrada, manifestos, compras... revisar FK-sem-índice POR
--    tenant antes de aplicar; os nomes da Seção 1 são do schema novo softhamdev).
-- =============================================================================
--
-- 3.1 TENANT `colorado` (estrutura LEGADA, nomes diferentes) — 14 FKs SEM índice.
--     [APLICADO 2026-06-29] Re-verificado antes (14 FKs sem índice confirmadas,
--     tabelas/colunas existem). Criados os 14 índices abaixo (CONCURRENTLY) + ANALYZE.
--     Resultado: colorado FK-sem-índice 14 -> 0. Bloco idempotente (re-execução segura).
--     SEÇÃO 1 (parciais de processos/nfes_saida) NÃO se aplica ao colorado: o tenant
--     legado NÃO possui as tabelas `processos` nem `nfes_saida` (usa manifestos,
--     nfes_entrada, compras...). Por isso só os índices de FK foram criados aqui.
SET search_path TO "colorado", public;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_clientes_exp_moeda      ON clientes_exportacao (moeda_padrao_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_clientes_exp_incoterm   ON clientes_exportacao (incoterm_padrao_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_clientes_exp_pais       ON clientes_exportacao (pais_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_contas_pagar_com        ON contas_pagar (pag_com_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_contas_pagar_for        ON contas_pagar (pag_for_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_dfe_dist_compra         ON dfe_distribuicao (compra_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_empresa_config_cidade   ON empresa_config (cidade_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_cp_centro           ON fin_contas_pagar (cap_centro_custo_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_cp_plano            ON fin_contas_pagar (cap_plano_contas_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_cr_plano            ON fin_contas_receber (car_plano_contas_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_cr_centro           ON fin_contas_receber (car_centro_custo_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_mov_centro          ON fin_movimentacoes (mov_centro_custo_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_fin_mov_plano           ON fin_movimentacoes (mov_plano_contas_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_col_veiculos_motorista      ON veiculos (motorista_id);
-- ANALYZE rodado em: clientes_exportacao, contas_pagar, dfe_distribuicao,
--   empresa_config, fin_contas_pagar, fin_contas_receber, fin_movimentacoes, veiculos.
-- =============================================================================
