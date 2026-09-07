# Legado — Tabela CRT (Conhecimento Rodoviário de Transporte)

Estrutura Firebird original (BASEEXP_COLORADO.FDB, tenant colorado). **Referência do legado** — o alvo é o
schema limpo (Fase 2/transporte). CRT = waybill rodoviário internacional (Mercosul). **CRT 1:N MIC**.

## DDL legado (Firebird)
```sql
CREATE TABLE CRT (
    CRT_NUMERO         VARCHAR(15) NOT NULL,   -- número do CRT
    CRT_MEMORANDO      VARCHAR(15),            -- vínculo ao processo (HOJE string → FK memorando)
    CRT_DATA           DATE,
    CRT_LOCEMISSAO     VARCHAR(40),            -- local de emissão
    CRT_LOC_RESPONS    VARCHAR(40),            -- local de responsabilidade (transportador)
    CRT_LOCENTREGA     VARCHAR(40),            -- local de entrega
    CRT_QUANTIDADE     VARCHAR(200),           -- quantidade/descrição de volumes (texto livre)
    CRT_PESOBRUTO      NUMERIC(15,4),
    CRT_PESOLIQ        NUMERIC(15,4),
    CRT_PESOCU         NUMERIC(15,3),          -- peso cubado / volume (m³)
    CRT_VALOR          NUMERIC(15,2),          -- valor da mercadoria
    CRT_MOEDA          INTEGER,                -- FK moeda
    CRT_VALORDECLA     NUMERIC(15,2),          -- valor declarado
    CRT_DOCSANEXO      BLOB TEXT,              -- documentos anexos
    CRT_VALORFRETE     NUMERIC(15,2),
    CRT_DESTINATARIO   BLOB TEXT,              -- bloco impresso (snapshot)
    CRT_CONSIGNATARIO  BLOB TEXT,              -- bloco impresso (snapshot)
    CRT_NOTIFICAR      BLOB TEXT,              -- notify party (snapshot)
    CRT_TRANSP         BLOB TEXT,              -- transportador (snapshot)
    CRT_REMETENTE      BLOB TEXT,              -- remetente (snapshot)
    CRT_FATCOM         VARCHAR(30),            -- fatura comercial
    CRT_CODCLI         INTEGER,                -- FK cliente
    CRT_CODTRANSP      INTEGER,                -- FK transportadora
    CRT_CODCIDEMI      INTEGER,                -- FK cidade emissão
    CRT_CODCIDTRANSP   INTEGER,                -- FK cidade transportador
    CRT_CODCIDENTR     INTEGER,                -- FK cidade entrega
    CRT_NFS            VARCHAR(150),           -- NF-es que compõem (HOJE lista em texto → derivar via MICs/NF-es)
    CRT_RES            VARCHAR(40),            -- Registro de Exportação (RE)
    CRT_DDES           VARCHAR(40),            -- Declaração de Despacho de Exportação (DD-E/DUE)
    CRT_PRAZOENT       DATE,                   -- prazo de entrega
    CRT_ID             INTEGER NOT NULL        -- id
);
```

## Leitura de domínio (para o schema limpo)
- **Partes:** remetente, destinatário, consignatário, notificar (notify), transportador. No legado são
  **BLOB texto (snapshot do impresso)** + também há **FK codes** (codcli, codtransp). No alvo: **FK ao
  cadastro** (cliente/transportadora) **+ snapshot do bloco impresso** (CRT é documento legal — preserva o
  que foi impresso, exceção fiscal/documental).
- **Cidades:** emissão / transportador / entrega → 3 FKs a `cidades`.
- **Locais (texto):** loc_emissao, loc_responsabilidade, loc_entrega — strings impressas.
- **Pesos:** bruto, líquido, **cubado/volume**; **moeda** FK; valores: mercadoria, declarado, frete.
- **Vínculos:** `CRT_MEMORANDO` → FK ao processo/memorando; `CRT_NFS` (lista texto) → no alvo **derivar das
  NF-es via os MICs** (CRT 1:N MIC; MIC N:N NF-e de saída). `CRT_RES`/`CRT_DDES` → registro export / DU-E.
- **Tipos:** já vem `NUMERIC` (bom) — manter `numeric` no alvo, nunca double.
