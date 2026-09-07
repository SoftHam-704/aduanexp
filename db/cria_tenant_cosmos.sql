-- =============================================================================
-- AduanExp — Criação estrutural do tenant `cosmos` (Cosmos Exportadora, empresa REAL)
-- Gerado por DBA em 2026-06-29.
--
-- MÉTODO: pg_dump --schema-only --schema=softhamdev --no-owner --no-privileges
--   (softhamdev = schema NOVO de referência, o mais atualizado), reescrevendo o
--   token de schema `softhamdev` -> `cosmos` (whole-word). Referências a `public.*`
--   (FKs para tipos_documento_fiscal/corredores e opclass public.gin_trgm_ops)
--   foram PRESERVADAS — objetos globais compartilhados NÃO são recriados (regra #1).
--
-- CONTEÚDO: SOMENTE ESTRUTURA (tabelas, colunas, defaults, PK/FK/UNIQUE/CHECK,
--   índices, sequences, a VIEW v_saldo_entrada, a função de trigger
--   atualizar_timestamp() e os triggers). ZERO dados de negócio.
--
-- IDEMPOTÊNCIA: CREATE SCHEMA/TABLE/SEQUENCE/INDEX usam IF NOT EXISTS. Os
--   ALTER TABLE ... ADD CONSTRAINT assumem schema recém-criado (vazio) — reexecutar
--   sobre um schema já povoado de constraints pode acusar duplicidade (esperado).
--   Uso previsto: aplicar UMA vez sobre o schema cosmos vazio.
-- =============================================================================

--
-- PostgreSQL database dump
--

\restrict MK2RA7r5RIyo1CZRMo8oE73zmQ2783T2dgwT07v18S0gr2CdAPDORUwtI4aXtbN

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
-- Name: cosmos; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS cosmos;


--
-- Name: atualizar_timestamp(); Type: FUNCTION; Schema: cosmos; Owner: -
--

CREATE FUNCTION cosmos.atualizar_timestamp() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.atualizado_em = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: clientes; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.clientes (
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
-- Name: clientes_locais; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.clientes_locais (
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
-- Name: config_email; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.config_email (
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
-- Name: config_emitente; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.config_emitente (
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
    CONSTRAINT chk_config_emitente_ambiente CHECK ((ambiente = ANY (ARRAY[1, 2]))),
    CONSTRAINT chk_config_emitente_crt CHECK (((crt IS NULL) OR (crt = ANY (ARRAY[1, 2, 3])))),
    CONSTRAINT chk_config_emitente_dist_nsu CHECK (((dist_ultimo_nsu >= 0) AND (dist_max_nsu >= 0)))
);


--
-- Name: config_nfe; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.config_nfe (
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
    CONSTRAINT chk_config_nfe_cfop CHECK (((cfop_export_padrao IS NULL) OR ((cfop_export_padrao)::text ~ '^[0-9]{4}$'::text))),
    CONSTRAINT chk_config_nfe_origem CHECK (((origem_padrao IS NULL) OR (origem_padrao ~ '^[0-8]$'::text)))
);


--
-- Name: consumo_entrada; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.consumo_entrada (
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
-- Name: crt; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.crt (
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
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: despesas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.despesas (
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
-- Name: despesas_desp_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.despesas_desp_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: despesas_desp_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.despesas_desp_id_seq OWNED BY cosmos.despesas.desp_id;


--
-- Name: documentos_emitente; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.documentos_emitente (
    tipo_documento_codigo character varying(16) NOT NULL,
    habilitado boolean DEFAULT false NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: emails_enviados; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.emails_enviados (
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
-- Name: faturas_agregadas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.faturas_agregadas (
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
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: COLUMN faturas_agregadas.numero; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.faturas_agregadas.numero IS 'Numero sequencial PROPRIO por ano, formato "NN/AAAA" (ex.: 21/2026). NAO e a base AANT.';


--
-- Name: COLUMN faturas_agregadas.valor_total; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.faturas_agregadas.valor_total IS 'Total materializado (snapshot do impresso). Reconciliacao a partir dos processos agrupados e responsabilidade do app na (re)geracao.';


--
-- Name: fin_baixas_pagar; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_baixas_pagar (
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
-- Name: fin_baixas_pagar_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_baixas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_baixas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_baixas_pagar_id_seq OWNED BY cosmos.fin_baixas_pagar.id;


--
-- Name: fin_baixas_receber; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_baixas_receber (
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
-- Name: fin_baixas_receber_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_baixas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_baixas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_baixas_receber_id_seq OWNED BY cosmos.fin_baixas_receber.id;


--
-- Name: fin_centro_custo; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_centro_custo (
    id integer NOT NULL,
    codigo character varying(20),
    descricao character varying(100) NOT NULL,
    ativo boolean DEFAULT true,
    criado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    atualizado_em timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: fin_centro_custo_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_centro_custo_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_centro_custo_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_centro_custo_id_seq OWNED BY cosmos.fin_centro_custo.id;


--
-- Name: fin_clientes; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_clientes (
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
-- Name: fin_clientes_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_clientes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_clientes_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_clientes_id_seq OWNED BY cosmos.fin_clientes.id;


--
-- Name: fin_contas_pagar; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_contas_pagar (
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
-- Name: fin_contas_pagar_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_contas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_contas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_contas_pagar_id_seq OWNED BY cosmos.fin_contas_pagar.id;


--
-- Name: fin_contas_receber; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_contas_receber (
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
-- Name: fin_contas_receber_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_contas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_contas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_contas_receber_id_seq OWNED BY cosmos.fin_contas_receber.id;


--
-- Name: fin_fornecedores; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_fornecedores (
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
-- Name: fin_fornecedores_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_fornecedores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_fornecedores_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_fornecedores_id_seq OWNED BY cosmos.fin_fornecedores.id;


--
-- Name: fin_parcelas_pagar; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_parcelas_pagar (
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
-- Name: fin_parcelas_pagar_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_parcelas_pagar_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_parcelas_pagar_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_parcelas_pagar_id_seq OWNED BY cosmos.fin_parcelas_pagar.id;


--
-- Name: fin_parcelas_receber; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_parcelas_receber (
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
-- Name: fin_parcelas_receber_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_parcelas_receber_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_parcelas_receber_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_parcelas_receber_id_seq OWNED BY cosmos.fin_parcelas_receber.id;


--
-- Name: fin_plano_contas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fin_plano_contas (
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
-- Name: fin_plano_contas_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.fin_plano_contas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: fin_plano_contas_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.fin_plano_contas_id_seq OWNED BY cosmos.fin_plano_contas.id;


--
-- Name: fornecedores; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.fornecedores (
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
    numero character varying(10)
);


--
-- Name: itens_processo; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.itens_processo (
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
    sequencia_xml integer
);


--
-- Name: COLUMN itens_processo.unidade_tributaria; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.itens_processo.unidade_tributaria IS 'Unidade tributavel (NF-e uTrib). Geralmente = unidade comercial.';


--
-- Name: COLUMN itens_processo.quantidade_trib; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.itens_processo.quantidade_trib IS 'Quantidade tributavel (NF-e qTrib). Geralmente = quantidade comercial.';


--
-- Name: COLUMN itens_processo.preco_unitario_trib; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.itens_processo.preco_unitario_trib IS 'Preco unitario tributavel (NF-e vUnTrib). Geralmente = valor_unitario comercial.';


--
-- Name: COLUMN itens_processo.numero_lote; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.itens_processo.numero_lote IS 'Numero do lote do produto (opcional, espelha a tela da v1).';


--
-- Name: COLUMN itens_processo.sequencia_xml; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.itens_processo.sequencia_xml IS 'nº do item no XML da nota de entrada (<det nItem>); distinto de `sequencia` (ordem do item no processo / nItem de saída). Usado no mapa entrada↔saída.';


--
-- Name: livro_caixa_contas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.livro_caixa_contas (
    id integer NOT NULL,
    conta_nome character varying(100) NOT NULL,
    conta_tipo character varying(20) DEFAULT 'caixa'::character varying NOT NULL,
    saldo_inicial numeric(14,2) DEFAULT 0 NOT NULL,
    data_saldo_inicial date DEFAULT CURRENT_DATE NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    criado_em timestamp without time zone DEFAULT now()
);


--
-- Name: livro_caixa_contas_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.livro_caixa_contas_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: livro_caixa_contas_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.livro_caixa_contas_id_seq OWNED BY cosmos.livro_caixa_contas.id;


--
-- Name: livro_caixa_lancamentos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.livro_caixa_lancamentos (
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
-- Name: livro_caixa_lancamentos_id_seq; Type: SEQUENCE; Schema: cosmos; Owner: -
--

CREATE SEQUENCE IF NOT EXISTS cosmos.livro_caixa_lancamentos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: livro_caixa_lancamentos_id_seq; Type: SEQUENCE OWNED BY; Schema: cosmos; Owner: -
--

ALTER SEQUENCE cosmos.livro_caixa_lancamentos_id_seq OWNED BY cosmos.livro_caixa_lancamentos.id;


--
-- Name: memorandos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.memorandos (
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
-- Name: mic; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.mic (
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
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: mic_motoristas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.mic_motoristas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mic_id uuid NOT NULL,
    papel character varying(10) NOT NULL,
    motorista_id uuid,
    nome character varying(120),
    documento character varying(25),
    CONSTRAINT mic_motoristas_papel_check CHECK (((papel)::text = ANY ((ARRAY['titular'::character varying, 'en_lastre'::character varying])::text[])))
);


--
-- Name: mic_nfes_saida; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.mic_nfes_saida (
    mic_id uuid NOT NULL,
    nfe_saida_id uuid NOT NULL
);


--
-- Name: mic_veiculos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.mic_veiculos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mic_id uuid NOT NULL,
    papel character varying(12) NOT NULL,
    veiculo_id uuid,
    placa character varying(8),
    marca character varying(40),
    ano character varying(30),
    CONSTRAINT mic_veiculos_papel_check CHECK (((papel)::text = ANY ((ARRAY['cavalo'::character varying, 'reboque'::character varying, 'semi'::character varying, 'substituto'::character varying])::text[])))
);


--
-- Name: motoristas; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.motoristas (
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
    atualizado_em timestamp with time zone
);


--
-- Name: nfes_saida; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.nfes_saida (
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
-- Name: notas_entrada; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.notas_entrada (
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
    CONSTRAINT chk_notas_entrada_manifestacao CHECK (((manifestacao IS NULL) OR ((manifestacao)::text = ANY ((ARRAY['CIENCIA'::character varying, 'CONFIRMADA'::character varying, 'DESCONHECIMENTO'::character varying, 'NAO_REALIZADA'::character varying])::text[])))),
    CONSTRAINT chk_notas_entrada_origem CHECK (((origem)::text = ANY ((ARRAY['DISTRIBUICAO'::character varying, 'CHAVE'::character varying, 'MANUAL'::character varying])::text[])))
);


--
-- Name: notas_entrada_itens; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.notas_entrada_itens (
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
    quantidade_exportada numeric(15,4) DEFAULT 0 NOT NULL,
    quantidade_vendida_interna numeric(15,4) DEFAULT 0 NOT NULL,
    valor_venda_unitario numeric(15,4),
    valor_venda_total numeric(15,2)
);


--
-- Name: numeracao_fiscal; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.numeracao_fiscal (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo_documento_codigo character varying(16) NOT NULL,
    serie integer DEFAULT 1 NOT NULL,
    proximo_numero integer DEFAULT 1 NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_numeracao_proximo CHECK ((proximo_numero >= 1)),
    CONSTRAINT chk_numeracao_serie CHECK ((serie >= 0))
);


--
-- Name: processo_documentos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.processo_documentos (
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
-- Name: TABLE processo_documentos; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON TABLE cosmos.processo_documentos IS 'Marcacoes manuais de documentos EXTERNOS providenciados por processo (checklist do corredor). 1 linha = doc providenciado; ausencia = pendente; desmarcar = DELETE. Docs emitidos pelo sistema (NF-e/DU-E) NAO entram aqui (status derivado).';


--
-- Name: COLUMN processo_documentos.tipo_documento_codigo; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processo_documentos.tipo_documento_codigo IS 'FK logica -> public.tipos_documento_fiscal.codigo (cross-schema; sem constraint real). Checklist exigido vem de public.corredor_documentos.';


--
-- Name: COLUMN processo_documentos.arquivo_dados; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processo_documentos.arquivo_dados IS 'Snapshot do PDF/imagem do doc externo (base64 no JSON -> bytea). NAO normalizar. Opcional.';


--
-- Name: processo_volumes; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.processo_volumes (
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
-- Name: TABLE processo_volumes; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON TABLE cosmos.processo_volumes IS 'Volume/carga do processo de exportacao (espelha volumetrans da v1): qtd de volumes, especie, marca, numeracao, pesos, valor da carga e frete. Relacao 1:1 com processos (UNIQUE processo_id).';


--
-- Name: processos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.processos (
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
    CONSTRAINT chk_processos_modal CHECK (((modal IS NULL) OR ((modal)::text = ANY ((ARRAY['RODOVIARIO'::character varying, 'FLUVIAL'::character varying, 'MULTIMODAL'::character varying])::text[])))),
    CONSTRAINT chk_processos_regime CHECK (((regime IS NULL) OR ((regime)::text = ANY ((ARRAY['DEFINITIVA'::character varying, 'FICTA'::character varying, 'DRAWBACK'::character varying, 'TRANSITO'::character varying])::text[])))),
    CONSTRAINT chk_processos_tipo_exportacao CHECK (((tipo_exportacao IS NULL) OR ((tipo_exportacao)::text = ANY ((ARRAY['INDIRETA'::character varying, 'DIRETA'::character varying])::text[]))))
);


--
-- Name: COLUMN processos.veiculo_id; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.veiculo_id IS 'Veiculo de tracao (cavalo) do tenant. Reboque/semi saem de veiculos.reboque_id/semi_reboque_id. ON DELETE SET NULL.';


--
-- Name: COLUMN processos.mic; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.mic IS 'Numero do MIC/DTA (texto, como a v1). A relacao estruturada MIC->NF-es vem na Fase 2.';


--
-- Name: COLUMN processos.crt; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.crt IS 'Numero do CRT (texto, como a v1). A relacao estruturada CRT->MIC vem na Fase 2.';


--
-- Name: COLUMN processos.numero_fatura; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.numero_fatura IS 'Numero da fatura comercial (texto). NAO confundir com fatura_agregada_id (relacao da Fase 2).';


--
-- Name: COLUMN processos.percentual_desconto; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.percentual_desconto IS 'Percentual de desconto aplicado no calculo de totais (espelha a tela da v1).';


--
-- Name: COLUMN processos.outras_despesas; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON COLUMN cosmos.processos.outras_despesas IS 'Outras despesas somadas no total da nota (espelha a tela da v1).';


--
-- Name: produtos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.produtos (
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
-- Name: transportadoras; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.transportadoras (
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
    atualizado_em timestamp with time zone
);


--
-- Name: usuarios; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.usuarios (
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
-- Name: v_saldo_entrada; Type: VIEW; Schema: cosmos; Owner: -
--

CREATE VIEW cosmos.v_saldo_entrada AS
 SELECT nei.id AS nota_entrada_item_id,
    nei.nota_entrada_id,
    nei.produto_id,
    nei.ncm,
    nei.quantidade AS qtd_comprada,
    COALESCE(sum(ce.quantidade) FILTER (WHERE ((ce.origem)::text = 'EXPORT'::text)), (0)::numeric) AS qtd_exportada,
    COALESCE(sum(ce.quantidade) FILTER (WHERE ((ce.origem)::text = 'INTERNO'::text)), (0)::numeric) AS qtd_vendida_interna,
    (nei.quantidade - COALESCE(sum(ce.quantidade), (0)::numeric)) AS qtd_em_estoque
   FROM (cosmos.notas_entrada_itens nei
     LEFT JOIN cosmos.consumo_entrada ce ON ((ce.nota_entrada_item_id = nei.id)))
  GROUP BY nei.id, nei.nota_entrada_id, nei.produto_id, nei.ncm, nei.quantidade;


--
-- Name: VIEW v_saldo_entrada; Type: COMMENT; Schema: cosmos; Owner: -
--

COMMENT ON VIEW cosmos.v_saldo_entrada IS 'Saldo por item de nota de entrada (3 destinos): comprado = exportado + vendido_interno + em_estoque. Fonte de verdade; colunas materializadas em notas_entrada_itens sao reconciliadas a partir daqui.';


--
-- Name: veiculos; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.veiculos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo character varying(15) DEFAULT 'Cavalo'::character varying NOT NULL,
    placa character varying(8) NOT NULL,
    uf character(2),
    proprio boolean DEFAULT true NOT NULL,
    motorista_id uuid,
    transportadora_id uuid,
    reboque_id uuid,
    semi_reboque_id uuid,
    marca character varying(40),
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
    atualizado_em timestamp with time zone
);


--
-- Name: vendas_locais; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.vendas_locais (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cliente_id uuid,
    data date DEFAULT now(),
    percentual_acrescimo numeric(6,2) DEFAULT 0 NOT NULL,
    subtotal numeric(15,2) DEFAULT 0 NOT NULL,
    total numeric(15,2) DEFAULT 0 NOT NULL,
    observacoes text,
    status character varying(16) DEFAULT 'ABERTA'::character varying NOT NULL,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    atualizado_em timestamp with time zone
);


--
-- Name: vendas_locais_itens; Type: TABLE; Schema: cosmos; Owner: -
--

CREATE TABLE IF NOT EXISTS cosmos.vendas_locais_itens (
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
    valor_total numeric(15,2)
);


--
-- Name: despesas desp_id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.despesas ALTER COLUMN desp_id SET DEFAULT nextval('cosmos.despesas_desp_id_seq'::regclass);


--
-- Name: fin_baixas_pagar id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_baixas_pagar ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_baixas_pagar_id_seq'::regclass);


--
-- Name: fin_baixas_receber id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_baixas_receber ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_baixas_receber_id_seq'::regclass);


--
-- Name: fin_centro_custo id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_centro_custo ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_centro_custo_id_seq'::regclass);


--
-- Name: fin_clientes id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_clientes ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_clientes_id_seq'::regclass);


--
-- Name: fin_contas_pagar id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_pagar ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_contas_pagar_id_seq'::regclass);


--
-- Name: fin_contas_receber id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_receber ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_contas_receber_id_seq'::regclass);


--
-- Name: fin_fornecedores id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_fornecedores ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_fornecedores_id_seq'::regclass);


--
-- Name: fin_parcelas_pagar id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_pagar ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_parcelas_pagar_id_seq'::regclass);


--
-- Name: fin_parcelas_receber id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_receber ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_parcelas_receber_id_seq'::regclass);


--
-- Name: fin_plano_contas id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_plano_contas ALTER COLUMN id SET DEFAULT nextval('cosmos.fin_plano_contas_id_seq'::regclass);


--
-- Name: livro_caixa_contas id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.livro_caixa_contas ALTER COLUMN id SET DEFAULT nextval('cosmos.livro_caixa_contas_id_seq'::regclass);


--
-- Name: livro_caixa_lancamentos id; Type: DEFAULT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.livro_caixa_lancamentos ALTER COLUMN id SET DEFAULT nextval('cosmos.livro_caixa_lancamentos_id_seq'::regclass);


--
-- Name: clientes_locais clientes_locais_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.clientes_locais
    ADD CONSTRAINT clientes_locais_pkey PRIMARY KEY (id);


--
-- Name: clientes clientes_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.clientes
    ADD CONSTRAINT clientes_pkey PRIMARY KEY (id);


--
-- Name: config_email config_email_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.config_email
    ADD CONSTRAINT config_email_pkey PRIMARY KEY (id);


--
-- Name: config_emitente config_emitente_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.config_emitente
    ADD CONSTRAINT config_emitente_pkey PRIMARY KEY (id);


--
-- Name: config_nfe config_nfe_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.config_nfe
    ADD CONSTRAINT config_nfe_pkey PRIMARY KEY (id);


--
-- Name: consumo_entrada consumo_entrada_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.consumo_entrada
    ADD CONSTRAINT consumo_entrada_pkey PRIMARY KEY (id);


--
-- Name: crt crt_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.crt
    ADD CONSTRAINT crt_pkey PRIMARY KEY (id);


--
-- Name: despesas despesas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.despesas
    ADD CONSTRAINT despesas_pkey PRIMARY KEY (desp_id);


--
-- Name: documentos_emitente documentos_emitente_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.documentos_emitente
    ADD CONSTRAINT documentos_emitente_pkey PRIMARY KEY (tipo_documento_codigo);


--
-- Name: emails_enviados emails_enviados_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.emails_enviados
    ADD CONSTRAINT emails_enviados_pkey PRIMARY KEY (id);


--
-- Name: faturas_agregadas faturas_agregadas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.faturas_agregadas
    ADD CONSTRAINT faturas_agregadas_pkey PRIMARY KEY (id);


--
-- Name: fin_baixas_pagar fin_baixas_pagar_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_baixas_pagar
    ADD CONSTRAINT fin_baixas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_baixas_receber fin_baixas_receber_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_baixas_receber
    ADD CONSTRAINT fin_baixas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_centro_custo fin_centro_custo_codigo_key; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_centro_custo
    ADD CONSTRAINT fin_centro_custo_codigo_key UNIQUE (codigo);


--
-- Name: fin_centro_custo fin_centro_custo_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_centro_custo
    ADD CONSTRAINT fin_centro_custo_pkey PRIMARY KEY (id);


--
-- Name: fin_clientes fin_clientes_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_clientes
    ADD CONSTRAINT fin_clientes_pkey PRIMARY KEY (id);


--
-- Name: fin_contas_pagar fin_contas_pagar_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_contas_receber fin_contas_receber_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_fornecedores fin_fornecedores_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_fornecedores
    ADD CONSTRAINT fin_fornecedores_pkey PRIMARY KEY (id);


--
-- Name: fin_parcelas_pagar fin_parcelas_pagar_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_pagar
    ADD CONSTRAINT fin_parcelas_pagar_pkey PRIMARY KEY (id);


--
-- Name: fin_parcelas_receber fin_parcelas_receber_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_receber
    ADD CONSTRAINT fin_parcelas_receber_pkey PRIMARY KEY (id);


--
-- Name: fin_plano_contas fin_plano_contas_codigo_key; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_codigo_key UNIQUE (codigo);


--
-- Name: fin_plano_contas fin_plano_contas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_pkey PRIMARY KEY (id);


--
-- Name: fornecedores fornecedores_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fornecedores
    ADD CONSTRAINT fornecedores_pkey PRIMARY KEY (id);


--
-- Name: itens_processo itens_processo_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.itens_processo
    ADD CONSTRAINT itens_processo_pkey PRIMARY KEY (id);


--
-- Name: livro_caixa_contas livro_caixa_contas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.livro_caixa_contas
    ADD CONSTRAINT livro_caixa_contas_pkey PRIMARY KEY (id);


--
-- Name: livro_caixa_lancamentos livro_caixa_lancamentos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.livro_caixa_lancamentos
    ADD CONSTRAINT livro_caixa_lancamentos_pkey PRIMARY KEY (id);


--
-- Name: memorandos memorandos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.memorandos
    ADD CONSTRAINT memorandos_pkey PRIMARY KEY (id);


--
-- Name: mic_motoristas mic_motoristas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_motoristas
    ADD CONSTRAINT mic_motoristas_pkey PRIMARY KEY (id);


--
-- Name: mic_nfes_saida mic_nfes_saida_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_pkey PRIMARY KEY (mic_id, nfe_saida_id);


--
-- Name: mic mic_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic
    ADD CONSTRAINT mic_pkey PRIMARY KEY (id);


--
-- Name: mic_veiculos mic_veiculos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_veiculos
    ADD CONSTRAINT mic_veiculos_pkey PRIMARY KEY (id);


--
-- Name: motoristas motoristas_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.motoristas
    ADD CONSTRAINT motoristas_pkey PRIMARY KEY (id);


--
-- Name: nfes_saida nfes_saida_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.nfes_saida
    ADD CONSTRAINT nfes_saida_pkey PRIMARY KEY (id);


--
-- Name: notas_entrada_itens notas_entrada_itens_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_pkey PRIMARY KEY (id);


--
-- Name: notas_entrada notas_entrada_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada
    ADD CONSTRAINT notas_entrada_pkey PRIMARY KEY (id);


--
-- Name: numeracao_fiscal numeracao_fiscal_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.numeracao_fiscal
    ADD CONSTRAINT numeracao_fiscal_pkey PRIMARY KEY (id);


--
-- Name: processo_documentos processo_documentos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_documentos
    ADD CONSTRAINT processo_documentos_pkey PRIMARY KEY (id);


--
-- Name: processo_volumes processo_volumes_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_volumes
    ADD CONSTRAINT processo_volumes_pkey PRIMARY KEY (id);


--
-- Name: processos processos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_pkey PRIMARY KEY (id);


--
-- Name: produtos produtos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.produtos
    ADD CONSTRAINT produtos_pkey PRIMARY KEY (id);


--
-- Name: transportadoras transportadoras_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.transportadoras
    ADD CONSTRAINT transportadoras_pkey PRIMARY KEY (id);


--
-- Name: faturas_agregadas unq_fatura_agregada_numero; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.faturas_agregadas
    ADD CONSTRAINT unq_fatura_agregada_numero UNIQUE (numero);


--
-- Name: memorandos unq_memorando_numero_ano; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.memorandos
    ADD CONSTRAINT unq_memorando_numero_ano UNIQUE (numero, ano);


--
-- Name: notas_entrada unq_notas_entrada_chave; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada
    ADD CONSTRAINT unq_notas_entrada_chave UNIQUE (chave);


--
-- Name: numeracao_fiscal unq_numeracao_tipo_serie; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.numeracao_fiscal
    ADD CONSTRAINT unq_numeracao_tipo_serie UNIQUE (tipo_documento_codigo, serie);


--
-- Name: processo_documentos unq_processo_documento; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_documentos
    ADD CONSTRAINT unq_processo_documento UNIQUE (processo_id, tipo_documento_codigo);


--
-- Name: processo_volumes unq_processo_volumes_processo; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_volumes
    ADD CONSTRAINT unq_processo_volumes_processo UNIQUE (processo_id);


--
-- Name: produtos unq_produto_cod_forn; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.produtos
    ADD CONSTRAINT unq_produto_cod_forn UNIQUE (codigo_fabrica, fornecedor_id);


--
-- Name: usuarios usuarios_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);


--
-- Name: usuarios usuarios_usuario_key; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.usuarios
    ADD CONSTRAINT usuarios_usuario_key UNIQUE (usuario);


--
-- Name: veiculos veiculos_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.veiculos
    ADD CONSTRAINT veiculos_pkey PRIMARY KEY (id);


--
-- Name: vendas_locais_itens vendas_locais_itens_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_pkey PRIMARY KEY (id);


--
-- Name: vendas_locais vendas_locais_pkey; Type: CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.vendas_locais
    ADD CONSTRAINT vendas_locais_pkey PRIMARY KEY (id);


--
-- Name: idx_clientes_documento; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_clientes_documento ON cosmos.clientes USING btree (documento);


--
-- Name: idx_clientes_locais_doc; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_clientes_locais_doc ON cosmos.clientes_locais USING btree (cpf_cnpj);


--
-- Name: idx_clientes_pais_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_clientes_pais_id ON cosmos.clientes USING btree (pais_id);


--
-- Name: idx_clientes_razao_trgm; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_clientes_razao_trgm ON cosmos.clientes USING gin (razao_social public.gin_trgm_ops);


--
-- Name: idx_config_emitente_cidade_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_config_emitente_cidade_id ON cosmos.config_emitente USING btree (cidade_id);


--
-- Name: idx_consumo_entrada_item_local; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_consumo_entrada_item_local ON cosmos.consumo_entrada USING btree (item_venda_local_id);


--
-- Name: idx_consumo_entrada_item_processo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_consumo_entrada_item_processo ON cosmos.consumo_entrada USING btree (item_processo_id);


--
-- Name: idx_consumo_entrada_nota_item; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_consumo_entrada_nota_item ON cosmos.consumo_entrada USING btree (nota_entrada_item_id);


--
-- Name: idx_crt_cliente_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_crt_cliente_id ON cosmos.crt USING btree (cliente_id);


--
-- Name: idx_crt_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_crt_data ON cosmos.crt USING btree (data DESC);


--
-- Name: idx_crt_memorando_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_crt_memorando_id ON cosmos.crt USING btree (memorando_id);


--
-- Name: idx_crt_numero; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_crt_numero ON cosmos.crt USING btree (numero);


--
-- Name: idx_crt_transportadora_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_crt_transportadora_id ON cosmos.crt USING btree (transportadora_id);


--
-- Name: idx_despesas_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_despesas_data ON cosmos.despesas USING btree (desp_data);


--
-- Name: idx_despesas_vendedor; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_despesas_vendedor ON cosmos.despesas USING btree (desp_vendedor);


--
-- Name: idx_documentos_emitente_tipo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_documentos_emitente_tipo ON cosmos.documentos_emitente USING btree (tipo_documento_codigo);


--
-- Name: idx_emails_enviados_criado_em; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_emails_enviados_criado_em ON cosmos.emails_enviados USING btree (criado_em DESC);


--
-- Name: idx_emails_enviados_nfe_saida_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_emails_enviados_nfe_saida_id ON cosmos.emails_enviados USING btree (nfe_saida_id);


--
-- Name: idx_faturas_agregadas_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_data ON cosmos.faturas_agregadas USING btree (data DESC);


--
-- Name: idx_faturas_agregadas_destinatario_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_destinatario_id ON cosmos.faturas_agregadas USING btree (destinatario_id);


--
-- Name: idx_faturas_agregadas_numero; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_faturas_agregadas_numero ON cosmos.faturas_agregadas USING btree (numero);


--
-- Name: idx_fin_baixas_pagar_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_data ON cosmos.fin_baixas_pagar USING btree (data);


--
-- Name: idx_fin_baixas_pagar_estorno; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_estorno ON cosmos.fin_baixas_pagar USING btree (estorno_de) WHERE (estorno_de IS NOT NULL);


--
-- Name: idx_fin_baixas_pagar_lancto; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_lancto ON cosmos.fin_baixas_pagar USING btree (id_lancamento_caixa);


--
-- Name: idx_fin_baixas_pagar_parcela; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_pagar_parcela ON cosmos.fin_baixas_pagar USING btree (id_parcela);


--
-- Name: idx_fin_baixas_receber_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_data ON cosmos.fin_baixas_receber USING btree (data);


--
-- Name: idx_fin_baixas_receber_estorno; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_estorno ON cosmos.fin_baixas_receber USING btree (estorno_de) WHERE (estorno_de IS NOT NULL);


--
-- Name: idx_fin_baixas_receber_lancto; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_lancto ON cosmos.fin_baixas_receber USING btree (id_lancamento_caixa);


--
-- Name: idx_fin_baixas_receber_parcela; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_baixas_receber_parcela ON cosmos.fin_baixas_receber USING btree (id_parcela);


--
-- Name: idx_fin_centro_ativo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_centro_ativo ON cosmos.fin_centro_custo USING btree (ativo);


--
-- Name: idx_fin_cli_ativo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cli_ativo ON cosmos.fin_clientes USING btree (ativo);


--
-- Name: idx_fin_cli_nome; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cli_nome ON cosmos.fin_clientes USING btree (nome_razao);


--
-- Name: idx_fin_cp_centro_custo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cp_centro_custo ON cosmos.fin_contas_pagar USING btree (id_centro_custo);


--
-- Name: idx_fin_cp_fornecedor; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cp_fornecedor ON cosmos.fin_contas_pagar USING btree (id_fornecedor);


--
-- Name: idx_fin_cp_plano_contas; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cp_plano_contas ON cosmos.fin_contas_pagar USING btree (id_plano_contas);


--
-- Name: idx_fin_cp_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cp_status ON cosmos.fin_contas_pagar USING btree (status);


--
-- Name: idx_fin_cp_vencimento; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cp_vencimento ON cosmos.fin_contas_pagar USING btree (data_vencimento);


--
-- Name: idx_fin_cr_centro_custo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cr_centro_custo ON cosmos.fin_contas_receber USING btree (id_centro_custo);


--
-- Name: idx_fin_cr_cliente; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cr_cliente ON cosmos.fin_contas_receber USING btree (id_cliente);


--
-- Name: idx_fin_cr_plano_contas; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cr_plano_contas ON cosmos.fin_contas_receber USING btree (id_plano_contas);


--
-- Name: idx_fin_cr_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cr_status ON cosmos.fin_contas_receber USING btree (status);


--
-- Name: idx_fin_cr_vencimento; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_cr_vencimento ON cosmos.fin_contas_receber USING btree (data_vencimento);


--
-- Name: idx_fin_for_ativo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_for_ativo ON cosmos.fin_fornecedores USING btree (ativo);


--
-- Name: idx_fin_for_nome; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_for_nome ON cosmos.fin_fornecedores USING btree (nome_razao);


--
-- Name: idx_fin_plano_ativo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_plano_ativo ON cosmos.fin_plano_contas USING btree (ativo);


--
-- Name: idx_fin_plano_pai; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_plano_pai ON cosmos.fin_plano_contas USING btree (id_pai);


--
-- Name: idx_fin_plano_tipo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_plano_tipo ON cosmos.fin_plano_contas USING btree (tipo);


--
-- Name: idx_fin_pp_conta; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pp_conta ON cosmos.fin_parcelas_pagar USING btree (id_conta_pagar);


--
-- Name: idx_fin_pp_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pp_status ON cosmos.fin_parcelas_pagar USING btree (status);


--
-- Name: idx_fin_pp_vencimento; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pp_vencimento ON cosmos.fin_parcelas_pagar USING btree (data_vencimento);


--
-- Name: idx_fin_pr_conta; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pr_conta ON cosmos.fin_parcelas_receber USING btree (id_conta_receber);


--
-- Name: idx_fin_pr_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pr_status ON cosmos.fin_parcelas_receber USING btree (status);


--
-- Name: idx_fin_pr_vencimento; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fin_pr_vencimento ON cosmos.fin_parcelas_receber USING btree (data_vencimento);


--
-- Name: idx_fornecedores_cnpj; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fornecedores_cnpj ON cosmos.fornecedores USING btree (cnpj);


--
-- Name: idx_fornecedores_nome_trgm; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_fornecedores_nome_trgm ON cosmos.fornecedores USING gin (nome public.gin_trgm_ops);


--
-- Name: idx_itens_processo_ncm; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_itens_processo_ncm ON cosmos.itens_processo USING btree (ncm);


--
-- Name: idx_itens_processo_processo_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_itens_processo_processo_id ON cosmos.itens_processo USING btree (processo_id);


--
-- Name: idx_itens_processo_produto_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_itens_processo_produto_id ON cosmos.itens_processo USING btree (produto_id);


--
-- Name: idx_lc_lanc_conta_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_lc_lanc_conta_data ON cosmos.livro_caixa_lancamentos USING btree (conta_id, data, id);


--
-- Name: idx_lc_lanc_origem; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_lc_lanc_origem ON cosmos.livro_caixa_lancamentos USING btree (origem, id_parcela_origem);


--
-- Name: idx_memorandos_criado_em; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_memorandos_criado_em ON cosmos.memorandos USING btree (criado_em DESC);


--
-- Name: idx_memorandos_fornecedor_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_memorandos_fornecedor_id ON cosmos.memorandos USING btree (fornecedor_id);


--
-- Name: idx_memorandos_referencia; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_memorandos_referencia ON cosmos.memorandos USING btree (referencia);


--
-- Name: idx_mic_cliente_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_cliente_id ON cosmos.mic USING btree (cliente_id);


--
-- Name: idx_mic_crt_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_crt_id ON cosmos.mic USING btree (crt_id);


--
-- Name: idx_mic_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_data ON cosmos.mic USING btree (data DESC);


--
-- Name: idx_mic_motoristas_mic_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_motoristas_mic_id ON cosmos.mic_motoristas USING btree (mic_id);


--
-- Name: idx_mic_motoristas_motorista_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_motoristas_motorista_id ON cosmos.mic_motoristas USING btree (motorista_id);


--
-- Name: idx_mic_nfes_saida_mic_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_nfes_saida_mic_id ON cosmos.mic_nfes_saida USING btree (mic_id);


--
-- Name: idx_mic_nfes_saida_nfe_saida_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_nfes_saida_nfe_saida_id ON cosmos.mic_nfes_saida USING btree (nfe_saida_id);


--
-- Name: idx_mic_numero; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_numero ON cosmos.mic USING btree (numero);


--
-- Name: idx_mic_transportadora_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_transportadora_id ON cosmos.mic USING btree (transportadora_id);


--
-- Name: idx_mic_veiculos_mic_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_veiculos_mic_id ON cosmos.mic_veiculos USING btree (mic_id);


--
-- Name: idx_mic_veiculos_veiculo_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_mic_veiculos_veiculo_id ON cosmos.mic_veiculos USING btree (veiculo_id);


--
-- Name: idx_motoristas_cpf; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_motoristas_cpf ON cosmos.motoristas USING btree (cpf);


--
-- Name: idx_motoristas_nome; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_motoristas_nome ON cosmos.motoristas USING btree (nome);


--
-- Name: idx_nfes_saida_acbr_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_acbr_id ON cosmos.nfes_saida USING btree (acbr_id);


--
-- Name: idx_nfes_saida_chave_acesso; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_chave_acesso ON cosmos.nfes_saida USING btree (chave_acesso);


--
-- Name: idx_nfes_saida_criado_em; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_criado_em ON cosmos.nfes_saida USING btree (criado_em DESC);


--
-- Name: idx_nfes_saida_processo_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_processo_id ON cosmos.nfes_saida USING btree (processo_id);


--
-- Name: idx_nfes_saida_status_pending; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_status_pending ON cosmos.nfes_saida USING btree (status) WHERE ((status)::text = 'PENDING_ACBR'::text);


--
-- Name: idx_nfes_saida_tipo_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_tipo_status ON cosmos.nfes_saida USING btree (tipo, status);


--
-- Name: idx_nfes_saida_venda_local_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_nfes_saida_venda_local_id ON cosmos.nfes_saida USING btree (venda_local_id);


--
-- Name: idx_notas_entrada_conta_pagar_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_conta_pagar_id ON cosmos.notas_entrada USING btree (conta_pagar_id);


--
-- Name: idx_notas_entrada_data_emissao; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_data_emissao ON cosmos.notas_entrada USING btree (data_emissao DESC);


--
-- Name: idx_notas_entrada_emitente_cnpj; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_emitente_cnpj ON cosmos.notas_entrada USING btree (emitente_cnpj);


--
-- Name: idx_notas_entrada_fornecedor_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_fornecedor_id ON cosmos.notas_entrada USING btree (fornecedor_id);


--
-- Name: idx_notas_entrada_itens_ncm; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_ncm ON cosmos.notas_entrada_itens USING btree (ncm);


--
-- Name: idx_notas_entrada_itens_nota_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_nota_id ON cosmos.notas_entrada_itens USING btree (nota_entrada_id);


--
-- Name: idx_notas_entrada_itens_produto_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_itens_produto_id ON cosmos.notas_entrada_itens USING btree (produto_id);


--
-- Name: idx_notas_entrada_nsu; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_nsu ON cosmos.notas_entrada USING btree (nsu) WHERE (nsu IS NOT NULL);


--
-- Name: idx_notas_entrada_origem; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_origem ON cosmos.notas_entrada USING btree (origem);


--
-- Name: idx_notas_entrada_sem_manifestacao; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_notas_entrada_sem_manifestacao ON cosmos.notas_entrada USING btree (criado_em DESC) WHERE (manifestacao IS NULL);


--
-- Name: idx_numeracao_fiscal_tipo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_numeracao_fiscal_tipo ON cosmos.numeracao_fiscal USING btree (tipo_documento_codigo);


--
-- Name: idx_processo_documentos_marcado_por; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processo_documentos_marcado_por ON cosmos.processo_documentos USING btree (marcado_por);


--
-- Name: idx_processo_documentos_tipo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processo_documentos_tipo ON cosmos.processo_documentos USING btree (tipo_documento_codigo);


--
-- Name: idx_processos_ativo_criado; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_ativo_criado ON cosmos.processos USING btree (criado_em DESC, data DESC) WHERE ativo;


--
-- Name: idx_processos_cliente_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_cliente_id ON cosmos.processos USING btree (cliente_id);


--
-- Name: idx_processos_corredor_codigo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_corredor_codigo ON cosmos.processos USING btree (corredor_codigo);


--
-- Name: idx_processos_criado_em; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_criado_em ON cosmos.processos USING btree (criado_em DESC);


--
-- Name: idx_processos_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_data ON cosmos.processos USING btree (data DESC);


--
-- Name: idx_processos_fatura_agregada_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_fatura_agregada_id ON cosmos.processos USING btree (fatura_agregada_id);


--
-- Name: idx_processos_incoterm_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_incoterm_id ON cosmos.processos USING btree (incoterm_id);


--
-- Name: idx_processos_memorando_ativo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_memorando_ativo ON cosmos.processos USING btree (memorando_id) WHERE ativo;


--
-- Name: idx_processos_memorando_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_memorando_id ON cosmos.processos USING btree (memorando_id);


--
-- Name: idx_processos_modal; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_modal ON cosmos.processos USING btree (modal);


--
-- Name: idx_processos_pais_destino_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_pais_destino_id ON cosmos.processos USING btree (pais_destino_id);


--
-- Name: idx_processos_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_status ON cosmos.processos USING btree (status);


--
-- Name: idx_processos_transportadora_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_transportadora_id ON cosmos.processos USING btree (transportadora_id);


--
-- Name: idx_processos_veiculo_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_processos_veiculo_id ON cosmos.processos USING btree (veiculo_id);


--
-- Name: idx_produtos_codigo_barras; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_produtos_codigo_barras ON cosmos.produtos USING btree (codigo_barras);


--
-- Name: idx_produtos_codigo_fabrica; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_produtos_codigo_fabrica ON cosmos.produtos USING btree (codigo_fabrica);


--
-- Name: idx_produtos_fornecedor_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_produtos_fornecedor_id ON cosmos.produtos USING btree (fornecedor_id);


--
-- Name: idx_transportadoras_cnpj; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_transportadoras_cnpj ON cosmos.transportadoras USING btree (cnpj);


--
-- Name: idx_transportadoras_nome; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_transportadoras_nome ON cosmos.transportadoras USING btree (nome);


--
-- Name: idx_usuarios_nome; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_usuarios_nome ON cosmos.usuarios USING btree (lower((nome)::text), lower((sobrenome)::text));


--
-- Name: idx_veiculos_motorista_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_motorista_id ON cosmos.veiculos USING btree (motorista_id);


--
-- Name: idx_veiculos_placa; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_placa ON cosmos.veiculos USING btree (placa);


--
-- Name: idx_veiculos_reboque_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_reboque_id ON cosmos.veiculos USING btree (reboque_id);


--
-- Name: idx_veiculos_semi_reboque_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_semi_reboque_id ON cosmos.veiculos USING btree (semi_reboque_id);


--
-- Name: idx_veiculos_tipo; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_tipo ON cosmos.veiculos USING btree (tipo);


--
-- Name: idx_veiculos_transportadora_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_veiculos_transportadora_id ON cosmos.veiculos USING btree (transportadora_id);


--
-- Name: idx_vendas_locais_cliente_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_vendas_locais_cliente_id ON cosmos.vendas_locais USING btree (cliente_id);


--
-- Name: idx_vendas_locais_data; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_vendas_locais_data ON cosmos.vendas_locais USING btree (data DESC);


--
-- Name: idx_vendas_locais_itens_processo_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_vendas_locais_itens_processo_id ON cosmos.vendas_locais_itens USING btree (venda_id);


--
-- Name: idx_vendas_locais_itens_produto_id; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_vendas_locais_itens_produto_id ON cosmos.vendas_locais_itens USING btree (produto_id);


--
-- Name: idx_vendas_locais_status; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE INDEX IF NOT EXISTS idx_vendas_locais_status ON cosmos.vendas_locais USING btree (status);


--
-- Name: unq_config_email_singleton; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS unq_config_email_singleton ON cosmos.config_email USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_emitente_singleton; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS unq_config_emitente_singleton ON cosmos.config_emitente USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_config_nfe_singleton; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS unq_config_nfe_singleton ON cosmos.config_nfe USING btree (singleton) WHERE (singleton = true);


--
-- Name: unq_consumo_entrada_export; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS unq_consumo_entrada_export ON cosmos.consumo_entrada USING btree (nota_entrada_item_id, item_processo_id) WHERE ((origem)::text = 'EXPORT'::text);


--
-- Name: unq_consumo_entrada_interno; Type: INDEX; Schema: cosmos; Owner: -
--

CREATE UNIQUE INDEX IF NOT EXISTS unq_consumo_entrada_interno ON cosmos.consumo_entrada USING btree (nota_entrada_item_id, item_venda_local_id) WHERE ((origem)::text = 'INTERNO'::text);


--
-- Name: fin_centro_custo trg_fin_centro_atualizado; Type: TRIGGER; Schema: cosmos; Owner: -
--

CREATE TRIGGER trg_fin_centro_atualizado BEFORE UPDATE ON cosmos.fin_centro_custo FOR EACH ROW EXECUTE FUNCTION cosmos.atualizar_timestamp();


--
-- Name: fin_contas_pagar trg_fin_cp_atualizado; Type: TRIGGER; Schema: cosmos; Owner: -
--

CREATE TRIGGER trg_fin_cp_atualizado BEFORE UPDATE ON cosmos.fin_contas_pagar FOR EACH ROW EXECUTE FUNCTION cosmos.atualizar_timestamp();


--
-- Name: fin_contas_receber trg_fin_cr_atualizado; Type: TRIGGER; Schema: cosmos; Owner: -
--

CREATE TRIGGER trg_fin_cr_atualizado BEFORE UPDATE ON cosmos.fin_contas_receber FOR EACH ROW EXECUTE FUNCTION cosmos.atualizar_timestamp();


--
-- Name: fin_plano_contas trg_fin_plano_atualizado; Type: TRIGGER; Schema: cosmos; Owner: -
--

CREATE TRIGGER trg_fin_plano_atualizado BEFORE UPDATE ON cosmos.fin_plano_contas FOR EACH ROW EXECUTE FUNCTION cosmos.atualizar_timestamp();


--
-- Name: consumo_entrada consumo_entrada_item_processo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.consumo_entrada
    ADD CONSTRAINT consumo_entrada_item_processo_id_fkey FOREIGN KEY (item_processo_id) REFERENCES cosmos.itens_processo(id) ON DELETE CASCADE;


--
-- Name: consumo_entrada consumo_entrada_item_venda_local_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.consumo_entrada
    ADD CONSTRAINT consumo_entrada_item_venda_local_id_fkey FOREIGN KEY (item_venda_local_id) REFERENCES cosmos.vendas_locais_itens(id) ON DELETE CASCADE;


--
-- Name: consumo_entrada consumo_entrada_nota_entrada_item_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.consumo_entrada
    ADD CONSTRAINT consumo_entrada_nota_entrada_item_id_fkey FOREIGN KEY (nota_entrada_item_id) REFERENCES cosmos.notas_entrada_itens(id) ON DELETE RESTRICT;


--
-- Name: crt crt_cliente_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.crt
    ADD CONSTRAINT crt_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES cosmos.clientes(id);


--
-- Name: crt crt_memorando_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.crt
    ADD CONSTRAINT crt_memorando_id_fkey FOREIGN KEY (memorando_id) REFERENCES cosmos.memorandos(id);


--
-- Name: crt crt_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.crt
    ADD CONSTRAINT crt_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES cosmos.transportadoras(id);


--
-- Name: documentos_emitente documentos_emitente_tipo_documento_codigo_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.documentos_emitente
    ADD CONSTRAINT documentos_emitente_tipo_documento_codigo_fkey FOREIGN KEY (tipo_documento_codigo) REFERENCES public.tipos_documento_fiscal(codigo);


--
-- Name: emails_enviados emails_enviados_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.emails_enviados
    ADD CONSTRAINT emails_enviados_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES cosmos.nfes_saida(id) ON DELETE SET NULL;


--
-- Name: faturas_agregadas faturas_agregadas_destinatario_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.faturas_agregadas
    ADD CONSTRAINT faturas_agregadas_destinatario_id_fkey FOREIGN KEY (destinatario_id) REFERENCES cosmos.clientes(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_centro_custo_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_centro_custo_fkey FOREIGN KEY (id_centro_custo) REFERENCES cosmos.fin_centro_custo(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_fornecedor_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_fornecedor_fkey FOREIGN KEY (id_fornecedor) REFERENCES cosmos.fin_fornecedores(id);


--
-- Name: fin_contas_pagar fin_contas_pagar_id_plano_contas_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_pagar
    ADD CONSTRAINT fin_contas_pagar_id_plano_contas_fkey FOREIGN KEY (id_plano_contas) REFERENCES cosmos.fin_plano_contas(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_centro_custo_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_centro_custo_fkey FOREIGN KEY (id_centro_custo) REFERENCES cosmos.fin_centro_custo(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_cliente_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_cliente_fkey FOREIGN KEY (id_cliente) REFERENCES cosmos.fin_clientes(id);


--
-- Name: fin_contas_receber fin_contas_receber_id_plano_contas_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_contas_receber
    ADD CONSTRAINT fin_contas_receber_id_plano_contas_fkey FOREIGN KEY (id_plano_contas) REFERENCES cosmos.fin_plano_contas(id);


--
-- Name: fin_parcelas_pagar fin_parcelas_pagar_id_conta_pagar_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_pagar
    ADD CONSTRAINT fin_parcelas_pagar_id_conta_pagar_fkey FOREIGN KEY (id_conta_pagar) REFERENCES cosmos.fin_contas_pagar(id) ON DELETE CASCADE;


--
-- Name: fin_parcelas_receber fin_parcelas_receber_id_conta_receber_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_parcelas_receber
    ADD CONSTRAINT fin_parcelas_receber_id_conta_receber_fkey FOREIGN KEY (id_conta_receber) REFERENCES cosmos.fin_contas_receber(id) ON DELETE CASCADE;


--
-- Name: fin_plano_contas fin_plano_contas_id_pai_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.fin_plano_contas
    ADD CONSTRAINT fin_plano_contas_id_pai_fkey FOREIGN KEY (id_pai) REFERENCES cosmos.fin_plano_contas(id);


--
-- Name: mic fk_mic_crt; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic
    ADD CONSTRAINT fk_mic_crt FOREIGN KEY (crt_id) REFERENCES cosmos.crt(id) ON DELETE SET NULL;


--
-- Name: processos fk_processos_fatura_agregada; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT fk_processos_fatura_agregada FOREIGN KEY (fatura_agregada_id) REFERENCES cosmos.faturas_agregadas(id) ON DELETE SET NULL;


--
-- Name: itens_processo itens_processo_processo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.itens_processo
    ADD CONSTRAINT itens_processo_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES cosmos.processos(id) ON DELETE CASCADE;


--
-- Name: itens_processo itens_processo_produto_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.itens_processo
    ADD CONSTRAINT itens_processo_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES cosmos.produtos(id);


--
-- Name: livro_caixa_lancamentos livro_caixa_lancamentos_conta_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.livro_caixa_lancamentos
    ADD CONSTRAINT livro_caixa_lancamentos_conta_id_fkey FOREIGN KEY (conta_id) REFERENCES cosmos.livro_caixa_contas(id);


--
-- Name: memorandos memorandos_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.memorandos
    ADD CONSTRAINT memorandos_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES cosmos.fornecedores(id);


--
-- Name: mic mic_cliente_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic
    ADD CONSTRAINT mic_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES cosmos.clientes(id);


--
-- Name: mic_motoristas mic_motoristas_mic_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_motoristas
    ADD CONSTRAINT mic_motoristas_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES cosmos.mic(id) ON DELETE CASCADE;


--
-- Name: mic_motoristas mic_motoristas_motorista_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_motoristas
    ADD CONSTRAINT mic_motoristas_motorista_id_fkey FOREIGN KEY (motorista_id) REFERENCES cosmos.motoristas(id);


--
-- Name: mic_nfes_saida mic_nfes_saida_mic_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES cosmos.mic(id) ON DELETE CASCADE;


--
-- Name: mic_nfes_saida mic_nfes_saida_nfe_saida_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_nfes_saida
    ADD CONSTRAINT mic_nfes_saida_nfe_saida_id_fkey FOREIGN KEY (nfe_saida_id) REFERENCES cosmos.nfes_saida(id) ON DELETE CASCADE;


--
-- Name: mic mic_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic
    ADD CONSTRAINT mic_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES cosmos.transportadoras(id);


--
-- Name: mic_veiculos mic_veiculos_mic_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_veiculos
    ADD CONSTRAINT mic_veiculos_mic_id_fkey FOREIGN KEY (mic_id) REFERENCES cosmos.mic(id) ON DELETE CASCADE;


--
-- Name: mic_veiculos mic_veiculos_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.mic_veiculos
    ADD CONSTRAINT mic_veiculos_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES cosmos.veiculos(id);


--
-- Name: nfes_saida nfes_saida_processo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.nfes_saida
    ADD CONSTRAINT nfes_saida_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES cosmos.processos(id);


--
-- Name: nfes_saida nfes_saida_venda_local_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.nfes_saida
    ADD CONSTRAINT nfes_saida_venda_local_id_fkey FOREIGN KEY (venda_local_id) REFERENCES cosmos.vendas_locais(id);


--
-- Name: notas_entrada notas_entrada_conta_pagar_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada
    ADD CONSTRAINT notas_entrada_conta_pagar_id_fkey FOREIGN KEY (conta_pagar_id) REFERENCES cosmos.fin_contas_pagar(id);


--
-- Name: notas_entrada notas_entrada_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada
    ADD CONSTRAINT notas_entrada_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES cosmos.fornecedores(id);


--
-- Name: notas_entrada_itens notas_entrada_itens_nota_entrada_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_nota_entrada_id_fkey FOREIGN KEY (nota_entrada_id) REFERENCES cosmos.notas_entrada(id) ON DELETE CASCADE;


--
-- Name: notas_entrada_itens notas_entrada_itens_produto_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.notas_entrada_itens
    ADD CONSTRAINT notas_entrada_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES cosmos.produtos(id);


--
-- Name: numeracao_fiscal numeracao_fiscal_tipo_documento_codigo_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.numeracao_fiscal
    ADD CONSTRAINT numeracao_fiscal_tipo_documento_codigo_fkey FOREIGN KEY (tipo_documento_codigo) REFERENCES public.tipos_documento_fiscal(codigo);


--
-- Name: processo_documentos processo_documentos_marcado_por_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_documentos
    ADD CONSTRAINT processo_documentos_marcado_por_fkey FOREIGN KEY (marcado_por) REFERENCES cosmos.usuarios(id) ON DELETE SET NULL;


--
-- Name: processo_documentos processo_documentos_processo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_documentos
    ADD CONSTRAINT processo_documentos_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES cosmos.processos(id) ON DELETE CASCADE;


--
-- Name: processo_volumes processo_volumes_processo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processo_volumes
    ADD CONSTRAINT processo_volumes_processo_id_fkey FOREIGN KEY (processo_id) REFERENCES cosmos.processos(id) ON DELETE CASCADE;


--
-- Name: processos processos_cliente_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES cosmos.clientes(id);


--
-- Name: processos processos_corredor_codigo_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_corredor_codigo_fkey FOREIGN KEY (corredor_codigo) REFERENCES public.corredores(codigo);


--
-- Name: processos processos_fatura_agregada_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_fatura_agregada_id_fkey FOREIGN KEY (fatura_agregada_id) REFERENCES cosmos.faturas_agregadas(id);


--
-- Name: processos processos_memorando_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_memorando_id_fkey FOREIGN KEY (memorando_id) REFERENCES cosmos.memorandos(id) ON DELETE RESTRICT;


--
-- Name: processos processos_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES cosmos.transportadoras(id);


--
-- Name: processos processos_veiculo_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.processos
    ADD CONSTRAINT processos_veiculo_id_fkey FOREIGN KEY (veiculo_id) REFERENCES cosmos.veiculos(id) ON DELETE SET NULL;


--
-- Name: produtos produtos_fornecedor_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.produtos
    ADD CONSTRAINT produtos_fornecedor_id_fkey FOREIGN KEY (fornecedor_id) REFERENCES cosmos.fornecedores(id);


--
-- Name: veiculos veiculos_motorista_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.veiculos
    ADD CONSTRAINT veiculos_motorista_id_fkey FOREIGN KEY (motorista_id) REFERENCES cosmos.motoristas(id);


--
-- Name: veiculos veiculos_reboque_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.veiculos
    ADD CONSTRAINT veiculos_reboque_id_fkey FOREIGN KEY (reboque_id) REFERENCES cosmos.veiculos(id);


--
-- Name: veiculos veiculos_semi_reboque_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.veiculos
    ADD CONSTRAINT veiculos_semi_reboque_id_fkey FOREIGN KEY (semi_reboque_id) REFERENCES cosmos.veiculos(id);


--
-- Name: veiculos veiculos_transportadora_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.veiculos
    ADD CONSTRAINT veiculos_transportadora_id_fkey FOREIGN KEY (transportadora_id) REFERENCES cosmos.transportadoras(id);


--
-- Name: vendas_locais vendas_locais_cliente_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.vendas_locais
    ADD CONSTRAINT vendas_locais_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES cosmos.clientes_locais(id);


--
-- Name: vendas_locais_itens vendas_locais_itens_produto_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_produto_id_fkey FOREIGN KEY (produto_id) REFERENCES cosmos.produtos(id);


--
-- Name: vendas_locais_itens vendas_locais_itens_venda_id_fkey; Type: FK CONSTRAINT; Schema: cosmos; Owner: -
--

ALTER TABLE ONLY cosmos.vendas_locais_itens
    ADD CONSTRAINT vendas_locais_itens_venda_id_fkey FOREIGN KEY (venda_id) REFERENCES cosmos.vendas_locais(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict MK2RA7r5RIyo1CZRMo8oE73zmQ2783T2dgwT07v18S0gr2CdAPDORUwtI4aXtbN

