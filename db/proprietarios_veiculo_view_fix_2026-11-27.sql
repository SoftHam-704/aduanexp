-- =============================================================================
-- proprietarios_veiculo_view_fix_2026-11-27.sql
-- Correcao da VIEW veiculos_com_dono criada por db/proprietarios_veiculo_2026-11-27.sql.
--
-- Defeito (revisao adversarial, bloqueante): a view resolvia o dono CAMPO A CAMPO
--   COALESCE(pv.x, v.proprietario_x) / CASE pv.tp_prop ... ELSE v.proprietario_tipo.
--   Veiculo COM vinculo cujo dono tem um campo NULL voltava a coluna antiga do
--   veiculo -- que pode ser de OUTRO dono (troca de dono na tela), de outra grafia,
--   ou exatamente o conflito que o backfill decidiu deixar NULL. Caso real
--   (colorado): dono de HQR8443/HRV1201 com tp_prop NULL (conflito TAC x
--   TAC-Agregado) -> a view devolvia 'TAC-Agregado' para HQR8443 -> o MDF-e
--   sairia com tpProp=0 sem que ninguem tivesse afirmado isso.
--
-- Correcao: a FONTE e escolhida pelo VINCULO, nao pelo campo.
--   v.proprietario_id IS NOT NULL -> TODOS os proprietario_* vem de proprietarios_veiculo
--                                    (campo NULL no dono = NULL na view; o validador
--                                    do MDF-e barra -- e o comportamento correto).
--   v.proprietario_id IS NULL     -> TODOS vem das colunas antigas do veiculo.
--   Nunca mistura as duas fontes na mesma linha.
--   proprietario_responsavel nao e dado do dono (e do veiculo) -> continua v.*.
--
-- O que NAO muda (registro do item M5 da revisao): este script NAO altera dado.
--   Zero DML: veiculos (inclusive proprietario_* antigas e proprietario_id),
--   proprietarios_veiculo, _rev_proprietarios_20261127 e mic_veiculos (copias
--   congeladas, regra 4) ficam exatamente como estao. So a definicao da view e
--   os comentarios mudam. MIC ja salvo segue imprimindo o que congelou.
--   Efeito visivel: veiculos VINCULADOS cujo dono tem campo NULL passam a mostrar
--   esse campo vazio (antes: valor da coluna antiga). Desvincular (proprietario_id
--   -> NULL) continua expondo as colunas antigas do veiculo -- e o legado do
--   Delphi; o app nao grava mais nelas desde 27/11 (veiculos.controller).
--
-- Contrato da view (CREATE OR REPLACE exige): MESMAS colunas, MESMA ordem, MESMO
--   tipo e typmod. Cada coluna resolvida por CASE leva cast explicito para o tipo
--   que a view ja expunha (varchar sem typmod em cpf_cnpj e tipo; text em pais).
--   Se divergir, o proprio Postgres recusa ("cannot change data type of view
--   column") e nada e gravado.
--
-- Como rodar (por tenant, no PRIMARIO -- pg_is_in_recovery() = false):
--   SET search_path TO "softhamdev", public; \i db/proprietarios_veiculo_view_fix_2026-11-27.sql
--   SET search_path TO "colorado",   public; \i db/proprietarios_veiculo_view_fix_2026-11-27.sql
--   SET search_path TO "cosmos",     public; \i db/proprietarios_veiculo_view_fix_2026-11-27.sql
--   SET search_path TO "aquidaban",  public; \i db/proprietarios_veiculo_view_fix_2026-11-27.sql
-- Idempotente (CREATE OR REPLACE VIEW + COMMENT). Custo: catalogo apenas
--   (AccessExclusive breve na view). Uma conexao. Nenhum objeto global.
-- =============================================================================

DO $fix$
DECLARE
  s      text := current_schema();
  t_v    regclass := to_regclass(format('%I.veiculos', current_schema()));
  t_pv   regclass := to_regclass(format('%I.proprietarios_veiculo', current_schema()));
  t_vw   regclass := to_regclass(format('%I.veiculos_com_dono', current_schema()));
  sig_antes  text;
  sig_depois text;
  falt   text;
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
  IF t_pv IS NULL OR t_vw IS NULL THEN
    RAISE EXCEPTION '[%] proprietarios_veiculo/veiculos_com_dono inexistente -- rode antes db/proprietarios_veiculo_2026-11-27.sql', s;
  END IF;
  IF to_regclass('public.paises') IS NULL THEN
    RAISE EXCEPTION 'public.paises inexistente';
  END IF;

  SELECT string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' ORDER BY attnum)
    INTO sig_antes FROM pg_attribute WHERE attrelid = t_vw AND attnum > 0 AND NOT attisdropped;

  EXECUTE format($q$
    CREATE OR REPLACE VIEW %1$I.veiculos_com_dono AS
    SELECT v.id, v.tipo, v.placa, v.uf, v.proprio, v.motorista_id, v.transportadora_id,
           v.reboque_id, v.semi_reboque_id, v.marca, v.ano, v.renavam, v.tipo_rodado,
           v.tipo_carroceria, v.capacidade, v.tara, v.frete, v.descricao,
           -- Fonte pelo VINCULO: com dono -> so o cadastro; sem dono -> so as colunas antigas.
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.nome
                 ELSE v.proprietario_nome END)::varchar(120)                       AS proprietario_nome,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.documento::varchar
                 ELSE v.proprietario_cpf_cnpj::varchar END)::varchar               AS proprietario_cpf_cnpj,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.ie
                 ELSE v.proprietario_ie END)::varchar(14)                          AS proprietario_ie,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.rntrc
                 ELSE v.proprietario_rntrc END)::varchar(10)                       AS proprietario_rntrc,
           -- tp_prop NULL no dono = tipo NULL (nunca herdar o texto antigo do veiculo).
           (CASE WHEN v.proprietario_id IS NOT NULL THEN
                   CASE pv.tp_prop WHEN 0 THEN 'TAC-Agregado'
                                   WHEN 1 THEN 'TAC-Independente'
                                   WHEN 2 THEN 'Outros' END
                 ELSE v.proprietario_tipo::varchar END)::varchar                   AS proprietario_tipo,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.uf
                 ELSE v.proprietario_uf END)::char(2)                              AS proprietario_uf,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.cidade
                 ELSE v.proprietario_cidade END)::varchar(60)                      AS proprietario_cidade,
           -- Maiusculo: e o que o MIC sempre imprimiu ('BRASIL', 'PARAGUAI'); public.paises guarda 'Brasil'.
           (CASE WHEN v.proprietario_id IS NOT NULL THEN upper(pa.nome_pt::text)
                 ELSE v.proprietario_pais::text END)::text                         AS proprietario_pais,
           v.proprietario_responsavel, v.ativo, v.criado_em, v.atualizado_em,
           v.chassi, v.tara_kg, v.capacidade_tracao_t,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.pais_id
                 ELSE v.proprietario_pais_id END)::integer                         AS proprietario_pais_id,
           (CASE WHEN v.proprietario_id IS NOT NULL THEN pv.endereco
                 ELSE v.proprietario_endereco END)::varchar(120)                   AS proprietario_endereco,
           v.capacidade_kg, v.proprietario_id
      FROM %1$I.veiculos v
      LEFT JOIN %1$I.proprietarios_veiculo pv ON pv.id = v.proprietario_id
      LEFT JOIN public.paises pa ON pa.id = pv.pais_id$q$, s);

  -- Contrato: assinatura (nome:tipo(typmod), ordem) identica a de antes.
  SELECT string_agg(attname || ':' || format_type(atttypid, atttypmod), ',' ORDER BY attnum)
    INTO sig_depois FROM pg_attribute WHERE attrelid = t_vw AND attnum > 0 AND NOT attisdropped;
  IF sig_depois IS DISTINCT FROM sig_antes THEN
    RAISE EXCEPTION '[%] assinatura de veiculos_com_dono mudou -- antes: % / depois: %', s, sig_antes, sig_depois;
  END IF;

  -- A view tem de cobrir TODA coluna de veiculos (coluna nova em veiculos sem estar aqui -> RAISE).
  SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) INTO falt
    FROM pg_attribute a
   WHERE a.attrelid = t_v AND a.attnum > 0 AND NOT a.attisdropped
     AND NOT EXISTS (SELECT 1 FROM pg_attribute b
                      WHERE b.attrelid = t_vw AND b.attname = a.attname AND NOT b.attisdropped);
  IF falt IS NOT NULL THEN
    RAISE EXCEPTION '[%] veiculos_com_dono nao expoe coluna(s) de veiculos: %', s, falt;
  END IF;

  EXECUTE format($c$COMMENT ON VIEW %I.veiculos_com_dono IS
    'veiculos com proprietario_* resolvidos pelo VINCULO: com proprietario_id -> todos do cadastro proprietarios_veiculo (campo NULL no dono = NULL aqui; nunca mistura com as colunas antigas); sem vinculo -> todos das colunas antigas do veiculo. Mesmos nomes de coluna de veiculos. Escrita continua em veiculos. Corrigida por db/proprietarios_veiculo_view_fix_2026-11-27.sql.'$c$, s);
  EXECUTE format($c$COMMENT ON COLUMN %I.veiculos.proprietario_id IS
    'Dono do veiculo (proprietarios_veiculo). Leitores usam a view veiculos_com_dono: com vinculo, o dono vem SO do cadastro; NULL -> colunas proprietario_* antigas (veiculo com nome e sem documento, ou ainda nao vinculado). O app nao grava mais nas colunas antigas.'$c$, s);

  RAISE NOTICE '[%] veiculos_com_dono corrigida (fonte pelo vinculo); assinatura preservada; nenhum dado alterado', s;
END $fix$;

-- -----------------------------------------------------------------------------
-- Conferencia: nenhuma linha vinculada mistura fontes (esperado: 0 em todas).
-- -----------------------------------------------------------------------------
SELECT current_schema() AS tenant,
       count(*) FILTER (WHERE v.proprietario_id IS NOT NULL
                          AND (w.proprietario_nome IS DISTINCT FROM pv.nome
                            OR w.proprietario_rntrc IS DISTINCT FROM pv.rntrc
                            OR w.proprietario_uf IS DISTINCT FROM pv.uf
                            OR w.proprietario_pais_id IS DISTINCT FROM pv.pais_id
                            OR (pv.tp_prop IS NULL AND w.proprietario_tipo IS NOT NULL))) AS vinculado_misturado,
       count(*) FILTER (WHERE v.proprietario_id IS NULL
                          AND (w.proprietario_nome IS DISTINCT FROM v.proprietario_nome
                            OR w.proprietario_tipo IS DISTINCT FROM v.proprietario_tipo
                            OR w.proprietario_rntrc IS DISTINCT FROM v.proprietario_rntrc)) AS sem_vinculo_divergente
  FROM veiculos v
  JOIN veiculos_com_dono w ON w.id = v.id
  LEFT JOIN proprietarios_veiculo pv ON pv.id = v.proprietario_id;

-- DESFAZER: reaplicar a secao 3 de db/proprietarios_veiculo_2026-11-27.sql
--   (CREATE OR REPLACE VIEW com COALESCE) -- mesma assinatura, so catalogo.
