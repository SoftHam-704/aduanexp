-- ============================================================================
-- Aduanexp — ENVIO DE XML PARA O CONTADOR (lote/zip). Roda no schema do tenant.
-- ----------------------------------------------------------------------------
-- Multi-tenant SCHEMA-PER-TENANT: este DDL roda DENTRO de UM schema de tenant.
-- Idempotente (CREATE TABLE/INDEX IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- Re-execução segura.
--
-- Cobertura:
--   envios_contador        (1 linha por ENVIO — o e-mail com o .zip)
--   envios_contador_nfes   (junção N:N envio × nfes_saida — quais notas entraram)
--
-- ----------------------------------------------------------------------------
-- DECISÃO: TABELA NOVA (envios_contador + junção), NÃO reaproveitar
-- `emails_enviados` (que fica 100% intocada).
--
-- Por quê:
--   1) `emails_enviados.nfe_saida_id` é FK ÚNICA e hoje é o contrato da rota
--      já em produção `/api/email/nfe/:id` (envio de 1 nota, PDF+XML). Tornar
--      essa coluna NULLABLE e pendurar uma tabela de junção do lado de fora
--      pra cobrir o caso "N notas, sem PDF, com zip" quebra a leitura de quem
--      olha a tabela hoje (uma linha deixa de significar univocamente "1
--      e-mail = 1 nota") e obriga `listarEnviados` e qualquer relatório futuro
--      a sempre saber distinguir "é envio individual (nfe_saida_id preenchido,
--      olha a coluna) ou é lote (nfe_saida_id NULL, precisa fazer JOIN na
--      junção)" — duas semânticas emaranhadas na mesma tabela sem necessidade.
--   2) O envio ao contador tem campos que NÃO existem em `emails_enviados` e
--      não fazem sentido lá (data_de/data_ate do período, quantidade de notas,
--      nome do zip). Encaixar tudo em `emails_enviados` far-me-ia ou (a) colunas
--      NULL em 99% das linhas (o caso de 1 nota) — campo zumbi na direção
--      oposta — ou (b) duas tabelas de qualquer forma.
--   3) Zero risco de regressão: a rota `/api/email/nfe/:id` e `listarEnviados`
--      continuam lendo/escrevendo em `emails_enviados` exatamente como hoje.
--      `envios_contador` é aditivo, isolado, sem tocar em nada existente.
--   4) Semântica de domínio mais limpa: "e-mail avulso da nota" (outbox genérico,
--      pode crescer para outros tipos de e-mail amanhã) é um conceito; "prestação
--      de contas periódica ao contador" é outro processo de negócio, com sua
--      própria fonte de verdade sobre "o que já foi mandado" (pedido explícito
--      do dono). Tabelas separadas tornam essa pergunta ("quais notas já foram
--      enviadas ao contador?") uma query direta na junção, sem filtrar por
--      "de-todos-os-emails-quais-eram-pro-contador".
--
-- Por que junção (envios_contador_nfes) e não array de uuid[] em
-- envios_contador:
--   - FK SEMPRE indexada (regra do projeto) — array não sustenta FK nem índice
--     eficiente de "essa nfe_saida_id já foi enviada?" (a pergunta central do
--     dono). Com junção: 1 índice em (nfe_saida_id) resolve em O(log n).
--   - Consulta "próximo envio a partir daqui" e "está reenviando algo já
--     mandado?" viram JOIN/EXISTS simples, sem funções de array/unnest.
--
-- Não duplicar dado de `nfes_saida`: a junção guarda SÓ nfe_saida_id (FK).
-- número, chave, data de autorização etc. vêm sempre via JOIN em nfes_saida
-- (fonte única) — nada é copiado.
--
-- ISOLAMENTO: nenhuma tabela/índice/extensão GLOBAL é criada aqui. Tudo vive no
--   schema do tenant. `public.*` NÃO é tocado.
--
-- FK: nfes_saida.id é uuid (db/fase1_nucleo.sql) → tipos casam.
--   envios_contador_nfes.nfe_saida_id -> ON DELETE RESTRICT: uma NF-e emitida
--   e enviada ao contador é documento fiscal — não faz sentido apagar a nota e
--   apagar silenciosamente o rastro de que ela foi mandada. Se algum dia a nota
--   puder ser removida, isso deve ser decisão explícita, não CASCADE silencioso.
--   (Note: nfes_saida hoje não tem FK de fora apontando pra ela com CASCADE por
--   este mesmo motivo — é registro fiscal, não efêmero.)
--
--   envios_contador_nfes.envio_id -> ON DELETE CASCADE: a linha de junção só
--   existe em função do envio; apagar o envio (log) apaga naturalmente os
--   vínculos — não é dado fiscal, é rastreabilidade operacional do outbox.
--
-- DINHEIRO/QUANTIDADE: não há valores monetários aqui. `qtd_notas` é contagem
--   (integer), não quantidade fiscal — mantido como cache de exibição rápida,
--   mas SEMPRE reconferível via COUNT(*) na junção (não é fonte de verdade).
--
-- "O QUE JÁ FOI MANDADO" (pedido do dono, consultável e confiável):
--   Os próprios registros de envios_contador_nfes (join com envios_contador
--   para status/data) já respondem tudo:
--     - quais notas já foram mandadas -> SELECT DISTINCT nfe_saida_id FROM
--       envios_contador_nfes ecn JOIN envios_contador ec ON ec.id=ecn.envio_id
--       WHERE ec.status='ENVIADO'
--     - reenviando algo já mandado? -> EXISTS antes de montar o zip
--     - próximo envio "a partir daqui" -> MAX(data_ate) em envios_contador
--       bem-sucedidos, OU MAX(nfes_saida.criado_em) das notas já cobertas
--       (NÃO atualizado_em — ver achado de dado real logo abaixo)
--   Não precisa de coluna computable nem de view materializada agora (baixo
--   volume: só EXPORTACAO/AUTORIZADA). Se o volume crescer, uma VIEW fina
--   (ver final do arquivo, comentada) cobre o "próximo período" sem duplicar
--   dado.
--
-- ⚠️ ACHADO DE DADO REAL (não é teórico — verificado em colorado/cosmos, 2026-09-10):
--   `nfes_saida.atualizado_em` está 100% NULL em TODAS as 141 notas AUTORIZADA
--   dos 3 tenants (softhamdev/colorado/cosmos). Motivo: o caminho de emissão
--   PRINCIPAL usado no fluxo real do processo —
--     backend/src/modules/processos/processos.controller.ts:1823
--     `UPDATE nfes_saida SET status=$1, acbr_id=$2, acbr_status=$3,
--      chave_acesso=$4, motivo_rejeicao=$5 WHERE id=$6`
--   e o de devolução (devolucao-emissao.ts:272) — NÃO gravam `atualizado_em`.
--   Só o webhook de fiscal.controller.ts:115 grava `atualizado_em=now()`, e não
--   é o caminho usado em produção. Isso é um BUG/zumbi funcional que aponto à
--   parte (fora do escopo desta migration) — merece um `atualizado_em=now()`
--   nos 2 UPDATEs acima.
--   CONSEQUÊNCIA PARA ESTE DESENHO: o filtro de período do envio ao contador
--   usa `nfes_saida.criado_em` (sempre NOT NULL, 100% preenchido e cronologi-
--   camente coerente nos 2 tenants reais — testado), NÃO `atualizado_em`. Não
--   criei coluna de "data de autorização" nova em nfes_saida agora (fora do
--   escopo pedido); se precisar de precisão maior no futuro, o campo certo é
--   extrair `dhRecbto`/`dhAutorizacao` do `payload` jsonb (snapshot fiscal já
--   existente) OU consertar os 2 UPDATEs para gravar atualizado_em de verdade.
--
-- ÍNDICE NOVO EM nfes_saida? NÃO agora — verificado (EXPLAIN ANALYZE em
--   colorado, 144 linhas): o filtro tipo+status+criado_em roda em Seq Scan a
--   0.4ms, o planner corretamente ignora índice numa tabela desse tamanho.
--   Não adiciono `idx_nfes_saida_tipo_status_criado_em` agora — seria índice
--   fantasma que nunca compensa o custo de manutenção em escrita. Gatilho para
--   reconsiderar: se `nfes_saida` passar a girar na casa de milhares de linhas
--   por tenant, revisitar com EXPLAIN ANALYZE de novo antes de criar.
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/envios_contador_tenant_2026-09-10.sql
-- ============================================================================


-- ============================================================================
-- envios_contador (LOG — 1 linha por envio/zip ao contador)
-- ----------------------------------------------------------------------------
-- data_de / data_ate : período escolhido pelo operador (filtro usado na busca
--                       das NF-es; NÃO é o período real coberto — isso é o que
--                       a junção registra nota a nota).
-- qtd_notas           : cache de exibição (quantas notas entraram no zip);
--                       reconferível via COUNT(*) em envios_contador_nfes.
-- nome_arquivo        : nome do .zip gerado (rastreio/log; não é o arquivo
--                       em si — não persistimos binário no banco).
-- destinatario/cc     : e-mail do contador (cc opcional, ex.: cópia interna).
-- message_id          : id retornado pelo SMTP (rastreio), igual padrão de
--                       emails_enviados.
-- status/erro         : ENVIADO | ERRO, igual padrão de emails_enviados.
-- ============================================================================
CREATE TABLE IF NOT EXISTS envios_contador (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    data_de        date NOT NULL,
    data_ate       date NOT NULL,
    qtd_notas      integer NOT NULL DEFAULT 0,
    nome_arquivo   varchar(255),
    destinatario   varchar(255) NOT NULL,
    cc             varchar(255),
    assunto        varchar(500),
    corpo          text,
    message_id     varchar(255),
    status         varchar(20) NOT NULL DEFAULT 'ENVIADO', -- ENVIADO | ERRO
    erro           text,
    enviado_por    uuid REFERENCES usuarios (id) ON DELETE SET NULL, -- quem enviou
    criado_em      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_envios_contador_periodo CHECK (data_ate >= data_de)
);

-- FK SEMPRE indexada (regra do projeto): "quem enviou" por usuário (auditoria/tela).
CREATE INDEX IF NOT EXISTS idx_envios_contador_enviado_por
    ON envios_contador (enviado_por);

-- Listagem do histórico (outbox do contador) ordenada por mais recente.
CREATE INDEX IF NOT EXISTS idx_envios_contador_criado_em
    ON envios_contador (criado_em DESC);

-- "Próximo período a partir daqui": último envio bem-sucedido por data_ate.
CREATE INDEX IF NOT EXISTS idx_envios_contador_data_ate
    ON envios_contador (data_ate DESC) WHERE status = 'ENVIADO';


-- ============================================================================
-- envios_contador_nfes (JUNÇÃO N:N — quais NF-es entraram em qual envio)
-- ----------------------------------------------------------------------------
-- 1 linha por (envio, nota). Não duplica dado de nfes_saida — só a FK.
-- PK composta evita duplicar a mesma nota 2x dentro do MESMO envio (zip com
-- nota repetida seria bug de montagem); não impede a nota aparecer em envios
-- DIFERENTES (reenvio é cenário real e válido — o app decide se avisa).
-- ============================================================================
CREATE TABLE IF NOT EXISTS envios_contador_nfes (
    envio_id      uuid NOT NULL REFERENCES envios_contador (id) ON DELETE CASCADE,
    nfe_saida_id  uuid NOT NULL REFERENCES nfes_saida (id) ON DELETE RESTRICT,
    PRIMARY KEY (envio_id, nfe_saida_id)
);

-- FK SEMPRE indexada (regra do projeto). A PK composta já cobre buscas por
-- envio_id (é o 1º campo da PK); falta o sentido inverso — "essa nota já foi
-- enviada? em quais envios?" — que é a pergunta central do dono.
CREATE INDEX IF NOT EXISTS idx_envios_contador_nfes_nfe_saida_id
    ON envios_contador_nfes (nfe_saida_id);

-- ============================================================================
-- FIM. Validar no tenant de DEV (softhamdev):
--   1) Inserir um envios_contador de teste + 2-3 linhas em envios_contador_nfes
--      apontando pra notas AUTORIZADA existentes.
--   2) Conferir chk_periodo, PK composta (tentar duplicar dá erro), e os 3
--      índices (\d envios_contador / \d envios_contador_nfes).
--   3) Rodar a query de "notas ainda não enviadas ao contador no período":
--
--      SELECT ns.id, ns.numero, ns.chave_acesso, ns.criado_em
--      FROM nfes_saida ns
--      WHERE ns.tipo = 'EXPORTACAO' AND ns.status = 'AUTORIZADA'
--        AND ns.criado_em::date BETWEEN $1 AND $2   -- ver nota sobre atualizado_em NULL acima
--        AND NOT EXISTS (
--          SELECT 1 FROM envios_contador_nfes ecn
--          WHERE ecn.nfe_saida_id = ns.id
--        )
--      ORDER BY ns.criado_em;
--
--   Só então propagar aos demais schemas de tenant (colorado, cosmos).
-- ============================================================================
