# AduanExp — Diretrizes do Projeto (reconstrução limpa)

> **Leia primeiro:** `README.md` (visão geral + domínio + decisões) e `docs/SCHEMA_PROPOSTA.md` (desenho do
> banco). Este projeto é a **reconstrução limpa** do antigo MastersExport (que ficava em
> `e:\Sistemas_ia\MastersExport` — um "Firebird vestido de Postgres" cheio de remendos). Aqui partimos de
> **banco/schema novo, nomes e estruturas corretos**, usando só o CONHECIMENTO de domínio do legado.
> Regra do dono: **nada de retalhos e remendos.**

## Contexto que NÃO está no código deste repo ainda (vem do antigo MastersExport)
- Memória rica do projeto anterior fica no namespace `e--Sistemas-ia-MastersExport` (NF-e/ACBr, banco
  primário×réplica, hub, deploy). Não carrega automático aqui — quando precisar, consulte os docs abaixo.
- **Fiscal NF-e/ACBr:** seguir a skill global **`nfe-routines`** (contrato `POST /nfe`,
  `autorizacao.codigo_status`, export indireta CFOP 7501 + detExport, escopo ACBr reduzido). Lições de
  homologação consolidadas estavam em `MastersExport/Projeto/ACBR_HOMOLOGACAO_NOTAS.md`. DU-E → skill `due-routines`.

## Stack — SEGUIR O PADRÃO RepOne (decisão do dono 2026-06-26) — ver `docs/PADRAO_REPONE.md`
- **Backend:** Node + **Express 4** + **`pg` (node-postgres) SQL CRU, SEM ORM** + **JWT** (`jsonwebtoken`) + **zod**.
  Módulos: `backend/src/modules/<x>/{<x>.routes.ts, <x>.controller.ts, <x>_schema.sql}`; middleware
  `auth`/`tenant`/`validate`/`errorHandler`; `shared/{permissions,roles,utils}`. `routes → controller` (query pg direta).
- **Frontend:** **React 19 + Vite + TS** + **axios** + **zustand** + **react-router-dom**. Módulos
  `src/modules/<x>/{pages,components,utils}`; `shared/{lib/api.ts (axios), stores (zustand), components/layout, hooks, utils}`.
- ✅ **Abas (PageControl)** — decisão do dono (02 e 04/12/2026): modelo do `TDI.pas` (Delphi) e do RepOne; ver
  `frontend/src/shared/components/layout/abas/`. Tela que escuta teclado em `window` usa `useAbaAtiva()`.
- ⚠️ **NÃO** usar Drizzle/Hono/Cloudflare/wouter (eram do MastersExport). O DDL `db/*.sql` já é
  SQL puro → encaixa no estilo RepOne. ✅ **JWT real** → RBAC do Hub enforçado no servidor (MastersExport não tinha token).
- **DS:** tema escuro petróleo/teal — fonte única dos tokens: `frontend/src/shared/styles/identidade.css` (sob `.id-raiz`);
  **Hub Financeiro do RepOne** = referência de layout.
  - Fundos: abismo `#041113` · cartão `#0C1214` · campo `#142226` · borda `#2A3A3C`.
  - Marca: petróleo `#033745` · teal `#017D97` · teal vivo `#248CA3`.
  - Texto: `#EAF3F3` / `#B4C8C8` / `#8FA9A9` · destaque `#FFFFFF` · tinta (sobre branco) `#07242C`.
  - Sinais (cor é situação, não decoração): ok `#2ED4BE` · atenção `#F59E0A` · risco `#F93F4E`.
  - Fontes: Satoshi (títulos), Inter (texto/números), JetBrains Mono (dado técnico e cabeçalho de grid).
- Referência viva: `e:\Sistemas_ia\RepOne` (copiar o padrão de app.ts, modules/financeiro, middleware, shared/lib/api).

## Banco
- **Cluster SaveInCloud salesmaster (SP1):** PRIMÁRIO gravável = `node254556-...:12998`; réplica read-only =
  `node254557-...:13062` (NÃO escrever na réplica). DDL/escrita SEMPRE no primário.
- **Tenants REAIS em produção (dado real, nada destrutivo sem confirmar):** `colorado`, `cosmos` e `aquidaban` (Rio Aquidaban, em produção desde 08/11/2026). `softhamdev` é o único descartável — migrations sempre testadas nele antes de propagar.
- **Schema NOVO paralelo + ETL fidelidade-primeiro-cura-depois + cutover por tenant** (ver proposta). Rollback
  = reapontar `public.empresas.db_schema`.
- DDL da Fase 1 pronto em **`db/fase1_nucleo.sql`** (rodar por tenant: `SET search_path TO "<tenant>", public; \i`).

## Regras de engenharia (inegociáveis — herdadas e válidas)
1. **Multi-tenant schema-per-tenant** (isola falha fiscal por cliente). `public` = referência compartilhada
   (CFOP, NCM, países, cidades, moedas, Incoterms, `tipos_documento_fiscal`...); tenant = dados operacionais + config por empresa.
   - **Tabelas globais (`public`) = SOMENTE CONSULTA para o app/tenant** (como no v1). O app só faz `SELECT`
     (rotas `/ref`, `/lookup` são GET-only); manutenção da referência é centralizada pela SoftHam via seed/migration
     (fonte única de verdade — beneficia todos os tenants). Tenant precisa de valor inexistente? Adiciona-se
     central OU guarda-se snapshot no registro do tenant — **NUNCA** editar a tabela global pelo app.
   - Nenhum objeto global (tabela/índice/extensão/opclass) mora dentro de schema de tenant (lição `pg_trgm`).
   - Hardening futuro (opcional): papel do app **não-superuser** com `SELECT`-only em `public.*` e CRUD só nos
     schemas de tenant; DDL/migrations seguem no `webadmin`. Hoje a regra é garantida pela disciplina do código.
2. **POO/DRY de verdade:** BaseRepository<T> genérico, Service layer (regra de negócio), BaseController,
   helpers compartilhados. Nada de query inline duplicada.
3. **Higiene de schema:** FK SEMPRE indexada; sem campos zumbis; normalizar derivável via JOIN; `numeric`
   p/ dinheiro/quantidade (NUNCA double — o postgres.js devolve NUMERIC como string, normalize na entrada).
4. **EXCEÇÃO FISCAL (não violar):** snapshot da NF-e (payload/chave/itens emitidos) e XML da nota de entrada
   são preservados como emitidos — NUNCA normalizar via JOIN.
5. **Saldos materializados** exigem rotina de reconciliação (a VIEW `v_saldo_entrada` é a fonte de verdade).
6. **Migrations** idempotentes, testadas num tenant de DEV antes de propagar.
7. **Trabalho de banco → SEMPRE acione o subagente `dba`** (desenhar/revisar schema, índices, migrations, ETL).

## Domínio de exportação (a cadeia REAL — validada com o dono)
```
Memorando (processo, FK fornecedor/indústria BR)
  └─ Manifesto = VENDA de exportação (FK memorando_id)  → itens_venda
       └─ consumo_entrada (item × nota_entrada, COM quantidade)  ← reconciliação por kg/un
  └─ NF-e de EXPORTAÇÃO autorizada (nfes_saida) = PROVA
Mercado interno: saldo não-exportado → Venda Local (vendas_locais) [2º caminho de baixa]
Documentos de transporte (Fase 2, SEFAZ-duro, tudo obrigatório):
  MIC (agrupa 1+ NF-es export autorizadas; multi-veículo cavalo/reboque/semi/substituto; 2 motoristas titular/en-lastre)
  CRT (1:N MIC)   ·   Fatura Agregada (1:N manifesto)
```
**Reconciliação (pesadelo do gerente):** `comprado = exportado + vendido_interno + em_estoque`. Nem sempre
exporta 100% (não cabe no caminhão) → o resto é vendido no mercado interno.

## Status
- [x] Domínio mapeado; proposta do DBA escrita; **Fase 1 (DDL) pronta** (`db/fase1_nucleo.sql`).
- [x] Estruturas legadas capturadas: `docs/LEGADO_CRT.md`, `docs/LEGADO_MIC.md`, `docs/LEGADO_FATURA_AGREGADA.md`.
- [ ] Aplicar Fase 1 num tenant de DEV e validar.
- [ ] **Fase 2** (DBA): MIC + CRT + fatura (transporte) — re-modelar veículos/motoristas/transportadoras.
- [ ] Scaffolding do app novo.
