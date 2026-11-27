-- =============================================================================
-- proprietarios_veiculo_2026-11-27.sql
-- Fases 1 (expand) e 2 (backfill) de docs/PROPOSTA_PROPRIETARIOS_VEICULO.md.
-- Pre-requisito: Fase 0 (db/mic_veiculos_snapshot_2026-11-27.sql) ja aplicada --
-- o MIC reimpresso le a copia congelada, entao canonicalizar o dono aqui nao
-- muda MIC ja emitido (regra 4).
--
-- O que faz (UM DO block = UMA transacao por tenant; ou tudo, ou nada):
--   1) proprietarios_veiculo (1 linha por dono; chave = doc_chave gerada) +
--      veiculos.proprietario_id (FK ON DELETE RESTRICT, indexada).
--   2) Backfill a partir das colunas veiculos.proprietario_* (que ficam INTACTAS):
--      agrupa por documento normalizado e escolhe campo a campo, sem inventar.
--      Desempate DETERMINISTICO: mais frequente -> mais longo -> ordem binaria (C).
--        nome/ie/uf/cidade/endereco: nao vazio vence vazio; divergencia -> mais
--          frequente + revisao (todas as variantes).
--        rntrc: so digitos; sem 8 digitos -> descartado + revisao.
--        tp_prop: TAC-Agregado->0 · TAC-Independente/TAC Independente->1 ·
--          Outros/ETC/CTC->2 · '1'->1 · '2'->2. 'TAC' puro e '0' legado (default
--          do combo do Delphi) -> NULL + revisao. Conflito entre nao vazios ->
--          NULL + revisao. Nunca inferir.
--        pais_id: texto -> public.paises por nome_pt/nome_en (BRASIL, PARAGUAI,
--          PARAGUAY...). Desconhecido (ex.: 'MS') -> NULL + revisao. Dois paises
--          diferentes para o mesmo documento -> NULL + revisao.
--        documento: CPF/CNPJ (11/14 digitos) -> so digitos; outro -> como
--          gravado, maiusculo, sem espacos (RUC PY mantem o hifen; o CCT o envia assim).
--      Documento SEM nome em nenhum veiculo -> dono NAO e criado (nome e NOT NULL
--        e nome inventado iria para o xNome do MDF-e). Linha de revisao; o
--        veiculo segue nas colunas antigas, como os que tem nome e nao tem doc.
--      Revisao: _rev_proprietarios_20261127 (tabela de SERVICO, fora do app;
--        dropar depois que o operador revisar).
--      Conferencia DENTRO da transacao: veiculo com documento (de dono criavel)
--        e sem vinculo = 0, senao RAISE (nada fica gravado).
--   3) VIEW veiculos_com_dono: TODAS as colunas de veiculos, mesmos nomes, com
--      proprietario_* resolvidos pelo cadastro novo (fallback as colunas antigas
--      quando o veiculo nao tem vinculo ou o dono nao tem o campo).
--   4) VIEW v_proprietarios_veiculo: dono + rotulo + qtd_veiculos + pais_nome.
--
-- Como rodar (por tenant, no PRIMARIO -- conferir pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/proprietarios_veiculo_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/proprietarios_veiculo_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/proprietarios_veiculo_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/proprietarios_veiculo_2026-11-27.sql
--
-- Idempotente: CREATE ... IF NOT EXISTS; donos com ON CONFLICT (doc_chave) DO
--   NOTHING (2a passada nao regrava dono -- nem o que o operador ja corrigiu);
--   vinculo so onde proprietario_id IS NULL; revisao com ON CONFLICT DO NOTHING;
--   CREATE OR REPLACE VIEW. 2a passada: 0 donos, 0 vinculos, 0 revisoes.
--   Rodar de novo DEPOIS (ex.: apos um sync do Delphi) cria/vincula so os novos.
-- Estrutura: se proprietarios_veiculo ja existir com colunas/tipos diferentes
--   do esperado -> RAISE (divergencia entre tenants e o risco no 1).
-- Custo: tabelas pequenas (<=736 veiculos); ADD COLUMN nullable = catalogo
--   (ACCESS EXCLUSIVE breve em veiculos); UPDATE <=468 linhas. Uma conexao.
-- Nenhum objeto global: tudo no schema do tenant; tabelas temporarias em pg_temp
--   (ON COMMIT DROP).
-- =============================================================================

DO $mig$
DECLARE
  s       text := current_schema();
  t_v     regclass := to_regclass(format('%I.veiculos', current_schema()));
  t_pv    regclass;
  sig     text;
  sig_ok  text := 'id:uuid:NN,documento:character varying(20):NN,doc_chave:character varying(20),'
               || 'nome:character varying(120):NN,ie:character varying(14),rntrc:character varying(10),'
               || 'tp_prop:smallint,uf:character(2),cidade:character varying(60),pais_id:integer,'
               || 'endereco:character varying(120),ativo:boolean:NN,criado_em:timestamp with time zone:NN,'
               || 'atualizado_em:timestamp with time zone';
  n_dono  int;
  n_vinc  int;
  n_rev   int;
  n_fura  int;
  n_semnm int;
  falt    text;
BEGIN
  IF s IS NULL OR s = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public/nada -- rode com SET search_path TO "<tenant>", public';
  END IF;
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF t_v IS NULL THEN
    RAISE EXCEPTION '[%] veiculos inexistente neste schema -- nao e um tenant do AduanExp?', s;
  END IF;
  IF to_regclass('public.paises') IS NULL THEN
    RAISE EXCEPTION 'public.paises inexistente';
  END IF;

  -- -------------------------------------------------------------------------
  -- 1) Expand
  -- -------------------------------------------------------------------------
  EXECUTE format($q$
    CREATE TABLE IF NOT EXISTS %1$I.proprietarios_veiculo (
      id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
      documento     varchar(20)  NOT NULL,
      doc_chave     varchar(20)  GENERATED ALWAYS AS
                      (upper(regexp_replace(documento, '[^0-9A-Za-z]', '', 'g'))) STORED,
      nome          varchar(120) NOT NULL,
      ie            varchar(14),
      rntrc         varchar(10),
      tp_prop       smallint,
      uf            char(2),
      cidade        varchar(60),
      pais_id       integer CONSTRAINT fk_propv_pais REFERENCES public.paises (id),
      endereco      varchar(120),
      ativo         boolean      NOT NULL DEFAULT true,
      criado_em     timestamptz  NOT NULL DEFAULT now(),
      atualizado_em timestamptz,
      CONSTRAINT chk_propv_doc    CHECK (doc_chave <> ''),
      CONSTRAINT chk_propv_nome   CHECK (btrim(nome) <> ''),
      CONSTRAINT chk_propv_tpprop CHECK (tp_prop IS NULL OR tp_prop IN (0, 1, 2)),
      CONSTRAINT chk_propv_rntrc  CHECK (rntrc IS NULL OR rntrc ~ '^[0-9]{8}$')
    )$q$, s);
  t_pv := to_regclass(format('%I.proprietarios_veiculo', s));

  SELECT string_agg(attname || ':' || format_type(atttypid, atttypmod) || CASE WHEN attnotnull THEN ':NN' ELSE '' END,
                    ',' ORDER BY attnum)
    INTO sig
    FROM pg_attribute WHERE attrelid = t_pv AND attnum > 0 AND NOT attisdropped;
  IF sig IS DISTINCT FROM sig_ok THEN
    RAISE EXCEPTION '[%] proprietarios_veiculo ja existe com estrutura DIFERENTE da esperada: %', s, sig;
  END IF;

  -- Busca/upsert do import de XML e da tela: WHERE doc_chave = $1 / ON CONFLICT (doc_chave).
  EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_propv_doc_chave ON %I.proprietarios_veiculo (doc_chave)', s);
  -- FK sempre indexada (e o JOIN pais_nome de v_proprietarios_veiculo).
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_propv_pais ON %I.proprietarios_veiculo (pais_id)', s);

  EXECUTE format('ALTER TABLE %1$I.veiculos ADD COLUMN IF NOT EXISTS proprietario_id uuid', s);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = t_v AND contype = 'f' AND confrelid = t_pv
                    AND conkey = ARRAY[(SELECT attnum FROM pg_attribute
                                         WHERE attrelid = t_v AND attname = 'proprietario_id')]) THEN
    EXECUTE format('ALTER TABLE %1$I.veiculos ADD CONSTRAINT fk_veiculos_proprietario
                      FOREIGN KEY (proprietario_id) REFERENCES %1$I.proprietarios_veiculo (id) ON DELETE RESTRICT', s);
  END IF;
  -- FK sempre indexada: o DELETE do dono (RESTRICT) e o qtd_veiculos da view procuram veiculos por proprietario_id.
  EXECUTE format('CREATE INDEX IF NOT EXISTS idx_veiculos_proprietario ON %I.veiculos (proprietario_id)', s);

  EXECUTE format($q$
    CREATE TABLE IF NOT EXISTS %1$I._rev_proprietarios_20261127 (
      doc_chave    varchar(20) NOT NULL,
      campo        varchar(20) NOT NULL,
      valor        text,
      qtd_veiculos int         NOT NULL,
      escolhido    boolean     NOT NULL,
      motivo       text        NOT NULL
    )$q$, s);
  EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_rev_propv_20261127
                    ON %I._rev_proprietarios_20261127 (doc_chave, campo, valor) NULLS NOT DISTINCT', s);

  -- -------------------------------------------------------------------------
  -- 2) Backfill
  -- -------------------------------------------------------------------------
  -- 2a) Uma linha por veiculo, ja normalizada (espaco duplo, borda, maiuscula de UF).
  DROP TABLE IF EXISTS pg_temp._pv_base;
  EXECUTE format($q$
    CREATE TEMP TABLE _pv_base ON COMMIT DROP AS
    SELECT b.*,
           CASE upper(b.tipo_raw)
             WHEN 'TAC-AGREGADO'     THEN 0 WHEN 'TAC AGREGADO'     THEN 0
             WHEN 'TAC-INDEPENDENTE' THEN 1 WHEN 'TAC INDEPENDENTE' THEN 1
             WHEN 'OUTROS' THEN 2 WHEN 'ETC' THEN 2 WHEN 'CTC' THEN 2
             WHEN '1' THEN 1 WHEN '2' THEN 2
           END::smallint AS tipo_cod,
           (SELECT p.id FROM public.paises p
             WHERE upper(p.nome_pt) = upper(b.pais_raw) OR upper(p.nome_en) = upper(b.pais_raw)
             ORDER BY (upper(p.nome_pt) = upper(b.pais_raw)) DESC, p.id
             LIMIT 1) AS pais_map
      FROM (SELECT v.id,
                   upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g'))   AS k,
                   nullif(upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj, ''), '\s', '', 'g')), '') AS doc_raw,
                   nullif(btrim(regexp_replace(coalesce(v.proprietario_nome, ''),     '\s+', ' ', 'g')), '') AS nome,
                   nullif(btrim(coalesce(v.proprietario_ie, '')), '')                                       AS ie,
                   nullif(btrim(coalesce(v.proprietario_rntrc, '')), '')                                    AS rntrc_raw,
                   nullif(regexp_replace(coalesce(v.proprietario_rntrc, ''), '[^0-9]', '', 'g'), '')        AS rntrc_dig,
                   nullif(btrim(regexp_replace(coalesce(v.proprietario_tipo, ''), '\s+', ' ', 'g')), '')    AS tipo_raw,
                   nullif(upper(btrim(coalesce(v.proprietario_uf, ''))), '')                                AS uf,
                   nullif(btrim(regexp_replace(coalesce(v.proprietario_cidade, ''),   '\s+', ' ', 'g')), '') AS cidade,
                   nullif(btrim(regexp_replace(coalesce(v.proprietario_endereco, ''), '\s+', ' ', 'g')), '') AS endereco,
                   nullif(btrim(coalesce(v.proprietario_pais, '')), '')                                     AS pais_raw
              FROM %1$I.veiculos v) b
     WHERE b.k <> ''$q$, s);

  -- 2b) Variantes por (documento, campo) dos campos "texto": contagem + vencedora deterministica.
  DROP TABLE IF EXISTS pg_temp._pv_var;
  CREATE TEMP TABLE _pv_var ON COMMIT DROP AS
  SELECT x.k, x.campo, x.valor, count(*)::int AS qtd
    FROM _pv_base b
   CROSS JOIN LATERAL (VALUES
           (b.k, 'nome',      b.nome),
           (b.k, 'ie',        b.ie),
           (b.k, 'uf',        b.uf),
           (b.k, 'cidade',    b.cidade),
           (b.k, 'endereco',  b.endereco),
           (b.k, 'rntrc',     CASE WHEN b.rntrc_dig ~ '^[0-9]{8}$' THEN b.rntrc_dig END),
           (b.k, 'documento', b.doc_raw)) AS x(k, campo, valor)
   WHERE x.valor IS NOT NULL
   GROUP BY x.k, x.campo, x.valor;

  DROP TABLE IF EXISTS pg_temp._pv_win;
  CREATE TEMP TABLE _pv_win ON COMMIT DROP AS
  SELECT DISTINCT ON (k, campo) k, campo, valor,
         count(*) OVER (PARTITION BY k, campo) AS n_var
    FROM _pv_var
   ORDER BY k, campo, qtd DESC, length(valor) DESC, valor COLLATE "C";

  -- 2c) Uma linha por documento com o valor escolhido de cada campo.
  DROP TABLE IF EXISTS pg_temp._pv_dono;
  CREATE TEMP TABLE _pv_dono ON COMMIT DROP AS
  SELECT g.k,
         CASE WHEN g.k ~ '^([0-9]{11}|[0-9]{14})$' THEN g.k
              ELSE (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'documento') END AS documento,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'nome')     AS nome,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'ie')       AS ie,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'rntrc')    AS rntrc,
         CASE WHEN g.n_tipo = 1 THEN g.tipo_cod END                                  AS tp_prop,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'uf')       AS uf,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'cidade')   AS cidade,
         CASE WHEN g.n_pais = 1 THEN g.pais_id END                                   AS pais_id,
         (SELECT w.valor FROM _pv_win w WHERE w.k = g.k AND w.campo = 'endereco') AS endereco,
         g.n_tipo, g.n_pais
    FROM (SELECT b.k,
                 -- tipo: cada valor nao mapeavel conta como variante propria ('TAC', '0', lixo)
                 count(DISTINCT coalesce(b.tipo_cod::text, 'X:' || upper(b.tipo_raw)))
                   FILTER (WHERE b.tipo_raw IS NOT NULL)                 AS n_tipo,
                 min(b.tipo_cod)                                         AS tipo_cod,
                 count(DISTINCT b.pais_map)                              AS n_pais,
                 min(b.pais_map)                                         AS pais_id
            FROM _pv_base b GROUP BY b.k) g;

  -- 2d) Donos (ON CONFLICT: 2a passada nao regrava nada; doc sem nome nao vira dono).
  EXECUTE format($q$
    INSERT INTO %1$I.proprietarios_veiculo (documento, nome, ie, rntrc, tp_prop, uf, cidade, pais_id, endereco)
    SELECT d.documento, d.nome, d.ie, d.rntrc, d.tp_prop, d.uf, d.cidade, d.pais_id, d.endereco
      FROM _pv_dono d
     WHERE d.nome IS NOT NULL
     ORDER BY d.k
    ON CONFLICT (doc_chave) DO NOTHING$q$, s);
  GET DIAGNOSTICS n_dono = ROW_COUNT;

  -- 2e) Revisao (uma linha por variante; ON CONFLICT: nao duplica).
  EXECUTE format($q$
    INSERT INTO %1$I._rev_proprietarios_20261127 (doc_chave, campo, valor, qtd_veiculos, escolhido, motivo)
    -- campos texto com mais de uma grafia/valor
    SELECT v.k, v.campo, v.valor, v.qtd, (v.valor = w.valor),
           'divergente entre veiculos: escolhida a mais frequente (empate: a mais longa)'
      FROM _pv_var v JOIN _pv_win w ON w.k = v.k AND w.campo = v.campo
     WHERE w.n_var > 1
       AND (v.campo <> 'documento' OR v.k !~ '^([0-9]{11}|[0-9]{14})$')
    UNION ALL
    -- RNTRC sem 8 digitos (nao entra: violaria o CHECK e o MDF-e rejeitaria)
    SELECT b.k, 'rntrc', b.rntrc_raw, count(*)::int, false, 'RNTRC sem 8 digitos: descartado'
      FROM _pv_base b
     WHERE b.rntrc_raw IS NOT NULL AND coalesce(b.rntrc_dig, '') !~ '^[0-9]{8}$'
     GROUP BY b.k, b.rntrc_raw
    UNION ALL
    -- tipo do proprietario nao gravado (tp_prop NULL): conflito, ambiguo ou desconhecido
    SELECT b.k, 'tp_prop', b.tipo_raw, count(*)::int, false,
           CASE WHEN d.n_tipo > 1          THEN 'conflito entre veiculos: tp_prop NULL (nunca inferir)'
                WHEN b.tipo_raw = '0'      THEN '"0" do Delphi tambem e o default do combo: nao prova TAC-Agregado'
                WHEN upper(b.tipo_raw) = 'TAC' THEN '"TAC" sem dizer agregado/independente'
                ELSE 'valor desconhecido' END
      FROM _pv_base b JOIN _pv_dono d ON d.k = b.k
     WHERE b.tipo_raw IS NOT NULL AND d.tp_prop IS NULL
     GROUP BY b.k, b.tipo_raw, d.n_tipo
    UNION ALL
    -- pais: texto que nao casa com public.paises, ou dois paises para o mesmo documento
    SELECT b.k, 'pais', b.pais_raw, count(*)::int, false,
           CASE WHEN b.pais_map IS NULL THEN 'pais nao encontrado em public.paises'
                ELSE 'conflito entre veiculos: pais_id NULL' END
      FROM _pv_base b JOIN _pv_dono d ON d.k = b.k
     WHERE b.pais_raw IS NOT NULL AND (b.pais_map IS NULL OR d.n_pais > 1)
     GROUP BY b.k, b.pais_raw, (b.pais_map IS NULL)
    UNION ALL
    -- documento sem nome em nenhum veiculo: dono NAO criado
    SELECT d.k, 'nome', NULL, (SELECT count(*)::int FROM _pv_base b WHERE b.k = d.k), false,
           'documento sem nome em nenhum veiculo: dono NAO criado; veiculo segue nas colunas antigas'
      FROM _pv_dono d
     WHERE d.nome IS NULL
    ON CONFLICT DO NOTHING$q$, s);
  GET DIAGNOSTICS n_rev = ROW_COUNT;

  -- 2f) Vinculo (so onde ainda nao ha; colunas antigas intactas; atualizado_em nao e tocado).
  EXECUTE format($q$
    UPDATE %1$I.veiculos v
       SET proprietario_id = p.id
      FROM %1$I.proprietarios_veiculo p
     WHERE v.proprietario_id IS NULL
       AND p.doc_chave = upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g'))$q$, s);
  GET DIAGNOSTICS n_vinc = ROW_COUNT;

  -- 2g) Conferencia: veiculo com documento de dono criavel e sem vinculo = 0.
  EXECUTE format($q$
    SELECT count(*) FILTER (WHERE d.nome IS NOT NULL), count(*) FILTER (WHERE d.nome IS NULL)
      FROM %1$I.veiculos v
      JOIN _pv_dono d ON d.k = upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g'))
     WHERE v.proprietario_id IS NULL$q$, s)
    INTO n_fura, n_semnm;
  IF n_fura > 0 THEN
    RAISE EXCEPTION '[%] conferencia FALHOU: % veiculo(s) com documento e sem vinculo -- nada gravado', s, n_fura;
  END IF;

  -- -------------------------------------------------------------------------
  -- 3) VIEW veiculos_com_dono -- MESMOS nomes de coluna de veiculos.
  -- -------------------------------------------------------------------------
  EXECUTE format($q$
    CREATE OR REPLACE VIEW %1$I.veiculos_com_dono AS
    SELECT v.id, v.tipo, v.placa, v.uf, v.proprio, v.motorista_id, v.transportadora_id,
           v.reboque_id, v.semi_reboque_id, v.marca, v.ano, v.renavam, v.tipo_rodado,
           v.tipo_carroceria, v.capacidade, v.tara, v.frete, v.descricao,
           COALESCE(pv.nome,      v.proprietario_nome)      AS proprietario_nome,
           COALESCE(pv.documento, v.proprietario_cpf_cnpj)  AS proprietario_cpf_cnpj,
           COALESCE(pv.ie,        v.proprietario_ie)        AS proprietario_ie,
           COALESCE(pv.rntrc,     v.proprietario_rntrc)     AS proprietario_rntrc,
           CASE pv.tp_prop WHEN 0 THEN 'TAC-Agregado'
                           WHEN 1 THEN 'TAC-Independente'
                           WHEN 2 THEN 'Outros'
                           ELSE v.proprietario_tipo END     AS proprietario_tipo,
           COALESCE(pv.uf,        v.proprietario_uf)        AS proprietario_uf,
           COALESCE(pv.cidade,    v.proprietario_cidade)    AS proprietario_cidade,
           -- Maiusculo: e o que o MIC sempre imprimiu ('BRASIL', 'PARAGUAI'); public.paises guarda 'Brasil'.
           COALESCE(upper(pa.nome_pt), v.proprietario_pais) AS proprietario_pais,
           v.proprietario_responsavel, v.ativo, v.criado_em, v.atualizado_em,
           v.chassi, v.tara_kg, v.capacidade_tracao_t,
           COALESCE(pv.pais_id,   v.proprietario_pais_id)   AS proprietario_pais_id,
           COALESCE(pv.endereco,  v.proprietario_endereco)  AS proprietario_endereco,
           v.capacidade_kg, v.proprietario_id
      FROM %1$I.veiculos v
      LEFT JOIN %1$I.proprietarios_veiculo pv ON pv.id = v.proprietario_id
      LEFT JOIN public.paises pa ON pa.id = pv.pais_id$q$, s);

  -- A view tem de cobrir TODA coluna de veiculos (coluna nova em veiculos sem estar aqui -> RAISE).
  SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) INTO falt
    FROM pg_attribute a
   WHERE a.attrelid = t_v AND a.attnum > 0 AND NOT a.attisdropped
     AND NOT EXISTS (SELECT 1 FROM pg_attribute b
                      WHERE b.attrelid = to_regclass(format('%I.veiculos_com_dono', s))
                        AND b.attname = a.attname AND NOT b.attisdropped);
  IF falt IS NOT NULL THEN
    RAISE EXCEPTION '[%] veiculos_com_dono nao expoe coluna(s) de veiculos: %', s, falt;
  END IF;

  -- -------------------------------------------------------------------------
  -- 4) VIEW v_proprietarios_veiculo (leitura do cadastro de Proprietarios)
  --    pv.* e expandido na criacao: coluna nova em proprietarios_veiculo exige
  --    DROP VIEW + CREATE (CREATE OR REPLACE so acrescenta no fim).
  -- -------------------------------------------------------------------------
  EXECUTE format($q$
    CREATE OR REPLACE VIEW %1$I.v_proprietarios_veiculo AS
    SELECT pv.*,
           pv.nome || ' · ' || pv.documento                          AS rotulo,
           (SELECT count(*) FROM %1$I.veiculos v WHERE v.proprietario_id = pv.id)::int AS qtd_veiculos,
           pa.nome_pt                                                 AS pais_nome
      FROM %1$I.proprietarios_veiculo pv
      LEFT JOIN public.paises pa ON pa.id = pv.pais_id$q$, s);

  -- -------------------------------------------------------------------------
  -- Comentarios
  -- -------------------------------------------------------------------------
  EXECUTE format($c$COMMENT ON TABLE %I.proprietarios_veiculo IS
    'Proprietario de veiculo (1 linha por dono; antes repetido em veiculos.proprietario_*). Chave = doc_chave. Criado por db/proprietarios_veiculo_2026-11-27.sql; backfill a partir dos veiculos em 27/11/2026 (variantes em _rev_proprietarios_20261127).'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_veiculo.documento IS
    'Como informado. CPF/CNPJ: so digitos. Estrangeiro (RUC PY etc.): como no documento, maiusculo, sem espacos (o CCT envia assim).'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_veiculo.doc_chave IS
    'Gerada: documento sem pontuacao, maiusculo. Chave de unicidade (uq_propv_doc_chave) e de busca (import de XML, ON CONFLICT).'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.proprietarios_veiculo.tp_prop IS
    'Codigo SEFAZ do MDF-e: 0 TAC agregado, 1 TAC independente, 2 outros. NULL = nao informado (o validador barra; nunca inferir -- o "0" do Delphi e tambem o default do combo).'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.veiculos.proprietario_id IS
    'Dono do veiculo (proprietarios_veiculo). Leitores usam a view veiculos_com_dono, que cai nas colunas proprietario_* antigas quando NULL (veiculo com nome e sem documento, ou ainda nao vinculado).'$c$, s);
  EXECUTE format($c$COMMENT ON VIEW %I.veiculos_com_dono IS
    'veiculos com proprietario_* resolvidos pelo cadastro proprietarios_veiculo (fallback as colunas antigas). Mesmos nomes de coluna de veiculos: leitor troca so FROM veiculos -> FROM veiculos_com_dono. Escrita continua em veiculos.'$c$, s);
  EXECUTE format($c$COMMENT ON TABLE %I._rev_proprietarios_20261127 IS
    'SERVICO (fora do app): variantes divergentes/descartadas do backfill de proprietarios de 27/11/2026, para revisao do operador. Dropar apos a revisao.'$c$, s);

  RAISE NOTICE '[%] proprietarios_veiculo ok: % dono(s) criado(s), % veiculo(s) vinculado(s), % linha(s) de revisao; % veiculo(s) com documento SEM nome (dono nao criado, ficam nas colunas antigas)',
               s, n_dono, n_vinc, n_rev, n_semnm;
END $mig$;

-- -----------------------------------------------------------------------------
-- Conferencia 1: situacao dos veiculos (esperado: com_doc_sem_vinculo = doc_sem_nome)
-- -----------------------------------------------------------------------------
SELECT current_schema() AS tenant,
       (SELECT count(*) FROM proprietarios_veiculo)                                      AS donos,
       count(*)                                                                          AS veiculos,
       count(*) FILTER (WHERE proprietario_id IS NOT NULL)                               AS vinculados,
       count(*) FILTER (WHERE proprietario_id IS NULL
                          AND regexp_replace(coalesce(proprietario_cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g') <> '') AS com_doc_sem_vinculo,
       count(*) FILTER (WHERE regexp_replace(coalesce(proprietario_cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g') = ''
                          AND nullif(btrim(proprietario_nome), '') IS NOT NULL)          AS nome_sem_doc
  FROM veiculos;

-- -----------------------------------------------------------------------------
-- Conferencia 2: linhas de revisao por campo
-- -----------------------------------------------------------------------------
SELECT campo, count(*) AS linhas, count(DISTINCT doc_chave) AS donos
  FROM _rev_proprietarios_20261127 GROUP BY campo ORDER BY campo;

-- DESFAZER (antes da Fase 3 ir ao ar; colunas antigas nunca foram tocadas):
--   DROP VIEW IF EXISTS v_proprietarios_veiculo;
--   DROP VIEW IF EXISTS veiculos_com_dono;
--   ALTER TABLE veiculos DROP COLUMN IF EXISTS proprietario_id;   -- leva a FK e o indice
--   DROP TABLE IF EXISTS proprietarios_veiculo;
--   DROP TABLE IF EXISTS _rev_proprietarios_20261127;
