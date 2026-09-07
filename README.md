# AduanExp — Reconstrução limpa (novo projeto)

> **Gênese (2026-06-26):** o MastersExport/AduanExp atual é um "Firebird vestido de Postgres" — estrutura
> herdada do Delphi/Firebird, cheia de retalhos (vínculo por string, PKs misturadas serial×uuid,
> `doublePrecision` para dinheiro, campos zumbis). Decisão do dono: **abandonar a estrutura legada e
> reconstruir limpo** — usar só o CONHECIMENTO de domínio do legado, com **banco novo, tabelas com nomes
> e estruturas corretas**. "Não gosto de sistema com muitos retalhos e remendos."

Este é o repositório de conhecimento e planejamento da reconstrução. Código novo virá aqui.

---

## Domínio de exportação — a cadeia REAL (validada com o dono)

Regime especial: o exportador **compra no Brasil com benefício fiscal e DEVE exportar 100%**. O controle
central (o "pesadelo do gerente") é saber **das notas de entrada, quais já foram exportadas e o saldo**.

```
Memorando de exportação        (cabeçalho do processo, amarrado a um FORNECEDOR/indústria BR; ref "8220/2026")
  └─ Manifesto = VENDA de exportação   (1 memorando tem 1+ vendas; tem cliente estrangeiro, transportadora, veículo)
       └─ Itens da venda               (produto, qtd, valor, ncm, peso, registro export)
            └─ vínculo → Nota de ENTRADA (compra do fabricante, chave 44) de onde o item veio
  └─ NF-e de EXPORTAÇÃO (saída)         (emitida por venda; AUTORIZADA = prova de exportação; carrega as chaves de entrada no detExport)
```

Documentos de transporte (SEFAZ-duro, **todos os campos obrigatórios**):
- **MIC (Manifesto Internacional de Cargas)** — agrupa **1+ NF-es de exportação AUTORIZADAS**. Tem
  múltiplos veículos (cavalo + reboque + semi + substituto), 2 motoristas (titular + "en lastre"),
  alfândega origem/destino, moeda, trânsito aduaneiro, Valor FOT, DUE, peso br/lq, fatura comercial, etc.
- **CRT (Conhecimento Rodoviário de Transporte)** — agrupa MICs (1:N a confirmar).
- **Fatura Agregada** — consolidação de faturas do processo.

> ⚠️ **Pra gerar um MIC é preciso ter as NF-es emitidas E autorizadas.** Um MIC conta 1+ notas.

---

## Proposta de schema novo (DBA) — ver `docs/SCHEMA_PROPOSTA.md`

Veredito do DBA: **o dono está certo, schema novo, não remendo.** Pontos-chave da proposta:
- Convenção: **PT + snake_case + uuid** PK no tenant; integer nas tabelas de referência `public`.
- **FKs reais**: memorando→manifesto→itens_venda; `notas_entrada`/`notas_entrada_itens`.
- **`consumo_entrada`** (N:N item_venda ↔ nota_entrada **com quantidade**) → **saldo preciso por kg/un**
  via view `v_saldo_entrada` (mata o pesadelo do gerente; não mais aproximação por valor).
- **MIC**: `mic_veiculos` (papel cavalo/reboque/semi/substituto) + `mic_motoristas` (titular/en_lastre)
  como FK ao cadastro; N:N `mic_nfes_saida`. **CRT** 1:N MIC. `faturas_agregadas` como entidade.
- **Exceção fiscal preservada**: payload/chave/itens da NF-e e XML da entrada = snapshot legal intocável.

### Abordagem recomendada
**Schema novo paralelo + ETL fidelidade-primeiro-cura-depois + cutover por tenant** (NÃO refatorar
in-place). Fases: (0) espelho fiel em staging → (1) núcleo do processo + reconciliação → (2) documentos
de transporte (MIC/CRT) → (3) financeiro/cadastros → (4) cutover + virar **template de todo tenant novo**.
Rollback = reapontar `public.empresas.db_schema`.

### Decisões do dono (2026-06-26)
1. ✅ Convenção **PT + snake_case + uuid** — aprovado.
2. ✅ **CRT 1:N MIC** — um CRT contém 1+ MICs.
3. ✅ **REFINAMENTO IMPORTANTE:** nem sempre exporta 100% das compras (mercadoria não cabe nos
   caminhões / outros motivos). **O saldo não-exportado é VENDIDO NO MERCADO INTERNO (Venda Local).**
   → Logo, uma nota de entrada tem 3 destinos: **exportada** | **vendida internamente** | **em estoque**.
   A reconciliação/saldo precisa contemplar a venda interna como caminho de baixa (não só exportação).
   Os campos de preço/margem de venda interna do produto NÃO são zumbis — a Venda Local os usa.
4. ✅ Estrutura do **CRT** recebida → `docs/LEGADO_CRT.md` (waybill Mercosul; partes remetente/destinatário/
   consignatário/notificar/transportador, 3 cidades, pesos bruto/líq/cubado, RE/DU-E, fatura comercial). Fase 2.

> **Modelo de reconciliação revisado:** `comprado = exportado + vendido_interno + em_estoque`.
> `consumo_entrada` (item×nota_entrada com quantidade) deve cobrir TANTO vendas de exportação (manifesto)
> QUANTO vendas locais (vendas_locais) — para o saldo refletir os dois caminhos de baixa.

---

## Material de planejamento já existente nesta pasta
- `docs/SCHEMA_PROPOSTA.md` — **proposta de schema do DBA (2026-06-26)** — a fonte de verdade do desenho novo.
- `docs/LEGADO_CRT.md` / `docs/LEGADO_MIC.md` / `docs/LEGADO_FATURA_AGREGADA.md` — estruturas legadas (Firebird) dos documentos (CRT, MIC, Fatura Agregada) + leitura de domínio.
- `docs/_legado_pre_rebuild/` — ⚠️ docs da era ANTERIOR (Prisma/migração in-place), **abandonados** — só
  referência histórica. Contradizem a direção atual; ver o aviso na pasta. (eram `GUIA_MIGRACAO_FIREBIRD_POSTGRESQL.md`,
  `INSTRUCOES_MODULO_MANIFESTO_v2.md`, `schema_v2_firebird.prisma`.)
- `Aduanex_Cotacoes_Plano_Completo.docx`, `Logotipos/`, `.env`.

---

## Stack / arquitetura — PADRÃO RepOne (ver `docs/PADRAO_REPONE.md`)
Decisão do dono: seguir o **RepOne** (`e:\Sistemas_ia\RepOne`). Backend **Express + `pg` SQL cru (sem ORM) +
JWT + zod**, modular; frontend **React 19 + Vite + axios + zustand + react-router-dom**, modular. NÃO usar
Drizzle/Hono/Cloudflare/wouter. JWT real → RBAC enforçado no servidor.

## Contexto técnico que carrega do MastersExport (NÃO reinventar)
- **Multi-tenant schema-per-tenant** é inegociável (isolamento de falha fiscal por cliente).
- **Banco (cluster SaveInCloud salesmaster, SP1):** PRIMÁRIO gravável = `node254556-...:12998`;
  réplica read-only = `node254557-...:13062` (escrita falha nela). DB MastersExport = `mastersexport`/schema colorado.
- **Fiscal NF-e/ACBr:** seguir a skill `nfe-routines` (contrato `POST /nfe`, `autorizacao.codigo_status`,
  export indireta CFOP 7501 + detExport, escopo ACBr reduzido). Lições de homologação consolidadas no
  MastersExport (`Projeto/ACBR_HOMOLOGACAO_NOTAS.md`). DU-E via skill `due-routines` (Siscomex direto).
- **Design system:** AduanExp/SoftHam (areia #E8E1D4, navy #28374A, mostarda #FFD200) — o Hub Financeiro
  do RepOne é a referência de layout (hero navy + KPIs flutuantes + cards-módulo).
- **Conceito de Hub** (Hub de Exportação) + **RBAC por usuário** (Master=perfil ADMIN) já prototipados
  no MastersExport — reaproveitar a UX, refazer sobre o schema limpo.
- **Deploy:** SaveInCloud (nó Node dedicado no ambiente salesmasters-app); domínio `aduanexp.com.br`
  (DNS no HostGator/cPanel, e-mail preservado).

---

## Pendências da Fase 1 a fechar na casa nova
> **Investigado no primário em 2026-06-26** (`mastersexport`). `public` tem 10 tabelas: `cidades, cotacoes,
> cotacoes_log, empresas, incoterms, moedas, ncm, paises, portos, unidades_medida`. Tenants: só `colorado`
> (real) + `drizzle` (resíduo do ORM antigo, candidato a limpeza). Resultado abaixo.
- [ ] **CFOP/CEST em `public` — CONFIRMADO QUE FALTAM (não existem).** DDL pronto e idempotente em
  `db/fase1b_referencias_public.sql` (criar + sem seed ainda). **Aguardando aprovação do dono p/ aplicar no
  primário** + decidir fonte do seed (CFOP oficial; CEST conforme NCM trabalhados).
- [ ] **`public.incoterms` e `public.portos` existem mas estão VAZIAS (0 linhas).** Manifesto usa `incoterm_id`
  → precisa popular antes do uso real. Seed pendente.
- [ ] **`alfandegas` e `rotas` não existem em `public`** — necessárias na **Fase 2** (MIC: alfândega
  origem/destino, rota). Modelar + criar junto da Fase 2.
- [ ] **FK lógica vs FK real** nas referências `public.*` (cidade_id/pais_id/moeda_id/incoterm_id): o DBA usou
  referência lógica não-enforçada (coluna integer, cross-schema). Decidir conscientemente se mantém ou endurece
  para `REFERENCES public.<tabela>(id)` real.
- [x] Demais referências (`paises, cidades, ncm, moedas, cotacoes, unidades_medida`) existem e estão populadas.

## Status
- [x] Domínio mapeado e validado com o dono.
- [x] Proposta de schema do DBA escrita (`docs/SCHEMA_PROPOSTA.md`).
- [x] Dono aprovou as decisões (PT/uuid, CRT 1:N MIC, 3 destinos da nota de entrada). Ver §"Decisões do dono".
- [x] DBA escreveu a Fase 1 — DDL em `db/fase1_nucleo.sql`.
- [x] Stack/arquitetura definida: **padrão RepOne** (ver `docs/PADRAO_REPONE.md`).
- [x] Docs pré-reconstrução (Prisma) arquivados em `docs/_legado_pre_rebuild/`.
- [x] **Fase 1 aplicada e validada no tenant de DEV `softhamdev`** (2026-06-26): 15 tabelas + view
  `v_saldo_entrada`, 19 FKs, 63 índices; CHECK polimórfico de `consumo_entrada` barra linha incoerente.
  Sandbox descartável (`DROP SCHEMA softhamdev CASCADE`); depois de alinhado, migra-se para `colorado`.
- [x] Corrigido defeito: extensões saíram do DDL por-tenant → pré-requisito único em `public`
  (`db/bootstrap_public_extensions.sql`); `pgcrypto` removido (`gen_random_uuid()` é built-in PG13+).
- [x] **Design System oficial em `DS/`** (tokens dark+light, componentes React, guidelines, telas
  Hub/Login/Processos) — gerado a partir do brief. Iterações antigas → `docs/_superseded/`.
- [x] **Scaffolding inicial:** `backend/` (Express+pg+JWT+zod, infra) e `frontend/` (React 19+Vite+TS,
  DS plugado, header-nav) — estrutura + .env. Módulos de negócio: próximo passo.
- [ ] **Bootstrap de produção pendente (aprovação do dono):** mover `pg_trgm` de `colorado` → `public`
  (hoje no schema legado) + criar CFOP/CEST em `public` (`db/fase1b_referencias_public.sql`). Afeta o primário.
- [x] **GREENFIELD confirmado (2026-06-26):** `colorado` só tem dados de homologação (todas as
  `outbound_invoices` são `HOMOLOGACAO`; volume ínfimo; `itens_nfe_vinculos` vazia). Dono confirmou "começo
  do app, sem dados". → **SEM ETL/reconciliação histórica.** `softhamdev` fica zerado de propósito.
- [ ] **FK lógica vs. real** nas referências `public.*` — decisão a fechar.
- [ ] **Scaffolding do app (padrão RepOne) — EM ANDAMENTO.** Backend Express+pg+JWT+zod + frontend React/Vite,
  modular, sobre o schema da Fase 1 (validado em `softhamdev`).
- [ ] Bootstrap de produção (pg_trgm→public, CFOP/CEST) quando o app apontar para `colorado`.
