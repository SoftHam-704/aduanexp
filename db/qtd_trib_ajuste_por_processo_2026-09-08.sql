-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Correção manual da QUANTIDADE TRIBUTÁVEL por PROCESSO (2026-09-08)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/qtd_trib_ajuste_por_processo_2026-09-08.sql
-- Idempotente. TESTAR em softhamdev antes de propagar para colorado/cosmos.
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- POR QUE ISTO EXISTE. Um mesmo item de nota de compra (notas_entrada_itens) pode ser
-- consumido por 2+ processos (rateio de carga entre caminhões — consumo_entrada). Até aqui,
-- a ÚNICA correção possível de quantidade_trib era na NOTA (db/qtd_trib_ajuste_2026-08-07.sql),
-- propagada por RATEIO PROPORCIONAL para TODOS os processos que a consomem
-- (processos.controller.ts, updateQuantidadeTrib, UPDATE itens_processo ip ... WHERE
-- ce.nota_entrada_item_id = $2 — sem filtro de processo).
--
-- 🔴 O BUG REAL (Cosmos, relatado pelo Amarildo). Um item foi corrigido com fator 0,8 na nota
-- e propagado IGUALMENTE para os 2 processos que o consumiam. Só que apenas UM dos processos
-- tinha o problema do fornecedor — o outro devia manter comercial = tributável (fator 1). A
-- propagação em bloco não tem como representar "cada processo, seu próprio fator": ela assume
-- que o rateio de carga (quantidade comercial) é proporcional ao erro de tributação, o que é
-- uma coincidência, não uma regra.
--
-- O QUE MUDA. quantidade_trib de itens_processo passa a ser editável DIRETAMENTE por processo
-- (rota nova, fora deste arquivo). Precisa do MESMO padrão de rastro que já existe na nota,
-- porque este valor vira qTrib TRANSMITIDO na NF-e de exportação (nfe-export-payload.ts) e
-- alimenta o chaveamento (prova de fim específico perante a SEFAZ). Sem rastro, "por que este
-- processo tem um valor diferente do que o rateio da nota geraria" vira pergunta sem resposta.
--
-- POR QUE "quantidade_trib_original" E NÃO "..._xml" (como na nota). Em itens_processo o valor
-- de referência ANTES da correção manual não é necessariamente o XML bruto do fornecedor — é o
-- valor que a PROPAGAÇÃO (rateio proporcional a partir da nota) gravou no momento do vínculo.
-- Pode já divergir do XML se a nota tivesse sido corrigida antes de o processo existir. Chamar
-- de "_xml" aqui seria impreciso; "_original" é o valor imediatamente anterior ao ajuste manual
-- deste processo, seja ele o valor propagado da nota ou uma correção anterior.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

ALTER TABLE itens_processo
    ADD COLUMN IF NOT EXISTS quantidade_trib_original numeric(15,4), -- valor antes do 1º ajuste manual NESTE processo (propagado da nota ou herdado do vínculo)
    ADD COLUMN IF NOT EXISTS trib_ajustada_em         timestamptz,
    ADD COLUMN IF NOT EXISTS trib_ajustada_por        varchar(120),
    ADD COLUMN IF NOT EXISTS trib_ajuste_motivo        text;

COMMENT ON COLUMN itens_processo.quantidade_trib_original IS
  'Quantidade tributável do item ANTES da 1ª correção manual feita diretamente neste processo (herdada da propagação/rateio a partir da nota de entrada, ou de vínculo anterior). Preenchida via COALESCE na primeira correção; NULL = quantidade_trib deste processo nunca foi corrigida manualmente (segue o valor propagado pela nota).';
COMMENT ON COLUMN itens_processo.trib_ajustada_em  IS 'Timestamp da correção manual de quantidade_trib feita neste processo especificamente (independente de outros processos que consomem o mesmo item de entrada).';
COMMENT ON COLUMN itens_processo.trib_ajustada_por IS 'Usuário que corrigiu quantidade_trib neste processo.';
COMMENT ON COLUMN itens_processo.trib_ajuste_motivo IS 'Motivo da correção manual — por que ESTE processo tem qTrib diferente do rateio automático da nota.';

-- Conferência: itens de processo já corrigidos manualmente (nenhum, na primeira execução)
SELECT p.numero AS processo, ip.descricao, ip.quantidade AS qtd_comercial, ip.unidade,
       ip.quantidade_trib_original AS trib_original, ip.quantidade_trib AS trib_atual,
       ip.trib_ajustada_por, ip.trib_ajustada_em, ip.trib_ajuste_motivo
  FROM itens_processo ip
  JOIN processos p ON p.id = ip.processo_id
 WHERE ip.quantidade_trib_original IS NOT NULL
 ORDER BY ip.trib_ajustada_em DESC;
