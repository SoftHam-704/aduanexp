-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- Correções de CADASTRO apontadas pelo enlastre modelo do Delphi (Enlastre.pdf, PY630004028)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/enlastre_cadastro_2026-08-06.sql
--
-- Não é migration de estrutura — é dado divergente do legado, encontrado ao comparar o nosso
-- enlastre com o modelo oficial em 06/08/2026. Idempotente.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

-- 1) Cédula do motorista paraguaio DERLIS (campo 9 do enlastre: "RG 2.335.230  CPF:").
--    Estava NULL no nosso cadastro, então o documento saía sem a linha do documento.
UPDATE motoristas
   SET rg_cedula = '2.335.230'
 WHERE nome = 'DERLIS ALFREDO GROESSINGER BENITEZ'
   AND NULLIF(rg_cedula, '') IS NULL;

-- 2) ⚠️ ANO DOS VEÍCULOS — mudança REVERTIDA no mesmo dia.
--    O `Enlastre.pdf` traz "1984 - 1987" para o conjunto FAF-203/BAA-833 e eu troquei o cadastro
--    (2008/2006) para bater com ele. Errado: o MIC BR630004026, gerado pelo MESMO Delphi para os
--    MESMOS veículos, imprime "2008 - 2006". O legado se contradiz entre os dois documentos, e o
--    cadastro (importado da frota) concorda com o MIC — que é o papel que viaja com a carga.
--    Fica valendo o CADASTRO. Se um dia se confirmar 1984/1987, corrige-se no cadastro do veículo
--    pela tela, não por script.
UPDATE veiculos SET ano = 2008 WHERE regexp_replace(placa, '\W', '', 'g') = 'FAF203' AND ano = 1984;
UPDATE veiculos SET ano = 2006 WHERE regexp_replace(placa, '\W', '', 'g') = 'BAA833' AND ano = 1987;

-- 3) O MIC guarda um SNAPSHOT do veículo (mic_veiculos.placa/marca/ano) tirado na emissão, então
--    mexer só no cadastro não conserta o campo 14 dos MICs já emitidos. Diferente da NF-e, o MIC
--    não é documento fiscal transmitido — é papel de transporte reimpresso a cada viagem —, logo
--    o snapshot pode ser realinhado com o cadastro. Aqui isso desfaz o passo 2 acima nos MICs.
UPDATE mic_veiculos mv
   SET ano = v.ano::text
  FROM veiculos v
 WHERE v.id = mv.veiculo_id
   AND v.ano IS NOT NULL
   AND COALESCE(mv.ano, '') IS DISTINCT FROM v.ano::text;

-- Conferência: campo 14 de cada MIC × cadastro do veículo
SELECT m.numero, mv.papel, mv.placa, mv.ano AS campo_14, v.ano AS cadastro,
       CASE WHEN mv.ano = v.ano::text THEN 'ok' ELSE 'DIVERGE' END AS confere
  FROM mic_veiculos mv
  JOIN mic m ON m.id = mv.mic_id
  LEFT JOIN veiculos v ON v.id = mv.veiculo_id
 ORDER BY m.numero, mv.papel;
