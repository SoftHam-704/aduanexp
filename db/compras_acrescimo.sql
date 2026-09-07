-- ============================================================================
-- AduanExp — COMPRAS: % de acréscimo (margem de exportação) → valor de VENDA.
-- Roda no schema do tenant. Idempotente. Espelha o padrão de vendas_locais
-- (percentual_acrescimo + valor_base/valor_unitario).
-- ----------------------------------------------------------------------------
-- O exportador compra do fabricante por um CUSTO (valor_unitario/valor_total já
-- existentes, snapshot do XML) e exporta com um % de acréscimo por cima. O valor
-- de VENDA = custo × (1 + %/100). É esse valor que alimenta a NF-e de Exportação.
--   notas_entrada.percentual_acrescimo  → % aplicado à nota (todos os itens)
--   notas_entrada_itens.valor_venda_unitario / valor_venda_total  → custo × (1+%)
-- EXCEÇÃO FISCAL: o custo (valor_unitario/valor_total) e o xml_conteudo seguem
--   intocados (snapshot). O valor de venda é um campo NOVO, derivado.
-- COMO RODAR: SET search_path TO "<tenant>", public; \i db/compras_acrescimo.sql
-- ============================================================================
ALTER TABLE notas_entrada       ADD COLUMN IF NOT EXISTS percentual_acrescimo numeric(6,2) NOT NULL DEFAULT 0;
ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS valor_venda_unitario numeric(15,4);
ALTER TABLE notas_entrada_itens ADD COLUMN IF NOT EXISTS valor_venda_total    numeric(15,2);

-- Inicializa o valor de venda = custo onde ainda está nulo (acréscimo 0 = sem margem).
UPDATE notas_entrada_itens
   SET valor_venda_unitario = COALESCE(valor_venda_unitario, valor_unitario),
       valor_venda_total    = COALESCE(valor_venda_total, valor_total)
 WHERE valor_venda_unitario IS NULL OR valor_venda_total IS NULL;
