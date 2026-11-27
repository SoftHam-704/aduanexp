-- =============================================================================
-- mdfe_eventos_usuario_2026-11-27.sql
-- AUTORIA nos eventos do MDF-e: quem encerrou / cancelou / incluiu condutor /
-- incluiu DF-e (e, quando o codigo passar a gravar, quem AUTORIZOU).
-- Origem: benchmark SimplesCTe (docs/benchmark/SIMPLESCTE_2026-11-27.md, P2 item 8):
-- timeline do manifesto "por Fulano".
--
-- Colunas novas em mdfe_eventos:
--   usuario_id   uuid  FK -> usuarios(id) ON DELETE SET NULL   (IDENTIDADE)
--   usuario_nome varchar(121)                                   (SNAPSHOT do nome)
--
-- Por que os dois (e nao so a FK):
--   * O cadastro de usuarios faz DELETE fisico (BaseRepository.remove). Com so a
--     FK + SET NULL, excluir o usuario apagaria a autoria de um evento FISCAL ja
--     aceito pela SEFAZ -- a timeline passaria a dizer "por ninguem".
--   * ON DELETE RESTRICT resolveria a auditoria, mas travaria a exclusao de
--     qualquer usuario que ja operou MDF-e (UX nova de erro, sem pedido do dono).
--   * O nome no momento do ato e o que um auditor quer ver (mesmo principio do
--     snapshot de documento). O id serve para filtro "eventos de tal usuario",
--     homonimos e renomeacao.
--   * 121 = nome(60) + ' ' + sobrenome(60) -- exatamente o `nome` do JWT
--     (auth.controller: `${user.nome} ${user.sobrenome}`).
--
-- Padrao do repo seguido: uuid FK ON DELETE SET NULL (envios_contador.enviado_por,
-- processo_documentos.marcado_por). O padrao antigo varchar(100) solto
-- (fin_*.criado_por, mic_manifestacoes_cct.enviado_por) NAO e usado.
--
-- Eventos ja existentes: ficam com autoria NULL (desconhecida). Nao se inventa
-- autor retroativo. (Em 27/11: softhamdev 1 evento; colorado/cosmos/aquidaban 0.)
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/mdfe_eventos_usuario_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/mdfe_eventos_usuario_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/mdfe_eventos_usuario_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/mdfe_eventos_usuario_2026-11-27.sql
--
-- Idempotente (2a execucao nao altera nada). Guardas com to_regclass() -- nunca
-- 'x'::regclass em condicao, porque o Postgres nao faz curto-circuito no AND.
-- Tenant sem mdfe_eventos ou sem usuarios: pula com NOTICE, nao quebra.
-- Custo: ADD COLUMN nullable sem default = so catalogo; FK NOT VALID + VALIDATE
-- (tabela pequena); indice comum (tabela pequena, nao precisa CONCURRENTLY).
-- =============================================================================

DO $mig$
DECLARE
  s    text := current_schema();
  t_ev regclass := to_regclass(format('%I.mdfe_eventos', current_schema()));
  t_us regclass := to_regclass(format('%I.usuarios',     current_schema()));
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF t_ev IS NULL OR t_us IS NULL THEN
    RAISE NOTICE '[%] mdfe_eventos ou usuarios inexistente neste schema -- nada a fazer', s;
    RETURN;
  END IF;

  EXECUTE format('ALTER TABLE %I.mdfe_eventos ADD COLUMN IF NOT EXISTS usuario_id   uuid', s);
  EXECUTE format('ALTER TABLE %I.mdfe_eventos ADD COLUMN IF NOT EXISTS usuario_nome varchar(121)', s);

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = t_ev AND conname = 'mdfe_eventos_usuario_id_fkey') THEN
    EXECUTE format('ALTER TABLE %I.mdfe_eventos ADD CONSTRAINT mdfe_eventos_usuario_id_fkey
                      FOREIGN KEY (usuario_id) REFERENCES %I.usuarios (id) ON DELETE SET NULL NOT VALID', s, s);
    EXECUTE format('ALTER TABLE %I.mdfe_eventos VALIDATE CONSTRAINT mdfe_eventos_usuario_id_fkey', s);
  END IF;

  -- FK SEMPRE indexada: serve o ON DELETE SET NULL ao excluir usuario (sem indice =
  -- seq scan em mdfe_eventos a cada DELETE de usuarios) e o filtro "eventos do usuario".
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_mdfe_ev_usuario ON %I.mdfe_eventos (usuario_id)', s);

  EXECUTE format($c$COMMENT ON COLUMN %I.mdfe_eventos.usuario_id IS
    'Quem fez o evento (usuarios.id). NULL = desconhecido (evento anterior a 27/11/2026) ou usuario excluido.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.mdfe_eventos.usuario_nome IS
    'Snapshot do nome do usuario no momento do evento (nome + sobrenome). Sobrevive a exclusao do usuario.'$c$, s);

  RAISE NOTICE '[%] mdfe_eventos: usuario_id/usuario_nome + FK + idx_mdfe_ev_usuario ok', s;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia 1: colunas e FK no schema atual
-- -----------------------------------------------------------------------------
SELECT column_name, data_type, character_maximum_length, is_nullable
  FROM information_schema.columns
 WHERE table_schema = current_schema() AND table_name = 'mdfe_eventos'
   AND column_name IN ('usuario_id', 'usuario_nome')
 ORDER BY 1;

-- -----------------------------------------------------------------------------
-- Conferencia 2: FK sem indice no SCHEMA INTEIRO (esperado: 0 linhas)
-- -----------------------------------------------------------------------------
SELECT c.conrelid::regclass AS tabela, a.attname AS coluna_fk
  FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace
  JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
 WHERE c.contype = 'f'
   AND n.nspname = current_schema()
   AND NOT EXISTS (SELECT 1 FROM pg_index i
                    WHERE i.indrelid = c.conrelid AND i.indkey[0] = a.attnum)
 ORDER BY 1, 2;

-- -----------------------------------------------------------------------------
-- Uso no app (referencia para o codigo -- nao executa nada):
--   INSERT ... (mdfe_id, evento, ..., usuario_id, usuario_nome)
--     VALUES (..., req.user.userId, left(req.user.nome, 121))
--   !! o JWT carrega `userId` (NAO `id`) -- ver middleware/auth.ts.
--
--   Timeline:
--   SELECT e.evento, e.sequencia, e.protocolo, e.codigo_status, e.justificativa, e.data_evento,
--          COALESCE(e.usuario_nome, NULLIF(btrim(u.nome || ' ' || u.sobrenome), '')) AS usuario
--     FROM mdfe_eventos e
--     LEFT JOIN usuarios u ON u.id = e.usuario_id
--    WHERE e.mdfe_id = $1
--    ORDER BY e.data_evento DESC;
-- -----------------------------------------------------------------------------

-- DESFAZER (so se necessario; perde a autoria gravada):
--   ALTER TABLE mdfe_eventos DROP CONSTRAINT IF EXISTS mdfe_eventos_usuario_id_fkey;
--   DROP INDEX IF EXISTS idx_mdfe_ev_usuario;
--   ALTER TABLE mdfe_eventos DROP COLUMN IF EXISTS usuario_nome, DROP COLUMN IF EXISTS usuario_id;
