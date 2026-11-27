-- =============================================================================
-- proprietarios_revisao_2026-11-27.sql
-- Fase 4 de docs/PROPOSTA_PROPRIETARIOS_VEICULO.md: a revisao dos proprietarios
-- sai da tabela de SERVICO _rev_proprietarios_20261127 (fora do app, sem autoria)
-- e vai para a tabela PERMANENTE proprietarios_revisao, lida/gravada pela tela
-- (backend/src/modules/cadastros/proprietarios/proprietarios-revisao.controller.ts).
--
-- O que faz (UM DO block = UMA transacao por tenant; ou tudo, ou nada):
--   1) proprietarios_revisao: uma linha por VARIANTE (doc_chave, campo, valor) que o
--      backfill nao decidiu sozinho + quem resolveu, quando e o que foi gravado.
--      Colunas EXATAS do contrato com o codigo (assinatura conferida; divergiu -> RAISE).
--   2) Copia _rev_proprietarios_20261127 -> proprietarios_revisao (se a _rev existir),
--      resolvendo proprietario_id por doc_chave. Documento sem dono criado (cosmos: 2,
--      "documento sem nome em nenhum veiculo") fica com proprietario_id NULL.
--      ON CONFLICT DO NOTHING: linha ja copiada (inclusive ja RESOLVIDA) nao e tocada.
--      A coluna _rev.escolhido NAO e copiada (nao faz parte do contrato): para campo
--      texto ela equivale a "valor = valor atual do dono" no momento do backfill, e a
--      tela compara com o valor atual do dono. A _rev fica intacta (o dono decide o DROP).
--   3) Religa linhas orfas: proprietario_id NULL cujo doc_chave ja tem dono (dono
--      criado depois pelo cadastro). Idempotente.
--
-- Valor de `campo` (CHECK chk_proprev_campo -- os mesmos que o backfill produz):
--   nome, ie, uf, cidade, endereco, rntrc, documento, tp_prop, pais
--   `valor` = TEXTO LEGADO como estava no veiculo (tp_prop: '0', 'TAC', 'TAC-Agregado',
--   '1', '2'...; pais: 'BRASIL', 'PARAGUAY', 'MS'). NUNCA o codigo normalizado.
--   `valor_escolhido` = o que a tela GRAVOU no dono, ja normalizado
--   (tp_prop '0'/'1'/'2'; pais = public.paises.id como texto; rntrc 8 digitos).
--
-- Indices (FK sempre indexada):
--   uq_proprev_variante (doc_chave, campo, valor) NULLS NOT DISTINCT -- ON CONFLICT da copia
--     e o religamento por doc_chave (prefixo).
--   idx_proprev_proprietario (proprietario_id) -- FK ON DELETE CASCADE + UPDATE do resolver
--     (WHERE proprietario_id = $1 AND campo = $2 AND resolvido_em IS NULL).
--   idx_proprev_resolvido_por (resolvido_por) -- FK ON DELETE SET NULL (DELETE em usuarios
--     e fisico no BaseRepository: sem indice = seq scan aqui a cada exclusao de usuario).
--   SEM indice parcial WHERE resolvido_em IS NULL: a tabela tem <= 209 linhas (cosmos)
--     ~ 3 paginas; a lista de pendentes le TODAS as pendentes -> seq scan e o plano certo.
--     Reavaliar se passar de alguns milhares de linhas.
--
-- Autoria: resolvido_por uuid FK usuarios ON DELETE SET NULL (identidade) +
--   resolvido_por_nome varchar(121) (snapshot: nome(60)+' '+sobrenome(60) = `nome` do JWT).
--   Mesmo padrao de mdfe_eventos.usuario_id/usuario_nome. Excluir o usuario nao apaga
--   "quem resolveu".
-- CHECK chk_proprev_pendente: linha NAO resolvida nao tem autor nem valor escolhido
--   (reabrir = zerar os 4 campos juntos).
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/proprietarios_revisao_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/proprietarios_revisao_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/proprietarios_revisao_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/proprietarios_revisao_2026-11-27.sql
--
-- Pre-requisito: db/proprietarios_veiculo_2026-11-27.sql aplicado (proprietarios_veiculo).
-- Idempotente: CREATE ... IF NOT EXISTS; copia ON CONFLICT DO NOTHING; religamento so
--   onde proprietario_id IS NULL. 2a passada: 0 copiadas, 0 religadas.
--   Rodar de novo DEPOIS de um novo backfill (sync do Delphi) traz so as variantes novas.
-- Custo: tabela nova; <= 209 linhas copiadas. Uma conexao. Nenhum objeto global:
--   tudo no schema do tenant (gen_random_uuid e core desde o PG13 -- sem extensao).
-- =============================================================================

DO $mig$
DECLARE
  s       text := current_schema();
  t_pv    regclass := to_regclass(format('%I.proprietarios_veiculo', current_schema()));
  t_us    regclass := to_regclass(format('%I.usuarios', current_schema()));
  t_rev   regclass := to_regclass(format('%I._rev_proprietarios_20261127', current_schema()));
  t_pr    regclass;
  sig     text;
  sig_ok  text := 'id:uuid:NN,proprietario_id:uuid,doc_chave:character varying(20):NN,'
               || 'campo:character varying(20):NN,valor:text,qtd_veiculos:integer:NN,motivo:text,'
               || 'resolvido_em:timestamp with time zone,resolvido_por:uuid,'
               || 'resolvido_por_nome:character varying(121),valor_escolhido:text,'
               || 'criado_em:timestamp with time zone:NN';
  n_cop   int := 0;
  n_rel   int := 0;
  n_orf   int;
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_pv IS NULL THEN
    RAISE EXCEPTION '[%] proprietarios_veiculo inexistente -- rode antes db/proprietarios_veiculo_2026-11-27.sql', s;
  END IF;
  IF t_us IS NULL THEN
    RAISE EXCEPTION '[%] usuarios inexistente neste schema -- nao e um tenant do AduanExp?', s;
  END IF;

  -- -------------------------------------------------------------------------
  -- 1) Tabela permanente
  -- -------------------------------------------------------------------------
  EXECUTE format($q$
    CREATE TABLE IF NOT EXISTS %1$I.proprietarios_revisao (
      id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
      proprietario_id    uuid         CONSTRAINT fk_proprev_proprietario
                                        REFERENCES %1$I.proprietarios_veiculo (id) ON DELETE CASCADE,
      doc_chave          varchar(20)  NOT NULL,
      campo              varchar(20)  NOT NULL,
      valor              text,
      qtd_veiculos       integer      NOT NULL DEFAULT 0,
      motivo             text,
      resolvido_em       timestamptz,
      resolvido_por      uuid         CONSTRAINT fk_proprev_resolvido_por
                                        REFERENCES %1$I.usuarios (id) ON DELETE SET NULL,
      resolvido_por_nome varchar(121),
      valor_escolhido    text,
      criado_em          timestamptz  NOT NULL DEFAULT now(),
      CONSTRAINT uq_proprev_variante UNIQUE NULLS NOT DISTINCT (doc_chave, campo, valor),
      CONSTRAINT chk_proprev_campo CHECK (campo IN
        ('nome', 'ie', 'uf', 'cidade', 'endereco', 'rntrc', 'documento', 'tp_prop', 'pais')),
      CONSTRAINT chk_proprev_qtd CHECK (qtd_veiculos >= 0),
      CONSTRAINT chk_proprev_pendente CHECK (resolvido_em IS NOT NULL
        OR (resolvido_por IS NULL AND resolvido_por_nome IS NULL AND valor_escolhido IS NULL))
    )$q$, s);
  t_pr := to_regclass(format('%I.proprietarios_revisao', s));

  -- Estrutura igual em todos os tenants (risco no 1 do schema-per-tenant).
  SELECT string_agg(attname || ':' || format_type(atttypid, atttypmod) || CASE WHEN attnotnull THEN ':NN' ELSE '' END,
                    ',' ORDER BY attnum)
    INTO sig
    FROM pg_attribute WHERE attrelid = t_pr AND attnum > 0 AND NOT attisdropped;
  IF sig IS DISTINCT FROM sig_ok THEN
    RAISE EXCEPTION '[%] proprietarios_revisao ja existe com estrutura DIFERENTE da esperada: %', s, sig;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index i
                  WHERE i.indrelid = t_pr AND i.indisunique AND i.indnullsnotdistinct
                    AND i.indkey::text = (SELECT string_agg(attnum::text, ' ' ORDER BY k.ord)
                                            FROM unnest(ARRAY['doc_chave','campo','valor']) WITH ORDINALITY k(nm, ord)
                                            JOIN pg_attribute a ON a.attrelid = t_pr AND a.attname = k.nm)) THEN
    RAISE EXCEPTION '[%] proprietarios_revisao sem UNIQUE NULLS NOT DISTINCT (doc_chave, campo, valor)', s;
  END IF;

  -- FK sempre indexada.
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_proprev_proprietario  ON %I.proprietarios_revisao (proprietario_id)', s);
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_proprev_resolvido_por ON %I.proprietarios_revisao (resolvido_por)', s);

  -- -------------------------------------------------------------------------
  -- 2) Copia da tabela de servico (se existir)
  -- -------------------------------------------------------------------------
  IF t_rev IS NOT NULL THEN
    EXECUTE format($q$
      INSERT INTO %1$I.proprietarios_revisao (proprietario_id, doc_chave, campo, valor, qtd_veiculos, motivo)
      SELECT p.id, r.doc_chave, r.campo, r.valor, r.qtd_veiculos, r.motivo
        FROM %1$I._rev_proprietarios_20261127 r
        LEFT JOIN %1$I.proprietarios_veiculo p ON p.doc_chave = r.doc_chave
       ORDER BY r.doc_chave, r.campo, r.valor
      ON CONFLICT ON CONSTRAINT uq_proprev_variante DO NOTHING$q$, s);
    GET DIAGNOSTICS n_cop = ROW_COUNT;
  ELSE
    RAISE NOTICE '[%] _rev_proprietarios_20261127 inexistente -- nada a copiar', s;
  END IF;

  -- -------------------------------------------------------------------------
  -- 3) Religa orfas cujo dono passou a existir
  -- -------------------------------------------------------------------------
  EXECUTE format($q$
    UPDATE %1$I.proprietarios_revisao r
       SET proprietario_id = p.id
      FROM %1$I.proprietarios_veiculo p
     WHERE r.proprietario_id IS NULL
       AND p.doc_chave = r.doc_chave$q$, s);
  GET DIAGNOSTICS n_rel = ROW_COUNT;

  EXECUTE format('SELECT count(*) FROM %I.proprietarios_revisao WHERE proprietario_id IS NULL', s) INTO n_orf;

  -- -------------------------------------------------------------------------
  -- Comentarios
  -- -------------------------------------------------------------------------
  EXECUTE format($c$COMMENT ON TABLE %I.proprietarios_revisao IS
    'Revisao do cadastro de proprietarios: 1 linha por variante (doc_chave, campo, valor) que o backfill nao decidiu sozinho. O operador escolhe na tela; o valor e gravado no DONO e a linha e marcada (resolvido_*). Criada por db/proprietarios_revisao_2026-11-27.sql a partir de _rev_proprietarios_20261127.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_revisao.proprietario_id IS
    'Dono (proprietarios_veiculo). NULL = documento sem dono criado (sem nome em nenhum veiculo); religado por doc_chave quando o dono passar a existir.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_revisao.valor IS
    'Variante COMO ESTAVA no veiculo (texto legado: tp_prop ''0''/''TAC''/''TAC-Agregado''; pais ''BRASIL''/''PARAGUAY''/''MS''). Informativo -- nao e codigo normalizado.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_revisao.valor_escolhido IS
    'O que a tela GRAVOU no dono, normalizado (tp_prop 0/1/2; pais = public.paises.id; rntrc 8 digitos).'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_revisao.resolvido_por_nome IS
    'Snapshot do nome de quem resolveu (nome+sobrenome, como no JWT). Sobrevive a exclusao do usuario (resolvido_por vira NULL).'$c$, s);

  RAISE NOTICE '[%] proprietarios_revisao ok: % linha(s) copiada(s) da _rev, % religada(s), % sem dono (proprietario_id NULL)',
               s, n_cop, n_rel, n_orf;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia: por campo (esperado na 1a passada: total = linhas da _rev)
-- -----------------------------------------------------------------------------
SELECT current_schema() AS tenant, campo,
       count(*)                                          AS linhas,
       count(DISTINCT doc_chave)                         AS documentos,
       count(*) FILTER (WHERE proprietario_id IS NULL)   AS sem_dono,
       count(*) FILTER (WHERE resolvido_em IS NULL)      AS pendentes
  FROM proprietarios_revisao
 GROUP BY campo ORDER BY campo;

-- DESFAZER (a _rev nunca foi tocada; perde-se so o que a tela ja resolveu -- autoria):
--   DROP TABLE IF EXISTS proprietarios_revisao;
