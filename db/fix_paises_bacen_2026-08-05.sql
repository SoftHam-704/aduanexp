-- ============================================================================
--  public.paises.codigo_bacen — CORREÇÃO DO PARAGUAI (e vizinhos) — 2026-08-05
--  ---------------------------------------------------------------------------
--  ACHADO: o Paraguai estava gravado com codigo_bacen = '2496', que é o código
--  dos ESTADOS UNIDOS. Único código DUPLICADO em toda a tabela (Estados Unidos
--  e Paraguai dividiam o 2496).
--
--  COMO APARECEU: o Portal Único Siscomex exibiu "País do importador: Estados
--  Unidos" na DU-E 26BR0014042272. Em todo o resto do sistema saía "Paraguai" —
--  porque tudo mais mostra `xPais` (TEXTO), e só o Siscomex lê o `cPais` (CÓDIGO).
--  O texto estava certo e o código errado: o tipo de defeito que passa por todas
--  as conferências visuais e só aparece no consumidor final do dado.
--
--  IMPACTO: as 10 NF-es autorizadas do tenant `colorado` (17313..17322) foram
--  transmitidas com cPais 2496. A SEFAZ autorizou — 2496 é um código VÁLIDO,
--  só que de outro país. Notas formalmente válidas, materialmente erradas.
--  Este script NÃO mexe nelas (regra 4 do CLAUDE.md: snapshot fiscal do que foi
--  emitido é imutável). O que fazer com elas é decisão do dono + despachante.
--
--  FONTE dos códigos (conferida em 2026-08-05, duas fontes independentes):
--    https://hdtecnologia.net/tabela-de-codigos-dos-paises-cpais-utilizados-na-emissao-da-nf-e-e-ct-e/
--    https://espiaonfe.com.br/blog/tabela-de-codigos-dos-paises-cpais-utilizados-na-emissao-da-nfe-e-cte
--
--  ⚠️ ESCOPO DELIBERADAMENTE ESTREITO: corrige só os países CONFERIDOS um a um.
--  A auditoria de 13 países achou 8 errados — a tabela inteira é suspeita e pede
--  RESEED COMPLETO contra a fonte oficial (Portal NF-e › Documentos › Diversos).
--  Isso é trabalho à parte, para o subagente `dba`, e NÃO está feito aqui.
--
--  ⚠️ TABELA GLOBAL (`public`): afeta TODOS os tenants e TODOS os sistemas da
--  casa que leem este cluster. É manutenção centralizada da SoftHam via migration,
--  que é exatamente o caminho previsto na regra 1 do CLAUDE.md — o app nunca
--  escreve aqui.
--
--  IDEMPOTENTE. Roda UMA VEZ no cluster (não é por tenant).
-- ============================================================================

\set ON_ERROR_STOP on
BEGIN;

\echo '--- ANTES ---'
SELECT nome_pt, codigo_iso, codigo_bacen FROM public.paises
 WHERE codigo_iso IN ('PY','CL','UY','DE','FR','IT','JP','PT','US','AR','BR') ORDER BY nome_pt;

-- O caso que quebrou a DU-E. Casado por ISO (PY), não por nome nem pelo código
-- errado — o ISO é o identificador estável da linha.
UPDATE public.paises SET codigo_bacen = '5860' WHERE codigo_iso = 'PY';

-- Demais divergências confirmadas na mesma auditoria. Nenhum destes está em uso
-- pela Colorado hoje (3 clientes, todos Paraguai), mas ficam certos para o
-- próximo tenant que exportar para eles.
UPDATE public.paises SET codigo_bacen = '1589' WHERE codigo_iso = 'CL';  -- Chile
UPDATE public.paises SET codigo_bacen = '8451' WHERE codigo_iso = 'UY';  -- Uruguai
UPDATE public.paises SET codigo_bacen = '0230' WHERE codigo_iso = 'DE';  -- Alemanha
UPDATE public.paises SET codigo_bacen = '2755' WHERE codigo_iso = 'FR';  -- França
UPDATE public.paises SET codigo_bacen = '3867' WHERE codigo_iso = 'IT';  -- Itália
UPDATE public.paises SET codigo_bacen = '3999' WHERE codigo_iso = 'JP';  -- Japão
UPDATE public.paises SET codigo_bacen = '6076' WHERE codigo_iso = 'PT';  -- Portugal

-- Descobertos na 1ª execução: corrigir Chile e Uruguai criou duplicata, porque
-- Suíça e Reino Unido estavam guardando JUSTAMENTE os códigos deles. Não eram
-- erros isolados — a lista foi montada à mão e vários códigos vieram trocados.
-- A tabela tem só 18 países (não é a tabela BACEN completa), então os 18 foram
-- auditados um a um contra a fonte. Estes são os que faltavam:
UPDATE public.paises SET codigo_bacen = '7676' WHERE codigo_iso = 'CH';  -- Suíça (tinha o do Chile)
UPDATE public.paises SET codigo_bacen = '6289' WHERE codigo_iso = 'GB';  -- Reino Unido (tinha o do Uruguai)
UPDATE public.paises SET codigo_bacen = '1490' WHERE codigo_iso = 'CA';  -- Canadá (estava 1498)

-- Conferidos e JÁ corretos, não precisam de UPDATE (registrado para a próxima
-- auditoria não refazer o trabalho): Argentina 0639 · Brasil 1058 · China 1600
-- Espanha 2453 · Estados Unidos 2496 · México 4936 · Exterior 9999 (convenção
-- do layout para destinatário no exterior sem país definido).

\echo '--- DEPOIS ---'
SELECT nome_pt, codigo_iso, codigo_bacen FROM public.paises
 WHERE codigo_iso IN ('PY','CL','UY','DE','FR','IT','JP','PT','US','AR','BR') ORDER BY nome_pt;

\echo '--- codigo_bacen ainda duplicado? (esperado: zero linhas) ---'
SELECT codigo_bacen, count(*), string_agg(nome_pt, ' | ') FROM public.paises
 WHERE codigo_bacen IS NOT NULL AND codigo_bacen <> ''
 GROUP BY codigo_bacen HAVING count(*) > 1;

COMMIT;
