# WAR-GAME — Revisão Geral do AduanExp (auditoria)

> Método War Game (PLY-004) aplicado a um app **já construído** → o produto não é um plano de
> construção, é o **mapa de risco + plano de correção com gate humano**. Auditoria read-only,
> adversarial (postura de refutar), fundamentada em `arquivo:linha` (evidência E2).
> Data: 2026-07-19 · Executada por: 2 `revisor` (opus) + 2 batedores de grounding.

## Contexto (peça 05)
- **Projeto:** AduanExp — ERP de exportação aduaneira multi-tenant (Node/Express/pg/JWT + React/Vite).
- **Objetivo:** revisão geral antes de avançar; achar o frágil.
- **O que NÃO pode:** NF-e em produção · furar isolamento entre tenants · corromper snapshot fiscal ·
  vazar segredo · quebrar login/porteiro · exportar mais do que se comprou (identidade da reconciliação).
- **Regra de ouro:** nada é corrigido nesta fase. Cada correção é uma decisão **D-*** do dono.

## Veredito
**REPROVADO para confiança operacional fiscal** enquanto os 3 achados crítico/alto de emissão/estoque
não forem corrigidos (dupla emissão, persistência não-atômica, sobre-consumo de estoque) — mesmo em homologação.
Isolamento cross-tenant e injeção SQL parametrizada estão **sólidos**; as falhas concretas são de
**autorização intra-tenant (RBAC), concorrência (locks/constraints) e superfície do login**.

---

## Tabela mestra de risco (17 achados, por severidade)

| ID | Sev | Dimensão | Achado | Evidência (arquivo:linha) | Recuperação recomendada |
|---|---|---|---|---|---|
| **F1** | 🔴 CRÍTICO | Fiscal | **Dupla emissão da NF-e 7501** — sem lock nem constraint; duplo-clique/duas abas autorizam 2 notas com o mesmo nº | `processos.controller.ts:599-711` (`ja_emitida` só conta AUTORIZADA :609); `fase1_nucleo.sql:368-397` (sem índice único) | índice único parcial `nfes_saida(processo_id) WHERE tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO')` + `FOR UPDATE`/advisory lock no processo |
| **F2** | 🟠 ALTO | Fiscal | **Transmite-depois-persiste não atômico** — SEFAZ autoriza mas INSERT solto pode falhar → nota órfã / re-emissão | `processos.controller.ts:687,705-708` (INSERT fora de transação) | gravar linha `PENDING` (idempotency = processo_id) ANTES de transmitir; guardar `acbr_id` no retorno; job de reconciliação de `PROCESSANDO` |
| **F3** | 🟠 ALTO | Reconciliação | **Sobre-consumo concorrente de estoque** → saldo negativo (exporta mais do que comprou) | `processos.controller.ts:430-461` (`vincularCore` sem `FOR UPDATE`); `v_saldo_entrada` | `SELECT ... FROM notas_entrada_itens WHERE id=$1 FOR UPDATE` no início; ou constraint/trigger de não-negatividade |
| **M1** | 🟠 ALTO | Autorização | **RBAC não enforçado** — OPERADOR cria/auto-promove ADMIN; `role` do JWT é decorativo | `usuarios.routes.ts:15` (só auth+tenant); `usuarios.controller.ts:42-62` | middleware `requireRole('master'/'gerencia')` nas rotas admin (usuários, exclusões, config/emitente, emitir NF-e); impedir auto-elevação de `perfil` |
| **A1** | 🟠 ALTO | Auth | **Login sem rate-limit** → brute-force | `auth.routes.ts:16`; zero `rate-limit`/`helmet` no `app.ts` | rate-limit por IP+CNPJ+usuário no `/login` + backoff/lockout |
| **A2** | 🟡 MÉDIO | Auth | **Enumeração de tenant** — mensagens distintas (EMPRESA_INVALIDA vs CREDENCIAIS vs BLOQUEADA) | `auth.controller.ts:35-42,58-68` | resposta genérica única p/ CNPJ-inexistente e senha-errada |
| **M2** | 🟡 MÉDIO | Integridade | **Baixa não amarra parcela↔conta** — classifica caixa na conta errada | `financeiro.controller.ts:286-317` | validar `WHERE id_parcela=$b AND id_conta_pagar=$url` antes de gravar |
| **D4** | 🟡 MÉDIO | Reconciliação | **Colunas de saldo materializado ZUMBIS** (`quantidade_exportada`/`_vendida_interna` nunca escritas) — viola regra #5 | `fase1_nucleo.sql:281-282`; 0 usos no código | remover as colunas (são zumbis) OU implementar a rotina de reconciliação a partir da view |
| **D5** | 🟡 MÉDIO | Dados | **Mesma NF-e em 2 MICs** (carga em 2 caminhões) | `mic_fase2_tenant.sql:160-163` (PK composta, sem unique em `nfe_saida_id`); `mic.controller.ts:172-207` | índice único `mic_nfes_saida(nfe_saida_id)` + validação no backend |
| **D6** | 🟡 MÉDIO | Dados | **Número de MIC e CRT não únicos** (duplicata por concorrência/digitação) | `mic_fase2_tenant.sql:117`, `crt_fase2_tenant.sql:98` (índice comum, não UNIQUE) | `UNIQUE` em `mic.numero` e `crt.numero` |
| **DP1** | 🟡 MÉDIO | Deploy | **Deploy sem backup e sem health check** — `rm -rf dist` antes do `tar`; `DEPLOY-OK` mesmo em crash-loop | `scripts/deploy.sh:35` | extrair p/ tmp + `mv` atômico após tar OK; `dist.bak`; `curl` de health com retry pós-restart (PLY-001) |
| **I1** | 🟢 BAIXO | Injeção | **`schema` sem sanitização** em `SET search_path TO "${schema}"` (desvio do padrão RepOne; latente) | `database.ts:140,161` | validar `^[a-zA-Z0-9_]+$` antes de interpolar; falhar fechado |
| **S1** | 🟢 BAIXO | Segredos | **Seed de admin com senha fixa `123`** | `etl-colorado.ts:516` | senha aleatória + troca no 1º acesso |
| **D7** | 🟢 BAIXO | Dados | **Fornecedor duplicado** (CNPJ não-único, select-or-insert sem lock) | `compras.controller.ts:17-27`; `compras_schema.sql:128-141` | `unq_fornecedores_cnpj ... WHERE cnpj IS NOT NULL` + `ON CONFLICT` |
| **F4** | 🟢 BAIXO | Fiscal | **Nº da NF-e de campo livre** → `nNF: NaN` se não-numérico | `processos.controller.ts:631,668,708` | validar `Number.isInteger` na entrada/emissão |
| **DOC1** | 🟢 BAIXO | Documento | **Fatura imprime extenso em reais E dólar** p/ o mesmo valor (sem campo de moeda) | `fatura.controller.ts:223` | guardar a moeda da fatura; escolher o extenso conforme ela |
| **$1** | 🟢 BAIXO | Dinheiro | **Baixa aceita pagamento acima do saldo** da parcela | `financeiro.controller.ts:286-317` | validar teto vs saldo da parcela |

---

## O que está SÓLIDO (defesas confirmadas — não mexer)
- **Isolamento multi-tenant:** schema/empresa vêm **só do JWT assinado** (nunca de header cru); `SET search_path` + `RESET` por query/transação em conexão dedicada; `public.*` só é lido.
- **Injeção:** todos os **valores** parametrizados (`$1..$n`); listas de colunas dinâmicas são **whitelists no código**; nenhum endpoint roda DDL; lookup limpa input.
- **Dinheiro:** `numeric` em toda coluna monetária; parser de XML sem o bug `×100` do MasterCount; transações all-or-nothing onde importam (import XML, baixa/estorno com trava anti-duplo, conta+parcelas, transferência de caixa).
- **Fiscal:** snapshot imutável (XML de entrada, payload/chave da NF-e, snapshot do emitente); **produção travada** server-side (bloqueia `ambiente=producao`).
- **Auth:** senha bcrypt; JWT verificado no servidor; `authMiddleware+tenantMiddleware` em todos os routers; CORS de origem única.
- **Segredos:** `sync-repo.sh` exclui `.env`/`.ppk`/`.pfx`; deploy por **chave `.ppk`** (não senha); senha do certificado A1 não é gravada no banco.
- **DB:** FKs indexadas; `consumo_entrada` com índices únicos parciais de idempotência; `pm2 restart` pelo NOME com guarda dupla (nunca `all`).

---

## Decisões de correção (D-*) — GATE HUMANO
Nada corrigido sem aprovação. Roteamento por custo-de-erro (peça 15): fiscal/concorrência = `arquiteto` planeja + `executor` implementa + `revisor` confere; resto = `executor` direto.

- **D-01 (crítico):** F1 — dupla emissão NF-e (constraint única + lock).
- **D-02 (alto):** F2 — emissão atômica (PENDING antes de transmitir + reconciliação).
- **D-03 (alto):** F3 — sobre-consumo de estoque (`FOR UPDATE`/constraint).
- **D-04 (alto):** M1 — middleware de RBAC.
- **D-05 (alto):** A1 — rate-limit no login.
- **D-06 (médio, lote):** A2, M2, D4, D5, D6, DP1.
- **D-07 (baixo, lote):** I1, S1, D7, F4, DOC1, $1.

Após aprovação: corrige → **reteste pós-propagação (PLY-001)** → `revisor` confirma (evidência E3), nunca "resolvido por inferência".

---

## Execução — D-01 a D-05 (crítico + alto) · 2026-07-19 · ✅ CORRIGIDO E VERIFICADO

Aprovado pelo dono. Implementado no turno principal (opus), **verificado por `revisor` adversarial**
(achou 2 furos em F1+F2 e 1 em A1 — todos corrigidos numa rodada), **deploy + reteste (PLY-001)**.

| D | Achado | Correção aplicada | Verificação |
|---|---|---|---|
| **D-01** | F1 dupla emissão | Índice único parcial `idx_nfes_saida_processo_ativo` (3 tenants) + reserva PROCESSANDO antes de transmitir; 2ª → 409 | **Reteste E3:** insert de 2ª reserva ativa → `23505` (bloqueado). ✅ |
| **D-02** | F2 emissão não-atômica | Reserva antes; `acbr_id` persistido cedo; **falha sem `acbr_id` → DELETE da reserva + 502** (nada foi à SEFAZ, reemissão liberada); `catch` só trata 23505 (não mascara outros erros) | revisor: furos corrigidos; build ok |
| **D-03** | F3 sobre-consumo estoque | `SELECT ... FOR UPDATE` no item antes de checar saldo | revisor: **SÓLIDA** (callers transacionais) |
| **D-04** | M1 RBAC | `requireRole('master')` no POST/PUT/DELETE de usuários | revisor: **SÓLIDA** |
| **D-05** | A1 rate-limit | 2 camadas (CNPJ 20/10min + IP 60/10min) + teto de buckets + `trust proxy:1` | **Reteste E3:** 20×401 → **429**. ✅ |

**Residuais documentados (não-bloqueantes, follow-up):**
- Órfã PROCESSANDO por **hard-crash** entre a reserva e o resultado (rede coberta; kill de processo não) → precisa de job de reconciliação de pendentes. 
- M1 menor: `GET /usuarios` aberto (divulga nomes/perfis, senha omitida); `POST /:id/emitir-nfe` sem role (operador emite — provavelmente intencional).
- `trust proxy:1` assume 1 hop no proxy SaveInCloud — mitigado pela camada por-CNPJ (independe de IP); confirmar hops reais.
- Venda Local: ao implementar `vendas_locais`, replicar o `FOR UPDATE` do F3.

**Pendente do gate (D-06 médio / D-07 baixo):** A2, M2, D4, D5, D6, DP1 · I1, S1, D7, F4, DOC1, $1.

---

## Execução — D-06 + D-07 (médio + baixo) · 2026-07-19 · ✅ CORRIGIDO, VERIFICADO E NO AR

Aproveitando a promoção do **Fable** (modelo mais forte) para a verificação adversarial. Mecânica no principal; verificação roteada ao `revisor` (Fable).

| Achado | Correção | Estado |
|---|---|---|
| **D4** colunas de saldo zumbis | `DROP` de `quantidade_exportada`/`quantidade_vendida_interna` nos 3 tenants (VIEW `v_saldo_entrada` é a verdade) | ✅ DB |
| **D5** NF-e em 2 MICs | `UNIQUE (nfe_saida_id)` em `mic_nfes_saida` (3 tenants) | ✅ DB |
| **D6** nº MIC/CRT não único | `UNIQUE` em `mic.numero` e `crt.numero` (3 tenants) | ✅ DB |
| **D7** fornecedor CNPJ não-único | `UNIQUE (cnpj)` em softhamdev+colorado; **cosmos tem 21 CNPJs duplicados** (ETL) → adiado p/ dedup | 🟡 parcial |
| **A2** enumeração de tenant | CNPJ inexistente → 401 `CREDENCIAIS_INVALIDAS` genérico (= senha errada) | ✅ código · revisor: SÓLIDO |
| **I1** schema sem sanitização | regex `^[a-zA-Z0-9_]+$` no topo do `createTenantDB` (defesa em profundidade) | ✅ código · revisor: SÓLIDO |
| **F4** nº NF-e NaN | `Number.isInteger(Number(numeroNfe))` antes de emitir | ✅ código · revisor: SÓLIDO |
| **M2** baixa parcela↔conta | `SELECT 1 WHERE id=parcela AND id_conta_pagar=:id` → 400 se não pertence | ✅ código · revisor: SÓLIDO |
| **$1** baixa acima do saldo | **1ª tentativa REPROVADA pelo revisor** (fórmula subtraía juros; ignorava desconto acumulado; check fora da tx). **Refeito:** teto pelo ledger dentro da tx com `FOR UPDATE`, abatimento=`valor_pago+desconto`, valida juros/desconto≥0, erro 400 | ✅ código · re-verificação Fable: **SÓLIDO** |
| **DP1** deploy sem backup/health | Staging+validação → `dist.bak`+swap atômico → health-check HTTP (node, porta derivada do `backend/.env`, timeout) → **rollback automático** | ✅ código · revisor: SÓLIDO (porta corrigida) |

**Verificação adversarial (Fable) pegou 1 furo bloqueante no $1** (juros inflava o teto → sobre-pagamento) + desconto negativo + TOCTOU — todos corrigidos e **re-verificados SÓLIDOS** numa 2ª passada.

**Reteste PLY-001 (2026-07-19, produção):**
- **DP1** — `bash scripts/deploy.sh` rodou o fluxo novo no servidor real → health-check HTTP passou (porta derivada do `.env`) → **`DEPLOY-OK` sem rollback** (E3: o mecanismo funciona ponta-a-ponta).
- **A2** — `POST /api/auth/login` com CNPJ inexistente → **`401 CREDENCIAIS_INVALIDAS`** genérico (não `EMPRESA_INVALIDA`). `/health` público → 200. ✅
- **$1/M2/F4/I1** — cobertos por build limpo + verificação adversarial E3 do revisor (não reteste destrutivo com dados reais/dinheiro).

**Adiados (com registro):** D7-cosmos (dedup de 21 CNPJs antes do unique), S1 (seed senha `123` em script de dev), DOC1 (extenso reais×dólar — falta campo moeda). F4 aceita 0/negativos (SEFAZ rejeita limpo) — cosmético não blindado.

**Novo residual (revisor, fora do escopo do gate — não corrigido):** `estornoBaixaPagar` checa `jaEst` sem lock → 2 estornos concorrentes da MESMA baixa creditam o caixa em dobro (mesma classe de TOCTOU do $1). Fix: `FOR UPDATE` na baixa ou índice único parcial em `estorno_de`. Segue o padrão do F3. Requer gate próprio.
