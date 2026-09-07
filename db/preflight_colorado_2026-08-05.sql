-- ============================================================================
--  Pré-voo cadastral do tenant `colorado` — 2026-08-05
--  ---------------------------------------------------------------------------
--  Limpeza dos defeitos herdados do ETL do legado que apareceriam DENTRO do
--  primeiro processo real de exportação (MIC/CRT saem para a aduana paraguaia).
--
--  Este arquivo contém APENAS o que é inequívoco. O que depende de decisão do
--  dono (falsos importadores, CPF no campo CNPJ de terceiros) está listado no
--  rodapé como PENDENTE — de propósito NÃO executa.
--
--  Autorização: dono confirmou em 05/08/2026 que COLORADO TRANSPORTES e
--  COMERCIAL EXPORTADORA COLORADO são "empresas do mesmo dono" → mesmo endereço.
--
--  Endereço-fonte: config_emitente do tenant + modelo oficial preenchido em
--  docs/IMPRESSAO_MIC_CRT.md campo 1 do CRT (`Cep: 79490000 PONTA PORÃ / MS`).
--
--  IDEMPOTENTE · TRANSACIONAL. Rodar com:
--     SET search_path TO colorado, public;  \i db/preflight_colorado_2026-08-05.sql
-- ============================================================================

\set ON_ERROR_STOP on
BEGIN;

SET search_path TO colorado, public;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. ENDEREÇO DAS TRANSPORTADORAS DO GRUPO COLORADO
--    Campo 1 do MIC e campo 3 do CRT imprimem "nome e endereço do transportador".
--    As 6 transportadoras estavam com `endereco` vazio → documento aduaneiro
--    saía em branco nesse campo. Só as 3 do grupo são tratadas aqui; as demais
--    (A. RODRIGUES, DATA DESPACHOS, SARA DE JESUS) são terceiros — endereço
--    desconhecido, ficam pendentes.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE transportadoras SET
    endereco      = 'RUA ALEXANDRE GUSMAO',
    numero        = '177',
    bairro        = 'CENTRO',
    cep           = '79490-000',
    cidade_id     = 1,          -- public.cidades: PONTA PORÃ / MS
    uf            = 'MS',
    atualizado_em = now()
 WHERE regexp_replace(cnpj, '\D', '', 'g') IN (
        '32488581000149',   -- COLORADO TRANSPORTES LTDA        (DV válido)
        '32488581000159',   -- COLORADO TRANSPORTES LTDA        (duplicata, DV inválido)
        '01524628000159'    -- COMERCIAL EXPORTADORA COLORADO   (= CNPJ do emitente)
      );

-- ─────────────────────────────────────────────────────────────────────────────
-- 1b. INSCRIÇÃO ESTADUAL DA COLORADO TRANSPORTES
--     Vai em `transporta.IE` → campo "INSCRIÇÃO ESTADUAL" da faixa TRANSPORTADOR
--     do DANFE, hoje NULL no cadastro.
--     ⚠️ FONTE: DANFE do sistema legado, conferido pelo dono em 05/08/2026 —
--     não veio de documento oficial da empresa. CONFIRMAR antes de considerar
--     definitivo. Só preenche se estiver vazia: nunca sobrescreve valor existente.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE transportadoras
   SET inscricao_estadual = '284364258', atualizado_em = now()
 WHERE regexp_replace(cnpj, '\D', '', 'g') = '32488581000149'
   AND COALESCE(NULLIF(inscricao_estadual, ''), NULL) IS NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. TYPOS DE RAZÃO SOCIAL (imprimem no documento)
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE transportadoras
   SET nome = 'COMERCIAL EXPORTADORA COLORADO LTDA', atualizado_em = now()
 WHERE nome = 'COMERCILA EXPORTADORA COLORADO LTDA';

UPDATE veiculos
   SET proprietario_nome = 'COLORADO TRANSPORTES LTDA', atualizado_em = now()
 WHERE proprietario_nome = 'COLORADO TRSNAPORTES LTDA';

-- Normaliza as variações sem "LTDA" para a razão social completa (campo 9 do MIC
-- imprime "nome e endereço do proprietário do caminhão original"). O ensaio de
-- 05/08 mostrou que as DUAS empresas do grupo têm a variação truncada — dois
-- veículos do mesmo dono sairiam com nomes diferentes no mesmo documento.
UPDATE veiculos
   SET proprietario_nome = 'COLORADO TRANSPORTES LTDA', atualizado_em = now()
 WHERE proprietario_nome = 'COLORADO TRANSPORTES';

UPDATE veiculos
   SET proprietario_nome = 'COMERCIAL EXPORTADORA COLORADO LTDA', atualizado_em = now()
 WHERE proprietario_nome IN ('COMERCIAL EXPORTADORA COLORADO', 'COMERCILA EXPORTADORA COLORADO LTDA');

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. DESDUPLICAR "COLORADO TRANSPORTES LTDA"
--    32.488.581/0001-49 é o CNPJ VÁLIDO (dígito verificador confere).
--    32.488.581/0001-59 tem DV inválido — é a linha digitada errada no legado.
--    Ela tem 1 veículo preso (HQN9823, o mesmo do typo "TRSNAPORTES"), então
--    NÃO pode ser apagada antes de remanejar. Ordem: mover veículo → desativar.
--    Desativa (ativo=false) em vez de DELETE: preserva trilha e é reversível.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE veiculos v SET
    transportadora_id = (SELECT id FROM transportadoras
                          WHERE regexp_replace(cnpj,'\D','','g') = '32488581000149' LIMIT 1),
    atualizado_em = now()
 WHERE v.transportadora_id = (SELECT id FROM transportadoras
                               WHERE regexp_replace(cnpj,'\D','','g') = '32488581000159' LIMIT 1);

UPDATE transportadoras SET ativo = false, atualizado_em = now()
 WHERE regexp_replace(cnpj,'\D','','g') = '32488581000159'
   AND NOT EXISTS (SELECT 1 FROM veiculos v WHERE v.transportadora_id = transportadoras.id);

-- ─────────────────────────────────────────────────────────────────────────────
-- CONFERÊNCIA
--
-- ⚠️ Rodando o arquivo inteiro (`\i`), estes SELECTs saem no output e o COMMIT
--    abaixo executa em seguida — eles MOSTRAM o resultado, não seguram a gravação.
--    Para ENSAIAR sem gravar, troque o `COMMIT;` do fim por `ROLLBACK;`: os
--    SELECTs mostram exatamente como a tabela ficaria e nada é persistido.
--    `ON_ERROR_STOP` garante que qualquer erro aborta antes de chegar ao COMMIT.
--
-- Nota p/ clientes gráficos (pgAdmin/DBeaver/painel): as 3 linhas iniciadas por
-- `\` são meta-comandos do psql. Remova-as se não for rodar por psql.
-- ─────────────────────────────────────────────────────────────────────────────
\echo '--- transportadoras depois ---'
SELECT nome, cnpj, COALESCE(NULLIF(endereco,''),'** VAZIO **') endereco, numero, cep, uf, ativo,
       (SELECT count(*) FROM veiculos v WHERE v.transportadora_id = t.id) veiculos
  FROM transportadoras t ORDER BY ativo DESC, nome;

\echo '--- proprietarios de veiculo depois ---'
SELECT DISTINCT proprietario_nome, count(*) FROM veiculos GROUP BY 1 ORDER BY 1;

COMMIT;

-- ============================================================================
--  🔴 PENDENTE — NÃO executado, precisa de decisão do dono
--  ---------------------------------------------------------------------------
--  (a) 11 dos 13 clientes são `LEGADO-xxx` sem RUC/endereço. Destes, 7 são
--      INDÚSTRIAS BRASILEIRAS (CORTAG, EMBRAMACO, FRAGNANI, JAPI ×2,
--      SAINT-GOBAIN, COGO E SANDRI, CERÂMICA ARAL MOREIRA).
--      ⚠️ NÃO desativar às cegas: `vendas_locais` (mercado interno) é o 2º
--      caminho de baixa do domínio — cliente brasileiro pode ser legítimo ALI.
--      O defeito real talvez seja o SELETOR do processo de exportação não
--      filtrar por país. Decisão do dono: desativar, ou filtrar em código?
--
--  (b) DISTRIBUIDORA SAN MIGUEL SRL (paraguaia, real) está sem moeda e sem
--      incoterm. O CIMENTÃO usa PYG + FCA. Confirmar se serve para a SAN MIGUEL:
--        UPDATE clientes SET moeda_padrao_id    = (SELECT id FROM public.moedas    WHERE codigo='PYG'),
--                            incoterm_padrao_id = (SELECT id FROM public.incoterms WHERE codigo='FCA')
--         WHERE documento = 'LEGADO-745';
--
--  (c) A. RODRIGUES LTDA e DATA DESPACHOS têm CPF no campo `cnpj`
--      (448.378.101-44 = CPF do motorista Airton; 251.913.069-53 = CPF do Rudi).
--      São transportadores autônomos? Se sim, o campo precisa aceitar CPF —
--      é modelagem, não dado. Acionar o subagente `dba`.
--
--  (d) `motoristas` não tem coluna RG — campo 36 do MIC imprime RG.
--      Lacuna estrutural já registrada em docs/IMPRESSAO_MIC_CRT.md:149.
--
--  (e) `veiculos.capacidade`/`tara` misturam TONELADA e QUILO na mesma coluna
--      (40.00/17.00 vs 32000.00 vs 40000.00/1700.00 vs 40.00/17000.00).
--      Não bloqueia a carga de hoje (41 kg), mas o número imprime no MIC.
-- ============================================================================
