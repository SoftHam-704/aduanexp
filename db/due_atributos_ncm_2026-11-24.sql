-- =============================================================================
-- AduanExp — atributos de NCM exigidos pela DU-E (2026-11-24)
--
-- Motivo: o Portal Único recusou a DU-E com CADA-ER5008
--   "O Atributo ATT_1090 - Detalhamento para o NCM 73083000 é obrigatório".
-- Algumas NCMs exigem atributos (ProductCharacteristics, códigos ATT_*). O VALOR
-- depende do produto da empresa (ex.: ATT_1090='01' = janela p/ vidro >100mm;
-- '99' = DEMAIS) → é CONFIGURAÇÃO DO TENANT, não referência global (public é
-- só leitura, mantida pela SoftHam).
--
-- Uso pelo app: ao montar/preencher a DU-E, para as NCMs dos itens
--   SELECT ncm, codigo, valor FROM due_atributos_ncm
--    WHERE ncm = ANY($1::bpchar[]) AND ativo
--    ORDER BY ncm, codigo, valor;
-- e o resultado vira due_itens.atributos (jsonb [{codigo, valor}]); atributo
-- multivalorado repete o código (o builder já repete o TypeCode).
--
-- Decisões:
--  * ncm char(8) só dígitos — mesmo tipo de due_itens.ncm / produtos.ncm /
--    itens_processo.ncm (comparação direta, sem cast nem máscara).
--  * UNIQUE (ncm, codigo, valor) — permite atributo MULTIVALORADO (vários
--    valores do mesmo código para a mesma NCM), mas impede a linha duplicada.
--    Se um atributo monovalorado receber 2 valores, quem acusa é o Portal
--    (o catálogo de atributos é da RFB; não replicamos a cardinalidade aqui).
--  * valor sem espaço nas pontas (CHECK valor = btrim(valor)) — senão ' 99' e
--    '99' furariam o UNIQUE e o Portal recusaria (DUEX-ER0027 para vazio).
--  * Índice: o próprio índice do UNIQUE começa por ncm e atende a busca acima
--    (WHERE ncm = ANY(...) AND ativo). Um índice parcial (ncm) WHERE ativo seria
--    DUPLICATA — custo de escrita sem ganho; tabela de dezenas de linhas.
--    Não há FK (ncm não referencia public.ncm de propósito: a tabela global
--    pode não ter a NCM e o tenant não pode editá-la) → FK-sem-índice = 0.
--  * atualizado_em sem default (padrão da casa, como due.atualizado_em): o app
--    grava now() no UPDATE; NULL = nunca alterado.
--  * Sem seed aqui. O seed da Colorado está COMENTADO no fim (rodar só com OK
--    do dono).
--
-- Idempotente. Rodar por tenant:
--   SET search_path TO "<tenant>", public; \i db/due_atributos_ncm_2026-11-24.sql
-- (nomes sem schema qualificado, de propósito: dependem do search_path)
-- Aplicar em colorado/cosmos/aquidaban SOMENTE com autorização do dono (produção).
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS due_atributos_ncm (
  id             uuid         NOT NULL DEFAULT gen_random_uuid(),
  ncm            char(8)      NOT NULL,
  codigo         varchar(20)  NOT NULL,
  valor          varchar(100) NOT NULL,
  descricao      varchar(200),
  ativo          boolean      NOT NULL DEFAULT true,
  criado_em      timestamptz  NOT NULL DEFAULT now(),
  atualizado_em  timestamptz,
  CONSTRAINT due_atributos_ncm_pkey       PRIMARY KEY (id),
  CONSTRAINT due_atributos_ncm_uk         UNIQUE (ncm, codigo, valor),
  CONSTRAINT due_atributos_ncm_ncm_ck     CHECK (ncm ~ '^[0-9]{8}$'),
  CONSTRAINT due_atributos_ncm_codigo_ck  CHECK (codigo ~ '^ATT_[0-9]+$'),
  CONSTRAINT due_atributos_ncm_valor_ck   CHECK (btrim(valor) <> '' AND valor = btrim(valor))
);

COMMENT ON TABLE due_atributos_ncm IS
  'Atributos de NCM exigidos pela DU-E (ProductCharacteristics, códigos ATT_*), configurados POR EMPRESA: o valor depende do produto do tenant. Copiados para due_itens.atributos ao montar a DU-E. Multivalorado = várias linhas com o mesmo (ncm, codigo).';
COMMENT ON COLUMN due_atributos_ncm.ncm IS
  'NCM de 8 dígitos, sem pontuação (mesmo formato de due_itens.ncm).';
COMMENT ON COLUMN due_atributos_ncm.codigo IS
  'Código do atributo no catálogo da RFB/Portal Único, ex.: ATT_1090.';
COMMENT ON COLUMN due_atributos_ncm.valor IS
  'Valor do domínio do atributo, ex.: 99 (DEMAIS). Sem espaços nas pontas.';
COMMENT ON COLUMN due_atributos_ncm.descricao IS
  'Texto de apoio para a tela (ex.: Destaque - DEMAIS); não é transmitido.';
COMMENT ON COLUMN due_atributos_ncm.ativo IS
  'false = não aplicar na próxima DU-E (preserva o histórico da configuração).';
COMMENT ON COLUMN due_atributos_ncm.atualizado_em IS
  'Gravado pelo app no UPDATE; NULL = nunca alterado.';

COMMIT;

-- =============================================================================
-- SEED DA COLORADO — NÃO RODAR SEM OK DO DONO.
-- Origem: DU-E real da Colorado (7308.30.00 → ATT_1090='99'; 8481.80.99 → ATT_1195='99').
-- Idempotente (ON CONFLICT na chave natural).
-- =============================================================================
-- SET search_path TO "colorado", public;
-- INSERT INTO due_atributos_ncm (ncm, codigo, valor, descricao) VALUES
--   ('73083000', 'ATT_1090', '99', 'Detalhamento - DEMAIS'),
--   ('84818099', 'ATT_1195', '99', 'Destaque - DEMAIS')
-- ON CONFLICT (ncm, codigo, valor) DO NOTHING;
