-- ============================================================================
-- AduanExp — DU-E Fase 3 (tenant): due / due_itens / due_notas_ref / due_eventos
--            + config_due (singleton) + config_certificado (singleton)
-- ----------------------------------------------------------------------------
-- Blueprint: docs/DUE_BLUEPRINT.md  ·  Spec oficial: docs/due/duex.swagger.json
-- Exemplos XML oficiais: docs/due/exemplos/*.xml
--
-- REGRAS DO PROJETO respeitadas:
--   • schema-per-tenant: TUDO aqui é tabela do tenant; nada global criado.
--   • FK SEMPRE indexada.  • numeric p/ quantidade/dinheiro (NUNCA double).
--   • SNAPSHOT FISCAL IMUTÁVEL: due.xml_enviado / json_retorno / json_consulta
--     são preservados como enviados/recebidos — NUNCA normalizar via JOIN.
--   • Idempotente (IF NOT EXISTS / guards) — testar no softhamdev ANTES de propagar.
--
-- AMARRAÇÃO com o existente:
--   due.processo_id      → processos.id        (o processo é a base da NF-e/DU-E)
--   due.nfe_saida_id     → nfes_saida.id       (NF-e 7501 AUTORIZADA referenciada;
--                                               a chave 44 vive em nfes_saida.chave_acesso)
--   due_itens.item_processo_id → itens_processo.id
--   due_notas_ref.nota_entrada_id → notas_entrada.id (nota do produtor 5501/6501;
--                                               chave em notas_entrada.chave)
--   processos.chave_due (varchar 44, legado)   → passa a receber o Nº da DU-E (14)
--                                               por compatibilidade das telas.
--
-- COMO RODAR POR TENANT:
--   SET search_path TO "softhamdev", public;   -- troque pelo schema de cada tenant
--   \i db/due_fase3_tenant.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) due — cabeçalho da DU-E (1 processo → N tentativas; só 1 "viva" por vez)
--    status: RASCUNHO | REGISTRANDO | REJEITADA | ERRO  (locais)
--            + eventos Siscomex verbatim após registro (REGISTRADA,
--            DESEMBARACADA, AVERBADA_SEM_DIVERGENCIA, CANCELADA_*, ...)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS due (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    processo_id       uuid NOT NULL REFERENCES processos (id) ON DELETE RESTRICT,
    nfe_saida_id      uuid REFERENCES nfes_saida (id),        -- NF-e 7501 AUTORIZADA
    ambiente          varchar(10) NOT NULL DEFAULT 'validacao', -- validacao | producao
    status            varchar(60) NOT NULL DEFAULT 'RASCUNHO',
    numero            varchar(14),               -- 'NNAANNNNNNNNNN' ex.: 19BR0000056196
    ruc               varchar(35),               -- gerado pelo Portal se omitido
    declarante_cnpj   char(14),                  -- CNPJ da trading (Colorado)
    moeda             char(3),                   -- ISO 4217 (CurrencyTypeCode)
    situacao_siscomex integer,                   -- domínio numérico (10,40,70,80...)
    canal             varchar(10),               -- verde/laranja/vermelho (conferência)
    xml_enviado       text,                      -- ★ SNAPSHOT LEGAL — NUNCA tocar
    json_retorno      jsonb,                     -- ★ PucomexReturn do registro (snapshot)
    json_consulta     jsonb,                     -- última consulta completa (DUE)
    motivo_rejeicao   text,                      -- corpo do 422 (parseado)
    data_registro     timestamptz,
    data_desembaraco  timestamptz,
    data_averbacao    timestamptz,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    atualizado_em     timestamptz,
    CONSTRAINT chk_due_ambiente CHECK (ambiente IN ('validacao','producao')),
    CONSTRAINT chk_due_numero   CHECK (numero IS NULL OR numero ~ '^[0-9]{2}[A-Z]{2}[0-9]{10}$')
);

-- Só 1 DU-E "viva" por processo (lição do war game F1 — dupla emissão).
CREATE UNIQUE INDEX IF NOT EXISTS unq_due_processo_viva ON due (processo_id)
    WHERE status NOT IN ('REJEITADA','ERRO',
                         'CANCELADA_PELO_EXPORTADOR','CANCELADA_POR_EXPIRACAO_DE_PRAZO',
                         'CANCELADA_PELA_RFB','CANCELADA_PELA_RFB_A_PEDIDO_DO_EXPORTADOR');
CREATE UNIQUE INDEX IF NOT EXISTS unq_due_numero ON due (numero) WHERE numero IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_due_processo_id  ON due (processo_id);
CREATE INDEX IF NOT EXISTS idx_due_nfe_saida_id ON due (nfe_saida_id);
CREATE INDEX IF NOT EXISTS idx_due_status       ON due (status);
CREATE INDEX IF NOT EXISTS idx_due_ruc          ON due (ruc);
CREATE INDEX IF NOT EXISTS idx_due_criado_em    ON due (criado_em DESC);

COMMENT ON TABLE  due IS 'DU-E (Siscomex Portal Unico). xml_enviado/json_retorno = snapshot fiscal IMUTAVEL.';
COMMENT ON COLUMN due.numero IS 'Numero da DU-E, 14 chars NNAANNNNNNNNNN (ex. 19BR0000056196). nRE da NF-e = so os digitos (12).';
COMMENT ON COLUMN due.ruc IS 'Referencia Unica de Carga, ate 35 chars: <ano 1d><BR><CNPJ-raiz 8d><decada 1d><serial alfanum>. Omitida no registro => Portal gera.';

-- ----------------------------------------------------------------------------
-- 2) due_itens — item da DU-E (GovernmentAgencyGoodsItem).
--    Na variante DeclarationNFe, NCM/qtd vêm da PRÓPRIA NF-e (chave + nItem);
--    aqui guardamos o que ENVIAMOS (valores, peso, enquadramentos, atributos).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS due_itens (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    due_id               uuid NOT NULL REFERENCES due (id) ON DELETE CASCADE,
    sequencia            integer NOT NULL,          -- SequenceNumeric do item DU-E
    item_processo_id     uuid REFERENCES itens_processo (id),
    invoice_line         integer,                   -- nItem da NF-e 7501 (Commodity/InvoiceLine/SequenceNumeric)
    ncm                  char(8),
    descricao_complementar varchar(200),
    valor_local_embarque numeric(15,2),             -- CustomsValueAmount
    valor_condicao_venda numeric(15,2),             -- Commodity/ValueAmount
    peso_liquido         numeric(15,4),             -- GoodsMeasure/NetNetWeightMeasure
    quantidade_estatistica numeric(15,4),           -- Destination/GoodsMeasure/TariffQuantity
    pais_destino_iso     char(2),                   -- Destination/CountryCode (ISO 3166 alfa-2)
    enquadramentos       varchar(5)[],              -- GovernmentProcedure/CurrentCode (ex.: {80000})
    atributos            jsonb,                     -- ProductCharacteristics ATT_* (por NCM, qdo exigido)
    criado_em            timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unq_due_itens_seq UNIQUE (due_id, sequencia)
);
CREATE INDEX IF NOT EXISTS idx_due_itens_due_id           ON due_itens (due_id);
CREATE INDEX IF NOT EXISTS idx_due_itens_item_processo_id ON due_itens (item_processo_id);

-- ----------------------------------------------------------------------------
-- 3) due_notas_ref — notas fiscais na DU-E.
--    tipo EXPORT  = NF-e 7501 da trading  (<Invoice><ID>chave44</ID><TypeCode>388)
--    tipo REMESSA = nota fim específico do produtor 5501/6501
--                   (<ReferencedInvoice> TypeCode REM + Submitter=CNPJ produtor;
--                    e por item: <ReferencedInvoiceLine> item_nota + quantidade)
--    A linha REMESSA nível-item carrega due_item_id + item_nota + quantidade;
--    a linha nível-nota (cabeçalho) tem due_item_id NULL.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS due_notas_ref (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    due_id             uuid NOT NULL REFERENCES due (id) ON DELETE CASCADE,
    due_item_id        uuid REFERENCES due_itens (id) ON DELETE CASCADE, -- NULL = nível-nota
    tipo               varchar(8) NOT NULL,        -- EXPORT | REMESSA
    chave              varchar(44) NOT NULL,       -- chave NF-e (44) ou NFF (~35)
    emitente_documento varchar(14),                -- Submitter (CNPJ/CPF do produtor) — REMESSA
    item_nota          integer,                    -- ReferencedInvoiceLine/SequenceNumeric — REMESSA item
    quantidade         numeric(15,4),              -- TariffQuantity consumida — REMESSA item
    nota_entrada_id    uuid REFERENCES notas_entrada (id),  -- amarração c/ estoque (REMESSA)
    criado_em          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_due_notas_ref_tipo CHECK (tipo IN ('EXPORT','REMESSA'))
);
CREATE INDEX IF NOT EXISTS idx_due_notas_ref_due_id       ON due_notas_ref (due_id);
CREATE INDEX IF NOT EXISTS idx_due_notas_ref_due_item_id  ON due_notas_ref (due_item_id);
CREATE INDEX IF NOT EXISTS idx_due_notas_ref_nota_entrada ON due_notas_ref (nota_entrada_id);
CREATE INDEX IF NOT EXISTS idx_due_notas_ref_chave        ON due_notas_ref (chave);

-- ----------------------------------------------------------------------------
-- 4) due_eventos — histórico (EventoDoHistoricoDTO / webhook duex-historico).
--    UNIQUE (due_id, evento, data_evento) torna consulta+webhook idempotentes.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS due_eventos (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    due_id       uuid NOT NULL REFERENCES due (id) ON DELETE CASCADE,
    evento       varchar(150) NOT NULL,      -- ex.: REGISTRADA, AVERBADA_SEM_DIVERGENCIA
    motivo       varchar(150),
    detalhes     varchar(400),
    informacoes_adicionais text,
    responsavel  varchar(100),
    data_evento  timestamptz NOT NULL,
    origem       varchar(10) NOT NULL DEFAULT 'CONSULTA',  -- CONSULTA | WEBHOOK | SISTEMA
    payload      jsonb,                      -- corpo bruto recebido (auditoria)
    criado_em    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_due_eventos_origem CHECK (origem IN ('CONSULTA','WEBHOOK','SISTEMA')),
    CONSTRAINT unq_due_eventos UNIQUE (due_id, evento, data_evento)
);
CREATE INDEX IF NOT EXISTS idx_due_eventos_due_id ON due_eventos (due_id);

-- ----------------------------------------------------------------------------
-- 5) config_due — SINGLETON por tenant: parâmetros operacionais do declarante.
--    Códigos de URF/recinto (tabelas TABX do Portal) são POR EMPRESA/corredor.
--    registro_habilitado = trava da decisão do dono (tensão produção): enquanto
--    false, o endpoint /registrar recusa transmitir (mesmo em validação).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_due (
    id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton                boolean NOT NULL DEFAULT true,
    ambiente                 varchar(10) NOT NULL DEFAULT 'validacao',  -- validacao | producao
    registro_habilitado      boolean NOT NULL DEFAULT false,
    role_type                varchar(12) NOT NULL DEFAULT 'IMPEXP',     -- header de auth
    urf_despacho             char(7),        -- DeclarationOffice/ID (ex.: 0717700)
    recinto_despacho         varchar(7),     -- DeclarationOffice/Warehouse/ID
    tipo_recinto_despacho    varchar(3) NOT NULL DEFAULT '281', -- 281 alfandegado | 22 não-dom | 19 domiciliar
    urf_embarque             char(7),        -- ExitOffice/ID
    recinto_embarque         varchar(7),     -- ExitOffice/Warehouse/ID
    tipo_recinto_embarque    varchar(3) NOT NULL DEFAULT '281',
    forma_exportacao         varchar(5) NOT NULL DEFAULT '1001', -- AdditionalInformation CUS ("por conta própria")
    via_transporte_especial  varchar(5),     -- AdditionalInformation TRA (ex.: 4001)
    criado_em                timestamptz NOT NULL DEFAULT now(),
    atualizado_em            timestamptz,
    CONSTRAINT chk_config_due_ambiente CHECK (ambiente IN ('validacao','producao'))
);
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_due_singleton
    ON config_due ((singleton)) WHERE singleton = true;
INSERT INTO config_due (singleton) SELECT true WHERE NOT EXISTS (SELECT 1 FROM config_due);

-- ----------------------------------------------------------------------------
-- 6) config_certificado — SINGLETON por tenant: PFX e-CNPJ LOCAL p/ o mTLS.
--    (Hoje o PFX vai só à ACBr — a DU-E é integração DIRETA e exige o PFX aqui.)
--    senha_cifrada = AES-256-GCM com chave do servidor (env CERT_SECRET_KEY);
--    formato "ivBase64:tagBase64:cipherBase64". O PFX em si já é protegido pela
--    senha; a coluna bytea evita base64 inflado. NUNCA logar/retornar em API.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config_certificado (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton      boolean NOT NULL DEFAULT true,
    cnpj           char(14),
    pfx            bytea,                    -- arquivo .pfx (A1) do tenant
    senha_cifrada  text,                     -- AES-256-GCM (env CERT_SECRET_KEY)
    validade_ate   date,                     -- extraída do cert no upload (aviso de expiração)
    enviado_acbr_em timestamptz,             -- espelha config_emitente.certificado_enviado_em
    criado_em      timestamptz NOT NULL DEFAULT now(),
    atualizado_em  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_certificado_singleton
    ON config_certificado ((singleton)) WHERE singleton = true;

-- ============================================================================
-- FIM (tenant). Validar no DEV (softhamdev):
--   • unq_due_processo_viva barra 2ª DU-E ativa no mesmo processo;
--   • chk_due_numero barra número fora de NNAANNNNNNNNNN;
--   • due_eventos rejeita evento duplicado (due_id, evento, data_evento);
--   • singletons de config_due/config_certificado barram 2ª linha;
--   • FKs todas indexadas (rodar auditoria FK-sem-índice = 0).
-- ============================================================================
