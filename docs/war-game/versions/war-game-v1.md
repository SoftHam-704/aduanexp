# WAR-GAME — AduanExp · corte de operação definitiva (01/08/2026)

> Plano executável gerado na Metade 1 (planejamento). O executor barato lê ESTE arquivo,
> **não replaneja**, executa **uma fase por vez** e para ao final de cada uma.
> Versão: `war-game-v1`. Nunca sobrescrever uma versão aprovada.
> Rodada anterior: `WAR-GAME-revisao-geral-2026-07-19.md` (D-01..D-07, fechada).

## Preâmbulo

Frase de controle: **"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Este plano assume que **cada fase pode falhar** — não há caminho feliz.

## Contexto

O AduanExp entra em operação definitiva em **01/08/2026**. Tenants `colorado` e `cosmos` são
empresas REAIS; `softhamdev` é o tenant de teste (zerado, cadastros e config preservados).
Esta rodada auditou o código à procura de falhas, regras mal feitas e relacionamentos errados
antes de virar a chave.

Método aplicado: `batedor` (Haiku — recon mecânico) + `arquiteto` (Opus — análise adversarial da
cadeia) → **`revisor` (Opus — refutação)** antes de consolidar. Nenhum achado entrou nesta lista
sem sobreviver à refutação.

## Objetivo

Chegar em 01/08 sem nenhuma falha capaz de (a) corromper a invariante
`comprado = exportado + vendido_interno + em_estoque`, ou (b) transmitir à SEFAZ um documento
fiscal divergente do que o operador conferiu.

## Público

Dono/operador (Colorado e Cosmos, uso real desde 01/08) · executor barato (subagente Sonnet,
sem contexto anterior, lê só este arquivo).

## Stack

Node + Express 4 + `pg` (SQL cru, sem ORM) + JWT + zod · React 19 + Vite + TS · Postgres
multi-tenant schema-per-tenant (cluster SaveInCloud compartilhado; primário gravável
`node254556-…:12998`, réplica read-only `node254557-…:13062`).

## Restrições

- **AduanExp NUNCA emite NF-e em produção** — só homologação (regra imutável do dono).
- Nada de retalhos e remendos (regra do dono). Correção que exige remendo → vira item de ledger.
- Deploy por `scripts/deploy.sh` (staging → backup → swap atômico → health-check com rollback).
  **Não toca `node_modules` do servidor** — dependência nova exige instalação à parte.
- Trabalho de banco → acionar o subagente `dba`.
- Toda afirmação carrega evidência (`arquivo:linha`). Sem evidência é hipótese → vai pro ledger.
- Aprovação humana obrigatória entre fases. Planejamento e execução nunca no mesmo passo.

## Caminho crítico

`D-01 (A-02, valor fiscal correto)` → `D-02 (A-01, estado terminal do processo)` →
`D-03 (A-04, unicidade da numeração)`. Estas três, nesta ordem, são o mínimo para operar.

---

## Achados verificados (pós-refutação)

| ID | Sev | Veredito | Título | Evidência |
|---|---|---|---|---|
| A-02 | 🔴 | CONFIRMADO (*pior que o relatado*) | Total transmitido à SEFAZ ≠ total conferido pelo operador | `processos.controller.ts:419-425` vs `nfe-export-payload.ts:109-111,188`; espelho `:850-858` |
| A-01 | 🔴 | CONFIRMADO | Item desvinculável/editável DEPOIS da NF-e autorizada → saldo volta ao estoque | `processos.controller.ts:1047-1057`; FK `ON DELETE CASCADE` em `cria_tenant_colorado.sql:2962` |
| A-04 | 🟠 | CONFIRMADO | `processos.numero` (= nº da NF-e) por `MAX+1` sem lock e **sem UNIQUE** | `processos.controller.ts:330-331`; ausência confirmada nos 30 `db/*.sql` |
| A-05 | 🟠 | CONFIRMADO | `updateConsumo` valida saldo sem `FOR UPDATE` → saldo negativo possível | `processos.controller.ts:978-985` vs `:443` |
| A-08 | 🟠 | CONFIRMADO (mitigado) | Templates de tenant sem as correções de 19/07 | `cria_tenant_colorado.sql:2121,2513,1845,1165-1166`; `fix_revisao_2026-07-19.sql` (só F1) |
| A-07 | 🟡 | PARCIAL | `itens_processo.peso_liquido` nunca gravado → DU-E devolve **500 opaco** | `processos.controller.ts:455-457`; `due-xml-builder.ts:165`; mitigado por `DuePage.tsx:348` |
| A-06 | 🟡 | PARCIAL | Venda Local não existe no backend (decisão de escopo, não defeito) | 0 ocorrências em `backend/src`; `App.tsx:74` intercepta com `ModulePlaceholder` |
| A-03 | ❌ | **REFUTADO** | ~~Duplo clique duplica baixa~~ | `ProcessosHubPage.tsx:171,213` (`setSv` antes do await + `disabled`); `FOR UPDATE` em `:443` **antes** da leitura do saldo |

Achados A-09..A-20 (MÉDIO/BAIXO) permanecem no relatório do arquiteto e **não** foram submetidos
à refutação — tratá-los como hipóteses até verificação. Ver ledger `B-05`.

---

## Fases

### Fase 0 — D-01 · A-02: o valor fiscal correto

- **Objetivo:** garantir que o valor transmitido à SEFAZ seja o mesmo que o operador conferiu e o
  mesmo que MIC/CRT/Fatura declaram.
- **O que será feito:** (1) assert que **aborta a emissão** com 409 se
  `|payload.vNF − processos.total_nota| > 0,01`; (2) unificar a fórmula — payload passa a levar
  `vDesc = valor_desconto` e `vOutro = outras_despesas`, e `recomputeProcessoTotais` passa a somar
  o frete de `processo_volumes`; (3) corrigir o espelho para exibir o mesmo `vNF` do payload.
- **O que NÃO será feito:** mexer em NF-e já emitida (regra 4 do CLAUDE.md — snapshot fiscal é
  imutável); alterar CFOP/CST; qualquer coisa ligada à reforma tributária (frente separada).
- **Suposição otimista:** os três pontos são aritmética localizada; nenhum consumidor a jusante
  depende da fórmula velha.
- **Suposição pessimista:** processos já gravados têm `total_nota` calculado pela fórmula velha —
  mudar o recompute muda números históricos e o BI.
- **Ação:** alterar payload + recompute + espelho e transmitir uma 7501 de teste no `softhamdev`
  com desconto ≠ 0, outras despesas ≠ 0 e frete ≠ 0.
- **Reação:** os totais do BI/dashboard mudam para processos antigos; ou a SEFAZ rejeita o novo
  payload por regra de soma (`vNF` deve fechar com os grupos).
- **Contra-ação:** se o histórico mudar, **não** reprocessar em massa — registrar no ledger e
  decidir com o dono (processo já emitido tem NF-e como fonte de verdade, não o `total_nota`).
- **Modos de falha prováveis:** rejeição da SEFAZ por soma inconsistente; frete somado em dobro
  (se já estivesse embutido em algum lugar); assert disparando em todo processo legado.
- **Como detectar:** emitir no `softhamdev` com os três campos preenchidos e conferir
  `payload.vNF == total_nota == valor do espelho == soma do MIC/Fatura`.
- **Como recuperar:** `scripts/deploy.sh` tem rollback automático; reverter e voltar ao plano.
- **Critérios de saída:** uma NF-e de teste autorizada em homologação com desconto, outras
  despesas e frete todos ≠ 0, e os quatro valores idênticos.
- **Critérios de aborto:** se a SEFAZ rejeitar por estrutura do grupo de totais → parar e
  consultar a skill `nfe-routines` antes de improvisar.
- **Orçamento de tentativas:** 3 emissões de teste. Na 4ª, parar e reportar.
- **Despacho:**
  ```yaml
  o_que: assert de divergência + unificação da fórmula de totais + espelho
  pior_passo: mudar recomputeProcessoTotais (afeta histórico, BI, MIC, CRT, fatura)
  modelo: sonnet
  esforco: high
  risco: valor fiscal errado transmitido à SEFAZ em uso normal, sem rejeição que avise
  ```

### Fase 1 — D-02 · A-01: estado terminal do processo

- **Objetivo:** uma vez existindo NF-e AUTORIZADA (ou PROCESSANDO) do processo, o consumo de
  estoque não pode mais ser alterado.
- **O que será feito:** guarda única (`SELECT 1 FROM nfes_saida WHERE processo_id=$1 AND status IN
  ('AUTORIZADA','PROCESSANDO')`) aplicada em `desvincularItem`, `vincularItens`,
  `importarXmlNoProcesso`, `updateConsumo` e `updateItemProcesso`, devolvendo **409** com mensagem
  de negócio. Frontend: desabilitar 🗑 e edição quando o processo estiver travado.
- **O que NÃO será feito:** rota de estorno/cancelamento fiscal (fase futura); alterar o CASCADE
  do DDL sem passar pelo `dba`.
- **Suposição otimista:** a guarda é uma função compartilhada; cinco chamadas.
- **Suposição pessimista:** existe fluxo legítimo hoje de corrigir item após emissão (ex.: NF-e
  rejeitada e reemitida) que a guarda quebraria.
- **Ação:** aplicar a guarda e rodar o fluxo completo no `softhamdev`.
- **Reação:** operador trava numa correção legítima pós-rejeição.
- **Contra-ação:** a guarda considera **apenas** AUTORIZADA/PROCESSANDO — NF-e REJEITADA/
  CANCELADA não trava. Confirmar os valores reais de `nfes_saida.status` antes de codar.
- **Modos de falha prováveis:** nome/domínio do status divergente do assumido → guarda que nunca
  dispara (falso negativo, pior caso) ou que sempre dispara.
- **Como detectar:** teste com processo em cada estado; a guarda tem que travar só nos dois.
- **Como recuperar:** rollback do deploy.
- **Critérios de saída:** com NF-e autorizada, os 5 endpoints devolvem 409 e o 🗑 está desabilitado;
  com NF-e rejeitada, tudo continua editável.
- **Critérios de aborto:** se `nfes_saida.status` não tiver domínio fechado → parar, registrar no
  ledger e perguntar.
- **Orçamento de tentativas:** 2.
- **Despacho:**
  ```yaml
  o_que: guarda de estado terminal em 5 endpoints + trava no frontend
  pior_passo: descobrir o domínio real de nfes_saida.status
  modelo: sonnet
  esforco: medium
  risco: mercadoria com NF-e autorizada voltando ao estoque e sendo exportada duas vezes
  ```

### Fase 2 — D-03 · A-04: unicidade da numeração

- **Objetivo:** impedir dois processos com o mesmo `numero` (que é o nº da NF-e).
- **O que será feito:** `CREATE UNIQUE INDEX` em `processos (numero)` nos 3 tenants + nos
  templates; obter o próximo número com lock (ou sequence) em vez de `MAX+1` solto; traduzir
  `23505` em 409 com mensagem de negócio.
- **O que NÃO será feito:** decidir se a numeração migra para `numeracao_fiscal` (é A-18/ledger).
- **Suposição otimista:** não há duplicata pré-existente.
- **Suposição pessimista:** `colorado`/`cosmos` já têm `numero` repetido → o índice não cria.
- **Ação:** rodar o `SELECT numero, count(*) … HAVING count(*)>1` **antes** do DDL, por tenant.
- **Reação:** duplicata encontrada.
- **Contra-ação:** parar. Dedup é decisão do dono (qual processo mantém o número) — vira item de
  ledger, igual ao D7-cosmos dos CNPJs.
- **Modos de falha prováveis:** aplicar no tenant errado; escrever na réplica.
- **Como detectar:** `SELECT pg_is_in_recovery()` = false antes de qualquer DDL.
- **Como recuperar:** `DROP INDEX` (índice é reversível).
- **Critérios de saída:** índice presente nos 3 tenants + nos templates; teste de criação
  concorrente devolve 409 legível.
- **Critérios de aborto:** duplicata existente → parar imediatamente.
- **Orçamento de tentativas:** 1 por tenant.
- **Despacho:**
  ```yaml
  o_que: unique index em processos(numero) + próximo número com lock + 23505 -> 409
  pior_passo: rodar DDL em tenant real (colorado/cosmos) ou na réplica
  modelo: sonnet
  esforco: medium
  risco: numeração fiscal duplicada descoberta no balcão da aduana
  ```

### Fase 3 — pós-corte (não bloqueia 01/08)

`A-05` (lock em `updateConsumo` + avaliar trigger de não-negatividade) · `A-07` (peso na lista
`faltas` de `montarXmlInput` → **422** em vez de 500; e propagar `peso_liquido` na vinculação) ·
`A-08` (regravar `fix_revisao_2026-07-19.sql` completo e consolidar nos templates).
Cada um vira sua própria fase, com o mesmo rito.

---

## Tabela mestra de riscos

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-01 | Correção da Fase 0 muda `total_nota` de processos históricos (BI/MIC/fatura) | Alta | Médio | Comparar totais antes/depois no `softhamdev` | Não reprocessar em massa; congelar histórico | Se número de processo emitido mudar | Dono |
| R-02 | Guarda da Fase 1 trava correção legítima pós-rejeição da SEFAZ | Média | Alto | Teste por estado de `nfes_saida` | Restringir a guarda a AUTORIZADA/PROCESSANDO | Se o domínio de status for aberto | Dono |
| R-03 | `processos.numero` já duplicado em tenant real impede o índice | Média | Médio | `HAVING count(*)>1` antes do DDL | Dedup manual com o dono | Ao primeiro registro duplicado | Dono |
| R-04 | DDL aplicado na réplica read-only ou no tenant errado | Baixa | Crítico | `pg_is_in_recovery()`, `current_schema` | `DROP INDEX` | Sempre, antes do DDL | Executor (checagem obrigatória) |
| R-05 | Deploy derruba a aplicação no dia do corte | Baixa | Alto | Health-check do `deploy.sh` | Rollback automático (já evitou queda 2×) | Se o rollback também falhar | Dono |
| R-06 | Reforma tributária (NT 2025.002) exige grupo IBS/CBS e a emissão passa a rejeitar (1115) | **Alta** | Crítico | Emitir 7501 de teste em homologação e ler `cStat` | Frente separada — não misturar com este war game | Se a emissão de teste rejeitar | Dono + contador |
| R-07 | Venda Local ausente → saldo não-exportado nunca baixa; sob LC 214/2025 vira tributo exigível | Alta | Alto | Reconciliação não fecha no 1º mês | Registrar baixa fora do sistema | — | Dono + contador |

## Unknown unknowns

- **Known knowns:** os 8 achados verificados acima; a cadeia de domínio; o rito de deploy.
- **Known unknowns:** os índices do war game de 19/07 estão mesmo nos 3 tenants? (ledger `B-01`);
  a NT vigente aceita `nRE` alfanumérico de DU-E? (`B-02`); `processos.status` tem semântica
  pretendida? (`B-03`); a Colorado cumpre os requisitos do art. 82 da LC 214/2025? (`B-04`).
- **Unknown knowns:** o dono sabe de cor a operação real (3 MICs + 1 CRT no último embarque) —
  esse conhecimento não está escrito em lugar nenhum e é o gabarito do UAT.
- **Unknown unknowns:** os achados A-09..A-20 nunca passaram por refutação; e os módulos
  `financeiro`, `livro-caixa`, `config`, `cadastros`, `email`, `fiscal` **não foram auditados**
  nesta rodada.

## Critérios de saída globais

Fases 0, 1 e 2 concluídas e verificadas no `softhamdev`, com um processo completo montado à mão
(entrada → processo → NF-e 7501 → MIC/CRT) batendo com a operação real da Colorado.

## Critérios de aborto globais

Qualquer sinal de escrita em tenant real não autorizada, escrita na réplica, ou emissão apontando
para ambiente de produção → parar tudo imediatamente e voltar ao estrategista.

## Instruções pro executor (frio, sem contexto anterior)

Leia este arquivo completo. Não replaneje. Execute só a fase autorizada. Se travar, consulte a
tabela de riscos e o `ledger.md` ANTES de improvisar. Pare ao final da fase com relatório curto.

## Comandos

- **Iniciar:** "Leia o WAR-GAME-pre-golive-2026-07-29.md completo. Não replaneje. Execute somente
  a Fase 0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de
  improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a próxima fase aprovada. Não pule critérios de saída. Não
  altere decisões arquiteturais sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte o WAR-GAME, a tabela de riscos e o ledger.
  Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos
  continuar / abortar / voltar ao estrategista."

## Próxima ação recomendada (HUMANA, antes de executar)

Aprovar **D-01, D-02 e D-03** no ledger. Nenhuma linha de código antes disso.
Em paralelo (não bloqueia): levar `B-02` e `B-04` ao contador dos dois exportadores.
