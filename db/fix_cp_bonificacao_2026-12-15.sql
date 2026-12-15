-- fix_cp_bonificacao_2026-12-15.sql
-- Remove 2 contas a pagar geradas indevidamente para notas de bonificacao (sem cobranca no XML).
-- Tenant: aquidaban (APLICADO em 15/12/2026). Idempotente: se ja aplicado, nao faz nada.
-- Rodar: SET search_path TO "aquidaban", public; \i db/fix_cp_bonificacao_2026-12-15.sql
-- Escopo: notas_entrada.conta_pagar_id (ponteiro -> NULL) e DELETE das contas 171/172
--         (parcelas 565/566 saem por ON DELETE CASCADE). Nao toca nota, itens, estoque, custo.
-- Travas: cada conta ABERTO, valor_pago = 0, 1 parcela, sem baixa, referenciada so pela nota alvo.
BEGIN;
SET LOCAL search_path TO aquidaban, public;

DO $fix$
DECLARE
  nota_ids uuid[] := ARRAY['0bd07991-0a64-42f2-aed2-7b624521958a','50348e6e-11ae-498d-a93d-388d7c4f6783']::uuid[];
  existentes int;
  ok int;
BEGIN
  SELECT count(*) INTO existentes FROM fin_contas_pagar WHERE id IN (171,172);
  IF existentes = 0 THEN
    RAISE NOTICE 'Contas 171/172 nao existem mais: nada a fazer.';
    RETURN;
  END IF;

  SELECT count(*) INTO ok
    FROM fin_contas_pagar c
   WHERE c.id IN (171,172)
     AND c.status = 'ABERTO' AND c.valor_pago = 0
     AND (SELECT count(*) FROM fin_parcelas_pagar p WHERE p.id_conta_pagar = c.id) = 1
     AND NOT EXISTS (SELECT 1 FROM fin_baixas_pagar b JOIN fin_parcelas_pagar p ON p.id = b.id_parcela WHERE p.id_conta_pagar = c.id)
     AND (SELECT count(*) FROM notas_entrada n WHERE n.conta_pagar_id = c.id) = 1
     AND (SELECT count(*) FROM notas_entrada n WHERE n.conta_pagar_id = c.id AND n.id = ANY(nota_ids)) = 1;
  IF existentes <> 2 OR ok <> 2 THEN
    RAISE EXCEPTION 'Travas falharam (existentes=%, ok=%): nada alterado.', existentes, ok;
  END IF;

  UPDATE notas_entrada SET conta_pagar_id = NULL
   WHERE id = ANY(nota_ids) AND conta_pagar_id IN (171,172);
  DELETE FROM fin_contas_pagar WHERE id IN (171,172);
  RAISE NOTICE 'Aplicado: 2 notas desvinculadas e 2 contas removidas.';
END
$fix$;

COMMIT;
