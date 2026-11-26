-- =============================================================================
-- veiculos_chassi_da_marca_2026-11-26.sql
-- Separa o CHASSI que o legado guardava colado no FIM de veiculos.marca para a
-- coluna veiculos.chassi (criada por db/cct_manifestacao_tenant.sql), deixando a
-- marca limpa. Motivo: campo 12 do MIC ("Marca e numero") sem o chassi.
--
-- Escopo autorizado pelo dono (26/11/2026): SOMENTE aquidaban e cosmos.
-- Colorado: nada a fazer (0 linhas casam). Nao mexe em nenhuma outra coluna
-- (atualizado_em fica como esta, de proposito).
--
-- Como rodar (por tenant, no PRIMARIO):
--   SET search_path TO "aquidaban", public; \i db/veiculos_chassi_da_marca_2026-11-26.sql
--   SET search_path TO "cosmos",    public; \i db/veiculos_chassi_da_marca_2026-11-26.sql
--
-- Idempotente: so toca linhas com chassi IS NULL; a 2a execucao altera 0.
--
-- Regra:
--   chassi_novo = os ultimos 17 alfanumericos da marca (case-insensitive)
--   marca_nova  = a marca sem esse sufixo e sem o separador ([espaco/tab]/-)
--   PULA a linha se:
--     a) marca_nova ficaria vazia;
--     b) o "chassi" esta GRUDADO em mais alfanumericos (sequencia > 17) E comeca
--        com letra -> e corte errado de um chassi com 18-20 caracteres ou com
--        sufixo (ex.: "SCANIA  9BSTH4X2ZK32366304", "VOLVO\t9BVAS02C48E737152REM",
--        "IVECO EUROTECH93ZM2APH058700"). Chassi brasileiro comeca com digito;
--        os legitimos que comecam com letra (VLUR..., XLER..., AGSA...) vem
--        separados por espaco e continuam entrando.
--   Linhas puladas ficam para acerto manual na tela de Veiculos.
--
-- Rede de seguranca: antes de alterar, cada linha vai para
--   _bkp_veiculos_marca_20261126 (id, placa, marca_antiga, chassi_antigo)
-- no PROPRIO tenant. Tabela de servico, fora do app; dropar quando o cliente
-- confirmar a impressao do MIC (ver DESFAZER / LIMPEZA no fim).
-- =============================================================================

CREATE TABLE IF NOT EXISTS _bkp_veiculos_marca_20261126 (
  id            uuid        PRIMARY KEY,
  placa         varchar(8)  NOT NULL,
  marca_antiga  varchar(80),
  chassi_antigo varchar(20),
  gravado_em    timestamptz NOT NULL DEFAULT now()
);

WITH alvo AS (
  SELECT v.id,
         v.placa,
         v.marca,
         v.chassi,
         upper(substring(v.marca FROM '(?i)([A-Z0-9]{17})\s*$')) AS chassi_novo,
         NULLIF(btrim(regexp_replace(v.marca, '[\s/-]*[A-Z0-9]{17}\s*$', '', 'i'),
                      E' \t\r\n'), '')                          AS marca_nova
    FROM veiculos v
   WHERE v.chassi IS NULL
     AND v.marca ~* '[A-Z0-9]{17}\s*$'
),
ok AS (
  SELECT *
    FROM alvo
   WHERE marca_nova IS NOT NULL
     AND NOT (marca ~* '[A-Z0-9]{18}\s*$' AND chassi_novo !~ '^[0-9]')
),
bkp AS (
  INSERT INTO _bkp_veiculos_marca_20261126 (id, placa, marca_antiga, chassi_antigo)
  SELECT id, placa, marca, chassi FROM ok
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
UPDATE veiculos v
   SET marca  = ok.marca_nova,
       chassi = ok.chassi_novo
  FROM ok
 WHERE v.id = ok.id
   AND v.chassi IS NULL;

-- -----------------------------------------------------------------------------
-- DESFAZER (por tenant). So reverte linhas cujo chassi ainda e o que este
-- script gravou -- se alguem editou o veiculo depois, a edicao e preservada.
--
--   SET search_path TO "<tenant>", public;
--   UPDATE veiculos v
--      SET marca  = b.marca_antiga,
--          chassi = b.chassi_antigo
--     FROM _bkp_veiculos_marca_20261126 b
--    WHERE v.id = b.id
--      AND v.chassi = upper(substring(b.marca_antiga FROM '(?i)([A-Z0-9]{17})\s*$'));
--
-- LIMPEZA (quando o cliente confirmar o MIC impresso):
--   DROP TABLE IF EXISTS "<tenant>"._bkp_veiculos_marca_20261126;
-- -----------------------------------------------------------------------------
