-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Correção manual da QUANTIDADE TRIBUTÁVEL da nota de entrada (2026-08-07)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/qtd_trib_ajuste_2026-08-07.sql
-- Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- POR QUE ISTO EXISTE. O fornecedor emitiu a nota 69825 com `quantidade = 16.128 KG` e
-- `quantidade_trib = 16.934,4 KG` — mesma unidade, quantidades diferentes (5% a mais). Quando
-- uCom e uTrib são a MESMA unidade, os dois valores têm de ser iguais. É erro do emitente, e o
-- gerente da Colorado precisa corrigir para a NF-e de exportação sair certa.
--
-- 🔴 O CUIDADO QUE ESTAS COLUNAS PROTEGEM. A regra #4 do CLAUDE.md preserva o **XML da nota de
-- entrada como recebido** — e ele continua intacto: quem muda é a tabela lida pelo sistema.
-- Isso cria, de propósito, uma divergência entre o XML e o banco. Sem rastro, daqui a seis meses
-- o chaveamento (que é a PROVA de fim específico para a SEFAZ) mostraria 16.128 enquanto o XML
-- guardado diz 16.934,4, e ninguém saberia dizer se foi correção ou defeito.
--
-- Com o rastro, a resposta ao fiscal é uma consulta: valor original, valor novo, quem mudou,
-- quando e por quê.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

ALTER TABLE notas_entrada_itens
    ADD COLUMN IF NOT EXISTS quantidade_trib_xml numeric,          -- o que veio no XML do fornecedor
    ADD COLUMN IF NOT EXISTS trib_ajustada_em    timestamptz,
    ADD COLUMN IF NOT EXISTS trib_ajustada_por   varchar(120),
    ADD COLUMN IF NOT EXISTS trib_ajuste_motivo  text;

COMMENT ON COLUMN notas_entrada_itens.quantidade_trib_xml IS
  'Quantidade tributável ORIGINAL, como veio no XML do fornecedor. Preenchida na primeira correção manual; NULL = nunca foi corrigida.';

-- Conferência: itens já corrigidos (nenhum, na primeira execução)
SELECT ne.numero AS nota, nei.descricao, nei.quantidade, nei.unidade,
       nei.quantidade_trib_xml AS trib_original, nei.quantidade_trib AS trib_atual,
       nei.trib_ajustada_por, nei.trib_ajustada_em
  FROM notas_entrada_itens nei
  JOIN notas_entrada ne ON ne.id = nei.nota_entrada_id
 WHERE nei.quantidade_trib_xml IS NOT NULL
 ORDER BY nei.trib_ajustada_em DESC;
