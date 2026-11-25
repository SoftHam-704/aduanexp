-- due_lpco: LPCO por NCM numa DU-E (XML: GovernmentAgencyGoodsItem/AdditionalDocument, CategoryCode=LPCO, ID=<numero>)
-- Aditiva e idempotente. Rodar: SET search_path TO "<tenant>", public; \i db/due_lpco_tenant_2026-11-25.sql
-- numero varchar(11): swagger DU-E (codigoLPCO) max 11. Sem CHECK de formato (so 3 exemplos E+10 digitos; o Portal valida).
-- O UNIQUE (due_id, ncm, numero) tem due_id como 1a coluna: ele serve de indice da FK (sem indice redundante).
CREATE TABLE IF NOT EXISTS due_lpco (
    id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    due_id    uuid NOT NULL REFERENCES due (id) ON DELETE CASCADE,
    ncm       char(8) NOT NULL,
    numero    varchar(11) NOT NULL,
    criado_em timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unq_due_lpco UNIQUE (due_id, ncm, numero)
);
