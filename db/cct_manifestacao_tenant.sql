-- ============================================================================
-- AduanExp — CCT / Manifestação de Dados de Embarque (MIC/DTA pré-ACD) — TENANT
-- 2026-11-26 · DBA
-- ----------------------------------------------------------------------------
-- POST /cct/api/ext/carga/manifestacao-dados-embarque-pre-acd (XML, perfil TRANSPORT).
-- Levantamento: docs/due/CCT_MANIFESTACAO_2026-11-26.md · XSD: docs/due/oficial-2026-11/cct/
-- Builder: backend/src/modules/mic/cct-manifestacao-xml.ts (nomes dos campos abaixo
-- casam com CctManifestacaoInput).
--
-- Princípio: 1 carreta = 1 MIC = 1 manifestação, ~20/dia → TUDO que é do veículo, da
-- transportadora, do condutor e do corredor vem do CADASTRO; por viagem só entram
-- lacres, frete (USD) e eventual exceção de tipo de volume.
--
-- O QUE ESTE ARQUIVO FAZ (aditivo; nenhum dado existente é alterado):
--   1) veiculos        + chassi, tara_kg, capacidade_tracao_t, proprietario_pais_id, proprietario_endereco
--   2) motoristas      + documento_tipo                  (tipo do doc. em rg_cedula: RG, CI, PAS…)
--   3) transportadoras + tipo_transporte, licenca_internacional(+_vencimento),
--                        autorizacao_ocasional(+_vencimento), apolice_seguro(+_vencimento)
--   4) mic_veiculos    + lacres varchar(15)[]  (até 4 por placa, POR VIAGEM)
--      mic_motoristas  + documento_tipo        (completa o snapshot nome+documento+tipo)
--   5) mic             + tipo_volume_codigo (FK public.tipos_embalagem), frete_usd
--   6) crt             + frete_forma_pagamento, consignado_a_ordem
--   7) config_cct      (singleton: ambiente, trava, padrões)
--   8) transportadora_chaves_portal  (chave de acesso TRANSPORT, cifrada, por transportadora × ambiente)
--   9) mic_manifestacoes_cct         (rastro/idempotência; 1 viva por MIC × ambiente)
--
-- PRÉ-REQUISITO: db/cct_manifestacao_public.sql já aplicado (public.tipos_embalagem, public.cct_rotas).
-- COMO RODAR POR TENANT (testar no softhamdev ANTES de propagar):
--   SET search_path TO "<tenant>", public;
--   \i db/cct_manifestacao_tenant.sql
-- Idempotente: pode rodar N vezes.
-- ============================================================================

-- 0) Guardas: nunca criar objeto de tenant em public; exigir a referência central.
DO $$
BEGIN
  IF current_schema() = 'public' THEN
    RAISE EXCEPTION 'search_path aponta para public — rode: SET search_path TO "<tenant>", public;';
  END IF;
  IF to_regclass('public.tipos_embalagem') IS NULL OR to_regclass('public.cct_rotas') IS NULL THEN
    RAISE EXCEPTION 'Falta a referência central: rode db/cct_manifestacao_public.sql antes.';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1) veiculos — dados do XML que são do VEÍCULO (não da viagem)
--    ⚠ `tara` e `capacidade` existentes têm UNIDADE MISTURADA no dado real
--    (Colorado: 17 / 1700 / 17000; capacidade 40 / 40000). NÃO são reinterpretadas.
--    Colunas novas com a unidade no nome; as antigas viram legado (MDF-e e impressão
--    do MIC ainda leem com heurística) até o backfill aprovado pelo dono.
-- ----------------------------------------------------------------------------
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS chassi                varchar(20);
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS tara_kg               numeric(9,3);
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS capacidade_tracao_t   numeric(3,1);
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS proprietario_pais_id  integer;
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS proprietario_endereco varchar(120);

COMMENT ON COLUMN veiculos.chassi IS 'Chassi (CCT veiculo/chassi, 2-20). Vai no XML o do veiculo trator (cavalo ou truck).';
COMMENT ON COLUMN veiculos.tara_kg IS 'Tara em QUILOS (CCT truck|cavalo|reboque/tara). Substitui a coluna legada `tara` (unidade misturada).';
COMMENT ON COLUMN veiculos.capacidade_tracao_t IS 'Capacidade de tracao em TONELADAS, 1 casa (CCT capacidadeTracao Dec_2v1; MIC campo 13). Substitui a legada `capacidade`.';
COMMENT ON COLUMN veiculos.proprietario_pais_id IS 'Pais do proprietario (public.paises) — CCT proprietario estrangeiro exige codigoPais ISO-2. `proprietario_pais` (texto) fica para impressao.';
COMMENT ON COLUMN veiculos.proprietario_endereco IS 'Endereco do proprietario estrangeiro (CCT proprietario/endereco, 120). idFiscal = proprietario_cpf_cnpj.';

-- ----------------------------------------------------------------------------
-- 2) motoristas — condutor estrangeiro = nome + numeroDocumento + tipoDocumento(≤3)
--    CPF (brasileiro) já existe em `cpf`; o documento estrangeiro já existe em `rg_cedula`.
-- ----------------------------------------------------------------------------
ALTER TABLE motoristas ADD COLUMN IF NOT EXISTS documento_tipo varchar(3);
COMMENT ON COLUMN motoristas.documento_tipo IS 'Tipo do documento guardado em rg_cedula (CCT condutor/tipoDocumento, ate 3 letras; manifestacao real usou RG para cedula paraguaia).';

-- ----------------------------------------------------------------------------
-- 3) transportadoras — bloco <transportador> do XML
--    Nacionalidade NÃO ganha coluna: deriva de cidade_id → public.cidades.pais_id
--    (padrão do cadastro: estrangeira = cidade estrangeira, uf 'EX'; o documento
--    fiscal estrangeiro já mora em `cnpj`, que também guarda CPF de autônomo).
-- ----------------------------------------------------------------------------
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS tipo_transporte                   varchar(10);
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS licenca_internacional             varchar(7);
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS licenca_internacional_vencimento  date;
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS autorizacao_ocasional             varchar(20);
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS autorizacao_ocasional_vencimento  date;
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS apolice_seguro                    varchar(20);
ALTER TABLE transportadoras ADD COLUMN IF NOT EXISTS apolice_vencimento                date;

COMMENT ON COLUMN transportadoras.tipo_transporte IS 'REGULAR | PROPRIO | OCASIONAL — com a nacionalidade (cidade->pais) escolhe a variante do XML (brasileiroRegular ... estrangeiroOcasional).';
COMMENT ON COLUMN transportadoras.licenca_internacional IS 'Licenca ANTT NNNN/NN: licencaTNTI (brasileira) ou licencaComplementarTETI (estrangeira). Aceita 6 digitos sem barra (como o Portal exibe).';
COMMENT ON COLUMN transportadoras.autorizacao_ocasional IS 'autorizacaoOcasional (tipo OCASIONAL), 1-20 alfanum.';
COMMENT ON COLUMN transportadoras.apolice_seguro IS 'numeroApoliceSeguro (opcional no XML, 20).';

-- ----------------------------------------------------------------------------
-- 4) Filhos do MIC (por viagem)
--    ⚠ BACKEND: mic.controller saveChildren faz DELETE + INSERT destes filhos a cada
--    salvar — o INSERT TEM de levar `lacres` e `documento_tipo`, senão são apagados.
-- ----------------------------------------------------------------------------
ALTER TABLE mic_veiculos   ADD COLUMN IF NOT EXISTS lacres         varchar(15)[];
ALTER TABLE mic_motoristas ADD COLUMN IF NOT EXISTS documento_tipo varchar(3);
COMMENT ON COLUMN mic_veiculos.lacres IS 'Lacres desta placa nesta viagem (CCT lacres/lacre, 1-4, [0-9A-Za-z]{1,15}). Cavalo nao leva lacre no XSD; truck e reboque sim.';
COMMENT ON COLUMN mic_motoristas.documento_tipo IS 'Tipo de `documento` (CPF => numeroCpf no XML; outro => nome+numeroDocumento+tipoDocumento).';

-- ----------------------------------------------------------------------------
-- 5) mic — carga do caminhão
--    `mic.frete` (existente) é o frete da VIAGEM em R$ (relatórios; 500,00 na Colorado)
--    e NÃO é o frete do CCT (o Portal mostrou 167,00 USD). Não reinterpretar.
-- ----------------------------------------------------------------------------
ALTER TABLE mic ADD COLUMN IF NOT EXISTS tipo_volume_codigo varchar(2);
ALTER TABLE mic ADD COLUMN IF NOT EXISTS frete_usd          numeric(14,2);
COMMENT ON COLUMN mic.tipo_volume_codigo IS 'public.tipos_embalagem (CCT codigoTiposVolumes). NULL = config_cct.tipo_volume_padrao. `tipo_volumes` (texto) segue para impressao.';
COMMENT ON COLUMN mic.frete_usd IS 'Frete deste caminhao em DOLAR (CCT conhecimento/frete/valor; moeda sempre 220). Diferente de mic.frete (frete da viagem em R$).';

-- ----------------------------------------------------------------------------
-- 6) crt — atributos do CONTRATO de transporte (1 CRT : N MIC)
--    NULL = usar o padrão de config_cct.
-- ----------------------------------------------------------------------------
ALTER TABLE crt ADD COLUMN IF NOT EXISTS frete_forma_pagamento varchar(7);
ALTER TABLE crt ADD COLUMN IF NOT EXISTS consignado_a_ordem    boolean;
COMMENT ON COLUMN crt.frete_forma_pagamento IS 'PREPAID | COLLECT (CCT frete/formaPagamento 1|2). NULL = config_cct.frete_forma_pagamento_padrao.';
COMMENT ON COLUMN crt.consignado_a_ordem IS 'CCT consignatario/indConsignadoAOrdem. NULL = config_cct.consignado_a_ordem_padrao.';

-- ----------------------------------------------------------------------------
-- 1–6) CHECKs e FKs das colunas novas (nomeadas; guardadas por pg_constraint)
-- ----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('veiculos', 'chk_veiculos_chassi',
       $c$CHECK (chassi IS NULL OR char_length(chassi) BETWEEN 2 AND 20)$c$),
    -- < 500 kg é quase certamente tonelada digitada (o erro "17,00" do cadastro atual)
    ('veiculos', 'chk_veiculos_tara_kg',
       $c$CHECK (tara_kg IS NULL OR tara_kg BETWEEN 500 AND 60000)$c$),
    ('veiculos', 'chk_veiculos_capacidade_tracao_t',
       $c$CHECK (capacidade_tracao_t IS NULL OR capacidade_tracao_t > 0)$c$),
    ('veiculos', 'fk_veiculos_proprietario_pais',
       $c$FOREIGN KEY (proprietario_pais_id) REFERENCES public.paises (id)$c$),
    ('motoristas', 'chk_motoristas_documento_tipo',
       $c$CHECK (documento_tipo IS NULL OR documento_tipo ~ '^[A-Z]{1,3}$')$c$),
    ('transportadoras', 'chk_transportadoras_tipo_transporte',
       $c$CHECK (tipo_transporte IS NULL OR tipo_transporte IN ('REGULAR','PROPRIO','OCASIONAL'))$c$),
    ('transportadoras', 'chk_transportadoras_licenca_internacional',
       $c$CHECK (licenca_internacional IS NULL OR licenca_internacional ~ '^[0-9]{4}/?[0-9]{2}$')$c$),
    ('transportadoras', 'chk_transportadoras_autorizacao_ocasional',
       $c$CHECK (autorizacao_ocasional IS NULL OR autorizacao_ocasional ~ '^[0-9A-Za-z]{1,20}$')$c$),
    ('mic_veiculos', 'chk_mic_veiculos_lacres',
       $c$CHECK (lacres IS NULL OR (cardinality(lacres) BETWEEN 1 AND 4
                 AND array_position(lacres, NULL) IS NULL
                 AND array_to_string(lacres, ',') ~ '^[0-9A-Za-z]{1,15}(,[0-9A-Za-z]{1,15}){0,3}$'))$c$),
    ('mic_motoristas', 'chk_mic_motoristas_documento_tipo',
       $c$CHECK (documento_tipo IS NULL OR documento_tipo ~ '^[A-Z]{1,3}$')$c$),
    ('mic', 'fk_mic_tipo_volume',
       $c$FOREIGN KEY (tipo_volume_codigo) REFERENCES public.tipos_embalagem (codigo)$c$),
    ('mic', 'chk_mic_frete_usd',
       $c$CHECK (frete_usd IS NULL OR frete_usd >= 0)$c$),
    ('crt', 'chk_crt_frete_forma_pagamento',
       $c$CHECK (frete_forma_pagamento IS NULL OR frete_forma_pagamento IN ('PREPAID','COLLECT'))$c$)
  ) v(tab, con, def)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = r.tab::regclass) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', r.tab, r.con, r.def);
    END IF;
  END LOOP;
END $$;

-- FK sempre indexada.
CREATE INDEX IF NOT EXISTS idx_veiculos_proprietario_pais_id ON veiculos (proprietario_pais_id);
CREATE INDEX IF NOT EXISTS idx_mic_tipo_volume_codigo        ON mic (tipo_volume_codigo);

-- ----------------------------------------------------------------------------
-- 7) config_cct — SINGLETON por tenant (separado de config_due: NUNCA misturar)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_cct (
    id                            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton                     boolean     NOT NULL DEFAULT true,
    ambiente                      varchar(10) NOT NULL DEFAULT 'validacao',
    manifestacao_habilitada       boolean     NOT NULL DEFAULT false,  -- trava do dono (como registro_habilitado da DU-E)
    tipo_volume_padrao            varchar(2)  REFERENCES public.tipos_embalagem (codigo),
    frete_forma_pagamento_padrao  varchar(7),
    consignado_a_ordem_padrao     boolean,
    criado_em                     timestamptz NOT NULL DEFAULT now(),
    atualizado_em                 timestamptz,
    CONSTRAINT chk_config_cct_singleton CHECK (singleton),
    CONSTRAINT chk_config_cct_ambiente  CHECK (ambiente IN ('validacao','producao')),
    CONSTRAINT chk_config_cct_frete     CHECK (frete_forma_pagamento_padrao IS NULL
                                               OR frete_forma_pagamento_padrao IN ('PREPAID','COLLECT'))
);
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_cct_singleton ON config_cct (singleton);
CREATE INDEX IF NOT EXISTS idx_config_cct_tipo_volume_padrao ON config_cct (tipo_volume_padrao);
INSERT INTO config_cct (singleton) SELECT true WHERE NOT EXISTS (SELECT 1 FROM config_cct);
COMMENT ON TABLE config_cct IS 'Parametros da manifestacao CCT (MIC/DTA pre-ACD) do tenant. Padroes NULL = nao configurado (o app recusa manifestar ate configurar ou o MIC/CRT trazer o valor).';

-- ----------------------------------------------------------------------------
-- 8) transportadora_chaves_portal — chave de acesso do Portal Único, perfil TRANSPORT,
--    do REPRESENTANTE (PF) de cada transportadora. Uma linha por ambiente (o Portal
--    tem cadastro de chaves próprio em validação e em produção).
--    Tabela À PARTE de `transportadoras` porque o CRUD de cadastro faz SELECT * e
--    devolveria o cifrado na API. Regras do segredo = as da DU-E (due-credencial.ts):
--    AES-256-GCM, nunca volta em resposta, nunca em log.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS transportadora_chaves_portal (
    transportadora_id  uuid         NOT NULL REFERENCES transportadoras (id) ON DELETE CASCADE,
    ambiente           varchar(10)  NOT NULL,
    client_id          varchar(200) NOT NULL,
    secret_cifrado     text         NOT NULL,
    cpf_titular        char(11)     NOT NULL,
    expira_em          date         NOT NULL,
    criado_em          timestamptz  NOT NULL DEFAULT now(),
    atualizada_em      timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT pk_transportadora_chaves_portal PRIMARY KEY (transportadora_id, ambiente),
    CONSTRAINT chk_transp_chaves_ambiente CHECK (ambiente IN ('validacao','producao')),
    CONSTRAINT chk_transp_chaves_cpf      CHECK (cpf_titular ~ '^[0-9]{11}$')
);
-- FK transportadora_id coberta pela PK (coluna líder). Alerta de vencimento varre a tabela inteira (poucas linhas).
COMMENT ON TABLE transportadora_chaves_portal IS 'Chave de acesso Portal Unico perfil TRANSPORT (PF do representante) por transportadora x ambiente. secret_cifrado = AES-256-GCM. NUNCA retornar/logar. Nao confundir com config_due.chave_* (IMPEXP).';

-- ----------------------------------------------------------------------------
-- 9) mic_manifestacoes_cct — cada TENTATIVA de manifestação (1 POST = 1 linha).
--    Máquina de estados (espelha a DU-E):
--      ENVIANDO   ─201→ MANIFESTADA
--                 ─400/422→ REJEITADA          (morta; nova tentativa = nova linha)
--                 ─401/403/recusa antes de enviar→ ERRO (morta)
--                 ─timeout/5xx/201 ambíguo→ EM_DUVIDA (viva: NÃO reenviar; resolver com
--                   GET documento-transporte/mic → achou = MANIFESTADA; não achou = ERRO)
--    "viva" = coluna GERADA (definição única). 1 viva por MIC × ambiente (índice único) →
--    o INSERT da linha ENVIANDO é a trava anti dupla-manifestação (corrida = 23505).
--    SNAPSHOT: xml_enviado é gravado no INSERT e é IMUTÁVEL (trigger). MANIFESTADA não
--    volta atrás. Linha viva de PRODUÇÃO não pode ser apagada (nem via DELETE do MIC).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mic_manifestacoes_cct (
    id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    mic_id             uuid        NOT NULL REFERENCES mic (id) ON DELETE CASCADE,
    transportadora_id  uuid        NOT NULL REFERENCES transportadoras (id),
    ambiente           varchar(10) NOT NULL,
    status             varchar(12) NOT NULL DEFAULT 'ENVIANDO',
    viva               boolean     GENERATED ALWAYS AS (status NOT IN ('REJEITADA','ERRO')) STORED,
    cpf_responsavel    char(11)    NOT NULL,   -- titular da chave usada: a manifestação sai em nome dele
    xml_enviado        text        NOT NULL,   -- ★ SNAPSHOT — nunca reescrito
    http_status        smallint,
    resposta           text,                   -- corpo bruto da resposta do POST (XML ou JSON)
    mensagens          jsonb,                  -- erros/avisos do Portal já interpretados
    numero_rut         varchar(20),            -- RUT devolvido pelo Portal (ex.: 26BR955569E)
    situacao_portal    varchar(60),            -- verbatim da consulta (Manifestado para despacho / Manifestado / Concluído)
    json_consulta      jsonb,                  -- última consulta GET documento-transporte/mic
    consultado_em      timestamptz,
    enviado_por        varchar(100),           -- usuário (padrão criado_por do projeto)
    enviado_em         timestamptz NOT NULL DEFAULT now(),
    manifestado_em     timestamptz,
    atualizado_em      timestamptz,
    CONSTRAINT chk_mic_manif_cct_ambiente CHECK (ambiente IN ('validacao','producao')),
    CONSTRAINT chk_mic_manif_cct_status   CHECK (status IN ('ENVIANDO','MANIFESTADA','REJEITADA','ERRO','EM_DUVIDA')),
    CONSTRAINT chk_mic_manif_cct_cpf      CHECK (cpf_responsavel ~ '^[0-9]{11}$'),
    CONSTRAINT chk_mic_manif_cct_manifestada CHECK (status <> 'MANIFESTADA' OR manifestado_em IS NOT NULL)
);
-- Anti dupla-manifestação: 1 viva por MIC em cada ambiente.
CREATE UNIQUE INDEX IF NOT EXISTS unq_mic_manif_cct_viva ON mic_manifestacoes_cct (mic_id, ambiente) WHERE viva;
-- FKs (o parcial acima não serve ao ON DELETE do MIC nem ao histórico com tentativas mortas).
CREATE INDEX IF NOT EXISTS idx_mic_manif_cct_mic_id            ON mic_manifestacoes_cct (mic_id);
CREATE INDEX IF NOT EXISTS idx_mic_manif_cct_transportadora_id ON mic_manifestacoes_cct (transportadora_id);
-- Cron de dúvidas/situação: WHERE status IN ('ENVIANDO','EM_DUVIDA') / status = 'MANIFESTADA'.
CREATE INDEX IF NOT EXISTS idx_mic_manif_cct_status            ON mic_manifestacoes_cct (status);
-- Tela "manifestações do dia" (ORDER BY enviado_em DESC).
CREATE INDEX IF NOT EXISTS idx_mic_manif_cct_enviado_em        ON mic_manifestacoes_cct (enviado_em DESC);

COMMENT ON TABLE mic_manifestacoes_cct IS 'Tentativas de manifestacao CCT (MIC/DTA pre-ACD) por MIC. xml_enviado = snapshot imutavel. viva = status fora de REJEITADA/ERRO.';

-- Guarda do snapshot e da máquina de estados (função do PRÓPRIO tenant, não global).
CREATE OR REPLACE FUNCTION mic_manif_cct_guarda() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.ambiente = 'producao' AND OLD.status IN ('ENVIANDO','EM_DUVIDA','MANIFESTADA') THEN
      RAISE EXCEPTION 'Manifestação CCT % (MIC %) está % em PRODUÇÃO e não pode ser apagada.', OLD.id, OLD.mic_id, OLD.status
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.xml_enviado IS DISTINCT FROM OLD.xml_enviado OR NEW.mic_id <> OLD.mic_id
     OR NEW.ambiente <> OLD.ambiente OR NEW.transportadora_id <> OLD.transportadora_id
     OR NEW.cpf_responsavel <> OLD.cpf_responsavel OR NEW.enviado_em <> OLD.enviado_em THEN
    RAISE EXCEPTION 'Manifestação CCT %: XML enviado, MIC, ambiente, transportadora, responsável e data de envio são imutáveis.', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'MANIFESTADA' AND NEW.status <> 'MANIFESTADA' THEN
    RAISE EXCEPTION 'Manifestação CCT % já está MANIFESTADA no Portal — não volta de estado.', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  -- Revisão adversarial 26/11/2026 (achado 3): ERRO pode ter sido marcado por uma consulta que ainda não
  -- via o MIC no Portal. Se uma consulta POSTERIOR o encontrar, a verdade é o Portal → ERRO → MANIFESTADA.
  -- (O índice unq_mic_manif_cct_viva barra se já houver outra linha viva do mesmo MIC/ambiente.)
  IF OLD.status = 'ERRO' AND NEW.status = 'MANIFESTADA' AND NEW.manifestado_em IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.status IN ('REJEITADA','ERRO') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'Manifestação CCT % está % (morta) — nova tentativa é nova linha.', OLD.id, OLD.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $f$;

DROP TRIGGER IF EXISTS trg_mic_manif_cct_guarda ON mic_manifestacoes_cct;
CREATE TRIGGER trg_mic_manif_cct_guarda
  BEFORE UPDATE OR DELETE ON mic_manifestacoes_cct
  FOR EACH ROW EXECUTE FUNCTION mic_manif_cct_guarda();

-- ============================================================================
-- BACKFILL — NÃO EXECUTAR sem OK do dono (dado REAL nos tenants de produção).
-- Ficam aqui só como proposta; o próprio arquivo não roda nada disto.
--
-- (a) Tara: o cadastro mistura unidades. Só valores em faixa plausível de quilo
--     (1.000–40.000) são candidatos; "17,00" (Colorado) NÃO vira nada — precisa da
--     tara real do documento do veículo (Portal mostrou 7.900 cavalo / 7.040 reboque).
--   -- conferência:
--   -- SELECT tipo, placa, tara, capacidade FROM veiculos WHERE ativo ORDER BY tipo, placa;
--   -- UPDATE veiculos SET tara_kg = tara WHERE tara_kg IS NULL AND tara BETWEEN 1000 AND 40000;
--
-- (b) País do proprietário (texto → FK):
--   -- UPDATE veiculos v SET proprietario_pais_id = p.id FROM public.paises p
--   --  WHERE v.proprietario_pais_id IS NULL
--   --    AND p.codigo_iso = CASE upper(trim(v.proprietario_pais))
--   --          WHEN 'BRASIL' THEN 'BR' WHEN 'PARAGUAI' THEN 'PY' WHEN 'PARAGUAY' THEN 'PY' END;
--
-- (c) Capacidade de tração: mesma heurística do campo 13 do MIC (≥1000 = kg):
--   -- UPDATE veiculos SET capacidade_tracao_t = round(CASE WHEN capacidade >= 1000 THEN capacidade/1000 ELSE capacidade END, 1)
--   --  WHERE capacidade_tracao_t IS NULL AND capacidade > 0
--   --    AND (CASE WHEN capacidade >= 1000 THEN capacidade/1000 ELSE capacidade END) < 100;
--   --  ⚠ cadastro mistura "capacidade de CARGA" com "de TRAÇÃO" — conferir antes.
-- ============================================================================

-- ============================================================================
-- Verificação (DEV):
--   -- FK sem índice no tenant = 0
--   SELECT c.conrelid::regclass, c.conname FROM pg_constraint c
--    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
--      AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid
--                        AND (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey::int2[]);
-- ============================================================================
