-- ============================================================================
--  Transportadora ÚNICA — tenant colorado — 2026-08-05
--  ---------------------------------------------------------------------------
--  Pedido do dono, a pedido do João: a COLORADO TRANSPORTES LTDA
--  (CNPJ 32.488.581/0001-49) deve ser a ÚNICA transportadora cadastrada —
--  "eles trabalham em conjunto".
--
--  Por que ele via DUAS na tela: `BaseRepository.list` NÃO filtra `ativo`, então
--  a duplicata inativada pelo preflight continuava listada. Inativar não bastava;
--  aqui as demais são REMOVIDAS de fato.
--
--  ⚠️ Os VEÍCULOS das outras transportadoras são MIGRADOS, não apagados. O
--  `proprietario_nome` de cada um é preservado — o dono do caminhão (AIRTON, RUDI,
--  SARA…) é dado do VEÍCULO e vai no campo 9 do MIC ("proprietário do caminhão
--  original"). O que muda é só a transportadora CONTRATADA.
--
--  Seguro: mic, crt e faturas_agregadas estão vazias; nenhum processo aponta para
--  as removidas (só a que fica tem 10). A guarda abaixo aborta se isso mudar.
--  IDEMPOTENTE.
-- ============================================================================
\set ON_ERROR_STOP on
BEGIN;
SET search_path TO colorado, public;

\echo '--- ANTES ---'
SELECT nome, cnpj, ativo, (SELECT count(*) FROM veiculos v WHERE v.transportadora_id=t.id) veiculos,
       (SELECT count(*) FROM processos p WHERE p.transportadora_id=t.id) processos
  FROM transportadoras t ORDER BY nome, cnpj;

-- GUARDA: nenhuma das que serão removidas pode estar em uso por processo/MIC/CRT.
DO $$
DECLARE usos int;
BEGIN
  SELECT count(*) INTO usos FROM transportadoras t
   WHERE regexp_replace(t.cnpj,'\D','','g') <> '32488581000149'
     AND ( EXISTS (SELECT 1 FROM processos p WHERE p.transportadora_id = t.id)
        OR EXISTS (SELECT 1 FROM mic m      WHERE m.transportadora_id = t.id)
        OR EXISTS (SELECT 1 FROM crt c      WHERE c.transportadora_id = t.id) );
  IF usos > 0 THEN
    RAISE EXCEPTION 'ABORTADO: % transportadora(s) a remover ainda em uso por processo/MIC/CRT.', usos;
  END IF;
END $$;

-- 1) Veículos das outras → COLORADO TRANSPORTES (contratada única).
UPDATE veiculos v
   SET transportadora_id = (SELECT id FROM transportadoras
                             WHERE regexp_replace(cnpj,'\D','','g') = '32488581000149' LIMIT 1),
       atualizado_em = now()
 WHERE v.transportadora_id IS NOT NULL
   AND v.transportadora_id <> (SELECT id FROM transportadoras
                                WHERE regexp_replace(cnpj,'\D','','g') = '32488581000149' LIMIT 1);

-- 2) Remove as demais.
DELETE FROM transportadoras
 WHERE regexp_replace(cnpj,'\D','','g') <> '32488581000149';

\echo '--- DEPOIS ---'
SELECT nome, nome_fantasia, cnpj, inscricao_estadual, rntrc, endereco, numero, cep, uf, ativo,
       (SELECT count(*) FROM veiculos v WHERE v.transportadora_id=t.id) veiculos
  FROM transportadoras t;

\echo '--- proprietarios dos veiculos (PRESERVADOS) ---'
SELECT proprietario_nome, count(*) FROM veiculos GROUP BY 1 ORDER BY 1;

COMMIT;
