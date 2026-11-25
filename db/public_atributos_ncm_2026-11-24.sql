-- =============================================================================
-- AduanExp — catálogo OFICIAL de atributos por NCM (Siscomex / Portal Único)
-- Schema: public (REFERÊNCIA GLOBAL, compartilhada por todos os tenants)
-- Data: 2026-11-24
--
-- Fonte (PRODUÇÃO — a única que importamos):
--   https://portalunico.siscomex.gov.br/cadatributos/api/atributo-ncm/download/json
--   (ZIP com 1 JSON, regerado toda meia-noite). O arquivo de validação/treinamento
--   (val.portalunico...) tem OUTROS códigos — NUNCA misturar aqui.
--
-- Regra da casa: o app só faz SELECT em public. Quem escreve nestas tabelas é
-- EXCLUSIVAMENTE o importador scripts/import-atributos-ncm.cjs (manutenção SoftHam).
--
-- Relação com o tenant: <tenant>.due_atributos_ncm guarda o VALOR escolhido pela
-- empresa (depende do produto). Este catálogo diz QUAIS atributos a NCM exige, se são
-- obrigatórios, e quais valores o domínio aceita. Sem FK entre os dois de propósito
-- (tenant não pode depender de linha de public que o importador pode marcar como removida).
--
-- Consulta-alvo do app (atributos de exportação exigidos pelas NCMs dos itens):
--   SELECT na.ncm, na.atributo_codigo, na.obrigatorio, na.multivalorado,
--          a.nome_apresentacao, a.forma_preenchimento, na.informacao_adicional
--     FROM public.ncm_atributos na
--     JOIN public.atributos a ON a.codigo = na.atributo_codigo
--    WHERE na.ncm = ANY($1::bpchar[]) AND na.modalidade = 'EXPORTACAO'
--      AND na.data_inicio_vigencia <= current_date
--      AND (na.data_fim_vigencia IS NULL OR na.data_fim_vigencia >= current_date);
--   → atendida pela PK (ncm, modalidade, atributo_codigo).
--
-- Decisões (ver também os COMMENTs):
--  * ncm char(8) só dígitos — mesmo tipo de public.ncm.codigo e <tenant>.due_atributos_ncm.ncm.
--    SEM FK para public.ncm: o arquivo de 24/11 traz 140 NCMs que não existem lá.
--  * PK de ncm_atributos = (ncm, modalidade, atributo_codigo): serve direto o filtro
--    (ncm, modalidade) sem índice extra (um índice separado (ncm, modalidade) seria duplicata).
--  * Atributos que SOMEM do arquivo são MARCADOS (removido_em), não apagados: DU-Es antigas
--    guardam o código/valor em due_itens.atributos e a tela ainda precisa do nome/descrição
--    do domínio. Os VÍNCULOS (ncm_atributos) e as regras de condição são snapshot exato do
--    arquivo — o que sumiu é apagado, porque obrigação que não existe mais não pode valer.
--  * Atributos CONDICIONADOS (definidos só dentro de "condicionados" no JSON, ex.: ATT_3061,
--    ATT_5500) também entram em public.atributos (+ domínio), e a regra pai→filho vai em
--    public.atributos_condicionados. Sem isso o domínio deles ficaria preso num jsonb.
--  * Textos do catálogo externo em text (não varchar(n)): uma descrição maior amanhã não pode
--    derrubar o import diário. Códigos continuam com tamanho e formato verificados.
--  * modalidade com CHECK estrito: modalidade nova no arquivo faz o import FALHAR (transação
--    inteira, nada muda) — é proposital, porque a modalidade decide a obrigação na DU-E.
--
-- Idempotente. Rodar uma vez (no PRIMÁRIO):
--   SET search_path TO public; \i db/public_atributos_ncm_2026-11-24.sql
-- Depois, carga/atualização: node scripts/import-atributos-ncm.cjs [arquivo.json|.zip]
-- NÃO cria nada em schema de tenant.
-- =============================================================================
SET search_path TO public;

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) Catálogo de atributos
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atributos (
  codigo                   varchar(20)  NOT NULL,
  nome                     text         NOT NULL,
  nome_apresentacao        text         NOT NULL,
  definicao                text,
  orientacao_preenchimento text,
  forma_preenchimento      varchar(30)  NOT NULL,
  tamanho_maximo           integer,
  casas_decimais           smallint,
  mascara                  varchar(60),
  data_inicio_vigencia     date         NOT NULL,
  data_fim_vigencia        date,
  orgaos                   text[]       NOT NULL DEFAULT '{}',
  objetivos                jsonb        NOT NULL DEFAULT '[]',
  condicionante            boolean      NOT NULL DEFAULT false,
  detalhes                 jsonb        NOT NULL DEFAULT '{}',
  removido_em              timestamptz,
  atualizado_em            timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT atributos_pkey        PRIMARY KEY (codigo),
  CONSTRAINT atributos_codigo_ck   CHECK (codigo ~ '^ATT_[0-9]+$'),
  CONSTRAINT atributos_vigencia_ck CHECK (data_fim_vigencia IS NULL OR data_fim_vigencia >= data_inicio_vigencia)
);

COMMENT ON TABLE public.atributos IS
  'Catálogo OFICIAL de atributos (ATT_*) do Portal Único Siscomex, arquivo "atributos por NCM" de PRODUÇÃO (portalunico.siscomex.gov.br/cadatributos/api/atributo-ncm/download/json). Referência GLOBAL: o app só lê; escrita só pelo scripts/import-atributos-ncm.cjs. Inclui os atributos que aparecem apenas como condicionados.';
COMMENT ON COLUMN public.atributos.codigo IS 'Código do atributo, ex.: ATT_1090.';
COMMENT ON COLUMN public.atributos.nome IS 'nome (JSON).';
COMMENT ON COLUMN public.atributos.nome_apresentacao IS 'nomeApresentacao (JSON) — rótulo para a tela.';
COMMENT ON COLUMN public.atributos.forma_preenchimento IS 'formaPreenchimento: LISTA_ESTATICA, TEXTO, BOOLEANO, NUMERO_REAL, NUMERO_INTEIRO, DATA... (sem CHECK: forma nova não deve derrubar o import; o app trata desconhecida como texto).';
COMMENT ON COLUMN public.atributos.tamanho_maximo IS 'tamanhoMaximo (JSON), quando houver.';
COMMENT ON COLUMN public.atributos.casas_decimais IS 'casasDecimais (JSON), para NUMERO_REAL.';
COMMENT ON COLUMN public.atributos.mascara IS 'mascara (JSON), ex.: 999/9999.';
COMMENT ON COLUMN public.atributos.data_fim_vigencia IS 'NULL = vigente sem prazo (o JSON manda string vazia).';
COMMENT ON COLUMN public.atributos.orgaos IS 'Órgãos anuentes (siglas), ex.: {MCT,SECEX}.';
COMMENT ON COLUMN public.atributos.objetivos IS 'Objetivos como no JSON: [{codigo, descricao}] (3=Tratamento administrativo, 7=Produto...).';
COMMENT ON COLUMN public.atributos.condicionante IS 'atributoCondicionante (JSON): o valor dele torna outros atributos exigíveis (ver atributos_condicionados).';
COMMENT ON COLUMN public.atributos.detalhes IS 'Somente o que NÃO foi modelado em coluna/tabela: chaves desconhecidas do JSON, brid, e filtros/listaSubatributos quando não vazios. Vazio = nada além do modelado.';
COMMENT ON COLUMN public.atributos.removido_em IS 'Preenchido quando o atributo some do arquivo oficial (mantido para exibir DU-Es antigas); NULL = presente no último import. Volta a NULL se reaparecer.';
COMMENT ON COLUMN public.atributos.atualizado_em IS 'Último import que INSERIU ou ALTEROU a linha (import sem mudança não toca).';

-- ---------------------------------------------------------------------------
-- 2) Domínio (valores aceitos de LISTA_ESTATICA)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atributos_dominio (
  atributo_codigo varchar(20) NOT NULL,
  codigo          varchar(20) NOT NULL,
  descricao       text        NOT NULL,
  CONSTRAINT atributos_dominio_pkey PRIMARY KEY (atributo_codigo, codigo),
  CONSTRAINT atributos_dominio_atributo_fk FOREIGN KEY (atributo_codigo)
    REFERENCES public.atributos (codigo) ON DELETE CASCADE
);
-- FK atributo_codigo: coberta pela PK (coluna líder). Sem índice extra.

COMMENT ON TABLE public.atributos_dominio IS
  'Valores aceitos de cada atributo (dominio do JSON oficial). Referência GLOBAL, só leitura para o app. Para atributo removido do arquivo, o domínio fica congelado como estava (exibição de DU-E antiga).';
COMMENT ON COLUMN public.atributos_dominio.codigo IS 'Valor transmitido na DU-E (ex.: 01, 99, a). Sensível a maiúsculas, como no Portal.';

-- ---------------------------------------------------------------------------
-- 3) Regras de condição (pai → filho)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atributos_condicionados (
  atributo_codigo      varchar(20) NOT NULL,
  condicionado_codigo  varchar(20) NOT NULL,
  obrigatorio          boolean     NOT NULL,
  multivalorado        boolean     NOT NULL,
  descricao_condicao   text,
  condicao             jsonb       NOT NULL,
  data_inicio_vigencia date        NOT NULL,
  data_fim_vigencia    date,
  CONSTRAINT atributos_condicionados_pkey PRIMARY KEY (atributo_codigo, condicionado_codigo),
  CONSTRAINT atributos_condicionados_pai_fk FOREIGN KEY (atributo_codigo)
    REFERENCES public.atributos (codigo) ON DELETE CASCADE,
  CONSTRAINT atributos_condicionados_filho_fk FOREIGN KEY (condicionado_codigo)
    REFERENCES public.atributos (codigo) ON DELETE CASCADE,
  CONSTRAINT atributos_condicionados_vigencia_ck CHECK (data_fim_vigencia IS NULL OR data_fim_vigencia >= data_inicio_vigencia)
);
-- FK atributo_codigo: coberta pela PK. FK condicionado_codigo: índice próprio (busca
-- "quem condiciona este atributo" e o CASCADE do pai→filho).
CREATE INDEX IF NOT EXISTS atributos_condicionados_filho_idx
  ON public.atributos_condicionados (condicionado_codigo);

COMMENT ON TABLE public.atributos_condicionados IS
  'Regra do catálogo oficial: quando o atributo condicionante (atributo_codigo) satisfaz "condicao", o condicionado passa a ser exigível (obrigatorio). Achatado de "condicionados" do JSON (aninhamento de até 4 níveis vira linhas pai→filho). Snapshot exato do último import. Só leitura para o app.';
COMMENT ON COLUMN public.atributos_condicionados.condicao IS
  'Árvore como no JSON: {operador (==, !=), valor, composicao (||, &&), condicao: {...}}.';
COMMENT ON COLUMN public.atributos_condicionados.descricao_condicao IS
  'Texto legível do Portal, ex.: ''ATT_8822'' Igual ''1'' OU ''ATT_8822'' Igual ''2''.';

-- ---------------------------------------------------------------------------
-- 4) Vínculo NCM × atributo × modalidade
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ncm_atributos (
  ncm                  char(8)     NOT NULL,
  modalidade           varchar(12) NOT NULL,
  atributo_codigo      varchar(20) NOT NULL,
  obrigatorio          boolean     NOT NULL,
  multivalorado        boolean     NOT NULL,
  data_inicio_vigencia date        NOT NULL,
  data_fim_vigencia    date,
  informacao_adicional text,
  CONSTRAINT ncm_atributos_pkey PRIMARY KEY (ncm, modalidade, atributo_codigo),
  CONSTRAINT ncm_atributos_atributo_fk FOREIGN KEY (atributo_codigo)
    REFERENCES public.atributos (codigo),
  CONSTRAINT ncm_atributos_ncm_ck        CHECK (ncm ~ '^[0-9]{8}$'),
  CONSTRAINT ncm_atributos_modalidade_ck CHECK (modalidade IN ('EXPORTACAO', 'IMPORTACAO')),
  CONSTRAINT ncm_atributos_vigencia_ck   CHECK (data_fim_vigencia IS NULL OR data_fim_vigencia >= data_inicio_vigencia)
);
-- FK atributo_codigo NÃO é líder da PK → índice próprio. Serve o FK (DELETE/UPDATE em
-- atributos) e a pergunta "quais NCMs exigem ATT_x" (tela de configuração da DU-E).
CREATE INDEX IF NOT EXISTS ncm_atributos_atributo_idx
  ON public.ncm_atributos (atributo_codigo);

COMMENT ON TABLE public.ncm_atributos IS
  'Quais atributos cada NCM exige, por modalidade (listaNcm do arquivo OFICIAL de produção do Portal Único). Snapshot exato do último import (vínculo que sumiu do arquivo é apagado). Referência GLOBAL, só leitura para o app. Sem FK para public.ncm de propósito (o arquivo traz NCMs que public.ncm não tem).';
COMMENT ON COLUMN public.ncm_atributos.ncm IS 'NCM de 8 dígitos sem pontuação (o JSON traz 9999.99.99).';
COMMENT ON COLUMN public.ncm_atributos.modalidade IS 'Normalizada sem acento: EXPORTACAO (JSON "Exportação") ou IMPORTACAO ("Importação"). Modalidade nova = import falha de propósito (revisar CHECK).';
COMMENT ON COLUMN public.ncm_atributos.data_fim_vigencia IS 'NULL = sem fim (o arquivo de 24/11 não traz fim nos vínculos; coluna pronta se vier).';
COMMENT ON COLUMN public.ncm_atributos.informacao_adicional IS 'informacaoAdicional do vínculo (orientação ao usuário), ex.: "Se não for aplicável, informar não se aplica".';

-- ---------------------------------------------------------------------------
-- 5) Log de importação (de quando é a referência)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atributos_importacao (
  id                 bigint GENERATED ALWAYS AS IDENTITY,
  versao             varchar(20)  NOT NULL,
  nome_arquivo       text         NOT NULL,
  origem             text         NOT NULL,
  sha256             char(64)     NOT NULL,
  qtd_ncm            integer      NOT NULL,
  qtd_atributos      integer      NOT NULL,
  qtd_condicionados  integer      NOT NULL,
  qtd_vinculos       integer      NOT NULL,
  qtd_dominio        integer      NOT NULL,
  alteracoes         jsonb        NOT NULL,
  duracao_ms         integer      NOT NULL,
  importado_em       timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT atributos_importacao_pkey PRIMARY KEY (id)
);
-- "Último import" = ORDER BY id DESC LIMIT 1 → PK. Sem índice extra.

COMMENT ON TABLE public.atributos_importacao IS
  'Uma linha por execução do scripts/import-atributos-ncm.cjs (inclusive as que não mudaram nada: prova de que o job rodou). versao = campo "versao" do JSON oficial.';
COMMENT ON COLUMN public.atributos_importacao.origem IS 'URL oficial (download) ou caminho do arquivo local.';
COMMENT ON COLUMN public.atributos_importacao.sha256 IS 'SHA-256 do JSON descompactado.';
COMMENT ON COLUMN public.atributos_importacao.qtd_ncm IS 'NCMs em listaNcm do arquivo, inclusive as de lista vazia (não exigem atributo e por isso não geram linha em ncm_atributos — no arquivo de 24/11: 10.573 no total, 7.919 com atributo).';
COMMENT ON COLUMN public.atributos_importacao.qtd_atributos IS 'Atributos de detalhesAtributos (nível superior).';
COMMENT ON COLUMN public.atributos_importacao.qtd_condicionados IS 'Relações pai→filho (atributos_condicionados) no arquivo.';
COMMENT ON COLUMN public.atributos_importacao.qtd_dominio IS 'Linhas de domínio no arquivo (todos os atributos, inclusive condicionados).';
COMMENT ON COLUMN public.atributos_importacao.alteracoes IS 'Diferença aplicada por tabela: {tabela: {inseridos, alterados, removidos}}. Tudo zero = arquivo igual ao banco.';

COMMIT;
