-- ============================================================================
--  Renumeração dos PROCESSOS 17313..17322 — colorado — 2026-08-05
--  ---------------------------------------------------------------------------
--  CONTEXTO: as 10 notas foram autorizadas com cPais 2496 (ESTADOS UNIDOS) por
--  erro em public.paises — ver db/fix_paises_bacen_2026-08-05.sql. Nada circulou
--  (a operação travou na DU-E). Serão canceladas e reemitidas.
--
--  DECISÃO DO DONO (05/08/2026): renumerar o PRÓPRIO PROCESSO, não só a nota.
--  A casa controla tudo por "nº do processo = nº da NF-e" e faz questão de
--  manter assim. Uma versão anterior deste script preenchia `numero_nota`
--  (processo 17313 → nota 17323), o que preservava o número do processo mas
--  QUEBRAVA essa igualdade. Este script faz o contrário e LIMPA o numero_nota.
--
--  POR QUE PRECISA RENUMERAR: nota cancelada CONSOME o número na SEFAZ.
--  Reemitir com 17313 devolveria duplicidade (rej. 204/539).
--
--  SEGURO PORQUE (verificado em 05/08/2026):
--    · as 6 FKs para `processos` apontam para `id` (uuid), nunca para o número
--      → itens, volumes, consumo, nfes_saida, chaveamento e DU-E seguem intactos
--    · mic / crt / faturas_agregadas estão VAZIAS — nenhum documento de
--      transporte já emitido cita os números antigos
--    · 17323..17332 estão livres (maior número existente = 17322) → sem colisão
--      com unq_processos_numero
--
--  IDEMPOTENTE POR CONSTRUÇÃO: age só sobre processos com numero <= 17322. Depois
--  de renumerados eles saem do alvo sozinhos, então rodar de novo não faz nada
--  (e nunca empurra 17323 → 17333).
--
--  ORDEM: cancelar na tela → ESTE SCRIPT → reemitir na tela.
--  Serve para o piloto de uma nota e para o lote das restantes, sem edição.
-- ============================================================================

\set ON_ERROR_STOP on
BEGIN;
SET search_path TO colorado, public;

-- Alvos: nota cancelada, NENHUMA nota ativa, e ainda no range antigo.
-- "nenhuma ativa" impede renumerar processo cuja nota antiga continua valendo.
CREATE TEMP TABLE alvos ON COMMIT DROP AS
SELECT p.id, p.numero
  FROM processos p
 WHERE p.numero <= 17322
   AND EXISTS (SELECT 1 FROM nfes_saida x
                WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO' AND x.status = 'CANCELADA')
   AND NOT EXISTS (SELECT 1 FROM nfes_saida x
                    WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO'
                      AND x.status IN ('AUTORIZADA','PROCESSANDO'));

\echo '--- processos que serao renumerados agora ---'
SELECT numero AS processo_atual FROM alvos ORDER BY numero;

-- Limpa PRIMEIRO os `numero_nota` reservados por abordagens anteriores. Eles nunca
-- viraram nota emitida, então os números que apontam continuam LIVRES — mantê-los no
-- cálculo da base abaixo desperdiçaria a faixa (começaria em 17324 em vez de 17323).
UPDATE processos p SET numero_nota = NULL
  FROM alvos a WHERE p.id = a.id AND p.numero_nota IS NOT NULL;

-- Base = maior número REALMENTE COMPROMETIDO. Só estas duas fontes contam:
--   nfes_saida.numero → foi à SEFAZ (autorizada ou cancelada consome igual)
--   processos.numero  → em uso por processos existentes
-- `numeracao_fiscal` fica DE FORA de propósito: é um contador que pode ter sido
-- empurrado à frente sem que nenhuma nota tenha usado os números (foi o caso aqui).
-- Ele é ajustado no fim, a partir do resultado real.
WITH base AS (
  SELECT GREATEST(
           (SELECT COALESCE(MAX(numero), 0) FROM nfes_saida),
           (SELECT COALESCE(MAX(numero), 0) FROM processos)
         ) AS n
), novos AS (
  SELECT a.id, (SELECT n FROM base) + row_number() OVER (ORDER BY a.numero) AS novo
    FROM alvos a
)
UPDATE processos p
   SET numero = n.novo,
       -- numero_nota volta a NULL de propósito: com ele vazio, `numeroNfe` cai no
       -- `p.numero` (processos.controller.ts) e a nota herda o número do processo,
       -- que é exatamente a igualdade que o dono quer preservar.
       numero_nota = NULL,
       atualizado_em = now()
  FROM novos n
 WHERE p.id = n.id;

-- A série precisa passar dos números reservados, senão o PRÓXIMO processo criado
-- nasceria com um número já comprometido.
UPDATE numeracao_fiscal
   SET proximo_numero = GREATEST(
         proximo_numero,
         (SELECT COALESCE(MAX(numero), 0) + 1 FROM processos)),
       atualizado_em = now()
 WHERE tipo_documento_codigo = 'NFE_EXPORT';

\echo ''
\echo '--- processos depois (numero do processo = numero da futura NF-e) ---'
SELECT p.numero AS processo,
       COALESCE(p.numero_nota::text, '= numero do processo') AS numero_da_nfe,
       (SELECT string_agg(x.numero || ':' || x.status, ' | ' ORDER BY x.criado_em)
          FROM nfes_saida x WHERE x.processo_id = p.id AND x.tipo = 'EXPORTACAO') AS notas_do_processo
  FROM processos p ORDER BY p.numero;

\echo ''
\echo '--- proximo numero livre da serie ---'
SELECT tipo_documento_codigo, proximo_numero FROM numeracao_fiscal WHERE tipo_documento_codigo = 'NFE_EXPORT';

COMMIT;
