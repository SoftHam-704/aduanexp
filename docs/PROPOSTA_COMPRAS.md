# Compras (importação de NF-e de entrada) — AduanExp

> **Autor:** subagente DBA · **Data:** 2026-06-26 · **Status:** DDL escrito (`db/compras_schema.sql`).
> **NÃO aplicar ainda** — o dono aplica e verifica. Reusa o núcleo da Fase 1; só ALTERs idempotentes.

## Contexto: o que JÁ existe (reusar, não recriar)
`notas_entrada` (chave UNIQUE, `xml_conteudo` = SNAPSHOT LEGAL), `notas_entrada_itens` (com saldo materializado),
`consumo_entrada` + VIEW `v_saldo_entrada` (`comprado = exportado + vendido_interno + em_estoque`). **Estoque é
derivado** — a entrada da compra é só inserir `notas_entrada` + itens. O financeiro (`fin_contas_pagar` +
parcelas + baixas) já está pronto e testado.

## Fluxo (3 origens)
1. **Distribuição DF-e (ACBr)** — `POST /distribuicao/nfe` puxa por **NSU** (cursor incremental por CNPJ do
   emitente); `GET .../notas-sem-manifestacao`; baixa XML por documento. Precisa do **último NSU consumido por tenant**.
2. **Consulta por chave** (44 díg) → baixa XML.
3. **Upload manual de XML**.
Depois: parse → grava `notas_entrada` + itens (xml = snapshot, regra 4). Opcional: gera Conta a Pagar das
duplicatas/cobrança do XML.

---

## DECISÕES

### D1 — Cursor NSU: COLUNAS em `config_emitente` (não tabela própria)
A Distribuição DF-e é por **CNPJ do emitente**, e há **exatamente 1 emitente por tenant** (`config_emitente` já é
singleton, 1 linha). O cursor é, portanto, um atributo **1:1 do emitente** → mora no singleton. Uma tabela à
parte seria um satélite de 1 linha sem ganho (mais JOIN, mais código, zero benefício). Colunas:

| Coluna | Tipo | Papel |
|--------|------|-------|
| `dist_ultimo_nsu` | `bigint NOT NULL DEFAULT 0` | último NSU **consumido** (cursor incremental) |
| `dist_max_nsu` | `bigint NOT NULL DEFAULT 0` | `maxNSU` informado pela SEFAZ no último lote (saber o quanto falta) |
| `dist_ultimo_nsu_em` | `timestamptz` | quando o cursor avançou (auditoria/UX) |

CHECK `dist_ultimo_nsu >= 0 AND dist_max_nsu >= 0`. `bigint` porque NSU é numérico longo (15 díg). DEFAULT 0 =
"nunca consumiu" → primeira chamada puxa do começo.

### D2 — Campos de importação em `notas_entrada` (ALTER idempotente)
| Coluna | Tipo | Papel |
|--------|------|-------|
| `origem` | `varchar(12) NOT NULL DEFAULT 'MANUAL'` | `DISTRIBUICAO` \| `CHAVE` \| `MANUAL` (CHECK) |
| `manifestacao` | `varchar(16) NULL` | `CIENCIA` \| `CONFIRMADA` \| `DESCONHECIMENTO` \| `NAO_REALIZADA` (CHECK; NULL = sem manifestação) |
| `conta_pagar_id` | `uuid NULL REFERENCES fin_contas_pagar(id)` | vínculo OPCIONAL à conta a pagar gerada (FK **indexada**) |
| `nsu` | `bigint NULL` | NSU do documento na distribuição (rastreio/dedup; NULL p/ CHAVE/MANUAL) |

> `DEFAULT 'MANUAL'` em `origem` é seguro p/ linhas pré-existentes (a nota já cadastrada vira "MANUAL"
> retroativamente, que é verdade histórica). `nsu` adicionado por ser natural do fluxo (rastrear de qual NSU veio
> cada doc da distribuição); não foi pedido explicitamente mas evita campo zumbi futuro — é mínimo e opcional.

### D3 — Fornecedor na importação: OPÇÃO (a) auto-criar/casar pelo CNPJ + SNAPSHOT do emitente
`notas_entrada.fornecedor_id` é **NOT NULL** e isso é **invariante do núcleo**: `memorandos`, `produtos` e a
`v_saldo_entrada` dependem de um fornecedor real. Relaxar p/ NULL espalharia NULL em JOINs de reconciliação — pior.

**Escolha: (a)** o IMPORT (backend) **casa pelo CNPJ** do emitente do XML (`SELECT fornecedores WHERE cnpj=…`); se
não existir, **auto-cria** um fornecedor mínimo (cnpj + nome do emitente) e usa o id. Mantém NOT NULL, zero
mudança estrutural para isso.

**MAS** — o emitente do XML é **dado fiscal snapshot (regra 4)**: tem de ser preservado como emitido, e o registro
de `fornecedores` pode ser editado depois (nome corrigido, etc.). Então adiciono **snapshot do emitente** em
`notas_entrada` (independente do cadastro):

| Coluna | Tipo | Papel |
|--------|------|-------|
| `emitente_cnpj` | `varchar(18)` | CNPJ do emitente do XML (como emitido) |
| `emitente_nome` | `varchar(150)` | razão social do emitente (snapshot) |
| `emitente_ie` | `varchar(20)` | IE do emitente (snapshot) |

Assim: invariante NOT NULL mantido **e** fidelidade fiscal garantida. Melhor dos dois mundos.

> **Ressalva:** `fornecedores.cnpj` hoje tem **índice mas NÃO é UNIQUE**. O casamento SELECT-or-INSERT é do
> backend. Se o dono quiser garantir 1 fornecedor por CNPJ no banco, recomendo (passo separado) um índice único
> parcial: `CREATE UNIQUE INDEX unq_fornecedores_cnpj ON fornecedores (cnpj) WHERE cnpj IS NOT NULL;`. **Não
> incluído** aqui para não alterar tabela de cadastro sem aprovação.

---

## DDL resumido (idempotente — `db/compras_schema.sql`, roda no tenant)
- `config_emitente`: `+ dist_ultimo_nsu bigint NN d0`, `+ dist_max_nsu bigint NN d0`, `+ dist_ultimo_nsu_em timestamptz`, `+ CHECK >= 0`.
- `notas_entrada`: `+ origem varchar(12) NN d'MANUAL'` (CHECK), `+ manifestacao varchar(16)` (CHECK), `+ conta_pagar_id uuid → fin_contas_pagar(id)`, `+ nsu bigint`, `+ emitente_cnpj/nome/ie`.
- Índices: `idx_notas_entrada_conta_pagar_id` (FK), `idx_notas_entrada_origem`, `idx_notas_entrada_sem_manifestacao` (parcial WHERE manifestacao IS NULL), `idx_notas_entrada_nsu` (parcial WHERE nsu IS NOT NULL), `idx_notas_entrada_emitente_cnpj`.
- Tudo via `ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`; CHECKs via guard `pg_constraint` (ADD CONSTRAINT não tem IF NOT EXISTS no PG).

## Isolamento
Nada global novo. `config_emitente` e `notas_entrada` já são tabelas do tenant. A FK `conta_pagar_id` aponta p/
`fin_contas_pagar` (também do tenant). `xml_conteudo` + `emitente_*` = snapshot, nunca normalizados (regra 4).
`v_saldo_entrada` não é tocada — estoque segue derivado.

## Ordem de aplicação
1. **Pré-requisitos no tenant (já aplicados):** `db/fase1_nucleo.sql`, `db/config_emitente_schema.sql`,
   `db/financeiro_schema.sql` (esta última fornece `fin_contas_pagar`, alvo da FK `conta_pagar_id`).
2. **Por tenant (DEV primeiro):** `SET search_path TO "softhamdev", public; \i db/compras_schema.sql`
3. **Validar no DEV:** colunas `dist_*` em config_emitente; colunas de import + snapshot em notas_entrada; FK
   `conta_pagar_id` indexada; CHECKs de origem/manifestacao barram inválido; `v_saldo_entrada` intacta.
4. **(Opcional, decisão do dono)** índice único parcial em `fornecedores.cnpj` — ver ressalva D3.
5. Após aprovado: incluir no template de tenant novo (skill `new-tenant`).
