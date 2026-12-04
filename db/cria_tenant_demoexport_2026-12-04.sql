-- =============================================================================
-- AduanExp — Criação estrutural do tenant `demoexport`
--   EMPRESA DE DEMONSTRAÇÃO (fictícia): EXPORTADORA ALVORADA DO SUL LTDA
--   CNPJ 97.200.417/0001-30 — só para o vídeo de venda (telas reais, dados fictícios).
-- Gerado por DBA em 2026-12-04. Autorização do dono nesta data: "pode fazer o 1 e o 2"
--   (1 = criar a empresa de demonstração; 2 = preenchê-la com dados fictícios).
--
-- MÉTODO: pg_dump 16 --schema-only --schema=softhamdev --no-owner --no-privileges
--   (softhamdev = molde de tenant novo), token de schema `softhamdev` -> `demoexport`
--   (whole-word; conferido: as 1509 ocorrências eram TODAS nome de schema, nenhuma em
--   texto de COMMENT ou corpo de função). Referências a public.* PRESERVADAS (FKs para
--   tipos_documento_fiscal/corredores/cidades/... e opclass public.gin_trgm_ops) —
--   nenhum objeto global é criado no tenant. Meta-comandos do psql (\restrict/\unrestrict) removidos.
--
-- CONTEÚDO: SOMENTE ESTRUTURA — 74 tabelas, 3 views, 13 sequences (START 1),
--   218 índices, 4 função(ões), 7 trigger(s). ZERO dados.
--   Seeds/config: db/seed_tenant_demoexport_2026-12-04.sql (passo seguinte).
--
-- Diferença INTENCIONAL vs colorado (produção): config_emitente.exige_doc_importador
--   (db/exige_doc_importador_2026-11-03.sql: "aplicar SOMENTE em softhamdev (molde p/
--   tenants novos) e aquidaban"; o código lê a coluna de forma defensiva).
--
-- IDEMPOTÊNCIA: guarda no topo — se o schema demoexport já tiver tabelas, ABORTA sem
--   tocar em nada (o script é de criação única; rodar numa transação = atômico).
--
-- COMO RODAR (PRIMÁRIO :12998, banco mastersexport):
--   via psql:  BEGIN; \i db/cria_tenant_demoexport_2026-12-04.sql  COMMIT;
--   via node:  client.query('BEGIN'); client.query(sql); client.query('COMMIT')
-- =============================================================================

DO $guard$
BEGIN
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'demoexport') THEN
    RAISE EXCEPTION 'schema demoexport ja tem tabelas -- criacao ja feita, nada a fazer';
  END IF;
END $guard$;

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.11
-- Dumped by pg_dump version 16.11

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: demoexport; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS demoexport;


--
-- Name: atualizar_timestamp(); Type: FUNCTION; Schema: demoexport; Owner: -
--

CREATE FUNCTION demoexport.atualizar_timestamp() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.atualizado_em = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


--
-- Name: due_nfes_deriva_viva(); Type: FUNCTION; Schema: demoexport; Owner: -
--

CREATE FUNCTION demoexport.due_nfes_deriva_viva() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE v boolean; a varchar(10);
BEGIN
  EXECUTE format('SELECT viva, ambiente FROM %I.due WHERE id = $1 FOR SHARE', TG_TABLE_SCHEMA)
     INTO v, a USING NEW.due_id;
  -- due inexistente → valores neutros só para não estourar NOT NULL (23502) antes da FK:
  -- a FK due_id rejeita a linha com o erro certo (23503) no fim do comando; nada persiste.
  NEW.viva     := COALESCE(v, false);
  NEW.ambiente := COALESCE(a, 'validacao');
  RETURN NEW;
END $_$;


--
-- Name: FUNCTION due_nfes_deriva_viva(); Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON FUNCTION demoexport.due_nfes_deriva_viva() IS 'Trigger: deriva due_nfes.viva/ambiente de due.viva/ambiente com FOR SHARE (serializa contra mudança de status/ambiente). Schema via TG_TABLE_SCHEMA.';


--
-- Name: due_propaga_viva(); Type: FUNCTION; Schema: demoexport; Owner: -
--

CREATE FUNCTION demoexport.due_propaga_viva() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
BEGIN
  -- Reviver (REJEITADA → REGISTRANDO) ou mudar de ambiente com a NF-e já em outra DU-E
  -- viva DO MESMO ambiente estoura 23505 em unq_due_nfes_nfe_viva AQUI → o UPDATE do
  -- status/ambiente inteiro é desfeito.
  EXECUTE format('UPDATE %I.due_nfes SET viva = $1, ambiente = $2
                   WHERE due_id = $3 AND (viva IS DISTINCT FROM $1 OR ambiente IS DISTINCT FROM $2)',
                 TG_TABLE_SCHEMA) USING NEW.viva, NEW.ambiente, NEW.id;
  RETURN NULL;
END $_$;


--
-- Name: FUNCTION due_propaga_viva(); Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON FUNCTION demoexport.due_propaga_viva() IS 'Trigger: propaga due.viva/ambiente para due_nfes quando o status muda de vivo↔morto ou o ambiente muda. Schema via TG_TABLE_SCHEMA.';


--
-- Name: mic_manif_cct_guarda(); Type: FUNCTION; Schema: demoexport; Owner: -
--

CREATE FUNCTION demoexport.mic_manif_cct_guarda() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: chaveamento_processos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.chaveamento_processos (
    chaveamento_id uuid NOT NULL,
    processo_id uuid NOT NULL
);


--
-- Name: TABLE chaveamento_processos; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.chaveamento_processos IS 'Processos (NF-es de exportação) do lote. UNIQUE(processo_id): um processo só entra em um chaveamento.';


--
-- Name: chaveamentos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.chaveamentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero integer NOT NULL,
    observacao text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE chaveamentos; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.chaveamentos IS 'Lote de NF-es de exportação chaveadas — prova de fim específico apresentada à SEFAZ.';


--
-- Name: COLUMN chaveamentos.numero; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.chaveamentos.numero IS 'Sequencial de controle interno. Não aparece na planilha entregue.';


--
-- Name: clientes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.clientes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo character varying(20) DEFAULT 'IMPORTADOR'::character varying NOT NULL,
    documento character varying(30) NOT NULL,
    razao_social character varying(150) NOT NULL,
    pais_id integer,
    moeda_padrao_id integer,
    incoterm_padrao_id integer,
    endereco character varying(200),
    cidade character varying(100),
    uf character varying(20),
    email character varying(150),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    numero character varying(10),
    bairro character varying(80),
    cep character varying(20),
    observacoes character varying(255)
);


--
-- Name: clientes_locais; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.clientes_locais (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cpf_cnpj character varying(18),
    inscricao_estadual character varying(14),
    nome character varying(120) NOT NULL,
    nome_fantasia character varying(60),
    cidade_id integer,
    uf character(2),
    email character varying(120),
    telefone character varying(25),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    tipo character(1) DEFAULT 'J'::bpchar,
    endereco character varying(120),
    numero character varying(10),
    bairro character varying(60),
    cep character varying(10),
    celular character varying(25),
    percentual_acrescimo numeric(6,2) DEFAULT 0,
    observacoes character varying(255)
);


--
-- Name: config_cct; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_cct (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    ambiente character varying(10) DEFAULT 'validacao'::character varying NOT NULL,
    manifestacao_habilitada boolean DEFAULT false NOT NULL,
    tipo_volume_padrao character varying(2),
    frete_forma_pagamento_padrao character varying(7),
    consignado_a_ordem_padrao boolean,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    CONSTRAINT chk_config_cct_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_config_cct_frete CHECK (((frete_forma_pagamento_padrao IS NULL) OR ((frete_forma_pagamento_padrao)::text = ANY ((ARRAY['PREPAID'::character varying, 'COLLECT'::character varying])::text[])))),
    CONSTRAINT chk_config_cct_singleton CHECK (singleton)
);


--
-- Name: TABLE config_cct; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.config_cct IS 'Parametros da manifestacao CCT (MIC/DTA pre-ACD) do tenant. Padroes NULL = nao configurado (o app recusa manifestar ate configurar ou o MIC/CRT trazer o valor).';


--
-- Name: config_certificado; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_certificado (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    cnpj character(14),
    pfx bytea,
    senha_cifrada text,
    validade_ate date,
    enviado_acbr_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: config_due; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_due (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    ambiente character varying(10) DEFAULT 'validacao'::character varying NOT NULL,
    registro_habilitado boolean DEFAULT false NOT NULL,
    role_type character varying(12) DEFAULT 'IMPEXP'::character varying NOT NULL,
    urf_despacho character(7),
    recinto_despacho character varying(7),
    tipo_recinto_despacho character varying(3) DEFAULT '281'::character varying NOT NULL,
    urf_embarque character(7),
    recinto_embarque character varying(7),
    tipo_recinto_embarque character varying(3) DEFAULT '281'::character varying NOT NULL,
    forma_exportacao character varying(5) DEFAULT '1001'::character varying NOT NULL,
    via_transporte_especial character varying(5),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    chave_client_id character varying(200),
    chave_secret_cifrado text,
    chave_cpf_titular character varying(14),
    chave_expira_em date,
    chave_atualizada_em timestamp with time zone,
    chave_val_client_id character varying(200),
    chave_val_secret_cifrado text,
    chave_val_cpf_titular character varying(14),
    chave_val_expira_em date,
    chave_val_atualizada_em timestamp with time zone,
    conciliacao_modo text DEFAULT 'DESLIGADA'::text NOT NULL,
    CONSTRAINT chk_config_due_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_config_due_chave_par CHECK (((chave_client_id IS NULL) = (chave_secret_cifrado IS NULL))),
    CONSTRAINT chk_config_due_chave_val_par CHECK (((chave_val_client_id IS NULL) = (chave_val_secret_cifrado IS NULL))),
    CONSTRAINT chk_config_due_conciliacao_modo CHECK ((conciliacao_modo = ANY (ARRAY['DESLIGADA'::text, 'ENSAIO'::text, 'AUTOMATICA'::text])))
);


--
-- Name: COLUMN config_due.chave_client_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_client_id IS 'PRODUÇÃO: Client-Id da chave de acesso do Portal Único (perfil IMPEXP). Cadastro de chaves é separado por ambiente (validação em chave_val_*). Não é segredo, mas a UI deve exibir apenas mascarado. Par obrigatório com chave_secret_cifrado (chk_config_due_chave_par).';


--
-- Name: COLUMN config_due.chave_secret_cifrado; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_secret_cifrado IS 'PRODUÇÃO: Client-Secret da chave de acesso, CIFRADO pela aplicação (AES-256-GCM, "ivBase64:tagBase64:cipherBase64"). NUNCA em claro, NUNCA logar, NUNCA retornar em API (nem cifrado).';


--
-- Name: COLUMN config_due.chave_cpf_titular; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_cpf_titular IS 'PRODUÇÃO: CPF (só dígitos) do responsável legal pessoa física dono da chave de acesso de produção — a DU-E é registrada em nome dele.';


--
-- Name: COLUMN config_due.chave_expira_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_expira_em IS 'PRODUÇÃO: validade da chave de acesso, informada pelo usuário (definida pelo Portal Único na geração). Base para aviso de expiração.';


--
-- Name: COLUMN config_due.chave_atualizada_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_atualizada_em IS 'PRODUÇÃO: momento da última gravação/troca da chave de acesso (Client-Id/Secret) pela aplicação.';


--
-- Name: COLUMN config_due.chave_val_client_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_val_client_id IS 'VALIDAÇÃO (homologação do Portal Único): Client-Id da chave de acesso (perfil IMPEXP). Cadastro de chaves é separado por ambiente. Não é segredo, mas a UI deve exibir apenas mascarado. Par obrigatório com chave_val_secret_cifrado (chk_config_due_chave_val_par).';


--
-- Name: COLUMN config_due.chave_val_secret_cifrado; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_val_secret_cifrado IS 'VALIDAÇÃO: Client-Secret da chave de acesso, CIFRADO pela aplicação (AES-256-GCM, "ivBase64:tagBase64:cipherBase64"). NUNCA em claro, NUNCA logar, NUNCA retornar em API (nem cifrado).';


--
-- Name: COLUMN config_due.chave_val_cpf_titular; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_val_cpf_titular IS 'VALIDAÇÃO: CPF (só dígitos) do responsável legal pessoa física dono da chave de acesso de validação.';


--
-- Name: COLUMN config_due.chave_val_expira_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_val_expira_em IS 'VALIDAÇÃO: validade da chave de acesso, informada pelo usuário (definida pelo Portal Único na geração). Base para aviso de expiração.';


--
-- Name: COLUMN config_due.chave_val_atualizada_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_due.chave_val_atualizada_em IS 'VALIDAÇÃO: momento da última gravação/troca da chave de acesso (Client-Id/Secret) pela aplicação.';


--
-- Name: config_email; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_email (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    smtp_host character varying(255),
    smtp_porta integer DEFAULT 587 NOT NULL,
    smtp_usuario character varying(255),
    smtp_senha character varying(255),
    smtp_remetente character varying(255),
    smtp_remetente_nome character varying(255),
    smtp_tls boolean DEFAULT false NOT NULL,
    smtp_ssl boolean DEFAULT false NOT NULL,
    email_copia character varying(255),
    imap_host character varying(255),
    imap_porta integer DEFAULT 993 NOT NULL,
    imap_ssl boolean DEFAULT true NOT NULL,
    central_ativo boolean DEFAULT false NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: config_emitente; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_emitente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    razao_social character varying(120) NOT NULL,
    nome_fantasia character varying(120),
    cnpj character varying(18),
    inscricao_estadual character varying(14),
    crt smallint,
    email character varying(120),
    telefone character varying(25),
    telefone2 character varying(25),
    endereco character varying(120),
    numero character varying(10),
    complemento character varying(60),
    bairro character varying(60),
    cidade_id integer,
    municipio_ibge character(7),
    uf character(2),
    cep character varying(10),
    ambiente smallint DEFAULT 2 NOT NULL,
    rntrc character varying(10),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    certificado_enviado_em timestamp with time zone,
    certificado_validade date,
    logotipo_enviado_em timestamp with time zone,
    dist_ultimo_nsu bigint DEFAULT 0 NOT NULL,
    dist_max_nsu bigint DEFAULT 0 NOT NULL,
    dist_ultimo_nsu_em timestamp with time zone,
    cod_aant character varying(20),
    alfandega_origem character varying(120),
    alfandega_destino character varying(120),
    limite_peso_liquido_kg numeric(12,3),
    producao_liberada boolean DEFAULT false NOT NULL,
    producao_liberada_em timestamp with time zone,
    producao_liberada_por text,
    logotipo text,
    margem_padrao_percentual numeric(7,2) DEFAULT 0 NOT NULL,
    exige_doc_importador boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_config_emitente_ambiente CHECK ((ambiente = ANY (ARRAY[1, 2]))),
    CONSTRAINT chk_config_emitente_crt CHECK (((crt IS NULL) OR (crt = ANY (ARRAY[1, 2, 3])))),
    CONSTRAINT chk_config_emitente_dist_nsu CHECK (((dist_ultimo_nsu >= 0) AND (dist_max_nsu >= 0))),
    CONSTRAINT chk_config_emitente_margem_padrao CHECK (((margem_padrao_percentual >= (0)::numeric) AND (margem_padrao_percentual <= (1000)::numeric)))
);


--
-- Name: COLUMN config_emitente.logotipo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_emitente.logotipo IS 'Data URL do logotipo do emitente, usada pelo DANFE próprio. Enviada também à ACBr no upload.';


--
-- Name: COLUMN config_emitente.margem_padrao_percentual; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_emitente.margem_padrao_percentual IS 'Percentual de acrescimo sugerido ao importar nota de compra. Editavel por nota.';


--
-- Name: COLUMN config_emitente.exige_doc_importador; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_emitente.exige_doc_importador IS 'false = a NF-e de exportação pode sair com idEstrangeiro VAZIO quando o importador não tem documento (prática do legado da Rio Aquidaban: 8.687 notas assim; SEFAZ aceita — provado em homologação, cStat 100)';


--
-- Name: config_mdfe; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_mdfe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    seg_resp smallint,
    seg_resp_doc character varying(14),
    seg_nome character varying(30),
    seg_cnpj character(14),
    seg_apolice character varying(20),
    municipio_descarga_padrao_id integer,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    tipo_carga_padrao character varying(2),
    CONSTRAINT chk_config_mdfe_seg_apolice CHECK (((seg_apolice IS NULL) OR (btrim((seg_apolice)::text) <> ''::text))),
    CONSTRAINT chk_config_mdfe_seg_cnpj CHECK (((seg_cnpj IS NULL) OR (seg_cnpj ~ '^[0-9]{14}$'::text))),
    CONSTRAINT chk_config_mdfe_seg_nome CHECK (((seg_nome IS NULL) OR (btrim((seg_nome)::text) <> ''::text))),
    CONSTRAINT chk_config_mdfe_seg_resp CHECK (((seg_resp IS NULL) OR (seg_resp = ANY (ARRAY[1, 2])))),
    CONSTRAINT chk_config_mdfe_seg_resp_doc CHECK (((seg_resp_doc IS NULL) OR ((seg_resp_doc)::text ~ '^([0-9]{11}|[0-9]{14})$'::text))),
    CONSTRAINT chk_config_mdfe_singleton CHECK (singleton),
    CONSTRAINT chk_config_mdfe_tipo_carga_padrao CHECK (((tipo_carga_padrao IS NULL) OR ((tipo_carga_padrao)::text = ANY ((ARRAY['01'::character varying, '02'::character varying, '03'::character varying, '04'::character varying, '05'::character varying, '06'::character varying, '07'::character varying, '08'::character varying, '09'::character varying, '10'::character varying, '11'::character varying, '12'::character varying])::text[]))))
);


--
-- Name: TABLE config_mdfe; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.config_mdfe IS 'Padroes do MDF-e do tenant (seguro da carga e municipio de descarga). Copiados para o manifesto novo; NULL = nao configurado (o app recusa emitir em vez de inventar).';


--
-- Name: COLUMN config_mdfe.tipo_carga_padrao; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.config_mdfe.tipo_carga_padrao IS 'tpCarga padrao do tenant (mesma tabela de mdfe.tipo_carga). NULL = nao configurado.';


--
-- Name: config_nfe; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.config_nfe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    cfop_export_padrao character varying(4),
    cst_icms_padrao character varying(2),
    csosn_padrao character varying(3),
    cst_pis_padrao character varying(2),
    cst_cofins_padrao character varying(2),
    cst_ipi_padrao character varying(2),
    origem_padrao character(1),
    informacoes_complementares text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    ibscbs_cst character varying(3),
    ibscbs_cclasstrib character varying(6),
    ibscbs_cst_devolucao character varying(3),
    ibscbs_cclasstrib_devolucao character varying(6),
    CONSTRAINT chk_config_nfe_cfop CHECK (((cfop_export_padrao IS NULL) OR ((cfop_export_padrao)::text ~ '^[0-9]{4}$'::text))),
    CONSTRAINT chk_config_nfe_origem CHECK (((origem_padrao IS NULL) OR (origem_padrao ~ '^[0-8]$'::text)))
);


--
-- Name: consumo_entrada; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.consumo_entrada (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    origem character varying(8) NOT NULL,
    nota_entrada_item_id uuid NOT NULL,
    item_processo_id uuid,
    item_venda_local_id uuid,
    quantidade numeric(15,4) NOT NULL,
    registro_exportacao character varying(20),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_consumo_origem CHECK (((((origem)::text = 'EXPORT'::text) AND (item_processo_id IS NOT NULL) AND (item_venda_local_id IS NULL)) OR (((origem)::text = 'INTERNO'::text) AND (item_venda_local_id IS NOT NULL) AND (item_processo_id IS NULL)))),
    CONSTRAINT chk_consumo_qtd_pos CHECK ((quantidade > (0)::numeric))
);


--
-- Name: crt; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.crt (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero character varying(15) NOT NULL,
    data date,
    prazo_entrega date,
    memorando_id uuid,
    cliente_id uuid,
    transportadora_id uuid,
    local_emissao character varying(40),
    local_responsabilidade character varying(40),
    local_entrega character varying(40),
    cidade_emissao_id integer,
    cidade_transportador_id integer,
    cidade_entrega_id integer,
    quantidade character varying(200),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    peso_cubado numeric(15,3),
    moeda_id integer,
    valor numeric(15,2),
    valor_declarado numeric(15,2),
    valor_frete numeric(15,2),
    remetente text,
    destinatario text,
    consignatario text,
    notificar text,
    transportador text,
    documentos_anexos text,
    fatura_comercial character varying(30),
    registro_exportacao character varying(40),
    due character varying(40),
    observacoes text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    frete_forma_pagamento character varying(7),
    consignado_a_ordem boolean,
    CONSTRAINT chk_crt_frete_forma_pagamento CHECK (((frete_forma_pagamento IS NULL) OR ((frete_forma_pagamento)::text = ANY ((ARRAY['PREPAID'::character varying, 'COLLECT'::character varying])::text[]))))
);


--
-- Name: COLUMN crt.frete_forma_pagamento; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.crt.frete_forma_pagamento IS 'PREPAID | COLLECT (CCT frete/formaPagamento 1|2). NULL = config_cct.frete_forma_pagamento_padrao.';


--
-- Name: COLUMN crt.consignado_a_ordem; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.crt.consignado_a_ordem IS 'CCT consignatario/indConsignadoAOrdem. NULL = config_cct.consignado_a_ordem_padrao.';


--
-- Name: despesas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.despesas (
    desp_id integer NOT NULL,
    desp_vendedor integer NOT NULL,
    desp_data date NOT NULL,
    desp_categoria character varying(30) NOT NULL,
    desp_valor numeric(12,2) NOT NULL,
    desp_descricao text,
    desp_km integer,
    desp_comprovante character varying(255),
    desp_criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: despesas_desp_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.despesas_desp_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: despesas_desp_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.despesas_desp_id_seq OWNED BY demoexport.despesas.desp_id;


--
-- Name: documentos_emitente; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.documentos_emitente (
    tipo_documento_codigo character varying(16) NOT NULL,
    habilitado boolean DEFAULT false NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: due; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    processo_id uuid,
    nfe_saida_id uuid,
    ambiente character varying(10) DEFAULT 'validacao'::character varying NOT NULL,
    status character varying(60) DEFAULT 'RASCUNHO'::character varying NOT NULL,
    numero character varying(14),
    ruc character varying(35),
    declarante_cnpj character(14),
    moeda character(3),
    situacao_siscomex integer,
    canal character varying(10),
    xml_enviado text,
    json_retorno jsonb,
    json_consulta jsonb,
    motivo_rejeicao text,
    data_registro timestamp with time zone,
    data_desembaraco timestamp with time zone,
    data_averbacao timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    crt_id uuid,
    viva boolean GENERATED ALWAYS AS (((status)::text <> ALL (ARRAY['REJEITADA'::text, 'ERRO'::text, 'CANCELADA_PELO_EXPORTADOR'::text, 'CANCELADA_POR_EXPIRACAO_DE_PRAZO'::text, 'CANCELADA_PELA_RFB'::text, 'CANCELADA_PELA_RFB_A_PEDIDO_DO_EXPORTADOR'::text]))) STORED NOT NULL,
    CONSTRAINT chk_due_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_due_numero CHECK (((numero IS NULL) OR ((numero)::text ~ '^[0-9]{2}[A-Z]{2}[0-9]{10}$'::text)))
);


--
-- Name: TABLE due; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.due IS 'DU-E (Siscomex Portal Unico). xml_enviado/json_retorno = snapshot fiscal IMUTAVEL.';


--
-- Name: COLUMN due.processo_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.processo_id IS 'LEGADO (modelo 1 DU-E = 1 processo). NULL nas DU-E novas — processos vêm de due_nfes.processo_id. Remover na FASE 2 de db/due_por_crt_2026-11-24.sql.';


--
-- Name: COLUMN due.nfe_saida_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.nfe_saida_id IS 'LEGADO (modelo 1 DU-E = 1 NF-e). NULL nas DU-E novas — NF-es vêm de due_nfes. Remover na FASE 2 de db/due_por_crt_2026-11-24.sql.';


--
-- Name: COLUMN due.ambiente; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.ambiente IS 'Portal Único em que a DU-E vive (validacao|producao). Sistemas SEPARADOS: a unicidade de NF-e/processo vivo é por ambiente. Pode mudar (informarRegistroDue) — o trigger propaga para due_nfes.ambiente.';


--
-- Name: COLUMN due.numero; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.numero IS 'Numero da DU-E, 14 chars NNAANNNNNNNNNN (ex. 19BR0000056196). nRE da NF-e = so os digitos (12).';


--
-- Name: COLUMN due.ruc; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.ruc IS 'Referencia Unica de Carga, ate 35 chars: <ano 1d><BR><CNPJ-raiz 8d><decada 1d><serial alfanum>. Omitida no registro => Portal gera.';


--
-- Name: COLUMN due.crt_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.crt_id IS 'CRT que originou a DU-E (modelo 1 DU-E = 1 CRT = N NF-e). Opcional: corredor fluvial não tem CRT e o legado pode não ter. A âncora fiscal é due_nfes.';


--
-- Name: COLUMN due.viva; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due.viva IS 'GERADA: status fora de REJEITADA/ERRO/CANCELADA_*. Definição única de "DU-E viva" — usar no app em vez de lista de status. Espelhada em due_nfes.viva por trigger.';


--
-- Name: due_atributos_ncm; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_atributos_ncm (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ncm character(8) NOT NULL,
    codigo character varying(20) NOT NULL,
    valor character varying(100) NOT NULL,
    descricao character varying(200),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    CONSTRAINT due_atributos_ncm_codigo_ck CHECK (((codigo)::text ~ '^ATT_[0-9]+$'::text)),
    CONSTRAINT due_atributos_ncm_ncm_ck CHECK ((ncm ~ '^[0-9]{8}$'::text)),
    CONSTRAINT due_atributos_ncm_valor_ck CHECK (((btrim((valor)::text) <> ''::text) AND ((valor)::text = btrim((valor)::text))))
);


--
-- Name: TABLE due_atributos_ncm; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.due_atributos_ncm IS 'Atributos de NCM exigidos pela DU-E (ProductCharacteristics, códigos ATT_*), configurados POR EMPRESA: o valor depende do produto do tenant. Copiados para due_itens.atributos ao montar a DU-E. Multivalorado = várias linhas com o mesmo (ncm, codigo).';


--
-- Name: COLUMN due_atributos_ncm.ncm; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.ncm IS 'NCM de 8 dígitos, sem pontuação (mesmo formato de due_itens.ncm).';


--
-- Name: COLUMN due_atributos_ncm.codigo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.codigo IS 'Código do atributo no catálogo da RFB/Portal Único, ex.: ATT_1090.';


--
-- Name: COLUMN due_atributos_ncm.valor; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.valor IS 'Valor do domínio do atributo, ex.: 99 (DEMAIS). Sem espaços nas pontas.';


--
-- Name: COLUMN due_atributos_ncm.descricao; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.descricao IS 'Texto de apoio para a tela (ex.: Destaque - DEMAIS); não é transmitido.';


--
-- Name: COLUMN due_atributos_ncm.ativo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.ativo IS 'false = não aplicar na próxima DU-E (preserva o histórico da configuração).';


--
-- Name: COLUMN due_atributos_ncm.atualizado_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_atributos_ncm.atualizado_em IS 'Gravado pelo app no UPDATE; NULL = nunca alterado.';


--
-- Name: due_conciliacao; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_conciliacao (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    origem text NOT NULL,
    usuario text,
    lote text,
    modo text NOT NULL,
    nfe_saida_id uuid,
    fatura_agregada_id uuid,
    due_id uuid,
    numero_portal text,
    ambiente text DEFAULT 'producao'::text NOT NULL,
    chaves_portal jsonb,
    chaves_locais jsonb,
    json_portal jsonb,
    consultado_em timestamp with time zone,
    resultado text NOT NULL,
    tipo_adocao text,
    adotada_em timestamp with time zone,
    numero_due_anterior jsonb,
    estado_anterior_due jsonb,
    pessoa_hash text,
    bloqueado_ate timestamp with time zone,
    chamadas integer DEFAULT 0 NOT NULL,
    erro text,
    CONSTRAINT chk_due_conciliacao_adotada CHECK (((resultado <> 'ADOTADA'::text) OR ((tipo_adocao IS NOT NULL) AND (adotada_em IS NOT NULL)))),
    CONSTRAINT chk_due_conciliacao_ambiente CHECK ((ambiente = 'producao'::text)),
    CONSTRAINT chk_due_conciliacao_limite CHECK (((resultado <> 'LIMITE'::text) OR ((pessoa_hash IS NOT NULL) AND (bloqueado_ate IS NOT NULL)))),
    CONSTRAINT chk_due_conciliacao_modo CHECK ((modo = ANY (ARRAY['POR_NOTA'::text, 'POR_NUMERO'::text]))),
    CONSTRAINT chk_due_conciliacao_origem CHECK ((origem = ANY (ARRAY['BOTAO'::text, 'ROTINA'::text, 'BACKFILL'::text]))),
    CONSTRAINT chk_due_conciliacao_resultado CHECK ((resultado = ANY (ARRAY['PROPOSTA'::text, 'ADOTADA'::text, 'JA_ADOTADA'::text, 'NAO_ENCONTRADA'::text, 'DIVERGENTE'::text, 'CANCELADA'::text, 'VARIAS'::text, 'CONFLITO_NUMERO'::text, 'CONFLITO_INDICE'::text, 'CONFLITO_NFE'::text, 'RASCUNHO_PARCIAL'::text, 'NUMERO_JA_LOCAL'::text, 'NAO_RECONHECIDA'::text, 'ERRO_PORTAL'::text, 'LIMITE'::text, 'SEM_CREDENCIAL'::text, 'REVERTIDA'::text, 'EXPIRADA'::text]))),
    CONSTRAINT chk_due_conciliacao_tipo CHECK (((tipo_adocao IS NULL) OR (tipo_adocao = ANY (ARRAY['NOVA'::text, 'RASCUNHO'::text]))))
);


--
-- Name: due_eventos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    due_id uuid NOT NULL,
    evento character varying(150) NOT NULL,
    motivo character varying(150),
    detalhes character varying(400),
    informacoes_adicionais text,
    responsavel character varying(100),
    data_evento timestamp with time zone NOT NULL,
    origem character varying(10) DEFAULT 'CONSULTA'::character varying NOT NULL,
    payload jsonb,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_due_eventos_origem CHECK (((origem)::text = ANY ((ARRAY['CONSULTA'::character varying, 'WEBHOOK'::character varying, 'SISTEMA'::character varying])::text[])))
);


--
-- Name: due_itens; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    due_id uuid NOT NULL,
    sequencia integer NOT NULL,
    item_processo_id uuid,
    invoice_line integer,
    ncm character(8),
    descricao_complementar character varying(200),
    valor_local_embarque numeric(15,2),
    valor_condicao_venda numeric(15,2),
    peso_liquido numeric(15,4),
    quantidade_estatistica numeric(15,4),
    pais_destino_iso character(2),
    enquadramentos character varying(5)[],
    atributos jsonb,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    nfe_saida_id uuid
);


--
-- Name: COLUMN due_itens.nfe_saida_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_itens.nfe_saida_id IS 'NF-e de origem do item (agrupa em GoodsShipment). FK composta (due_id, nfe_saida_id) → due_nfes: só NF-e da mesma DU-E. invoice_line = nItem DESTA nota.';


--
-- Name: due_lpco; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_lpco (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    due_id uuid NOT NULL,
    ncm character(8) NOT NULL,
    numero character varying(11) NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: due_nfes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_nfes (
    due_id uuid NOT NULL,
    nfe_saida_id uuid NOT NULL,
    processo_id uuid NOT NULL,
    viva boolean NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    ambiente character varying(10) NOT NULL,
    CONSTRAINT chk_due_nfes_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[])))
);


--
-- Name: TABLE due_nfes; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.due_nfes IS 'NF-e 7501 que instruem a DU-E (1 linha = 1 GoodsShipment). unq_due_nfes_nfe_viva: 1 NF-e em no máximo 1 DU-E viva POR AMBIENTE (IN 1.702 art.15 §3º, DUEX-ER0148; validação e produção são sistemas separados).';


--
-- Name: COLUMN due_nfes.processo_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_nfes.processo_id IS 'Redundante com nfes_saida.processo_id de propósito (índice único não atravessa tabelas). Consistência garantida pela FK composta fk_due_nfes_nfe_processo.';


--
-- Name: COLUMN due_nfes.viva; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_nfes.viva IS 'ESPELHO de due.viva, mantido por trg_due_nfes_viva/trg_due_propaga_viva. Valor gravado pelo app é IGNORADO. Reconciliação: ver fim de db/due_por_crt_2026-11-24.sql.';


--
-- Name: COLUMN due_nfes.ambiente; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.due_nfes.ambiente IS 'ESPELHO de due.ambiente, mantido por trg_due_nfes_viva/trg_due_propaga_viva (valor gravado pelo app é IGNORADO). Existe só para os índices únicos de vivacidade serem por ambiente.';


--
-- Name: due_notas_ref; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.due_notas_ref (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    due_id uuid NOT NULL,
    due_item_id uuid,
    tipo character varying(8) NOT NULL,
    chave character varying(44) NOT NULL,
    emitente_documento character varying(14),
    item_nota integer,
    quantidade numeric(15,4),
    nota_entrada_id uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_due_notas_ref_tipo CHECK (((tipo)::text = ANY ((ARRAY['EXPORT'::character varying, 'REMESSA'::character varying])::text[])))
);


--
-- Name: emails_enviados; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.emails_enviados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nfe_saida_id uuid,
    destinatario character varying(255) NOT NULL,
    cc character varying(255),
    assunto character varying(500),
    corpo text,
    anexos jsonb,
    message_id character varying(255),
    status character varying(20) DEFAULT 'ENVIADO'::character varying NOT NULL,
    erro text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: envios_contador; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.envios_contador (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    data_de date NOT NULL,
    data_ate date NOT NULL,
    qtd_notas integer DEFAULT 0 NOT NULL,
    nome_arquivo character varying(255),
    destinatario character varying(255) NOT NULL,
    cc character varying(255),
    assunto character varying(500),
    corpo text,
    message_id character varying(255),
    status character varying(20) DEFAULT 'ENVIADO'::character varying NOT NULL,
    erro text,
    enviado_por uuid,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    qtd_mdfes integer DEFAULT 0 NOT NULL,
    destino_tipo text DEFAULT 'CONTADOR'::text NOT NULL,
    fornecedor_id uuid,
    CONSTRAINT chk_envios_contador_periodo CHECK ((data_ate >= data_de)),
    CONSTRAINT envios_contador_destino_tipo_chk CHECK ((destino_tipo = ANY (ARRAY['CONTADOR'::text, 'FORNECEDOR'::text])))
);


--
-- Name: COLUMN envios_contador.qtd_mdfes; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.envios_contador.qtd_mdfes IS 'Cache de exibicao: quantos MDF-e foram no zip. Reconferivel por COUNT(*) em envios_contador_mdfes. Envios anteriores a 27/11/2026 = 0 (nao levavam MDF-e).';


--
-- Name: envios_contador_mdfes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.envios_contador_mdfes (
    envio_id uuid NOT NULL,
    mdfe_id uuid NOT NULL
);


--
-- Name: TABLE envios_contador_mdfes; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.envios_contador_mdfes IS 'Quais MDF-e entraram em cada envio ao contador (espelho de envios_contador_nfes). So FK -- numero/chave/status vem de mdfe por JOIN.';


--
-- Name: envios_contador_nfes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.envios_contador_nfes (
    envio_id uuid NOT NULL,
    nfe_saida_id uuid NOT NULL
);


--
-- Name: faturas_agregadas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.faturas_agregadas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero character varying(30) NOT NULL,
    data date,
    moeda_id integer,
    valor_total numeric(15,2),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    destinatario_id uuid,
    volumes_total integer,
    quantidade_total numeric(15,3),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    marcas character varying(120),
    especies character varying(120),
    observacoes text,
    ativo boolean DEFAULT true NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    condicao_pagamento character varying(60)
);


--
-- Name: COLUMN faturas_agregadas.numero; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.faturas_agregadas.numero IS 'Numero sequencial PROPRIO por ano, formato "NN/AAAA" (ex.: 21/2026). NAO e a base AANT.';


--
-- Name: COLUMN faturas_agregadas.valor_total; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.faturas_agregadas.valor_total IS 'Total materializado (snapshot do impresso). Reconciliacao a partir dos processos agrupados e responsabilidade do app na (re)geracao.';


--
-- Name: COLUMN faturas_agregadas.condicao_pagamento; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.faturas_agregadas.condicao_pagamento IS 'Condição de pagamento impressa na fatura comercial (texto livre curto, ex.: AL CONTADO, A PLAZO - 30 DIAS); NULL = não informada.';


--
-- Name: fin_baixas_pagar; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_baixas_pagar (
    id integer NOT NULL,
    id_parcela integer NOT NULL,
    tipo character varying(8) DEFAULT 'BAIXA'::character varying NOT NULL,
    data date NOT NULL,
    valor_pago numeric(15,2) DEFAULT 0 NOT NULL,
    juros numeric(15,2) DEFAULT 0 NOT NULL,
    desconto numeric(15,2) DEFAULT 0 NOT NULL,
    valor_com_imposto numeric(14,2) DEFAULT 0 NOT NULL,
    valor_sem_imposto numeric(14,2) DEFAULT 0 NOT NULL,
    id_conta_caixa integer,
    id_lancamento_caixa integer,
    estorno_de integer,
    observacoes text,
    created_by integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT fin_baixas_pagar_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['BAIXA'::character varying, 'ESTORNO'::character varying])::text[])))
);


--
-- Name: fin_baixas_pagar_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_baixas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_baixas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_baixas_pagar_id_seq OWNED BY demoexport.fin_baixas_pagar.id;


--
-- Name: fin_baixas_receber; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_baixas_receber (
    id integer NOT NULL,
    id_parcela integer NOT NULL,
    tipo character varying(8) DEFAULT 'BAIXA'::character varying NOT NULL,
    data date NOT NULL,
    valor_recebido numeric(15,2) DEFAULT 0 NOT NULL,
    juros numeric(15,2) DEFAULT 0 NOT NULL,
    desconto numeric(15,2) DEFAULT 0 NOT NULL,
    valor_com_imposto numeric(14,2) DEFAULT 0 NOT NULL,
    valor_sem_imposto numeric(14,2) DEFAULT 0 NOT NULL,
    id_conta_caixa integer,
    id_lancamento_caixa integer,
    estorno_de integer,
    observacoes text,
    created_by integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT fin_baixas_receber_tipo_check CHECK (((tipo)::text = ANY ((ARRAY['BAIXA'::character varying, 'ESTORNO'::character varying])::text[])))
);


--
-- Name: fin_baixas_receber_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_baixas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_baixas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_baixas_receber_id_seq OWNED BY demoexport.fin_baixas_receber.id;


--
-- Name: fin_centro_custo; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_centro_custo (
    id integer NOT NULL,
    codigo character varying(20),
    descricao character varying(100) NOT NULL,
    ativo boolean DEFAULT true,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: fin_centro_custo_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_centro_custo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_centro_custo_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_centro_custo_id_seq OWNED BY demoexport.fin_centro_custo.id;


--
-- Name: fin_clientes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_clientes (
    id integer NOT NULL,
    tipo_pessoa character(1) NOT NULL,
    cpf_cnpj character varying(18),
    nome_razao character varying(200) NOT NULL,
    nome_fantasia character varying(200),
    endereco character varying(200),
    numero character varying(20),
    complemento character varying(100),
    bairro character varying(100),
    cidade character varying(100),
    uf character(2),
    cep character varying(10),
    telefone character varying(20),
    celular character varying(20),
    email character varying(100),
    observacoes text,
    ativo boolean DEFAULT true,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_clientes_tipo_pessoa_check CHECK ((tipo_pessoa = ANY (ARRAY['F'::bpchar, 'J'::bpchar])))
);


--
-- Name: fin_clientes_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_clientes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_clientes_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_clientes_id_seq OWNED BY demoexport.fin_clientes.id;


--
-- Name: fin_contas_pagar; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_contas_pagar (
    id integer NOT NULL,
    descricao character varying(200) NOT NULL,
    id_fornecedor integer,
    numero_documento character varying(50),
    valor_total numeric(15,2) NOT NULL,
    valor_pago numeric(15,2) DEFAULT 0,
    data_emissao date NOT NULL,
    data_vencimento date NOT NULL,
    data_pagamento date,
    status character varying(20) DEFAULT 'ABERTO'::character varying,
    observacoes text,
    id_plano_contas integer,
    id_centro_custo integer,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    criado_por character varying(100),
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_contas_pagar_status_check CHECK (((status)::text = ANY ((ARRAY['ABERTO'::character varying, 'PAGO'::character varying, 'VENCIDO'::character varying, 'CANCELADO'::character varying])::text[]))),
    CONSTRAINT fin_contas_pagar_valor_total_check CHECK ((valor_total >= (0)::numeric))
);


--
-- Name: fin_contas_pagar_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_contas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_contas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_contas_pagar_id_seq OWNED BY demoexport.fin_contas_pagar.id;


--
-- Name: fin_contas_receber; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_contas_receber (
    id integer NOT NULL,
    descricao character varying(200) NOT NULL,
    id_cliente integer,
    numero_documento character varying(50),
    valor_total numeric(15,2) NOT NULL,
    valor_recebido numeric(15,2) DEFAULT 0,
    data_emissao date NOT NULL,
    data_vencimento date NOT NULL,
    data_recebimento date,
    status character varying(20) DEFAULT 'ABERTO'::character varying,
    observacoes text,
    id_plano_contas integer,
    id_centro_custo integer,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    criado_por character varying(100),
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_contas_receber_status_check CHECK (((status)::text = ANY ((ARRAY['ABERTO'::character varying, 'RECEBIDO'::character varying, 'VENCIDO'::character varying, 'CANCELADO'::character varying])::text[]))),
    CONSTRAINT fin_contas_receber_valor_total_check CHECK ((valor_total >= (0)::numeric))
);


--
-- Name: fin_contas_receber_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_contas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_contas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_contas_receber_id_seq OWNED BY demoexport.fin_contas_receber.id;


--
-- Name: fin_fornecedores; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_fornecedores (
    id integer NOT NULL,
    tipo_pessoa character(1) NOT NULL,
    cpf_cnpj character varying(18),
    nome_razao character varying(200) NOT NULL,
    nome_fantasia character varying(200),
    endereco character varying(200),
    numero character varying(20),
    complemento character varying(100),
    bairro character varying(100),
    cidade character varying(100),
    uf character(2),
    cep character varying(10),
    telefone character varying(20),
    celular character varying(20),
    email character varying(100),
    observacoes text,
    ativo boolean DEFAULT true,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_fornecedores_tipo_pessoa_check CHECK ((tipo_pessoa = ANY (ARRAY['F'::bpchar, 'J'::bpchar])))
);


--
-- Name: fin_fornecedores_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_fornecedores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_fornecedores_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_fornecedores_id_seq OWNED BY demoexport.fin_fornecedores.id;


--
-- Name: fin_parcelas_pagar; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_parcelas_pagar (
    id integer NOT NULL,
    id_conta_pagar integer NOT NULL,
    numero_parcela integer NOT NULL,
    valor numeric(15,2) NOT NULL,
    data_vencimento date NOT NULL,
    data_pagamento date,
    valor_pago numeric(15,2),
    juros numeric(15,2) DEFAULT 0,
    desconto numeric(15,2) DEFAULT 0,
    status character varying(20) DEFAULT 'ABERTO'::character varying,
    observacoes text,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    valor_com_imposto numeric(14,2) DEFAULT 0,
    valor_sem_imposto numeric(14,2) DEFAULT 0,
    CONSTRAINT fin_parcelas_pagar_status_check CHECK (((status)::text = ANY ((ARRAY['ABERTO'::character varying, 'PAGO'::character varying, 'VENCIDO'::character varying, 'CANCELADO'::character varying])::text[])))
);


--
-- Name: fin_parcelas_pagar_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_parcelas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_parcelas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_parcelas_pagar_id_seq OWNED BY demoexport.fin_parcelas_pagar.id;


--
-- Name: fin_parcelas_receber; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_parcelas_receber (
    id integer NOT NULL,
    id_conta_receber integer NOT NULL,
    numero_parcela integer NOT NULL,
    valor numeric(15,2) NOT NULL,
    data_vencimento date NOT NULL,
    data_recebimento date,
    valor_recebido numeric(15,2),
    juros numeric(15,2) DEFAULT 0,
    desconto numeric(15,2) DEFAULT 0,
    status character varying(20) DEFAULT 'ABERTO'::character varying,
    observacoes text,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_parcelas_receber_status_check CHECK (((status)::text = ANY ((ARRAY['ABERTO'::character varying, 'RECEBIDO'::character varying, 'VENCIDO'::character varying, 'CANCELADO'::character varying])::text[])))
);


--
-- Name: fin_parcelas_receber_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_parcelas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_parcelas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_parcelas_receber_id_seq OWNED BY demoexport.fin_parcelas_receber.id;


--
-- Name: fin_plano_contas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fin_plano_contas (
    id integer NOT NULL,
    codigo character varying(20) NOT NULL,
    descricao character varying(200) NOT NULL,
    tipo character(1) NOT NULL,
    nivel integer NOT NULL,
    id_pai integer,
    ativo boolean DEFAULT true,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fin_plano_contas_nivel_check CHECK (((nivel >= 1) AND (nivel <= 3))),
    CONSTRAINT fin_plano_contas_tipo_check CHECK ((tipo = ANY (ARRAY['R'::bpchar, 'D'::bpchar])))
);


--
-- Name: fin_plano_contas_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.fin_plano_contas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_plano_contas_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.fin_plano_contas_id_seq OWNED BY demoexport.fin_plano_contas.id;


--
-- Name: fornecedores; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.fornecedores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cnpj character varying(18),
    inscricao_estadual character varying(14),
    nome character varying(120) NOT NULL,
    nome_fantasia character varying(120),
    cidade_id integer,
    uf character(2),
    email character varying(120),
    telefone character varying(25),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    tipo character(1) DEFAULT 'J'::bpchar,
    endereco character varying(120),
    bairro character varying(60),
    cep character varying(10),
    telefone2 character varying(25),
    observacoes character varying(255),
    numero character varying(10),
    marca_padrao character varying(60)
);


--
-- Name: COLUMN fornecedores.marca_padrao; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.fornecedores.marca_padrao IS 'Marca padrão do fornecedor, usada como sugestão quando o item não traz marca (ex.: Saint-Gobain -> QUARTZOLIT).';


--
-- Name: itens_processo; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.itens_processo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    processo_id uuid NOT NULL,
    produto_id uuid,
    sequencia integer NOT NULL,
    codigo_fabrica character varying(20) NOT NULL,
    descricao character varying(120),
    ncm character(8),
    quantidade numeric(15,4) NOT NULL,
    unidade character varying(6),
    valor_unitario numeric(15,6) NOT NULL,
    valor_total numeric(15,2) NOT NULL,
    registro_exportacao character varying(20),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    unidade_tributaria character varying(6),
    quantidade_trib numeric(15,4),
    preco_unitario_trib numeric(15,6),
    numero_lote character varying(50),
    sequencia_xml integer,
    quantidade_trib_original numeric(15,4),
    trib_ajustada_em timestamp with time zone,
    trib_ajustada_por character varying(120),
    trib_ajuste_motivo text,
    validade_lote date
);


--
-- Name: COLUMN itens_processo.unidade_tributaria; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.unidade_tributaria IS 'Unidade tributavel (NF-e uTrib). Geralmente = unidade comercial.';


--
-- Name: COLUMN itens_processo.quantidade_trib; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.quantidade_trib IS 'Quantidade tributavel (NF-e qTrib). Geralmente = quantidade comercial.';


--
-- Name: COLUMN itens_processo.preco_unitario_trib; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.preco_unitario_trib IS 'Preco unitario tributavel (NF-e vUnTrib). Geralmente = valor_unitario comercial.';


--
-- Name: COLUMN itens_processo.numero_lote; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.numero_lote IS 'Numero do lote do produto (opcional, espelha a tela da v1).';


--
-- Name: COLUMN itens_processo.sequencia_xml; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.sequencia_xml IS 'nº do item no XML da nota de entrada (<det nItem>); distinto de `sequencia` (ordem do item no processo / nItem de saída). Usado no mapa entrada↔saída.';


--
-- Name: COLUMN itens_processo.quantidade_trib_original; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.quantidade_trib_original IS 'Quantidade tributável do item ANTES da 1ª correção manual feita diretamente neste processo (herdada da propagação/rateio a partir da nota de entrada, ou de vínculo anterior). Preenchida via COALESCE na primeira correção; NULL = quantidade_trib deste processo nunca foi corrigida manualmente (segue o valor propagado pela nota).';


--
-- Name: COLUMN itens_processo.trib_ajustada_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.trib_ajustada_em IS 'Timestamp da correção manual de quantidade_trib feita neste processo especificamente (independente de outros processos que consomem o mesmo item de entrada).';


--
-- Name: COLUMN itens_processo.trib_ajustada_por; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.trib_ajustada_por IS 'Usuário que corrigiu quantidade_trib neste processo.';


--
-- Name: COLUMN itens_processo.trib_ajuste_motivo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.trib_ajuste_motivo IS 'Motivo da correção manual — por que ESTE processo tem qTrib diferente do rateio automático da nota.';


--
-- Name: COLUMN itens_processo.validade_lote; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.itens_processo.validade_lote IS 'Validade do lote do item, impressa na Fatura Comercial e na Fatura com Pallets por processo (legado PED_VALIDADELOTE); NULL = não informada.';


--
-- Name: livro_caixa_contas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.livro_caixa_contas (
    id integer NOT NULL,
    conta_nome character varying(100) NOT NULL,
    conta_tipo character varying(20) DEFAULT 'caixa'::character varying NOT NULL,
    saldo_inicial numeric(14,2) DEFAULT 0 NOT NULL,
    data_saldo_inicial date DEFAULT CURRENT_DATE NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp without time zone DEFAULT now()
);


--
-- Name: livro_caixa_contas_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.livro_caixa_contas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: livro_caixa_contas_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.livro_caixa_contas_id_seq OWNED BY demoexport.livro_caixa_contas.id;


--
-- Name: livro_caixa_lancamentos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.livro_caixa_lancamentos (
    id integer NOT NULL,
    conta_id integer NOT NULL,
    data date NOT NULL,
    historico text NOT NULL,
    tipo character(1) NOT NULL,
    valor numeric(14,2) NOT NULL,
    id_plano_contas integer,
    id_centro_custo integer,
    documento character varying(60),
    origem character(2) DEFAULT 'MA'::bpchar NOT NULL,
    id_parcela_origem integer,
    id_transferencia integer,
    criado_em timestamp without time zone DEFAULT now(),
    CONSTRAINT livro_caixa_lancamentos_tipo_check CHECK ((tipo = ANY (ARRAY['C'::bpchar, 'D'::bpchar]))),
    CONSTRAINT livro_caixa_lancamentos_valor_check CHECK ((valor > (0)::numeric))
);


--
-- Name: livro_caixa_lancamentos_id_seq; Type: SEQUENCE; Schema: demoexport; Owner: -
--

CREATE SEQUENCE demoexport.livro_caixa_lancamentos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: livro_caixa_lancamentos_id_seq; Type: SEQUENCE OWNED BY; Schema: demoexport; Owner: -
--

ALTER SEQUENCE demoexport.livro_caixa_lancamentos_id_seq OWNED BY demoexport.livro_caixa_lancamentos.id;


--
-- Name: mdfe; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mdfe (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    serie integer DEFAULT 1 NOT NULL,
    numero integer NOT NULL,
    chave character varying(44),
    ambiente character varying(12) DEFAULT 'homologacao'::character varying NOT NULL,
    status character varying(14) DEFAULT 'RASCUNHO'::character varying NOT NULL,
    tipo_emitente smallint DEFAULT 2 NOT NULL,
    uf_inicio character(2) NOT NULL,
    uf_fim character(2) NOT NULL,
    municipio_carga_id integer,
    municipio_carga_nome character varying(80),
    transportadora_id uuid,
    veiculo_id uuid,
    rntrc character varying(12),
    produto_predominante character varying(120),
    valor_carga numeric(15,2) DEFAULT 0 NOT NULL,
    peso_carga numeric(15,4) DEFAULT 0 NOT NULL,
    unidade_peso smallint DEFAULT 1 NOT NULL,
    data_emissao timestamp with time zone,
    data_inicio_viagem timestamp with time zone,
    protocolo character varying(20),
    codigo_status integer,
    motivo_rejeicao text,
    payload_enviado jsonb,
    resposta jsonb,
    xml text,
    encerrado_em timestamp with time zone,
    encerrado_municipio_id integer,
    observacoes text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    municipio_descarga_id integer,
    seg_resp smallint,
    seg_resp_doc character varying(14),
    seg_nome character varying(30),
    seg_cnpj character(14),
    seg_apolice character varying(20),
    seg_averbacoes text[],
    contratante_nome character varying(60),
    contratante_doc character varying(14),
    ciot character varying(12),
    ciot_doc character varying(14),
    tipo_carga character varying(2),
    ncm_predominante character varying(8),
    cep_carrega character varying(8),
    cep_descarrega character varying(8),
    CONSTRAINT chk_mdfe_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['homologacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_mdfe_cep_carrega CHECK (((cep_carrega IS NULL) OR ((cep_carrega)::text ~ '^[0-9]{8}$'::text))),
    CONSTRAINT chk_mdfe_cep_descarrega CHECK (((cep_descarrega IS NULL) OR ((cep_descarrega)::text ~ '^[0-9]{8}$'::text))),
    CONSTRAINT chk_mdfe_ciot CHECK (((ciot IS NULL) OR ((ciot)::text ~ '^[0-9]{12}$'::text))),
    CONSTRAINT chk_mdfe_ciot_doc CHECK (((ciot_doc IS NULL) OR ((ciot_doc)::text ~ '^([0-9]{11}|[0-9]{14})$'::text))),
    CONSTRAINT chk_mdfe_contratante_doc CHECK (((contratante_doc IS NULL) OR ((contratante_doc)::text ~ '^([0-9]{11}|[0-9]{14})$'::text))),
    CONSTRAINT chk_mdfe_contratante_nome CHECK (((contratante_nome IS NULL) OR (char_length(btrim((contratante_nome)::text)) >= 2))),
    CONSTRAINT chk_mdfe_ncm_predominante CHECK (((ncm_predominante IS NULL) OR ((ncm_predominante)::text ~ '^[0-9]{2,8}$'::text))),
    CONSTRAINT chk_mdfe_numero CHECK ((numero >= 1)),
    CONSTRAINT chk_mdfe_seg_apolice CHECK (((seg_apolice IS NULL) OR (btrim((seg_apolice)::text) <> ''::text))),
    CONSTRAINT chk_mdfe_seg_averbacoes CHECK (((seg_averbacoes IS NULL) OR ((cardinality(seg_averbacoes) >= 1) AND (array_position(seg_averbacoes, NULL::text) IS NULL) AND (array_to_string(seg_averbacoes, chr(31)) ~ '^[^\x1F\s](?:[^\x1F]{0,38}[^\x1F\s])?(?:\x1F[^\x1F\s](?:[^\x1F]{0,38}[^\x1F\s])?)*$'::text)))),
    CONSTRAINT chk_mdfe_seg_cnpj CHECK (((seg_cnpj IS NULL) OR (seg_cnpj ~ '^[0-9]{14}$'::text))),
    CONSTRAINT chk_mdfe_seg_nome CHECK (((seg_nome IS NULL) OR (btrim((seg_nome)::text) <> ''::text))),
    CONSTRAINT chk_mdfe_seg_resp CHECK (((seg_resp IS NULL) OR (seg_resp = ANY (ARRAY[1, 2])))),
    CONSTRAINT chk_mdfe_seg_resp_doc CHECK (((seg_resp_doc IS NULL) OR ((seg_resp_doc)::text ~ '^([0-9]{11}|[0-9]{14})$'::text))),
    CONSTRAINT chk_mdfe_status CHECK (((status)::text = ANY ((ARRAY['RASCUNHO'::character varying, 'PROCESSANDO'::character varying, 'AUTORIZADO'::character varying, 'REJEITADO'::character varying, 'CANCELADO'::character varying, 'ENCERRADO'::character varying])::text[]))),
    CONSTRAINT chk_mdfe_tipo_carga CHECK (((tipo_carga IS NULL) OR ((tipo_carga)::text = ANY ((ARRAY['01'::character varying, '02'::character varying, '03'::character varying, '04'::character varying, '05'::character varying, '06'::character varying, '07'::character varying, '08'::character varying, '09'::character varying, '10'::character varying, '11'::character varying, '12'::character varying])::text[])))),
    CONSTRAINT chk_mdfe_tipo_emitente CHECK ((tipo_emitente = ANY (ARRAY[1, 2]))),
    CONSTRAINT chk_mdfe_unid_peso CHECK ((unidade_peso = ANY (ARRAY[1, 2])))
);


--
-- Name: COLUMN mdfe.municipio_descarga_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.municipio_descarga_id IS 'Municipio de descarregamento padrao do manifesto (infMunDescarga). Documento sem municipio proprio herda este. NULL = app recusa emitir (nunca copiar o de carga).';


--
-- Name: COLUMN mdfe.seg_resp; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_resp IS 'infSeg/infResp/respSeg: 1 = emitente do MDF-e, 2 = contratante do servico de transporte.';


--
-- Name: COLUMN mdfe.seg_resp_doc; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_resp_doc IS 'CPF (11) ou CNPJ (14) do responsavel pelo seguro, so digitos. Obrigatorio no XML quando seg_resp = 2.';


--
-- Name: COLUMN mdfe.seg_nome; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_nome IS 'infSeg/infSeg/xSeg — nome da seguradora (XSD <= 30).';


--
-- Name: COLUMN mdfe.seg_cnpj; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_cnpj IS 'infSeg/infSeg/CNPJ — CNPJ da seguradora, so digitos.';


--
-- Name: COLUMN mdfe.seg_apolice; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_apolice IS 'infSeg/nApol — numero da apolice (XSD 1..20).';


--
-- Name: COLUMN mdfe.seg_averbacoes; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.seg_averbacoes IS 'infSeg/nAver — numeros de averbacao (cada um 1..40, sem vazios). NULL = sem averbacao.';


--
-- Name: COLUMN mdfe.contratante_nome; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.contratante_nome IS 'infANTT/infContratante/xNome (2..60). Exigido p/ prestador (tpEmit = 1); nunca preencher com o proprio emitente.';


--
-- Name: COLUMN mdfe.contratante_doc; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.contratante_doc IS 'infANTT/infContratante CPF (11) ou CNPJ (14), so digitos.';


--
-- Name: COLUMN mdfe.ciot; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.ciot IS 'infANTT/infCIOT/CIOT — 12 digitos.';


--
-- Name: COLUMN mdfe.ciot_doc; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.ciot_doc IS 'infANTT/infCIOT CPF (11) ou CNPJ (14) do responsavel pela geracao do CIOT, so digitos.';


--
-- Name: COLUMN mdfe.tipo_carga; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.tipo_carga IS 'prodPred/tpCarga: 01 Granel solido, 02 Granel liquido, 03 Frigorificada, 04 Conteinerizada, 05 Carga geral, 06 Neogranel, 07..11 Perigosa (granel solido, granel liquido, frigorificada, conteinerizada, carga geral), 12 Granel pressurizada (Res. ANTT 5.849/2019). NULL = config_mdfe.tipo_carga_padrao.';


--
-- Name: COLUMN mdfe.ncm_predominante; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.ncm_predominante IS 'prodPred/NCM do produto predominante (2 a 8 digitos).';


--
-- Name: COLUMN mdfe.cep_carrega; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.cep_carrega IS 'prodPred/infLotacao/infLocalCarrega/CEP (8 digitos). So vai no XML quando o MDF-e tem 1 documento.';


--
-- Name: COLUMN mdfe.cep_descarrega; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe.cep_descarrega IS 'prodPred/infLotacao/infLocalDescarrega/CEP (8 digitos). So vai no XML quando o MDF-e tem 1 documento.';


--
-- Name: mdfe_condutores; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mdfe_condutores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mdfe_id uuid NOT NULL,
    motorista_id uuid,
    nome character varying(120) NOT NULL,
    cpf character varying(14),
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: mdfe_documentos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mdfe_documentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mdfe_id uuid NOT NULL,
    tipo character varying(5) NOT NULL,
    chave character varying(44) NOT NULL,
    nfe_saida_id uuid,
    valor numeric(15,2),
    peso numeric(15,4),
    municipio_descarga_id integer,
    municipio_descarga_nome character varying(80),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_mdfe_doc_tipo CHECK (((tipo)::text = ANY ((ARRAY['NFE'::character varying, 'CTE'::character varying])::text[])))
);


--
-- Name: mdfe_eventos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mdfe_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mdfe_id uuid NOT NULL,
    evento character varying(40) NOT NULL,
    sequencia integer DEFAULT 1 NOT NULL,
    justificativa text,
    protocolo character varying(20),
    codigo_status integer,
    resposta jsonb,
    data_evento timestamp with time zone DEFAULT now() NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    usuario_id uuid,
    usuario_nome character varying(121)
);


--
-- Name: COLUMN mdfe_eventos.usuario_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe_eventos.usuario_id IS 'Quem fez o evento (usuarios.id). NULL = desconhecido (evento anterior a 27/11/2026) ou usuario excluido.';


--
-- Name: COLUMN mdfe_eventos.usuario_nome; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mdfe_eventos.usuario_nome IS 'Snapshot do nome do usuario no momento do evento (nome + sobrenome). Sobrevive a exclusao do usuario.';


--
-- Name: mdfe_reboques; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mdfe_reboques (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mdfe_id uuid NOT NULL,
    veiculo_id uuid NOT NULL,
    ordem smallint NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_mdfe_reboques_ordem CHECK (((ordem >= 1) AND (ordem <= 3)))
);


--
-- Name: TABLE mdfe_reboques; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.mdfe_reboques IS 'Reboques (veicReboque) do MDF-e, ate 3, em ordem 1..3. O cavalo continua em mdfe.veiculo_id. Reboque <> cavalo e validado pelo app.';


--
-- Name: memorandos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.memorandos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero integer NOT NULL,
    ano integer NOT NULL,
    referencia character varying(15) NOT NULL,
    data date NOT NULL,
    fornecedor_id uuid NOT NULL,
    status character(1) DEFAULT 'A'::bpchar NOT NULL,
    funcionario_id uuid,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: mic; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mic (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero character varying(15) NOT NULL,
    data date,
    data_retorno date,
    local_origem character varying(60),
    local_destino character varying(60),
    transportadora_id uuid,
    cliente_id uuid,
    moeda_id integer,
    cidade_destino_id integer,
    origem_mercadoria character varying(40),
    valor numeric(15,2),
    frete numeric(15,2),
    seguro numeric(15,2),
    tipo_volumes character varying(80),
    qtd_volumes integer,
    marca_volumes character varying(400),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    remetente character varying(120),
    destinatario character varying(120),
    consignatario character varying(120),
    capacidade character varying(20),
    doc_transporte character varying(120),
    transito_aduaneiro boolean DEFAULT false NOT NULL,
    crt_numero character varying(15),
    conhecimento character varying(15),
    crt_id uuid,
    fatura_comercial character varying(40),
    registro_exportacao character varying(20),
    alfandega_origem character varying(120),
    alfandega_destino character varying(120),
    rota_id integer,
    observacoes text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    tipo_volume_codigo character varying(2),
    frete_usd numeric(14,2),
    CONSTRAINT chk_mic_frete_usd CHECK (((frete_usd IS NULL) OR (frete_usd >= (0)::numeric)))
);


--
-- Name: COLUMN mic.tipo_volume_codigo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic.tipo_volume_codigo IS 'public.tipos_embalagem (CCT codigoTiposVolumes). NULL = config_cct.tipo_volume_padrao. `tipo_volumes` (texto) segue para impressao.';


--
-- Name: COLUMN mic.frete_usd; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic.frete_usd IS 'Frete deste caminhao em DOLAR (CCT conhecimento/frete/valor; moeda sempre 220). Diferente de mic.frete (frete da viagem em R$).';


--
-- Name: mic_manifestacoes_cct; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mic_manifestacoes_cct (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mic_id uuid NOT NULL,
    transportadora_id uuid NOT NULL,
    ambiente character varying(10) NOT NULL,
    status character varying(12) DEFAULT 'ENVIANDO'::character varying NOT NULL,
    viva boolean GENERATED ALWAYS AS (((status)::text <> ALL ((ARRAY['REJEITADA'::character varying, 'ERRO'::character varying])::text[]))) STORED,
    cpf_responsavel character(11) NOT NULL,
    xml_enviado text NOT NULL,
    http_status smallint,
    resposta text,
    mensagens jsonb,
    numero_rut character varying(20),
    situacao_portal character varying(60),
    json_consulta jsonb,
    consultado_em timestamp with time zone,
    enviado_por character varying(100),
    enviado_em timestamp with time zone DEFAULT now() NOT NULL,
    manifestado_em timestamp with time zone,
    atualizado_em timestamp with time zone,
    CONSTRAINT chk_mic_manif_cct_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_mic_manif_cct_cpf CHECK ((cpf_responsavel ~ '^[0-9]{11}$'::text)),
    CONSTRAINT chk_mic_manif_cct_manifestada CHECK ((((status)::text <> 'MANIFESTADA'::text) OR (manifestado_em IS NOT NULL))),
    CONSTRAINT chk_mic_manif_cct_status CHECK (((status)::text = ANY ((ARRAY['ENVIANDO'::character varying, 'MANIFESTADA'::character varying, 'REJEITADA'::character varying, 'ERRO'::character varying, 'EM_DUVIDA'::character varying])::text[])))
);


--
-- Name: TABLE mic_manifestacoes_cct; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.mic_manifestacoes_cct IS 'Tentativas de manifestacao CCT (MIC/DTA pre-ACD) por MIC. xml_enviado = snapshot imutavel. viva = status fora de REJEITADA/ERRO.';


--
-- Name: mic_motoristas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mic_motoristas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mic_id uuid NOT NULL,
    papel character varying(10) NOT NULL,
    motorista_id uuid,
    nome character varying(120),
    documento character varying(25),
    documento_tipo character varying(3),
    CONSTRAINT chk_mic_motoristas_documento_tipo CHECK (((documento_tipo IS NULL) OR ((documento_tipo)::text ~ '^[A-Z]{1,3}$'::text))),
    CONSTRAINT mic_motoristas_papel_check CHECK (((papel)::text = ANY ((ARRAY['titular'::character varying, 'en_lastre'::character varying])::text[])))
);


--
-- Name: COLUMN mic_motoristas.documento_tipo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_motoristas.documento_tipo IS 'Tipo de `documento` (CPF => numeroCpf no XML; outro => nome+numeroDocumento+tipoDocumento).';


--
-- Name: mic_nfes_saida; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mic_nfes_saida (
    mic_id uuid NOT NULL,
    nfe_saida_id uuid NOT NULL
);


--
-- Name: mic_veiculos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.mic_veiculos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mic_id uuid NOT NULL,
    papel character varying(12) NOT NULL,
    veiculo_id uuid,
    placa character varying(8),
    marca character varying(80),
    ano character varying(30),
    lacres character varying(15)[],
    renavam character varying(15),
    chassi character varying(20),
    capacidade numeric(12,2),
    proprietario_nome character varying(120),
    proprietario_cpf_cnpj character varying(18),
    proprietario_cidade character varying(60),
    proprietario_uf character(2),
    proprietario_pais character varying(40),
    dados_congelados_em timestamp with time zone,
    CONSTRAINT chk_mic_veiculos_lacres CHECK (((lacres IS NULL) OR (((cardinality(lacres) >= 1) AND (cardinality(lacres) <= 4)) AND (array_position(lacres, NULL::character varying) IS NULL) AND (array_to_string(lacres, ','::text) ~ '^[0-9A-Za-z]{1,15}(,[0-9A-Za-z]{1,15}){0,3}$'::text)))),
    CONSTRAINT mic_veiculos_papel_check CHECK (((papel)::text = ANY ((ARRAY['cavalo'::character varying, 'reboque'::character varying, 'semi'::character varying, 'substituto'::character varying])::text[])))
);


--
-- Name: COLUMN mic_veiculos.marca; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.marca IS 'Snapshot de veiculos.marca no momento do MIC (documento emitido — não normalizar via JOIN). Mesmo tamanho de veiculos.marca: varchar(80).';


--
-- Name: COLUMN mic_veiculos.lacres; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.lacres IS 'Lacres desta placa nesta viagem (CCT lacres/lacre, 1-4, [0-9A-Za-z]{1,15}). Cavalo nao leva lacre no XSD; truck e reboque sim.';


--
-- Name: COLUMN mic_veiculos.renavam; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.renavam IS 'Copia de veiculos.renavam gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.chassi; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.chassi IS 'Copia de veiculos.chassi gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.capacidade; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.capacidade IS 'Copia de veiculos.capacidade gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.proprietario_nome; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.proprietario_nome IS 'Copia de veiculos.proprietario_nome gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.proprietario_cpf_cnpj; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.proprietario_cpf_cnpj IS 'Copia de veiculos.proprietario_cpf_cnpj gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.proprietario_cidade; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.proprietario_cidade IS 'Copia de veiculos.proprietario_cidade gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.proprietario_uf; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.proprietario_uf IS 'Copia de veiculos.proprietario_uf gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.proprietario_pais; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.proprietario_pais IS 'Copia de veiculos.proprietario_pais gravada com o MIC (regra 4: o MIC reimpresso nao muda). Valida quando dados_congelados_em IS NOT NULL. Linhas congeladas pelo backfill de 27/11/2026 trazem o cadastro DAQUELE dia, nao o da emissao (essa informacao nunca foi guardada).';


--
-- Name: COLUMN mic_veiculos.dados_congelados_em; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.mic_veiculos.dados_congelados_em IS 'Quando a copia do cadastro (renavam, chassi, capacidade, proprietario_*) foi gravada. NULL = a impressao ainda le do cadastro ao vivo. Valor de 27/11/2026 = backfill: congelou o cadastro daquele dia, nao o da emissao do MIC.';


--
-- Name: motoristas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.motoristas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nome character varying(120) NOT NULL,
    cpf character varying(14),
    telefone character varying(25),
    cnh character varying(15),
    cnh_categoria character varying(3),
    cnh_vencimento date,
    email character varying(120),
    observacoes character varying(255),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    rg_cedula character varying(30),
    documento_tipo character varying(3),
    CONSTRAINT chk_motoristas_documento_tipo CHECK (((documento_tipo IS NULL) OR ((documento_tipo)::text ~ '^[A-Z]{1,3}$'::text)))
);


--
-- Name: COLUMN motoristas.rg_cedula; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.motoristas.rg_cedula IS 'Documento de identidade: RG (Brasil) ou Cédula de Identidad (Paraguai). Campo 36 do MIC.';


--
-- Name: COLUMN motoristas.documento_tipo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.motoristas.documento_tipo IS 'Tipo do documento guardado em rg_cedula (CCT condutor/tipoDocumento, ate 3 letras; manifestacao real usou RG para cedula paraguaia).';


--
-- Name: nfe_eventos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.nfe_eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nfe_saida_id uuid NOT NULL,
    tipo character varying(20) NOT NULL,
    acbr_evento_id character varying(120),
    sequencia integer,
    texto text,
    codigo_status integer,
    motivo_status text,
    resposta jsonb,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: nfes_saida; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.nfes_saida (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    processo_id uuid,
    venda_local_id uuid,
    tipo character varying(12) DEFAULT 'EXPORTACAO'::character varying NOT NULL,
    status character varying(40) DEFAULT 'PENDING_ACBR'::character varying NOT NULL,
    acbr_id character varying(255),
    acbr_status character varying(50),
    acbr_environment character varying(20),
    xml_url character varying(500),
    pdf_url character varying(500),
    chave_acesso character(44),
    numero integer,
    motivo_rejeicao text,
    payload jsonb,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    CONSTRAINT chk_nfes_saida_origem CHECK (((((tipo)::text = 'EXPORTACAO'::text) AND (processo_id IS NOT NULL)) OR (((tipo)::text = 'LOCAL'::text) AND (venda_local_id IS NOT NULL))))
);


--
-- Name: notas_entrada; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.notas_entrada (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chave character(44) NOT NULL,
    numero character varying(20) NOT NULL,
    serie character varying(5),
    fornecedor_id uuid NOT NULL,
    data_emissao date,
    data_entrada date DEFAULT now(),
    valor_total numeric(12,2),
    valor_produtos numeric(12,2),
    bc_icms numeric(12,2),
    valor_icms numeric(12,2),
    valor_ipi numeric(12,2),
    modalidade_frete character(1),
    natureza character varying(150),
    xml_conteudo text,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    origem character varying(12) DEFAULT 'MANUAL'::character varying NOT NULL,
    manifestacao character varying(16),
    conta_pagar_id integer,
    nsu bigint,
    emitente_cnpj character varying(18),
    emitente_nome character varying(150),
    emitente_ie character varying(20),
    percentual_acrescimo numeric(6,2) DEFAULT 0 NOT NULL,
    custo_adicional numeric(15,2) DEFAULT 0 NOT NULL,
    custo_adicional_xml numeric(15,2) DEFAULT 0 NOT NULL,
    CONSTRAINT chk_notas_entrada_custo_adicional CHECK ((custo_adicional >= (0)::numeric)),
    CONSTRAINT chk_notas_entrada_manifestacao CHECK (((manifestacao IS NULL) OR ((manifestacao)::text = ANY ((ARRAY['CIENCIA'::character varying, 'CONFIRMADA'::character varying, 'DESCONHECIMENTO'::character varying, 'NAO_REALIZADA'::character varying])::text[])))),
    CONSTRAINT chk_notas_entrada_origem CHECK (((origem)::text = ANY ((ARRAY['DISTRIBUICAO'::character varying, 'CHAVE'::character varying, 'MANUAL'::character varying])::text[])))
);


--
-- Name: notas_entrada_itens; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.notas_entrada_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nota_entrada_id uuid NOT NULL,
    produto_id uuid,
    numero_item integer,
    codigo_fornecedor character varying(60),
    descricao character varying(150),
    ncm character(8),
    cfop character varying(5),
    unidade character varying(6),
    quantidade numeric(15,4) NOT NULL,
    valor_unitario numeric(12,4),
    valor_total numeric(12,2),
    bc_icms numeric(12,2),
    valor_icms numeric(12,2),
    valor_ipi numeric(12,2),
    valor_venda_unitario numeric(15,4),
    valor_venda_total numeric(15,2),
    unidade_trib character varying(6),
    quantidade_trib numeric(15,4),
    quantidade_trib_xml numeric,
    trib_ajustada_em timestamp with time zone,
    trib_ajustada_por character varying(120),
    trib_ajuste_motivo text,
    custo_rateado numeric(15,4) DEFAULT 0 NOT NULL,
    marca character varying(60)
);


--
-- Name: COLUMN notas_entrada_itens.quantidade_trib_xml; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.notas_entrada_itens.quantidade_trib_xml IS 'Quantidade tributável ORIGINAL, como veio no XML do fornecedor. Preenchida na primeira correção manual; NULL = nunca foi corrigida.';


--
-- Name: COLUMN notas_entrada_itens.marca; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.notas_entrada_itens.marca IS 'Marca do item (fatura agregada). Preenchida na importação do XML da nota de entrada e editável; NULL = sem marca.';


--
-- Name: numeracao_fiscal; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.numeracao_fiscal (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo_documento_codigo character varying(16) NOT NULL,
    serie integer DEFAULT 1 NOT NULL,
    proximo_numero integer DEFAULT 1 NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_numeracao_proximo CHECK ((proximo_numero >= 1)),
    CONSTRAINT chk_numeracao_serie CHECK ((serie >= 0))
);


--
-- Name: processo_documentos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.processo_documentos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    processo_id uuid NOT NULL,
    tipo_documento_codigo character varying(16) NOT NULL,
    numero character varying(60),
    observacao text,
    arquivo_nome character varying(255),
    arquivo_mime character varying(100),
    arquivo_dados bytea,
    marcado_por uuid,
    marcado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_processo_documento_arquivo CHECK ((((arquivo_dados IS NULL) AND (arquivo_nome IS NULL) AND (arquivo_mime IS NULL)) OR ((arquivo_dados IS NOT NULL) AND (arquivo_nome IS NOT NULL) AND (arquivo_mime IS NOT NULL))))
);


--
-- Name: TABLE processo_documentos; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.processo_documentos IS 'Marcacoes manuais de documentos EXTERNOS providenciados por processo (checklist do corredor). 1 linha = doc providenciado; ausencia = pendente; desmarcar = DELETE. Docs emitidos pelo sistema (NF-e/DU-E) NAO entram aqui (status derivado).';


--
-- Name: COLUMN processo_documentos.tipo_documento_codigo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processo_documentos.tipo_documento_codigo IS 'FK logica -> public.tipos_documento_fiscal.codigo (cross-schema; sem constraint real). Checklist exigido vem de public.corredor_documentos.';


--
-- Name: COLUMN processo_documentos.arquivo_dados; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processo_documentos.arquivo_dados IS 'Snapshot do PDF/imagem do doc externo (base64 no JSON -> bytea). NAO normalizar. Opcional.';


--
-- Name: processo_volumes; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.processo_volumes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    processo_id uuid NOT NULL,
    quantidade integer,
    especie character varying(35),
    marca character varying(35),
    numeracao character varying(35),
    peso_liquido numeric(15,4),
    peso_bruto numeric(15,4),
    valor numeric(15,2),
    frete numeric(15,2),
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: TABLE processo_volumes; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.processo_volumes IS 'Volume/carga do processo de exportacao (espelha volumetrans da v1): qtd de volumes, especie, marca, numeracao, pesos, valor da carga e frete. Relacao 1:1 com processos (UNIQUE processo_id).';


--
-- Name: processos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.processos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    memorando_id uuid NOT NULL,
    numero integer,
    data date NOT NULL,
    status character(1) DEFAULT 'A'::bpchar NOT NULL,
    cliente_id uuid NOT NULL,
    transportadora_id uuid,
    vendedor_id uuid,
    moeda_id integer,
    incoterm_id integer,
    fatura_agregada_id uuid,
    registro_exportacao character varying(60),
    declaracao_despacho character varying(60),
    chave_due character varying(44),
    observacoes text,
    total_produtos numeric(15,2) DEFAULT 0 NOT NULL,
    total_nota numeric(15,2) DEFAULT 0 NOT NULL,
    valor_desconto numeric(15,2) DEFAULT 0 NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    corredor_codigo character varying(20),
    modal character varying(12),
    regime character varying(12),
    tipo_exportacao character varying(10) DEFAULT 'INDIRETA'::character varying,
    aduana_despacho character varying(120),
    aduana_saida character varying(120),
    pais_destino_id integer,
    numero_nota integer,
    veiculo_id uuid,
    mic character varying(15),
    crt character varying(15),
    numero_fatura character varying(30),
    percentual_desconto numeric(6,2) DEFAULT 0 NOT NULL,
    outras_despesas numeric(15,2) DEFAULT 0 NOT NULL,
    modalidade_frete character(1) DEFAULT '0'::bpchar NOT NULL,
    numero_due character varying(20),
    CONSTRAINT chk_processos_modal CHECK (((modal IS NULL) OR ((modal)::text = ANY ((ARRAY['RODOVIARIO'::character varying, 'FLUVIAL'::character varying, 'MULTIMODAL'::character varying])::text[])))),
    CONSTRAINT chk_processos_modalidade_frete CHECK ((modalidade_frete = ANY (ARRAY['0'::bpchar, '1'::bpchar, '2'::bpchar, '3'::bpchar, '4'::bpchar, '9'::bpchar]))),
    CONSTRAINT chk_processos_numero_due CHECK (((numero_due IS NULL) OR ((numero_due)::text = ''::text) OR ((numero_due)::text ~ '^[0-9]{2}[A-Z]{2}[0-9]{9}-?[0-9]$'::text))),
    CONSTRAINT chk_processos_regime CHECK (((regime IS NULL) OR ((regime)::text = ANY ((ARRAY['DEFINITIVA'::character varying, 'FICTA'::character varying, 'DRAWBACK'::character varying, 'TRANSITO'::character varying])::text[])))),
    CONSTRAINT chk_processos_tipo_exportacao CHECK (((tipo_exportacao IS NULL) OR ((tipo_exportacao)::text = ANY ((ARRAY['INDIRETA'::character varying, 'DIRETA'::character varying])::text[]))))
);


--
-- Name: COLUMN processos.chave_due; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.chave_due IS 'Chave de acesso da DU-E (ex.: 26CEF164987944). Diferente de numero_due.';


--
-- Name: COLUMN processos.veiculo_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.veiculo_id IS 'Veiculo de tracao (cavalo) do tenant. Reboque/semi saem de veiculos.reboque_id/semi_reboque_id. ON DELETE SET NULL.';


--
-- Name: COLUMN processos.mic; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.mic IS 'Numero do MIC/DTA (texto, como a v1). A relacao estruturada MIC->NF-es vem na Fase 2.';


--
-- Name: COLUMN processos.crt; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.crt IS 'Numero do CRT (texto, como a v1). A relacao estruturada CRT->MIC vem na Fase 2.';


--
-- Name: COLUMN processos.numero_fatura; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.numero_fatura IS 'Numero da fatura comercial (texto). NAO confundir com fatura_agregada_id (relacao da Fase 2).';


--
-- Name: COLUMN processos.percentual_desconto; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.percentual_desconto IS 'Percentual de desconto aplicado no calculo de totais (espelha a tela da v1).';


--
-- Name: COLUMN processos.outras_despesas; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.outras_despesas IS 'Outras despesas somadas no total da nota (espelha a tela da v1).';


--
-- Name: COLUMN processos.numero_due; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.processos.numero_due IS 'Numero da DU-E no Siscomex (ex.: 26BR000610445-0). Diferente de chave_due.';


--
-- Name: produtos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.produtos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fornecedor_id uuid NOT NULL,
    codigo_fabrica character varying(20),
    codigo_barras character varying(20),
    nome character varying(120) NOT NULL,
    marca character varying(25),
    ncm character(8),
    cest character varying(10),
    unidade character varying(6),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    preco_venda numeric(15,4),
    preco_venda2 numeric(15,4),
    margem numeric(9,4),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    unidade_tributavel character varying(6),
    origem character(1) DEFAULT '0'::bpchar,
    descricao character varying(150)
);


--
-- Name: proforma_itens; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.proforma_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proforma_id uuid NOT NULL,
    sequencia integer DEFAULT 1 NOT NULL,
    codigo character varying(40),
    descricao character varying(250) NOT NULL,
    ncm character varying(8),
    ncm_origem character varying(12),
    ncm_confirmado boolean DEFAULT false NOT NULL,
    quantidade numeric(15,4) DEFAULT 0 NOT NULL,
    valor_unitario numeric(15,6) DEFAULT 0 NOT NULL,
    valor_total numeric(15,2) DEFAULT 0 NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_proforma_item_ncm_origem CHECK (((ncm_origem IS NULL) OR ((ncm_origem)::text = ANY ((ARRAY['MEMORIA'::character varying, 'HISTORICO'::character varying, 'HISTORICO_D'::character varying, 'DIGITADO'::character varying, 'SUGERIDO_IA'::character varying])::text[]))))
);


--
-- Name: proforma_ncm_memoria; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.proforma_ncm_memoria (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fabricante_key character varying(80) NOT NULL,
    codigo_norm character varying(40) NOT NULL,
    ncm character varying(8) NOT NULL,
    descricao character varying(250),
    usos integer DEFAULT 1 NOT NULL,
    ultima_vez timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: proformas; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.proformas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    numero integer NOT NULL,
    ano integer NOT NULL,
    referencia character varying(12) NOT NULL,
    data date DEFAULT CURRENT_DATE NOT NULL,
    importador_id uuid,
    importador_nome character varying(150),
    importador_doc character varying(30),
    importador_endereco character varying(250),
    fabricante_nome character varying(150),
    fabricante_doc character varying(20),
    pedido_origem character varying(30),
    incoterm_id integer,
    incoterm_sigla character varying(10),
    forma_pagamento character varying(60),
    moeda_id integer,
    moeda_simbolo character varying(10),
    volumes_qtd numeric(15,4),
    volumes_especie character varying(40),
    peso_bruto numeric(15,4),
    peso_liquido numeric(15,4),
    transporte character varying(40),
    porto_embarque character varying(80),
    porto_destino character varying(80),
    fronteira_cruze character varying(80),
    pais_origem character varying(40),
    pais_destino character varying(40),
    valor_frete numeric(15,2),
    valor_total numeric(15,2) DEFAULT 0 NOT NULL,
    observacoes text,
    status character varying(10) DEFAULT 'RASCUNHO'::character varying NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    CONSTRAINT chk_proforma_numero CHECK (((numero >= 1) AND (numero <= 999))),
    CONSTRAINT chk_proforma_status CHECK (((status)::text = ANY ((ARRAY['RASCUNHO'::character varying, 'EMITIDA'::character varying, 'CANCELADA'::character varying])::text[])))
);


--
-- Name: proprietarios_revisao; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.proprietarios_revisao (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proprietario_id uuid,
    doc_chave character varying(20) NOT NULL,
    campo character varying(20) NOT NULL,
    valor text,
    qtd_veiculos integer DEFAULT 0 NOT NULL,
    motivo text,
    resolvido_em timestamp with time zone,
    resolvido_por uuid,
    resolvido_por_nome character varying(121),
    valor_escolhido text,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_proprev_campo CHECK (((campo)::text = ANY ((ARRAY['nome'::character varying, 'ie'::character varying, 'uf'::character varying, 'cidade'::character varying, 'endereco'::character varying, 'rntrc'::character varying, 'documento'::character varying, 'tp_prop'::character varying, 'pais'::character varying])::text[]))),
    CONSTRAINT chk_proprev_pendente CHECK (((resolvido_em IS NOT NULL) OR ((resolvido_por IS NULL) AND (resolvido_por_nome IS NULL) AND (valor_escolhido IS NULL)))),
    CONSTRAINT chk_proprev_qtd CHECK ((qtd_veiculos >= 0))
);


--
-- Name: TABLE proprietarios_revisao; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.proprietarios_revisao IS 'Revisao do cadastro de proprietarios: 1 linha por variante (doc_chave, campo, valor) que o backfill nao decidiu sozinho. O operador escolhe na tela; o valor e gravado no DONO e a linha e marcada (resolvido_*). Criada por db/proprietarios_revisao_2026-11-27.sql a partir de _rev_proprietarios_20261127.';


--
-- Name: COLUMN proprietarios_revisao.proprietario_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_revisao.proprietario_id IS 'Dono (proprietarios_veiculo). NULL = documento sem dono criado (sem nome em nenhum veiculo); religado por doc_chave quando o dono passar a existir.';


--
-- Name: COLUMN proprietarios_revisao.valor; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_revisao.valor IS 'Variante COMO ESTAVA no veiculo (texto legado: tp_prop ''0''/''TAC''/''TAC-Agregado''; pais ''BRASIL''/''PARAGUAY''/''MS''). Informativo -- nao e codigo normalizado.';


--
-- Name: COLUMN proprietarios_revisao.resolvido_por_nome; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_revisao.resolvido_por_nome IS 'Snapshot do nome de quem resolveu (nome+sobrenome, como no JWT). Sobrevive a exclusao do usuario (resolvido_por vira NULL).';


--
-- Name: COLUMN proprietarios_revisao.valor_escolhido; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_revisao.valor_escolhido IS 'O que a tela GRAVOU no dono, normalizado (tp_prop 0/1/2; pais = public.paises.id; rntrc 8 digitos).';


--
-- Name: proprietarios_veiculo; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.proprietarios_veiculo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    documento character varying(20) NOT NULL,
    doc_chave character varying(20) GENERATED ALWAYS AS (upper(regexp_replace((documento)::text, '[^0-9A-Za-z]'::text, ''::text, 'g'::text))) STORED,
    nome character varying(120) NOT NULL,
    ie character varying(14),
    rntrc character varying(10),
    tp_prop smallint,
    uf character(2),
    cidade character varying(60),
    pais_id integer,
    endereco character varying(120),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    CONSTRAINT chk_propv_doc CHECK (((doc_chave)::text <> ''::text)),
    CONSTRAINT chk_propv_nome CHECK ((btrim((nome)::text) <> ''::text)),
    CONSTRAINT chk_propv_rntrc CHECK (((rntrc IS NULL) OR ((rntrc)::text ~ '^[0-9]{8}$'::text))),
    CONSTRAINT chk_propv_tpprop CHECK (((tp_prop IS NULL) OR (tp_prop = ANY (ARRAY[0, 1, 2]))))
);


--
-- Name: TABLE proprietarios_veiculo; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.proprietarios_veiculo IS 'Proprietario de veiculo (1 linha por dono; antes repetido em veiculos.proprietario_*). Chave = doc_chave. Criado por db/proprietarios_veiculo_2026-11-27.sql; backfill a partir dos veiculos em 27/11/2026 (variantes em _rev_proprietarios_20261127).';


--
-- Name: COLUMN proprietarios_veiculo.documento; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_veiculo.documento IS 'Como informado. CPF/CNPJ: so digitos. Estrangeiro (RUC PY etc.): como no documento, maiusculo, sem espacos (o CCT envia assim).';


--
-- Name: COLUMN proprietarios_veiculo.doc_chave; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_veiculo.doc_chave IS 'Gerada: documento sem pontuacao, maiusculo. Chave de unicidade (uq_propv_doc_chave) e de busca (import de XML, ON CONFLICT).';


--
-- Name: COLUMN proprietarios_veiculo.tp_prop; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.proprietarios_veiculo.tp_prop IS 'Codigo SEFAZ do MDF-e: 0 TAC agregado, 1 TAC independente, 2 outros. NULL = nao informado (o validador barra; nunca inferir -- o "0" do Delphi e tambem o default do combo).';


--
-- Name: transportadora_chaves_portal; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.transportadora_chaves_portal (
    transportadora_id uuid NOT NULL,
    ambiente character varying(10) NOT NULL,
    client_id character varying(200) NOT NULL,
    secret_cifrado text NOT NULL,
    cpf_titular character(11) NOT NULL,
    expira_em date NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizada_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_transp_chaves_ambiente CHECK (((ambiente)::text = ANY ((ARRAY['validacao'::character varying, 'producao'::character varying])::text[]))),
    CONSTRAINT chk_transp_chaves_cpf CHECK ((cpf_titular ~ '^[0-9]{11}$'::text))
);


--
-- Name: TABLE transportadora_chaves_portal; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON TABLE demoexport.transportadora_chaves_portal IS 'Chave de acesso Portal Unico perfil TRANSPORT (PF do representante) por transportadora x ambiente. secret_cifrado = AES-256-GCM. NUNCA retornar/logar. Nao confundir com config_due.chave_* (IMPEXP).';


--
-- Name: transportadoras; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.transportadoras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cnpj character varying(18),
    inscricao_estadual character varying(14),
    rntrc character varying(10),
    nome character varying(120) NOT NULL,
    nome_fantasia character varying(120),
    endereco character varying(120),
    numero character varying(10),
    bairro character varying(60),
    cidade_id integer,
    uf character(2),
    cep character varying(10),
    contato character varying(80),
    email character varying(120),
    telefone character varying(25),
    telefone2 character varying(25),
    fax character varying(25),
    observacoes character varying(255),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    tipo_transporte character varying(10),
    licenca_internacional character varying(7),
    licenca_internacional_vencimento date,
    autorizacao_ocasional character varying(20),
    autorizacao_ocasional_vencimento date,
    apolice_seguro character varying(20),
    apolice_vencimento date,
    CONSTRAINT chk_transportadoras_autorizacao_ocasional CHECK (((autorizacao_ocasional IS NULL) OR ((autorizacao_ocasional)::text ~ '^[0-9A-Za-z]{1,20}$'::text))),
    CONSTRAINT chk_transportadoras_licenca_internacional CHECK (((licenca_internacional IS NULL) OR ((licenca_internacional)::text ~ '^[0-9]{4}/?[0-9]{2}$'::text))),
    CONSTRAINT chk_transportadoras_tipo_transporte CHECK (((tipo_transporte IS NULL) OR ((tipo_transporte)::text = ANY ((ARRAY['REGULAR'::character varying, 'PROPRIO'::character varying, 'OCASIONAL'::character varying])::text[]))))
);


--
-- Name: COLUMN transportadoras.tipo_transporte; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.transportadoras.tipo_transporte IS 'REGULAR | PROPRIO | OCASIONAL — com a nacionalidade (cidade->pais) escolhe a variante do XML (brasileiroRegular ... estrangeiroOcasional).';


--
-- Name: COLUMN transportadoras.licenca_internacional; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.transportadoras.licenca_internacional IS 'Licenca ANTT NNNN/NN: licencaTNTI (brasileira) ou licencaComplementarTETI (estrangeira). Aceita 6 digitos sem barra (como o Portal exibe).';


--
-- Name: COLUMN transportadoras.autorizacao_ocasional; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.transportadoras.autorizacao_ocasional IS 'autorizacaoOcasional (tipo OCASIONAL), 1-20 alfanum.';


--
-- Name: COLUMN transportadoras.apolice_seguro; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.transportadoras.apolice_seguro IS 'numeroApoliceSeguro (opcional no XML, 20).';


--
-- Name: usuarios; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nome character varying(60) NOT NULL,
    sobrenome character varying(60) NOT NULL,
    usuario character varying(40),
    senha character varying(100) NOT NULL,
    perfil character varying(12) DEFAULT 'OPERADOR'::character varying NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    ultimo_acesso timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: veiculos; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.veiculos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo character varying(15) DEFAULT 'Cavalo'::character varying NOT NULL,
    placa character varying(8) NOT NULL,
    uf character(2),
    proprio boolean DEFAULT true NOT NULL,
    motorista_id uuid,
    transportadora_id uuid,
    reboque_id uuid,
    semi_reboque_id uuid,
    marca character varying(80),
    ano integer,
    renavam character varying(15),
    tipo_rodado character varying(30),
    tipo_carroceria character varying(30),
    capacidade numeric(12,2),
    tara numeric(12,2),
    frete numeric(15,2),
    descricao character varying(120),
    proprietario_nome character varying(120),
    proprietario_cpf_cnpj character varying(18),
    proprietario_ie character varying(14),
    proprietario_rntrc character varying(10),
    proprietario_tipo character varying(20),
    proprietario_uf character(2),
    proprietario_cidade character varying(60),
    proprietario_pais character varying(40) DEFAULT 'BRASIL'::character varying,
    proprietario_responsavel character varying(120),
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    chassi character varying(20),
    tara_kg numeric(9,3),
    capacidade_tracao_t numeric(3,1),
    proprietario_pais_id integer,
    proprietario_endereco character varying(120),
    capacidade_kg numeric(9,0),
    proprietario_id uuid,
    CONSTRAINT chk_veiculos_capacidade_kg CHECK (((capacidade_kg IS NULL) OR ((capacidade_kg >= (500)::numeric) AND (capacidade_kg <= (999999999)::numeric)))),
    CONSTRAINT chk_veiculos_capacidade_tracao_t CHECK (((capacidade_tracao_t IS NULL) OR (capacidade_tracao_t > (0)::numeric))),
    CONSTRAINT chk_veiculos_chassi CHECK (((chassi IS NULL) OR ((char_length((chassi)::text) >= 2) AND (char_length((chassi)::text) <= 20)))),
    CONSTRAINT chk_veiculos_tara_kg CHECK (((tara_kg IS NULL) OR ((tara_kg >= (500)::numeric) AND (tara_kg <= (60000)::numeric))))
);


--
-- Name: COLUMN veiculos.marca; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.marca IS 'Marca e modelo do veículo como o operador digita (ex.: "MERCEDES-BENZ AXOR 2544 S 6X2 CABINE LEITO"); impresso no campo marca/número do MIC. varchar(80) desde 2026-11-19 (incidente 18/11).';


--
-- Name: COLUMN veiculos.chassi; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.chassi IS 'Chassi (CCT veiculo/chassi, 2-20). Vai no XML o do veiculo trator (cavalo ou truck).';


--
-- Name: COLUMN veiculos.tara_kg; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.tara_kg IS 'Tara em QUILOS (CCT truck|cavalo|reboque/tara). Substitui a coluna legada `tara` (unidade misturada).';


--
-- Name: COLUMN veiculos.capacidade_tracao_t; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.capacidade_tracao_t IS 'Capacidade de tracao em TONELADAS, 1 casa (CCT capacidadeTracao Dec_2v1; MIC campo 13). Substitui a legada `capacidade`.';


--
-- Name: COLUMN veiculos.proprietario_pais_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.proprietario_pais_id IS 'Pais do proprietario (public.paises) — CCT proprietario estrangeiro exige codigoPais ISO-2. `proprietario_pais` (texto) fica para impressao.';


--
-- Name: COLUMN veiculos.proprietario_endereco; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.proprietario_endereco IS 'Endereco do proprietario estrangeiro (CCT proprietario/endereco, 120). idFiscal = proprietario_cpf_cnpj.';


--
-- Name: COLUMN veiculos.capacidade_kg; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.capacidade_kg IS 'Capacidade de CARGA em QUILOS (MDF-e capKG). Substitui a legada `capacidade` (unidade misturada). Sem backfill: preencher no cadastro.';


--
-- Name: COLUMN veiculos.proprietario_id; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON COLUMN demoexport.veiculos.proprietario_id IS 'Dono do veiculo (proprietarios_veiculo). Leitores usam a view veiculos_com_dono: com vinculo, o dono vem SO do cadastro; NULL -> colunas proprietario_* antigas (veiculo com nome e sem documento, ou ainda nao vinculado). O app nao grava mais nas colunas antigas.';


--
-- Name: v_proprietarios_veiculo; Type: VIEW; Schema: demoexport; Owner: -
--

CREATE VIEW demoexport.v_proprietarios_veiculo AS
 SELECT pv.id,
    pv.documento,
    pv.doc_chave,
    pv.nome,
    pv.ie,
    pv.rntrc,
    pv.tp_prop,
    pv.uf,
    pv.cidade,
    pv.pais_id,
    pv.endereco,
    pv.ativo,
    pv.criado_em,
    pv.atualizado_em,
    (((pv.nome)::text || ' · '::text) || (pv.documento)::text) AS rotulo,
    (( SELECT count(*) AS count
           FROM demoexport.veiculos v
          WHERE (v.proprietario_id = pv.id)))::integer AS qtd_veiculos,
    pa.nome_pt AS pais_nome
   FROM (demoexport.proprietarios_veiculo pv
     LEFT JOIN public.paises pa ON ((pa.id = pv.pais_id)));


--
-- Name: v_saldo_entrada; Type: VIEW; Schema: demoexport; Owner: -
--

CREATE VIEW demoexport.v_saldo_entrada AS
 SELECT nei.id AS nota_entrada_item_id,
    nei.nota_entrada_id,
    nei.produto_id,
    nei.ncm,
    nei.quantidade AS qtd_comprada,
    COALESCE(sum(ce.quantidade) FILTER (WHERE ((ce.origem)::text = 'EXPORT'::text)), (0)::numeric) AS qtd_exportada,
    COALESCE(sum(ce.quantidade) FILTER (WHERE ((ce.origem)::text = 'INTERNO'::text)), (0)::numeric) AS qtd_vendida_interna,
    (nei.quantidade - COALESCE(sum(ce.quantidade), (0)::numeric)) AS qtd_em_estoque
   FROM (demoexport.notas_entrada_itens nei
     LEFT JOIN demoexport.consumo_entrada ce ON ((ce.nota_entrada_item_id = nei.id)))
  GROUP BY nei.id, nei.nota_entrada_id, nei.produto_id, nei.ncm, nei.quantidade;


--
-- Name: VIEW v_saldo_entrada; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON VIEW demoexport.v_saldo_entrada IS 'Saldo por item de nota de entrada (3 destinos): comprado = exportado + vendido_interno + em_estoque. Fonte de verdade; colunas materializadas em notas_entrada_itens sao reconciliadas a partir daqui.';


--
-- Name: veiculos_com_dono; Type: VIEW; Schema: demoexport; Owner: -
--

CREATE VIEW demoexport.veiculos_com_dono AS
 SELECT v.id,
    v.tipo,
    v.placa,
    v.uf,
    v.proprio,
    v.motorista_id,
    v.transportadora_id,
    v.reboque_id,
    v.semi_reboque_id,
    v.marca,
    v.ano,
    v.renavam,
    v.tipo_rodado,
    v.tipo_carroceria,
    v.capacidade,
    v.tara,
    v.frete,
    v.descricao,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.nome
            ELSE v.proprietario_nome
        END AS proprietario_nome,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN (pv.documento)::character varying
            ELSE (v.proprietario_cpf_cnpj)::character varying
        END AS proprietario_cpf_cnpj,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.ie
            ELSE v.proprietario_ie
        END AS proprietario_ie,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.rntrc
            ELSE v.proprietario_rntrc
        END AS proprietario_rntrc,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN (
            CASE pv.tp_prop
                WHEN 0 THEN 'TAC-Agregado'::text
                WHEN 1 THEN 'TAC-Independente'::text
                WHEN 2 THEN 'Outros'::text
                ELSE NULL::text
            END)::character varying
            ELSE (v.proprietario_tipo)::character varying
        END AS proprietario_tipo,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.uf
            ELSE v.proprietario_uf
        END AS proprietario_uf,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.cidade
            ELSE v.proprietario_cidade
        END AS proprietario_cidade,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN upper((pa.nome_pt)::text)
            ELSE (v.proprietario_pais)::text
        END AS proprietario_pais,
    v.proprietario_responsavel,
    v.ativo,
    v.criado_em,
    v.atualizado_em,
    v.chassi,
    v.tara_kg,
    v.capacidade_tracao_t,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.pais_id
            ELSE v.proprietario_pais_id
        END AS proprietario_pais_id,
        CASE
            WHEN (v.proprietario_id IS NOT NULL) THEN pv.endereco
            ELSE v.proprietario_endereco
        END AS proprietario_endereco,
    v.capacidade_kg,
    v.proprietario_id
   FROM ((demoexport.veiculos v
     LEFT JOIN demoexport.proprietarios_veiculo pv ON ((pv.id = v.proprietario_id)))
     LEFT JOIN public.paises pa ON ((pa.id = pv.pais_id)));


--
-- Name: VIEW veiculos_com_dono; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON VIEW demoexport.veiculos_com_dono IS 'veiculos com proprietario_* resolvidos pelo VINCULO: com proprietario_id -> todos do cadastro proprietarios_veiculo (campo NULL no dono = NULL aqui; nunca mistura com as colunas antigas); sem vinculo -> todos das colunas antigas do veiculo. Mesmos nomes de coluna de veiculos. Escrita continua em veiculos. Corrigida por db/proprietarios_veiculo_view_fix_2026-11-27.sql.';


--
-- Name: vendas_locais; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.vendas_locais (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cliente_id uuid,
    data date DEFAULT now(),
    percentual_acrescimo numeric(6,2) DEFAULT 0 NOT NULL,
    subtotal numeric(15,2) DEFAULT 0 NOT NULL,
    total numeric(15,2) DEFAULT 0 NOT NULL,
    observacoes text,
    status character varying(16) DEFAULT 'ABERTA'::character varying NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone,
    finalidade character varying(12) DEFAULT 'VENDA'::character varying NOT NULL,
    chave_referenciada character(44),
    xml_origem text,
    destinatario_snapshot jsonb,
    numero_nfe integer,
    modalidade_frete character varying(1) DEFAULT '1'::character varying NOT NULL,
    qtd_volumes integer,
    especie_volumes character varying(60),
    marca_volumes character varying(60),
    peso_bruto numeric(15,3),
    peso_liquido numeric(15,3),
    transportadora_nome character varying(60),
    transportadora_documento character varying(14),
    transportadora_ie character varying(14),
    transportadora_endereco character varying(60),
    transportadora_municipio character varying(60),
    transportadora_uf character varying(2),
    veiculo_placa character varying(7),
    veiculo_uf character varying(2),
    veiculo_rntrc character varying(20),
    CONSTRAINT chk_vendas_locais_devolucao_ref CHECK ((((finalidade)::text <> 'DEVOLUCAO'::text) OR (chave_referenciada IS NOT NULL))),
    CONSTRAINT chk_vendas_locais_finalidade CHECK (((finalidade)::text = ANY ((ARRAY['VENDA'::character varying, 'DEVOLUCAO'::character varying])::text[]))),
    CONSTRAINT chk_vendas_locais_modfrete CHECK (((modalidade_frete)::text = ANY ((ARRAY['0'::character varying, '1'::character varying, '2'::character varying, '3'::character varying, '4'::character varying, '9'::character varying])::text[]))),
    CONSTRAINT chk_vendas_locais_veiculo_uf CHECK (((veiculo_uf IS NULL) OR ((veiculo_uf)::text ~ '^[A-Z]{2}$'::text)))
);


--
-- Name: vendas_locais_itens; Type: TABLE; Schema: demoexport; Owner: -
--

CREATE TABLE demoexport.vendas_locais_itens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    venda_id uuid NOT NULL,
    produto_id uuid,
    codigo_fabrica character varying(20),
    descricao character varying(120),
    ncm character(8),
    unidade character varying(6),
    cfop character varying(4),
    quantidade numeric(15,4) NOT NULL,
    valor_base numeric(15,4),
    valor_unitario numeric(15,4),
    valor_total numeric(15,2),
    numero_item_origem integer
);


--
-- Name: despesas desp_id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.despesas ALTER COLUMN desp_id SET DEFAULT nextval('demoexport.despesas_desp_id_seq'::regclass);


--
-- Name: fin_baixas_pagar id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_baixas_pagar ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_baixas_pagar_id_seq'::regclass);


--
-- Name: fin_baixas_receber id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_baixas_receber ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_baixas_receber_id_seq'::regclass);


--
-- Name: fin_centro_custo id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_centro_custo ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_centro_custo_id_seq'::regclass);


--
-- Name: fin_clientes id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_clientes ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_clientes_id_seq'::regclass);


--
-- Name: fin_contas_pagar id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_pagar ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_contas_pagar_id_seq'::regclass);


--
-- Name: fin_contas_receber id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_receber ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_contas_receber_id_seq'::regclass);


--
-- Name: fin_fornecedores id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_fornecedores ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_fornecedores_id_seq'::regclass);


--
-- Name: fin_parcelas_pagar id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_pagar ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_parcelas_pagar_id_seq'::regclass);


--
-- Name: fin_parcelas_receber id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_receber ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_parcelas_receber_id_seq'::regclass);


--
-- Name: fin_plano_contas id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_plano_contas ALTER COLUMN id SET DEFAULT nextval('demoexport.fin_plano_contas_id_seq'::regclass);


--
-- Name: livro_caixa_contas id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.livro_caixa_contas ALTER COLUMN id SET DEFAULT nextval('demoexport.livro_caixa_contas_id_seq'::regclass);


--
-- Name: livro_caixa_lancamentos id; Type: DEFAULT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.livro_caixa_lancamentos ALTER COLUMN id SET DEFAULT nextval('demoexport.livro_caixa_lancamentos_id_seq'::regclass);


--
-- Name: chaveamento_processos chaveamento_processos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.chaveamento_processos
    ADD CONSTRAINT chaveamento_processos_pkey PRIMARY KEY (chaveamento_id, processo_id);


--
-- Name: chaveamentos chaveamentos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.chaveamentos
    ADD CONSTRAINT chaveamentos_pkey PRIMARY KEY (id);


--
-- Name: clientes_locais clientes_locais_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.clientes_locais
    ADD CONSTRAINT clientes_locais_pkey PRIMARY KEY (id);


--
-- Name: clientes clientes_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.clientes
    ADD CONSTRAINT clientes_pkey PRIMARY KEY (id);


--
-- Name: config_cct config_cct_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_cct
    ADD CONSTRAINT config_cct_pkey PRIMARY KEY (id);


--
-- Name: config_certificado config_certificado_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_certificado
    ADD CONSTRAINT config_certificado_pkey PRIMARY KEY (id);


--
-- Name: config_due config_due_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_due
    ADD CONSTRAINT config_due_pkey PRIMARY KEY (id);


--
-- Name: config_email config_email_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_email
    ADD CONSTRAINT config_email_pkey PRIMARY KEY (id);


--
-- Name: config_emitente config_emitente_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_emitente
    ADD CONSTRAINT config_emitente_pkey PRIMARY KEY (id);


--
-- Name: config_mdfe config_mdfe_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_mdfe
    ADD CONSTRAINT config_mdfe_pkey PRIMARY KEY (id);


--
-- Name: config_nfe config_nfe_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_nfe
    ADD CONSTRAINT config_nfe_pkey PRIMARY KEY (id);


--
-- Name: consumo_entrada consumo_entrada_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.consumo_entrada
    ADD CONSTRAINT consumo_entrada_pkey PRIMARY KEY (id);


--
-- Name: crt crt_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.crt
    ADD CONSTRAINT crt_pkey PRIMARY KEY (id);


--
-- Name: despesas despesas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.despesas
    ADD CONSTRAINT despesas_pkey PRIMARY KEY (desp_id);


--
-- Name: documentos_emitente documentos_emitente_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.documentos_emitente
    ADD CONSTRAINT documentos_emitente_pkey PRIMARY KEY (tipo_documento_codigo);


--
-- Name: due_atributos_ncm due_atributos_ncm_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_atributos_ncm
    ADD CONSTRAINT due_atributos_ncm_pkey PRIMARY KEY (id);


--
-- Name: due_atributos_ncm due_atributos_ncm_uk; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_atributos_ncm
    ADD CONSTRAINT due_atributos_ncm_uk UNIQUE (ncm, codigo, valor);


--
-- Name: due_conciliacao due_conciliacao_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_conciliacao
    ADD CONSTRAINT due_conciliacao_pkey PRIMARY KEY (id);


--
-- Name: due_eventos due_eventos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_eventos
    ADD CONSTRAINT due_eventos_pkey PRIMARY KEY (id);


--
-- Name: due_itens due_itens_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_itens
    ADD CONSTRAINT due_itens_pkey PRIMARY KEY (id);


--
-- Name: due_lpco due_lpco_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_lpco
    ADD CONSTRAINT due_lpco_pkey PRIMARY KEY (id);


--
-- Name: due_notas_ref due_notas_ref_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_notas_ref
    ADD CONSTRAINT due_notas_ref_pkey PRIMARY KEY (id);


--
-- Name: due due_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due
    ADD CONSTRAINT due_pkey PRIMARY KEY (id);


--
-- Name: emails_enviados emails_enviados_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.emails_enviados
    ADD CONSTRAINT emails_enviados_pkey PRIMARY KEY (id);


--
-- Name: envios_contador_mdfes envios_contador_mdfes_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_mdfes
    ADD CONSTRAINT envios_contador_mdfes_pkey PRIMARY KEY (envio_id, mdfe_id);


--
-- Name: envios_contador_nfes envios_contador_nfes_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_nfes
    ADD CONSTRAINT envios_contador_nfes_pkey PRIMARY KEY (envio_id, nfe_saida_id);


--
-- Name: envios_contador envios_contador_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador
    ADD CONSTRAINT envios_contador_pkey PRIMARY KEY (id);


--
-- Name: faturas_agregadas faturas_agregadas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.faturas_agregadas
    ADD CONSTRAINT faturas_agregadas_pkey PRIMARY KEY (id);


--
-- Name: fin_baixas_pagar fin_baixas_pagar_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_baixas_pagar
    ADD CONSTRAINT fin_baixas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_baixas_receber fin_baixas_receber_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_baixas_receber
    ADD CONSTRAINT fin_baixas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_centro_custo fin_centro_custo_codigo_key; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_centro_custo
    ADD CONSTRAINT fin_centro_custo_codigo_key UNIQUE (codigo);


--
-- Name: fin_centro_custo fin_centro_custo_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_centro_custo
    ADD CONSTRAINT fin_centro_custo_pkey PRIMARY KEY (id);


--
-- Name: fin_clientes fin_clientes_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_clientes
    ADD CONSTRAINT fin_clientes_pkey PRIMARY KEY (id);


--
-- Name: fin_contas_pagar fin_contas_pagar_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_contas_receber fin_contas_receber_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_fornecedores fin_fornecedores_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_fornecedores
    ADD CONSTRAINT fin_fornecedores_pkey PRIMARY KEY (id);


--
-- Name: fin_parcelas_pagar fin_parcelas_pagar_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_pagar
    ADD CONSTRAINT fin_parcelas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_parcelas_receber fin_parcelas_receber_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_receber
    ADD CONSTRAINT fin_parcelas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_plano_contas fin_plano_contas_codigo_key; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_codigo_key UNIQUE (codigo);


--
-- Name: fin_plano_contas fin_plano_contas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_pkey PRIMARY KEY (id);


--
-- Name: fornecedores fornecedores_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fornecedores
    ADD CONSTRAINT fornecedores_pkey PRIMARY KEY (id);


--
-- Name: itens_processo itens_processo_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.itens_processo
    ADD CONSTRAINT itens_processo_pkey PRIMARY KEY (id);


--
-- Name: livro_caixa_contas livro_caixa_contas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.livro_caixa_contas
    ADD CONSTRAINT livro_caixa_contas_pkey PRIMARY KEY (id);


--
-- Name: livro_caixa_lancamentos livro_caixa_lancamentos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.livro_caixa_lancamentos
    ADD CONSTRAINT livro_caixa_lancamentos_pkey PRIMARY KEY (id);


--
-- Name: mdfe_condutores mdfe_condutores_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_condutores
    ADD CONSTRAINT mdfe_condutores_pkey PRIMARY KEY (id);


--
-- Name: mdfe_documentos mdfe_documentos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_documentos
    ADD CONSTRAINT mdfe_documentos_pkey PRIMARY KEY (id);


--
-- Name: mdfe_eventos mdfe_eventos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_eventos
    ADD CONSTRAINT mdfe_eventos_pkey PRIMARY KEY (id);


--
-- Name: mdfe mdfe_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT mdfe_pkey PRIMARY KEY (id);


--
-- Name: mdfe_reboques mdfe_reboques_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_reboques
    ADD CONSTRAINT mdfe_reboques_pkey PRIMARY KEY (id);


--
-- Name: memorandos memorandos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.memorandos
    ADD CONSTRAINT memorandos_pkey PRIMARY KEY (id);


--
-- Name: mic_manifestacoes_cct mic_manifestacoes_cct_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_manifestacoes_cct
    ADD CONSTRAINT mic_manifestacoes_cct_pkey PRIMARY KEY (id);


--
-- Name: mic_motoristas mic_motoristas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_motoristas
    ADD CONSTRAINT mic_motoristas_pkey PRIMARY KEY (id);


--
-- Name: mic_nfes_saida mic_nfes_saida_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_pkey PRIMARY KEY (mic_id, nfe_saida_id);


--
-- Name: mic mic_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic
    ADD CONSTRAINT mic_pkey PRIMARY KEY (id);


--
-- Name: mic_veiculos mic_veiculos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_veiculos
    ADD CONSTRAINT mic_veiculos_pkey PRIMARY KEY (id);


--
-- Name: motoristas motoristas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.motoristas
    ADD CONSTRAINT motoristas_pkey PRIMARY KEY (id);


--
-- Name: nfe_eventos nfe_eventos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfe_eventos
    ADD CONSTRAINT nfe_eventos_pkey PRIMARY KEY (id);


--
-- Name: nfes_saida nfes_saida_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfes_saida
    ADD CONSTRAINT nfes_saida_pkey PRIMARY KEY (id);


--
-- Name: notas_entrada_itens notas_entrada_itens_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_pkey PRIMARY KEY (id);


--
-- Name: notas_entrada notas_entrada_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada
    ADD CONSTRAINT notas_entrada_pkey PRIMARY KEY (id);


--
-- Name: numeracao_fiscal numeracao_fiscal_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.numeracao_fiscal
    ADD CONSTRAINT numeracao_fiscal_pkey PRIMARY KEY (id);


--
-- Name: due_nfes pk_due_nfes; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_nfes
    ADD CONSTRAINT pk_due_nfes PRIMARY KEY (due_id, nfe_saida_id);


--
-- Name: transportadora_chaves_portal pk_transportadora_chaves_portal; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.transportadora_chaves_portal
    ADD CONSTRAINT pk_transportadora_chaves_portal PRIMARY KEY (transportadora_id, ambiente);


--
-- Name: processo_documentos processo_documentos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_documentos
    ADD CONSTRAINT processo_documentos_pkey PRIMARY KEY (id);


--
-- Name: processo_volumes processo_volumes_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_volumes
    ADD CONSTRAINT processo_volumes_pkey PRIMARY KEY (id);


--
-- Name: processos processos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_pkey PRIMARY KEY (id);


--
-- Name: produtos produtos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.produtos
    ADD CONSTRAINT produtos_pkey PRIMARY KEY (id);


--
-- Name: proforma_itens proforma_itens_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proforma_itens
    ADD CONSTRAINT proforma_itens_pkey PRIMARY KEY (id);


--
-- Name: proforma_ncm_memoria proforma_ncm_memoria_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proforma_ncm_memoria
    ADD CONSTRAINT proforma_ncm_memoria_pkey PRIMARY KEY (id);


--
-- Name: proformas proformas_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proformas
    ADD CONSTRAINT proformas_pkey PRIMARY KEY (id);


--
-- Name: proprietarios_revisao proprietarios_revisao_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_revisao
    ADD CONSTRAINT proprietarios_revisao_pkey PRIMARY KEY (id);


--
-- Name: proprietarios_veiculo proprietarios_veiculo_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_veiculo
    ADD CONSTRAINT proprietarios_veiculo_pkey PRIMARY KEY (id);


--
-- Name: transportadoras transportadoras_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.transportadoras
    ADD CONSTRAINT transportadoras_pkey PRIMARY KEY (id);


--
-- Name: due_eventos unq_due_eventos; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_eventos
    ADD CONSTRAINT unq_due_eventos UNIQUE (due_id, evento, data_evento);


--
-- Name: due_itens unq_due_itens_seq; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_itens
    ADD CONSTRAINT unq_due_itens_seq UNIQUE (due_id, sequencia);


--
-- Name: due_lpco unq_due_lpco; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_lpco
    ADD CONSTRAINT unq_due_lpco UNIQUE (due_id, ncm, numero);


--
-- Name: faturas_agregadas unq_fatura_agregada_numero; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.faturas_agregadas
    ADD CONSTRAINT unq_fatura_agregada_numero UNIQUE (numero);


--
-- Name: mdfe_documentos unq_mdfe_doc_chave; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_documentos
    ADD CONSTRAINT unq_mdfe_doc_chave UNIQUE (mdfe_id, chave);


--
-- Name: mdfe_reboques unq_mdfe_reboques_ordem; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_reboques
    ADD CONSTRAINT unq_mdfe_reboques_ordem UNIQUE (mdfe_id, ordem);


--
-- Name: mdfe_reboques unq_mdfe_reboques_veiculo; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_reboques
    ADD CONSTRAINT unq_mdfe_reboques_veiculo UNIQUE (mdfe_id, veiculo_id);


--
-- Name: mdfe unq_mdfe_serie_numero; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT unq_mdfe_serie_numero UNIQUE (serie, numero);


--
-- Name: memorandos unq_memorando_numero_ano; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.memorandos
    ADD CONSTRAINT unq_memorando_numero_ano UNIQUE (numero, ano);


--
-- Name: notas_entrada unq_notas_entrada_chave; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada
    ADD CONSTRAINT unq_notas_entrada_chave UNIQUE (chave);


--
-- Name: numeracao_fiscal unq_numeracao_tipo_serie; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.numeracao_fiscal
    ADD CONSTRAINT unq_numeracao_tipo_serie UNIQUE (tipo_documento_codigo, serie);


--
-- Name: processo_documentos unq_processo_documento; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_documentos
    ADD CONSTRAINT unq_processo_documento UNIQUE (processo_id, tipo_documento_codigo);


--
-- Name: processo_volumes unq_processo_volumes_processo; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_volumes
    ADD CONSTRAINT unq_processo_volumes_processo UNIQUE (processo_id);


--
-- Name: produtos unq_produto_cod_forn; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.produtos
    ADD CONSTRAINT unq_produto_cod_forn UNIQUE (codigo_fabrica, fornecedor_id);


--
-- Name: proforma_ncm_memoria unq_proforma_memoria; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proforma_ncm_memoria
    ADD CONSTRAINT unq_proforma_memoria UNIQUE (fabricante_key, codigo_norm);


--
-- Name: proformas unq_proforma_numero_ano; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proformas
    ADD CONSTRAINT unq_proforma_numero_ano UNIQUE (numero, ano);


--
-- Name: nfes_saida uq_nfes_saida_id_processo; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfes_saida
    ADD CONSTRAINT uq_nfes_saida_id_processo UNIQUE (id, processo_id);


--
-- Name: proprietarios_revisao uq_proprev_variante; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_revisao
    ADD CONSTRAINT uq_proprev_variante UNIQUE NULLS NOT DISTINCT (doc_chave, campo, valor);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_usuario_key; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.usuarios
    ADD CONSTRAINT usuarios_usuario_key UNIQUE (usuario);


--
-- Name: veiculos veiculos_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT veiculos_pkey PRIMARY KEY (id);


--
-- Name: vendas_locais_itens vendas_locais_itens_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_pkey PRIMARY KEY (id);


--
-- Name: vendas_locais vendas_locais_pkey; Type: CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.vendas_locais
    ADD CONSTRAINT vendas_locais_pkey PRIMARY KEY (id);


--
-- Name: idx_clientes_documento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_clientes_documento ON demoexport.clientes USING btree (documento);


--
-- Name: idx_clientes_locais_doc; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_clientes_locais_doc ON demoexport.clientes_locais USING btree (cpf_cnpj);


--
-- Name: idx_clientes_pais_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_clientes_pais_id ON demoexport.clientes USING btree (pais_id);


--
-- Name: idx_clientes_razao_trgm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_clientes_razao_trgm ON demoexport.clientes USING gin (razao_social public.gin_trgm_ops);


--
-- Name: idx_config_cct_tipo_volume_padrao; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_config_cct_tipo_volume_padrao ON demoexport.config_cct USING btree (tipo_volume_padrao);


--
-- Name: idx_config_emitente_cidade_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_config_emitente_cidade_id ON demoexport.config_emitente USING btree (cidade_id);


--
-- Name: idx_config_mdfe_mun_descarga; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_config_mdfe_mun_descarga ON demoexport.config_mdfe USING btree (municipio_descarga_padrao_id);


--
-- Name: idx_consumo_entrada_item_local; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_consumo_entrada_item_local ON demoexport.consumo_entrada USING btree (item_venda_local_id);


--
-- Name: idx_consumo_entrada_item_processo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_consumo_entrada_item_processo ON demoexport.consumo_entrada USING btree (item_processo_id);


--
-- Name: idx_consumo_entrada_nota_item; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_consumo_entrada_nota_item ON demoexport.consumo_entrada USING btree (nota_entrada_item_id);


--
-- Name: idx_crt_cliente_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_crt_cliente_id ON demoexport.crt USING btree (cliente_id);


--
-- Name: idx_crt_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_crt_data ON demoexport.crt USING btree (data DESC);


--
-- Name: idx_crt_memorando_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_crt_memorando_id ON demoexport.crt USING btree (memorando_id);


--
-- Name: idx_crt_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_crt_numero ON demoexport.crt USING btree (numero);


--
-- Name: idx_crt_transportadora_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_crt_transportadora_id ON demoexport.crt USING btree (transportadora_id);


--
-- Name: idx_despesas_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_despesas_data ON demoexport.despesas USING btree (desp_data);


--
-- Name: idx_despesas_vendedor; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_despesas_vendedor ON demoexport.despesas USING btree (desp_vendedor);


--
-- Name: idx_due_conciliacao_due_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_conciliacao_due_id ON demoexport.due_conciliacao USING btree (due_id);


--
-- Name: idx_due_conciliacao_fatura; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_conciliacao_fatura ON demoexport.due_conciliacao USING btree (fatura_agregada_id);


--
-- Name: idx_due_conciliacao_limite; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_conciliacao_limite ON demoexport.due_conciliacao USING btree (pessoa_hash, bloqueado_ate) WHERE (resultado = 'LIMITE'::text);


--
-- Name: idx_due_conciliacao_nfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_conciliacao_nfe ON demoexport.due_conciliacao USING btree (nfe_saida_id, resultado, criado_em);


--
-- Name: idx_due_conciliacao_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_conciliacao_numero ON demoexport.due_conciliacao USING btree (numero_portal);


--
-- Name: idx_due_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_criado_em ON demoexport.due USING btree (criado_em DESC);


--
-- Name: idx_due_crt_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_crt_id ON demoexport.due USING btree (crt_id);


--
-- Name: idx_due_eventos_due_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_eventos_due_id ON demoexport.due_eventos USING btree (due_id);


--
-- Name: idx_due_itens_due_nfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_itens_due_nfe ON demoexport.due_itens USING btree (due_id, nfe_saida_id);


--
-- Name: idx_due_itens_item_processo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_itens_item_processo_id ON demoexport.due_itens USING btree (item_processo_id);


--
-- Name: idx_due_nfe_saida_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_nfe_saida_id ON demoexport.due USING btree (nfe_saida_id);


--
-- Name: idx_due_nfes_nfe_processo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_nfes_nfe_processo ON demoexport.due_nfes USING btree (nfe_saida_id, processo_id);


--
-- Name: idx_due_notas_ref_chave; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_notas_ref_chave ON demoexport.due_notas_ref USING btree (chave);


--
-- Name: idx_due_notas_ref_due_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_notas_ref_due_id ON demoexport.due_notas_ref USING btree (due_id);


--
-- Name: idx_due_notas_ref_due_item_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_notas_ref_due_item_id ON demoexport.due_notas_ref USING btree (due_item_id);


--
-- Name: idx_due_notas_ref_nota_entrada; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_notas_ref_nota_entrada ON demoexport.due_notas_ref USING btree (nota_entrada_id);


--
-- Name: idx_due_processo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_processo_id ON demoexport.due USING btree (processo_id);


--
-- Name: idx_due_ruc; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_ruc ON demoexport.due USING btree (ruc);


--
-- Name: idx_due_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_due_status ON demoexport.due USING btree (status);


--
-- Name: idx_emails_enviados_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_emails_enviados_criado_em ON demoexport.emails_enviados USING btree (criado_em DESC);


--
-- Name: idx_emails_enviados_nfe_saida_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_emails_enviados_nfe_saida_id ON demoexport.emails_enviados USING btree (nfe_saida_id);


--
-- Name: idx_envios_contador_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_criado_em ON demoexport.envios_contador USING btree (criado_em DESC);


--
-- Name: idx_envios_contador_data_ate; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_data_ate ON demoexport.envios_contador USING btree (data_ate DESC) WHERE ((status)::text = 'ENVIADO'::text);


--
-- Name: idx_envios_contador_enviado_por; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_enviado_por ON demoexport.envios_contador USING btree (enviado_por);


--
-- Name: idx_envios_contador_fornecedor_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_fornecedor_id ON demoexport.envios_contador USING btree (fornecedor_id);


--
-- Name: idx_envios_contador_mdfes_mdfe_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_mdfes_mdfe_id ON demoexport.envios_contador_mdfes USING btree (mdfe_id);


--
-- Name: idx_envios_contador_nfes_nfe_saida_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_envios_contador_nfes_nfe_saida_id ON demoexport.envios_contador_nfes USING btree (nfe_saida_id);


--
-- Name: idx_faturas_agregadas_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_faturas_agregadas_data ON demoexport.faturas_agregadas USING btree (data DESC);


--
-- Name: idx_faturas_agregadas_destinatario_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_faturas_agregadas_destinatario_id ON demoexport.faturas_agregadas USING btree (destinatario_id);


--
-- Name: idx_fin_baixas_pagar_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_pagar_data ON demoexport.fin_baixas_pagar USING btree (data);


--
-- Name: idx_fin_baixas_pagar_estorno; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_pagar_estorno ON demoexport.fin_baixas_pagar USING btree (estorno_de) WHERE (estorno_de IS NOT NULL);


--
-- Name: idx_fin_baixas_pagar_lancto; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_pagar_lancto ON demoexport.fin_baixas_pagar USING btree (id_lancamento_caixa);


--
-- Name: idx_fin_baixas_pagar_parcela; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_pagar_parcela ON demoexport.fin_baixas_pagar USING btree (id_parcela);


--
-- Name: idx_fin_baixas_receber_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_receber_data ON demoexport.fin_baixas_receber USING btree (data);


--
-- Name: idx_fin_baixas_receber_estorno; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_receber_estorno ON demoexport.fin_baixas_receber USING btree (estorno_de) WHERE (estorno_de IS NOT NULL);


--
-- Name: idx_fin_baixas_receber_lancto; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_receber_lancto ON demoexport.fin_baixas_receber USING btree (id_lancamento_caixa);


--
-- Name: idx_fin_baixas_receber_parcela; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_baixas_receber_parcela ON demoexport.fin_baixas_receber USING btree (id_parcela);


--
-- Name: idx_fin_centro_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_centro_ativo ON demoexport.fin_centro_custo USING btree (ativo);


--
-- Name: idx_fin_cli_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cli_ativo ON demoexport.fin_clientes USING btree (ativo);


--
-- Name: idx_fin_cli_nome; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cli_nome ON demoexport.fin_clientes USING btree (nome_razao);


--
-- Name: idx_fin_cp_centro_custo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cp_centro_custo ON demoexport.fin_contas_pagar USING btree (id_centro_custo);


--
-- Name: idx_fin_cp_fornecedor; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cp_fornecedor ON demoexport.fin_contas_pagar USING btree (id_fornecedor);


--
-- Name: idx_fin_cp_plano_contas; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cp_plano_contas ON demoexport.fin_contas_pagar USING btree (id_plano_contas);


--
-- Name: idx_fin_cp_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cp_status ON demoexport.fin_contas_pagar USING btree (status);


--
-- Name: idx_fin_cp_vencimento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cp_vencimento ON demoexport.fin_contas_pagar USING btree (data_vencimento);


--
-- Name: idx_fin_cr_centro_custo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cr_centro_custo ON demoexport.fin_contas_receber USING btree (id_centro_custo);


--
-- Name: idx_fin_cr_cliente; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cr_cliente ON demoexport.fin_contas_receber USING btree (id_cliente);


--
-- Name: idx_fin_cr_plano_contas; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cr_plano_contas ON demoexport.fin_contas_receber USING btree (id_plano_contas);


--
-- Name: idx_fin_cr_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cr_status ON demoexport.fin_contas_receber USING btree (status);


--
-- Name: idx_fin_cr_vencimento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_cr_vencimento ON demoexport.fin_contas_receber USING btree (data_vencimento);


--
-- Name: idx_fin_for_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_for_ativo ON demoexport.fin_fornecedores USING btree (ativo);


--
-- Name: idx_fin_for_nome; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_for_nome ON demoexport.fin_fornecedores USING btree (nome_razao);


--
-- Name: idx_fin_plano_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_plano_ativo ON demoexport.fin_plano_contas USING btree (ativo);


--
-- Name: idx_fin_plano_pai; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_plano_pai ON demoexport.fin_plano_contas USING btree (id_pai);


--
-- Name: idx_fin_plano_tipo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_plano_tipo ON demoexport.fin_plano_contas USING btree (tipo);


--
-- Name: idx_fin_pp_conta; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pp_conta ON demoexport.fin_parcelas_pagar USING btree (id_conta_pagar);


--
-- Name: idx_fin_pp_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pp_status ON demoexport.fin_parcelas_pagar USING btree (status);


--
-- Name: idx_fin_pp_vencimento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pp_vencimento ON demoexport.fin_parcelas_pagar USING btree (data_vencimento);


--
-- Name: idx_fin_pr_conta; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pr_conta ON demoexport.fin_parcelas_receber USING btree (id_conta_receber);


--
-- Name: idx_fin_pr_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pr_status ON demoexport.fin_parcelas_receber USING btree (status);


--
-- Name: idx_fin_pr_vencimento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fin_pr_vencimento ON demoexport.fin_parcelas_receber USING btree (data_vencimento);


--
-- Name: idx_fornecedores_cnpj; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fornecedores_cnpj ON demoexport.fornecedores USING btree (cnpj);


--
-- Name: idx_fornecedores_nome_trgm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_fornecedores_nome_trgm ON demoexport.fornecedores USING gin (nome public.gin_trgm_ops);


--
-- Name: idx_itens_processo_ncm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_itens_processo_ncm ON demoexport.itens_processo USING btree (ncm);


--
-- Name: idx_itens_processo_processo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_itens_processo_processo_id ON demoexport.itens_processo USING btree (processo_id);


--
-- Name: idx_itens_processo_produto_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_itens_processo_produto_id ON demoexport.itens_processo USING btree (produto_id);


--
-- Name: idx_lc_lanc_conta_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_lc_lanc_conta_data ON demoexport.livro_caixa_lancamentos USING btree (conta_id, data, id);


--
-- Name: idx_lc_lanc_origem; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_lc_lanc_origem ON demoexport.livro_caixa_lancamentos USING btree (origem, id_parcela_origem);


--
-- Name: idx_mdfe_chave; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_chave ON demoexport.mdfe USING btree (chave);


--
-- Name: idx_mdfe_cond_mdfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_cond_mdfe ON demoexport.mdfe_condutores USING btree (mdfe_id);


--
-- Name: idx_mdfe_cond_motorista; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_cond_motorista ON demoexport.mdfe_condutores USING btree (motorista_id);


--
-- Name: idx_mdfe_doc_mdfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_doc_mdfe ON demoexport.mdfe_documentos USING btree (mdfe_id);


--
-- Name: idx_mdfe_doc_mun; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_doc_mun ON demoexport.mdfe_documentos USING btree (municipio_descarga_id);


--
-- Name: idx_mdfe_doc_nfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_doc_nfe ON demoexport.mdfe_documentos USING btree (nfe_saida_id);


--
-- Name: idx_mdfe_ev_mdfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_ev_mdfe ON demoexport.mdfe_eventos USING btree (mdfe_id, data_evento DESC);


--
-- Name: idx_mdfe_ev_usuario; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_ev_usuario ON demoexport.mdfe_eventos USING btree (usuario_id);


--
-- Name: idx_mdfe_mun_carga; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_mun_carga ON demoexport.mdfe USING btree (municipio_carga_id);


--
-- Name: idx_mdfe_mun_descarga; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_mun_descarga ON demoexport.mdfe USING btree (municipio_descarga_id);


--
-- Name: idx_mdfe_mun_encerr; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_mun_encerr ON demoexport.mdfe USING btree (encerrado_municipio_id);


--
-- Name: idx_mdfe_pendente_encerrar; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_pendente_encerrar ON demoexport.mdfe USING btree (data_emissao DESC) WHERE (((status)::text = 'AUTORIZADO'::text) AND (encerrado_em IS NULL));


--
-- Name: idx_mdfe_reboques_veiculo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_reboques_veiculo ON demoexport.mdfe_reboques USING btree (veiculo_id);


--
-- Name: idx_mdfe_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_status ON demoexport.mdfe USING btree (status);


--
-- Name: idx_mdfe_transportadora; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_transportadora ON demoexport.mdfe USING btree (transportadora_id);


--
-- Name: idx_mdfe_veiculo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mdfe_veiculo ON demoexport.mdfe USING btree (veiculo_id);


--
-- Name: idx_memorandos_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_memorandos_criado_em ON demoexport.memorandos USING btree (criado_em DESC);


--
-- Name: idx_memorandos_fornecedor_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_memorandos_fornecedor_id ON demoexport.memorandos USING btree (fornecedor_id);


--
-- Name: idx_memorandos_referencia; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_memorandos_referencia ON demoexport.memorandos USING btree (referencia);


--
-- Name: idx_mic_cliente_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_cliente_id ON demoexport.mic USING btree (cliente_id);


--
-- Name: idx_mic_crt_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_crt_id ON demoexport.mic USING btree (crt_id);


--
-- Name: idx_mic_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_data ON demoexport.mic USING btree (data DESC);


--
-- Name: idx_mic_manif_cct_enviado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_manif_cct_enviado_em ON demoexport.mic_manifestacoes_cct USING btree (enviado_em DESC);


--
-- Name: idx_mic_manif_cct_mic_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_manif_cct_mic_id ON demoexport.mic_manifestacoes_cct USING btree (mic_id);


--
-- Name: idx_mic_manif_cct_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_manif_cct_status ON demoexport.mic_manifestacoes_cct USING btree (status);


--
-- Name: idx_mic_manif_cct_transportadora_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_manif_cct_transportadora_id ON demoexport.mic_manifestacoes_cct USING btree (transportadora_id);


--
-- Name: idx_mic_motoristas_mic_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_motoristas_mic_id ON demoexport.mic_motoristas USING btree (mic_id);


--
-- Name: idx_mic_motoristas_motorista_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_motoristas_motorista_id ON demoexport.mic_motoristas USING btree (motorista_id);


--
-- Name: idx_mic_nfes_saida_nfe; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX idx_mic_nfes_saida_nfe ON demoexport.mic_nfes_saida USING btree (nfe_saida_id);


--
-- Name: idx_mic_nfes_saida_nfe_saida_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_nfes_saida_nfe_saida_id ON demoexport.mic_nfes_saida USING btree (nfe_saida_id);


--
-- Name: idx_mic_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_numero ON demoexport.mic USING btree (numero);


--
-- Name: idx_mic_tipo_volume_codigo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_tipo_volume_codigo ON demoexport.mic USING btree (tipo_volume_codigo);


--
-- Name: idx_mic_transportadora_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_transportadora_id ON demoexport.mic USING btree (transportadora_id);


--
-- Name: idx_mic_veiculos_mic_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_veiculos_mic_id ON demoexport.mic_veiculos USING btree (mic_id);


--
-- Name: idx_mic_veiculos_veiculo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_mic_veiculos_veiculo_id ON demoexport.mic_veiculos USING btree (veiculo_id);


--
-- Name: idx_motoristas_cpf; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_motoristas_cpf ON demoexport.motoristas USING btree (cpf);


--
-- Name: idx_motoristas_nome; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_motoristas_nome ON demoexport.motoristas USING btree (nome);


--
-- Name: idx_nei_codigo_fornecedor; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nei_codigo_fornecedor ON demoexport.notas_entrada_itens USING btree (codigo_fornecedor);


--
-- Name: idx_nfes_saida_acbr_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_acbr_id ON demoexport.nfes_saida USING btree (acbr_id);


--
-- Name: idx_nfes_saida_chave_acesso; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_chave_acesso ON demoexport.nfes_saida USING btree (chave_acesso);


--
-- Name: idx_nfes_saida_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_criado_em ON demoexport.nfes_saida USING btree (criado_em DESC);


--
-- Name: idx_nfes_saida_processo_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX idx_nfes_saida_processo_ativo ON demoexport.nfes_saida USING btree (processo_id) WHERE (((tipo)::text = 'EXPORTACAO'::text) AND ((status)::text = ANY ((ARRAY['PROCESSANDO'::character varying, 'AUTORIZADA'::character varying])::text[])));


--
-- Name: idx_nfes_saida_processo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_processo_id ON demoexport.nfes_saida USING btree (processo_id);


--
-- Name: idx_nfes_saida_status_pending; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_status_pending ON demoexport.nfes_saida USING btree (status) WHERE ((status)::text = 'PENDING_ACBR'::text);


--
-- Name: idx_nfes_saida_tipo_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_tipo_status ON demoexport.nfes_saida USING btree (tipo, status);


--
-- Name: idx_nfes_saida_venda_local_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_nfes_saida_venda_local_id ON demoexport.nfes_saida USING btree (venda_local_id);


--
-- Name: idx_notas_entrada_conta_pagar_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_conta_pagar_id ON demoexport.notas_entrada USING btree (conta_pagar_id);


--
-- Name: idx_notas_entrada_data_emissao; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_data_emissao ON demoexport.notas_entrada USING btree (data_emissao DESC);


--
-- Name: idx_notas_entrada_emitente_cnpj; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_emitente_cnpj ON demoexport.notas_entrada USING btree (emitente_cnpj);


--
-- Name: idx_notas_entrada_fornecedor_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_fornecedor_id ON demoexport.notas_entrada USING btree (fornecedor_id);


--
-- Name: idx_notas_entrada_itens_ncm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_itens_ncm ON demoexport.notas_entrada_itens USING btree (ncm);


--
-- Name: idx_notas_entrada_itens_nota_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_itens_nota_id ON demoexport.notas_entrada_itens USING btree (nota_entrada_id);


--
-- Name: idx_notas_entrada_itens_produto_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_itens_produto_id ON demoexport.notas_entrada_itens USING btree (produto_id);


--
-- Name: idx_notas_entrada_nsu; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_nsu ON demoexport.notas_entrada USING btree (nsu) WHERE (nsu IS NOT NULL);


--
-- Name: idx_notas_entrada_origem; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_origem ON demoexport.notas_entrada USING btree (origem);


--
-- Name: idx_notas_entrada_sem_manifestacao; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_notas_entrada_sem_manifestacao ON demoexport.notas_entrada USING btree (criado_em DESC) WHERE (manifestacao IS NULL);


--
-- Name: idx_processo_documentos_marcado_por; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processo_documentos_marcado_por ON demoexport.processo_documentos USING btree (marcado_por);


--
-- Name: idx_processo_documentos_tipo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processo_documentos_tipo ON demoexport.processo_documentos USING btree (tipo_documento_codigo);


--
-- Name: idx_processos_ativo_criado; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_ativo_criado ON demoexport.processos USING btree (criado_em DESC, data DESC) WHERE ativo;


--
-- Name: idx_processos_cliente_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_cliente_id ON demoexport.processos USING btree (cliente_id);


--
-- Name: idx_processos_corredor_codigo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_corredor_codigo ON demoexport.processos USING btree (corredor_codigo);


--
-- Name: idx_processos_criado_em; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_criado_em ON demoexport.processos USING btree (criado_em DESC);


--
-- Name: idx_processos_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_data ON demoexport.processos USING btree (data DESC);


--
-- Name: idx_processos_fatura_agregada_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_fatura_agregada_id ON demoexport.processos USING btree (fatura_agregada_id);


--
-- Name: idx_processos_incoterm_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_incoterm_id ON demoexport.processos USING btree (incoterm_id);


--
-- Name: idx_processos_memorando_ativo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_memorando_ativo ON demoexport.processos USING btree (memorando_id) WHERE ativo;


--
-- Name: idx_processos_memorando_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_memorando_id ON demoexport.processos USING btree (memorando_id);


--
-- Name: idx_processos_modal; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_modal ON demoexport.processos USING btree (modal);


--
-- Name: idx_processos_pais_destino_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_pais_destino_id ON demoexport.processos USING btree (pais_destino_id);


--
-- Name: idx_processos_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_status ON demoexport.processos USING btree (status);


--
-- Name: idx_processos_transportadora_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_transportadora_id ON demoexport.processos USING btree (transportadora_id);


--
-- Name: idx_processos_veiculo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_processos_veiculo_id ON demoexport.processos USING btree (veiculo_id);


--
-- Name: idx_produtos_codigo_barras; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_produtos_codigo_barras ON demoexport.produtos USING btree (codigo_barras);


--
-- Name: idx_produtos_fornecedor_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_produtos_fornecedor_id ON demoexport.produtos USING btree (fornecedor_id);


--
-- Name: idx_proforma_itens_pf; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proforma_itens_pf ON demoexport.proforma_itens USING btree (proforma_id);


--
-- Name: idx_proformas_ano_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proformas_ano_numero ON demoexport.proformas USING btree (ano DESC, numero DESC);


--
-- Name: idx_proformas_importador; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proformas_importador ON demoexport.proformas USING btree (importador_id);


--
-- Name: idx_proformas_incoterm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proformas_incoterm ON demoexport.proformas USING btree (incoterm_id);


--
-- Name: idx_proformas_moeda; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proformas_moeda ON demoexport.proformas USING btree (moeda_id);


--
-- Name: idx_proprev_proprietario; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proprev_proprietario ON demoexport.proprietarios_revisao USING btree (proprietario_id);


--
-- Name: idx_proprev_resolvido_por; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_proprev_resolvido_por ON demoexport.proprietarios_revisao USING btree (resolvido_por);


--
-- Name: idx_propv_pais; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_propv_pais ON demoexport.proprietarios_veiculo USING btree (pais_id);


--
-- Name: idx_transportadoras_cnpj; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_transportadoras_cnpj ON demoexport.transportadoras USING btree (cnpj);


--
-- Name: idx_transportadoras_nome; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_transportadoras_nome ON demoexport.transportadoras USING btree (nome);


--
-- Name: idx_usuarios_nome; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_usuarios_nome ON demoexport.usuarios USING btree (lower((nome)::text), lower((sobrenome)::text));


--
-- Name: idx_veiculos_motorista_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_motorista_id ON demoexport.veiculos USING btree (motorista_id);


--
-- Name: idx_veiculos_placa; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_placa ON demoexport.veiculos USING btree (placa);


--
-- Name: idx_veiculos_proprietario; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_proprietario ON demoexport.veiculos USING btree (proprietario_id);


--
-- Name: idx_veiculos_proprietario_pais_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_proprietario_pais_id ON demoexport.veiculos USING btree (proprietario_pais_id);


--
-- Name: idx_veiculos_reboque_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_reboque_id ON demoexport.veiculos USING btree (reboque_id);


--
-- Name: idx_veiculos_semi_reboque_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_semi_reboque_id ON demoexport.veiculos USING btree (semi_reboque_id);


--
-- Name: idx_veiculos_tipo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_tipo ON demoexport.veiculos USING btree (tipo);


--
-- Name: idx_veiculos_transportadora_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_veiculos_transportadora_id ON demoexport.veiculos USING btree (transportadora_id);


--
-- Name: idx_vendas_locais_chave_ref; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_chave_ref ON demoexport.vendas_locais USING btree (chave_referenciada) WHERE (chave_referenciada IS NOT NULL);


--
-- Name: idx_vendas_locais_cliente_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_cliente_id ON demoexport.vendas_locais USING btree (cliente_id);


--
-- Name: idx_vendas_locais_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_data ON demoexport.vendas_locais USING btree (data DESC);


--
-- Name: idx_vendas_locais_finalidade; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_finalidade ON demoexport.vendas_locais USING btree (finalidade);


--
-- Name: idx_vendas_locais_itens_processo_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_itens_processo_id ON demoexport.vendas_locais_itens USING btree (venda_id);


--
-- Name: idx_vendas_locais_itens_produto_id; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_itens_produto_id ON demoexport.vendas_locais_itens USING btree (produto_id);


--
-- Name: idx_vendas_locais_itens_venda; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_itens_venda ON demoexport.vendas_locais_itens USING btree (venda_id);


--
-- Name: idx_vendas_locais_status; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX idx_vendas_locais_status ON demoexport.vendas_locais USING btree (status);


--
-- Name: ix_nfe_eventos_nfe_saida; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX ix_nfe_eventos_nfe_saida ON demoexport.nfe_eventos USING btree (nfe_saida_id);


--
-- Name: ix_nfe_eventos_nfe_tipo_data; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE INDEX ix_nfe_eventos_nfe_tipo_data ON demoexport.nfe_eventos USING btree (nfe_saida_id, tipo, criado_em DESC);


--
-- Name: unq_chaveamento_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_chaveamento_numero ON demoexport.chaveamentos USING btree (numero);


--
-- Name: unq_chaveamento_processo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_chaveamento_processo ON demoexport.chaveamento_processos USING btree (processo_id);


--
-- Name: unq_config_cct_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_cct_singleton ON demoexport.config_cct USING btree (singleton);


--
-- Name: unq_config_certificado_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_certificado_singleton ON demoexport.config_certificado USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_due_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_due_singleton ON demoexport.config_due USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_email_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_email_singleton ON demoexport.config_email USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_emitente_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_emitente_singleton ON demoexport.config_emitente USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_mdfe_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_mdfe_singleton ON demoexport.config_mdfe USING btree (singleton);


--
-- Name: unq_config_nfe_singleton; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_config_nfe_singleton ON demoexport.config_nfe USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_consumo_entrada_export; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_consumo_entrada_export ON demoexport.consumo_entrada USING btree (nota_entrada_item_id, item_processo_id) WHERE ((origem)::text = 'EXPORT'::text);


--
-- Name: unq_consumo_entrada_interno; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_consumo_entrada_interno ON demoexport.consumo_entrada USING btree (nota_entrada_item_id, item_venda_local_id) WHERE ((origem)::text = 'INTERNO'::text);


--
-- Name: unq_due_nfes_nfe_viva; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_due_nfes_nfe_viva ON demoexport.due_nfes USING btree (nfe_saida_id, ambiente) WHERE viva;


--
-- Name: INDEX unq_due_nfes_nfe_viva; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON INDEX demoexport.unq_due_nfes_nfe_viva IS '1 NF-e em no máximo 1 DU-E viva por ambiente (IN RFB 1.702 art.15 §3º / DUEX-ER0148). Nome mapeado no app (conflitoDeViva).';


--
-- Name: unq_due_nfes_processo_viva; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_due_nfes_processo_viva ON demoexport.due_nfes USING btree (processo_id, ambiente) WHERE viva;


--
-- Name: INDEX unq_due_nfes_processo_viva; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON INDEX demoexport.unq_due_nfes_processo_viva IS '1 processo em no máximo 1 DU-E viva por ambiente. Nome mapeado no app (conflitoDeViva).';


--
-- Name: unq_due_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_due_numero ON demoexport.due USING btree (numero) WHERE (numero IS NOT NULL);


--
-- Name: unq_due_processo_viva; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_due_processo_viva ON demoexport.due USING btree (processo_id, ambiente) WHERE viva;


--
-- Name: INDEX unq_due_processo_viva; Type: COMMENT; Schema: demoexport; Owner: -
--

COMMENT ON INDEX demoexport.unq_due_processo_viva IS 'LEGADO (due.processo_id, modelo 1 DU-E = 1 processo): 1 processo em no máximo 1 DU-E viva por ambiente. Sai na FASE 2.';


--
-- Name: unq_mic_manif_cct_viva; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_mic_manif_cct_viva ON demoexport.mic_manifestacoes_cct USING btree (mic_id, ambiente) WHERE viva;


--
-- Name: unq_processos_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_processos_numero ON demoexport.processos USING btree (numero);


--
-- Name: unq_processos_numero_nota; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX unq_processos_numero_nota ON demoexport.processos USING btree (numero_nota) WHERE (numero_nota IS NOT NULL);


--
-- Name: uq_clientes_documento; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_clientes_documento ON demoexport.clientes USING btree (documento) WHERE ((documento IS NOT NULL) AND ((documento)::text <> ''::text));


--
-- Name: uq_crt_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_crt_numero ON demoexport.crt USING btree (numero) WHERE (numero IS NOT NULL);


--
-- Name: uq_due_conciliacao_adotada_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_due_conciliacao_adotada_numero ON demoexport.due_conciliacao USING btree (numero_portal) WHERE (resultado = 'ADOTADA'::text);


--
-- Name: uq_fornecedores_cnpj; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_fornecedores_cnpj ON demoexport.fornecedores USING btree (cnpj) WHERE ((cnpj IS NOT NULL) AND ((cnpj)::text <> ''::text));


--
-- Name: uq_mic_numero; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_mic_numero ON demoexport.mic USING btree (numero) WHERE (numero IS NOT NULL);


--
-- Name: uq_motoristas_cpf; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_motoristas_cpf ON demoexport.motoristas USING btree (cpf) WHERE ((cpf IS NOT NULL) AND ((cpf)::text <> ''::text));


--
-- Name: uq_motoristas_cpf_norm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_motoristas_cpf_norm ON demoexport.motoristas USING btree (regexp_replace((COALESCE(cpf, ''::character varying))::text, '[^0-9]'::text, ''::text, 'g'::text)) WHERE (regexp_replace((COALESCE(cpf, ''::character varying))::text, '[^0-9]'::text, ''::text, 'g'::text) <> ''::text);


--
-- Name: uq_nfes_saida_numero_export_vivo; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_nfes_saida_numero_export_vivo ON demoexport.nfes_saida USING btree (numero) WHERE (((tipo)::text = 'EXPORTACAO'::text) AND ((status)::text = ANY ((ARRAY['AUTORIZADA'::character varying, 'PROCESSANDO'::character varying])::text[])) AND (numero IS NOT NULL));


--
-- Name: uq_propv_doc_chave; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_propv_doc_chave ON demoexport.proprietarios_veiculo USING btree (doc_chave);


--
-- Name: uq_transportadoras_cnpj; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_transportadoras_cnpj ON demoexport.transportadoras USING btree (cnpj) WHERE ((cnpj IS NOT NULL) AND ((cnpj)::text <> ''::text));


--
-- Name: uq_veiculos_placa; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_veiculos_placa ON demoexport.veiculos USING btree (placa) WHERE ((placa IS NOT NULL) AND ((placa)::text <> ''::text));


--
-- Name: uq_veiculos_placa_norm; Type: INDEX; Schema: demoexport; Owner: -
--

CREATE UNIQUE INDEX uq_veiculos_placa_norm ON demoexport.veiculos USING btree (upper(regexp_replace((placa)::text, '[^A-Za-z0-9]'::text, ''::text, 'g'::text))) WHERE (upper(regexp_replace((placa)::text, '[^A-Za-z0-9]'::text, ''::text, 'g'::text)) <> ''::text);


--
-- Name: due_nfes trg_due_nfes_viva; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_due_nfes_viva BEFORE INSERT OR UPDATE ON demoexport.due_nfes FOR EACH ROW EXECUTE FUNCTION demoexport.due_nfes_deriva_viva();


--
-- Name: due trg_due_propaga_viva; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_due_propaga_viva AFTER UPDATE OF status, ambiente ON demoexport.due FOR EACH ROW WHEN (((old.viva IS DISTINCT FROM new.viva) OR ((old.ambiente)::text IS DISTINCT FROM (new.ambiente)::text))) EXECUTE FUNCTION demoexport.due_propaga_viva();


--
-- Name: fin_centro_custo trg_fin_centro_atualizado; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_fin_centro_atualizado BEFORE UPDATE ON demoexport.fin_centro_custo FOR EACH ROW EXECUTE FUNCTION demoexport.atualizar_timestamp();


--
-- Name: fin_contas_pagar trg_fin_cp_atualizado; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_fin_cp_atualizado BEFORE UPDATE ON demoexport.fin_contas_pagar FOR EACH ROW EXECUTE FUNCTION demoexport.atualizar_timestamp();


--
-- Name: fin_contas_receber trg_fin_cr_atualizado; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_fin_cr_atualizado BEFORE UPDATE ON demoexport.fin_contas_receber FOR EACH ROW EXECUTE FUNCTION demoexport.atualizar_timestamp();


--
-- Name: fin_plano_contas trg_fin_plano_atualizado; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_fin_plano_atualizado BEFORE UPDATE ON demoexport.fin_plano_contas FOR EACH ROW EXECUTE FUNCTION demoexport.atualizar_timestamp();


--
-- Name: mic_manifestacoes_cct trg_mic_manif_cct_guarda; Type: TRIGGER; Schema: demoexport; Owner: -
--

CREATE TRIGGER trg_mic_manif_cct_guarda BEFORE DELETE OR UPDATE ON demoexport.mic_manifestacoes_cct FOR EACH ROW EXECUTE FUNCTION demoexport.mic_manif_cct_guarda();


--
-- Name: chaveamento_processos chaveamento_processos_chaveamento_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.chaveamento_processos
    ADD CONSTRAINT chaveamento_processos_chaveamento_id_fkey FOREIGN KEY (chaveamento_id) REFERENCES demoexport.chaveamentos(id) ON DELETE CASCADE;


--
-- Name: chaveamento_processos chaveamento_processos_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.chaveamento_processos
    ADD CONSTRAINT chaveamento_processos_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id);


--
-- Name: config_cct config_cct_tipo_volume_padrao_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_cct
    ADD CONSTRAINT config_cct_tipo_volume_padrao_fkey FOREIGN KEY (tipo_volume_padrao) REFERENCES public.tipos_embalagem(codigo);


--
-- Name: config_mdfe config_mdfe_municipio_descarga_padrao_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.config_mdfe
    ADD CONSTRAINT config_mdfe_municipio_descarga_padrao_id_fkey FOREIGN KEY (municipio_descarga_padrao_id) REFERENCES public.cidades(id);


--
-- Name: consumo_entrada consumo_entrada_item_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.consumo_entrada
    ADD CONSTRAINT consumo_entrada_item_processo_id_fkey FOREIGN KEY (item_processo_id) REFERENCES demoexport.itens_processo(id) ON DELETE CASCADE;


--
-- Name: consumo_entrada consumo_entrada_item_venda_local_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.consumo_entrada
    ADD CONSTRAINT consumo_entrada_item_venda_local_id_fkey FOREIGN KEY (item_venda_local_id) REFERENCES demoexport.vendas_locais_itens(id) ON DELETE CASCADE;


--
-- Name: consumo_entrada consumo_entrada_nota_entrada_item_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.consumo_entrada
    ADD CONSTRAINT consumo_entrada_nota_entrada_item_id_fkey FOREIGN KEY (nota_entrada_item_id) REFERENCES demoexport.notas_entrada_itens(id) ON DELETE RESTRICT;


--
-- Name: crt crt_cliente_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.crt
    ADD CONSTRAINT crt_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES demoexport.clientes(id);


--
-- Name: crt crt_memorando_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.crt
    ADD CONSTRAINT crt_memorando_id_fkey FOREIGN KEY (memorando_id) REFERENCES demoexport.memorandos(id);


--
-- Name: crt crt_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.crt
    ADD CONSTRAINT crt_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: documentos_emitente documentos_emitente_tipo_documento_codigo_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.documentos_emitente
    ADD CONSTRAINT documentos_emitente_tipo_documento_codigo_fkey FOREIGN KEY (tipo_documento_codigo) REFERENCES public.tipos_documento_fiscal(codigo);


--
-- Name: due_conciliacao due_conciliacao_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_conciliacao
    ADD CONSTRAINT due_conciliacao_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE SET NULL;


--
-- Name: due_conciliacao due_conciliacao_fatura_agregada_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_conciliacao
    ADD CONSTRAINT due_conciliacao_fatura_agregada_id_fkey FOREIGN KEY (fatura_agregada_id) REFERENCES demoexport.faturas_agregadas(id) ON DELETE SET NULL;


--
-- Name: due_conciliacao due_conciliacao_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_conciliacao
    ADD CONSTRAINT due_conciliacao_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id) ON DELETE SET NULL;


--
-- Name: due_eventos due_eventos_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_eventos
    ADD CONSTRAINT due_eventos_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE CASCADE;


--
-- Name: due_itens due_itens_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_itens
    ADD CONSTRAINT due_itens_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE CASCADE;


--
-- Name: due_itens due_itens_item_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_itens
    ADD CONSTRAINT due_itens_item_processo_id_fkey FOREIGN KEY (item_processo_id) REFERENCES demoexport.itens_processo(id);


--
-- Name: due_lpco due_lpco_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_lpco
    ADD CONSTRAINT due_lpco_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE CASCADE;


--
-- Name: due due_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due
    ADD CONSTRAINT due_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id);


--
-- Name: due_nfes due_nfes_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_nfes
    ADD CONSTRAINT due_nfes_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE CASCADE;


--
-- Name: due_notas_ref due_notas_ref_due_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_notas_ref
    ADD CONSTRAINT due_notas_ref_due_id_fkey FOREIGN KEY (due_id) REFERENCES demoexport.due(id) ON DELETE CASCADE;


--
-- Name: due_notas_ref due_notas_ref_due_item_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_notas_ref
    ADD CONSTRAINT due_notas_ref_due_item_id_fkey FOREIGN KEY (due_item_id) REFERENCES demoexport.due_itens(id) ON DELETE CASCADE;


--
-- Name: due_notas_ref due_notas_ref_nota_entrada_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_notas_ref
    ADD CONSTRAINT due_notas_ref_nota_entrada_id_fkey FOREIGN KEY (nota_entrada_id) REFERENCES demoexport.notas_entrada(id);


--
-- Name: due due_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due
    ADD CONSTRAINT due_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id) ON DELETE RESTRICT;


--
-- Name: emails_enviados emails_enviados_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.emails_enviados
    ADD CONSTRAINT emails_enviados_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id) ON DELETE SET NULL;


--
-- Name: envios_contador envios_contador_enviado_por_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador
    ADD CONSTRAINT envios_contador_enviado_por_fkey FOREIGN KEY (enviado_por) REFERENCES demoexport.usuarios(id) ON DELETE SET NULL;


--
-- Name: envios_contador envios_contador_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador
    ADD CONSTRAINT envios_contador_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES demoexport.fornecedores(id) ON DELETE RESTRICT;


--
-- Name: envios_contador_mdfes envios_contador_mdfes_envio_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_mdfes
    ADD CONSTRAINT envios_contador_mdfes_envio_id_fkey FOREIGN KEY (envio_id) REFERENCES demoexport.envios_contador(id) ON DELETE CASCADE;


--
-- Name: envios_contador_mdfes envios_contador_mdfes_mdfe_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_mdfes
    ADD CONSTRAINT envios_contador_mdfes_mdfe_id_fkey FOREIGN KEY (mdfe_id) REFERENCES demoexport.mdfe(id) ON DELETE RESTRICT;


--
-- Name: envios_contador_nfes envios_contador_nfes_envio_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_nfes
    ADD CONSTRAINT envios_contador_nfes_envio_id_fkey FOREIGN KEY (envio_id) REFERENCES demoexport.envios_contador(id) ON DELETE CASCADE;


--
-- Name: envios_contador_nfes envios_contador_nfes_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.envios_contador_nfes
    ADD CONSTRAINT envios_contador_nfes_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id) ON DELETE RESTRICT;


--
-- Name: faturas_agregadas faturas_agregadas_destinatario_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.faturas_agregadas
    ADD CONSTRAINT faturas_agregadas_destinatario_id_fkey FOREIGN KEY (destinatario_id) REFERENCES demoexport.clientes(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_centro_custo_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_centro_custo_fkey FOREIGN KEY (id_centro_custo) REFERENCES demoexport.fin_centro_custo(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_fornecedor_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_fornecedor_fkey FOREIGN KEY (id_fornecedor) REFERENCES demoexport.fin_fornecedores(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_plano_contas_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_plano_contas_fkey FOREIGN KEY (id_plano_contas) REFERENCES demoexport.fin_plano_contas(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_centro_custo_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_centro_custo_fkey FOREIGN KEY (id_centro_custo) REFERENCES demoexport.fin_centro_custo(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_cliente_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_cliente_fkey FOREIGN KEY (id_cliente) REFERENCES demoexport.fin_clientes(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_plano_contas_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_plano_contas_fkey FOREIGN KEY (id_plano_contas) REFERENCES demoexport.fin_plano_contas(id);


--
-- Name: fin_parcelas_pagar fin_parcelas_pagar_id_conta_pagar_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_pagar
    ADD CONSTRAINT fin_parcelas_pagar_id_conta_pagar_fkey FOREIGN KEY (id_conta_pagar) REFERENCES demoexport.fin_contas_pagar(id) ON DELETE CASCADE;


--
-- Name: fin_parcelas_receber fin_parcelas_receber_id_conta_receber_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_parcelas_receber
    ADD CONSTRAINT fin_parcelas_receber_id_conta_receber_fkey FOREIGN KEY (id_conta_receber) REFERENCES demoexport.fin_contas_receber(id) ON DELETE CASCADE;


--
-- Name: fin_plano_contas fin_plano_contas_id_pai_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_id_pai_fkey FOREIGN KEY (id_pai) REFERENCES demoexport.fin_plano_contas(id);


--
-- Name: due fk_due_crt; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due
    ADD CONSTRAINT fk_due_crt FOREIGN KEY (crt_id) REFERENCES demoexport.crt(id) ON DELETE RESTRICT;


--
-- Name: due_itens fk_due_itens_due_nfe; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_itens
    ADD CONSTRAINT fk_due_itens_due_nfe FOREIGN KEY (due_id, nfe_saida_id) REFERENCES demoexport.due_nfes(due_id, nfe_saida_id) ON DELETE CASCADE;


--
-- Name: due_nfes fk_due_nfes_nfe_processo; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.due_nfes
    ADD CONSTRAINT fk_due_nfes_nfe_processo FOREIGN KEY (nfe_saida_id, processo_id) REFERENCES demoexport.nfes_saida(id, processo_id) ON DELETE RESTRICT;


--
-- Name: mdfe fk_mdfe_municipio_descarga; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT fk_mdfe_municipio_descarga FOREIGN KEY (municipio_descarga_id) REFERENCES public.cidades(id);


--
-- Name: mic fk_mic_crt; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic
    ADD CONSTRAINT fk_mic_crt FOREIGN KEY (crt_id) REFERENCES demoexport.crt(id) ON DELETE SET NULL;


--
-- Name: mic fk_mic_tipo_volume; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic
    ADD CONSTRAINT fk_mic_tipo_volume FOREIGN KEY (tipo_volume_codigo) REFERENCES public.tipos_embalagem(codigo);


--
-- Name: processos fk_processos_fatura_agregada; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT fk_processos_fatura_agregada FOREIGN KEY (fatura_agregada_id) REFERENCES demoexport.faturas_agregadas(id) ON DELETE SET NULL;


--
-- Name: proprietarios_revisao fk_proprev_proprietario; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_revisao
    ADD CONSTRAINT fk_proprev_proprietario FOREIGN KEY (proprietario_id) REFERENCES demoexport.proprietarios_veiculo(id) ON DELETE CASCADE;


--
-- Name: proprietarios_revisao fk_proprev_resolvido_por; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_revisao
    ADD CONSTRAINT fk_proprev_resolvido_por FOREIGN KEY (resolvido_por) REFERENCES demoexport.usuarios(id) ON DELETE SET NULL;


--
-- Name: proprietarios_veiculo fk_propv_pais; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proprietarios_veiculo
    ADD CONSTRAINT fk_propv_pais FOREIGN KEY (pais_id) REFERENCES public.paises(id);


--
-- Name: veiculos fk_veiculos_proprietario; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT fk_veiculos_proprietario FOREIGN KEY (proprietario_id) REFERENCES demoexport.proprietarios_veiculo(id) ON DELETE RESTRICT;


--
-- Name: veiculos fk_veiculos_proprietario_pais; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT fk_veiculos_proprietario_pais FOREIGN KEY (proprietario_pais_id) REFERENCES public.paises(id);


--
-- Name: itens_processo itens_processo_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.itens_processo
    ADD CONSTRAINT itens_processo_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id) ON DELETE CASCADE;


--
-- Name: itens_processo itens_processo_produto_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.itens_processo
    ADD CONSTRAINT itens_processo_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES demoexport.produtos(id);


--
-- Name: livro_caixa_lancamentos livro_caixa_lancamentos_conta_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.livro_caixa_lancamentos
    ADD CONSTRAINT livro_caixa_lancamentos_conta_id_fkey FOREIGN KEY (conta_id) REFERENCES demoexport.livro_caixa_contas(id);


--
-- Name: mdfe_condutores mdfe_condutores_mdfe_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_condutores
    ADD CONSTRAINT mdfe_condutores_mdfe_id_fkey FOREIGN KEY (mdfe_id) REFERENCES demoexport.mdfe(id) ON DELETE CASCADE;


--
-- Name: mdfe_condutores mdfe_condutores_motorista_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_condutores
    ADD CONSTRAINT mdfe_condutores_motorista_id_fkey FOREIGN KEY (motorista_id) REFERENCES demoexport.motoristas(id);


--
-- Name: mdfe_documentos mdfe_documentos_mdfe_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_documentos
    ADD CONSTRAINT mdfe_documentos_mdfe_id_fkey FOREIGN KEY (mdfe_id) REFERENCES demoexport.mdfe(id) ON DELETE CASCADE;


--
-- Name: mdfe_documentos mdfe_documentos_municipio_descarga_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_documentos
    ADD CONSTRAINT mdfe_documentos_municipio_descarga_id_fkey FOREIGN KEY (municipio_descarga_id) REFERENCES public.cidades(id);


--
-- Name: mdfe_documentos mdfe_documentos_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_documentos
    ADD CONSTRAINT mdfe_documentos_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id);


--
-- Name: mdfe mdfe_encerrado_municipio_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT mdfe_encerrado_municipio_id_fkey FOREIGN KEY (encerrado_municipio_id) REFERENCES public.cidades(id);


--
-- Name: mdfe_eventos mdfe_eventos_mdfe_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_eventos
    ADD CONSTRAINT mdfe_eventos_mdfe_id_fkey FOREIGN KEY (mdfe_id) REFERENCES demoexport.mdfe(id) ON DELETE CASCADE;


--
-- Name: mdfe_eventos mdfe_eventos_usuario_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_eventos
    ADD CONSTRAINT mdfe_eventos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES demoexport.usuarios(id) ON DELETE SET NULL;


--
-- Name: mdfe mdfe_municipio_carga_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT mdfe_municipio_carga_id_fkey FOREIGN KEY (municipio_carga_id) REFERENCES public.cidades(id);


--
-- Name: mdfe_reboques mdfe_reboques_mdfe_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_reboques
    ADD CONSTRAINT mdfe_reboques_mdfe_id_fkey FOREIGN KEY (mdfe_id) REFERENCES demoexport.mdfe(id) ON DELETE CASCADE;


--
-- Name: mdfe_reboques mdfe_reboques_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe_reboques
    ADD CONSTRAINT mdfe_reboques_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES demoexport.veiculos(id);


--
-- Name: mdfe mdfe_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT mdfe_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: mdfe mdfe_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mdfe
    ADD CONSTRAINT mdfe_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES demoexport.veiculos(id);


--
-- Name: memorandos memorandos_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.memorandos
    ADD CONSTRAINT memorandos_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES demoexport.fornecedores(id);


--
-- Name: mic mic_cliente_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic
    ADD CONSTRAINT mic_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES demoexport.clientes(id);


--
-- Name: mic_manifestacoes_cct mic_manifestacoes_cct_mic_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_manifestacoes_cct
    ADD CONSTRAINT mic_manifestacoes_cct_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES demoexport.mic(id) ON DELETE CASCADE;


--
-- Name: mic_manifestacoes_cct mic_manifestacoes_cct_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_manifestacoes_cct
    ADD CONSTRAINT mic_manifestacoes_cct_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: mic_motoristas mic_motoristas_mic_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_motoristas
    ADD CONSTRAINT mic_motoristas_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES demoexport.mic(id) ON DELETE CASCADE;


--
-- Name: mic_motoristas mic_motoristas_motorista_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_motoristas
    ADD CONSTRAINT mic_motoristas_motorista_id_fkey FOREIGN KEY (motorista_id) REFERENCES demoexport.motoristas(id);


--
-- Name: mic_nfes_saida mic_nfes_saida_mic_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES demoexport.mic(id) ON DELETE CASCADE;


--
-- Name: mic_nfes_saida mic_nfes_saida_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id) ON DELETE CASCADE;


--
-- Name: mic mic_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic
    ADD CONSTRAINT mic_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: mic_veiculos mic_veiculos_mic_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_veiculos
    ADD CONSTRAINT mic_veiculos_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES demoexport.mic(id) ON DELETE CASCADE;


--
-- Name: mic_veiculos mic_veiculos_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.mic_veiculos
    ADD CONSTRAINT mic_veiculos_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES demoexport.veiculos(id);


--
-- Name: nfe_eventos nfe_eventos_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfe_eventos
    ADD CONSTRAINT nfe_eventos_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES demoexport.nfes_saida(id) ON DELETE CASCADE;


--
-- Name: nfes_saida nfes_saida_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfes_saida
    ADD CONSTRAINT nfes_saida_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id);


--
-- Name: nfes_saida nfes_saida_venda_local_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.nfes_saida
    ADD CONSTRAINT nfes_saida_venda_local_id_fkey FOREIGN KEY (venda_local_id) REFERENCES demoexport.vendas_locais(id);


--
-- Name: notas_entrada notas_entrada_conta_pagar_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada
    ADD CONSTRAINT notas_entrada_conta_pagar_id_fkey FOREIGN KEY (conta_pagar_id) REFERENCES demoexport.fin_contas_pagar(id);


--
-- Name: notas_entrada notas_entrada_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada
    ADD CONSTRAINT notas_entrada_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES demoexport.fornecedores(id);


--
-- Name: notas_entrada_itens notas_entrada_itens_nota_entrada_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_nota_entrada_id_fkey FOREIGN KEY (nota_entrada_id) REFERENCES demoexport.notas_entrada(id) ON DELETE CASCADE;


--
-- Name: notas_entrada_itens notas_entrada_itens_produto_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES demoexport.produtos(id);


--
-- Name: numeracao_fiscal numeracao_fiscal_tipo_documento_codigo_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.numeracao_fiscal
    ADD CONSTRAINT numeracao_fiscal_tipo_documento_codigo_fkey FOREIGN KEY (tipo_documento_codigo) REFERENCES public.tipos_documento_fiscal(codigo);


--
-- Name: processo_documentos processo_documentos_marcado_por_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_documentos
    ADD CONSTRAINT processo_documentos_marcado_por_fkey FOREIGN KEY (marcado_por) REFERENCES demoexport.usuarios(id) ON DELETE SET NULL;


--
-- Name: processo_documentos processo_documentos_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_documentos
    ADD CONSTRAINT processo_documentos_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id) ON DELETE CASCADE;


--
-- Name: processo_volumes processo_volumes_processo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processo_volumes
    ADD CONSTRAINT processo_volumes_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES demoexport.processos(id) ON DELETE CASCADE;


--
-- Name: processos processos_cliente_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES demoexport.clientes(id);


--
-- Name: processos processos_corredor_codigo_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_corredor_codigo_fkey FOREIGN KEY (corredor_codigo) REFERENCES public.corredores(codigo);


--
-- Name: processos processos_fatura_agregada_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_fatura_agregada_id_fkey FOREIGN KEY (fatura_agregada_id) REFERENCES demoexport.faturas_agregadas(id);


--
-- Name: processos processos_memorando_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_memorando_id_fkey FOREIGN KEY (memorando_id) REFERENCES demoexport.memorandos(id) ON DELETE RESTRICT;


--
-- Name: processos processos_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: processos processos_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.processos
    ADD CONSTRAINT processos_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES demoexport.veiculos(id) ON DELETE SET NULL;


--
-- Name: produtos produtos_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.produtos
    ADD CONSTRAINT produtos_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES demoexport.fornecedores(id);


--
-- Name: proforma_itens proforma_itens_proforma_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proforma_itens
    ADD CONSTRAINT proforma_itens_proforma_id_fkey FOREIGN KEY (proforma_id) REFERENCES demoexport.proformas(id) ON DELETE CASCADE;


--
-- Name: proformas proformas_importador_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proformas
    ADD CONSTRAINT proformas_importador_id_fkey FOREIGN KEY (importador_id) REFERENCES demoexport.clientes(id);


--
-- Name: proformas proformas_incoterm_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proformas
    ADD CONSTRAINT proformas_incoterm_id_fkey FOREIGN KEY (incoterm_id) REFERENCES public.incoterms(id);


--
-- Name: proformas proformas_moeda_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.proformas
    ADD CONSTRAINT proformas_moeda_id_fkey FOREIGN KEY (moeda_id) REFERENCES public.moedas(id);


--
-- Name: transportadora_chaves_portal transportadora_chaves_portal_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.transportadora_chaves_portal
    ADD CONSTRAINT transportadora_chaves_portal_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id) ON DELETE CASCADE;


--
-- Name: veiculos veiculos_motorista_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT veiculos_motorista_id_fkey FOREIGN KEY (motorista_id) REFERENCES demoexport.motoristas(id);


--
-- Name: veiculos veiculos_reboque_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT veiculos_reboque_id_fkey FOREIGN KEY (reboque_id) REFERENCES demoexport.veiculos(id);


--
-- Name: veiculos veiculos_semi_reboque_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT veiculos_semi_reboque_id_fkey FOREIGN KEY (semi_reboque_id) REFERENCES demoexport.veiculos(id);


--
-- Name: veiculos veiculos_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.veiculos
    ADD CONSTRAINT veiculos_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES demoexport.transportadoras(id);


--
-- Name: vendas_locais vendas_locais_cliente_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.vendas_locais
    ADD CONSTRAINT vendas_locais_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES demoexport.clientes_locais(id);


--
-- Name: vendas_locais_itens vendas_locais_itens_produto_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES demoexport.produtos(id);


--
-- Name: vendas_locais_itens vendas_locais_itens_venda_id_fkey; Type: FK CONSTRAINT; Schema: demoexport; Owner: -
--

ALTER TABLE ONLY demoexport.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_venda_id_fkey FOREIGN KEY (venda_id) REFERENCES demoexport.vendas_locais(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


