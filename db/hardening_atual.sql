-- ============================================================================
-- AduanExp — HARDENING ATUAL (consolidado) — A-08, missão UAT 2026-08-01
-- ----------------------------------------------------------------------------
-- O db/fix_revisao_2026-07-19.sql prometia "as correções da revisão" mas só tinha
-- 1 das 4 (F1/idx_nfes_saida_processo_ativo). As outras 3 foram aplicadas ao vivo
-- nos tenants em produção (softhamdev/colorado/cosmos) direto pelo psql/painel e
-- nunca entraram em arquivo versionado — este arquivo fecha essa lacuna (A-08),
-- reunindo TUDO que deve existir em qualquer tenant, num único lugar idempotente.
--
-- ⚠️ ESTE ARQUIVO NÃO FOI EXECUTADO POR ESTE AGENTE. Rodar por tenant, um de
-- cada vez, com backup/snapshot recente:
--   SET search_path TO "<tenant>", public;
--   \i db/hardening_atual.sql
--
-- Idempotente: CREATE ... IF NOT EXISTS / DROP COLUMN IF EXISTS em tudo — re-rodar
-- num tenant que já tem os objetos é no-op seguro. Blocos com UNIQUE que podem
-- achar duplicata pré-existente trazem a query de verificação ANTES do índice;
-- se aparecer alguma linha, PARE (dedup é decisão do dono, não da IA — ver
-- ledger D-03/R-03 do war-game).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1) F1 (war-game 2026-07-19) — dupla emissão da NF-e 7501: garante 1 emissão
--    ATIVA (PROCESSANDO ou AUTORIZADA) por processo. REJEITADA sai do índice
--    parcial → permite reemitir. Já em db/fix_revisao_2026-07-19.sql; repetido
--    aqui só para consolidar num único arquivo de referência (pode já existir).
-- ----------------------------------------------------------------------------
-- Verificação prévia (rodar ANTES, se o índice ainda não existir neste tenant):
--   SELECT processo_id, count(*) FROM nfes_saida
--    WHERE tipo='EXPORTACAO' AND status IN ('PROCESSANDO','AUTORIZADA')
--    GROUP BY processo_id HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS idx_nfes_saida_processo_ativo
  ON nfes_saida (processo_id)
  WHERE tipo = 'EXPORTACAO' AND status IN ('PROCESSANDO', 'AUTORIZADA');


-- ----------------------------------------------------------------------------
-- 2) A-04 (war-game pré-go-live 2026-08-01) — processos.numero (= nº da NF-e,
--    herdado do legado man_lancamento) era obtido por MAX+1 sem lock e SEM
--    UNIQUE: dois usuários concorrentes podiam gravar o mesmo número, e a
--    duplicata só apareceria no balcão da aduana. Já em db/fix_golive_2026-08-01.sql;
--    repetido aqui para consolidar (pode já existir).
-- ----------------------------------------------------------------------------
-- Verificação prévia:
--   SELECT numero, count(*) FROM processos
--    WHERE numero IS NOT NULL GROUP BY numero HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero ON processos (numero);

-- A-04 (residual) — o nº EFETIVAMENTE transmitido à SEFAZ é `numero_nota || numero`
-- (processos.controller.ts ~695/733). Índice PARCIAL porque numero_nota é opcional
-- (NULL = usa-se `numero`), e NULLs não colidem entre si.
-- Verificação prévia:
--   SELECT numero_nota, count(*) FROM processos
--    WHERE numero_nota IS NOT NULL GROUP BY numero_nota HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero_nota
  ON processos (numero_nota) WHERE numero_nota IS NOT NULL;


-- ----------------------------------------------------------------------------
-- 3) Fase 2 transporte (MIC/CRT) — numeração e vínculo N:N sem UNIQUE no DDL
--    original (db/mic_fase2_tenant.sql, db/crt_fase2_tenant.sql tinham só índice
--    comum idx_mic_numero / idx_crt_numero, não único). Aplicado ao vivo nos
--    tenants em produção; nunca entrou em arquivo — consolidado aqui (A-08).
-- ----------------------------------------------------------------------------
-- Verificação prévia mic.numero:
--   SELECT numero, count(*) FROM mic GROUP BY numero HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS unq_mic_numero ON mic (numero);

-- Verificação prévia crt.numero:
--   SELECT numero, count(*) FROM crt GROUP BY numero HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS unq_crt_numero ON crt (numero);

-- mic_nfes_saida(nfe_saida_id): UNIQUE — 1 NF-e em 1 único MIC.
-- ✅ TENSÃO RESOLVIDA em 2026-08-01 pelo ofício do dono. O comentário antigo do DDL
-- ("1 NF-e pode, em tese, constar em manifestos distintos") estava ERRADO e foi corrigido
-- em mic_fase2_tenant.sql. A regra real é FÍSICA:
--   MIC = 1 CAMINHÃO. A nota acompanha a carga; não existe meia nota viajando em outro
--   veículo. Se a carga não couber inteira, o exportador AJUSTA OS ITENS DO PROCESSO e
--   exporta o que cabe — o resto fica em estoque para o próximo processo. É por isso que
--   os itens do processo são editáveis (até a NF-e ser autorizada, quando a guarda A-01
--   tranca) e é a razão de ser de comprado = exportado + vendido_interno + em_estoque.
-- Verificação prévia (se algum tenant tiver duplicata, é DADO ERRADO, não exceção legítima):
--   SELECT nfe_saida_id, count(*) FROM mic_nfes_saida GROUP BY nfe_saida_id HAVING count(*) > 1;
CREATE UNIQUE INDEX IF NOT EXISTS unq_mic_nfes_saida_nfe_saida_id ON mic_nfes_saida (nfe_saida_id);


-- ----------------------------------------------------------------------------
-- 4) Colunas zumbis em notas_entrada_itens — quantidade_exportada e
--    quantidade_vendida_interna (fase1_nucleo.sql:288-289) nunca foram lidas
--    nem escritas pelo backend: a baixa de saldo real é feita por
--    consumo_entrada + v_saldo_entrada (fonte de verdade, CLAUDE.md regra #5).
--    Higiene de schema (CLAUDE.md regra #3: sem campos zumbis).
-- ----------------------------------------------------------------------------
ALTER TABLE notas_entrada_itens DROP COLUMN IF EXISTS quantidade_exportada;
ALTER TABLE notas_entrada_itens DROP COLUMN IF EXISTS quantidade_vendida_interna;


-- ============================================================================
-- VERIFICAÇÃO FINAL — confere que os 6 índices esperados existem no tenant atual.
-- Espera-se count = 6 (mais duplicatas se o schema tiver índices com outro nome
-- cobrindo a mesma coisa — cheque manualmente se vier diferente de 6).
-- ============================================================================
SELECT count(*) AS indices_hardening_encontrados
FROM pg_indexes
WHERE schemaname = current_schema()
  AND indexname IN (
    'idx_nfes_saida_processo_ativo',
    'unq_processos_numero',
    'unq_processos_numero_nota',
    'unq_mic_numero',
    'unq_crt_numero',
    'unq_mic_nfes_saida_nfe_saida_id'
  );
