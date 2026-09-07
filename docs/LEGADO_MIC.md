# Legado — Tabela MIC (Manifesto Internacional de Cargas)

Estrutura Firebird original (BASEEXP_COLORADO.FDB). **Referência do legado** — alvo é o schema limpo
(Fase 2/transporte). MIC = manifesto de transporte internacional; **agrupa 1+ NF-es de exportação
autorizadas**; **N MICs : 1 CRT** (`MIC_CRTNUM`/`MIC_CONHECIMENTO`).

## DDL legado (Firebird)
```sql
CREATE TABLE MIC (
    MIC_ID                INTEGER NOT NULL,
    MIC_NUMERO            VARCHAR(15) NOT NULL,   -- número do MIC
    MIC_DATA              DATE,
    MIC_LOCORIGEM         VARCHAR(40),
    MIC_LOCDESTINO        VARCHAR(40),
    MIC_PLACACAV          VARCHAR(8),             -- placa CAVALO
    MIC_PLACAREB          VARCHAR(8),             -- placa REBOQUE
    MIC_PLACASEMI         VARCHAR(8),             -- placa SEMI-REBOQUE
    MIC_PLACASUBST        VARCHAR(8),             -- placa caminhão SUBSTITUTO
    MIC_CAPACIDADE        VARCHAR(10),
    MIC_ANOVEI            VARCHAR(30),            -- ano dos veículos (texto)
    MIC_MARCAVEI          BLOB TEXT,              -- marca e nº dos veículos (snapshot impresso)
    MIC_MOEDA             INTEGER,                -- FK moeda
    MIC_ORIGEMMERC        VARCHAR(30),            -- origem da mercadoria (ex.: BRASILEIRA)
    MIC_VALOR             NUMERIC(15,2),
    MIC_FRETE             NUMERIC(15,2),
    MIC_SEGURO            NUMERIC(15,2),
    MIC_TIPOVOLUMES       VARCHAR(80),
    MIC_VOLUMES           VARCHAR(10),            -- qtd volumes
    MIC_MARCAVOLUMES      VARCHAR(400),           -- marca/números dos volumes
    MIC_PESO              NUMERIC(15,4),          -- peso bruto
    MIC_PESOLIQ           NUMERIC(15,4),
    MIC_REMETENTE         VARCHAR(100),
    MIC_DESTINATARIO      VARCHAR(100),
    MIC_CONSIG            VARCHAR(100),           -- consignatário
    MIC_TRANSP            BLOB TEXT,              -- transportador (snapshot)
    MIC_DOCTOS            BLOB TEXT,              -- documentos anexos
    MIC_DOCTRANSP         VARCHAR(100),           -- documento de transporte
    MIC_DADOSCAMPROPRIET  BLOB TEXT,              -- dados do caminhão/proprietário
    MIC_TRANADUANEIRO     VARCHAR(1),             -- flag trânsito aduaneiro
    MIC_CONHECIMENTO      VARCHAR(15),            -- nº conhecimento (= CRT)
    MIC_CRTNUM            VARCHAR(15),            -- nº do CRT (vínculo → FK crt)
    MIC_CRTCHECK          VARCHAR(1),             -- flag
    MIC_FATCOM            VARCHAR(30),            -- fatura comercial
    MIC_RE                VARCHAR(20),            -- Registro de Exportação
    MIC_NFS               VARCHAR(15),            -- NF (legado 1 ref; alvo: N:N nfes_saida)
    MIC_CODTRANSP         INTEGER,                -- FK transportadora
    MIC_CODCLI            INTEGER,                -- FK cliente
    MIC_CODALFAORI        INTEGER,                -- FK alfândega ORIGEM
    MIC_CODALFADES        INTEGER,                -- FK alfândega DESTINO
    MIC_CODCIDDEST        INTEGER,                -- FK cidade destino
    MIC_FUNCIONARIO       INTEGER,                -- FK motorista TITULAR (do MIC)
    MIC_MOTORISTAVOLTA    BLOB TEXT,              -- motorista EN LASTRE / de volta (snapshot)
    MIC_IDROTA            INTEGER,                -- FK rota
    MIC_DATARETORNO       DATE
);
```

## Leitura de domínio (para o schema limpo) — confirma a proposta do DBA
- **4 veículos por papel** (cavalo/reboque/semi/substituto): no legado são 4 colunas de placa + ano/marca
  texto. No alvo → **`mic_veiculos`** (role enum: cavalo|reboque|semi|substituto), FK a `veiculos` +
  snapshot (placa/marca/ano impressos).
- **2 motoristas**: `MIC_FUNCIONARIO` = **titular** (FK ao cadastro de motoristas); `MIC_MOTORISTAVOLTA` =
  **en lastre / de volta** (texto/FK). No alvo → **`mic_motoristas`** (papel titular|en_lastre).
- **Alfândegas:** origem (`CODALFAORI`) e destino (`CODALFADES`) → FK a tabela de alfândegas/postos.
  `CODCIDDEST` → FK cidade destino. Locais origem/destino texto.
- **Vínculo CRT:** `MIC_CRTNUM`/`MIC_CONHECIMENTO` → **FK ao CRT** (N MICs : 1 CRT).
- **Vínculo NF-e:** `MIC_NFS` (legado guarda 1 ref curta) → no alvo **N:N `mic_nfes_saida`** (MIC agrupa 1+
  NF-es de exportação autorizadas). Confirmar regra: o form mostrava seleção de várias notas (16839/16840).
- **Partes:** remetente/destinatário/consignatário (varchar) + transportador (blob) → FK cadastro + snapshot.
- **Valores/pesos:** valor, frete, seguro, peso bruto/líquido, volumes (tipo/qtd/marca). `numeric` sempre.
- **Outros:** moeda (FK), origem mercadoria, fatura comercial, RE, trânsito aduaneiro (flag), rota (FK),
  data/data retorno, docs anexos. `MIC_FUNCIONARIO` pode ser o operador que emitiu — confirmar se é
  motorista ou usuário; pelo form ("Dados do motorista (MIC)") é o **motorista titular**.
