# Proposta de Persistência — Tela "Configuração do Emitente" (AduanExp)

> **Autor:** subagente DBA · **Data:** 2026-06-26 · **Status:** APROVADO — decisões batidas pelo dono.
> **DDL final escrito** em `db/config_emitente_schema.sql` (tenant) + `db/fase1c_tipos_documento_public.sql`
> (global). O dono aplica e verifica. Este documento desenha a persistência da tela de Configuração do
> Emitente, portada do projeto **emissor-v2** (`pages/configuracoes/EmitenteForm.tsx`) para o AduanExp.
> Regra do dono: **nada de retalhos e remendos.** Tudo isolado por tenant.

---

## DECISÕES BATIDAS PELO DONO (2026-06-26) — RESOLVIDO

| # | Tema | Decisão final |
|---|------|---------------|
| **D1** | **Documentos do emitente** | NF-e Exportação (modelo 55) · MIC · CRT · Fatura Agregada · DU-E. **SEM CT-e e SEM MDF-e** (transporte é Mercosul via MIC/CRT). → fecha **Q3**. |
| **D2** | **Numeração local** | **Somente NF-e (modelo 55)** tem numeração local controlada. MIC/CRT/DU-E têm numeração própria (waybill Mercosul / Siscomex) e **NÃO** entram em `numeracao_fiscal`. A tabela continua genérica (documento+série), mas o **seed/uso só cobre NFE_EXPORT**. → fecha **Q4**. |
| **D3** | **Certificado digital** | ~~Guardar referência (alias).~~ **REVISADO:** o `.pfx`+senha vão **DIRETO à ACBr** (`PUT /empresas/:cnpj/certificado`) — a ACBr É o cofre. **NÃO guardamos** binário, senha, NEM alias. Só metadados não-sensíveis de status: `certificado_enviado_em`, `certificado_validade`. → fecha **Q1**. |
| **D4** | **Padrões fiscais NF-e export** | **Tabela nova `config_nfe`** (singleton/tenant), NÃO colunas em `config_emitente`. Guarda CFOP/CST/CSOSN/IPI/PIS/COFINS/origem padrão + info complementar. NÃO duplica série/próximo (em `numeracao_fiscal`) nem ambiente (em `config_emitente`). |
| **D5** | **Logotipo do DANFE** | O binário vai **DIRETO à ACBr** (`PUT /empresas/:cnpj/logotipo`, embarcado no DANFE). **NÃO guardamos** arquivo nem URL. Só `logotipo_enviado_em` (status). |
| **+** | **Catálogo de tipos de documento** | **Promovido a GLOBAL** `public.tipos_documento_fiscal` (codigo/sigla/nome/modelo), pois é referência idêntica em todo tenant (regra #1: objeto global vai em `public`). O tenant guarda só `documentos_emitente(tipo_documento_codigo, habilitado)` referenciando o catálogo global. **Substitui** o CHECK-constante in-tenant que estava proposto no §2.2. |

> Mudou em relação à versão PROPOSTA: (a) o catálogo de documentos **saiu do CHECK in-tenant** e virou
> `public.tipos_documento_fiscal` (global) + `documentos_emitente` (tenant, só `habilitado`); (b) `numeracao_fiscal`
> tem seed **só de NFE_EXPORT**; (c) CT-e/MDF-e **confirmados fora**; (d) **certificado/logo NÃO ficam no banco**
> (vão direto à ACBr — guardamos só status/datas, D3/D5); (e) **padrões fiscais da NF-e export** ganham tabela
> própria `config_nfe` (D4). Q2 (ambiente global) e Q5 (cópia de cnpj/razão) seguem como proposto.

---

## NF-e EXPORT — PADRÕES FISCAIS (D4) + CERTIFICADO/LOGO via ACBr (D3/D5)

### Onde ficam os padrões fiscais da NF-e export — DECISÃO: tabela nova `config_nfe`

**Colunas em `config_emitente` × tabela nova `config_nfe`** — escolhido **tabela nova**:

| Opção | Prós | Contras | Veredito |
|-------|------|---------|----------|
| Colunas em `config_emitente` | 1 SELECT a menos | mistura IDENTIDADE/endereço/ambiente do emitente com PADRÕES de um documento; infla o singleton; não escala p/ MIC/CRT | ❌ |
| **Tabela `config_nfe` (singleton/tenant)** | coesão (só padrões da NF-e 55); singleton focado; escala (config_mic/config_crt no futuro sem inchar); higiene de schema (#2/#3) | 1 SELECT a mais (irrelevante numa tela) | ✅ **D4** |

Campos de `config_nfe` (singleton, 1 linha/tenant):

| Campo | Tipo | Default semeado | Nota |
|-------|------|:---------------:|------|
| `cfop_export_padrao` | varchar(4) | `7501` | export indireta; CHECK 4 dígitos |
| `cst_icms_padrao` | varchar(2) | `41` | não tributada (regime normal/CRT 3) |
| `csosn_padrao` | varchar(3) | `300` | imune (Simples/CRT 1-2) |
| `cst_pis_padrao` | varchar(2) | `07` | operação isenta |
| `cst_cofins_padrao` | varchar(2) | `07` | operação isenta |
| `cst_ipi_padrao` | varchar(2) | `54` | imune |
| `origem_padrao` | char(1) | `0` | nacional; CHECK 0-8 |
| `informacoes_complementares` | text | (vazio) | texto fixo do `infCpl` |

> **NÃO entra:** série/próximo número (vive em `numeracao_fiscal` NFE_EXPORT) · ambiente/tpAmb (vive em
> `config_emitente.ambiente`) · **`detExport`** (é POR ITEM na emissão, não default global). Exportação é
> imune/sem imposto — a desoneração viaja no CFOP/CST; sem campos de alíquota aqui. Estes são apenas DEFAULTS de
> preenchimento: o snapshot da nota emitida (`nfes_saida.payload/chave`) NUNCA é normalizado a partir deles.

### Certificado e logotipo — NÃO ficam no banco (D3 revisada / D5)
O detalhe novo das telas SalesSpot/emissor-v2: o **A1 (.pfx)+senha** e o **logo** são enviados **direto à ACBr**
(`PUT /empresas/:cnpj/certificado` e `PUT /empresas/:cnpj/logotipo`). A ACBr é o cofre e o DANFE já embarca o logo.
Logo: removidos `certificado_alias` e `logotipo_url` de `config_emitente`. Em vez deles, só **metadados não-sensíveis
de status** (nada de binário/segredo): `certificado_enviado_em timestamptz`, `certificado_validade date` (alerta de
vencimento) e `logotipo_enviado_em timestamptz`. ALTER idempotente (DROP IF EXISTS dos antigos + ADD IF NOT EXISTS
dos novos) já no `db/config_emitente_schema.sql`, pois `softhamdev` tinha as colunas antigas.

---

## 0. Contexto e leitura do legado

A tela de referência do emissor-v2 tem 6 abas, **condicionais ao perfil fiscal**:

| Aba | Conteúdo no emissor-v2 | Vai para o AduanExp? |
|-----|------------------------|----------------------|
| **Dados gerais** | CNPJ, razão, fantasia, IE, CRT, e-mail, endereço, bairro, cidade, UF, CEP, fones, ativo | ✅ Sim |
| **Perfil fiscal** | Ramo de atividade (preset) + checkboxes "documentos que esta empresa emite" | ✅ Sim (lista de docs reescrita) |
| **Numeração** | Por documento marcado: `serie` + `proximo_numero` | ✅ Sim |
| **NFS-e** | Inscrição municipal, IBGE, regime ISS, alíquota, incentivo | ❌ **Excluída** (não há NFS-e) |
| **NFC-e** | ID CSC + CSC (QR Code) | ❌ **Excluída** (não há NFC-e) |
| **Transporte** | RNTRC (registro ANTT) | ✅ Sim (transporte Mercosul é central aqui) |

No emissor-v2 a config mora na tabela `empresas` **dentro do schema do tenant** (campos `emp_*`), mais
dois blocos satélite (`nfse`, `nfce`) e um mapa de numeração. **No AduanExp essa tabela `empresas` por-tenant
NÃO existe** (confirmado lendo todos os `db/*.sql` e `db/cadastros/*.sql`): só existe `public.empresas` (global,
o porteiro). Ou seja, estamos criando do zero — oportunidade de fazer limpo.

### Fato decisivo: o emissor-v2 mistura duas coisas no `emp_*` que aqui devem ficar SEPARADAS
- **Identidade do tenant** (CNPJ, razão, fantasia, status) → já vive em `public.empresas` (o porteiro).
- **Config fiscal operacional do emitente** (IE, CRT, endereço fiscal, certificado, ambiente, numeração,
  RNTRC, docs habilitados) → é **por-tenant** e deve viver **dentro do schema do tenant**.

O emissor-v2 não tinha multi-tenant schema-per-tenant maduro, então pôde empilhar tudo num `emp_*`. Aqui não.

---

## 1. Onde a config vive — DECISÃO

### Recomendação: **3 tabelas no schema do tenant**, não 1 mega-tabela, não jsonb solto.

| Tabela (no schema do tenant) | Cardinalidade | Papel |
|------------------------------|---------------|-------|
| `config_emitente` | **1 linha** (singleton por tenant) | dados gerais fiscais + ambiente + certificado + RNTRC + docs habilitados |
| `numeracao_fiscal` | **N linhas** (1 por documento×série) | série e próximo número por documento fiscal |
| `public.empresas` | já existe (global) | **NÃO TOCAR** — continua sendo só o porteiro (CNPJ→tenant) |

**Por que `config_emitente` como singleton (1 linha) e não jsonb dentro de `public.empresas`?**
- **Isolamento total (regra inegociável #1):** config fiscal é dado operacional por-tenant → tem de morar no
  schema do tenant. Pôr no `public.empresas` global furaria o isolamento (mesma lição do `pg_trgm` que estava
  no schema `colorado` e teve de ir pra `public` — só que ao contrário: aqui um dado por-tenant não pode subir
  pro global). `public.empresas` permanece enxuto.
- **Tipagem e validação reais:** colunas tipadas (numeric, char(2), boolean) com defaults e CHECK valem mais
  que um blob jsonb onde tudo é string e nada é validado pelo banco. DRY/higiene de schema (regra #2/#3).
- **Singleton, não CRUD:** o tenant emite por **um** CNPJ. Uma linha. Garantida por um índice único sobre uma
  constante (ver DDL). A tela faz `SELECT ... LIMIT 1` / `INSERT ... ON CONFLICT DO UPDATE` (upsert), espelhando
  o `getPerfil`/`savePerfil` do emissor-v2.

**Por que `numeracao_fiscal` como tabela e não jsonb (prós/contras abaixo, §2.3).**

---

## 2. DDL proposto (apenas referência — NÃO aplicar)

> Roda **dentro do schema do tenant** (mesmo padrão dos outros: `SET search_path TO "<tenant>", public; \i ...`).
> Idempotente (`IF NOT EXISTS`). FKs sempre indexadas. `numeric` p/ dinheiro/percentual (nunca double).

### 2.1 `config_emitente` — singleton por tenant

```sql
-- ============================================================================
-- AduanExp — CONFIGURAÇÃO DO EMITENTE (singleton por tenant). Roda no schema do tenant.
--   SET search_path TO "<tenant>", public; \i db/config_emitente_schema.sql
-- 1 linha por tenant: dados fiscais do emitente + ambiente + certificado + RNTRC.
-- Identidade pública (CNPJ/razão/fantasia/status) continua em public.empresas (porteiro).
-- Aqui ficam os dados FISCAIS OPERACIONAIS que a NF-e de exportação/MIC/CRT/DU-E consomem.
-- ============================================================================
CREATE TABLE IF NOT EXISTS config_emitente (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    singleton          boolean NOT NULL DEFAULT true,   -- trava de 1 linha (índice único abaixo)

    -- ── Dados gerais (fiscais) ──
    cnpj               varchar(18),                     -- redundante c/ public.empresas p/ conveniência da emissão; fonte de verdade = porteiro
    razao_social       varchar(120) NOT NULL,
    nome_fantasia      varchar(120),
    inscricao_estadual varchar(14),
    crt                smallint,                         -- 1=Simples · 2=Simples excesso · 3=Normal
    email              varchar(120),
    telefone           varchar(25),

    -- ── Endereço fiscal do emitente ──
    endereco           varchar(120),
    numero             varchar(10),
    complemento        varchar(60),
    bairro             varchar(60),
    cidade_id          integer,                          -- -> public.cidades.id (FK lógica cross-schema, padrão do projeto)
    municipio_ibge     char(7),                          -- código IBGE — exigido no XML da NF-e (cMunFG/enderEmit)
    uf                 char(2),
    cep                varchar(10),

    -- ── Ambiente de emissão (homologação × produção) ──
    ambiente           smallint NOT NULL DEFAULT 2,      -- 1=PRODUÇÃO · 2=HOMOLOGAÇÃO (segue tpAmb da SEFAZ)

    -- ── Certificado digital (D3 REVISADA: .pfx+senha vão DIRETO à ACBr; só status aqui) ──
    certificado_enviado_em timestamptz,                  -- quando enviado à ACBr (status; sem alias/segredo)
    certificado_validade   date,                         -- p/ alertar vencimento

    -- ── Transporte (Mercosul) ──
    rntrc              varchar(10),                      -- registro ANTT do emitente, quando for o transportador

    -- ── Logotipo (DANFE) (D5: binário vai DIRETO à ACBr; só status aqui) ──
    logotipo_enviado_em timestamptz,                     -- quando o logo foi enviado à ACBr (status; sem URL/arquivo)

    -- ── Documentos habilitados (ver §2.2 — tabela dedicada, não colunas booleanas) ──
    ramo               varchar(20),                      -- preset de atividade (informativo/UX)

    ativo              boolean NOT NULL DEFAULT true,    -- emitente ativo
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz,

    CONSTRAINT chk_config_emitente_crt CHECK (crt IS NULL OR crt IN (1,2,3)),
    CONSTRAINT chk_config_emitente_ambiente CHECK (ambiente IN (1,2))
);
-- TRAVA DE SINGLETON: no máximo 1 linha por schema de tenant.
CREATE UNIQUE INDEX IF NOT EXISTS unq_config_emitente_singleton
    ON config_emitente ((singleton)) WHERE singleton = true;
CREATE INDEX IF NOT EXISTS idx_config_emitente_cidade_id ON config_emitente (cidade_id);
```

### 2.2 `documentos_emitente` — documentos habilitados (tabela, não colunas/jsonb)

Como armazenar "documentos que esta empresa emite". Três opções avaliadas:

| Opção | Prós | Contras | Veredito |
|-------|------|---------|----------|
| **(A) Colunas boolean** (`emite_nfe_export bool`, …) | simples; tipado | ALTER a cada novo doc; numeração vira tabela à parte de qualquer jeito; não casa N:N com série | ❌ |
| **(B) jsonb `docs`** (espelha emissor-v2) | flexível; 0 migrations | banco não valida chaves; junção com numeração só na aplicação; "blob de string" (anti-higiene) | ❌ |
| **(C) Tabela `documentos_emitente` (tenant) + catálogo `public.tipos_documento_fiscal` (global)** | tipado; FK indexada; junta direto com `numeracao_fiscal`; catálogo é referência compartilhada no lugar certo (`public`) | 1 tabela tenant + 1 global | ✅ **ADOTADO (D2 acima)** |

**RESOLVIDO (D2):** o catálogo de tipos (codigo/sigla/nome/modelo) é **idêntico em todos os tenants** →
pela regra #1 (objeto global vai em `public`, nunca no tenant) ele vira a tabela global
`public.tipos_documento_fiscal`. O tenant guarda apenas o que é dele: quais tipos estão **habilitados**.
Isso **substitui** o antigo CHECK-constante in-tenant (que duplicaria a lista de códigos em cada schema).

```sql
-- GLOBAL (db/fase1c_tipos_documento_public.sql — roda em public UMA vez):
CREATE TABLE IF NOT EXISTS public.tipos_documento_fiscal (
    codigo   varchar(16) PRIMARY KEY,    -- 'NFE_EXPORT' | 'MIC' | 'CRT' | 'FATURA_AGREGADA' | 'DUE'
    sigla    varchar(8)  NOT NULL,
    nome     varchar(80) NOT NULL,
    modelo   varchar(4),                 -- '55' p/ NF-e; NULL p/ MIC/CRT/Fatura/DU-E (sem modelo SEFAZ)
    ativo    boolean NOT NULL DEFAULT true
);

-- TENANT (db/config_emitente_schema.sql — só o que é do tenant: habilitado):
CREATE TABLE IF NOT EXISTS documentos_emitente (
    tipo_documento_codigo varchar(16) PRIMARY KEY
        REFERENCES public.tipos_documento_fiscal (codigo),   -- FK cross-schema p/ catálogo global
    habilitado    boolean NOT NULL DEFAULT false,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz
);
```

### 2.3 `numeracao_fiscal` — série + próximo número por documento

Tabela vs jsonb:

| Opção | Prós | Contras |
|-------|------|---------|
| **jsonb `{ "NFE_EXPORT": {serie, proximo} }`** (emissor-v2) | 1 campo, simples de salvar | **race condition** na reserva do próximo número (read-modify-write sem trava de linha); sem CHECK; sem FK; não dá pra `... FOR UPDATE` por documento |
| **Tabela `numeracao_fiscal` (1 linha por documento×série)** ✅ | `SELECT ... FOR UPDATE` trava só aquela linha → reserva atômica do próximo nº (a SEFAZ rejeita nº repetido/fora de ordem — isso É crítico); CHECK; FK indexada ao catálogo; multi-série natural | 1 tabela a mais |

**Recomendado: tabela.** A reserva do próximo número fiscal é a operação mais sensível da emissão (lição do
próprio aviso da tela: *"a SEFAZ rejeita número repetido ou fora de ordem"*). Isso exige trava de linha
(`SELECT proximo_numero FROM numeracao_fiscal WHERE documento=$1 AND serie=$2 FOR UPDATE`), inviável em jsonb.

```sql
CREATE TABLE IF NOT EXISTS numeracao_fiscal (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    documento       varchar(16) NOT NULL REFERENCES documentos_emitente (codigo) ON DELETE CASCADE,
    serie           integer NOT NULL DEFAULT 1,
    proximo_numero  integer NOT NULL DEFAULT 1,
    atualizado_em   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_numeracao_serie  CHECK (serie >= 0),
    CONSTRAINT chk_numeracao_proximo CHECK (proximo_numero >= 1),
    CONSTRAINT unq_numeracao_doc_serie UNIQUE (documento, serie)
);
CREATE INDEX IF NOT EXISTS idx_numeracao_fiscal_documento ON numeracao_fiscal (documento);
```

> **Atenção fiscal:** MIC, CRT, DU-E e Fatura Agregada **não usam numeração SEFAZ no mesmo sentido da NF-e**
> (a NF-e modelo 55 tem `nNF`/série rígidos; DU-E é registrada no Siscomex com RUC/número do portal; MIC/CRT
> têm numeração própria de waybill Mercosul). A tabela acomoda todos, mas qual deles realmente precisa de
> sequência controlada localmente é **Questão Q4** abaixo. Provavelmente só **NFE_EXPORT** (e talvez MIC/CRT).

---

## 3. Lista recomendada de documentos do AduanExp

Reconciliação pedida pelo dono ("só não teremos NFCom, NFSe e NFCe; o restante sim"):

| Código | Documento | Entra? | Justificativa |
|--------|-----------|:------:|---------------|
| `NFE_EXPORT` | **NF-e de Exportação (modelo 55)** | ✅ | núcleo do AduanExp; CFOP 7501 export indireta + detExport; é a PROVA da exportação |
| `MIC` | **Manifesto Internacional de Cargas** | ✅ | transporte Mercosul; agrupa NF-es export autorizadas (Fase 2) |
| `CRT` | **Conhecimento Rodoviário de Transporte** | ✅ | waybill Mercosul; 1:N MIC (Fase 2) |
| `FATURA_AGREGADA` | **Fatura Agregada** | ✅ | consolidação de faturas do processo (já existe `faturas_agregadas` na Fase 1) |
| `DUE` | **DU-E (Declaração Única de Exportação)** | ✅ | Siscomex Portal Único; integração DIRETA (skill `due-routines`), não ACBr |
| ~~`NFCOM`~~ | NF-Com | ❌ | excluído pelo dono — documento doméstico de comunicação |
| ~~`NFSE`~~ | NFS-e | ❌ | excluído pelo dono — serviço municipal |
| ~~`NFCE`~~ | NFC-e | ❌ | excluído pelo dono — varejo consumidor final |

### CT-e e MDF-e — **RESOLVIDO (D1): NÃO incluídos** (transporte é Mercosul: MIC/CRT)
- **CT-e e MDF-e são documentos de transporte DOMÉSTICO brasileiro** (SEFAZ, modelos 57/58). No fluxo do
  AduanExp o transporte internacional é coberto por **MIC + CRT (Mercosul)**, não por CT-e/MDF-e.
- O emissor-v2 os tinha porque atende transportadora doméstica; aqui o emitente é **exportador**, não
  transportadora rodoviária nacional.
- Existe a skill `mdfe-routines` no ambiente, mas isso reflete o emissor SoftHam genérico, não o escopo AduanExp.
- **Conclusão:** deixar CT-e/MDF-e **fora da lista** do emitente AduanExp. Se um cliente futuro também emitir
  transporte doméstico, adiciona-se o código ao CHECK e ao catálogo (custo baixo). → confirmar com o dono.

### Como a lista se conecta às abas e à numeração
- **Perfil fiscal** → marca/desmarca linhas em `documentos_emitente` (`habilitado`).
- **Numeração** → mostra uma linha por documento habilitado; grava em `numeracao_fiscal` (FK `documento`).
- O menu lateral Fiscal e a liberação de telas seguem `documentos_emitente.habilitado` (mesma ideia do
  emissor-v2, onde "as rotinas marcadas aparecem no menu").

---

## 4. Abas resultantes da tela no AduanExp

Sem NFS-e e sem NFC-e. Quatro abas (a 4ª condicional, como no original):

1. **Dados gerais** — CNPJ (+ botão Buscar CNPJ), razão social*, fantasia, IE, CRT, e-mail, endereço/número/
   complemento/bairro/cidade/UF/CEP, município IBGE, telefone, **ambiente (homologação×produção)**,
   **certificado (alias + validade)**, logotipo, emitente ativo. (Campos de ambiente/certificado são novos em
   relação ao emissor-v2 — fazem sentido aqui porque a emissão real precisa deles.)
2. **Perfil fiscal** — ramo (preset informativo) + checkboxes dos 5 documentos (`documentos_emitente`).
3. **Numeração** — por documento habilitado: série + próximo número (`numeracao_fiscal`). Mesmo aviso da SEFAZ.
4. **Transporte** *(condicional: aparece se MIC ou CRT habilitados)* — RNTRC do emitente; nota de que veículos/
   motoristas/transportadoras ficam em **Cadastros** (já existem na Fase 1/2).

> Presets de ramo (`RAMOS` do emissor-v2) podem ser simplificados para o universo exportador: ex.
> "Exportador (indústria/atacado)" → marca `NFE_EXPORT, MIC, CRT, FATURA_AGREGADA, DUE`. Detalhe de UI/front,
> fora do escopo desta proposta de persistência.

---

## 5. Questões — status

- ~~**Q1 — Certificado digital: onde guardar?**~~ **RESOLVIDO (D3 revisada):** NÃO fica no banco — `.pfx`+senha
  vão DIRETO à ACBr (`PUT /empresas/:cnpj/certificado`). Guardamos só status (`certificado_enviado_em`,
  `certificado_validade`); idem logo (`logotipo_enviado_em`, vai à ACBr no `PUT .../logotipo`). Sem alias/URL.
- **Q2 — Ambiente global ou por documento?** Mantido como proposto: **global** (`config_emitente.ambiente`),
  tpAmb único do emitente. Não bloqueia o DDL. (Aberta, mas o desenho atual cobre.)
- ~~**Q3 — CT-e/MDF-e entram?**~~ **RESOLVIDO (D1): NÃO.** Transporte é Mercosul (MIC/CRT).
- ~~**Q4 — Quais documentos precisam de numeração local?**~~ **RESOLVIDO (D2): somente NFE_EXPORT.**
  MIC/CRT/DU-E/Fatura têm numeração própria (waybill/Siscomex) → fora de `numeracao_fiscal`. Tabela segue
  genérica, mas seed/uso só de NFE_EXPORT.
- **Q5 — `cnpj`/`razao_social` duplicados entre `public.empresas` e `config_emitente`?** Mantido: cópia
  em `config_emitente` por conveniência de emissão, mas **fonte de verdade = `public.empresas`** (porteiro);
  sincronizar na gravação. Confirmar (ou normalizar 100% via JOIN ao porteiro e remover a cópia).

---

## 6. Plano de aplicação (idempotente, DEV primeiro) — ORDEM EXATA

> Há agora **2 arquivos**: um GLOBAL (public) e um por TENANT. O global roda **primeiro e uma vez só**.

1. **GLOBAL (public, UMA vez no cluster — primário):**
   `SET search_path TO public; \i db/fase1c_tipos_documento_public.sql`
   Cria `public.tipos_documento_fiscal` + seed das 5 linhas (NFE_EXPORT/MIC/CRT/FATURA_AGREGADA/DUE).
   ⚠️ Escrita no PRIMÁRIO (node254556-...:12998). NÃO rodar na réplica.
2. **TENANT — config do emitente (por schema; começar pelo DEV `softhamdev`):**
   `SET search_path TO "softhamdev", public; \i db/config_emitente_schema.sql`
   Cria `config_emitente`, `documentos_emitente` (FK→catálogo global), `numeracao_fiscal`; seed das 5 linhas
   de `documentos_emitente` (`habilitado=false`, `ON CONFLICT DO NOTHING`) e a linha singleton inicial de
   `config_emitente`; seed de `numeracao_fiscal` **só NFE_EXPORT** (série 1, próximo 1).
   **Re-execução em `softhamdev`** faz o ALTER idempotente: DROP das colunas antigas
   `certificado_alias`/`logotipo_url` e ADD de `certificado_enviado_em`/`certificado_validade`/`logotipo_enviado_em`.
3. **TENANT — padrões fiscais NF-e export (mesmo schema):**
   `SET search_path TO "softhamdev", public; \i db/config_nfe_schema.sql`
   Cria `config_nfe` (singleton) + seed dos defaults de export (CFOP 7501, CST 41, CSOSN 300, PIS/COFINS 07,
   IPI 54, origem 0).
4. Validar no DEV: índices singleton (config_emitente/config_nfe) barram 2ª linha; upserts funcionam; FKs
   `documentos_emitente`/`numeracao_fiscal`→`public.tipos_documento_fiscal` resolvem; CHECKs de
   crt/ambiente/série e de cfop/origem barram valor inválido; colunas certificado_alias/logotipo_url sumiram.
5. Só após aprovado: incluir os passos no template de tenant novo (skill `new-tenant`/`seed-tenant`) —
   o passo 1 (global) roda no bootstrap do cluster; passos 2-3 rodam por tenant. Propagar a `colorado` no cutover.
6. `public.empresas` **não é alterado**. O único objeto global criado é `public.tipos_documento_fiscal`
   (referência compartilhada — correta em `public`). Isolamento do tenant mantido (nada global dentro do schema).

---

## 7. Resumo dos objetos propostos (1 global em public; o restante no schema do tenant)

| Objeto | Tipo | Notas |
|--------|------|-------|
| `public.tipos_documento_fiscal` | **GLOBAL** (5 linhas) | catálogo de tipos (codigo/sigla/nome/modelo); referência compartilhada em `public` |
| `config_emitente` | tabela singleton (1 linha) | dados gerais fiscais + ambiente + RNTRC + STATUS cert/logo (datas; sem binário/segredo/URL/alias) |
| `config_nfe` | tabela singleton (1 linha) | padrões fiscais NF-e export (CFOP/CST/CSOSN/IPI/PIS/COFINS/origem + info compl.) |
| `documentos_emitente` | tabela tenant (5 linhas) | docs habilitados; PK=código; FK→`public.tipos_documento_fiscal` |
| `numeracao_fiscal` | tabela N (doc×série) | reserva atômica do próximo número (FOR UPDATE); UNIQUE(tipo,série); seed só NFE_EXPORT |
| `public.empresas` | **inalterado** | porteiro global; fonte de verdade da identidade |
```
