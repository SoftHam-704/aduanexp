-- ============================================================================
-- AduanExp — DU-E por CRT: 1 DU-E = N NF-e de exportação (N processos)
-- ----------------------------------------------------------------------------
-- MODELO ANTIGO : 1 DU-E = 1 processo = 1 NF-e   (due.processo_id + due.nfe_saida_id)
-- MODELO NOVO   : 1 DU-E = 1 CRT (na prática) = N NF-e 7501 AUTORIZADAS
--                 (due.crt_id + tabela de vínculo due_nfes)
--
-- Domínio (Portal Único, 24/11/2026 — DU-E real 26BR002119417-1 da Colorado,
-- averbada, 10 NF-e 17685–17694 em 3 MICs do MESMO CRT):
--   • uma NF-e de exportação instrui UMA só DU-E (IN RFB 1.702 art. 15 §3º;
--     erro DUEX-ER0148) → garantido AQUI, no banco, por índice único parcial;
--   • todos os itens de cada NF-e viram itens da DU-E (1 GoodsShipment por nota);
--   • até 2.500 notas; 1 país de importador por DU-E (validação do app).
--   • 1 DU-E por CRT é PRÁTICA, não lei → NÃO vira constraint. E o corredor
--     fluvial nem tem CRT → due.crt_id é opcional, a âncora real é due_nfes.
--
-- PRINCIPAIS DECISÕES (detalhe nos blocos):
--   1. due.crt_id NULL, FK RESTRICT, indexada.
--   2. due.processo_id passa a NULL (legado). due.processo_id/nfe_saida_id ficam
--      só para os registros do modelo antigo e para o código atual continuar
--      rodando durante a transição; a FASE 2 (bloco comentado no fim) os remove.
--   3. due.viva = coluna GERADA (status fora da lista de mortos) — ÚNICA definição
--      de "DU-E viva" no banco. due_nfes.viva é ESPELHO mantido por trigger, e o
--      árbitro de concorrência é o ÍNDICE ÚNICO PARCIAL (nfe_saida_id, ambiente) WHERE viva.
--   6. UNICIDADE POR AMBIENTE (revisão 24/11): o Portal de VALIDAÇÃO e o de PRODUÇÃO
--      são sistemas SEPARADOS, e o de validação EXIGE NF-e de produção. "1 NF-e em no
--      máximo 1 DU-E" vale DENTRO de cada ambiente. Logo due_nfes.ambiente é ESPELHO de
--      due.ambiente (mesmo trigger do viva) e os 3 índices de vivacidade são por
--      (chave, ambiente). due.ambiente PODE mudar depois de criado (informarRegistroDue:
--      rascunho criado sob config "validação" é informado como registrado em PRODUÇÃO) →
--      o trigger PROPAGA em vez de proibir. Nomes dos índices mantidos (o app mapeia
--      23505 por nome: unq_due_nfes_nfe_viva / unq_due_nfes_processo_viva / unq_due_processo_viva).
--   4. due_nfes.processo_id é redundante com nfes_saida.processo_id DE PROPÓSITO
--      (índice único não atravessa tabelas); a FK COMPOSTA (nfe_saida_id,
--      processo_id) → nfes_saida(id, processo_id) impede divergência.
--   5. due_itens.nfe_saida_id + FK COMPOSTA (due_id, nfe_saida_id) → due_nfes:
--      o item só pode apontar para NF-e que pertence à MESMA DU-E.
--
-- REGRAS DO PROJETO: tudo é objeto do tenant (as 2 funções de trigger resolvem
--   o schema por TG_TABLE_SCHEMA — nada fixo em 'softhamdev', clonável por
--   pg_dump); FK sempre indexada; xml_enviado/json_retorno NÃO são tocados.
--
-- IDEMPOTENTE: IF NOT EXISTS / CREATE OR REPLACE / guards em pg_constraint
--   ESCOPADOS por conrelid (pg_constraint é global — lição numero_due).
--   Backfill com ON CONFLICT / WHERE ... IS NULL. Rodar 2× = no-op.
--   Índices de vivacidade: o bloco 4b compara a DEFINIÇÃO (pg_get_indexdef) com a
--   esperada e recria só se divergir — cobre tenant virgem (unq_due_processo_viva
--   antigo, sem ambiente) e o softhamdev, que rodou a 1ª versão deste arquivo.
--
-- COMO RODAR POR TENANT (PRIMÁRIO :12998):
--   SET search_path TO "<tenant>", public;
--   \i db/due_por_crt_2026-11-24.sql
--   Ordem: softhamdev (feito 24/11) → colorado → cosmos → aquidaban (com OK do dono).
--
-- SEQUÊNCIA DE DEPLOY recomendada: migration → deploy do código novo →
--   RODAR ESTA MIGRATION DE NOVO (o backfill pega DU-E criada pelo código antigo
--   na janela entre os dois passos).
-- ============================================================================

BEGIN;
-- Falha rápido em vez de enfileirar atrás de transação longa do app e travar
-- tudo o que vem depois (ADD CONSTRAINT/ADD COLUMN pegam lock forte; tabelas pequenas).
SET LOCAL lock_timeout = '5s';

-- ----------------------------------------------------------------------------
-- 1) due — crt_id, viva (gerada), processo_id opcional
-- ----------------------------------------------------------------------------
ALTER TABLE due ADD COLUMN IF NOT EXISTS crt_id uuid;

DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'due'::regclass AND conname = 'fk_due_crt') THEN
    -- RESTRICT: CRT com DU-E (mesmo rascunho) não some em silêncio. O deleteCrt
    -- precisa tratar o 23503 (ou checar antes) — ver relatório.
    ALTER TABLE due ADD CONSTRAINT fk_due_crt
      FOREIGN KEY (crt_id) REFERENCES crt (id) ON DELETE RESTRICT;
  END IF;
END $fk$;
-- Serve: FK (DELETE em crt) + "DU-E do CRT" (tela CRT / criação a partir do CRT).
CREATE INDEX IF NOT EXISTS idx_due_crt_id ON due (crt_id);

-- Modelo novo não tem "processo principal": todas as NF-es da DU-E são iguais.
-- Fica NULL nas DU-E novas; preenchido só nos registros do modelo antigo.
ALTER TABLE due ALTER COLUMN processo_id DROP NOT NULL;

-- Definição ÚNICA de "viva" no banco (unq_due_processo_viva passa a usá-la no bloco 4b
-- em vez de repetir a lista). EM_DUVIDA/REGISTRANDO/REGISTRADA_LOCAL_PENDENTE
-- são VIVAS (podem ter chegado ao Portal). Mudar a lista = DROP COLUMN + ADD COLUMN
-- (PG16 não tem SET EXPRESSION) — o trigger re-sincroniza o espelho.
ALTER TABLE due ADD COLUMN IF NOT EXISTS viva boolean NOT NULL
  GENERATED ALWAYS AS (status::text NOT IN (
    'REJEITADA', 'ERRO',
    'CANCELADA_PELO_EXPORTADOR', 'CANCELADA_POR_EXPIRACAO_DE_PRAZO',
    'CANCELADA_PELA_RFB', 'CANCELADA_PELA_RFB_A_PEDIDO_DO_EXPORTADOR')) STORED;

-- ----------------------------------------------------------------------------
-- 2) nfes_saida — alvo da FK composta (id, processo_id)
--    id já é PK; o par é trivialmente único. Custo: 1 btree a mais (~400 linhas
--    na Colorado). Ganho: due_nfes.processo_id NUNCA diverge da NF-e.
-- ----------------------------------------------------------------------------
DO $uq$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'nfes_saida'::regclass AND conname = 'uq_nfes_saida_id_processo') THEN
    ALTER TABLE nfes_saida ADD CONSTRAINT uq_nfes_saida_id_processo UNIQUE (id, processo_id);
  END IF;
END $uq$;

-- ----------------------------------------------------------------------------
-- 3) due_nfes — vínculo DU-E ↔ NF-e 7501 (uma linha = um <GoodsShipment>)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS due_nfes (
    due_id        uuid NOT NULL REFERENCES due (id) ON DELETE CASCADE,  -- apagar rascunho libera as notas
    nfe_saida_id  uuid NOT NULL,
    processo_id   uuid NOT NULL,      -- = nfes_saida.processo_id (garantido pela FK composta)
    viva          boolean NOT NULL,   -- ESPELHO de due.viva (trigger) — valor informado é ignorado
    ambiente      varchar(10) NOT NULL, -- ESPELHO de due.ambiente (trigger) — idem; SEM default de propósito
    criado_em     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pk_due_nfes PRIMARY KEY (due_id, nfe_saida_id),
    CONSTRAINT chk_due_nfes_ambiente CHECK (ambiente IN ('validacao', 'producao')),
    -- RESTRICT: NF-e é fato fiscal; o app só apaga "reserva" PROCESSANDO sem acbr_id
    -- (nunca AUTORIZADA, que é a única que entra aqui).
    CONSTRAINT fk_due_nfes_nfe_processo FOREIGN KEY (nfe_saida_id, processo_id)
      REFERENCES nfes_saida (id, processo_id) ON DELETE RESTRICT
);
-- PK (due_id, nfe_saida_id) cobre a FK due_id e "NF-es da DU-E" (montarXmlInput, carregarDue).
-- Índice da FK composta (verificação de DELETE/UPDATE em nfes_saida, incluindo linhas MORTAS —
-- por isso não basta o parcial) + "em que DU-E está esta NF-e" (tela NF-e/MIC/CRT).
CREATE INDEX IF NOT EXISTS idx_due_nfes_nfe_processo ON due_nfes (nfe_saida_id, processo_id);
-- Os índices ÚNICOS de vivacidade (por ambiente) ficam no bloco 4b, depois do backfill de ambiente.

-- softhamdev rodou a 1ª versão (tabela sem ambiente): adiciona NULLABLE aqui; o bloco 4a
-- preenche pelo trigger e só então põe NOT NULL. Tenant virgem: no-op (já nasceu com a coluna).
ALTER TABLE due_nfes ADD COLUMN IF NOT EXISTS ambiente varchar(10);
DO $ck$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'due_nfes'::regclass AND conname = 'chk_due_nfes_ambiente') THEN
    ALTER TABLE due_nfes ADD CONSTRAINT chk_due_nfes_ambiente CHECK (ambiente IN ('validacao', 'producao'));
  END IF;
END $ck$;

-- ----------------------------------------------------------------------------
-- 4) Espelho due.(viva, ambiente) → due_nfes.(viva, ambiente) (por que não "trigger de validação":
--    validação por SELECT é corrida sob READ COMMITTED — duas transações checam,
--    ambas veem "livre", ambas gravam. O índice único é atômico; o trigger só
--    mantém a coluna que o índice olha.)
--
--    Corrida que sobra e como fecha: T1 insere due_nfes lendo due.viva enquanto
--    T2 muda o status da MESMA due. Sem lock, T1 poderia gravar o valor velho e o
--    UPDATE de T2 no espelho não enxerga a linha não-commitada de T1. Por isso a
--    leitura é FOR SHARE (conflita com o FOR NO KEY UPDATE do UPDATE de status):
--    um espera o outro, e quem vem depois lê o valor commitado.
--
--    Schema por TG_TABLE_SCHEMA → a função opera SEMPRE no tenant da tabela que
--    disparou, independente do search_path da sessão e do nome do schema em que
--    foi clonada. Tenant jamais toca outro.
--
--    ambiente: PROPAGAR, não proibir. informarRegistroDue (due-informar.ts) grava
--    ambiente junto com status='REGISTRADA' — é o caminho "rascunho criado sob config
--    de validação, despachante registrou no Portal de PRODUÇÃO". Proibir a mudança
--    quebraria esse fluxo legítimo. Propagando, se a NF-e já estiver em outra DU-E viva
--    de produção, o 23505 sai do índice certo e o UPDATE inteiro é desfeito.
--    (Nomes das funções/triggers mantidos da 1ª versão: renomear deixaria órfãos.)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION due_nfes_deriva_viva() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE v boolean; a varchar(10);
BEGIN
  EXECUTE format('SELECT viva, ambiente FROM %I.due WHERE id = $1 FOR SHARE', TG_TABLE_SCHEMA)
     INTO v, a USING NEW.due_id;
  -- due inexistente → valores neutros só para não estourar NOT NULL (23502) antes da FK:
  -- a FK due_id rejeita a linha com o erro certo (23503) no fim do comando; nada persiste.
  NEW.viva     := COALESCE(v, false);
  NEW.ambiente := COALESCE(a, 'validacao');
  RETURN NEW;
END $fn$;

CREATE OR REPLACE TRIGGER trg_due_nfes_viva
  BEFORE INSERT OR UPDATE ON due_nfes
  FOR EACH ROW EXECUTE FUNCTION due_nfes_deriva_viva();

CREATE OR REPLACE FUNCTION due_propaga_viva() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  -- Reviver (REJEITADA → REGISTRANDO) ou mudar de ambiente com a NF-e já em outra DU-E
  -- viva DO MESMO ambiente estoura 23505 em unq_due_nfes_nfe_viva AQUI → o UPDATE do
  -- status/ambiente inteiro é desfeito.
  EXECUTE format('UPDATE %I.due_nfes SET viva = $1, ambiente = $2
                   WHERE due_id = $3 AND (viva IS DISTINCT FROM $1 OR ambiente IS DISTINCT FROM $2)',
                 TG_TABLE_SCHEMA) USING NEW.viva, NEW.ambiente, NEW.id;
  RETURN NULL;
END $fn$;

-- AFTER: a coluna gerada só está calculada depois do BEFORE.
CREATE OR REPLACE TRIGGER trg_due_propaga_viva
  AFTER UPDATE OF status, ambiente ON due
  FOR EACH ROW WHEN (OLD.viva IS DISTINCT FROM NEW.viva OR OLD.ambiente IS DISTINCT FROM NEW.ambiente)
  EXECUTE FUNCTION due_propaga_viva();

-- ----------------------------------------------------------------------------
-- 4a) Backfill de due_nfes.ambiente (só softhamdev, que tem linhas da 1ª versão).
--     O UPDATE "vazio" dispara trg_due_nfes_viva, que re-deriva viva E ambiente.
--     Os valores de viva não mudam → nenhum conflito com o índice antigo ainda em pé.
-- ----------------------------------------------------------------------------
UPDATE due_nfes SET viva = viva WHERE ambiente IS NULL;

DO $nn$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute
              WHERE attrelid = 'due_nfes'::regclass AND attname = 'ambiente' AND NOT attnotnull) THEN
    ALTER TABLE due_nfes ALTER COLUMN ambiente SET NOT NULL;
  END IF;
END $nn$;

-- ----------------------------------------------------------------------------
-- 4b) Índices ÚNICOS de vivacidade — POR AMBIENTE (definição é a fonte da verdade)
--   ★ unq_due_nfes_nfe_viva      REGRA LEGAL (IN 1.702 art.15 §3º / DUEX-ER0148): 1 NF-e em no
--                                máximo 1 DU-E viva — em CADA ambiente (validação ≠ produção).
--     unq_due_nfes_processo_viva Regra de negócio (sucessora de unq_due_processo_viva): 1 processo
--                                em no máximo 1 DU-E viva por ambiente. Pega "NF-e cancelada e
--                                reemitida no mesmo processo com a DU-E antiga ainda viva".
--                                Serve também "processos elegíveis" (processo_id = p.id AND viva
--                                AND ambiente = $cfg).
--     unq_due_processo_viva      LEGADO (due.processo_id, só DU-E do modelo antigo). Passa a usar
--                                a coluna gerada viva em vez de repetir a lista de mortos.
--   Existe com definição diferente (tenant virgem / 1ª versão) → DROP + CREATE na MESMA
--   transação (sem janela sem índice). Igual → no-op. Nomes mantidos: o app mapeia 23505 por nome.
-- ----------------------------------------------------------------------------
DO $idx$
DECLARE
  r      record;
  sch    text := current_schema();
  atual  text;
  unico  boolean;
  tab    oid;
BEGIN
  FOR r IN SELECT * FROM (VALUES
      ('unq_due_nfes_nfe_viva',      'due_nfes', 'btree (nfe_saida_id, ambiente) WHERE viva'),
      ('unq_due_nfes_processo_viva', 'due_nfes', 'btree (processo_id, ambiente) WHERE viva'),
      ('unq_due_processo_viva',      'due',      'btree (processo_id, ambiente) WHERE viva')
    ) AS v(nome, tabela, def)
  LOOP
    atual := NULL;
    SELECT split_part(pg_get_indexdef(i.indexrelid), ' USING ', 2), i.indisunique, i.indrelid
      INTO atual, unico, tab
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.relname = r.nome
       AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = sch);

    IF atual IS NOT NULL
       AND (atual <> r.def OR NOT unico OR tab <> format('%I.%I', sch, r.tabela)::regclass) THEN
      RAISE NOTICE '[%] % : definição antiga "%" → recriando como "%"', sch, r.nome, atual, r.def;
      EXECUTE format('DROP INDEX %I.%I', sch, r.nome);
      atual := NULL;
    END IF;

    IF atual IS NULL THEN
      EXECUTE format('CREATE UNIQUE INDEX %I ON %I.%I USING %s', r.nome, sch, r.tabela, r.def);
    END IF;
  END LOOP;
END $idx$;

-- ----------------------------------------------------------------------------
-- 5) due_itens — de qual NF-e veio o item (GoodsShipment certo)
--    FK COMPOSTA para due_nfes: o item só aponta para NF-e DESTA DU-E.
--    NULL permitido na transição (código antigo ainda não grava); FASE 2 → NOT NULL.
-- ----------------------------------------------------------------------------
ALTER TABLE due_itens ADD COLUMN IF NOT EXISTS nfe_saida_id uuid;

DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'due_itens'::regclass AND conname = 'fk_due_itens_due_nfe') THEN
    -- CASCADE: tirar uma NF-e do rascunho leva junto os itens dela.
    ALTER TABLE due_itens ADD CONSTRAINT fk_due_itens_due_nfe
      FOREIGN KEY (due_id, nfe_saida_id) REFERENCES due_nfes (due_id, nfe_saida_id) ON DELETE CASCADE;
  END IF;
END $fk$;
-- Serve a FK composta (cascade a partir de due_nfes) e "itens da DU-E agrupados por NF-e".
CREATE INDEX IF NOT EXISTS idx_due_itens_due_nfe ON due_itens (due_id, nfe_saida_id);
-- Redundante: due_id já é prefixo de unq_due_itens_seq (due_id, sequencia) e do índice acima.
DROP INDEX IF EXISTS idx_due_itens_due_id;

-- ----------------------------------------------------------------------------
-- 6) BACKFILL (idempotente) — modelo antigo → vínculo
-- ----------------------------------------------------------------------------
-- 6a) Cada DU-E antiga vira 1 linha em due_nfes. processo_id vem da NF-e (a FK
--     composta exige o par real). viva e ambiente são derivados pelo trigger.
INSERT INTO due_nfes (due_id, nfe_saida_id, processo_id)
SELECT d.id, d.nfe_saida_id, ns.processo_id
  FROM due d
  JOIN nfes_saida ns ON ns.id = d.nfe_saida_id
 WHERE d.nfe_saida_id IS NOT NULL
ON CONFLICT (due_id, nfe_saida_id) DO NOTHING;

-- 6b) Itens antigos → a única NF-e da DU-E.
UPDATE due_itens i
   SET nfe_saida_id = d.nfe_saida_id
  FROM due d
 WHERE d.id = i.due_id
   AND i.nfe_saida_id IS NULL
   AND d.nfe_saida_id IS NOT NULL;

-- 6c) crt_id quando a cadeia NF-e → MIC → CRT der UM CRT só (0 ou >1 = não chuta).
--     Não dispara trg_due_propaga_viva (não é UPDATE OF status).
UPDATE due d
   SET crt_id = x.crt_id
  FROM (SELECT dn.due_id, (array_agg(DISTINCT m.crt_id))[1] AS crt_id
          FROM due_nfes dn
          JOIN mic_nfes_saida mn ON mn.nfe_saida_id = dn.nfe_saida_id
          JOIN mic m             ON m.id = mn.mic_id
         WHERE m.crt_id IS NOT NULL
         GROUP BY dn.due_id
        HAVING count(DISTINCT m.crt_id) = 1) x
 WHERE d.id = x.due_id
   AND d.crt_id IS NULL;

-- ----------------------------------------------------------------------------
-- 7) COMMENTs
-- ----------------------------------------------------------------------------
COMMENT ON COLUMN due.crt_id IS
  'CRT que originou a DU-E (modelo 1 DU-E = 1 CRT = N NF-e). Opcional: corredor fluvial não tem CRT e o legado pode não ter. A âncora fiscal é due_nfes.';
COMMENT ON COLUMN due.processo_id IS
  'LEGADO (modelo 1 DU-E = 1 processo). NULL nas DU-E novas — processos vêm de due_nfes.processo_id. Remover na FASE 2 de db/due_por_crt_2026-11-24.sql.';
COMMENT ON COLUMN due.nfe_saida_id IS
  'LEGADO (modelo 1 DU-E = 1 NF-e). NULL nas DU-E novas — NF-es vêm de due_nfes. Remover na FASE 2 de db/due_por_crt_2026-11-24.sql.';
COMMENT ON COLUMN due.viva IS
  'GERADA: status fora de REJEITADA/ERRO/CANCELADA_*. Definição única de "DU-E viva" — usar no app em vez de lista de status. Espelhada em due_nfes.viva por trigger.';
COMMENT ON TABLE due_nfes IS
  'NF-e 7501 que instruem a DU-E (1 linha = 1 GoodsShipment). unq_due_nfes_nfe_viva: 1 NF-e em no máximo 1 DU-E viva POR AMBIENTE (IN 1.702 art.15 §3º, DUEX-ER0148; validação e produção são sistemas separados).';
COMMENT ON COLUMN due_nfes.ambiente IS
  'ESPELHO de due.ambiente, mantido por trg_due_nfes_viva/trg_due_propaga_viva (valor gravado pelo app é IGNORADO). Existe só para os índices únicos de vivacidade serem por ambiente.';
COMMENT ON INDEX unq_due_nfes_nfe_viva IS
  '1 NF-e em no máximo 1 DU-E viva por ambiente (IN RFB 1.702 art.15 §3º / DUEX-ER0148). Nome mapeado no app (conflitoDeViva).';
COMMENT ON INDEX unq_due_nfes_processo_viva IS
  '1 processo em no máximo 1 DU-E viva por ambiente. Nome mapeado no app (conflitoDeViva).';
COMMENT ON INDEX unq_due_processo_viva IS
  'LEGADO (due.processo_id, modelo 1 DU-E = 1 processo): 1 processo em no máximo 1 DU-E viva por ambiente. Sai na FASE 2.';
COMMENT ON COLUMN due_nfes.processo_id IS
  'Redundante com nfes_saida.processo_id de propósito (índice único não atravessa tabelas). Consistência garantida pela FK composta fk_due_nfes_nfe_processo.';
COMMENT ON COLUMN due_nfes.viva IS
  'ESPELHO de due.viva, mantido por trg_due_nfes_viva/trg_due_propaga_viva. Valor gravado pelo app é IGNORADO. Reconciliação: ver fim de db/due_por_crt_2026-11-24.sql.';
COMMENT ON COLUMN due.ambiente IS
  'Portal Único em que a DU-E vive (validacao|producao). Sistemas SEPARADOS: a unicidade de NF-e/processo vivo é por ambiente. Pode mudar (informarRegistroDue) — o trigger propaga para due_nfes.ambiente.';
COMMENT ON COLUMN due_itens.nfe_saida_id IS
  'NF-e de origem do item (agrupa em GoodsShipment). FK composta (due_id, nfe_saida_id) → due_nfes: só NF-e da mesma DU-E. invoice_line = nItem DESTA nota.';
COMMENT ON FUNCTION due_nfes_deriva_viva() IS
  'Trigger: deriva due_nfes.viva/ambiente de due.viva/ambiente com FOR SHARE (serializa contra mudança de status/ambiente). Schema via TG_TABLE_SCHEMA.';
COMMENT ON FUNCTION due_propaga_viva() IS
  'Trigger: propaga due.viva/ambiente para due_nfes quando o status muda de vivo↔morto ou o ambiente muda. Schema via TG_TABLE_SCHEMA.';

COMMIT;

-- ============================================================================
-- RECONCILIAÇÃO DO ESPELHO (rodar periodicamente / após incidente; deve dar 0):
--   SELECT count(*) FROM due_nfes dn JOIN due d ON d.id = dn.due_id
--    WHERE dn.viva IS DISTINCT FROM d.viva OR dn.ambiente IS DISTINCT FROM d.ambiente;
-- Correção (idempotente; o trigger re-deriva viva E ambiente):  UPDATE due_nfes SET viva = viva;
--
-- PENDÊNCIAS DO BACKFILL (devem dar 0):
--   SELECT count(*) FROM due WHERE nfe_saida_id IS NULL AND processo_id IS NOT NULL; -- antiga sem NF-e
--   SELECT count(*) FROM due d WHERE NOT EXISTS (SELECT 1 FROM due_nfes dn WHERE dn.due_id = d.id);
--   SELECT count(*) FROM due_itens WHERE nfe_saida_id IS NULL;
--
-- ============================================================================
-- FASE 2 — NÃO RODAR AGORA. Só depois que o código novo estiver no ar em TODOS
-- os tenants e as 3 pendências acima derem 0 em cada um. Remove o modelo antigo.
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP INDEX IF EXISTS unq_due_processo_viva;
-- DROP INDEX IF EXISTS idx_due_processo_id;
-- DROP INDEX IF EXISTS idx_due_nfe_saida_id;
-- ALTER TABLE due DROP COLUMN IF EXISTS processo_id;
-- ALTER TABLE due DROP COLUMN IF EXISTS nfe_saida_id;
-- ALTER TABLE due_itens ALTER COLUMN nfe_saida_id SET NOT NULL;
-- -- due_notas_ref tipo EXPORT ficou redundante com due_nfes (chave = nfes_saida.chave_acesso).
-- -- Conferir antes que toda EXPORT tem a chave de uma NF-e da própria DU-E; depois:
-- --   DELETE FROM due_notas_ref WHERE tipo = 'EXPORT';
-- --   e trocar chk_due_notas_ref_tipo para tipo = 'REMESSA' (guard por conrelid).
-- COMMIT;
-- ============================================================================
