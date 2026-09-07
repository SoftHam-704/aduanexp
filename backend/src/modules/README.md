# Módulos (backend)

Cada módulo de domínio = uma pasta com `routes → controller (query pg direta) → _schema.sql`.
Fluxo: `<modulo>.routes.ts` (express.Router + middlewares auth/tenant/validate) → `<modulo>.controller.ts`.

Planejados: `memorandos`, `processos`, `nfe`, `transporte`, `auth`.
(Primeiro módulo: memorandos/processos — fecha a cardinalidade de `nfe_compra` antes.)
