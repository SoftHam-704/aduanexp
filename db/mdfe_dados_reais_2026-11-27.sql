-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- MDF-e · DADOS REAIS (2026-11-27) — o manifesto deixa de INVENTAR o que não tem
-- Rodar por tenant (testar no softhamdev ANTES de propagar):
--   SET search_path TO "<tenant>", public;
--   \i db/mdfe_dados_reais_2026-11-27.sql
-- Idempotente: pode rodar N vezes. Não altera dado existente, não dropa nada.
-- Pré-requisitos: db/mdfe_fase1_tenant.sql e db/cct_manifestacao_tenant.sql (veiculos.tara_kg).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- O QUE MOTIVOU: o payload do MDF-e preenchia com ficção o que o banco não guardava —
-- seguradora "Bradesco"/apólice 0000000000, contratante = o próprio emitente, nenhum reboque,
-- município de descarga = o de carga. Documento fiscal não aceita placeholder. Referência real:
-- o último MDF-e do sistema antigo da Rio Aquidaban (nº 149 série 1) trazia seguradora,
-- responsável "TOMADOR SERVIÇO", CIOT, averbação e cavalo + 1 reboque.
--
--   1) mdfe            + municipio_descarga_id, grupo seg (seg_*), contratante_*, ciot/ciot_doc,
--                        prodPred (tipo_carga, ncm_predominante, cep_carrega/cep_descarrega)
--   2) mdfe_reboques   (até 3 veicReboque por manifesto, dados lidos do cadastro `veiculos`)
--   3) config_mdfe     (singleton: padrões do seguro, da descarga e do tpCarga, para não redigitar)
--   4) veiculos        + capacidade_kg (capKG do veicReboque; a legada `capacidade` mistura 40/40000)
--
-- Regras de formato vêm do XSD MDF-e 3.00 (infSeg, infANTT/infContratante, infCIOT, veicReboque).
-- Coerência entre campos (ex.: seg_resp = 2 exige seg_resp_doc; ciot exige ciot_doc) é
-- validada pelo APP na emissão, não aqui: o RASCUNHO precisa poder ficar incompleto.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

-- 0) Guardas: nunca criar objeto de tenant em public; exigir as fases anteriores.
DO $$
BEGIN
  IF current_schema() = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public — rode: SET search_path TO "<tenant>", public;';
  END IF;
  IF to_regclass('mdfe') IS NULL OR to_regclass('veiculos') IS NULL THEN
    RAISE EXCEPTION 'Falta mdfe/veiculos neste schema: rode db/mdfe_fase1_tenant.sql antes.';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1) mdfe — dados da VIAGEM que o XML exige e o banco não guardava
-- ----------------------------------------------------------------------------
-- Descarga padrão do manifesto: cada mdfe_documentos.municipio_descarga_id herda daqui quando NULL.
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS municipio_descarga_id integer;

-- Grupo seg (infSeg): responsável, seguradora, apólice, averbações.
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_resp        smallint;
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_resp_doc    varchar(14);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_nome        varchar(30);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_cnpj        char(14);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_apolice     varchar(20);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS seg_averbacoes  text[];

-- infANTT/infContratante (rejeição 578 p/ tpEmit = 1) e infANTT/infCIOT.
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS contratante_nome varchar(60);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS contratante_doc  varchar(14);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS ciot             varchar(12);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS ciot_doc         varchar(14);

-- Grupo prodPred (produto predominante): tpCarga, NCM e infLotacao (CEPs; só com 1 documento).
-- xProd já existe: mdfe.produto_predominante.
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS tipo_carga        varchar(2);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS ncm_predominante  varchar(8);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS cep_carrega       varchar(8);
ALTER TABLE mdfe ADD COLUMN IF NOT EXISTS cep_descarrega    varchar(8);

COMMENT ON COLUMN mdfe.tipo_carga IS 'prodPred/tpCarga: 01 Granel solido, 02 Granel liquido, 03 Frigorificada, 04 Conteinerizada, 05 Carga geral, 06 Neogranel, 07..11 Perigosa (granel solido, granel liquido, frigorificada, conteinerizada, carga geral), 12 Granel pressurizada (Res. ANTT 5.849/2019). NULL = config_mdfe.tipo_carga_padrao.';
COMMENT ON COLUMN mdfe.ncm_predominante IS 'prodPred/NCM do produto predominante (2 a 8 digitos).';
COMMENT ON COLUMN mdfe.cep_carrega    IS 'prodPred/infLotacao/infLocalCarrega/CEP (8 digitos). So vai no XML quando o MDF-e tem 1 documento.';
COMMENT ON COLUMN mdfe.cep_descarrega IS 'prodPred/infLotacao/infLocalDescarrega/CEP (8 digitos). So vai no XML quando o MDF-e tem 1 documento.';

COMMENT ON COLUMN mdfe.municipio_descarga_id IS 'Municipio de descarregamento padrao do manifesto (infMunDescarga). Documento sem municipio proprio herda este. NULL = app recusa emitir (nunca copiar o de carga).';
COMMENT ON COLUMN mdfe.seg_resp       IS 'infSeg/infResp/respSeg: 1 = emitente do MDF-e, 2 = contratante do servico de transporte.';
COMMENT ON COLUMN mdfe.seg_resp_doc   IS 'CPF (11) ou CNPJ (14) do responsavel pelo seguro, so digitos. Obrigatorio no XML quando seg_resp = 2.';
COMMENT ON COLUMN mdfe.seg_nome       IS 'infSeg/infSeg/xSeg — nome da seguradora (XSD <= 30).';
COMMENT ON COLUMN mdfe.seg_cnpj       IS 'infSeg/infSeg/CNPJ — CNPJ da seguradora, so digitos.';
COMMENT ON COLUMN mdfe.seg_apolice    IS 'infSeg/nApol — numero da apolice (XSD 1..20).';
COMMENT ON COLUMN mdfe.seg_averbacoes IS 'infSeg/nAver — numeros de averbacao (cada um 1..40, sem vazios). NULL = sem averbacao.';
COMMENT ON COLUMN mdfe.contratante_nome IS 'infANTT/infContratante/xNome (2..60). Exigido p/ prestador (tpEmit = 1); nunca preencher com o proprio emitente.';
COMMENT ON COLUMN mdfe.contratante_doc  IS 'infANTT/infContratante CPF (11) ou CNPJ (14), so digitos.';
COMMENT ON COLUMN mdfe.ciot     IS 'infANTT/infCIOT/CIOT — 12 digitos.';
COMMENT ON COLUMN mdfe.ciot_doc IS 'infANTT/infCIOT CPF (11) ou CNPJ (14) do responsavel pela geracao do CIOT, so digitos.';

-- ----------------------------------------------------------------------------
-- 4) veiculos — capacidade de CARGA em quilos (capKG do veicReboque/veicTracao)
--    A legada `capacidade` mistura 40 e 40000: NÃO é reinterpretada (sem backfill).
-- ----------------------------------------------------------------------------
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS capacidade_kg numeric(9,0);
COMMENT ON COLUMN veiculos.capacidade_kg IS 'Capacidade de CARGA em QUILOS (MDF-e capKG). Substitui a legada `capacidade` (unidade misturada). Sem backfill: preencher no cadastro.';

-- ----------------------------------------------------------------------------
-- CHECKs e FKs das colunas novas (nomeadas; guardadas por pg_constraint → idempotente)
-- ----------------------------------------------------------------------------
-- Autocorreção: um rascunho desta migration (só no softhamdev) criou o CHECK de tpCarga
-- com 01..11; a tabela oficial vai até 12 (Granel pressurizada). Se a versão antiga existir,
-- remove-se SÓ a constraint (nenhum dado) para o bloco abaixo recriá-la certa.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES ('mdfe', 'chk_mdfe_tipo_carga'),
                                 ('config_mdfe', 'chk_config_mdfe_tipo_carga_padrao')) v(tab, con)
  LOOP
    -- to_regclass (e não r.tab::regclass): o PostgreSQL não garante curto-circuito no AND, e o cast
    -- quebrava em tenant onde a tabela ainda não existe (achado ao aplicar nos tenants reais, 27/11/2026).
    IF EXISTS (
         SELECT 1 FROM pg_constraint
          WHERE conname = r.con AND conrelid = to_regclass(r.tab)
            AND pg_get_constraintdef(oid) NOT LIKE '%''12''%') THEN
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.tab, r.con);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('mdfe', 'fk_mdfe_municipio_descarga',
       $c$FOREIGN KEY (municipio_descarga_id) REFERENCES public.cidades (id)$c$),
    ('mdfe', 'chk_mdfe_seg_resp',
       $c$CHECK (seg_resp IS NULL OR seg_resp IN (1, 2))$c$),
    ('mdfe', 'chk_mdfe_seg_resp_doc',
       $c$CHECK (seg_resp_doc IS NULL OR seg_resp_doc ~ '^([0-9]{11}|[0-9]{14})$')$c$),
    ('mdfe', 'chk_mdfe_seg_nome',
       $c$CHECK (seg_nome IS NULL OR btrim(seg_nome) <> '')$c$),
    ('mdfe', 'chk_mdfe_seg_cnpj',
       $c$CHECK (seg_cnpj IS NULL OR seg_cnpj ~ '^[0-9]{14}$')$c$),
    ('mdfe', 'chk_mdfe_seg_apolice',
       $c$CHECK (seg_apolice IS NULL OR btrim(seg_apolice) <> '')$c$),
    -- Array: ≥ 1 elemento, sem NULL, cada elemento 1..40 sem espaço nas pontas.
    -- (CHECK não aceita subquery; junta com chr(31) — separador que não ocorre em nº de averbação.)
    ('mdfe', 'chk_mdfe_seg_averbacoes',
       $c$CHECK (seg_averbacoes IS NULL OR (
            cardinality(seg_averbacoes) >= 1
        AND array_position(seg_averbacoes, NULL) IS NULL
        AND array_to_string(seg_averbacoes, chr(31))
            ~ '^[^\x1F\s](?:[^\x1F]{0,38}[^\x1F\s])?(?:\x1F[^\x1F\s](?:[^\x1F]{0,38}[^\x1F\s])?)*$'))$c$),
    ('mdfe', 'chk_mdfe_contratante_nome',
       $c$CHECK (contratante_nome IS NULL OR char_length(btrim(contratante_nome)) >= 2)$c$),
    ('mdfe', 'chk_mdfe_contratante_doc',
       $c$CHECK (contratante_doc IS NULL OR contratante_doc ~ '^([0-9]{11}|[0-9]{14})$')$c$),
    ('mdfe', 'chk_mdfe_ciot',
       $c$CHECK (ciot IS NULL OR ciot ~ '^[0-9]{12}$')$c$),
    ('mdfe', 'chk_mdfe_ciot_doc',
       $c$CHECK (ciot_doc IS NULL OR ciot_doc ~ '^([0-9]{11}|[0-9]{14})$')$c$),
    ('mdfe', 'chk_mdfe_tipo_carga',
       $c$CHECK (tipo_carga IS NULL OR tipo_carga IN ('01','02','03','04','05','06','07','08','09','10','11','12'))$c$),
    ('mdfe', 'chk_mdfe_ncm_predominante',
       $c$CHECK (ncm_predominante IS NULL OR ncm_predominante ~ '^[0-9]{2,8}$')$c$),
    ('mdfe', 'chk_mdfe_cep_carrega',
       $c$CHECK (cep_carrega IS NULL OR cep_carrega ~ '^[0-9]{8}$')$c$),
    ('mdfe', 'chk_mdfe_cep_descarrega',
       $c$CHECK (cep_descarrega IS NULL OR cep_descarrega ~ '^[0-9]{8}$')$c$),
    ('veiculos', 'chk_veiculos_capacidade_kg',
       $c$CHECK (capacidade_kg IS NULL OR capacidade_kg BETWEEN 500 AND 999999999)$c$)
  ) v(tab, con, def)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = r.tab::regclass) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', r.tab, r.con, r.def);
    END IF;
  END LOOP;
END $$;

-- FK sempre indexada. Serve também o JOIN da listagem/edição que resolve o nome da cidade.
CREATE INDEX IF NOT EXISTS idx_mdfe_mun_descarga ON mdfe (municipio_descarga_id);

-- ----------------------------------------------------------------------------
-- 2) mdfe_reboques — veicReboque (XSD: 0..3). Cadastro `veiculos` é a fonte de
--    placa/tara_kg/capacidade_kg/tipo_carroceria/proprietário; o que foi TRANSMITIDO
--    fica no snapshot mdfe.payload_enviado (regra fiscal §4), não aqui.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mdfe_reboques (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    mdfe_id     uuid        NOT NULL REFERENCES mdfe (id) ON DELETE CASCADE,
    veiculo_id  uuid        NOT NULL REFERENCES veiculos (id),
    ordem       smallint    NOT NULL,
    criado_em   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_mdfe_reboques_ordem   CHECK (ordem BETWEEN 1 AND 3),
    CONSTRAINT unq_mdfe_reboques_ordem   UNIQUE (mdfe_id, ordem),
    CONSTRAINT unq_mdfe_reboques_veiculo UNIQUE (mdfe_id, veiculo_id)
);
-- mdfe_id: coberto pelos dois UNIQUE (coluna líder) — "reboques do manifesto X ORDER BY ordem".
-- veiculo_id: precisa de índice próprio (FK + "este veículo está em algum MDF-e?" antes de inativar).
CREATE INDEX IF NOT EXISTS idx_mdfe_reboques_veiculo ON mdfe_reboques (veiculo_id);
COMMENT ON TABLE mdfe_reboques IS 'Reboques (veicReboque) do MDF-e, ate 3, em ordem 1..3. O cavalo continua em mdfe.veiculo_id. Reboque <> cavalo e validado pelo app.';

-- ----------------------------------------------------------------------------
-- 3) config_mdfe — SINGLETON por tenant (padrões da empresa; o manifesto copia ao nascer
--    e o usuário confirma). NULL = não configurado → o app não inventa.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_mdfe (
    id                            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton                     boolean     NOT NULL DEFAULT true,
    seg_resp                      smallint,
    seg_resp_doc                  varchar(14),
    seg_nome                      varchar(30),
    seg_cnpj                      char(14),
    seg_apolice                   varchar(20),
    municipio_descarga_padrao_id  integer     REFERENCES public.cidades (id),
    criado_em                     timestamptz NOT NULL DEFAULT now(),
    atualizado_em                 timestamptz,
    CONSTRAINT chk_config_mdfe_singleton    CHECK (singleton),
    CONSTRAINT chk_config_mdfe_seg_resp     CHECK (seg_resp IS NULL OR seg_resp IN (1, 2)),
    CONSTRAINT chk_config_mdfe_seg_resp_doc CHECK (seg_resp_doc IS NULL OR seg_resp_doc ~ '^([0-9]{11}|[0-9]{14})$'),
    CONSTRAINT chk_config_mdfe_seg_nome     CHECK (seg_nome IS NULL OR btrim(seg_nome) <> ''),
    CONSTRAINT chk_config_mdfe_seg_cnpj     CHECK (seg_cnpj IS NULL OR seg_cnpj ~ '^[0-9]{14}$'),
    CONSTRAINT chk_config_mdfe_seg_apolice  CHECK (seg_apolice IS NULL OR btrim(seg_apolice) <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_mdfe_singleton ON config_mdfe (singleton);
CREATE INDEX IF NOT EXISTS idx_config_mdfe_mun_descarga ON config_mdfe (municipio_descarga_padrao_id);
-- tpCarga padrão (acréscimo da revisão): ADD COLUMN para alcançar também quem já criou a tabela.
ALTER TABLE config_mdfe ADD COLUMN IF NOT EXISTS tipo_carga_padrao varchar(2);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'chk_config_mdfe_tipo_carga_padrao' AND conrelid = 'config_mdfe'::regclass) THEN
    ALTER TABLE config_mdfe ADD CONSTRAINT chk_config_mdfe_tipo_carga_padrao
      CHECK (tipo_carga_padrao IS NULL OR tipo_carga_padrao IN ('01','02','03','04','05','06','07','08','09','10','11','12'));
  END IF;
END $$;
COMMENT ON COLUMN config_mdfe.tipo_carga_padrao IS 'tpCarga padrao do tenant (mesma tabela de mdfe.tipo_carga). NULL = nao configurado.';
INSERT INTO config_mdfe (singleton) SELECT true WHERE NOT EXISTS (SELECT 1 FROM config_mdfe);
COMMENT ON TABLE config_mdfe IS 'Padroes do MDF-e do tenant (seguro da carga e municipio de descarga). Copiados para o manifesto novo; NULL = nao configurado (o app recusa emitir em vez de inventar).';

-- ----------------------------------------------------------------------------
-- Conferência: nenhuma FK sem índice nas tabelas tocadas (esperado: 0 linhas)
-- ----------------------------------------------------------------------------
SELECT c.conrelid::regclass AS tabela, a.attname AS coluna_fk
  FROM pg_constraint c
  JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
 WHERE c.contype = 'f'
   AND c.connamespace = current_schema()::regnamespace
   AND c.conrelid::regclass::text IN ('mdfe','mdfe_reboques','config_mdfe','veiculos')
   AND NOT EXISTS (
     SELECT 1 FROM pg_index i
      WHERE i.indrelid = c.conrelid AND a.attnum = ANY (i.indkey))
 ORDER BY 1, 2;
