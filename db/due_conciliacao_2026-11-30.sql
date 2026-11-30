-- ============================================================================
-- Aduanexp — CONCILIACAO DA DU-E COM O PORTAL UNICO: auditoria + chave de modo. 30/11/2026
-- War game docs/war-game/conciliacao-due, Fase 2 (D-05, D-09 aprovados pelo dono em 30/11/2026).
-- Roda no schema do tenant:  SET search_path TO "<tenant>", public;  \i este_arquivo
-- Idempotente (roda 2x). Ordem: softhamdev -> aquidaban -> cosmos -> colorado. Uma transacao por tenant.
--
--   due_conciliacao            auditoria de TODA tentativa de conciliar (inclusive as sem DU-E local,
--                              que due_eventos nao comporta: due_id NOT NULL + UNIQUE(due_id,evento,data)).
--   config_due.conciliacao_modo  DESLIGADA (padrao) | ENSAIO | AUTOMATICA.
--
-- FKs (nfe_saida_id, fatura_agregada_id, due_id): ON DELETE SET NULL e INDEXADAS.
--   SET NULL: RESTRICT em due_id impediria apagar rascunho; CASCADE apagaria a auditoria;
--   em fatura_agregada_id o DELETE de fatura daria 23503.
-- Nada global (public) e tocado. Unico ALTER em tabela existente: ADD COLUMN IF NOT EXISTS em config_due.
-- Reversao: db/due_conciliacao_reversao_2026-11-30.sql
-- ============================================================================
DO $mig$
DECLARE
  s   text := current_schema();
  t_n regclass := to_regclass(format('%I.nfes_saida',         current_schema()));
  t_f regclass := to_regclass(format('%I.faturas_agregadas',  current_schema()));
  t_d regclass := to_regclass(format('%I.due',                current_schema()));
  t_c regclass := to_regclass(format('%I.config_due',         current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_n IS NULL OR t_f IS NULL OR t_d IS NULL OR t_c IS NULL THEN
    RAISE EXCEPTION '[%] nfes_saida/faturas_agregadas/due/config_due inexistente -- tenant fora do padrao, PARE', s;
  END IF;

  -- Espera curta por lock (vale ate o fim da transacao). A retificacao de DU-E segura transacao durante
  -- o Portal: se estourar, NAO forcar -- repetir fora do expediente.
  PERFORM set_config('lock_timeout', '3s', true);

  -- ---- config_due.conciliacao_modo ----------------------------------------
  EXECUTE format('ALTER TABLE %I.config_due ADD COLUMN IF NOT EXISTS conciliacao_modo text NOT NULL DEFAULT ''DESLIGADA''', s);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = t_c AND conname = 'chk_config_due_conciliacao_modo') THEN
    EXECUTE format('ALTER TABLE %I.config_due ADD CONSTRAINT chk_config_due_conciliacao_modo
                      CHECK (conciliacao_modo IN (''DESLIGADA'',''ENSAIO'',''AUTOMATICA''))', s);
  END IF;

  -- ---- due_conciliacao -------------------------------------------------------
  EXECUTE format($t$
    CREATE TABLE IF NOT EXISTS %1$I.due_conciliacao (
      id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      criado_em           timestamptz NOT NULL DEFAULT now(),
      origem              text        NOT NULL,
      usuario             text,
      lote                text,
      modo                text        NOT NULL,
      nfe_saida_id        uuid REFERENCES %1$I.nfes_saida (id)        ON DELETE SET NULL,
      fatura_agregada_id  uuid REFERENCES %1$I.faturas_agregadas (id) ON DELETE SET NULL,
      due_id              uuid REFERENCES %1$I.due (id)               ON DELETE SET NULL,
      numero_portal       text,
      ambiente            text        NOT NULL DEFAULT 'producao',
      chaves_portal       jsonb,
      chaves_locais       jsonb,
      json_portal         jsonb,
      consultado_em       timestamptz,
      resultado           text        NOT NULL,
      tipo_adocao         text,
      adotada_em          timestamptz,
      numero_due_anterior jsonb,
      estado_anterior_due jsonb,
      pessoa_hash         text,
      bloqueado_ate       timestamptz,
      chamadas            integer     NOT NULL DEFAULT 0,
      erro                text,
      CONSTRAINT chk_due_conciliacao_origem    CHECK (origem IN ('BOTAO','ROTINA','BACKFILL')),
      CONSTRAINT chk_due_conciliacao_modo      CHECK (modo IN ('POR_NOTA','POR_NUMERO')),
      CONSTRAINT chk_due_conciliacao_ambiente  CHECK (ambiente = 'producao'),
      CONSTRAINT chk_due_conciliacao_tipo      CHECK (tipo_adocao IS NULL OR tipo_adocao IN ('NOVA','RASCUNHO')),
      CONSTRAINT chk_due_conciliacao_resultado CHECK (resultado IN (
        'PROPOSTA','ADOTADA','JA_ADOTADA','NAO_ENCONTRADA','DIVERGENTE','CANCELADA','VARIAS',
        'CONFLITO_NUMERO','CONFLITO_INDICE','CONFLITO_NFE','RASCUNHO_PARCIAL','NUMERO_JA_LOCAL',
        'NAO_RECONHECIDA','ERRO_PORTAL','LIMITE','SEM_CREDENCIAL','REVERTIDA','EXPIRADA')),
      -- ADOTADA exige rastro: tipo e instante da adocao (a reversao depende disso)
      CONSTRAINT chk_due_conciliacao_adotada   CHECK (resultado <> 'ADOTADA' OR (tipo_adocao IS NOT NULL AND adotada_em IS NOT NULL)),
      -- LIMITE exige a pessoa e ate quando (o cron/botao leem esses dois)
      CONSTRAINT chk_due_conciliacao_limite    CHECK (resultado <> 'LIMITE' OR (pessoa_hash IS NOT NULL AND bloqueado_ate IS NOT NULL))
    )$t$, s);

  -- ---- indices (FK SEMPRE indexada) ----------------------------------------
  -- LIMITE vigente por pessoa: antes de cada chamada ao Portal (botao, conciliar-dues, consultar-dues)
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_due_conciliacao_limite ON %I.due_conciliacao (pessoa_hash, bloqueado_ate) WHERE resultado = ''LIMITE''', s);
  -- historico/estado por NF-e (tela, guarda de estado)
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_due_conciliacao_nfe ON %I.due_conciliacao (nfe_saida_id, resultado, criado_em)', s);
  -- por numero da DU-E (adocao, JA_ADOTADA, reversao)
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_due_conciliacao_numero ON %I.due_conciliacao (numero_portal)', s);
  -- FKs que a especificacao deixou sem indice (SET NULL varre a tabela filha a cada DELETE do pai)
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_due_conciliacao_due_id ON %I.due_conciliacao (due_id)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_due_conciliacao_fatura ON %I.due_conciliacao (fatura_agregada_id)', s);

  RAISE NOTICE '[%] due_conciliacao + config_due.conciliacao_modo OK', s;
END
$mig$;
