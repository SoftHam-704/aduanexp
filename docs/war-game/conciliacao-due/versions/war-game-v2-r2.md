# WAR-GAME — Conciliação da DU-E com o Portal Único (AduanExp) — war-game-v2 (rev. 2)

> Plano do arquiteto (metade 1). Histórico de versões: v1 reprovada (guardada em `versions/war-game-v1.md`), v2, v2 rev.1 (respostas do dono) e esta **rev.2**, que traz os ajustes da reauditoria.
>
> O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para.
> Cada fase tem a linha **"D-* exigidos"**. Sem esses D-* aprovados no ledger, a fase não começa.
>
> **Não execute ainda. Primeiro simule como este projeto pode falhar.**

## 0. Resumo executivo

### Fatos

**Scan** (`docs/war-game/conciliacao-due/outputs/scan_state_2026-11-30.json`, 62 chamadas, nenhum limite atingido):
- **30 DU-E de produção** da Colorado, todas AVERBADA_SEM_DIVERGENCIA.
- Cobrem **370 das 371** NF-e pendentes. `so_no_portal = 0`.
- Só a NF-e 17707 não tem DU-E.

**Já adotadas fora das 30:**
- fatura 87 → 26BR0021706210 (13 NF-e, averbada);
- fatura 88 → 26BR0021994925 (11 NF-e, registrada).

**Conferido pelo revisor no banco:**
- as 370 NF-e estão AUTORIZADA e são a última do processo;
- nenhum dos 30 números existe localmente;
- **não há rascunho de DU-E na colorado**;
- `config_due.ambiente` da colorado = `producao` (por isso o ambiente fica **literal** no código, nunca vem da configuração);
- os processos **17337 e 17342** têm `chave_due` com o texto livre "RESTANTE DA NOTA FISCAL --".

**Validação × produção:**

| Processos | DU-E de validação (fica TESTE) | DU-E de produção (no lote) | `numero_due` hoje |
|---|---|---|---|
| 17685–17694 | 26BR0000032954 (ACD_EM_PROCESSAMENTO, 10 NF-e) | 26BR0021194171 | NULL |
| 17418–17421 | 26BR0000033144 (REGISTRADA, 4 NF-e) | 26BR0015509417 | NULL |

**Do dono (30/11):**
- chave de produção da Colorado autorizada (D-17);
- a DU-E sai no mesmo dia ou no dia seguinte;
- memorando nunca é entregue sem DU-E. O backfill **destrava** a emissão correta do Memorando de Exportação.

**Agendador:**
- crontab do usuário `nodejs`, **servidor em UTC**;
- `consultar-dues` às `30 9 * * *` (= 06:30 BRT), num bloco com marcadores `ADUANEXP-CONSULTA-DUE`.

### O que o backfill não muda
- prazo do fim específico (`processos.controller.ts:255-276`);
- KPI "exportados" do Hub principal (`:483`).

### O que o backfill muda
- filtro "em andamento" (`:59-64`);
- "saúde" do BI (`:528-534`);
- checklist (`:685`);
- `due_ref` (`:577`);
- espelho (`:2381`);
- **Memorando de Exportação** (`:2426-2458`);
- carta (`:2514-2546`);
- "Recentes" do Hub (`HubPage.tsx:619,628`);
- MIC: campo 36 e sugestão (`mic.controller.ts:566-575, 173-262`);
- CRT: anexos e sugestão (`crt.controller.ts:292-302, 164-180`);
- **o CRT de uma DU-E adotada deixa de poder ser excluído** (D-22).

### Recomendação
1. CONSULTAR separado de ADOTAR.
2. Adoção enxuta, idempotente e travada (lock + `FOR UPDATE`).
3. Deploy.
4. Backfill da Colorado em modo POR_NUMERO, via **script no servidor** (D-23).
5. Avisos com N = 2.
6. Rotina diária às 08:10 UTC.
7. Outros tenants quando houver chave.

**Nenhum bloqueio de digitação, salvamento, impressão ou emissão** (D-10).

## 1. Contexto (verificado no código)

**Adoção hoje**
- **Informar:** `due-informar.ts:25-81`, espelha só com `producao === true` (`:34,:62`).
- **Procurar:** `due.controller.ts:1351-1424`.
  - Grava `DESCOBERTA_NO_PORTAL` (`:1409`).
  - Usa `ambienteCfg` (`:1361-1362`).
  - Grava `ambiente = $2` no rascunho (`:1404`).

**Espelho**
- `espelharNumeroDue` (`:1059-1065`) usa `now()` (início da transação) e sobrescreve número diferente.
- O CHECK de `numero_due` aceita hífen (`processos.controller.ts:766`); o Portal manda sem hífen (`:1376`).
- `normalizarNumeroDue` está em `due-informar.ts:18-21`.
- `ehChaveDue` está em `shared/utils/due.ts:33`.

**Elegibilidade de NF-e:** predicado de `SQL_NFES_BASE` (`due.controller.ts:228-253`): AUTORIZADA, última do processo, processo ativo.

**Unicidade**
- `due.viva` (`due_por_crt:91-95`).
- Índices por ambiente (`:240-242`).
- `unq_due_numero` global (`due_fase3_tenant.sql:66`).
- A FK de `due_nfes` só garante existência (`due_por_crt:114-124`).
- `createDue` não pega lock (`:457-591`).
- **`fk_due_crt` é RESTRICT** (`due_por_crt:72-77`), e `deleteCrt` responde 409 (`crt.controller.ts:454-456`).

**Transação**
- `aplicarConsultaDue` abre a própria transação (`:1227-1231`).
- `PoolClient` não tem `.transaction` (`config/database.ts:128-131`).
- `due_eventos.criado_em` usa default `now()` (`due_fase3_tenant.sql:145`).

**Retificação.** DU-E adotada tem `xml_enviado` NULL, então `transmitidaAqui` é falso (`:945-948, :990-992`) e a retificação fica bloqueada (`:1002`).

**Rotas.** `/:id/consultar` (`due.routes.ts:47`); precedente de rota registrada antes de `/:id` em `:25`.

**Cron.** `consultar-dues.ts`: teto 40 (`:39`), bloqueio só em memória (`:40-41`), averbadas ≤ 30 dias uma vez por semana (`:91-93`).

**Portal**
- trava de 60 s em memória (`siscomex.client.ts:239-246`);
- `DUE_MOCK` (`:308-312`);
- `import-atributos-ncm.cjs` baixa arquivo público (`:16,48`).

## 2. Objetivo
Toda NF-e 7501 autorizada cuja DU-E de produção existe no Portal com **exatamente** as mesmas NF-e fica:
- ligada a uma `due` de produção;
- com `processos.numero_due` preenchido em todos os processos.

Requisitos: idempotente, auditável, sem dupla viva, dentro do orçamento por janela, reversível de forma atômica. O que não pode ser adotado é reportado.

## 3. Público
Operador (João, Amarildo, Rubens) · gerente · executor barato frio · revisor.

## 4. Stack
- Node + Express 4 + `pg` SQL cru + zod.
- React 19 / Vite / axios.
- Schema por tenant.
- Chave de acesso PF do João (D-17).
- crontab do usuário `nodejs` em UTC.

## 5. Restrições

**Banco**
- Escrita só no primário. Locks e leituras pré-escrita com `/*NO LOAD BALANCE*/`.
- DDL via `dba`, idempotente, com `lock_timeout` de 3 s.
- Ordem dos tenants: softhamdev → aquidaban → cosmos → colorado.
- Migration ANTES do deploy.

**Fiscal**
- Snapshot fiscal intocável.
- Ambiente **literal** `producao`. Validação nunca espelha.

**Bloqueios**
- Nenhum bloqueio de digitação, salvamento, impressão ou emissão.
- As FKs novas são todas ON DELETE SET NULL.
- **Exceção registrada (D-22):** gravar `crt_id` faz valer o RESTRICT já existente de `fk_due_crt`. Um CRT com DU-E adotada dá 409 ao ser excluído, igual a qualquer DU-E.

**Chave do João (D-17)**
- Só GET.
- Dentro do orçamento por janela (D-01).
- Para no primeiro PUCX-ER1001 ou PLAT-ER2033.
- Nunca bloquear o João.

**Servidor e crontab** (conta compartilhada)
- Executar algo no servidor ou editar o crontab exige OK do dono **a cada vez**.
- Crontab: backup antes e mudança só dentro do próprio bloco.

## 6. Caminho crítico
F0 → F1 → F2 → F3 → **F3.5 (Deploy)** → **F4 (Backfill)**.

F5, F6 e F7 vêm depois. Cada fase pode parar sem piorar o sistema.

---

## Fases

### Fase 0 — Medição, baseline e fixação do lote (só leitura, 0 Portal, 0 servidor)

**D-\* exigidos:** nenhum. **Compatível com a execução em curso.**

**O que fazer**
1. Ler o scan: 30 números · 370 chaves · `so_no_portal = 0` · 1 não encontrada.
2. Cruzar o scan com a tabela `due` local, por `numero` e `ambiente`.
   - Nenhum dos 30 pode existir localmente.
   - 26BR0021706210 (13 NF-e) e 26BR0021994925 (11 NF-e): produção, viva, espelhadas em todos os processos.
   - 26BR0000032954 (10 NF-e) e 26BR0000033144 (4 NF-e): validação, `numero_due` NULL nos 14 processos.
3. Para cada chave do lote, conferir:
   - predicado de `SQL_NFES_BASE`;
   - livre em produção;
   - sem rascunho de produção;
   - `numero_due` comparado após `normalizarNumeroDue`.
4. **Classificar `chave_due` em texto livre** (`NOT ehChaveDue`), por exemplo nos processos 17337 e 17342. Reportar.
5. Baseline (com e sem os textos livres):
   - `bi.saude`;
   - filtro "em andamento";
   - "Recentes";
   - checklist.
6. Baseline de **um Memorando de Exportação** do lote, em pré-visualização, que **não contenha a NF-e 17707**. Ele deve sair sem DU-E hoje.
7. Confirmar que o cron de **01/12 09:30 UTC** consultou a 88. Exige leitura do log no servidor com OK do dono.
   - **Antes desse horário, o passo fica PENDENTE e não aborta.**

**O que NÃO fazer:** escrita, Portal, código, crontab.

**Ação → reação → contra-ação**
- Conflito encontrado → classificar e levar ao humano.
- Texto livre em `chave_due` → reportar; não limpar.

**Saída:** `outputs/fases/F0.md` com lote fixado, classificações, baseline (corrigido pelos textos livres), conferência de 87, 88 e das validações, e status do passo 7.

**Aborto**
- Divergência de mais de 2 NF-e em relação ao scan.
- Número do lote já presente localmente.
- Qualquer necessidade de escrita.

**Orçamento:** 40k tokens · 0 Portal · ≤ 25 SQL · 45 min · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: medium
risco: baixo
```

### Fase 1 — Separar CONSULTAR de ADOTAR e criar `aplicarConsultaDueTx` (refatoração interna, sem mudança visível)

**D-\* exigidos:** D-11.

**O que fazer**
1. `consultarDuePorNota(ctx, chave, chamarPortal)`: função pura, sem banco.
2. `adotarNoRascunho(c, dueId, consulta)`: extraída de `:1397-1423`.
3. **`aplicarConsultaDueTx(c, dueId, json)`** recebe o corpo atual. `aplicarConsultaDue(db, …)` vira o invólucro `db.transaction(c => aplicarConsultaDueTx(c, …))`.
   - Mudança **permitida**.
   - `sincronizarDue` (`:1307`) e `due.check` (`:323,325`) continuam verdes sem edição.
4. `procurarDueNoPortal` passa a compor as peças, com `aplicarConsultaDueTx` dentro da transação (fecha o A10). Rota e **rótulo do botão** ficam iguais.
5. Testes
   - 8a–8l verdes sem mudar asserção.
   - Espião: `consultarDuePorNota` não emite INSERT, UPDATE nem DELETE.

**O que NÃO fazer:** rotas, migration, mudanças em `registrarDue`, `sincronizarDue`, `informarRegistroDue`, ou na interface.

**Saída:** suítes verdes; diff restrito a `due.controller.ts`.

**Aborto:** alguma asserção precisa mudar; diff em `registrarDue` ou `sincronizarDue` além do invólucro.

**Orçamento:** 90k tokens · 0 Portal · 3 rodadas de teste · 2 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: high
```

### Fase 2 — Migration de auditoria (via `dba`)

**D-\* exigidos:** D-05, D-09.

**Tabela `due_conciliacao`**

| Grupo | Colunas |
|---|---|
| Identificação | `id`, `criado_em`, `origem` (BOTAO / ROTINA / BACKFILL), `usuario`, `lote`, `modo` (POR_NOTA / POR_NUMERO) |
| FKs (todas ON DELETE SET NULL, indexadas) | `nfe_saida_id`, `fatura_agregada_id`, `due_id` |
| Portal | `numero_portal`, `ambiente` (CHECK = 'producao'), `chaves_portal`, `chaves_locais`, `json_portal`, `consultado_em` |
| Resultado | `resultado` (CHECK, ver abaixo), `tipo_adocao` (NOVA / RASCUNHO), `adotada_em` |
| Reversão | `numero_due_anterior` jsonb, `estado_anterior_due` jsonb |
| Limite | `pessoa_hash`, `bloqueado_ate` |
| Diagnóstico | `chamadas`, `erro` |

Valores de `resultado`: PROPOSTA, ADOTADA, JA_ADOTADA, NAO_ENCONTRADA, DIVERGENTE, CANCELADA, VARIAS, CONFLITO_NUMERO, CONFLITO_INDICE, CONFLITO_NFE, RASCUNHO_PARCIAL, NUMERO_JA_LOCAL, NAO_RECONHECIDA, ERRO_PORTAL, LIMITE, SEM_CREDENCIAL, REVERTIDA, EXPIRADA.

**Índices**
- `(pessoa_hash, bloqueado_ate) WHERE resultado = 'LIMITE'`
- `(nfe_saida_id, resultado, criado_em)`
- `(numero_portal)`

**Por que SET NULL**
- RESTRICT em `due_id` impediria apagar um rascunho, o que seria bloqueio.
- CASCADE apagaria a auditoria.
- Em `fatura_agregada_id`, o DELETE de fatura (`fatura.controller.ts:307`) daria 23503.

**`config_due.conciliacao_modo`**
- DESLIGADA / ENSAIO / AUTOMATICA, padrão DESLIGADA.
- `ADD COLUMN IF NOT EXISTS` com `SET lock_timeout = '3s'`.
- Se der timeout, repetir fora do expediente. A retificação segura transação durante o Portal (`:1497-1505`).

**Execução e verificação**
- Ordem softhamdev → aquidaban → cosmos → colorado.
- Uma transação por tenant.
- FK sem índice = 0.
- `confdeltype = 'n'` nas 3 FKs.

**Reversão**
- `DROP COLUMN` é permitido.
- **`DROP TABLE due_conciliacao` é proibido** enquanto houver linha ADOTADA não revertida. Se inevitável: `_bkp` antes e OK do dono.

**Saída:** 4 schemas verificados; `db/due_conciliacao_<data>.sql` com a reversão.

**Aborto:** erro diferente de lock em tenant real.

**Orçamento:** 50k tokens · 0 Portal · 1 h · 2 tentativas por tenant (só lock).

**Despacho**
```yaml
modelo: sonnet (dba)
esforco: high
```

### Fase 3 — Adoção enxuta, endpoints, script de lote e de reversão, leitura do LIMITE pelo cron (softhamdev, Portal injetado)

**D-\* exigidos:** D-06, D-07, D-08, D-11, D-12, D-13, D-16, D-19, D-20, D-21, D-22.

#### `consultarConciliacao(db, entrada, chamarPortal, orcamento)`
- **POR_NOTA** `{fatura_id | nfe_saida_id}`: cobertura por sementes.
- **POR_NUMERO** `{numeros[]}`: 1 chamada `numero-da-due` por DU-E.
- Contexto: **`ambiente: 'producao'` literal** e `carregarChave(db,'producao')`.
- `due_conciliacao.ambiente` recebe `ctx.ambiente` (o CHECK barra outro valor).
- Antes de cada chamada, verifica LIMITE vigente do `pessoa_hash`.
- Grava só `due_conciliacao` (PROPOSTA ou o motivo).

#### `adotarConciliacao(db, conciliacaoId, usuario)` — 0 Portal, **uma transação** no primário
1. `/*NO LOAD BALANCE*/ SELECT pg_advisory_xact_lock(hashtext('due-conciliacao'), hashtext(<numero_portal>))`.
   - **Chave por número**: serializa botão, rotina e lote sobre a mesma DU-E.
2. `SELECT … FROM due_conciliacao WHERE id = $1 FOR UPDATE`. **Guarda de estado:**
   - `ADOTADA` → responde sucesso idempotente **sem gravar nada**.
   - Qualquer estado diferente de `PROPOSTA` → 409 com o estado atual.
   - **Só PROPOSTA avança.**
   - **JA_ADOTADA nunca sobrescreve ADOTADA.**
   - REVERTIDA ou EXPIRADA exige nova consulta.
3. Recusa se `ambiente ≠ 'producao'`, ou se o DTO venceu (D-20) — nesse caso marca EXPIRADA.
4. **Revalidação local dentro da transação:**
   - As NF-e das `chaves_portal` com o **predicado de `SQL_NFES_BASE`**: AUTORIZADA, última do processo, processo ativo, `FOR SHARE` nas linhas de `nfes_saida`.
   - **Igualdade de conjuntos (D-12):**
     - todas as chaves do Portal encontradas;
     - nenhuma sobrando;
     - um processo por NF-e;
     - nenhuma presa a DU-E viva de produção.
   - Falhou → CONFLITO_NFE.
5. **Leitura com `FOR UPDATE` em `processos`** (`numero_due`, `atualizado_em`) e comparação com `normalizarNumeroDue`.
   - Diferente → CONFLITO_NUMERO.
   - Tudo certo → grava `numero_due_anterior`.
6. **Rascunho "exato"** só vale com `ambiente = 'producao'` e o mesmo conjunto. Nesse caso:
   - `tipo_adocao = RASCUNHO`;
   - guarda `estado_anterior_due`;
   - chama `adotarNoRascunho`.
   - Rascunho de validação fica de lado (índice por ambiente), e a adoção é NOVA.
   - Rascunho parcial de produção → RASCUNHO_PARCIAL.
7. **Adoção NOVA:**
   - `INSERT due` com:
     - `status = 'REGISTRADA'`, `numero`, `ambiente = 'producao'`;
     - `ruc` do DTO;
     - `crt_id` = único CRT comum (`:578-579`) conforme D-22, senão NULL;
     - `moeda` única (`:237`), senão NULL;
     - `declarante_cnpj`;
     - `json_retorno = {origem:'CONCILIACAO', lote, conciliacao_id, em}`;
     - `data_registro` vindo do evento "Registro" (`:1398-1399`).
   - `INSERT due_nfes`.
8. Chama `espelharNumeroDue`, depois `aplicarConsultaDueTx(c, …)`, e grava o evento `ADOTADA_POR_CONCILIACAO` (origem SISTEMA).
9. **`adotada_em = now()` da MESMA transação.** É o mesmo instante gravado em `processos.atualizado_em` (`:1061`) e em `due_eventos.criado_em` (default `now()`, `due_fase3_tenant.sql:145`).
10. UPDATE da linha para ADOTADA, com `due_id`, `tipo_adocao`, `adotada_em`.

**23505:** ROLLBACK, depois **nova transação** que relê no primário e marca a linha **PROPOSTA** como:
- **JA_ADOTADA** só se existir `due(numero = N, producao, viva)` com `due_nfes` idêntico;
- senão CONFLITO_INDICE ou RASCUNHO_PARCIAL.

#### Rotas e interface (D-16)
- `POST /api/due/conciliacao/consultar` e `POST /api/due/conciliacao/adotar {conciliacao_id}`, **registradas antes de qualquer `/:id`**.
- O botão antigo passa a se chamar "Procurar e trazer do Portal".
- Fallback de leitura do valor na lista quando `due_itens` estiver vazio.
- Retificação: já bloqueada. Se a origem nova for acrescentada às listas, acrescentar em `transmitidaAqui` **e** em `SQL_TRANSMITIDA_AQUI`.

#### Script `backend/scripts/conciliar-dues.ts` (D-23)
Flags:
- `--tenant`
- `--lote`
- `--numeros <arquivo>` (POR_NUMERO)
- `--ensaio` (só consulta)
- `--adotar` (adota as PROPOSTA do lote; 0 Portal)
- `--reverter [--numeros]`

Comportamento:
- usa os mesmos serviços;
- recusa rodar com `DUE_MOCK`;
- usa o próprio `flock` quando for chamado pelo cron;
- nunca imprime o segredo.
- O modo rotina (POR_NOTA, sem `--lote`) também nasce aqui, desligado por `conciliacao_modo`.

#### `reverterLote(lote, numeros?)` — **UMA transação**
- Advisory lock por número.
- Fora das janelas 08 e 09 UTC.
- **Somente sob ordem do dono.**

Por linha ADOTADA:
- **Tipo NOVA**
  - Restaura `numero_due` onde ele ainda for N (normalizado).
  - Restaura `atualizado_em` **somente se** ainda for igual a `adotada_em`.
  - Processo editado depois → não toca e reporta.
  - `DELETE due` por `due_id` + `json_retorno->>'conciliacao_id'`. O cascade remove `due_nfes` e `due_eventos`. `due_conciliacao.due_id` vira NULL.
- **Tipo RASCUNHO** — **nunca DELETE**
  - Restaura `estado_anterior_due`: `status = 'RASCUNHO'`, número NULL, `ruc`, `json_retorno`, `json_consulta`, situação, canal, datas, `ambiente`, `motivo_rejeicao`.
  - Apaga `due_eventos` com `due_id` dessa DU-E **e** `criado_em = adotada_em`.
  - Restaura `numero_due`.
- Marca REVERTIDA.

#### Mudança mínima em `consultar-dues.ts` (antes na F6)
- Só leitura.
- No início de cada empresa, ler as linhas LIMITE vigentes (tolerar 42P01) e preencher `pessoasBloqueadas` (`:41`).
- Assim a F4 já fica protegida do cron das 09:30 UTC.

#### Testes (`due-conciliacao.check.ts`, fixtures sem dados pessoais)

| # | Cenário | Esperado |
|---|---|---|
| 1 | Conjunto exato | ADOTADA |
| 2 | Nota que não é nossa | DIVERGENTE |
| 3 | Várias DU-E | VARIAS |
| 4 | DU-E cancelada | CANCELADA |
| 5 | Portal responde 204 | NAO_ENCONTRADA |
| 6 | Formato desconhecido | NAO_RECONHECIDA |
| 7 | Número com hífen igual | sem conflito |
| 8 | Número diferente | CONFLITO_NUMERO |
| 9 | Rascunho de produção exato | adoção RASCUNHO |
| 10 | Rascunho parcial | RASCUNHO_PARCIAL |
| 11 | Segunda linha do mesmo número | JA_ADOTADA provada |
| 12 | Corrida com `createDue` | CONFLITO_INDICE |
| 13 | Número já existe local | NUMERO_JA_LOCAL |
| 14 | Validação viva nos processos | adota NOVA, sem espelhar validação |
| 15 | `config_due.ambiente = 'validacao'` | consulta continua em produção |
| 16 | `DUE_MOCK` | recusa |
| 17 | Tenant sem chave | SEM_CREDENCIAL |
| 18 | LIMITE persistido | 0 chamadas, inclusive no `consultar-dues` |
| 19 | DTO vencido | EXPIRADA |
| 20 | Rotas | sem colisão |
| 21 | Retificar DU-E adotada | 409 |
| 22 | **Adotar 2× a mesma linha** (duplo clique e retry após timeout) | a 2ª responde sucesso sem gravar; a linha continua ADOTADA; a reversão continua achando a DU-E |
| 23 | NF-e deixa de ser a última AUTORIZADA entre consulta e adoção | CONFLITO_NFE |
| 24 | Operador edita `numero_due` concorrentemente | `FOR UPDATE` serializa; CONFLITO_NUMERO |
| 25 | **Reversão NOVA** | `numero_due` e `atualizado_em` restaurados; editado depois fica intacto e é reportado |
| 26 | **Reversão RASCUNHO** | linha `due` continua; eventos com `criado_em = adotada_em` removidos |
| 27 | Rascunho de validação nos mesmos processos | adoção NOVA |
| 28 | `deleteCrt` de CRT com DU-E adotada | 409 `CRT_COM_DUE` (comportamento registrado no D-22) |

**O que NÃO fazer:** chamar o Portal real; mexer em `createDue`, `registrarDue`, `sincronizarDue`, `informarRegistroDue`; criar `due_itens`.

**Saída:** 28 testes verdes; ensaio na tela do softhamdev; script testado nos modos ensaio, adotar e reverter.

**Aborto:** precisar do Portal real; diff fora do escopo; reversão não idempotente.

**Orçamento:** 190k tokens · 0 Portal · 6 rodadas de teste · 6 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: número errado em processo de produção
```

### Fase 3.5 — Deploy (nova)

**D-\* exigidos:** D-09 + **OK do dono para a janela de deploy**.

**Pré-condições**
- F2 aplicada e verificada nos 4 schemas (migration **antes**).
- F3 aprovada pelo revisor.
- Nenhuma NF-e em PROCESSANDO e nenhuma DU-E em REGISTRANDO.
- Fora das janelas 08 e 09 UTC.

**O que fazer**
1. Deploy pelo procedimento já usado (`scripts/deploy.sh` — conferir o uso; não inventar parâmetros).
2. Health-check.
3. **Smoke test, sem gastar cota:**
   - `GET /api/due/config` responde.
   - `POST /api/due/conciliacao/consultar` no **softhamdev** (sem chave) → SEM_CREDENCIAL, 0 chamadas.
   - `POST /api/due/<uuid>/consultar` continua indo ao `consultarDue` (sem colisão).
   - Com OK do dono, no servidor: `dist/scripts/conciliar-dues.js` existe (B-11) e `node dist/scripts/consultar-dues.js --ensaio` lista sem chamar o Portal.
4. Conferir `conciliacao_modo = DESLIGADA` nos 4 tenants.

**Reversão:** `git revert` dos commits + novo deploy. A migration é só aditiva e fica.

**Saída:** relatório com health-check, smoke e versão publicada.

**Aborto:** health-check falhou; erro 42P01/42703; colisão de rota.

**Orçamento:** 30k tokens · 0 Portal · 1 janela de 30 min · 1 tentativa (+1 depois de revert).

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: indisponibilidade em 3 tenants reais
```

### Fase 4 — Backfill da Colorado (até 30 DU-E, POR_NUMERO) — supervisionado

**D-\* exigidos:** D-01, D-14, D-15, D-20, D-22, D-23 + **B-01 respondido** + OK do dono para executar no servidor. O D-17 já está aprovado.

**Onde roda (D-23).** No **servidor de produção**, como usuário `nodejs`, a partir de `/home/jelastic/ROOT/aduanexp/backend`:
- `node dist/scripts/conciliar-dues.js --tenant colorado --lote BF-COLORADO-1 --numeros <arquivo da F0> --ensaio`, depois `--adotar`.
- Usa o **código publicado na F3.5**, a conexão do `.env` do servidor (primário) e a **chave de produção da Colorado guardada cifrada em `config_due`**, decifrada só dentro do processo.
- **Só GET ao Portal.** O segredo nunca é impresso.
- Cada execução no servidor exige OK do dono.
- Log em `../logs/conciliar-dues.log`.

**Pré-condições**
- Fase 3.5 OK.
- Nenhuma NF-e em PROCESSANDO.
- Operadores avisados.
- Fora de 08:00–10:00 UTC.

**Passos autorizados antes da frase de aprovação** (não tocam `processos` nem `due`)
- **(P1)** O `dba` cria `colorado._bkp_processos_numero_due_<data>`.
- **(P2)** `--ensaio`: 1 GET `numero-da-due` por DU-E, com 9 s de intervalo. **≤ 36 chamadas POR JANELA de hora.** Grava só `due_conciliacao`.
  - Se houver **mais de 3 não adotáveis** no ensaio → aborto do lote; volta ao humano.
- **(P3)** Relatório.

**PARADA OBRIGATÓRIA:** o humano precisa escrever "Aprovo adoção do lote BF-COLORADO-1".
- **Aprovação depois de 24 h do P2** (D-20) → as linhas ficam EXPIRADA. **Refazer o P2 em outra janela ou outro dia.** Nunca adotar DTO vencido.

**Adoção.** `--adotar`, 0 chamadas, uma DU-E por transação. **Na adoção, o lote ABORTA no PRIMEIRO resultado diferente de ADOTADA ou de JA_ADOTADA provada.**
- No aborto, as **k DU-E já adotadas permanecem** (são válidas e atômicas) e são reportadas.
- `reverterLote` só roda **sob ordem do dono**.

**Verificação**
- **(a)** Para cada DU-E:
  - `due_nfes` igual ao Portal;
  - viva, produção;
  - `numero_due` = N em todos os processos;
  - `ruc`, `crt_id` e `moeda` conforme a F3.
- **(b)** O total sem DU-E de produção cai de 371 para 1 (+ casos reportados). O baseline já trata os 2 textos livres.
- **(c)** Contra o baseline:
  - `bi.saude` sobe;
  - "em andamento" cai;
  - "Recentes" mudam;
  - **KPI principal inalterado**.
- **(d)** Os 14 processos das validações recebem os números de produção 26BR0021194171 e 26BR0015509417. As validações ficam intactas.
- **(e)** Pré-visualização de 2 MIC e 1 CRT antigos mostra a DU-E.
- **(f)** `consultar-dues --ensaio`: as averbadas de até 30 dias entram na fila semanal.
- **(g)** O memorando do baseline passa a trazer a DU-E certa.

**Ação → reação → contra-ação**
- PUCX-ER1001 → gravar LIMITE e parar.
- PLAT-ER2033 → esperar 70 s uma vez; repetiu → parar.

**Saída:** `outputs/fases/F4.md` e registro em `PLANO_DUE_E_DESPACHANTES.md`.

**Aborto**
- Ensaio com mais de 3 não adotáveis.
- Adoção: primeiro resultado ≠ ADOTADA ou JA_ADOTADA provada.
- Mais de 36 chamadas numa janela.
- 23505 não provado.
- KPI principal alterado.

**Orçamento:** 70k tokens · ≤ 36 chamadas por janela · no máximo 2 janelas (P2 refeito incluído) · 1 h por janela.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: DU-E errada em documento de fronteira
```

### Fase 5 — Avisos: Hub + MIC/CRT (só leitura; publicar depois da F4)

**D-\* exigidos:** D-02 (D-10 já vigente).

**O que fazer**
1. `sem_due` no `dashboard` (`processos.controller.ts:172-237`):
   - processo ativo;
   - última NF-e 7501 AUTORIZADA autorizada há **mais de 2 dias corridos** (conferir a coluna em `nfes_saida`);
   - `numero_due` vazio **e** (`chave_due` vazia **ou sem formato válido** — mesma regra de `ehChaveDue`, `shared/utils/due.ts:33`).
   - Isso evita que "RESTANTE DA NOTA FISCAL --" (17337, 17342) esconda uma pendência.
2. Linha nova em "Ação agora" do `HubPage.tsx`, sem redesenho.
3. `processos_sem_due` em `getMicPrint` (`mic.controller.ts:516`) e `getCrtPrint` (`crt.controller.ts:267`). Vazio no modo enlastre-branco.
4. Faixa de aviso nos modais. Imprimir continua habilitado.

**Fim de semana / feriado:** até 1 dia de alerta falso (ex.: NF-e de sexta com DU-E na segunda). Aceito.

**Saída:** prints; **nenhum `disabled` NOVO ligado a DU-E** (os `disabled={!d}` existentes não contam).

**Aborto:** mudança de layout existente; qualquer bloqueio.

**Orçamento:** 70k tokens · 0 Portal · 2 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: medium
```

### Fase 6 — Rotina diária (ENSAIO → AUTOMATICA) e crontab

**D-\* exigidos:** D-01, D-03, D-04 + **OK escrito do dono para editar o crontab**.

**O que fazer**
1. Ligar `conciliacao_modo = ENSAIO` na colorado. O script já existe desde a F3.
2. **Cadência:** NF-e sem DU-E de produção, autorizada até o dia anterior:
   - diária de D+1 a D+7;
   - semanal de D+8 a D+45;
   - depois só alerta e botão.
3. **Instalar no crontab sem modo interativo** (o dono autoriza nova leitura de `crontab -l` na hora):
   1. `crontab -l > ~/crontab_bkp_<data>.txt`
   2. `cp ~/crontab_bkp_<data>.txt ~/crontab_novo_<data>.txt`
   3. Acrescentar ao final o bloco `# >>> ADUANEXP-CONCILIA-DUE` … `# <<< ADUANEXP-CONCILIA-DUE <<<`. Linha: **`10 8 * * *`** (08:10 UTC = 05:10 BRT) + **o prefixo COPIADO LITERALMENTE da linha ADUANEXP-CONSULTA-DUE** lida nesse momento. Trocar **somente**:
      - `consultar-dues` → `conciliar-dues` no lock (`/tmp/aduanexp-concilia-due.lock`);
      - o script (`dist/scripts/conciliar-dues.js`);
      - o log (`../logs/conciliar-dues.log`).
      - **Não presumir** caminhos de `node` ou `flock`.
   4. `diff ~/crontab_bkp_<data>.txt ~/crontab_novo_<data>.txt` só pode mostrar as linhas do bloco novo.
   5. `crontab ~/crontab_novo_<data>.txt`
   6. `crontab -l | diff - ~/crontab_novo_<data>.txt` deve sair vazio.
4. Reversão: `crontab ~/crontab_bkp_<data>.txt`.

**Orçamento por janela.** Rotina ≤ 20 na janela 08 UTC; regime esperado de 4 a 10. O `consultar-dues` ≤ 40 na janela 09 UTC.

**Saída:** 7 execuções em ENSAIO conferidas; depois, reconfirmar o D-04 e passar a AUTOMATICA.

**Aborto**
- Proposta errada no ensaio.
- LIMITE com 5 chamadas ou menos.
- `diff` mostrando linha fora do bloco.
- Edição sem OK ou sem backup.

**Orçamento:** 60k tokens · ≤ 20 chamadas por dia × 7 · 2 h · 1 edição do crontab.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: bloquear o João; crontab compartilhado
```

### Fase 7 — Cosmos e Aquidaban (quando houver chave)

**D-\* exigidos:** D-07 + **autorização do dono para a chave daquele tenant** (nos moldes do D-17).

Repete F0 → scan de leitura POR_NOTA → F4 → ligar a F6.

**Orçamento do scan: ≤ 36 chamadas POR JANELA de hora e por pessoa**, alinhado ao D-01. Usa quantas janelas forem necessárias, fora de 08:00–10:00 UTC.

**Despacho**
```yaml
modelo: sonnet
esforco: high
```

---

## Cenários ação → reação → contra-ação

| # | Ação | Reação | Contra-ação |
|---|---|---|---|
| C1 | NF-e presa a um rascunho de produção | 23505 | Exato → adota no rascunho; parcial → RASCUNHO_PARCIAL (na F4, aborto). |
| C2 | `numero_due` digitado | `:1062` sobrescreveria | `FOR UPDATE` + normalização → CONFLITO_NUMERO. |
| C3 | Validação local (32954 / 33144) nos mesmos processos | Sem conflito | Adoção NOVA das de produção; as de validação ficam TESTE. |
| C4 | `createDue` concorrente | 23505 | Prova por releitura; senão CONFLITO_INDICE. |
| C5 | **Duplo clique ou retry depois de timeout** | Segunda chamada na mesma linha | Lock por número + `FOR UPDATE` + guarda: ADOTADA responde sucesso sem gravar. |
| C6 | NF-e muda entre a consulta e a adoção | — | Predicado `SQL_NFES_BASE` revalidado → CONFLITO_NFE. |
| C7 | Retificação no Portal depois | Conjunto desatualizado | D-19: reportar. |
| C8 | DU-E cancelada no Portal | Cron desfaz o espelho enquanto consulta | Botão Consultar. |
| C9 | NF-e cancelada depois | `due_nfes` viva | Reportar (B-10). |
| C10 | Fatura excluída | SET NULL | Nenhuma. |
| C11 | **Exclusão do CRT de uma DU-E adotada** | 409 `CRT_COM_DUE` (`crt.controller.ts:454-456`) | Comportamento padrão de DU-E (D-22). |
| C12 | Reversão com o cron no meio | — | Uma transação, fora de 08 e 09 UTC. |
| C13 | LIMITE às 08:10 e cron às 09:30 UTC | — | LIMITE persistido, lido pelo cron desde a F3.5. |
| C14 | Aprovação humana mais de 24 h depois do ensaio | DTO vencido | EXPIRADA; refazer o P2. |
| C15 | Aborto no meio da adoção | k adotadas | Mantém e reporta; reverte só sob ordem. |
| C16 | UTC × BRT trocado | Rotina no horário do João | Linha copiada; log do primeiro dia conferido. |

## Unknown unknowns

**Known knowns**
- lote de 30; 370 NF-e elegíveis; sem rascunho na colorado; ambiente `producao`;
- 2 textos livres em `chave_due`;
- 87 e 88 adotadas; validação ≠ produção;
- prazo e KPI principal não dependem disto;
- chave autorizada; DU-E em D0/D+1;
- crontab em UTC; memorando nunca sai sem DU-E.

**Known unknowns**
- B-01: limite real por funcionalidade;
- B-07: o Portal devolve DU-E cancelada?
- B-08: telas com `due_itens` vazio;
- B-10: cancelamento de NF-e com DU-E;
- B-11: build de `dist/scripts`;
- prefixo exato do crontab (lido na F6).

**Unknown knowns:** números do OEA (B-05).

**Unknown unknowns**
- DU-E com NF-e do Delphi;
- mudança de formato do Portal;
- DU-E com NF-e de dois tenants;
- mudança de crontab feita por outro app.

## Critérios de saída globais
- Colorado com ≤ 1 NF-e sem DU-E (+ reportadas).
- Rotina AUTOMATICA por 14 dias sem LIMITE.
- Avisos no ar.
- CONSULTAR e ADOTAR separados.
- Reversão testada.
- Revisor aprovou F3, F4 e F6.

## Critérios de aborto globais (param tudo e voltam ao arquiteto)
- DU-E espelhada em processo cuja NF-e não está nela.
- Validação espelhada.
- João bloqueado por 6 h ou mais.
- Reversão não atômica.
- Linha ADOTADA rebaixada.
- Crontab alterado fora do bloco.
- Mudanças em `registrarDue`, em `sincronizarDue` (além do invólucro) ou nos triggers.

## Instruções pro executor (frio)
1. Leia `CLAUDE.md`, este arquivo, `ledger.md` e `RISCOS.md`.
2. Confira os **D-\* exigidos** da fase no ledger.
3. Execute só a fase autorizada.
4. Escrita em tenant real só em:
   - F2;
   - F4 P1/P2, e a adoção só depois da frase de aprovação;
   - F6 no modo autorizado;
   - reversão sob ordem do dono.
5. Servidor (F3.5, F4, F6) e crontab (F6) **só com OK do dono a cada vez**. Horários em **UTC**.
6. Portal só em F4, F6, F7.
7. Banco via `dba`.
8. Se travar, consulte `RISCOS.md`.
9. Ao terminar: relatório, ledger atualizado, e PARE.

## Comandos
- **Iniciar:** "Leia o WAR-GAME.md (v2 rev.2). Não replaneje. Execute somente a Fase N, conferindo os D-* exigidos no ledger. Não avance sem autorização. Se encontrar falha, consulte RISCOS.md. Pare ao final e entregue relatório curto."
- **Travamento:** "A execução travou. Consulte WAR-GAME.md, RISCOS.md e ledger.md. Diga o risco, o sinal, a contra-ação e se continuamos, abortamos ou voltamos ao estrategista."
- **Rollback F4 (só sob ordem do dono):** "No servidor, com OK do dono: `node dist/scripts/conciliar-dues.js --tenant colorado --lote BF-COLORADO-1 --reverter [--numeros <arquivo>]`, fora de 08:00–10:00 UTC. Mostre antes e depois. Pare."
- **Rollback F6:** "`crontab ~/crontab_bkp_<data>.txt`; mostre `crontab -l` antes e depois. Pare."
- **Rollback F3.5:** "`git revert` dos commits da F1/F3 + deploy. Pare."

## Comandos de auditoria (revisor)
- **Rev.2:** "Confira os 14 ajustes da reauditoria (lock e guarda de estado, `SQL_NFES_BASE` na transação, `adotada_em = now()`, F4 coerente, D-* por fase, F3.5, crontab literal, LIMITE desde a F3, rascunho só de produção, D-22, `ehChaveDue`, F7 por janela, F0 pendente, `FOR UPDATE` em `processos`). Cite arquivo:linha."
- **F3:** "Refute `adotarConciliacao` (testes 22–28) e `reverterLote`."
- **F4:** "Prove os itens (a), (d), (g) e a reversão contra o `_bkp`."
- **F6:** "Prove que o `diff` do crontab só contém o bloco novo e que o LIMITE das 08 UTC impede chamadas às 09 UTC."

## Próxima ação recomendada (HUMANA)
1. Aprovar **D-01 a D-09, D-11 a D-16 e D-19 a D-23**. O D-17 já está aprovado; D-10 e D-18 já estão decididos.
2. Responder o **B-01** antes da F4.
3. Dar OK para a janela de deploy (F3.5) e, depois, para o crontab (F6).
4. Pedir ao revisor a reauditoria da rev.2.

A F0 pode seguir em andamento porque não exige D-*.
