# Auditoria comparativa de estrutura — softhamdev x colorado x cosmos

**Data:** 2026-08-03 · **Autor:** DBA (subagente) · **Modo:** 100% READ-ONLY (nenhum DDL executado)
**Referência (o "certo"):** `softhamdev` · **Auditados:** `colorado`, `cosmos` (empresas REAIS)
**Cluster:** SaveInCloud `salesmaster` — PRIMÁRIO `node254556-...:12998` (leitura apenas nesta auditoria)
**Correção proposta:** `db/fix_tenants_2026-08-03.sql` — **escrito, NÃO executado**

---

## 1. VEREDITO

| Tenant | Veredito | Em uma linha |
|---|---|---|
| **colorado** | 🔴 **NÃO APTO** (hoje) | Estrutura **perfeita**; falta a **semente de configuração** — sem ela a tela de Configurações salva no vazio e o certificado A1 nem pode ser enviado. |
| **cosmos** | 🔴 **NÃO APTO** (hoje) | Mesmos 4 itens do colorado **+** `uq_fornecedores_cnpj` ausente com 21 CNPJs duplicados vindos do ETL. |

> **Leia a manchete certa:** o risco nº 1 de schema-per-tenant — *divergência de DDL* — **NÃO se
> materializou**. Tabela, coluna, tipo, nullability, default, índice, constraint, FK, view, função e
> trigger estão **idênticos nos três tenants**. **Nenhum dos 35 arquivos `db/*.sql` ficou pelo caminho.**
> O que reprova colorado e cosmos é **DADO-SEMENTE**, não estrutura — consequência direta de o tenant
> ter nascido de `pg_dump --schema-only` (estrutura, zero dados), que não traz os `INSERT` de seed que
> moram no fim dos arquivos de DDL.
>
> **Depois de rodar `db/fix_tenants_2026-08-03.sql` (+ o seed do financeiro), os dois viram APTOS.**
> Tempo estimado: minutos. Nada aqui exige remodelagem.

---

## 2. Contagem de divergências por categoria

| # | Categoria auditada | colorado | cosmos | Alvo |
|---|---|---|---|---|
| 1 | **Tabelas** ausentes / extras | 0 / 0 | 0 / 0 | 0 |
| 2 | **Colunas** ausentes / extras / tipo-null-default divergente | 0 / 0 / 0 | 0 / 0 / 0 | 0 |
| 3 | **Índices** ausentes / extras / definição divergente | 0 / 0 / 0 | **1** / 0 / 0 | 0 |
| 3b | **Constraints** ausentes / extras | 0 / 0 | 0 / 0 | 0 |
| 3c | Constraints com *deparse* diferente (cosmético) | 13 | 13 | — |
| 4 | **FK sem índice** | **0** | **0** | 0 |
| 5 | **VIEW `v_saldo_entrada`** | idêntica (md5 igual) | idêntica (md5 igual) | idêntica |
| 6 | **Seeds de tenant** faltando (tabelas) | **5** | **5** | 0 |
| 7 | **Objeto global dentro de schema de tenant** | **0** | **0** | 0 |
| — | Funções / triggers | 1 / 4 (iguais) | 1 / 4 (iguais) | iguais |

Números de referência: 53 relações (52 tabelas + 1 view), 216 índices, 167 constraints, 66 FKs, 13
sequences — **os mesmos nos três** (cosmos: 215 índices, ver D-06).

---

## 3. Divergências

### 3.1 BLOQUEANTES para produção

| ID | Tenant | Divergência | Evidência | Impacto real |
|---|---|---|---|---|
| **D-01** | colorado, cosmos | `config_emitente` com **0 linhas** (softhamdev: 1) | `config.controller.ts:85` só faz `UPDATE ... WHERE singleton = true` — não há **nenhum** `INSERT INTO config_emitente` em todo o `backend/src` | **Deadlock silencioso:** o operador preenche CNPJ/IE/endereço, clica Salvar, o backend responde 200 e **nada persiste** (0 linhas afetadas). Sem CNPJ do emitente não há NF-e, não há import de XML de compra (`compras.controller.ts:45`), não há MIC/CRT (`mic.controller.ts:130`), e o avanço de NSU da distribuição (`compras.controller.ts:168`) também é no-op. |
| **D-02** | colorado, cosmos | `documentos_emitente` com **0 linhas** (softhamdev: 5) | `ConfiguracoesPage.tsx:90-97`: `temNfe = !!hab('NFE_EXPORT')` e as abas `NF-e (modelo 55)`, `Certificado & Logo` e `Transporte` só entram em `TABS` se `temNfe`/`temTransporte` | **A aba do certificado não existe na tela.** Sem subir o A1, `processos.controller.ts:872` (`if (!ce.certificado_enviado_em) faltando.push('Certificado A1 não enviado ao ACBr')`) bloqueia toda emissão — para sempre. |
| **D-03** | colorado, cosmos | `config_nfe` com **0 linhas** (softhamdev: 1) | `processos.controller.ts:819-820` já reconhece: *"config_nfe pode não existir no tenant (colorado/cosmos não têm linha)"*; `:886` lê `cfgNfe?.cfop_export_padrao` | Hoje há queda segura para CFOP **7501**, então a NF-e sai certa. Mas a aba "Perfil fiscal" grava em nada (mesmo `UPDATE`-only de `config.controller.ts:90`) — **configuração que não persiste é pior que ausente, porque alguém confia nela.** |

### 3.2 ALTO (não impede emitir NF-e, impede operar)

| ID | Tenant | Divergência | Evidência | Impacto |
|---|---|---|---|---|
| **D-04** | colorado, cosmos | `config_email` com **0 linhas** (softhamdev: 1) | `email.controller.ts:27` — `UPDATE config_email SET ... WHERE singleton = true` (sem INSERT) | Aba E-mail é no-op: não dá para configurar SMTP → **não se envia NF-e (PDF+XML) ao cliente**. |
| **D-05** | colorado, cosmos | `fin_plano_contas` **0** (dev 46) e `fin_centro_custo` **0** (dev 8) | `db/financeiro_seed_plano_modelo.sql:6-63` (seed + `setval`) nunca rodou nesses schemas | Financeiro sem plano de contas. O Contas a Pagar gerado pela importação de XML (`compras.controller.ts:61-63`) grava `id_plano_contas`/`id_centro_custo` **NULL** — nasce sem classificação e não há o que escolher na tela. As colunas são nullable, então **não quebra**; degrada. |

### 3.3 MÉDIO

| ID | Tenant | Divergência | Evidência | Impacto |
|---|---|---|---|---|
| **D-06** | **cosmos** | índice `uq_fornecedores_cnpj` **ausente** (existe em softhamdev e colorado) | Única divergência de índice em toda a auditoria. `grep` em `db/*.sql`: o índice **não está versionado em lugar nenhum** — foi criado ad-hoc. Em cosmos há **21 CNPJs duplicados** (42 de 188 linhas de `fornecedores`), herdados de `db/etl_cosmos_cadastros.ts` | O índice **não pode** ser criado hoje sem limpar. Nenhuma rotina usa `ON CONFLICT (cnpj)` (verificado: só há `INSERT INTO fornecedores (...)` puro em `compras.controller.ts:25`), então **não quebra nada** — mas a lista de fornecedores vem suja e a importação de XML pode criar um terceiro clone. **Verificado: nenhuma das 42 linhas duplicadas é referenciada** por `notas_entrada`, `memorandos` ou `produtos` → limpeza é segura. |
| **D-07** | colorado, cosmos | `numeracao_fiscal` **sem a linha `NFE_EXPORT`** (tem MIC e CRT; dev tem os 3) | `db/numeracao_mic_crt_2026-08-01.sql` foi aplicado corretamente nos 3 (MIC/CRT presentes nos 3, `atualizado_em` = 2026-08-01 15:59 nos dois reais). Falta o seed antigo de `db/config_emitente_schema.sql:163` | **Não bloqueia emissão**: o nº da NF-e vem de `processos.numero_nota \|\| processos.numero` (`processos.controller.ts:905`), não desta tabela. Mas a aba de numeração fica incompleta e o `UPDATE` de `config.controller.ts:96` é no-op para NF-e. |

### 3.4 COSMÉTICO — nenhuma ação

| ID | Divergência | Por que é cosmético |
|---|---|---|
| **C-01** | 13 CHECK constraints com texto diferente nos dois tenants reais: dev renderiza `= ANY ((ARRAY['A','B'])::text[])`, colorado/cosmos renderizam `= ANY (ARRAY[('A')::text, ('B')::text])` | **O conjunto de valores aceitos é idêntico nos 13** (conferidos um a um: `fin_*_status/tipo_check`, `mic_motoristas_papel_check`, `mic_veiculos_papel_check`, `chk_notas_entrada_origem/manifestacao`, `chk_processos_modal/regime/tipo_exportacao`). É artefato de *deparse* de `pg_dump`/restore — os tenants reais nasceram de dump, o dev do DDL original. Semanticamente iguais. **Não mexer.** |
| **C-02** | `column_default` das PKs `serial` cita o próprio schema (`nextval('colorado.fin_...')`) | Comportamento normal de sequence por schema. Falso positivo de comparação textual. |

---

## 4. Checagens dirigidas pedidas na missão — resultado item a item

### 4.1 Colunas adicionadas recentemente — **TODAS presentes e idênticas nos 3**

| Coluna | softhamdev | colorado | cosmos | DDL de origem |
|---|---|---|---|---|
| `notas_entrada_itens.unidade_trib` | `varchar(6)` NULL | idem | idem | `db/unidade_tributavel_2026-08-01.sql` |
| `notas_entrada_itens.quantidade_trib` | `numeric(15,4)` NULL | idem | idem | idem |
| `config_emitente.limite_peso_liquido_kg` | `numeric(12,3)` NULL | idem | idem | `db/limite_peso_2026-08-01.sql` |
| `mic.crt_numero` | `varchar(15)` NULL | idem | idem | `db/mic_fase2_tenant.sql` |
| `mic.conhecimento` | `varchar(15)` NULL | idem | idem | idem |
| `itens_processo.sequencia_xml` | `int4` NULL | idem | idem | `db/chaveamento_2026-08-01.sql` |

### 4.2 Tabelas `chaveamentos` / `chaveamento_processos`

Presentes nos **três** tenants, com colunas, PKs, FKs e índices idênticos.
`db/chaveamento_2026-08-01.sql` foi aplicado corretamente em todos.

### 4.3 UNIQUE / PK nomeados na missão

| Nome pedido | Situação real | Observação |
|---|---|---|
| `unq_processos_numero` | ✅ nos 3 — `UNIQUE (numero)` | |
| `unq_processos_numero_nota` | ✅ nos 3 — `UNIQUE (numero_nota) WHERE numero_nota IS NOT NULL` | |
| `unq_mic_numero` | ⚠️ **não existe com esse nome em nenhum tenant** | O UNIQUE **existe** nos 3 com o nome **`uq_mic_numero`**: `UNIQUE (numero) WHERE numero IS NOT NULL`. Só o nome diverge do esperado. **Nada a corrigir.** |
| `unq_crt_numero` | ⚠️ idem | Existe nos 3 como **`uq_crt_numero`**, `UNIQUE (numero) WHERE numero IS NOT NULL`. |
| `unq_fatura_agregada_numero` | ✅ nos 3 — `UNIQUE (numero)` | |
| `unq_chaveamento_numero` | ✅ nos 3 — `UNIQUE (numero)` | |
| `unq_chaveamento_processo` | ✅ nos 3 — `UNIQUE (processo_id)` em `chaveamento_processos` | |
| UNIQUE em `mic_nfes_saida(nfe_saida_id)` | ✅ nos 3 — `idx_mic_nfes_saida_nfe` **UNIQUE** | Convive com `idx_mic_nfes_saida_nfe_saida_id` (não-unique) e com a PK `(mic_id, nfe_saida_id)`. **Índice redundante** (o UNIQUE já serve a FK) — cosmético, presente igual nos 3; anotado como higiene futura, não é divergência. |

> Conclusão: a trava A-04 do war game ("número sem UNIQUE") está **fechada nos três tenants**, para
> processo, nota, MIC, CRT, fatura e chaveamento.

### 4.4 FK sem índice — **ZERO nos três**

66 FKs por tenant, todas com índice cobrindo as colunas na ordem certa. Alvo atingido nos três.
(Consulta usada: `pg_constraint contype='f'` sem `pg_index` cujo prefixo de `indkey` case com `conkey`.)

### 4.5 VIEW `v_saldo_entrada`

Existe nos três. Definições **idênticas** — `md5` da definição normalizada (removido o nome do schema)
bate exatamente nos três: `050a96841600d06d59ff60f38ff75344`. A diferença de `length` (669/665/661) é
só o tamanho do nome do schema no texto. **A fonte de verdade do saldo é a mesma nos três.**

### 4.6 Seeds que vivem no tenant

| Tabela | softhamdev | colorado | cosmos | Situação |
|---|---|---|---|---|
| `numeracao_fiscal` → **MIC** | ✅ | ✅ | ✅ | pedido da missão: **presente nos 3** |
| `numeracao_fiscal` → **CRT** | ✅ | ✅ | ✅ | **presente nos 3** |
| `numeracao_fiscal` → NFE_EXPORT | ✅ | ❌ | ❌ | **D-07** |
| `config_emitente` | 1 | 0 | 0 | **D-01** |
| `config_nfe` | 1 | 0 | 0 | **D-03** |
| `config_email` | 1 | 0 | 0 | **D-04** |
| `documentos_emitente` | 5 | 0 | 0 | **D-02** |
| `config_due` | 1 | **1** | **1** | ✅ ok — `db/due_fase3_tenant.sql` rodou nos 3 |
| `config_certificado` | 0 | 0 | 0 | ✅ igual (ninguém subiu PFX local ainda) |
| `fin_plano_contas` / `fin_centro_custo` | 46 / 8 | 0 / 0 | 0 / 0 | **D-05** |

> ⚠️ **Armadilha ao corrigir D-02:** o seed original (`db/config_emitente_schema.sql:135`) deriva
> `documentos_emitente` de `public.tipos_documento_fiscal`. Esse catálogo global **cresceu de 5 para 9
> códigos** (entraram `PACKING_LIST`, `CERT_ORIGEM`, `MIC_DTA`, `CONHEC_AQUAV`). Rodar aquele seed hoje
> criaria **9 linhas** em colorado/cosmos contra **5** no softhamdev — uma divergência **nova**. Por isso
> o `fix` insere a **lista explícita dos 5**.

### 4.7 Objeto global dentro de schema de tenant — **LIMPO**

| Verificação | Resultado |
|---|---|
| Extensões | `plpgsql` @ `pg_catalog`, `pg_stat_statements` @ `public`, `pg_trgm` @ **`public`** — nenhuma dentro de tenant |
| Operator classes em schema de tenant | 0 |
| Collations em schema de tenant | 0 |
| Tipos ENUM/domínio em schema de tenant | 0 |
| Configurações de text search em schema de tenant | 0 |

A lição do `pg_trgm` (movida colorado → public em 2026-06-26) **não regrediu**. Isolamento íntegro.

---

## 5. Causa-raiz (uma só, e ela explica tudo)

Todas as 7 divergências têm a **mesma origem**, e não é DDL esquecido:

> `colorado` e `cosmos` nasceram de **`pg_dump` só-estrutura** do `softhamdev`
> (`db/cria_tenant_cosmos.sql`, `db/cria_tenant_colorado.sql` — 104 KB cada, zero `INSERT` de seed).
> `pg_dump --schema-only` copia tabela, coluna, índice, constraint, view, função e trigger — e
> **descarta os `INSERT` de seed** que moram no fim dos arquivos de DDL do projeto
> (`config_emitente_schema.sql:135/163/173`, `config_nfe_schema.sql:86`,
> `config_email_tenant.sql:92`, `financeiro_seed_plano_modelo.sql`).

Prova de que a hipótese concorrente ("algum DDL não foi aplicado em todos") está **refutada**: os DDLs
posteriores ao clone — `unidade_tributavel_2026-08-01`, `limite_peso_2026-08-01`,
`numeracao_mic_crt_2026-08-01`, `chaveamento_2026-08-01`, `fix_golive_2026-08-01`, `hardening_atual`,
`due_fase3_tenant` — **todos** deixaram marca idêntica nos três tenants (colunas, índices, tabelas e
até as linhas MIC/CRT de `numeracao_fiscal`, com `atualizado_em` de 2026-08-01 nos três). A disciplina
de propagar DDL está funcionando. **O buraco está no provisionamento de tenant, não na migração.**

### Consequência para o processo (corrigir de vez, não só hoje)

`memory: tenant_provisioning` diz "tenant novo = clonar ESTRUTURA do softhamdev via pg_dump (só
estrutura, zero dados)". **Está incompleto.** A receita correta é:

1. `pg_dump --schema-only` do `softhamdev` → estrutura;
2. **+ rodar os seeds de tenant** (`config_emitente_schema.sql`, `config_nfe_schema.sql`,
   `config_email_tenant.sql`, `financeiro_seed_plano_modelo.sql`, `numeracao_mic_crt_*.sql`);
3. `uq_fornecedores_cnpj` precisa ser **versionado** em `db/` (hoje só existe no banco).

---

## 6. Passos de implementação (para o executor)

> **Pré-requisito:** conectar no **PRIMÁRIO** `node254556-...:12998`. NUNCA na réplica.
> Fazer **backup lógico dos 2 schemas reais** antes (`pg_dump -n colorado -n cosmos`) — 5 min de seguro.

1. **Fotografar o ANTES.** Rodar o bloco 0 de `db/fix_tenants_2026-08-03.sql` e guardar a saída.
   Esperado: `softhamdev = 1,1,1,5,3,46,8` · `colorado/cosmos = 0,0,0,0,2,0,0`.
2. **Rodar o fix** inteiro: `\i e:/Sistemas_ia/Aduanexp/db/fix_tenants_2026-08-03.sql`
   (blocos 1-5 e 7; o 6 é instrução, o 8 é conferência). Ler os `NOTICE` — cada bloco diz quantas
   linhas criou. É idempotente: rodar 2x não faz nada na 2ª.
3. **Rodar o seed do financeiro** (bloco 6 — precisa de `search_path`, por isso ficou de fora):
   `SET search_path TO "colorado", public; \i db/financeiro_seed_plano_modelo.sql`
   e o mesmo para `cosmos`. Depois `RESET search_path;`.
4. **Conferir o DEPOIS.** Rodar o bloco 8. Os três tenants têm que sair `1,1,1,5,3,46,8`, e a consulta
   de paridade de índices tem que voltar **vazia**.
5. **Configurar cada empresa pela tela** (agora funciona): Configurações → Dados gerais → razão social,
   CNPJ, IE, endereço/município (define o IBGE), telefone, **Cód. AANT**, **alfândega de origem e
   destino**, `limite_peso_liquido_kg` (32000 se for a aduana de PP/Corumbá).
   ⚠️ **Deixar `ambiente = 2 (homologação)`** — regra do dono, reforçada em código
   (`processos.controller.ts:860` bloqueia emissão em produção para empresa real).
6. **Subir o certificado A1** em Configurações → Certificado & Logo (a aba só aparece depois do passo 2).
   Conferir que `config_emitente.certificado_enviado_em` deixou de ser NULL — é o que destrava
   `processos.controller.ts:872`.
7. **Ajustar a numeração de MIC/CRT** de cada empresa (Configurações → numeração): hoje ambos estão em
   `proximo_numero = 1` nos dois tenants reais. Se a empresa já usa MIC/CRT no papel, **acertar o
   contador antes do primeiro documento** — foi exatamente o que mordeu no UAT de 01/08
   (`mic.controller.ts:283`).
8. **Smoke test por tenant**, nesta ordem: importar 1 XML de compra → criar processo → vincular item do
   estoque → conferir `v_saldo_entrada` → emitir NF-e 7501 em **homologação** → gerar MIC → gerar CRT.
9. **Fechar a causa-raiz** (não é para hoje, é para o próximo tenant): atualizar a receita de
   provisionamento para incluir os seeds, e versionar `uq_fornecedores_cnpj` em `db/`.

---

## 7. Riscos

| Risco | Probabilidade | Mitigação |
|---|---|---|
| Bloco 7 apagar fornecedor "de verdade" no cosmos | Baixa | O `DELETE` só toca linha **duplicada** que **não é a mais antiga** do CNPJ **e** que não tem **nenhuma** referência em `notas_entrada`/`memorandos`/`produtos`. Se sobrar duplicata com vínculo, o bloco **aborta** com `RAISE EXCEPTION` em vez de criar o índice. Verificado hoje: 0 duplicatas referenciadas. |
| Marcar os 5 documentos como `habilitado = true` sem o dono pedir | Baixa | É a paridade exata com o softhamdev e são os 5 documentos que Colorado/Cosmos de fato emitem. Reversível na tela em 2 cliques. Alternativa canônica (`false`) está comentada no `.sql`. |
| Empresa real emitir em PRODUÇÃO por engano | Baixa | Seed nasce com `ambiente = 2`; `processos.controller.ts:860` bloqueia produção para empresa real. **Não alterar `ambiente` para 1.** |
| Cadastro de fornecedor duplicado voltar no cosmos | Média→Baixa | Depois do bloco 7, o `uq_fornecedores_cnpj` passa a barrar. |
| Pool de conexões do cluster compartilhado | Baixa | O fix é uma sessão psql curta. Não abre pool. |

---

## 8. Higiene anotada (não é divergência — fica para depois)

1. `mic_nfes_saida` tem **três** índices sobre `nfe_saida_id`: o UNIQUE `idx_mic_nfes_saida_nfe`, o
   não-unique `idx_mic_nfes_saida_nfe_saida_id` (redundante) e a PK `(mic_id, nfe_saida_id)`. O
   não-unique pode cair — está igual nos 3, então **não é divergência**, é peso morto em escrita.
2. `uq_fornecedores_cnpj` não está em nenhum `db/*.sql` — dívida de versionamento (ver §5).
3. `documentos_emitente` no softhamdev tem 5 dos 9 códigos do catálogo global. Decidir se os 4 novos
   (`PACKING_LIST`, `CERT_ORIGEM`, `MIC_DTA`, `CONHEC_AQUAV`) são "documentos que o emitente emite" ou
   só itens de checklist de corredor. Enquanto não se decide, **manter 5 nos três**.

---

## 9. Método (reprodutibilidade)

Comparação feita por catálogo do PostgreSQL, com o nome do schema normalizado antes do diff:
`information_schema.tables` / `.columns` / `.views`, `pg_indexes`, `pg_constraint` +
`pg_get_constraintdef`, `pg_index` × `pg_constraint(contype='f')` para FK sem índice, `pg_extension`,
`pg_opclass`, `pg_collation`, `pg_type`, `pg_ts_config`, `pg_proc`, `pg_trigger`, `information_schema.sequences`.
Contagem de linhas nas 52 tabelas dos 3 schemas. Toda afirmação sobre comportamento do app foi
conferida no código (`backend/src`, `frontend/src`) — as referências `arquivo:linha` estão no texto.
**Nenhum comando de escrita foi executado.**
