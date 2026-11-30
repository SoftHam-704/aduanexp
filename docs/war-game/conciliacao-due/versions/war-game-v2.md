# WAR-GAME — Conciliação da DU-E com o Portal Único (AduanExp) — war-game-v2

> Plano do arquiteto (metade 1). A v1 foi **reprovada** pelo revisor e está em `versions/war-game-v1.md`. Esta v2 substitui a v1 como versão de trabalho. Não sobrescreva: a próxima revisão vira `war-game-v3`.
>
> O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao fim de cada uma.
>
> **Não execute ainda. Primeiro simule como este projeto pode falhar.**

## 0. Resumo executivo

### Fatos
Fonte: `docs/war-game/conciliacao-due/outputs/scan_state_2026-11-30.json` (fora do git). O scan fez 62 chamadas, sem nenhum erro de limite.
- **30 DU-E de PRODUÇÃO** da Colorado no Portal, todas `AVERBADA_SEM_DIVERGENCIA`.
- Elas cobrem **370 das 371** NF-e 7501 que estavam sem DU-E no sistema. Em todas, `so_no_portal = 0`.
- Só a NF-e 17707 não tem DU-E no Portal (emitida em 26/11, sem fatura).

Já adotadas à mão hoje, e **fora** das 30 do scan:
- fatura 87 → 26BR0021706210 (13 NF-e);
- fatura 88 → 26BR0021994925 (11 NF-e).

**Lote do backfill = 30 DU-E.** No Portal são 32 ao todo (30 + 2).

### Validação × produção: o que a v1 confundia
- Os processos 17685–17694 têm, localmente, a DU-E de **validação** 26BR0000032954 (ACD_EM_PROCESSAMENTO, viva, 10 NF-e). A DU-E de **produção** deles é a 26BR0021194171, que está no lote.
- Os processos 17418–17421 têm, localmente, a DU-E de **validação** 26BR0000033144 (REGISTRADA, 4 NF-e). A de **produção** é a 26BR0015509417, que está no lote.
- Nos 14 processos, `numero_due` está NULL.

### O que o backfill NÃO muda
- O prazo do fim específico. A CTE de saldo/prazo lê NF-e AUTORIZADA (`processos.controller.ts:255-276`).
- O KPI "exportados" do Hub principal: `kpis.exportados = esteira.nfe_ok` (`:483`).

### O que o backfill MUDA
| Onde | Referência |
|---|---|
| Filtro "só em andamento" dos memorandos | `processos.controller.ts:59-64` |
| "Saúde" do BI | `:528-534` |
| Checklist do processo | `:685` |
| `due_ref` da lista | `:577` |
| Espelho | `:2381` |
| Memorando de Exportação | `:2426-2458` |
| Carta | `:2514-2546` |
| **Últimas Atualizações do Hub principal** ("Exportado / Em andamento") | `HubPage.tsx:619,628` |
| MIC: campo 36 | `mic.controller.ts:566-575` |
| MIC: **sugestão** | `mic.controller.ts:173-262`, `:204`, `:262` |
| CRT: "Documentos anexos" | `crt.controller.ts:292-302` |
| CRT: **sugestão** | `crt.controller.ts:164-180`, `:197` |

### Recomendação central
1. **Separar CONSULTAR de ADOTAR.** Consultar não grava nada de domínio. Adotar grava.
2. **Adoção enxuta, sem `createDue`.** O `createDue` barraria adoções legítimas:
   - país (`:492-493`);
   - itens (`:513-514`);
   - chave da nota de entrada (`:522-533`);
   - remessa (`:557-558`);
   - NCM (`:564-567`).
3. **Backfill supervisionado da Colorado** em modo **por número**: 1 chamada por DU-E, ≈ 30 chamadas.
4. Depois: avisos, rotina diária e os outros tenants.

**Nenhum bloqueio** (D-10).

## 1. Contexto (verificado no código)

### Caminhos que já existem para trazer o número
- **"Informar"** (`due-informar.ts:25-81`): espelha só com `producao === true` (`:34,:62`).
- **"Procurar no Portal"** (`due.controller.ts:1351-1424`):
  - parte de um rascunho;
  - grava com `origem: 'DESCOBERTA_NO_PORTAL'` (`:1409`);
  - lê o ambiente da **configuração** (`:1361-1362`).

### Espelho do número no processo
- `espelharNumeroDue` (`:1059-1065`) sobrescreve qualquer `numero_due` diferente.
- O CHECK de `processos.numero_due` aceita hífen: `^[0-9]{2}[A-Z]{2}[0-9]{9}-?[0-9]$` (`processos.controller.ts:766`).
- O número vindo do Portal chega sem hífen (`:1376`).
- `normalizarNumeroDue` está em `due-informar.ts:18-21`.

### Unicidade
- `due.viva` é coluna gerada (`db/due_por_crt_2026-11-24.sql:91-95`). RASCUNHO conta como viva.
- Os índices de vivacidade são **por ambiente** (`:240-242`).
- `unq_due_numero` é **global** (`db/due_fase3_tenant.sql:66`).
- `createDue` **não** pega advisory lock (`due.controller.ts:457-591`). Quem decide conflito são os índices.

### `aplicarConsultaDue`
- Recebe `TenantDB` e abre a própria transação (`:1227-1231`).
- O `PoolClient` não tem `.transaction` (`config/database.ts:128-131, 152-165`).
- Usada por `sincronizarDue` (`:1307`) e pelo `due.check` (`:323,325`).

### Retificação de DU-E adotada
- DU-E adotada tem `xml_enviado` NULL. Logo `transmitidaAqui` já é falso (`:990-992`; SQL `:945-948`), e `motivoNaoRetifica` bloqueia a retificação (`:1002`).

### Rotas
- A rota `router.post('/:id/consultar')` (`due.routes.ts:47`) capturaria `/conciliacao/consultar` se a nova rota fosse registrada depois dela.
- Precedente de registrar antes de `/:id`: `:25`.

### Cron existente (`backend/scripts/consultar-dues.ts`)
- Roda às 06:30 (`docs/manual/12-due.md:179`). **O agendador não está no repositório (B-04).**
- Teto `MAX_POR_PESSOA = 40` (`:39`). Bloqueio só em memória (`:40-41`).
- Averbadas ≤ 30 dias são reconsultadas 1× por semana (`:91-93`).

### Portal
- A trava de 60 s é por pessoa e mantida só em memória (`siscomex.client.ts:239-246`).
- `DUE_MOCK=1` responde `{due,ruc}` a qualquer GET (`:308-312`).

### Faturas
- `DELETE FROM faturas_agregadas` (`fatura.controller.ts:307`).

## 2. Objetivo
Toda NF-e 7501 autorizada cuja DU-E de produção existe no Portal com exatamente as mesmas NF-e:
- fica ligada a uma linha `due` de produção;
- tem `processos.numero_due` preenchido em todos os processos.

Exigências:
- idempotente;
- auditável;
- sem dupla DU-E viva;
- dentro do orçamento;
- **reversível de forma atômica**.

O que não pode ser adotado é reportado.

## 3. Público
- **Operador** (João, Amarildo, Rubens): botão e avisos.
- **Gerente**: Hub.
- **Executor barato**: sem contexto anterior.
- **Revisor**: auditoria adversarial de F3 e F4.

## 4. Stack
- Node + Express 4 + `pg` com SQL cru + zod.
- React 19 + Vite + axios.
- Schema por tenant.
- Portal Único com chave de acesso de pessoa física.
- `[INDEFINIDO]` agendador do servidor (B-04).

## 5. Restrições
- **Banco**
  - Escrita só no primário. Locks e leituras pré-escrita com `/*NO LOAD BALANCE*/` (padrão de `due.controller.ts:1501`).
  - Todo DDL passa pelo `dba`, é idempotente e usa `SET lock_timeout = '3s'`.
  - Ordem dos tenants: `softhamdev` → aquidaban → cosmos → colorado.
  - **Migration ANTES do deploy.**
- **Fiscal**
  - Snapshot fiscal intocável. `json_retorno` só é gravado com `COALESCE`.
  - **Número de validação nunca vai para `processos.numero_due`.** Ambiente fixo em `producao` no contexto; a adoção recusa qualquer outro.
- **Operação**
  - Nenhum bloqueio (D-10). Nenhuma FK nova pode impedir operação do usuário.
  - O segredo da chave nunca aparece em log nem em resposta.
  - Chamadas ao Portal só nas fases F4, F6 e F7, dentro do orçamento.

## 6. Caminho crítico
F0 → F1 → F2 → F3 → **F4 (backfill)**.

F5, F6 e F7 vêm depois. Cada fase pode parar sem piorar o sistema.

---

## Fases

### Fase 0 — Medição, baseline e fixação do lote (SÓ LEITURA, zero Portal)

**Objetivo.** Fixar o lote real e o "antes".

**O que será feito.** Tudo em transação com `SET default_transaction_read_only = on`.
1. Ler `docs/war-game/conciliacao-due/outputs/scan_state_2026-11-30.json`. Confirmar:
   - 30 números;
   - 370 chaves;
   - `so_no_portal = 0`;
   - 1 NF-e não encontrada.
2. **Cruzar o conjunto do scan com a tabela `due` local, por `numero` E `ambiente`, ANTES de fixar o lote.**
   - Nenhum dos 30 números pode existir localmente em qualquer ambiente (`unq_due_numero` é global).
   - 26BR0021706210 (13 NF-e) e 26BR0021994925 (11 NF-e) devem existir em `producao`, vivas, com `due_nfes` = 13 e 11 e espelho em todos os processos.
   - As validações 26BR0000032954 (10 NF-e) e 26BR0000033144 (4 NF-e) devem estar em `validacao`, com `numero_due` NULL nos 14 processos.
   - Número do scan que já exista localmente → sai do lote e vai para o relatório.
3. Para cada chave das 30 DU-E, verificar:
   - a NF-e é 7501 AUTORIZADA e é a última do processo (`SQL_NFES_BASE` `:250-253`);
   - o processo está ativo;
   - a NF-e está livre em `producao`;
   - não há rascunho de produção vivo segurando a NF-e;
   - comparar `numero_due` atual com o número do Portal **após `normalizarNumeroDue` nos dois lados**.
4. Baseline dos números que mudam:
   - `bi.saude`;
   - contagem do filtro "em andamento";
   - os 5 "Recentes" do Hub;
   - checklist DU-E.
5. Levantar com o humano o agendador e o fuso (B-04).

**O que NÃO será feito.** Escrita, chamada ao Portal, código.

**Suposições.**
- Otimista: 30/30 limpas.
- Pessimista: há conflito de número digitado, rascunho vivo ou NF-e reemitida.

**Ação → reação → contra-ação.**
- Aparece conflito → classificar (CONFLITO_NUMERO, RASCUNHO_VIVO, NFE_NAO_ATUAL, NUMERO_JA_LOCAL) e levar ao humano. Nunca corrigir.
- Números divergem do scan → aborto.

**Modos de falha.**
- Réplica atrasada → usar `/*NO LOAD BALANCE*/`.
- Comparar número com hífen e sem hífen → normalizar antes.

**Saída.** `outputs/fases/F0.md` contendo:
- a lista FIXA do lote (≤ 30 números) com as flags;
- o baseline;
- a conferência das faturas 87 e 88 e das 2 validações.

**Aborto.** Divergência maior que 2 NF-e entre scan e banco; qualquer número do scan já existente localmente sem explicação; qualquer necessidade de escrever.

**Orçamento.** 40k tokens · 0 Portal · ≤ 20 consultas SQL · 45 min · 2 tentativas.

**Despacho.**
```yaml
o_que: medição read-only e fixação do lote
pior_passo: cruzamento scan × due local com normalização
modelo: sonnet
esforco: medium
risco: baixo
```

---

### Fase 1 — Separar CONSULTAR (puro) de ADOTAR, e criar `aplicarConsultaDueTx` (sem mudança visível)

**O que será feito.**
1. Extrair de `procurarDueNoPortal` a função pura `consultarDuePorNota(ctx, chave, chamarPortal)`. Ela **não toca o banco**.
2. Extrair `adotarNoRascunho(c, dueId, consulta)` (bloco `:1397-1423`), recebendo o client da transação.
3. **`aplicarConsultaDueTx(c, dueId, json)`** passa a conter o corpo atual de `aplicarConsultaDue`, operando sobre o client recebido.
   - `aplicarConsultaDue(db, …)` fica como invólucro: `db.transaction(c => aplicarConsultaDueTx(c, …))`.
   - **Mudança PERMITIDA.** `sincronizarDue` (`:1307`) e `due.check` (`:323,325`) continuam chamando o invólucro e devem continuar verdes sem edição.
4. `procurarDueNoPortal` vira a composição das partes e passa a chamar `aplicarConsultaDueTx` **dentro** da transação da adoção. Isso fecha o achado A10.
   - A rota `/:id/procurar-no-portal` continua existindo.
   - Rótulo do botão: "Procurar e trazer do Portal" (D-16).
5. Testes:
   - 8a–8l verdes, sem mudar nenhuma asserção;
   - teste novo: `consultarDuePorNota` com um espião em `db.query` que falha diante de `INSERT|UPDATE|DELETE`.

**O que NÃO será feito.** Rotas novas, migration, mudança em `registrarDue`, `sincronizarDue` ou `informarRegistroDue`.

**Suposições.**
- Otimista: refatoração mecânica.
- Pessimista: algum teste depende de `aplicarConsultaDue` rodar fora da transação. Exemplo: o 500 enganoso do A10 é asserido.

**Ação → reação → contra-ação.**
- Teste existente pede mudança de asserção → aborto e volta ao arquiteto.

**Detectar.** `due.check`, `siscomex.client.check`, typecheck.

**Recuperar.** `git revert`.

**Saída.**
- Suítes verdes.
- Diff restrito a `due.controller.ts` e ao rótulo do botão.

**Aborto.** O diff toca `registrarDue` ou `sincronizarDue` (fora da troca pelo invólucro); alguma asserção muda.

**Orçamento.** 90k tokens · 0 Portal · 3 rodadas de teste · 2 h · 2 tentativas.

**Despacho.**
```yaml
o_que: refatoração transacional
pior_passo: mover aplicarConsultaDue para dentro da transação sem mudar a semântica
modelo: sonnet
esforco: high
risco: regressão no único caminho de adoção já usado em produção
```

---

### Fase 2 — Migration de auditoria (via `dba`)

**O que será feito.**

**1) Tabela `due_conciliacao` (por tenant).** Colunas:
- `id`;
- `criado_em`;
- `origem` (BOTAO | ROTINA | BACKFILL);
- `usuario`;
- `lote`;
- `modo` (POR_NOTA | POR_NUMERO);
- `nfe_saida_id` → FK para `nfes_saida`, **ON DELETE SET NULL**, indexada;
- `fatura_agregada_id` → FK, **ON DELETE SET NULL**, indexada. Sem isso, o `DELETE FROM faturas_agregadas` (`fatura.controller.ts:307`) falha com 23503, o que seria um bloqueio e contraria o D-10;
- `due_id` → FK, **ON DELETE SET NULL**, indexada (justificativa abaixo);
- `numero_portal`;
- `ambiente`, com CHECK = 'producao';
- `resultado`, com CHECK nos valores: ADOTADA, JA_ADOTADA, NAO_ENCONTRADA, DIVERGENTE, CANCELADA, VARIAS, CONFLITO_NUMERO, CONFLITO_INDICE, RASCUNHO_PARCIAL, NUMERO_JA_LOCAL, NAO_RECONHECIDA, ERRO_PORTAL, LIMITE, SEM_CREDENCIAL, REVERTIDA, PROPOSTA (ensaio);
- `tipo_adocao` (NOVA | RASCUNHO);
- `chaves_portal` jsonb;
- `chaves_locais` jsonb;
- `json_portal` jsonb;
- `consultado_em`;
- `adotada_em`;
- `numero_due_anterior` jsonb, no formato `{processo_id: {numero_due, atualizado_em}}`;
- `estado_anterior_due` jsonb (para adoção sobre rascunho);
- `pessoa_hash` (sha256 de `chaveDaCredencial`; nunca o Client-Id em claro);
- `bloqueado_ate` (só nas linhas LIMITE);
- `chamadas` int;
- `erro` text.

Índice parcial: `(pessoa_hash, bloqueado_ate) WHERE resultado = 'LIMITE'`.

**2) Coluna `config_due.conciliacao_modo`.**
- Valores: DESLIGADA | ENSAIO | AUTOMATICA. Default DESLIGADA.
- `ADD COLUMN IF NOT EXISTS`, com `SET lock_timeout = '3s'`. Motivos:
  - `config_due` é lida em toda requisição de DU-E;
  - a retificação segura uma transação durante a chamada ao Portal (`:1497-1505`).
- Falhou por lock → repetir fora do expediente.

**3) Ordem.** `softhamdev` → aquidaban → cosmos → colorado. Uma transação por tenant. Conferir "FK sem índice = 0".

**Por que `due_id` usa ON DELETE SET NULL.**
- RESTRICT impediria `deleteDue` de um rascunho com tentativa ligada. Seria bloqueio, contra o D-10.
- CASCADE apagaria a auditoria e o `numero_due_anterior`.
- SET NULL mantém a trilha. `numero_portal` continua identificando a DU-E.

**Reversão da migration.**
- `ALTER TABLE config_due DROP COLUMN conciliacao_modo` é permitido.
- **`DROP TABLE due_conciliacao` é PROIBIDO enquanto houver linha ADOTADA não revertida**, porque destrói o `numero_due_anterior`.
- Se for preciso dropar mesmo assim: exportar antes para `_bkp_due_conciliacao_<data>` e ter aprovação do dono.

**O que NÃO será feito.** Mexer em `due`, `due_nfes`, `due_eventos` ou nos triggers.

**Suposição pessimista.** Lock timeout em tenant real; tenant sem `config_due`.

**Ação → reação → contra-ação.**
- Lock timeout → repetir fora do expediente.
- Tenant sem `config_due` → parar e reportar. Não criar o singleton.

**Detectar.**
- A 2ª execução não muda nada.
- `pg_constraint` confirma `confdeltype = 'n'` (SET NULL) nas 3 FKs.
- O app tolera 42P01 e 42703.

**Saída.** 4 schemas verificados; arquivo `db/due_conciliacao_<data>.sql` com o script de reversão.

**Aborto.** Erro em tenant real que não seja lock timeout; qualquer alteração além de CREATE e `ADD COLUMN IF NOT EXISTS`.

**Orçamento.** 50k tokens · 0 Portal · 4 aplicações e 4 verificações · 1 h · 2 tentativas por tenant (só para lock timeout).

**Despacho.**
```yaml
o_que: DDL multi-tenant
pior_passo: ALTER em config_due sem segurar requisições
modelo: sonnet (dba)
esforco: high
risco: schema em 3 tenants de produção
```

---

### Fase 3 — Adoção enxuta + endpoints CONSULTAR/ADOTAR (softhamdev, Portal injetado)

**Serviço de consulta: `consultarConciliacao(db, entrada, chamarPortal, orcamento)`.**
- **Modo POR_NOTA**: entrada `{fatura_id | nfe_saida_id}`. Faz a cobertura com sementes: 1 chamada por nota + 1 chamada por DU-E achada (D-06).
- **Modo POR_NUMERO**: entrada `{numeros: string[]}`, usado no backfill. **1 chamada `numero-da-due` por DU-E.**
- Contexto: **`ambiente: 'producao'` literal** e `carregarChave(db,'producao')`. Nunca `ambienteCfg`. O `due_conciliacao.ambiente` vem do `ctx.ambiente`, e o CHECK barra qualquer outro valor.
- Antes de cada chamada, consulta se existe linha LIMITE com `bloqueado_ate > now()` para o `pessoa_hash` (D-21). Se existir → LIMITE, 0 chamadas.
- Grava só em `due_conciliacao`: resultado PROPOSTA (ou o motivo da recusa) e `json_portal`.

**Serviço de adoção: `adotarConciliacao(db, conciliacaoId, usuario)`.** Zero chamadas ao Portal. Uma transação no primário, nesta ordem:
1. Advisory lock da conciliação por tenant.
2. Recusa se `linha.ambiente ≠ 'producao'`.
3. Recusa se o DTO passou da validade (D-20).
4. Revalidação **somente local** (D-12, D-13):
   - comparar com `normalizarNumeroDue` dos dois lados;
   - rascunho de produção com o conjunto exato → `tipo_adocao = RASCUNHO`: guarda `estado_anterior_due` e chama `adotarNoRascunho`;
   - rascunho parcial → RASCUNHO_PARCIAL, não adota.
5. Adoção NOVA:
   - `INSERT due` com:
     - `status = 'REGISTRADA'`;
     - `numero`;
     - `ambiente = 'producao'`;
     - `ruc` do DTO (`json.ruc`, como em `:1404`);
     - `crt_id`: o único CRT comum a todas as NF-e, pela mesma regra de `:578-579`; senão NULL;
     - `moeda`: única entre os processos, pela regra `COALESCE(mo.codigo,'BRL')` de `:237`; senão NULL;
     - `declarante_cnpj` do emitente;
     - `json_retorno = {origem:'CONCILIACAO', lote, conciliacao_id, em}`;
     - `data_registro` do evento "Registro" (`:1398-1399`).
   - `INSERT due_nfes` com o conjunto do Portal.
6. Grava `numero_due_anterior`, depois chama `espelharNumeroDue`.
7. Chama `aplicarConsultaDueTx(c, …)` e insere o evento `ADOTADA_POR_CONCILIACAO` com origem SISTEMA.
8. Grava `adotada_em` (`clock_timestamp`).

**Tratamento do 23505 (achado ALTO 2).** Um 23505 **nunca** vira JA_ADOTADA automaticamente.
1. Faz ROLLBACK.
2. Relê no primário e procura `due(numero = N, ambiente = 'producao', viva)` com `due_nfes` **idêntico** ao conjunto do Portal.
3. Só nesse caso o resultado é JA_ADOTADA.
4. Em qualquer outro caso:
   - CONFLITO_INDICE (por exemplo `unq_due_numero` com N em outra DU-E, ou NF-e em outra DU-E viva);
   - ou RASCUNHO_PARCIAL.

**Rotas (D-16).**
- `POST /api/due/conciliacao/consultar`
- `POST /api/due/conciliacao/adotar {conciliacao_id}`
- **Registradas ANTES de qualquer rota `/:id`** em `due.routes.ts`, como `/config` em `:25`.
- Teste: o POST em `/conciliacao/consultar` chega ao handler da conciliação, não ao `consultarDue`.

**Retificação.** DU-E adotada já tem `transmitidaAqui` falso, porque `xml_enviado` é NULL (`:945-948, :990-992`).
- Não é obrigatório acrescentar a origem `CONCILIACAO` às listas.
- Se for acrescentada, vai nas duas: `transmitidaAqui` e `SQL_TRANSMITIDA_AQUI`.
- O teste "retificar adotada → 409" fica como guarda de regressão.

**Leitura na lista.** Fallback para o valor: soma de `json_consulta.itens[].valorDaMercadoriaNaCondicaoDeVenda` quando `due_itens` estiver vazio.

**Testes (`due-conciliacao.check.ts`).** Fixtures derivadas da DU-E real, sem dados pessoais.

| # | Cenário | Resultado esperado |
|---|---|---|
| 1 | Conjunto exato | Adota |
| 2 | Nota que não é nossa | DIVERGENTE |
| 3 | Várias DU-E | VARIAS |
| 4 | Cancelada | CANCELADA |
| 5 | Resposta 204 | NAO_ENCONTRADA |
| 6 | Formato inesperado | NAO_RECONHECIDA |
| 7 | `numero_due` "…-0" igual ao do Portal | **Sem** conflito |
| 8 | `numero_due` diferente | CONFLITO_NUMERO |
| 9 | Rascunho exato | Adota sobre o rascunho, com `estado_anterior_due` |
| 10 | Rascunho parcial | RASCUNHO_PARCIAL |
| 11 | Repetir a adoção | JA_ADOTADA, provada pela releitura |
| 12 | Corrida com `createDue` (que não pega lock) | CONFLITO_INDICE, **não** JA_ADOTADA |
| 13 | N já em DU-E de validação local | NUMERO_JA_LOCAL / CONFLITO_INDICE |
| 14 | Processos com DU-E de validação viva | Adota em produção; número de validação nunca espelhado |
| 15 | **`config_due.ambiente = 'validacao'`** | Consulta usa produção; linha gravada como producao; tentativa forçada de validação barrada pelo CHECK/recusa |
| 16 | `DUE_MOCK=1` | Recusa |
| 17 | Tenant sem chave | SEM_CREDENCIAL |
| 18 | LIMITE persistido | 0 chamadas |
| 19 | DTO vencido | Recusa |
| 20 | Rota | Sem colisão |
| 21 | Retificar adotada | 409 |

**Reversão (o script é escrito e testado aqui, no softhamdev).**
- `reverterLote(lote, numeros?)` roda em **UMA transação**:
  - advisory lock da conciliação;
  - `/*NO LOAD BALANCE*/`.
- Executar fora da janela dos crons, de 05:00 a 07:00. Como tudo é atômico, `sincronizarDue` não consegue re-espelhar no meio (`:1319-1322`).

Por linha ADOTADA do lote:
- **Adoção NOVA**
  - Para cada processo de `numero_due_anterior` com `numero_due` = N (normalizado): restaurar `numero_due`. Restaurar `atualizado_em` **somente se** ele ainda for igual a `adotada_em` (ninguém editou depois).
  - Processo editado depois → não tocar; reportar.
  - `DELETE FROM due WHERE id = due_id AND json_retorno->>'conciliacao_id' = linha.id`. O cascade apaga `due_nfes` e `due_eventos`. O `due_conciliacao.due_id` vira NULL.
- **Adoção sobre RASCUNHO**
  - **Nunca apagar a linha `due`.**
  - `UPDATE due` voltando os campos de `estado_anterior_due`: `status = 'RASCUNHO'`, `numero` NULL, `ruc`, `json_retorno`, `json_consulta`, `situacao_siscomex`, `canal`, `data_registro`, `data_desembaraco`, `data_averbacao`, `ambiente`, `motivo_rejeicao`. O trigger repropaga `viva` e `ambiente`.
  - Apagar os `due_eventos` dessa DU-E com `criado_em ≥ adotada_em`.
  - Restaurar `numero_due` como no caso NOVA.
- Marcar a linha como REVERTIDA.
- Teste: a reversão devolve `processos.numero_due` exatamente ao estado anterior; o rascunho continua existindo.

**O que NÃO será feito.** Chamar o Portal real; mexer em `createDue`, `registrarDue`, `sincronizarDue`, `informarRegistroDue`; criar `due_itens`.

**Suposição pessimista.** A tela de detalhe ou o wizard quebram com 0 itens.

**Ação → reação → contra-ação.**
- Tela quebra → corrigir só a leitura. Proibido criar itens sintéticos.

**Saída.**
- As 21 suítes verdes.
- Ensaio na tela do softhamdev.
- Reversão testada nos dois tipos de adoção.

**Aborto.** Necessidade de chamar o Portal; diff em `registrarDue` ou `sincronizarDue` fora da F1; reversão não idempotente.

**Orçamento.** 170k tokens · 0 Portal · 6 rodadas de teste · 5 h · 2 tentativas.

**Despacho.**
```yaml
o_que: serviço fiscal transacional + rotas + reversão
pior_passo: classificar 23505 e reverter adoção sobre rascunho
modelo: sonnet
esforco: high
risco: número de DU-E errado em processo de produção
```

---

### Fase 4 — BACKFILL da Colorado (lote de até 30 DU-E, modo POR_NUMERO) — supervisionado (D-14)

**Pré-condições.**
- F0 a F3 concluídas.
- F3 reauditada pelo revisor.
- Migration aplicada **antes** do deploy.
- D-01, D-11 a D-17, D-20 e D-21 aprovados.
- Nenhuma NF-e em PROCESSANDO.
- Operadores avisados para não criar DU-E durante a janela.
- Fora de 05:00–07:00.

**Passos autorizados ANTES da frase de aprovação.** São exceções explícitas à instrução 3 do executor, porque não tocam `processos` nem `due`.
- **(P1) Backup.** `dba` cria `colorado._bkp_processos_numero_due_<data>` com `(id, numero, numero_due, chave_due, atualizado_em)`.
- **(P2) Ensaio POR_NUMERO** com os números fixados na F0:
  - 1 GET `numero-da-due` por DU-E, com 9 s de intervalo;
  - grava só `due_conciliacao` (PROPOSTA ou recusa, `lote = 'BF-COLORADO-1'`).
- **(P3) Relatório ao humano**, com uma linha por DU-E.

**PARADA OBRIGATÓRIA.** O humano precisa escrever: "Aprovo adoção do lote BF-COLORADO-1".

**Adoção.**
- `adotarConciliacao` por linha, 0 chamadas novas.
- DTO válido por até 24 h para situação AVERBADA_* (D-20). A revalidação é só local.
- Se passar de 24 h: refazer o P2 apenas dos números vencidos (cabe na folga do orçamento).
- Uma DU-E por transação.
- **Qualquer resultado diferente de ADOTADA ou JA_ADOTADA provada = aborto do lote** (as já adotadas ficam; são válidas e reversíveis).

**Verificação.**
- (a) Para cada DU-E:
  - `due_nfes` = NF-e do Portal;
  - `viva`;
  - `producao`;
  - `numero_due` normalizado = N em todos os processos;
  - `ruc`, `crt_id` e `moeda` preenchidos conforme a F3.
- (b) Sem DU-E de produção: de 371 para 1 (a 17707), mais os casos reportados.
- (c) Diff contra o baseline da F0:
  - `bi.saude` sobe;
  - filtro "em andamento" cai;
  - Recentes do Hub mudam para "Exportado";
  - **KPI principal inalterado**.
- (d) Os 14 processos das 2 DU-E de validação (26BR0000032954 / 26BR0000033144) ficam com o número de **produção** (26BR0021194171 / 26BR0015509417). As DU-E de validação continuam intactas, sem espelho.
- (e) Pré-visualização de 2 MIC e 1 CRT antigos mostra a DU-E.
- (f) `consultar-dues --ensaio`: averbadas ≤ 30 dias entram na fila semanal (`:91-93`); as demais não.

**Reversão.** Script atômico da F3, por lote ou por lista de números.

**Ação → reação → contra-ação.**
- PUCX-ER1001 → gravar LIMITE com `bloqueado_ate` e parar o lote. Retomar noutra janela, depois de `bloqueado_ate`.
- PLAT-ER2033 → esperar 70 s **uma** vez; repetiu → parar.
- CONFLITO, RASCUNHO_PARCIAL, NUMERO_JA_LOCAL ou 23505 não provado → aborto; nada novo é gravado.

**Saída.** `outputs/fases/F4.md` com:
- até 30 linhas;
- total de chamadas;
- verificação (a)–(f) verde;
- registro no `PLANO_DUE_E_DESPACHANTES.md`.

**Aborto.**
- Mais de 36 chamadas de consulta;
- mais de 3 DU-E não adotáveis;
- qualquer 23505 não provado como JA_ADOTADA;
- KPI principal alterado.

**Orçamento.** 70k tokens · **≤ 36 chamadas `numero-da-due`** (30 + 20% de folga para repetir um timeout ou um DTO vencido) · 1 janela ≤ 1 h · no máximo 2 janelas.

**Despacho.**
```yaml
o_que: lote fiscal em produção
pior_passo: parar no 1º sinal de limite ou conflito
modelo: sonnet
esforco: high
risco: DU-E errada em documento de fronteira
```

---

### Fase 5 — Avisos: pendência no Hub + aviso no MIC/CRT (somente leitura; publicar só após F4)

**O que será feito.**
1. No `dashboard` (`processos.controller.ts:172-237`), `sem_due` reúne:
   - processo ativo;
   - última NF-e 7501 AUTORIZADA autorizada há mais de N dias (D-02). **Verificar o nome da coluna de autorização em `nfes_saida`;**
   - `COALESCE(NULLIF(numero_due,''),NULLIF(chave_due,'')) IS NULL` (mesmo predicado de `:63` e `:532`).
   - Retorno: contagem + até 6 itens.
2. Em `HubPage.tsx`, uma linha dentro de "Ação agora", sem redesenhar.
3. `getMicPrint` (`mic.controller.ts:516`) e `getCrtPrint` (`crt.controller.ts:267`) devolvem `processos_sem_due: number[]`. No modo `enlastre-branco` a lista vem vazia.
4. Modais `MicPage.tsx:564-570` e `CrtPage.tsx:287-331` mostram uma faixa: "sai sem DU-E nos processos X, Y". **Imprimir continua habilitado.**

**Saída.**
- Prints das 3 telas.
- **Nenhum `disabled` NOVO ligado a DU-E no diff.** O `disabled={!d}` já existente em `CrtPage.tsx:331` e `MicPage.tsx:719` não conta.

**Aborto.** Mudança de layout existente; qualquer bloqueio.

**Orçamento.** 70k tokens · 0 Portal · 2 h · 2 tentativas.

**Despacho.**
```yaml
o_que: leitura + UI
pior_passo: predicado igual ao do Hub
modelo: sonnet
esforco: medium
risco: aviso falso (reversível)
```

---

### Fase 6 — Rotina diária (ENSAIO → AUTOMATICA)

**O que será feito.**
1. `backend/scripts/conciliar-dues.ts`, no molde do `consultar-dues.ts`:
   - modo POR_NOTA;
   - respeita `conciliacao_modo`;
   - `pg_try_advisory_lock` por tenant;
   - orçamento por pessoa (D-01);
   - **consulta a linha LIMITE persistida antes de cada pessoa**;
   - PUCX-ER1001 → grava LIMITE e marca a pessoa em todas as empresas dela;
   - PLAT-ER2033 → encerra a empresa;
   - recusa com `DUE_MOCK=1`.
2. Cadência: NF-e de 1 a 45 dias, sem DU-E de produção, com a última NAO_ENCONTRADA há mais de 24 h.
3. **Mudança mínima e PERMITIDA em `consultar-dues.ts`**, só de leitura:
   - no início, para cada empresa, lê as linhas LIMITE vigentes (`bloqueado_ate > now()`), tolerando 42P01;
   - preenche `pessoasBloqueadas` (`:41`).
4. Horário: 05:10 (D-03), pelo mesmo agendador do `consultar-dues` (B-04).

**Carga somada por pessoa por dia.**
- F6: ≤ 20 chamadas.
- `consultar-dues`: ≤ 40 chamadas. Depois da F4, as adotadas averbadas há ≤ 30 dias entram semanalmente a partir do 7º dia (`:91-93`) e competem pelo mesmo teto de 40.
- Teto diário: **≤ 60 chamadas**, em janelas de hora diferentes.

**Saída.**
- 7 execuções em ENSAIO conferidas pelo humano.
- Depois, reconfirmar D-04 e ligar AUTOMATICA.

**Aborto.** Proposta errada no ensaio; LIMITE em execução com ≤ 5 chamadas.

**Orçamento.** 90k tokens · ≤ 20 chamadas por dia × 7 · 3 h de código · 2 tentativas.

**Despacho.**
```yaml
o_que: cron com credencial pessoal
pior_passo: LIMITE entre processos
modelo: sonnet
esforco: high
risco: bloquear o João por 6–24 h
```

---

### Fase 7 — Cosmos e Aquidaban (quando houver chave de produção)
- Sequência: F0 → scan de leitura (POR_NOTA, ≤ 70 chamadas por janela) → F4 (POR_NUMERO) → F6.
- Sem chave: SEM_CREDENCIAL (D-07). Os alertas da F5 funcionam mesmo assim.
- **Despacho.**
  ```yaml
  modelo: sonnet
  esforco: high
  ```

---

## Cenários ação → reação → contra-ação

| # | Ação | Reação | Contra-ação |
|---|---|---|---|
| C1 | Adotar NF-e que um rascunho de produção segura | 23505 `unq_due_nfes_nfe_viva` | Conjunto exato → adota no rascunho. Parcial → RASCUNHO_PARCIAL. Na F4 é aborto. |
| C2 | `numero_due` digitado à mão | `espelharNumeroDue` sobrescreveria (`:1062`) | Normalizar; diferente → CONFLITO_NUMERO; igual com hífen → segue. |
| C3 | Processos 17685–17694 e 17418–17421 com DU-E de **validação** local (26BR0000032954 / 26BR0000033144) | Sem conflito: índices por ambiente; a validação nunca espelhou (`numero_due` NULL) | Adota as de **produção** 26BR0021194171 / 26BR0015509417. As de validação ficam como TESTE (D-15). |
| C4 | `createDue` concorrente (sem lock) no meio da adoção | 23505 | Releitura e prova; senão CONFLITO_INDICE. Nunca JA_ADOTADA às cegas. |
| C5 | DU-E retificada no Portal depois | O conjunto de NF-e fica desatualizado | D-19: detectar na rotina e só reportar. |
| C6 | DU-E cancelada depois | `sincronizarDue` des-espelha enquanto consulta (`:1321-1323`) | Botão Consultar. |
| C7 | NF-e cancelada depois | `due_nfes` continua viva | Reportar (B-10). |
| C8 | Fatura editada ou excluída | Adoção não depende da fatura; FK SET NULL não bloqueia | Nenhuma. |
| C9 | Reversão em 2 passos com o cron no meio | O cron re-espelharia | Reversão em 1 transação, fora de 05:00–07:00. |
| C10 | LIMITE às 05:10 e cron às 06:30 | Contadores em memória separados | Linha LIMITE persistida, lida pelos 2 scripts. |
| C11 | Restart no meio da adoção | Transação desfeita | Rerun; JA_ADOTADA só com prova. |

## Unknown unknowns
- **Known knowns:**
  - lote de 30, todas averbadas, `so_no_portal = 0`;
  - 87 e 88 já adotadas;
  - validação ≠ produção nos 14 processos;
  - prazo e KPI principal não dependem de `numero_due`.
- **Known unknowns:**
  - limite real por funcionalidade (B-01);
  - se o uso manual do João conta no mesmo limite (B-02);
  - agendador e fuso (B-04);
  - se o Portal lista DU-E cancelada na busca por nota (B-07);
  - se as telas aguentam `due_itens` vazio (B-08).
- **Unknown knowns:**
  - números do OEA que dependem disto (B-05);
  - memorandos já entregues sem DU-E (B-06).
- **Unknown unknowns:**
  - DU-E com NF-e do Delphi legado (ficaria DIVERGENTE para sempre);
  - mudança de formato da resposta do Portal;
  - DU-E com NF-e de dois tenants.

## Critérios de saída globais
- Colorado com ≤ 1 + reportados.
- Rotina em AUTOMATICA há 14 dias sem LIMITE.
- Avisos no ar.
- Consultar e adotar separados.
- Reversão testada.
- Revisor aprovou F3, F4 e F6.

## Critérios de aborto globais
Qualquer um destes leva a parar tudo e voltar ao arquiteto:
- DU-E espelhada em processo cuja NF-e não está nela;
- número de validação em `processos.numero_due`;
- bloqueio de 6 h ou mais do titular;
- reversão não atômica;
- necessidade de alterar `registrarDue`, `sincronizarDue` (além do invólucro da F1) ou os triggers.

## Instruções pro executor (frio)
1. Leia `CLAUDE.md`, este arquivo, `ledger.md` e `RISCOS.md`.
2. Execute **só** a fase autorizada.
3. **Escrita em tenant real** só é permitida:
   - na F2;
   - na F4, passos P1 e P2 (backup e `due_conciliacao`) e, depois da frase de aprovação, a adoção;
   - na F6, no modo autorizado;
   - no script de reversão, sob ordem expressa.
4. Portal só na F4, F6 e F7.
5. Banco sempre via `dba`.
6. Se travar, leia `RISCOS.md`.
7. No fim da fase: relatório em `outputs/fases/Fn.md`, ledger atualizado, e **PARE**.

## Comandos
- **Iniciar:** "Leia o WAR-GAME.md (v2) completo. Não replaneje. Execute somente a Fase 0. Não avance sem autorização. Se encontrar falha, consulte RISCOS.md antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a Fase N aprovada. Não pule critérios de saída. Não altere D-* sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte WAR-GAME.md, RISCOS.md e ledger.md. Diga qual risco ocorreu, o sinal, a contra-ação, e se continuamos, abortamos ou voltamos ao estrategista."
- **Rollback:** "Execute `reverterLote('BF-COLORADO-1', [<números>])` numa única transação, fora de 05:00–07:00. Mostre o antes e depois de `processos.numero_due` e de `due`. Pare."

## Comandos de auditoria (revisor)
- **Plano v2:** "Reaudite a v2 contra os 14 achados da v1. Procure caminho em que: número de DU-E chega a processo cuja NF-e não está nela; número de validação chega a `numero_due`; 23505 vira sucesso sem prova; a reversão deixa estado intermediário; uma FK nova bloqueia o usuário. Cite arquivo:linha."
- **F3:** "Tente refutar `adotarConciliacao` e `reverterLote`: corrida com `createDue`, rascunho exato e parcial, hífen, config em validação, DTO vencido, rota `/conciliacao/consultar` × `/:id/consultar`, `DUE_MOCK`, LIMITE persistido."
- **F4:** "Com F0/F4 e o banco em leitura, prove: (a) cada `numero_due` do lote corresponde a uma DU-E do Portal que contém a NF-e; (b) as DU-E de validação 26BR0000032954 e 26BR0000033144 continuam intactas e nunca espelhadas; (c) `reverterLote` devolve `numero_due` ao `_bkp` e mantém `atualizado_em` onde não houve edição posterior."
- **F6:** "Simule LIMITE às 05:10 e prove que o `consultar-dues` das 06:30 não chama a mesma pessoa."

## Próxima ação recomendada (HUMANA)
1. Responder B-01, B-02 e B-04.
2. Aprovar D-11, D-12, D-13, D-14, D-20 e D-21.
3. Pedir ao revisor a reauditoria da v2.

Só então liberar a Fase 0.
