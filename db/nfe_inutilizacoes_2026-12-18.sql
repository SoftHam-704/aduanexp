-- ============================================================================
-- nfe_inutilizacoes_2026-12-18.sql
-- Inutilizacao de numeracao de NF-e (docs/war-game/inutilizacao-nfe, fase 1).
--
-- 1 linha por PEDIDO. Gravado como PENDENTE ANTES de chamar a ACBr
-- (POST /nfe/inutilizacoes); depois vira HOMOLOGADA | REJEITADA | ERRO.
-- Registro NUNCA e apagado (timeout: a SEFAZ pode ter homologado).
-- XML/PDF vem da ACBr sob demanda (acbr_id) -- nao sao guardados aqui.
--
-- Por que tabela propria: nfe_eventos exige nfe_saida_id, e inutilizacao e de
-- numero que NAO tem nota.
--
-- ano        : 4 digitos (ex.: 2026). Se a ACBr exigir 2, converter no envio.
-- usuario_id : quem pediu (FK, SET NULL) + usuario_nome (snapshot), mesmo padrao
--              de mdfe_eventos (o cadastro de usuarios faz DELETE fisico).
--              No app: req.user.userId e left(req.user.nome, 121).
-- atualizado_em : sem trigger; o app grava now() em cada UPDATE.
--
-- Como rodar (por tenant, no PRIMARIO -- pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/nfe_inutilizacoes_2026-12-18.sql
--   -- demais tenants SOMENTE com aprovacao do dono (fase 5):
--   SET search_path TO "colorado",   public; \i db/nfe_inutilizacoes_2026-12-18.sql
--   SET search_path TO "cosmos",     public; \i db/nfe_inutilizacoes_2026-12-18.sql
--   SET search_path TO "aquidaban",  public; \i db/nfe_inutilizacoes_2026-12-18.sql
--
-- Idempotente (IF NOT EXISTS). Nao altera nenhuma tabela existente.
-- Desfazer (so enquanto vazia): DROP TABLE nfe_inutilizacoes;
-- ============================================================================

DO $mig$
BEGIN
  IF current_schema() IS NULL OR current_schema() = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;

  CREATE TABLE IF NOT EXISTS nfe_inutilizacoes (
    id                uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    serie             integer      NOT NULL,
    numero_inicial    integer      NOT NULL,
    numero_final      integer      NOT NULL,
    ano               smallint     NOT NULL,
    ambiente          varchar(11)  NOT NULL,
    justificativa     varchar(255) NOT NULL,
    status            varchar(12)  NOT NULL DEFAULT 'PENDENTE',
    codigo_status     integer,
    motivo_status     text,
    numero_protocolo  varchar(20),
    acbr_id           varchar(120),
    resposta          jsonb,
    usuario_id        uuid         REFERENCES usuarios (id) ON DELETE SET NULL,
    usuario_nome      varchar(121),
    criado_em         timestamptz  NOT NULL DEFAULT now(),
    atualizado_em     timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT chk_nfe_inut_serie CHECK (serie BETWEEN 0 AND 999),
    CONSTRAINT chk_nfe_inut_faixa CHECK (numero_inicial >= 1
                                         AND numero_final >= numero_inicial
                                         AND numero_final <= 999999999),
    CONSTRAINT chk_nfe_inut_ano CHECK (ano BETWEEN 2000 AND 2099),
    CONSTRAINT chk_nfe_inut_ambiente CHECK (ambiente IN ('homologacao', 'producao')),
    CONSTRAINT chk_nfe_inut_justificativa CHECK (char_length(btrim(justificativa)) >= 15),
    CONSTRAINT chk_nfe_inut_status CHECK (status IN ('PENDENTE', 'HOMOLOGADA', 'REJEITADA', 'ERRO'))
  );

  -- Numeracao (proximoNumeroExport / SQL_PROX), D-05: pula faixa HOMOLOGADA ou PENDENTE
  -- (timeout: a SEFAZ pode ter homologado) da serie+ambiente que contem N
  -- (numero_final >= N AND numero_inicial <= N).
  DROP INDEX IF EXISTS idx_nfe_inut_homologada;  -- versao anterior (so HOMOLOGADA)
  CREATE INDEX IF NOT EXISTS idx_nfe_inut_bloqueada
    ON nfe_inutilizacoes (ambiente, serie, numero_final) INCLUDE (numero_inicial)
    WHERE status IN ('HOMOLOGADA', 'PENDENTE');

  -- FK sempre indexada (ON DELETE SET NULL ao excluir usuario).
  CREATE INDEX IF NOT EXISTS idx_nfe_inut_usuario
    ON nfe_inutilizacoes (usuario_id);
END $mig$;
