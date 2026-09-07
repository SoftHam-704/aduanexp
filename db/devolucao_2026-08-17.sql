-- ============================================================================
-- DEVOLUÇÃO DE COMPRA — migration mínima (2026-08-17)
--
-- War game v2 (docs/war-game-devolucao/): devolução NÃO é classe nova de documento.
-- É SAÍDA NÃO-EXPORTAÇÃO — o mesmo nicho da venda local, que já existe no schema desde a
-- Fase 1 (vendas_locais + vendas_locais_itens) e cujo módulo nunca foi construído.
--
-- Por isso esta migration é ADITIVA e pequena. O que NÃO precisou mudar, ao contrário do que
-- a v1 do war game supunha:
--   · chk_nfes_saida_origem  — JÁ aceita (tipo='LOCAL' AND venda_local_id IS NOT NULL)
--   · v_saldo_entrada        — saída não-exportação JÁ é o destino 'INTERNO'
--   · chk_consumo_origem     — idem
--
-- ⚠️ ARMADILHA MULTI-TENANT (corrigida 17/08/2026): pg_constraint é GLOBAL. Conferir só
--    `conname` faz o 2º tenant PULAR a criação porque o 1º já usou aquele nome — as colunas
--    entram e os CHECKs não. Sempre escopar por `conrelid = 'tabela'::regclass`.
--
-- Idempotente. Rodar por tenant:  SET search_path TO "<tenant>", public;  \i este arquivo
-- Ordem: softhamdev (DEV) → validar → colorado → cosmos.
-- ============================================================================

-- ── 0. SEED GLOBAL (public) — tipo de documento novo ────────────────────────
-- ⚠️ ÚNICA parte desta migration que toca `public`. Regra 1 da casa: tabela global é
-- referência compartilhada, mantida CENTRALMENTE por migration da SoftHam — nunca pelo app,
-- que só faz SELECT. Entra aqui porque `numeracao_fiscal.tipo_documento_codigo` tem FK para
-- `public.tipos_documento_fiscal`, e só existia o tipo de EXPORTAÇÃO (NFE_EXPORT).
--
-- Por que um tipo NOVO em vez de reusar NFE_EXPORT: se a devolução dividisse a série da
-- exportação, um documento queimaria o número do outro — exatamente a falha que gerou 539 em
-- looping em 17/08/2026. Série separada é a lição daquele dia virada estrutura.
--
-- Idempotente: rodar por vários tenants insere uma vez só.
INSERT INTO public.tipos_documento_fiscal (codigo, sigla, nome)
SELECT 'NFE_SAIDA_LOCAL', 'NF-e', 'NF-e de Saída Local (venda interna / devolução — modelo 55)'
 WHERE NOT EXISTS (SELECT 1 FROM public.tipos_documento_fiscal WHERE codigo = 'NFE_SAIDA_LOCAL');

-- ── 1. Finalidade da saída ──────────────────────────────────────────────────
-- VENDA     = venda no mercado interno (finNFe 1, CFOP 5102/6102, com pagamento)
-- DEVOLUCAO = devolução de compra    (finNFe 4, CFOP 5202/6202/5411/6411, tPag 90)
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS finalidade varchar(12) NOT NULL DEFAULT 'VENDA';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendas_locais_finalidade'
                   AND conrelid = 'vendas_locais'::regclass) THEN
    ALTER TABLE vendas_locais ADD CONSTRAINT chk_vendas_locais_finalidade
      CHECK (finalidade IN ('VENDA','DEVOLUCAO'));
  END IF;
END $$;

-- ── 2. Nota de origem (o NFref da devolução) ────────────────────────────────
-- Devolução SEM chave referenciada é rejeitada pela SEFAZ. O CHECK garante o par:
-- se é DEVOLUCAO, tem que ter chave de 44 dígitos.
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS chave_referenciada char(44);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendas_locais_devolucao_ref'
                   AND conrelid = 'vendas_locais'::regclass) THEN
    ALTER TABLE vendas_locais ADD CONSTRAINT chk_vendas_locais_devolucao_ref
      CHECK (finalidade <> 'DEVOLUCAO' OR chave_referenciada IS NOT NULL);
  END IF;
END $$;

-- ── 3. Snapshot fiscal da nota devolvida (REGRA 4) ──────────────────────────
-- A devolução da ASTRA é AVULSA: a nota de origem nunca deu entrada no sistema, então o XML
-- não existe em notas_entrada. Ele é guardado AQUI, como veio — é dele que sai o espelho dos
-- impostos, e é ele que prova o que foi devolvido. Nunca normalizar via JOIN.
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS xml_origem text;

-- Destinatário da devolução = quem nos vendeu. Em devolução avulsa o fornecedor pode não estar
-- cadastrado; o snapshot do XML basta para emitir e para auditar depois.
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS destinatario_snapshot jsonb;

-- ── 4. Rastreio item→item de origem ─────────────────────────────────────────
-- Guarda o nItem da nota de origem: é o que amarra a devolução parcial à linha certa e
-- permite conferir o rateio depois.
ALTER TABLE vendas_locais_itens ADD COLUMN IF NOT EXISTS numero_item_origem integer;

-- ── 5. Numeração ────────────────────────────────────────────────────────────
-- Série própria para saída não-exportação evita colidir com a série da NF-e de exportação.
-- (Lição de 17/08: número queimado por outro documento gera 539 em looping.)
INSERT INTO numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
SELECT 'NFE_SAIDA_LOCAL', 1, 1
 WHERE NOT EXISTS (SELECT 1 FROM numeracao_fiscal WHERE tipo_documento_codigo = 'NFE_SAIDA_LOCAL');

-- ── 6. Índices das FKs (regra 3 da casa: FK SEMPRE indexada) ────────────────
CREATE INDEX IF NOT EXISTS idx_vendas_locais_itens_venda ON vendas_locais_itens (venda_id);
CREATE INDEX IF NOT EXISTS idx_vendas_locais_finalidade ON vendas_locais (finalidade);
-- Busca por nota devolvida (parcial: só devolução tem chave).
CREATE INDEX IF NOT EXISTS idx_vendas_locais_chave_ref ON vendas_locais (chave_referenciada)
  WHERE chave_referenciada IS NOT NULL;

-- ============================================================================
-- VALIDAÇÃO pós-migration (rodar e conferir):
--   -- nada pode ter mudado no saldo (devolução ainda não existe):
--   SELECT count(*), COALESCE(SUM(qtd_em_estoque),0) FROM v_saldo_entrada;
--   -- o CHECK barra devolução sem chave:
--   INSERT INTO vendas_locais (finalidade) VALUES ('DEVOLUCAO');  -- deve FALHAR
--   -- FK sem índice = 0:
--   SELECT c.conrelid::regclass, c.conname FROM pg_constraint c WHERE c.contype='f'
--     AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid
--                      AND (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey);
-- ============================================================================

-- ── 7. Nº da NF-e emitida (gravado ao autorizar) ────────────────────────────
-- Mesma separação do processo de exportação: o nº do DOCUMENTO fiscal mora aqui, não é
-- derivado do id do registro. Lição de 17/08 — assumir que um número serve de outro custa caro.
ALTER TABLE vendas_locais ADD COLUMN IF NOT EXISTS numero_nfe integer;
