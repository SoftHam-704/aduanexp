# WAR-GAME — Conciliação da DU-E com o Portal Único (AduanExp) — war-game-v1

> Plano gerado pelo arquiteto (metade 1). O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para no fim de cada uma. Nunca sobrescreva uma versão aprovada: salve `war-game-v2.md` etc.
> **Não execute ainda. Primeiro simule como este projeto pode falhar.**

## 0. Resumo executivo
- **O problema é grande.** Varredura de leitura de 30/11 (62 chamadas, nenhum erro de limite): no Portal existem **30 DU-E de produção da Colorado, todas AVERBADA_SEM_DIVERGENCIA**, que cobrem **370 das 371** NF-e 7501 sem DU-E no sistema, com `so_no_portal = 0` em todas. Fora as faturas 87 e 88, já adotadas à mão hoje, **faltam 28 DU-E**. Só a NF-e 17707 (26/11, sem fatura) não tem DU-E no Portal.
- **Correção de uma premissa do pedido.** O backfill **não** muda o prazo do fim específico nem o KPI "exportados" do Hub principal. Os dois leem NF-e AUTORIZADA, não DU-E:
  - CTE de saldo/prazo: `processos.controller.ts:255-276`.
  - `kpis.exportados = esteira.nfe_ok`: `processos.controller.ts:483`.
  - Fora dos módulos due/mic/crt/processos nenhum arquivo lê `numero_due` (grep).

  **O que muda:**
  - o filtro "só em andamento" dos memorandos (`:59-64`);
  - a "saúde" do BI (`:528-534`);
  - o checklist do processo (`:685`);
  - `due_ref` da lista (`:577`);
  - o campo 36 do MIC (`mic.controller.ts:566-575`) e "Documentos anexos" do CRT (`crt.controller.ts:292-302`);
  - o espelho (`:2381`), o **Memorando de Exportação** (`:2426-2458`) e a carta (`:2514-2546`).
- **Recomendação central.**
  1. Separar **CONSULTAR** (só leitura, nunca grava domínio) de **ADOTAR** (grava).
  2. Adotar por uma **adoção enxuta**, sem `createDue`, porque `createDue` existe para *montar* uma DU-E nossa e barra adoções legítimas: nota sem chave `:522-533`, sem país `:492-493`, sem itens `:513-514`, sem remessa `:557-558`, NCM divergente `:564-567`.
  3. Fazer primeiro o **backfill supervisionado da Colorado** (≈ 28–35 chamadas).
  4. Depois a **rotina diária**, os **avisos** (Hub, MIC, CRT) e a extensão a cosmos/aquidaban quando houver chave.
- **Nenhum bloqueio.** O item 3 foi descartado pelo dono.

## 1. Contexto
- A DU-E é registrada no Portal por uma **pessoa** (João / titular da chave), fora do AduanExp.
- O número volta por "Informar" ou "Procurar no Portal".
  - "Informar" (`due-informar.ts:25-81`) só espelha se `producao === true` (`:34,:62`).
  - "Procurar" (`due.controller.ts:1351-1424`) parte de um rascunho e **grava** (UPDATE `:1403-1414`, `espelharNumeroDue` `:1413`).
- `espelharNumeroDue` (`:1059-1065`) sobrescreve `processos.numero_due` sempre que ele for **diferente**, inclusive um número digitado à mão.
- Unicidade:
  - `due.viva` é coluna gerada: morto = REJEITADA/ERRO/CANCELADA_* (`db/due_por_crt_2026-11-24.sql:91-95`). **RASCUNHO conta como viva.**
  - Índices únicos parciais **por ambiente** (`:240-242`).
  - `unq_due_numero` é **global** (`db/due_fase3_tenant.sql:66`).
- Já existe um cron de acompanhamento, `backend/scripts/consultar-dues.ts`:
  - teto `MAX_POR_PESSOA = 40` (`:39`), bloqueio por pessoa no PUCX-ER1001 (`:74,:126`);
  - consulta só DU-E com número, até 120 dias, e averbadas por 30 dias, 1×/semana (`:82-96`);
  - roda "toda manhã às 06:30" (`docs/manual/12-due.md:179`). **Como é agendado no servidor não está no repositório (hipótese: crontab).**
- Sessão e trava de 60 s são por pessoa (`siscomex.client.ts:185-187, 239-246`).
- `DUE_MOCK=1` devolve `{due,ruc}` em **qualquer** GET (`siscomex.client.ts:308-312`).

## 2. Objetivo
Toda NF-e 7501 autorizada cuja DU-E de produção exista no Portal com exatamente as mesmas NF-e:
- fica ligada a uma linha `due` de produção;
- e tem `processos.numero_due` preenchido em todos os processos.

Além disso:
- a ligação é idempotente, auditável e sem dupla DU-E viva;
- gasta no máximo o orçamento aprovado de chamadas;
- o que não puder ser adotado é **reportado**, nunca adotado.

## 3. Público
- **Operador** (João, Amarildo/Rubens): botão e avisos.
- **Gerente**: Hub.
- **Executor barato**: sem contexto, segue este plano.
- **Revisor**: auditoria adversarial.

## 4. Stack
Node + Express 4 + `pg` SQL cru + zod; React 19/Vite/axios. Multi-tenant schema-per-tenant. Portal Único com chave de acesso PF.
- `[INDEFINIDO]` o mecanismo de agendamento no servidor (ver B-04).

## 5. Restrições
- Escrita só no primário. Locks sempre com `/*NO LOAD BALANCE*/` (padrão em `due.controller.ts:1501`).
- DDL só pelo subagente `dba`, idempotente; ordem `softhamdev` → aquidaban/cosmos → colorado.
- **Migration ANTES do deploy** (lição crítica do CCT, `PLANO_DUE_E_DESPACHANTES.md:122`).
- Snapshot fiscal intocável: `xml_enviado`/`json_retorno` nunca reescritos (`due.controller.ts:19`). A adoção grava `json_retorno` só via `COALESCE`.
- Número de **validação nunca** é espelhado em processo (`due-informar.ts:9-12`, `due.controller.ts:1191-1203, 1313-1324`).
- **Nenhum bloqueio** de digitação, salvamento, impressão ou emissão (D-10).
- O segredo da chave nunca aparece em log nem em resposta (`due-credencial.ts:9-14`).
- Sem chamada ao Portal fora das fases que a autorizam explicitamente.

## 6. Caminho crítico
F0 (medir) → F1 (separar consultar/adotar) → F2 (migration) → F3 (adoção enxuta + endpoints) → **F4 (backfill Colorado)**.

F5 (avisos), F6 (rotina) e F7 (outros tenants) agregam valor depois. Cada fase pode parar sem deixar o sistema pior.

---

## Fases

### Fase 0 — Medição, baseline e verificação das adoções de hoje (SÓ LEITURA, zero Portal)
- **Objetivo:** congelar o "antes" e confirmar que as faturas 87 e 88 ficaram corretas.
- **O que será feito** (transação `SET default_transaction_read_only = on`, como no `scan.cjs`):
  1. Ler, sem alterar, `scan_state.json`: as 30 DU-E, as chaves por DU-E e a NF-e 17707.
  2. Por tenant (colorado, cosmos, aquidaban), contar:
     - NF-e 7501 AUTORIZADA sem `due_nfes` viva de produção;
     - processos com NF-e autorizada e `numero_due`/`chave_due` vazios;
     - processos com `numero_due` preenchido **e** fora de DU-E viva de produção (digitados à mão);
     - DU-E de validação e os processos delas;
     - RASCUNHOs de produção vivos (eles seguram NF-e).
  3. Para as 28 DU-E pendentes, cruzar as chaves do scan com a base local:
     - NF-e ainda AUTORIZADA e ainda a última do processo (regra `SQL_NFES_BASE` `due.controller.ts:250-253`);
     - processo ativo;
     - `numero_due` atual diferente do número do Portal (normalizado).
  4. Conferir as DU-E das faturas 87 e 88: `ambiente='producao'`, viva, `due_nfes` = 11 e 13, espelho em todos os processos, `json_retorno.origem`.
  5. Baseline dos números que vão mudar: `bi.saude` (`:528-534`), contagem do filtro "em andamento" (`:59-64`), checklist DU-E.
  6. Descobrir como `consultar-dues` é agendado e em que fuso (perguntar ao humano se não houver acesso; não adivinhar).
  7. Verificar se `processos.numero_due` tem CHECK e qual é o formato.
- **O que NÃO será feito:** nenhuma escrita, nenhuma chamada ao Portal, nenhum código.
- **Suposição otimista:** as 28 DU-E estão "limpas": nenhuma NF-e reemitida, nenhum `numero_due` conflitante, nenhum rascunho vivo.
- **Suposição pessimista:** alguns processos têm `numero_due` digitado com outro número (caso 17703 da fatura 87); há rascunho de produção vivo segurando NF-e; alguma NF-e foi reemitida e a do Portal não é a última AUTORIZADA.
- **Ação → reação → contra-ação:**
  - A consulta acha conflitos → classificá-los em CONFLITO_NUMERO / RASCUNHO_VIVO / NFE_NAO_ATUAL e levar ao humano (D-13). Não "corrigir".
  - Sem acesso ao agendador → registrar B-04 e seguir; não bloqueia F1–F4.
- **Modos de falha:** a consulta vai para a réplica com atraso (usar `/*NO LOAD BALANCE*/`); confundir `numero_due` com hífen e sem hífen como conflito (normalizar antes de comparar).
- **Detectar:** totais batem com o scan (370 cobertas, 1 sem DU-E).
- **Recuperar:** refazer a consulta; não há estado a desfazer.
- **Saída:** relatório `outputs/fases/F0.md` com a tabela das 28 DU-E (numero, nº de NF-e, processos, flags de conflito) e o baseline.
- **Aborto:** divergência maior que 2 NF-e entre o scan e o banco, ou qualquer necessidade de escrever.
- **Orçamento:** 40k tokens · 0 chamadas ao Portal · ≤ 15 consultas SQL · 45 min · 2 tentativas.
- **Despacho:** `{o_que: medição read-only, pior_passo: normalizar e cruzar números de DU-E sem falso conflito, modelo: sonnet, esforco: medium, risco: baixo (só leitura)}`

### Fase 1 — Separar CONSULTAR (puro) de ADOTAR (grava), sem mudar comportamento visível
- **Objetivo:** acabar com o "procurar que grava" (item 4 do escopo) sem regredir o botão existente.
- **O que será feito:**
  1. Extrair de `procurarDueNoPortal` (`due.controller.ts:1351-1424`) uma função pura `consultarDuePorNota(ctx, chave, chamarPortal)`. Ela devolve `{resultado, numero?, chavesPortal, situacao, json}` e **não toca o banco**.
  2. Extrair `adotarNoRascunho(db, dueId, consulta)`: é o bloco das linhas 1397-1423.
  3. `procurarDueNoPortal` vira a composição das duas e é renomeada para `procurarEAdotarNoRascunho`. A rota antiga `POST /:id/procurar-no-portal` (`due.routes.ts:45`) continua viva por compatibilidade, com comentário dizendo que **grava**.
  4. O rótulo do botão na tela vira "Procurar e trazer do Portal" (D-16).
  5. Testes: `due.check.ts` 8a–8l continuam verdes **sem edição** das asserções. Teste novo: `consultarDuePorNota` com Portal injetado não executa nenhuma query de escrita (spy de `db.query`, falha em `UPDATE|INSERT|DELETE`).
- **O que NÃO será feito:** rota nova, migration, mudança em `registrarDue`/`sincronizarDue`/`informarRegistroDue`.
- **Suposição otimista:** é refatoração mecânica.
- **Suposição pessimista:** o teste 8x depende de efeito colateral na ordem atual (por exemplo, `aplicarConsultaDue` fora da transação, achado A10).
- **Ação → reação → contra-ação:** 8x fica vermelho → reverter a refatoração do trecho e manter a ordem original; nunca ajustar a asserção para passar.
- **Modos de falha:** mudar a mensagem retornada ao front; perder o `console.info('[DUE-PROCURAR]')`, que é o registro do 1º uso real.
- **Detectar:** `due.check`, `siscomex.client.check`, typecheck.
- **Recuperar:** `git revert` do commit da fase.
- **Saída:** suítes verdes; diff restrito a `due.controller.ts` (e rótulo no front); relatório.
- **Aborto:** qualquer teste existente precisar mudar de asserção; diff tocar `registrarDue`/`sincronizarDue`.
- **Orçamento:** 80k tokens · 0 Portal · 3 rodadas de teste · 1,5 h · 2 tentativas.
- **Despacho:** `{o_que: refatoração com teste, pior_passo: preservar a semântica transacional da adoção, modelo: sonnet, esforco: high, risco: regressão no único caminho de adoção que já funcionou em produção}`

### Fase 2 — Migration de auditoria (via subagente `dba`)
- **Objetivo:** tabela de tentativas e adoções (D-05) e uma chave por tenant para a rotina (D-04).
- **O que será feito** (o `dba` desenha e revisa):
  - `due_conciliacao` (tenant), com colunas:
    - `id`, `criado_em`, `origem` (BOTAO|ROTINA|BACKFILL), `usuario`, `lote`;
    - `nfe_saida_id` (semente, FK indexada), `fatura_agregada_id` (FK indexada, nullable), `numero_portal`, `ambiente` (CHECK = 'producao');
    - `resultado` (CHECK: ADOTADA, JA_ADOTADA, NAO_ENCONTRADA, DIVERGENTE, CANCELADA, VARIAS, CONFLITO_NUMERO, RASCUNHO_PARCIAL, NAO_RECONHECIDA, ERRO_PORTAL, LIMITE, SEM_CREDENCIAL);
    - `chaves_portal` jsonb, `chaves_locais` jsonb, `json_portal` jsonb (DTO para adotar sem nova chamada), `due_id` (FK indexada, nullable);
    - `numero_due_anterior` jsonb (processo → valor antes, para reversão), `chamadas` int, `erro` text.
  - `config_due.conciliacao_modo` ('DESLIGADA'|'ENSAIO'|'AUTOMATICA', default 'DESLIGADA'), `ADD COLUMN IF NOT EXISTS`.
  - Ordem: `softhamdev` → aquidaban → cosmos → colorado, cada um em transação no primário; conferir "FK sem índice = 0".
- **O que NÃO será feito:** mexer em `due`, `due_nfes`, `due_eventos` ou nos triggers de vivacidade.
- **Suposição otimista:** só acréscimo, idempotente, roda 2× sem erro.
- **Suposição pessimista:** lock em `config_due` concorrendo com operador; tenant sem `config_due`.
- **Ação → reação → contra-ação:**
  - Lock wait → abortar a transação e reexecutar fora do expediente.
  - Tenant sem `config_due` → parar e reportar (não criar singleton).
- **Detectar:** 2ª execução sem mudança; consulta a `pg_indexes`; o app tolera 42P01/42703 (padrão de `consultar-dues.ts:98`).
- **Recuperar:** `DROP TABLE due_conciliacao; ALTER TABLE config_due DROP COLUMN conciliacao_modo` (script de reversão entregue junto, revisado pelo `dba`).
- **Saída:** migration aplicada nos 4 schemas, verificada; arquivo `db/due_conciliacao_2026-12-xx.sql`.
- **Aborto:** qualquer erro em tenant real; necessidade de alterar tabela existente além de `ADD COLUMN IF NOT EXISTS`.
- **Orçamento:** 50k tokens · 0 Portal · 4 aplicações + 4 verificações · 1 h · 1 tentativa por tenant.
- **Despacho:** `{o_que: DDL multi-tenant, pior_passo: aplicar em tenant real sem lock longo, modelo: sonnet (dba), esforco: high, risco: schema em 3 tenants de produção}`

### Fase 3 — Adoção enxuta + endpoints CONSULTAR/ADOTAR (softhamdev, Portal injetado)
- **Objetivo:** adotar DU-E sem rascunho e sem `createDue` (D-11), com consulta e adoção separadas.
- **O que será feito:**
  1. Serviço `consultarConciliacao(db, {fatura_id | nfe_saida_id}, chamarPortal, orcamento)`, algoritmo de cobertura (D-06):
     - pega as NF-e 7501 AUTORIZADA (últimas do processo, processo ativo) sem `due_nfes` viva de **produção**;
     - escolhe uma semente por fatura (processo sem fatura = semente própria);
     - faz `GET /due/api/ext/due?nota-fiscal={chave}`. Se vier 1 número, faz `GET numero-da-due/{n}`;
     - marca **todas** as chaves devolvidas como cobertas, sem nova chamada para elas;
     - classifica (D-12/D-13). **Escreve apenas em `due_conciliacao`**, guardando o DTO em `json_portal`.
  2. Serviço `adotarConciliacao(db, conciliacaoId, usuario)`. **Zero chamadas ao Portal**: usa o `json_portal` gravado há ≤ 30 min. Numa única transação no primário:
     - advisory lock por tenant;
     - revalida o estado local: as NF-e ainda AUTORIZADA e livres em produção; nenhum `numero_due` conflitante (D-13); se houver rascunho de produção com o mesmo conjunto exato, adota **no rascunho** (reusa `adotarNoRascunho` da F1); conjunto parcial vira RASCUNHO_PARCIAL e não adota;
     - grava (ver bloco abaixo).
  3. Rotas (D-16): `POST /api/due/conciliacao/consultar` e `POST /api/due/conciliacao/adotar`, com zod. O tenant vem do middleware.
  4. **Ambiente fixo em `producao`** e chave `carregarChave(db,'producao')`, **nunca** `config_due.ambiente` (diferente de `procurarDueNoPortal:1361`).
  5. Guarda de orçamento do botão em memória por pessoa (`chaveDaCredencial`, D-01), aplicada **só** às chamadas da conciliação (não em `registrarDue`/consultar).
  6. Testes novos (`due-conciliacao.check.ts`) com fixtures derivadas da DU-E real **sem dados pessoais** (padrão `fixtures/due-consulta-averbada.json`). Cenários:
     - exata → adota;
     - Portal tem nota que não é nossa → DIVERGENTE;
     - várias → VARIAS;
     - CANCELADA_*;
     - 204;
     - formato não reconhecido;
     - `numero_due` manual diferente → CONFLITO_NUMERO;
     - rascunho exato → adota no rascunho; rascunho parcial;
     - repetição → JA_ADOTADA (idempotente);
     - corrida entre 2 adoções → uma vence, a outra cai em 23505 e vira JA_ADOTADA;
     - DU-E de validação nos mesmos processos → adota em produção sem conflito e o número de validação **não** é espelhado;
     - `DUE_MOCK=1` → recusa (D-08);
     - tenant sem chave → SEM_CREDENCIAL, 0 chamadas;
     - estouro de orçamento → para com LIMITE.

**O que a adoção grava** (passo 2, dentro da transação):
- `INSERT due`: `status='REGISTRADA'`, depois `aplicarConsultaDue`, que põe a situação real; `numero`; `ambiente='producao'`; `declarante_cnpj` do emitente; `json_retorno = {origem:'CONCILIACAO', lote, em, conciliacao_id}`; `data_registro` do evento "Registro" (mesma regra de `:1398-1399`).
- `INSERT due_nfes` com o conjunto do Portal. O trigger deriva `viva`/`ambiente`; os índices são o árbitro.
- Guarda `numero_due_anterior` dos processos e depois chama `espelharNumeroDue`.
- `aplicarConsultaDue` **dentro** da mesma transação. Corrige A10: hoje ele está fora (`:1422`).
- `due_eventos` 'ADOTADA_POR_CONCILIACAO' com origem 'SISTEMA'.
- Incluir 'CONCILIACAO' na lista de origens "registrada fora" de `transmitidaAqui` (`:990-992`). Sem isso a DU-E adotada pareceria transmitida daqui e **abriria a retificação** (`motivoNaoRetifica:1002`).

- **O que NÃO será feito:** chamar o Portal real; tocar `createDue`, `registrarDue`, `sincronizarDue`, `informarRegistroDue`; criar `due_itens`.
- **Suposição otimista:** as telas de DU-E aceitam `due_itens` vazio (a DU-E "registrada fora" já mostra `itensDoPortal`, `:422`).
- **Suposição pessimista:**
  - a lista mostra valor 0, porque `listDue` soma `due_itens` (`:78`);
  - o detalhe ou o wizard quebram sem itens;
  - o pacote CSV fica vazio.
- **Ação → reação → contra-ação:**
  - Tela quebra com 0 itens → corrigir **só leitura** na tela (exibir itens do Portal). Proibido criar `due_itens` sintéticos.
  - Valor 0 na lista → fallback de leitura somando `json_consulta.itens[].valorDaMercadoriaNaCondicaoDeVenda`.
- **Modos de falha:**
  - esquecer a origem em `transmitidaAqui` (retificação liberada sobre a declaração do despachante);
  - usar `config_due.ambiente`;
  - espelhar antes de validar o conflito;
  - `aplicarConsultaDue` gravar status fora da máquina de estados.
- **Detectar:** a suíte nova; `due.check` completo; typecheck; ensaio manual na tela do softhamdev.
- **Recuperar:** revert do commit; os dados de teste ficam no softhamdev.
- **Saída:** todas as suítes verdes; ensaio no softhamdev com a fixture, a DU-E aparecendo como "registrada fora" e a retificação bloqueada; relatório.
- **Aborto:** a fixture real não reproduzir o formato do scan; qualquer necessidade de chamar o Portal; diff em `registrarDue`/`sincronizarDue`.
- **Orçamento:** 150k tokens · 0 Portal · 6 rodadas de teste · 4 h · 2 tentativas.
- **Despacho:** `{o_que: serviço fiscal transacional + rotas, pior_passo: revalidação dentro da transação e transmitidaAqui, modelo: sonnet, esforco: high, risco: número de DU-E errado em processo de produção}`

### Fase 4 — BACKFILL histórico da Colorado (28 DU-E) — supervisionado (D-14)
- **Objetivo:** adotar as 28 DU-E confirmadas, com prova e reversão.
- **Pré-condições:**
  - F0–F3 concluídas;
  - deploy feito (migration já aplicada);
  - D-01, D-11, D-12, D-13, D-14, D-15, D-17 aprovados;
  - verificação de atividade nos tenants (nenhuma NF-e em transmissão; padrão do deploy de 26/11).
- **O que será feito:**
  1. **Backup lógico:** `CREATE TABLE colorado._bkp_processos_numero_due_<data> AS SELECT id, numero, numero_due, chave_due, atualizado_em FROM processos` (feito pelo `dba`; padrão `_bkp_veiculos_marca_20261126`).
  2. **Ensaio:** script do lote em modo ENSAIO usando os **números do scan**: 28 `GET numero-da-due` com intervalo de 9 s (o scan provou que esse ritmo não estoura). Grava só `due_conciliacao` (`origem='BACKFILL'`, `lote='BF-COLORADO-1'`).
  3. **Relatório do ensaio ao humano:** por DU-E, ADOTÁVEL / CONFLITO / RASCUNHO / etc. **PARADA OBRIGATÓRIA** até o humano escrever "Aprovo adoção do lote BF-COLORADO-1".
  4. **Adoção** via `adotarConciliacao` por id (0 chamadas novas), 1 DU-E por transação, parando no 1º erro inesperado.
  5. **Verificação** (ver bloco abaixo).
- **O que NÃO será feito:**
  - adotar CONFLITO_NUMERO / RASCUNHO_PARCIAL / VARIAS / DIVERGENTE / CANCELADA;
  - tocar as 2 DU-E de validação (D-15);
  - mexer em faturas;
  - reimprimir MIC/CRT;
  - mexer em cosmos/aquidaban.
- **Suposição otimista:** 28/28 adotáveis, 28 chamadas, nenhum limite.
- **Suposição pessimista:**
  - 1–3 CONFLITO_NUMERO (números digitados à mão);
  - uma NF-e reemitida depois;
  - PUCX-ER1001 no meio do lote porque o João está usando o Portal;
  - PLAT-ER2033 por autenticação recente.
- **Ação → reação → contra-ação:**
  - PUCX-ER1001 → **parar o lote na hora** (insistir agrava: 1 h → 6 h → 24 h, `pages_limites-acesso.txt:5-7`) e retomar noutra janela; o estado parcial é válido porque cada DU-E é atômica.
  - PLAT-ER2033 → esperar 70 s **uma** vez (como o scan); repetiu → parar.
  - CONFLITO → listar ao humano com os dois números; nada é gravado.

**Verificação (passo 5):**
- (a) Por DU-E: `due_nfes` = número de NF-e do Portal; `due.viva`; `ambiente='producao'`; `processos.numero_due` = número em **todos**.
- (b) Total de NF-e AUTORIZADA sem DU-E de produção passa de 371 para 1 (a 17707) ou para 1 + os casos reportados.
- (c) Diff contra o baseline da F0: `bi.saude.exportados` sobe; "em andamento" cai; o KPI principal do Hub **não muda** (prova da premissa corrigida).
- (d) Abrir 2 MIC e 1 CRT antigos em pré-visualização (sem imprimir): o campo 36 / "DUE:" aparece.
- (e) `due.check` e `consultar-dues --ensaio`: as DU-E adotadas averbadas há mais de 30 dias **não** entram na fila (`consultar-dues.ts:91-93`); as recentes entram.

**Reversão por DU-E ou do lote (script entregue e revisado ANTES do passo 4):**
1. Restaurar `processos.numero_due` a partir de `due_conciliacao.numero_due_anterior` (ou do `_bkp`), só onde `numero_due` = número adotado.
2. `DELETE FROM due WHERE id IN (…) AND json_retorno->>'origem'='CONCILIACAO'`. O cascade apaga `due_nfes`/`due_eventos`. Nenhuma DU-E de outra origem é tocada.
3. Marcar as linhas de `due_conciliacao` como revertidas.

- **Modos de falha:** espelhar sobre um número digitado; adotar uma NF-e que já não é a última AUTORIZADA; lote rodar com `DUE_MOCK=1`.
- **Detectar:** as consultas de verificação (a)–(e).
- **Recuperar:** o script de reversão.
- **Saída:** relatório `outputs/fases/F4.md` com 28 linhas, total de chamadas, verificação (a)–(e) verde e atualização do `PLANO_DUE_E_DESPACHANTES.md` (Registro).
- **Aborto:** mais de 3 DU-E não adotáveis por motivo não previsto; qualquer 23505 inesperado; chamadas > 35; qualquer diferença no KPI principal do Hub (indica premissa errada).
- **Orçamento:** 60k tokens · **≤ 35 chamadas ao Portal** · 1 janela fora do expediente (≤ 1 h) · 1 tentativa por janela, no máximo 2 janelas.
- **Despacho:** `{o_que: lote fiscal em produção, pior_passo: decidir parar no 1º sinal de limite/conflito, modelo: sonnet, esforco: high, risco: número de DU-E errado em documento que cruza a fronteira}`

### Fase 5 — Avisos: pendência no Hub + aviso no MIC/CRT (somente leitura)
- **Objetivo:** itens 2 do escopo, sem bloquear nada.
- **O que será feito:**
  1. No `dashboard` (`processos.controller.ts:172-237`), adicionar `sem_due` = processos ativos com NF-e 7501 AUTORIZADA (a última) há mais de N dias (D-02) e `COALESCE(NULLIF(numero_due,''),NULLIF(chave_due,'')) IS NULL`. É o mesmo predicado de `:63` e `:532`. Devolver contagem + lista de até 6 (padrão de `travados`, `:224-237`).
     - A data é a da autorização da NF-e. **Verificar o nome da coluna** em `nfes_saida`; não supor `criado_em`.
  2. `HubPage.tsx`: card ou linha dentro de "Ação agora" (`:258`) — "NF-e sem DU-E há mais de N dias". Clique leva ao processo. **Não remover nem redesenhar** blocos existentes (feedback do dono: não remover sem perguntar).
  3. `getMicPrint` (`mic.controller.ts:516`) e `getCrtPrint` (`crt.controller.ts:267`) devolvem `processos_sem_due: number[]`.
     - **MIC:** processos do MIC com `numero_due` vazio. No modo `enlastre-branco`, lista vazia (veículo vazio).
     - **CRT:** processos dos MICs ativos do CRT.
  4. `MicPrintModal` (`MicPage.tsx:564-570`) e o modal do CRT (`CrtPage.tsx:287-331`): faixa de aviso acima do botão Imprimir, "Este documento sai sem DU-E nos processos X, Y". Imprimir **continua habilitado**.
- **O que NÃO será feito:** desabilitar botão, confirmar com modal bloqueante, alterar o conteúdo impresso.
- **Suposição pessimista:** antes do backfill, a Colorado mostraria cerca de 370 pendências. **Por isso F5 só é publicada depois de F4.**
- **Ação → reação → contra-ação:** a contagem pós-backfill não bate com a F4 → o predicado está divergente; alinhar a `:63`.
- **Detectar:** comparação com o relatório da F4 (deve dar 1 + reportados, filtrados por N dias).
- **Recuperar:** revert do front e do campo novo (aditivo).
- **Saída:** prints das 3 telas no softhamdev e na colorado (leitura); typecheck; nenhum botão desabilitado (grep `disabled=` no diff).
- **Aborto:** a mudança exigir alterar layout existente; qualquer bloqueio no diff.
- **Orçamento:** 70k tokens · 0 Portal · 2 h · 2 tentativas.
- **Despacho:** `{o_que: SQL de leitura + avisos de UI, pior_passo: predicado igual ao do Hub, modelo: sonnet, esforco: medium, risco: aviso falso/ausente (reversível)}`

### Fase 6 — Rotina diária de conciliação (ENSAIO → AUTOMÁTICA)
- **Objetivo:** impedir que o gap volte (item 1 do escopo, parte periódica).
- **O que será feito:**
  1. Script novo `backend/scripts/conciliar-dues.ts`, no molde de `consultar-dues.ts`:
     - percorre empresas ativas;
     - por empresa, respeita `config_due.conciliacao_modo`;
     - `pg_try_advisory_lock` por tenant;
     - orçamento por pessoa (D-01);
     - para no PUCX-ER1001 com a pessoa bloqueada em **todas** as empresas dela (`:111,:126`);
     - PLAT-ER2033 → encerra a empresa; não espera.
  2. Filtro (cadência): NF-e sem DU-E de produção, entre 1 e 45 dias desde a autorização, com a última tentativa NAO_ENCONTRADA há mais de 24 h. Passados 45 dias, fica só o alerta e o botão.
  3. **ENSAIO:** consulta e registra o que adotaria (`due_conciliacao`) sem adotar. **AUTOMATICA:** consulta + `adotarConciliacao`.
  4. Agendamento (D-03) pelo **mesmo mecanismo** do `consultar-dues` (B-04), em hora cheia diferente.
  5. Recusa rodar com `DUE_MOCK=1` (D-08).
- **O que NÃO será feito:** juntar com `consultar-dues.ts` (orçamentos e falhas separados); consultar validação.
- **Suposição otimista:** carga estável de ≈ 1 DU-E nova a cada 3–4 dias (12,5 NF-e/DU-E no scan) → ≤ 6 chamadas por dia.
- **Suposição pessimista:** NF-e de fatura cuja DU-E demora dias → 1 chamada por dia por semente "não encontrada" até achar; o João usa o Portal cedo e divide a janela.
- **Ação → reação → contra-ação:**
  - Limite na rotina → a pessoa fica fora até a próxima execução; nada é refeito na mesma hora.
  - 3 dias seguidos com LIMITE → reduzir o orçamento pela metade e avisar o humano.
- **Detectar:** log da execução + `due_conciliacao` (contagem por resultado e por dia).
- **Recuperar:** `conciliacao_modo='DESLIGADA'`, sem deploy. Reverter adoções: script da F4.
- **Saída:** 7 execuções em ENSAIO na Colorado com 0 erro inesperado e propostas conferidas pelo humano. Depois disso, D-04 é reconfirmado e o modo vira AUTOMATICA.
- **Aborto:** proposta errada no ensaio; qualquer LIMITE em execução com ≤ 5 chamadas (o limite real é menor que o suposto).
- **Orçamento:** 90k tokens · ensaio ≤ 20 chamadas/dia × 7 dias · 3 h de código · 2 tentativas.
- **Despacho:** `{o_que: cron com credencial pessoal, pior_passo: orçamento/parada no limite, modelo: sonnet, esforco: high, risco: bloquear o João por 6–24 h}`

### Fase 7 — Cosmos e Aquidaban (quando houver chave de produção)
- **Objetivo:** repetir F0 → scan de leitura → F4 → F6 por tenant.
- **Bloqueio:** hoje "cosmos/aquidaban sem chave nem atributos" (memória `due_cobranca_demonstracao`; `PLANO_DUE_E_DESPACHANTES.md:33`). Sem chave = SEM_CREDENCIAL (D-07); o alerta da F5 funciona mesmo assim.
- **Saída / aborto / orçamento:** os mesmos da F4, com a varredura limitada a ≤ 70 chamadas por tenant por janela.
- **Despacho:** `{o_que: repetir lote, pior_passo: pessoa diferente com limite próprio, modelo: sonnet, esforco: high, risco: idem F4}`

---

## Cenários ação → reação → contra-ação (transversais)
| # | Ação | Reação | Contra-ação |
|---|---|---|---|
| C1 | Adotar DU-E cuja NF-e está num rascunho de produção vivo | 23505 `unq_due_nfes_nfe_viva` (`conflitoDeViva` `:288-309`) | Conjunto exato → adota no rascunho (F1). Parcial → RASCUNHO_PARCIAL, reporta. |
| C2 | Processo com `numero_due` digitado e diferente | `espelharNumeroDue` sobrescreveria em silêncio (`:1062`) | Pré-checagem dentro da transação → CONFLITO_NUMERO, não adota (D-13). |
| C3 | DU-E de validação nos mesmos processos (17685–17694; 17418–17421) | Nenhum conflito: índice por ambiente; o número de validação nunca foi espelhado | Adota em produção; a de validação fica como TESTE (D-15). |
| C4 | DU-E retificada no Portal após adoção (NF-e removida ou adicionada) | `sincronizarDue` atualiza situação, mas não o conjunto de NF-e (`:1284-1326`) | F6: na consulta diária comparar `json_consulta.itens[].chave` × `due_nfes` → registrar DIVERGENTE_POS_ADOCAO e reportar. Nunca corrigir sozinho (D-19). |
| C5 | DU-E cancelada no Portal após adoção | `sincronizarDue` des-espelha se morta (`:1321-1323`), **mas** só enquanto o cron a consulta (≤ 120 d; averbada ≤ 30 d) | Aceito: cancelamento de averbada é raro; o botão Consultar resolve. |
| C6 | NF-e cancelada depois da adoção | `due_nfes` continua viva; `numero_due` continua | Reportar no alerta (NF-e não AUTORIZADA com DU-E viva). Não automatizar. Hipótese: a SEFAZ recusa cancelar NF-e com DU-E (B-10). |
| C7 | Fatura editada depois da adoção (`vincular` `fatura.controller.ts:250-253`) | Nada quebra: a adoção é pelo conjunto de NF-e do Portal, não pela fatura | Fatura é só semente de consulta (D-06). |
| C8 | Restart/deploy no meio de uma adoção | A transação é desfeita | Idempotente: a próxima execução refaz; `JA_ADOTADA` se tinha comitado. |
| C9 | Leitura na réplica com atraso (pgpool) | Pré-checagem vê o estado velho | Os índices únicos são o árbitro; o lock usa `/*NO LOAD BALANCE*/`. |

## Unknown unknowns
- **Known knowns:**
  - 30 DU-E de produção, todas averbadas, cobrem 370/371 NF-e; 62 chamadas sem limite (scan);
  - unicidade por ambiente; o espelho só em produção;
  - o cron existente e o orçamento por pessoa;
  - prazo e KPI principal **não dependem** de `numero_due`.
- **Known unknowns:**
  - o limite real por funcionalidade/hora (a página oficial não traz números);
  - se o uso manual do João consome o mesmo contador da API;
  - como e em que fuso o cron roda;
  - se `?nota-fiscal=` devolve links de DU-E canceladas;
  - se as telas toleram `due_itens` vazio;
  - de quem é a chave de produção da Colorado (João ou responsável legal).
- **Unknown knowns** (tácito do dono):
  - quais números do projeto OEA usaram "DU-E no sistema" como premissa (grep em `docs/oea` e `docs/OEA_Colorado` não achou nenhum número dependente de DU-E);
  - se Memorandos de Exportação já entregues aos produtores saíram sem a DU-E e precisam ser reemitidos (`getMemorandoExport` `:2426-2458` lê `numero_due`).
- **Unknown unknowns:**
  - DU-E com NF-e de **dois** tenants (exportadora com duas inscrições);
  - DU-E consolidando NF-e emitidas pelo Delphi legado (ficaria DIVERGENTE para sempre);
  - mudança de formato da resposta do Portal (já tratado como `nao_reconhecida`, `:1371-1388`).

## Critérios de saída globais
- Colorado com ≤ (1 + reportados) NF-e AUTORIZADA sem DU-E de produção.
- Rotina em AUTOMATICA há 14 dias sem LIMITE.
- Avisos visíveis.
- Consultar e adotar separados em código e rota.
- Suítes verdes; `revisor` aprovou F3, F4 e F6.

## Critérios de aborto globais
- Qualquer número de DU-E gravado em processo cuja NF-e não esteja nessa DU-E do Portal.
- Qualquer número de validação espelhado.
- Bloqueio de 6 h ou mais da pessoa titular.
- Necessidade de mudar `registrarDue`/`sincronizarDue`/triggers de vivacidade.

Em qualquer um desses: parar tudo e voltar ao arquiteto.

## Instruções pro executor (frio)
Você não tem contexto anterior.
1. Leia `CLAUDE.md` da raiz, este arquivo, `ledger.md` e `RISCOS.md`.
2. Execute **só** a fase autorizada por escrito. Antes de qualquer SQL em tenant real, confirme que a fase permite.
3. Nunca chame o Portal fora da F4, F6 ou F7. Nunca escreva em `colorado`/`cosmos`/`aquidaban` fora da F2, da F4 (após a frase de aprovação) e da F6 (modo autorizado).
4. Trabalho de banco → subagente `dba`.
5. Travou → consulte `RISCOS.md` antes de improvisar.
6. No fim da fase: relatório em `outputs/fases/Fn.md`, `ledger.md` e "Registro" de `docs/PLANO_DUE_E_DESPACHANTES.md` atualizados, depois PARE.

## Comandos
- **Iniciar:** "Leia o WAR-GAME.md completo. Não replaneje. Execute somente a Fase 0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a Fase N aprovada. Não pule critérios de saída. Não altere decisões D-* sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte WAR-GAME.md, RISCOS.md e ledger.md. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar, abortar ou voltar ao estrategista."
- **Rollback (F4):** "Execute o script de reversão do lote <lote> somente para as DU-E <lista>. Mostre antes/depois de `processos.numero_due`. Pare."

## Comandos de auditoria (`revisor`)
- **Plano:** "Audite este WAR-GAME (conciliação DU-E). Não reescreva. Procure: caminho em que um número de DU-E chega a processo cuja NF-e não está nela; caminho em que número de validação chega a `processos.numero_due`; chamada ao Portal fora do orçamento; ponto em que consultar grava domínio; fase sem aborto. Cite arquivo:linha."
- **F3:** "Tente refutar `adotarConciliacao`: corrida de 2 adoções, rascunho parcial, `numero_due` manual, NF-e reemitida, `transmitidaAqui` sem a origem nova, `aplicarConsultaDue` fora da transação, `DUE_MOCK`."
- **F4:** "Com o relatório da F4 e o banco em leitura, prove ou refute: (a) todo `numero_due` gravado pelo lote corresponde a uma DU-E do Portal que contém a NF-e daquele processo; (b) nenhum processo das DU-E de validação recebeu número de validação; (c) o script de reversão restaura exatamente o `_bkp`."
- **F6:** "Simule 3 dias com PUCX-ER1001 e prove que a rotina não insiste dentro da mesma janela nem em outra empresa da mesma pessoa."

## Próxima ação recomendada (HUMANA)
Responder B-01, B-02 e B-04 e aprovar **D-11, D-12, D-13 e D-14**. São os que travam o backfill, que é onde está o valor (28 DU-E).

Formato: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.` Só então liberar a Fase 0.
