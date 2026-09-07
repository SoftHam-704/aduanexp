-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- MÓDULO DFe · FASE 1 — MDF-e (Manifesto Eletrônico de Documentos Fiscais, modelo 58)
-- Rodar por tenant:  SET search_path TO "<tenant>", public;  \i db/mdfe_fase1_tenant.sql
-- Idempotente. Pré-requisito: db/dfe_cte_mdfe_2026-08-07.sql (catálogo + numeração).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
--
-- POR QUE MDF-e ANTES DO CT-e: no rodoviário o MDF-e pode referenciar as NF-es DIRETAMENTE
-- (`tpEmit = 2`, carga própria), sem depender de o CT-e existir. Entrega valor primeiro.
--
-- DE ONDE VEIO O DESENHO — duas fontes, e o que se pegou de cada:
--   · `MeuDFe/backend/src/lib/mdfe-payload.ts` (produção, MDF-e autorizado em SEFAZ-MS 30/05):
--     as REGRAS FISCAIS e o shape do payload ACBr. Rejeições 407/578/638/698/699/740/745 já
--     mapeadas lá e na skill `mdfe-routines`.
--   · o MIC deste projeto: a ESTRUTURA relacional. O MeuDFe guarda o formulário inteiro num
--     `form` jsonb — funciona lá, seria retrocesso aqui: o AduanExp já tem `veiculos`,
--     `motoristas`, `transportadoras` e `nfes_saida` relacionais, e o MIC já resolveu
--     "um caminhão + N documentos + condutores" com tabelas filhas por papel. Duplicar isso
--     em JSON criaria a segunda verdade sobre a mesma frota.
--
-- O jsonb aparece em UM lugar só: `payload_enviado` — o snapshot do que foi transmitido, que
-- pela regra #4 do CLAUDE.md NUNCA se normaliza via JOIN.
-- ═══════════════════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS mdfe (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Identificação SEFAZ. `numero`/`serie` vêm de numeracao_fiscal (tipo 'MDFE').
    serie                  integer     NOT NULL DEFAULT 1,
    numero                 integer     NOT NULL,
    chave                  varchar(44),
    ambiente               varchar(12) NOT NULL DEFAULT 'homologacao',
    status                 varchar(14) NOT NULL DEFAULT 'RASCUNHO',

    -- tpEmit: 1 = prestador de serviço de transporte · 2 = carga própria.
    -- Numa comercial exportadora o caso normal é 2 (a mercadoria é dela). Com 2, o manifesto
    -- referencia NF-es; com 1, referencia CT-es — e a regra 578 passa a exigir contratante.
    tipo_emitente          smallint    NOT NULL DEFAULT 2,

    -- Percurso. UF sempre 2 letras; município de carregamento é obrigatório no XML (infMunCarrega)
    -- e o de descarregamento vem de cada documento vinculado (infMunDescarga).
    uf_inicio              char(2)     NOT NULL,
    uf_fim                 char(2)     NOT NULL,
    municipio_carga_id     integer     REFERENCES public.cidades (id),
    municipio_carga_nome   varchar(80),          -- snapshot do nome impresso/transmitido

    -- Transporte. Reaproveita a frota que já existe — nada de placa solta em JSON.
    transportadora_id      uuid        REFERENCES transportadoras (id),
    veiculo_id             uuid        REFERENCES veiculos (id),      -- cavalo (veicTracao)
    rntrc                  varchar(12),                              -- ANTT; obrigatório p/ tpEmit 1

    -- Carga. `numeric` por regra da casa (nunca double).
    produto_predominante   varchar(120),
    valor_carga            numeric(15,2) NOT NULL DEFAULT 0,
    peso_carga             numeric(15,4) NOT NULL DEFAULT 0,
    unidade_peso           smallint    NOT NULL DEFAULT 1,           -- 1=KG · 2=TON

    -- Datas
    data_emissao           timestamptz,
    data_inicio_viagem     timestamptz,

    -- Retorno da SEFAZ
    protocolo              varchar(20),
    codigo_status          integer,
    motivo_rejeicao        text,

    -- ⚠️ EXCEÇÃO FISCAL (CLAUDE.md §4): snapshot do que foi transmitido e do que voltou.
    -- Preservados como emitidos — nunca normalizar, nunca "corrigir".
    payload_enviado        jsonb,
    resposta               jsonb,
    xml                    text,

    -- Encerramento: MDF-e autorizado que não é encerrado fica pendente na SEFAZ e bloqueia
    -- o próximo. É a pegadinha clássica do modelo 58 — daí o campo ser de primeira classe.
    encerrado_em           timestamptz,
    encerrado_municipio_id integer     REFERENCES public.cidades (id),

    observacoes            text,
    ativo                  boolean     NOT NULL DEFAULT true,
    criado_em              timestamptz NOT NULL DEFAULT now(),
    atualizado_em          timestamptz,

    CONSTRAINT chk_mdfe_ambiente      CHECK (ambiente IN ('homologacao', 'producao')),
    CONSTRAINT chk_mdfe_status        CHECK (status IN ('RASCUNHO','PROCESSANDO','AUTORIZADO','REJEITADO','CANCELADO','ENCERRADO')),
    CONSTRAINT chk_mdfe_tipo_emitente CHECK (tipo_emitente IN (1, 2)),
    CONSTRAINT chk_mdfe_unid_peso     CHECK (unidade_peso IN (1, 2)),
    CONSTRAINT chk_mdfe_numero        CHECK (numero >= 1),
    -- Lição do MIC (07/2026): número sem UNIQUE deixou dois documentos nascerem iguais.
    CONSTRAINT unq_mdfe_serie_numero  UNIQUE (serie, numero)
);

-- Condutores. O modal rodoviário aceita mais de um (titular e reserva), como no MIC.
CREATE TABLE IF NOT EXISTS mdfe_condutores (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mdfe_id      uuid NOT NULL REFERENCES mdfe (id) ON DELETE CASCADE,
    motorista_id uuid          REFERENCES motoristas (id),
    -- Snapshot do que foi transmitido: o cadastro pode mudar depois da autorização.
    nome         varchar(120) NOT NULL,
    cpf          varchar(14),
    criado_em    timestamptz NOT NULL DEFAULT now()
);

-- Documentos manifestados. `tpEmit=2` → NF-e; `tpEmit=1` → CT-e.
-- `nfe_saida_id` aponta para a nossa NF-e quando o documento é nosso; fica NULL quando a chave
-- é de terceiro (o manifesto pode carregar nota que não emitimos).
CREATE TABLE IF NOT EXISTS mdfe_documentos (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mdfe_id                uuid NOT NULL REFERENCES mdfe (id) ON DELETE CASCADE,
    tipo                   varchar(5) NOT NULL,          -- 'NFE' | 'CTE'
    chave                  varchar(44) NOT NULL,
    nfe_saida_id           uuid REFERENCES nfes_saida (id),
    valor                  numeric(15,2),
    peso                   numeric(15,4),
    municipio_descarga_id  integer REFERENCES public.cidades (id),
    municipio_descarga_nome varchar(80),
    criado_em              timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT chk_mdfe_doc_tipo  CHECK (tipo IN ('NFE', 'CTE')),
    -- A mesma chave duas vezes no mesmo manifesto é erro de operação, não caso de uso.
    CONSTRAINT unq_mdfe_doc_chave UNIQUE (mdfe_id, chave)
);

-- Eventos (cancelamento, encerramento, inclusão de condutor/DF-e). `resposta` crua preservada,
-- mesmo padrão adotado em `nfe_eventos` em 05/08/2026.
CREATE TABLE IF NOT EXISTS mdfe_eventos (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mdfe_id     uuid NOT NULL REFERENCES mdfe (id) ON DELETE CASCADE,
    evento      varchar(40) NOT NULL,
    sequencia   integer NOT NULL DEFAULT 1,
    justificativa text,
    protocolo   varchar(20),
    codigo_status integer,
    resposta    jsonb,
    data_evento timestamptz NOT NULL DEFAULT now(),
    criado_em   timestamptz NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- ÍNDICES — regra inegociável #3: FK SEMPRE indexada.
-- A auditoria de 29/06 encontrou 14 FKs sem índice no colorado; não repetir o erro.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_mdfe_transportadora   ON mdfe (transportadora_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_veiculo          ON mdfe (veiculo_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_mun_carga        ON mdfe (municipio_carga_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_mun_encerr       ON mdfe (encerrado_municipio_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_status           ON mdfe (status);
CREATE INDEX IF NOT EXISTS idx_mdfe_chave            ON mdfe (chave);
-- Consulta do dia a dia: "quais manifestos autorizados ainda não foram encerrados?"
CREATE INDEX IF NOT EXISTS idx_mdfe_pendente_encerrar
    ON mdfe (data_emissao DESC) WHERE status = 'AUTORIZADO' AND encerrado_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_mdfe_cond_mdfe        ON mdfe_condutores (mdfe_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_cond_motorista   ON mdfe_condutores (motorista_id);

CREATE INDEX IF NOT EXISTS idx_mdfe_doc_mdfe         ON mdfe_documentos (mdfe_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_doc_nfe          ON mdfe_documentos (nfe_saida_id);
CREATE INDEX IF NOT EXISTS idx_mdfe_doc_mun          ON mdfe_documentos (municipio_descarga_id);

CREATE INDEX IF NOT EXISTS idx_mdfe_ev_mdfe          ON mdfe_eventos (mdfe_id, data_evento DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- Conferência: estrutura criada e nenhuma FK sem índice
-- ─────────────────────────────────────────────────────────────────────────────
SELECT c.conrelid::regclass AS tabela, a.attname AS coluna_fk
  FROM pg_constraint c
  JOIN unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
 WHERE c.contype = 'f'
   AND c.conrelid::regclass::text IN ('mdfe','mdfe_condutores','mdfe_documentos','mdfe_eventos')
   AND NOT EXISTS (
     SELECT 1 FROM pg_index i
      WHERE i.indrelid = c.conrelid AND a.attnum = ANY (i.indkey))
 ORDER BY 1, 2;
