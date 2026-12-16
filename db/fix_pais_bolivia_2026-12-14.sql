-- ============================================================================
--  public.paises: inclui a BOLIVIA e corrige o pais de 1 cliente (aquidaban)
--  2026-12-14, aprovado pelo dono. So dado, sem DDL. Ja aplicado no primario.
--  ---------------------------------------------------------------------------
--  A tabela nao tinha a Bolivia; o cliente foi gravado como Paraguai.
--  codigo_bacen '973' (decisao do dono: a NF-e 4570, autorizada em 2021, usou
--  <cPais>973</cPais>). Vai sem conversao para o cPais da NF-e (XSD [0-9]{1,4}).
--  codigo_iso 'BO' e o que a DU-E usa.
--
--  ATENCAO: public.paises e GLOBAL (vale para todos os tenants).
--  IDEMPOTENTE. Roda uma vez no cluster, no PRIMARIO. SQL puro (psql ou pg).
--  codigo_iso nao tem UNIQUE, por isso NOT EXISTS em vez de ON CONFLICT.
--  O UPDATE so troca Paraguai -> Bolivia; se alguem ja tiver escolhido outro
--  pais, nada muda.
--  Reverter o cliente: pais_id = (SELECT id FROM public.paises WHERE codigo_iso='PY').
-- ============================================================================
BEGIN;

INSERT INTO public.paises (codigo_bacen, codigo_iso, nome_pt, nome_en, ativo)
SELECT '973', 'BO', 'Bolívia', 'Bolivia', TRUE
 WHERE NOT EXISTS (
   SELECT 1 FROM public.paises
    WHERE codigo_iso = 'BO' OR lpad(codigo_bacen, 4, '0') = '0973');

-- Converge a linha gravada na 1a versao deste script ('0973').
UPDATE public.paises SET codigo_bacen = '973'
 WHERE codigo_iso = 'BO' AND codigo_bacen = '0973';

UPDATE aquidaban.clientes
   SET pais_id = (SELECT id FROM public.paises WHERE codigo_iso = 'BO' AND codigo_bacen = '973')
 WHERE id = 'a4c3408a-f0c4-44cc-bbed-a7a6fff096fd'
   AND pais_id = (SELECT id FROM public.paises WHERE codigo_iso = 'PY');

-- Mesmo dia, 2o pedido do dono: a UF do mesmo cliente veio com um pedaco do
-- nome do pais; estrangeiro usa 'EX'.
UPDATE aquidaban.clientes
   SET uf = 'EX'
 WHERE id = 'a4c3408a-f0c4-44cc-bbed-a7a6fff096fd'
   AND uf = 'Plurinacional ';

-- Aborta tudo se o resultado nao for o esperado.
DO $$
BEGIN
  IF (SELECT count(*) FROM public.paises WHERE codigo_iso = 'BO' AND codigo_bacen = '973' AND ativo) <> 1 THEN
    RAISE EXCEPTION 'Bolivia ausente, duplicada ou divergente em public.paises';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM aquidaban.clientes c JOIN public.paises p ON p.id = c.pais_id
                  WHERE c.id = 'a4c3408a-f0c4-44cc-bbed-a7a6fff096fd' AND p.codigo_iso = 'BO') THEN
    RAISE EXCEPTION 'Cliente nao ficou com o pais Bolivia';
  END IF;
END $$;

COMMIT;
