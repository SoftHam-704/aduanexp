# Padrão de Arquitetura — seguir o RepOne

> **Decisão do dono (2026-06-26):** o AduanExp novo segue o **padrão do RepOne** (`e:\Sistemas_ia\RepOne`),
> não o do MastersExport (Hono+Drizzle+Cloudflare+wouter). Stack e estrutura abaixo são o alvo.

## Stack (igual RepOne)
| Camada | Tecnologia |
|---|---|
| **Backend** | **Node + Express 4** + **`pg` (node-postgres) SQL CRU (sem ORM)** + **JWT** (`jsonwebtoken`) + **zod** |
| **Frontend** | **React 19 + Vite + TypeScript** + **axios** + **zustand** (estado) + **react-router-dom** |
| **Banco** | PostgreSQL multi-tenant schema-per-tenant; DDL em **SQL puro** (`_schema.sql` por módulo) |

> ⚠️ NÃO usar Drizzle/Hono/Cloudflare/wouter (eram do MastersExport). O DDL `db/fase1_nucleo.sql` já é
> SQL puro — encaixa direto no estilo RepOne (queries `pg` + `_schema.sql`).
> ✅ **JWT real** (RepOne tem `middleware/auth.ts` + `shared/permissions.ts` + `roles.ts`) → o RBAC do Hub
> pode ser **enforçado no servidor** (o MastersExport não tinha token; aqui tem).

## Estrutura de pastas — BACKEND (`backend/src/`)
```
app.ts                      # express(): cors, json, monta as rotas dos módulos, errorHandler
config/                     # env, etc.
middleware/
  auth.ts                   # valida JWT → req.user
  tenant.ts                 # resolve tenant → search_path do schema
  validate.ts               # validação zod
  errorHandler.ts           # resposta de erro padronizada
shared/
  permissions.ts, roles.ts  # RBAC
  utils/                     # helpers compartilhados (db, números, datas...)
  routines/
modules/<modulo>/
  <modulo>.routes.ts         # express.Router(); define endpoints
  <modulo>.controller.ts     # handlers: validação + query pg + resposta
  <modulo>_schema.sql        # DDL do módulo (SQL puro)
```
**Fluxo:** `routes` → `controller` (controller faz a query `pg` direto; sem camada ORM). DRY via
`shared/utils` + middleware. Cada módulo carrega seu `_schema.sql`.

## Estrutura de pastas — FRONTEND (`src/`)
```
main.tsx, App.tsx           # bootstrap + rotas (react-router-dom)
modules/<modulo>/
  pages/                     # telas (uma por rota)
  components/                # componentes do módulo
  utils/
shared/
  lib/api.ts                 # cliente axios (baseURL, interceptors de auth/tenant)
  lib/routeConfig.tsx        # config de rotas
  stores/                    # zustand (estado global)
  hooks/  components/  utils/
  components/layout/         # AppSidebar, etc.
styles/  types/  assets/  components/
```
**Navegação:** `react-router-dom` (`<Link>`, `useNavigate`) — NÃO wouter, NÃO sistema de abas do MastersExport
(a menos que o dono peça). **API:** axios via `shared/lib/api.ts`. **Estado:** zustand.

## Convenções
- Módulo = unidade (1 pasta back + 1 pasta front por domínio: memorandos, manifestos, mic, crt, fiscal, ...).
- Multi-tenant via `middleware/tenant.ts` (search_path por schema) — schema-per-tenant inegociável.
- Auth JWT em `middleware/auth.ts`; RBAC em `shared/permissions.ts`/`roles.ts` (enforçar no servidor).
- DDL em SQL puro por módulo (`_schema.sql`) + os scripts de fase em `db/`.
- `numeric` p/ dinheiro/quantidade; `pg` devolve NUMERIC como string → normalizar na entrada.
- Design: DS AduanExp/SoftHam (areia/navy/mostarda); Hub Financeiro do RepOne é a referência de layout.

## Referência viva
RepOne em `e:\Sistemas_ia\RepOne` — copiar o padrão de: `backend/src/app.ts`,
`backend/src/modules/financeiro/{financeiro.routes.ts,financeiro.controller.ts}`,
`backend/src/middleware/{auth,tenant,validate,errorHandler}.ts`, `src/shared/lib/api.ts`,
`src/modules/financeiro/pages/FinanceiroDashboardPage.tsx` (layout do Hub).
