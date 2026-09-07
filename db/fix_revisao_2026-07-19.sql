-- =============================================================================
-- Correções da Revisão Geral (War Game) — 2026-07-19
-- Só a parte de BANCO. As correções F2/F3/M1/A1 são de código (backend/src).
-- =============================================================================

-- F1 — Dupla emissão da NF-e 7501: índice único parcial garante 1 emissão ATIVA
-- (PROCESSANDO ou AUTORIZADA) por processo. A 2ª tentativa (duplo-clique/2 abas)
-- bate no unique e é rejeitada com 409. REJEITADA sai do índice → permite reemitir.
-- Aplicado por tenant (softhamdev, cosmos, colorado) em 2026-07-19, após checar
-- que NÃO havia duplicatas ativas pré-existentes. Rodar por tenant:
--   SET search_path TO "<tenant>", public;
CREATE UNIQUE INDEX IF NOT EXISTS idx_nfes_saida_processo_ativo
  ON nfes_saida (processo_id)
  WHERE tipo = 'EXPORTACAO' AND status IN ('PROCESSANDO', 'AUTORIZADA');

-- Verificação de duplicata (rodar ANTES de criar o índice num tenant novo):
--   SELECT processo_id, count(*) FROM nfes_saida
--    WHERE tipo='EXPORTACAO' AND status IN ('PROCESSANDO','AUTORIZADA')
--    GROUP BY processo_id HAVING count(*) > 1;
