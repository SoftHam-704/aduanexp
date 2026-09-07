# Financeiro AduanExp — cópia FIEL do RepOne (inventário + mapeamento 1:1)

> **Autor:** subagente DBA · **Data:** 2026-06-26 · **Status:** DDL escrito (`db/financeiro_schema.sql`).
> **NÃO aplicar ainda** — o dono aplica e verifica. Regra: **cópia fiel** — mesmas tabelas, colunas, tipos,
> constraints, índices, sequences, seeds do RepOne. NADA redesenhado/renomeado/"melhorado".

## Fonte lida (RepOne/backend)
- Canônico: `src/modules/financeiro/financeiro_schema.sql`
- Migrations: `059_create_despesas`, `063_livro_caixa_tables`, `064_parcelas_pagar_imposto`,
  `051_empresa_nfse_config` (toca `empresa_status`, NÃO `fin_*` — fora do escopo), `052_fin_nfse_protocolo_text`,
  `053_fin_nfse_servicos`, `pgadmin_068_fin_nfse_comissoes`, `pgadmin_069_fin_baixas_pagar_ledger`,
  `pgadmin_070_fin_baixas_receber_ledger`, `pgadmin_071_fin_centro_custo_codigo_drop_notnull`,
  `pgadmin_072_seed_financeiro_modelo_tenants_vazios`, `pgadmin_073_financeiro_seed_e_sequences_completo`,
  `pgadmin_copia_financeiro_modelo_public_para_remap`, `pgadmin_provision_tenant_financeiro_despesas`.

## Como o RepOne organiza (entendido) e o destino no AduanExp
- RepOne mantém um **MODELO** em `public.fin_plano_contas` / `public.fin_centro_custo` (46 + 8 linhas), que é
  **copiado para cada tenant** (072/073/copia_modelo), preservando ids (hierarquia `id_pai`). Esse `public` é só
  **fonte de cópia / leitura**; as tabelas **operacionais** vivem **DENTRO do schema do tenant**.
- O provisionamento real (`pgadmin_provision_tenant_financeiro_despesas`) cria as tabelas com
  `SET search_path TO <tenant>, public` + `CREATE TABLE ... SERIAL` — assim cada SERIAL nasce com a **sequence
  local** no schema do tenant (qualificada, OWNED BY a coluna). As migrations 072/073 existem só para **consertar
  sequences torcidas** de tenants criados "à mão" e **semear o modelo**.
- **No AduanExp:** as tabelas financeiras ficam **no schema do tenant** (igual destino do RepOne). Replicamos o
  mecanismo do `provision_tenant`: rodar com `SET search_path` no tenant → SERIAL local correto, sem CREATE
  SEQUENCE manual nem LIKE INCLUDING DEFAULTS. **Nenhuma tabela financeira em `public`** (respeita a regra: public
  = referência compartilhada). Ver §Modelo do plano de contas para onde o conteúdo-modelo deve morar.

## Inventário 1:1 (todas no schema do tenant)

| # | Tabela | PK | Tipo PK | FKs | Origem RepOne |
|---|--------|----|---------|-----|---------------|
| 1 | `fin_plano_contas` | `id` | SERIAL | `id_pai`→self | financeiro_schema |
| 2 | `fin_centro_custo` | `id` | SERIAL | — | financeiro_schema (+071: `codigo` nullable) |
| 3 | `fin_clientes` | `id` | SERIAL | — | financeiro_schema |
| 4 | `fin_fornecedores` | `id` | SERIAL | — | financeiro_schema |
| 5 | `fin_contas_pagar` | `id` | SERIAL | `id_fornecedor`→fin_fornecedores, `id_plano_contas`→fin_plano_contas, `id_centro_custo`→fin_centro_custo | financeiro_schema |
| 6 | `fin_parcelas_pagar` | `id` | SERIAL | `id_conta_pagar`→fin_contas_pagar (ON DELETE CASCADE) | financeiro_schema (+064: `valor_com_imposto`/`valor_sem_imposto`) |
| 7 | `fin_contas_receber` | `id` | SERIAL | `id_cliente`→fin_clientes, `id_plano_contas`, `id_centro_custo` | financeiro_schema |
| 8 | `fin_parcelas_receber` | `id` | SERIAL | `id_conta_receber`→fin_contas_receber (CASCADE) | financeiro_schema |
| 9 | `livro_caixa_contas` | `id` | SERIAL | — | 063 |
| 10 | `livro_caixa_lancamentos` | `id` | SERIAL | `conta_id`→livro_caixa_contas | 063 |
| 11 | `fin_nfse_aliquotas` | `id` | SMALLINT (singleton id=1) | — | 068 |
| 12 | `fin_nfse` | `id` | SERIAL | `for_codigo`/`servico_id` = FK **lógica** (sem constraint, fiel ao RepOne) | 068 +052(protocolo/cod_verif TEXT) +053(servico_id) |
| 13 | `fin_nfse_servicos` | `id` | SERIAL | — | 053 |
| 14 | `fin_baixas_pagar` | `id` | SERIAL | `id_parcela`/`id_lancamento_caixa`/`estorno_de` = FK **lógica** (sem constraint, fiel) | 069 |
| 15 | `fin_baixas_receber` | `id` | SERIAL | idem (coluna de valor = `valor_recebido`) | 070 |
| 16 | `despesas` | `desp_id` | SERIAL | `desp_vendedor` = FK lógica | 059/060 (bundled no provision financeiro) |

**Função + triggers:** `atualizar_timestamp()` (plpgsql) + `trg_fin_plano_atualizado`, `trg_fin_centro_atualizado`,
`trg_fin_cp_atualizado`, `trg_fin_cr_atualizado` (BEFORE UPDATE nas 4 tabelas com `atualizado_em`). Fiel.

**Sequences:** implícitas dos SERIAL (`fin_*_id_seq`, `livro_caixa_*_id_seq`, `despesas_desp_id_seq`,
`fin_nfse_*_id_seq`, `fin_baixas_*_id_seq`). Nascem **locais no tenant** porque o script roda sob
`SET search_path TO "<tenant>", public` (mesmo mecanismo do `provision_tenant` do RepOne). `fin_nfse_aliquotas` é
SMALLINT com DEFAULT 1 (singleton, sem sequence).

## Seeds reproduzidos (fiéis, idempotentes)
- `fin_nfse_aliquotas`: 1 linha id=1 matriz REMAP — IRRF 1.5 / PIS 0.65 / COFINS 3.0 / CSLL 2.88 / IRPJ 4.8 /
  ISS 2.5 / FGTS-GPS 2.7 (`ON CONFLICT (id) DO NOTHING`).
- `fin_nfse_servicos`: 2 linhas ("Representação comercial" 10.09.01; "Suporte técnico em TI" 01.07.01)
  (`WHERE NOT EXISTS` por descrição).

## Tipos / dinheiro
- Monetário = `DECIMAL/NUMERIC(15,2)` (contas/parcelas) e `NUMERIC(14,2)` (imposto, livro caixa, nfse) — fiel.
  Percentuais NFS-e = `NUMERIC(6,4)`. **Nenhum `double`.** Tudo conforme RepOne.

---

## DESVIOS (forçados pelo nosso ambiente — explícitos e mínimos)

1. **Forma do script: DDL plano (single-schema) em vez de DO-LOOP sobre 31 tenants.**
   As migrations pgAdmin do RepOne varrem todos os schemas num `FOREACH`/`format('%I.…')` porque rodam de uma vez
   no `basesales`. O AduanExp aplica **um schema por vez** via `SET search_path TO "<tenant>", public; \i`. Então
   escrevi o DDL **plano** (sem loop), idêntico ao bloco interno do `provision_tenant` do RepOne — que é
   exatamente a forma single-schema da MESMA estrutura. **A estrutura das tabelas é byte-a-byte a do RepOne.**

2. **BACKFILL das migrations 069/070 NÃO incluído.** O backfill (espelhar parcelas PAGO/RECEBIDO para o ledger)
   é **dados históricos**, não estrutura. Tenant AduanExp nasce vazio → backfill seria no-op. Só a **estrutura**
   das tabelas `fin_baixas_*` foi copiada.

3. **SEED do conteúdo-modelo do plano de contas / centro de custo NÃO incluído.** No RepOne o conteúdo (46+8
   linhas) vem de `public.fin_plano_contas`/`public.fin_centro_custo` e é copiado por 072/073. Esse modelo **não
   existe em `public` no AduanExp** e o dono pediu cópia da ESTRUTURA. As tabelas nascem **vazias**.
   **RECOMENDAÇÃO (onde o modelo deve morar no AduanExp):** seguir o RepOne — criar
   `public.fin_plano_contas`/`public.fin_centro_custo` como **MODELO read-only** e um script de cópia
   public→tenant (espelho do `copia_modelo`/072). Como precisaria do conteúdo real das 46+8 linhas do RepOne (que
   não está neste repo) e de tocar `public`, deixei **fora deste DDL** — peça o dump do modelo e eu entrego o
   `db/fase1d_financeiro_modelo_public.sql` (global) + o passo de cópia. Alternativa mais simples: seed direto no
   tenant. **Decisão do dono pendente.**

4. **`051_empresa_nfse_config` ignorada de propósito.** Ela faz `ALTER TABLE empresa_status ADD COLUMN ...` —
   `empresa_status` é tabela do RepOne que **não existe no AduanExp** (a config de emissão do AduanExp já mora em
   `config_emitente`/`config_nfe`). Não é `fin_*`. Trazê-la seria remendo. **Fora do escopo financeiro.**

## RESSALVAS (cópia fiel preservada, mas anoto — não corrigi sem avisar)

- **FK de FK sem índice em algumas colunas do RepOne — copiei fiel, NÃO indexei a mais.** A regra AduanExp manda
  "FK sempre indexada", mas o pedido foi cópia FIEL. Casos no RepOne **sem** índice de FK que **mantive sem**:
  - `livro_caixa_lancamentos.conta_id` (FK real) — sem índice próprio (só entra no composto
    `idx_lc_lanc_conta_data`, que cobre buscas por conta).
  - `fin_parcelas_*` : o RepOne indexa `id_conta_*` (tem índice). OK.
  - `fin_nfse.servico_id`, `fin_nfse.for_codigo` (este tem índice), `fin_baixas_*.id_parcela` (tem índice),
    `id_conta_caixa` (sem índice no RepOne) — **mantidos como no RepOne**.
  Se quiser, adiciono os índices faltantes num arquivo separado **sem alterar a cópia fiel** — me avise.

- **FKs lógicas (sem constraint) são intencionais no RepOne** (`fin_nfse.for_codigo`, `fin_baixas_*.id_parcela`,
  `id_lancamento_caixa`, `despesas.desp_vendedor`). Mantidas lógicas (sem REFERENCES), fiel ao RepOne.

- **`atualizar_timestamp()` é criada no schema do tenant (CREATE OR REPLACE).** Fiel ao RepOne (o `provision_tenant`
  recria a função em cada tenant). Como o AduanExp roda com `search_path` no tenant, a função nasce **no tenant**
  (não em public). Idempotente. Se o dono preferir uma única função em `public` compartilhada, é mudança de
  política — não fiz (seria desvio da cópia).

- **`fin_nfse_aliquotas`/`fin_nfse` têm campos de EMISSÃO NFS-e (068).** O AduanExp não emite NFS-e (decisão de
  outra rotina), mas a **estrutura** foi copiada fiel como pedido. As colunas são todas opcionais/`CONTROLE` —
  não atrapalham. Se o dono quiser remover o módulo NFS-e do financeiro AduanExp, é decisão à parte.

- **Tipos `TIMESTAMP` sem timezone** em quase todas as `fin_*` (auditoria), `TIMESTAMPTZ` em `fin_nfse*`/`despesas`.
  Inconsistência que **já existe no RepOne** — copiada fiel (não normalizei).

---

## Ordem de aplicação
1. **Pré-requisito:** schema do tenant já existe (ex.: `softhamdev`). `gen_random_uuid`/`pg_trgm` não são usados
   por este módulo — sem dependência de bootstrap public.
2. **Por tenant (DEV primeiro):**
   `SET search_path TO "softhamdev", public; \i db/financeiro_schema.sql`
   (o `SET search_path` ANTES do `\i` é o que garante sequences locais — não pule.)
3. **Validar no DEV:** 16 tabelas criadas; `\d fin_*`/`\d livro_caixa_*`/`\d despesas`; sequences locais
   (`SELECT pg_get_serial_sequence('softhamdev.fin_plano_contas','id')` → deve ser `softhamdev.fin_plano_contas_id_seq`);
   seeds (`fin_nfse_aliquotas` 1 linha, `fin_nfse_servicos` 2 linhas); triggers presentes; CHECKs barram inválido.
4. **(Pendente, decisão do dono)** modelo do plano de contas/centro: ver desvio #3 — entrego o arquivo de modelo
   + cópia quando tiver o conteúdo e o OK de onde mora.
5. Após aprovado: incluir no template de tenant novo (skill `new-tenant`/`seed-tenant`).
