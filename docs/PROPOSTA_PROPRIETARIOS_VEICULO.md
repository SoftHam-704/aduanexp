# Proposta — Proprietário de veículo como cadastro próprio

> DBA · 27/11/2026 · **SÓ PROPOSTA — nada aplicado em nenhum tenant.**
> Origem: benchmark SimplesCTe (`docs/benchmark/SIMPLESCTE_2026-11-27.md`, seção 4, P2): lá o proprietário
> é uma entidade (20 donos × N veículos). Aqui ele vive em 11 colunas `proprietario_*` repetidas em cada veículo.
> Medição feita por SELECT nos tenants reais (colorado, cosmos, aquidaban) — sem escrita.

---

## 1. Diagnóstico (números de 27/11/2026)

Documento normalizado = só dígitos de `proprietario_cpf_cnpj`.

| Tenant | Veículos | c/ doc | só nome, sem doc | sem dono | **Donos distintos** | donos c/ >1 veículo | máx. veículos/dono |
|---|---:|---:|---:|---:|---:|---:|---:|
| colorado | 18 | 18 | 0 | 0 | **7** (3 CPF, 3 CNPJ, 1 estrangeiro) | 6 | 7 |
| cosmos | 737 | 468 | 14 | 255 | **193** (126 CPF, 58 CNPJ, 9 outros) | 103 | 19 |
| aquidaban | 72 | 42 | 0 | 30 | **10** (10 CNPJ) | 6 | 21 |

O que se perde hoje com a repetição: **cosmos tem 468 linhas para 193 donos** (2,4 cópias por dono) e
aquidaban 42 linhas para 10 donos (o maior deles é o **próprio emitente**, dono de 21 veículos).

### 1.1 Mesmo documento, dados divergentes entre veículos

| Tenant | Donos c/ divergência | nome | RNTRC | tipo (tpProp) | IE | UF | cidade |
|---|---:|---:|---:|---:|---:|---:|---:|
| colorado | 1 | 0 | 0 | 1 (`TAC` × `TAC-Agregado`) | 0 | 0 | 1 |
| cosmos | **36** | **35** | 0 | 4 | 0 | 0 | 1 |
| aquidaban | 4 | 4 | 0 | 0 | 0 | 0 | 3 |

Natureza das 35 divergências de nome na cosmos: **6** só pontuação/espaço/acento, **2** abreviação (um é prefixo do
outro), **27** grafias diferentes da mesma razão social (ex.: "LTDA" × "LTDA ME", "TRANSP." × "TRANSPORTES"). Um CNPJ
chega a ter **8 grafias** em 9 veículos. Todos os 15 CNPJs com ≥3 grafias têm dígito verificador **válido** — é o
mesmo dono escrito de vários jeitos, não donos diferentes sob o mesmo documento.

Os 4 conflitos de tipo na cosmos são valores **não vazios diferentes** (`0|1`, `0|1`, `0|2`, `0|TAC`). Vazio × valor
(muito comum: 21 donos) não é conflito — é lacuna.

### 1.2 Qualidade do documento

| Tenant | Donos c/ doc inválido (DV ou tamanho) | veículos | observação |
|---|---:|---:|---|
| colorado | 2 | 3 | 9 dígitos, país PARAGUAI → RUC paraguaio (estrangeiro legítimo) |
| cosmos | 12 | 17 | parte é PY (9 e 6 dígitos, uf EX); parte é BR com 7/9/13 dígitos → erro de digitação |
| aquidaban | 0 | 0 | — |

Formato gravado misturado: colorado 14/18 com máscara, aquidaban 42/42 com máscara, cosmos 15 com máscara e o resto só dígitos.

### 1.3 Outros achados nas colunas de proprietário (sinalizados — não são o escopo, mas a migração passa por eles)

- **`proprietario_pais` (texto) × `proprietario_pais_id` (FK public.paises) — duplicidade.** O texto está preenchido
  (colorado 18, cosmos 737, aquidaban 60) e **o id está vazio em 100% dos veículos dos 3 tenants**. O MIC lê o texto;
  o CCT lê o id (`codigo_iso`). Valores do texto: `BRASIL`/`Brasil`, `PARAGUAI`/`PARAGUAY`, e na aquidaban um `MS`
  (UF digitada no campo país).
- **`proprietario_tipo` sem domínio.** colorado: `TAC-Agregado`(17) `TAC`(1). cosmos: `0`(210) `1`(3) `2`(1) `TAC`(1).
  aquidaban: `TAC`(6). Os códigos `0/1/2` vêm do Delphi (`uVeiculos.dfm`, combo `cbTipoprop` gravado por
  `ItemIndex`: 0 TAC-Agregado · 1 TAC Independente · 2 Outros — **o mesmo código da SEFAZ**). ⚠️ Mas o combo nasce
  com `Text = 'TAC-Agregado'`, então **`0` também é o valor de quem nunca mexeu no combo** — não dá para afirmar
  "agregado" a partir de `0`. Hoje `tpProp()` (mdfe-payload.ts) devolve `null` para `0/1/2` e o validador barra — é o
  comportamento seguro e deve continuar.
- **`proprietario_responsavel`**: nenhum leitor fora do formulário de cadastro (11 preenchidos na colorado, 1 na
  aquidaban). É atributo do VEÍCULO ("responsável pelo veículo"), não do dono → fica em `veiculos` ou vira zumbi;
  decisão do dono.
- **`proprietario_endereco`**: 0 preenchidos nos 3 reais; só o CCT lê (dono estrangeiro).
- **`proprietario_rntrc`**: só a colorado tem (12, todos com 8 dígitos). cosmos e aquidaban: 0 — o MDF-e de veículo
  de terceiro vai barrar nelas até alguém preencher (o import de XML do MDF-e resolve isso).
- **`veiculos.proprio` não tem leitor que decida nada.** O MDF-e decide "próprio" por `doc do dono == CNPJ do
  emitente` (regras 740/745), e o flag está incoerente com isso: veículos `proprio=true` com dono de terceiro —
  colorado 2, cosmos 17, aquidaban 41; doc = emitente e `proprio=false` — colorado 2, cosmos 5, aquidaban 1.
  Candidato a ser derivado, não guardado. Fora do escopo desta proposta.
- **🔴 Achado fiscal (regra 4) — o MIC reimpresso lê o dono AO VIVO do cadastro.** `mic.controller.ts` (impressão)
  faz `LEFT JOIN veiculos v` e imprime `v.proprietario_nome/cpf_cnpj/cidade/uf/pais`; `mic_veiculos` guarda só
  `placa, marca, ano, lacres`. Ou seja: corrigir o nome do dono **hoje** já muda a reimpressão de MIC antigo —
  colorado 100 MICs, cosmos 141, aquidaban 17. Qualquer canonicalização de nome (que é o coração desta proposta)
  **piora** isso. Por isso a Fase 0 abaixo vem antes de tudo.

---

## 2. Quem lê / escreve as colunas `proprietario_*` (grep em backend/src, frontend/src, scripts)

| Onde | O que faz | Colunas |
|---|---|---|
| `backend/src/modules/mdfe/mdfe.controller.ts` `montarInput` (~l.477) | emissão do MDF-e (tração + reboques via `mdfe_reboques`) | nome, cpf_cnpj, ie, rntrc, tipo, uf |
| `backend/src/modules/mdfe/mdfe.controller.ts` (~l.274) | sugestão do RNTRC a partir das NF-es | rntrc |
| `backend/src/modules/mdfe/mdfe-payload.ts` `grupoProp` | monta `<prop>`; omite se doc = emitente | (recebe do controller) |
| `backend/src/modules/mdfe/mdfe.validator.ts` | barra doc inválido, RNTRC ≠ 8, tpProp ambíguo, nome vazio | (recebe do controller) |
| `backend/src/modules/mdfe/mdfe-xml-import.ts` (**novo, não commitado**) | preenche cadastro a partir do XML autorizado | escreve cpf_cnpj, nome, ie, uf, rntrc, tipo |
| `backend/src/modules/mic/mic.controller.ts` (~l.480, 535, 572, 584) | **impressão do MIC** (campo proprietário, cidade/UF/país, cadastro) | nome, cpf_cnpj, cidade, uf, pais |
| `backend/src/modules/cct/cct-montar.ts` (~l.82–117) | XML da manifestação CCT (dono estrangeiro: idFiscal/nome/endereço/país) | cpf_cnpj, nome, endereco, pais_id→codigo_iso |
| `backend/src/modules/cadastros/veiculos/veiculos.controller.ts` | CRUD genérico | todas (COLS) |
| `frontend/src/modules/cadastros/veiculos/VeiculoModule.ts` | formulário + coluna "Proprietário" do grid | todas |
| `frontend/src/modules/mdfe/pages/MdfePage.tsx` (l.321, 1049, 1064) | rótulos de pendência; `placa · proprietario_nome` nos selects | nome (+ rótulos) |
| `scripts/sync-frota-firebird.cjs` | **sincronização RECORRENTE** com o Delphi (legado convive) — INSERT de veículo novo | nome, cpf_cnpj |
| `scripts/import-frota-colorado.cjs` | carga única (já rodada) | várias |

CRT, fatura agregada e DU-E **não** leem proprietário.

---

## 3. Desenho proposto

### 3.1 Tabela (tenant)

```sql
CREATE TABLE IF NOT EXISTS proprietarios_veiculo (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Como informado. BR: só dígitos (CPF 11 / CNPJ 14). Estrangeiro: como no documento (RUC PY tem
    -- DV depois do hífen e o CCT o envia assim — cct-montar.ts `docBruto`).
    documento     varchar(20)  NOT NULL,
    -- Chave de unicidade: sem pontuação, maiúsculo. "80012345-6" e "800123456" são o mesmo dono.
    doc_chave     varchar(20)  GENERATED ALWAYS AS (upper(regexp_replace(documento, '[^0-9A-Za-z]', '', 'g'))) STORED,
    nome          varchar(120) NOT NULL,
    ie            varchar(14),
    rntrc         varchar(10),
    -- Código SEFAZ do MDF-e: 0 TAC agregado · 1 TAC independente · 2 outros. NULL = não informado
    -- (o validador barra; nunca inferir).
    tp_prop       smallint,
    uf            char(2),
    cidade        varchar(60),
    pais_id       integer REFERENCES public.paises (id),
    endereco      varchar(120),
    ativo         boolean      NOT NULL DEFAULT true,
    criado_em     timestamptz  NOT NULL DEFAULT now(),
    atualizado_em timestamptz,
    CONSTRAINT chk_propv_doc    CHECK (doc_chave <> ''),
    CONSTRAINT chk_propv_tpprop CHECK (tp_prop IS NULL OR tp_prop IN (0, 1, 2)),
    CONSTRAINT chk_propv_rntrc  CHECK (rntrc IS NULL OR rntrc ~ '^[0-9]{8}$')
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_propv_doc_chave ON proprietarios_veiculo (doc_chave);
CREATE INDEX        IF NOT EXISTS idx_propv_pais     ON proprietarios_veiculo (pais_id);   -- FK sempre indexada

ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS proprietario_id uuid
    REFERENCES proprietarios_veiculo (id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_veiculos_proprietario ON veiculos (proprietario_id);     -- FK sempre indexada
```

Decisões e trade-offs:

- **`doc_chave` gerada** em vez de expressão no índice: a mesma normalização serve a busca do import de XML
  (`WHERE doc_chave = $1`), o `ON CONFLICT (doc_chave)` e a tela — sem repetir regex em 5 lugares do código.
- **`tp_prop smallint` com CHECK** em vez do texto livre de hoje: o MDF-e só conhece 0/1/2. Para não mexer em
  `tpProp()`, os leitores podem devolver o alias textual
  (`CASE pv.tp_prop WHEN 0 THEN 'TAC-Agregado' WHEN 1 THEN 'TAC-Independente' WHEN 2 THEN 'Outros' END AS proprietario_tipo`).
- **Sem coluna "tipo de pessoa" (PF/PJ/estrangeiro)**: derivável do tamanho do doc e de `pais_id`.
- **`pais_id` FK e o texto `pais` morre**: o MIC passa a imprimir `paises.nome` via JOIN; o CCT já usa o id.
- **`ON DELETE RESTRICT`** em `veiculos.proprietario_id`: não se apaga dono com veículo — inativa (`ativo=false`).
- **Sem vínculo com `transportadoras`**: o dono coincide com uma transportadora cadastrada em poucos casos
  (colorado 1, cosmos 3, aquidaban 3 docs) e são ciclos de vida diferentes. Se o dono quiser, a tela oferece
  "copiar da transportadora" — sem FK.
- **O emitente pode ser dono** (aquidaban: 21 veículos; cosmos 5; colorado 2): ganha linha normal. O MDF-e continua
  omitindo `<prop>` quando `doc = CNPJ do emitente`; o MIC continua imprimindo o nome.
- **`proprietario_responsavel` não migra** (atributo do veículo; ver 1.3).
- Sem índice em `nome`: a busca do CRUD é `ILIKE '%x%'`, que btree não serve; com ≤193 linhas, seq scan é
  sub-milissegundo. Se um dia passar de alguns milhares, `gin_trgm_ops` — com a extensão em `public` (lição pg_trgm).

### 3.2 Backfill (por tenant; DML em real → só com OK do dono)

Agrupa por documento normalizado e escolhe, **campo a campo**, sem inventar:

| Campo | Regra |
|---|---|
| `documento` | BR (11/14 dígitos): só dígitos. Outro tamanho: o texto original sem espaços, maiúsculo. |
| `nome` | grafia **mais frequente** entre os veículos; empate → a mais longa (menos abreviada). Todas as variantes vão para a tabela de revisão. |
| `rntrc`, `ie`, `uf`, `cidade`, `endereco` | não vazio vence vazio. Dois não vazios diferentes → mais frequente + revisão. (Hoje: **0 conflitos** de RNTRC/IE/UF nos 3 reais.) |
| `tp_prop` | `TAC-Agregado`→0, `TAC-Independente`/`TAC Independente`→1, `Outros`/`ETC`/`CTC`→2, `1`→1, `2`→2. **`TAC` puro → NULL. `0` legado → NULL + revisão** (é também o default do combo do Delphi). Conflito entre não vazios → NULL + revisão. |
| `pais_id` | texto → `public.paises` por nome (BRASIL/Brasil; PARAGUAI/PARAGUAY). `MS` e desconhecidos → NULL + revisão. |

Esboço (rodar por tenant, numa transação, depois do expand):

```sql
BEGIN;
-- 1) donos (1 linha por doc_chave)
WITH v AS (
  SELECT v.*, upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj,''), '[^0-9A-Za-z]', '', 'g')) AS k,
         regexp_replace(coalesce(v.proprietario_cpf_cnpj,''), '[^0-9]', '', 'g')                  AS dig
    FROM veiculos v
), nome AS (
  SELECT DISTINCT ON (k) k, btrim(regexp_replace(proprietario_nome, '\s+', ' ', 'g')) AS nome
    FROM v WHERE k <> '' AND nullif(btrim(proprietario_nome), '') IS NOT NULL
   GROUP BY k, btrim(regexp_replace(proprietario_nome, '\s+', ' ', 'g'))
   ORDER BY k, count(*) DESC, length(btrim(regexp_replace(proprietario_nome, '\s+', ' ', 'g'))) DESC
)
INSERT INTO proprietarios_veiculo (documento, nome, ie, rntrc, tp_prop, uf, cidade, pais_id, endereco)
SELECT CASE WHEN length(min(v.dig)) IN (11, 14) AND min(v.dig) = min(v.k) THEN min(v.dig)
            ELSE upper(regexp_replace(min(v.proprietario_cpf_cnpj), '\s', '', 'g')) END,
       coalesce(n.nome, '(sem nome — revisar)'),
       mode() WITHIN GROUP (ORDER BY nullif(btrim(v.proprietario_ie), '')),
       mode() WITHIN GROUP (ORDER BY nullif(regexp_replace(coalesce(v.proprietario_rntrc,''), '[^0-9]', '', 'g'), '')),
       NULL,                                  -- tp_prop: passo 2, com a tabela de mapeamento acima
       mode() WITHIN GROUP (ORDER BY nullif(upper(btrim(v.proprietario_uf)), '')),
       mode() WITHIN GROUP (ORDER BY nullif(upper(btrim(v.proprietario_cidade)), '')),
       NULL,                                  -- pais_id: passo 3, mapeando o texto
       mode() WITHIN GROUP (ORDER BY nullif(btrim(v.proprietario_endereco), ''))
  FROM v LEFT JOIN nome n ON n.k = v.k
 WHERE v.k <> ''
 GROUP BY v.k, n.nome
ON CONFLICT (doc_chave) DO NOTHING;
-- 2) tp_prop e 3) pais_id: UPDATE ... FROM com as regras da tabela acima (só valor inequívoco).
-- 4) vínculo
UPDATE veiculos v SET proprietario_id = p.id
  FROM proprietarios_veiculo p
 WHERE v.proprietario_id IS NULL
   AND p.doc_chave = upper(regexp_replace(coalesce(v.proprietario_cpf_cnpj,''), '[^0-9A-Za-z]', '', 'g'));
-- 5) conferência (tem que bater antes do COMMIT)
SELECT count(*) AS veic_com_doc_sem_vinculo FROM veiculos
 WHERE proprietario_id IS NULL AND regexp_replace(coalesce(proprietario_cpf_cnpj,''), '[^0-9A-Za-z]', '', 'g') <> '';   -- esperado 0
COMMIT;
```

DDL da 3.1 + este esboço **executados no softhamdev dentro de transação com ROLLBACK** (compilam, conferência = 0,
nada ficou gravado). Donos que o backfill criaria pela `doc_chave`: colorado **7**, cosmos **193**, aquidaban **10**
(nenhuma chave passa de 20 caracteres).

`mode()` ignora NULL, então "não vazio vence vazio" sai de graça; o empate do `mode()` não é determinístico —
na versão final trocar por `DISTINCT ON ... ORDER BY count(*) DESC, <desempate>` como no nome.

**Tabela de revisão** (de serviço, no próprio tenant, fora do app; dropar depois da revisão):
`_rev_proprietarios_20261127 (doc_chave, campo, valor, qtd_veiculos, escolhido boolean)` — uma linha por variante
de cada campo divergente. Previsão: colorado ~2 linhas, cosmos ~90, aquidaban ~10. O operador revisa na tela de
Proprietários (nome oficial: consulta CNPJ na Receita — o SEFAZ não valida `xNome` contra o CNPJ, então nem o XML
autorizado é fonte de verdade do nome).

**Ficam sem dono vinculado** (não há chave): cosmos 14 veículos com nome e sem documento; 255 + 30 sem nada.
Esses 14 seguem nas colunas antigas até alguém completar o documento — a Fase 5 não pode rodar enquanto existirem.

---

## 4. Ordem de migração (expand → migra → contract)

| Fase | O quê | Toca dado real? | Reversível |
|---|---|---|---|
| **0 — snapshot do MIC (pré-requisito, regra 4)** | `mic_veiculos` ganha `proprietario_nome`, `proprietario_doc`, `proprietario_local` (cidade/UF/país já formatado). Código do MIC grava no momento da emissão e a impressão lê o snapshot (fallback para o cadastro só se nulo). Backfill dos 258 MICs com o valor **de hoje**, ANTES de qualquer canonicalização. | DDL + UPDATE em mic_veiculos | sim |
| **1 — expand** | DDL da 3.1 em softhamdev → colorado/cosmos/aquidaban. Aditivo: ninguém lê ainda. | DDL aditivo | `DROP` |
| **2 — backfill** | 3.2 por tenant + tabela de revisão + conferência. Colunas antigas **intactas**. | DML (OK do dono) | `UPDATE veiculos SET proprietario_id=NULL; TRUNCATE proprietarios_veiculo` |
| **3 — código (um deploy)** | **Leitores** (mdfe.controller ×2, mic.controller, cct-montar, MdfePage via API): `LEFT JOIN proprietarios_veiculo pv ON pv.id = v.proprietario_id` e `COALESCE(pv.x, v.proprietario_x) AS proprietario_x` — mesmo nome de campo, nenhum consumidor muda. **Escritores**: CRUD de veículos (escolher/criar dono — find-or-create por `doc_chave`), `mdfe-xml-import` (upsert do dono por `doc_chave`, mesma regra "só preenche vazio"), `scripts/sync-frota-firebird.cjs` (upsert do dono antes do INSERT do veículo). Novo cadastro "Proprietários". | não | redeploy |
| **4 — revisão** | operador resolve `_rev_proprietarios_*`; completa os 14 sem documento da cosmos. | via app | — |
| **5 — contract** (≥1 ciclo de sync do Delphi depois da 3) | Gate: `SELECT count(*) FROM veiculos WHERE proprietario_id IS NULL AND (nullif(btrim(proprietario_nome),'') IS NOT NULL OR nullif(btrim(proprietario_cpf_cnpj),'') IS NOT NULL)` = 0 nos 4 tenants. Tira o `COALESCE`; dropa `proprietario_nome, _cpf_cnpj, _ie, _rntrc, _tipo, _uf, _cidade, _pais, _pais_id, _endereco` (e `idx_veiculos_proprietario_pais_id`). | DDL destrutivo (OK do dono) | só por backup |

Não proponho trigger de compatibilidade (escrever nas colunas antigas e propagar para a tabela nova): seria lógica
escondida no banco para cobrir 3 escritores que dá para trocar no mesmo deploy. O `COALESCE` dos leitores já cobre
o descompasso entre deploy e backfill.

---

## 5. Riscos

1. **Reimpressão de MIC mudando de conteúdo** — já acontece hoje; a canonicalização ampliaria. Mitigado pela Fase 0
   (não pular).
2. **`sync-frota-firebird.cjs` é recorrente** (o Delphi da cosmos ainda cadastra veículo). Se não for atualizado na
   Fase 3, veículo novo chega só com colunas antigas → coberto pelo `COALESCE` até a Fase 5, que **quebraria** o
   script. O gate da Fase 5 pega isso (vai dar >0).
3. **Fusão errada**: dois donos diferentes com o mesmo documento digitado errado viram um. Baixo — todos os CNPJs
   com muitas grafias têm DV válido; os 12 docs inválidos da cosmos entram como estão e ficam marcados na revisão.
4. **`tp_prop` vazio em massa na cosmos** (210 veículos com `0` legado → NULL). Não é regressão: hoje o MDF-e já
   barra esses veículos (`tpProp('0')` = null). O import de XML do MDF-e preenche com o valor transmitido.
5. **Divergência entre tenants**: DDL idêntico nos 4, rodado pelo mesmo arquivo; conferir com o hash de
   `information_schema.columns` como em `db/mdfe_eventos_usuario_2026-11-27.sql`.
6. **Locks / pool**: tabelas pequenas (≤737 veículos); ALTER/UPDATE instantâneos, uma conexão, sem impacto no pool.
7. **`UNIQUE (doc_chave)` recusa duplicata criada pela tela** — a UI precisa ser "procura ou cria", e o
   errorHandler ganha a mensagem de `uq_propv_doc_chave`.
