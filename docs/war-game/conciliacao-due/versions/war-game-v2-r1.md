# WAR-GAME — Conciliação da DU-E com o Portal Único (AduanExp) — war-game-v2 (rev. 1)

> Plano do arquiteto (metade 1). A v1 foi reprovada e está guardada em `versions/war-game-v1.md`.
> Esta é a v2 com as respostas do dono de 30/11/2026 incorporadas. A próxima revisão será a v3; nada é sobrescrito.
> O executor lê este arquivo e não replaneja. Executa **uma fase por vez** e para no fim de cada uma.
> **Não execute ainda. Primeiro simule como este projeto pode falhar.**

## 0. Resumo executivo

### Fatos
Fonte: `docs/war-game/conciliacao-due/outputs/scan_state_2026-11-30.json`. Foram 62 chamadas ao Portal, nenhuma bloqueada por limite.
- **30 DU-E de PRODUÇÃO** da Colorado, todas `AVERBADA_SEM_DIVERGENCIA`.
- Elas cobrem **370 das 371** NF-e 7501 que estão sem DU-E no sistema.
- `so_no_portal = 0` em todas (nenhuma nota no Portal fora das nossas).
- Só a NF-e 17707 não tem DU-E no Portal.

Já adotadas à mão hoje, e fora das 30:
- fatura 87 → 26BR0021706210 (13 NF-e, averbada);
- fatura 88 → 26BR0021994925 (11 NF-e, registrada).

**Lote do backfill = 30 DU-E.**

Validação × produção nos mesmos processos:

| Processos | DU-E local de validação (fica como TESTE) | DU-E de produção (está no lote) | `numero_due` hoje |
|---|---|---|---|
| 17685–17694 | 26BR0000032954 (ACD_EM_PROCESSAMENTO, 10 NF-e) | 26BR0021194171 | NULL |
| 17418–17421 | 26BR0000033144 (REGISTRADA, 4 NF-e) | 26BR0015509417 | NULL |

### Respostas do dono (30/11)
- **Uso da chave de produção da Colorado autorizado** (D-17 aprovado). A chave foi fornecida pelo João.
- A DU-E é feita **no mesmo dia ou no dia seguinte** à NF-e. Isso move o alerta para N = 2 e a rotina para começar no dia seguinte (D-02, F6).
- **Nunca um memorando é entregue sem a DU-E.** Como o Memorando de Exportação lê `processos.numero_due` (`processos.controller.ts:2426-2458`), os memorandos dessas 370 NF-e não podem ter saído do sistema com DU-E. **O backfill destrava a emissão correta**; isso vira verificação na F4.
- **O agendador existe** (verificado pelo coordenador no servidor, em leitura, com OK do dono):
  - é o crontab do usuário `nodejs`; o servidor está em **UTC**;
  - `30 9 * * *` (09:30 UTC = 06:30 BRT) roda `flock -n /tmp/aduanexp-consulta-due.lock node dist/scripts/consultar-dues.js >> ../logs/consultar-dues.log`;
  - fica num bloco com marcadores `# >>> ADUANEXP-CONSULTA-DUE` … `# <<< ADUANEXP-CONSULTA-DUE <<<`;
  - roda desde 26/11 com "nada a consultar", porque não havia DU-E de produção com número;
  - a partir de 01/12 deve consultar a 88; a 87 entra na cadência semanal.

### O que o backfill não muda
- o **prazo do fim específico** (CTE em `processos.controller.ts:255-276`);
- o **KPI "exportados"** do Hub principal (`:483` = `nfe_ok`).

### O que o backfill muda
- filtro "só em andamento" dos memorandos (`:59-64`);
- "saúde" do BI (`:528-534`);
- checklist do processo (`:685`);
- `due_ref` (`:577`);
- espelho (`:2381`);
- **Memorando de Exportação** (`:2426-2458`): passa a trazer a DU-E certa;
- carta (`:2514-2546`);
- **"Últimas Atualizações" do Hub** (`HubPage.tsx:619,628`);
- MIC: campo 36 (`mic.controller.ts:566-575`) e sugestão (`:173-262`);
- CRT: "Documentos anexos" (`crt.controller.ts:292-302`) e sugestão (`:164-180`).

### Recomendação
1. Separar CONSULTAR (não grava nada de domínio) de ADOTAR.
2. Adoção enxuta, sem `createDue`.
3. Backfill da Colorado POR_NUMERO (≈ 30 chamadas).
4. Avisos com N = 2.
5. Rotina diária às 08:10 UTC, que começa no dia seguinte à NF-e.
6. Os outros tenants quando houver chave.

**Nenhum bloqueio** (D-10).

## 1. Contexto (verificado no código)

**Caminhos de adoção que já existem**
- "Informar" (`due-informar.ts:25-81`): só espelha o número com `producao === true` (`:34,:62`).
- "Procurar no Portal" (`due.controller.ts:1351-1424`): parte do rascunho, grava a origem `DESCOBERTA_NO_PORTAL` (`:1409`) e usa o ambiente da **configuração** (`:1361-1362`).

**Espelho do número no processo**
- `espelharNumeroDue` (`:1059-1065`) sobrescreve um `numero_due` diferente.
- `processos.numero_due` aceita hífen (`processos.controller.ts:766`). O número do Portal vem sem hífen (`:1376`).
- `normalizarNumeroDue` está em `due-informar.ts:18-21`.

**Unicidade**
- `due.viva` é coluna gerada; RASCUNHO conta como vivo (`db/due_por_crt_2026-11-24.sql:91-95`).
- Os índices de vivacidade são por ambiente (`:240-242`).
- `unq_due_numero` é global (`due_fase3_tenant.sql:66`).
- `createDue` não pega advisory lock (`:457-591`).

**Transação**
- `aplicarConsultaDue` recebe `TenantDB` e abre a própria transação (`:1227-1231`).
- `PoolClient` não tem `.transaction` (`config/database.ts:128-131,152-165`).

**Retificação.** DU-E adotada tem `xml_enviado` NULL, então `transmitidaAqui` é falso (`:945-948, :990-992`) e a retificação fica bloqueada (`:1002`).

**Rotas.** `/:id/consultar` (`due.routes.ts:47`) colide com `/conciliacao/consultar` se esta for registrada depois. Precedente: `:25`.

**Cron `consultar-dues`**
- Agendado no crontab do usuário `nodejs` às 09:30 UTC (06:30 BRT), com flock.
- Teto de 40 chamadas por pessoa (`:39`). O bloqueio fica só em memória (`:40-41`).
- Averbadas há no máximo 30 dias são consultadas 1 vez por semana (`:91-93`).

**Portal**
- Trava de 60 s em memória (`siscomex.client.ts:239-246`).
- `DUE_MOCK` responde `{due,ruc}` a qualquer GET (`:308-312`).
- `import-atributos-ncm.cjs` (crontab, 04:30 UTC) baixa um arquivo **público** (`:16,48`) e não tem código de autenticação (hipótese forte: não usa a chave do João).

**Faturas.** O DELETE de fatura está em `fatura.controller.ts:307`.

## 2. Objetivo
Toda NF-e 7501 autorizada cuja DU-E de produção exista no Portal com exatamente as mesmas NF-e fica:
- ligada a uma linha `due` de produção;
- com `processos.numero_due` preenchido em todos os processos.

Exigências: idempotente, auditável, sem dupla DU-E viva, dentro do orçamento, reversível de forma atômica. O que não pode ser adotado é reportado.

## 3. Público
- Operador (João, Amarildo, Rubens);
- gerente (Hub);
- executor barato sem contexto;
- revisor.

## 4. Stack
- Node + Express 4 + `pg` com SQL cru + zod.
- React 19 + Vite + axios.
- Um schema por tenant.
- Portal Único com chave de acesso PF (a do João, autorizada pelo dono).
- **Agendamento: crontab do usuário `nodejs`, servidor em UTC**, blocos com marcadores, `flock`, log em `backend/../logs/`.

## 5. Restrições
**Banco**
- Escrita só no primário. Locks e leituras pré-escrita com `/*NO LOAD BALANCE*/`.
- DDL só pelo `dba`, idempotente, com `SET lock_timeout = '3s'`.
- Ordem dos tenants: softhamdev → aquidaban → cosmos → colorado.
- Migration ANTES do deploy.

**Fiscal**
- Snapshot fiscal intocável; `json_retorno` só com COALESCE.
- Número de validação nunca é espelhado. O ambiente é fixo em `producao` e a adoção recusa qualquer outro.

**Operação**
- Nenhum bloqueio, incluindo FK (D-10).
- O segredo nunca aparece em log nem em resposta.

**Uso da chave (D-17, "com responsabilidade")**
- só GET;
- dentro do D-01;
- parar no primeiro PUCX-ER1001 ou PLAT-ER2033;
- nunca chegar a bloquear o João.

**Crontab = infraestrutura compartilhada** (outros apps SoftHam, como graficas e partscrm)
- editar só com OK do dono;
- antes, `crontab -l > ~/crontab_bkp_<data>.txt`;
- mexer só dentro do bloco com marcadores próprio.

## 6. Caminho crítico
F0 → F1 → F2 → F3 → **F4 (backfill)**. F5, F6 e F7 vêm depois. Cada fase pode parar sem piorar o sistema.

---

## Fases

### Fase 0 — Medição, baseline, fixação do lote e confirmação do cron (só leitura, zero Portal)

**O que será feito**
1. Ler o scan em `docs/war-game/conciliacao-due/outputs/scan_state_2026-11-30.json`. Esperado: 30 números, 370 chaves, `so_no_portal = 0`, 1 não encontrada.
2. **Cruzar o scan com a `due` local por `numero` e `ambiente` antes de fixar o lote:**
   - nenhum dos 30 números pode existir localmente;
   - 26BR0021706210 deve estar em produção, viva, com 13 NF-e e espelho em todos os processos;
   - 26BR0021994925 deve estar em produção, viva, com 11 NF-e e espelho em todos os processos;
   - 26BR0000032954 (10 NF-e) e 26BR0000033144 (4 NF-e) devem estar em validação, com `numero_due` NULL nos 14 processos;
   - número que já exista localmente sai do lote.
3. Para cada chave do lote, verificar:
   - é 7501 AUTORIZADA e a última do processo (`:250-253`);
   - o processo está ativo;
   - está livre em produção;
   - não há rascunho de produção vivo;
   - o `numero_due` coincide depois de `normalizarNumeroDue` nos dois lados.
4. Baseline:
   - `bi.saude`;
   - filtro "em andamento";
   - "Recentes" do Hub;
   - checklist da DU-E;
   - **1 Memorando de Exportação** de um memorando do lote, gerado em pré-visualização: confirmar que hoje sai sem DU-E.
5. **Confirmar o cron** (leitura no servidor, com OK explícito do dono): o `logs/consultar-dues.log` de **01/12 09:30 UTC (06:30 BRT)** deve mostrar a **88** consultada. A 87 não precisa aparecer: averbada só entra 7 dias depois do último `atualizado_em`, pela cadência semanal (`consultar-dues.ts:91-93`).
   - Se a 88 não foi consultada, registrar a causa (credencial, limite, erro). Não corrigir.

**O que NÃO será feito:** escrita, chamada ao Portal, código, edição do crontab.

**Suposições**
- Otimista: 30 de 30 limpas, e a 88 atualizada pelo cron.
- Pessimista: conflitos; a 88 falhou no cron, por exemplo credencial recusada às 06:30.

**Ação → reação → contra-ação**
- Conflito → classificar (CONFLITO_NUMERO, RASCUNHO_VIVO, NFE_NAO_ATUAL, NUMERO_JA_LOCAL) e levar ao humano.
- Cron falhou → registrar e seguir. A F4 não depende do cron; a F6 sim.

**Saída:** `outputs/fases/F0.md` com o lote fixado, o baseline (incluindo o memorando), a conferência das faturas 87/88 e das 2 validações, e o resultado do cron em 01/12.

**Aborto:** divergência de mais de 2 NF-e em relação ao scan; número do scan já presente localmente sem explicação; qualquer necessidade de escrita.

**Orçamento:** 40k tokens · 0 chamadas ao Portal · ≤ 20 SQL · 1 leitura de log · 45 min · 2 tentativas.

**Despacho**
```yaml
o_que: medição read-only
pior_passo: cruzamento scan × due com normalização
modelo: sonnet
esforco: medium
risco: baixo
```

---

### Fase 1 — Separar CONSULTAR de ADOTAR e criar `aplicarConsultaDueTx` (sem mudança visível)

**O que será feito**
1. Criar `consultarDuePorNota(ctx, chave, chamarPortal)`, função pura que não toca o banco.
2. Criar `adotarNoRascunho(c, dueId, consulta)` a partir de `:1397-1423`.
3. **`aplicarConsultaDueTx(c, dueId, json)`** com o corpo atual. `aplicarConsultaDue(db, …)` vira invólucro: `db.transaction(c => aplicarConsultaDueTx(c, …))`.
   - **Mudança PERMITIDA.** `sincronizarDue` (`:1307`) e `due.check` (`:323,325`) continuam verdes sem edição.
4. `procurarDueNoPortal` passa a compor as funções novas e chama `aplicarConsultaDueTx` dentro da transação. Isso fecha o achado A10.
   - A rota antiga continua.
   - O botão vira "Procurar e trazer do Portal".
5. Testes:
   - 8a–8l verdes sem mudar asserções;
   - espião que falha se `consultarDuePorNota` emitir INSERT, UPDATE ou DELETE.

**O que NÃO será feito:** rotas novas, migration, mudanças em `registrarDue`, `sincronizarDue` ou `informarRegistroDue`.

**Ação → reação → contra-ação:** se um teste exigir mudar asserção → abortar.

**Saída:** suítes verdes; diff restrito a `due.controller.ts` e ao rótulo do botão.

**Aborto:** o diff toca `registrarDue` ou `sincronizarDue` além do uso do invólucro.

**Orçamento:** 90k tokens · 0 Portal · 3 rodadas de teste · 2 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: regressão no único caminho de adoção em produção
```

---

### Fase 2 — Migration de auditoria (via `dba`)

**Tabela `due_conciliacao`**

| Grupo | Colunas |
|---|---|
| Identificação | `id`, `criado_em`, `origem` (BOTAO / ROTINA / BACKFILL), `usuario`, `lote`, `modo` (POR_NOTA / POR_NUMERO) |
| Vínculos (todas FKs ON DELETE SET NULL, indexadas) | `nfe_saida_id`, `fatura_agregada_id`, `due_id` |
| Portal | `numero_portal`, `ambiente` (CHECK = 'producao'), `chaves_portal` jsonb, `chaves_locais` jsonb, `json_portal` jsonb, `consultado_em` |
| Resultado | `resultado` (CHECK: ADOTADA, JA_ADOTADA, NAO_ENCONTRADA, DIVERGENTE, CANCELADA, VARIAS, CONFLITO_NUMERO, CONFLITO_INDICE, RASCUNHO_PARCIAL, NUMERO_JA_LOCAL, NAO_RECONHECIDA, ERRO_PORTAL, LIMITE, SEM_CREDENCIAL, REVERTIDA, PROPOSTA), `tipo_adocao` (NOVA / RASCUNHO), `adotada_em`, `chamadas`, `erro` |
| Reversão | `numero_due_anterior` jsonb, `estado_anterior_due` jsonb |
| Limite | `pessoa_hash` (sha256 de `chaveDaCredencial`), `bloqueado_ate` |

- Índice parcial `(pessoa_hash, bloqueado_ate) WHERE resultado = 'LIMITE'`.
- Índice para a cadência: `(nfe_saida_id, resultado, criado_em)`.

**Por que SET NULL**
- RESTRICT em `due_id` impediria `deleteDue` de um rascunho, e isso é bloqueio (D-10).
- CASCADE apagaria a auditoria e o `numero_due_anterior`.
- Em `fatura_agregada_id`, sem SET NULL o DELETE de fatura (`fatura.controller.ts:307`) falharia com 23503.

**`config_due.conciliacao_modo`**
- valores DESLIGADA / ENSAIO / AUTOMATICA, padrão DESLIGADA;
- `ADD COLUMN IF NOT EXISTS` com `SET lock_timeout = '3s'`;
- se der timeout, repetir fora do expediente (a retificação segura uma transação durante a chamada ao Portal, `:1497-1505`).

**Execução**
- Ordem: softhamdev → aquidaban → cosmos → colorado.
- Uma transação por tenant.
- "FK sem índice = 0".

**Reversão**
- `DROP COLUMN` é permitido.
- **`DROP TABLE due_conciliacao` é proibido** enquanto houver linha ADOTADA não revertida. Se for indispensável: `_bkp` antes e OK do dono.

**Detectar**
- a segunda execução não muda nada;
- `confdeltype = 'n'` nas 3 FKs;
- o app tolera 42P01 e 42703.

**Saída:** 4 schemas verificados; `db/due_conciliacao_<data>.sql` com a reversão.

**Aborto:** erro diferente de lock em tenant real.

**Orçamento:** 50k tokens · 0 Portal · 1 h · 2 tentativas por tenant (só em caso de lock).

**Despacho**
```yaml
modelo: sonnet (dba)
esforco: high
```

---

### Fase 3 — Adoção enxuta + endpoints CONSULTAR/ADOTAR (softhamdev, Portal injetado)

**`consultarConciliacao(db, entrada, chamarPortal, orcamento)`**
- **POR_NOTA** `{fatura_id | nfe_saida_id}`: cobertura por sementes (D-06), 1 chamada por nota + 1 por DU-E.
- **POR_NUMERO** `{numeros[]}`: 1 chamada `numero-da-due` por DU-E (backfill).
- Contexto `ambiente: 'producao'` literal e `carregarChave(db,'producao')`, nunca a configuração.
- `due_conciliacao.ambiente = ctx.ambiente`; o CHECK barra outro valor.
- Antes de chamar, verificar se há linha LIMITE vigente para o `pessoa_hash` (D-21).
- Grava só em `due_conciliacao` (PROPOSTA ou motivo da recusa, mais `json_portal`).

**`adotarConciliacao(db, conciliacaoId, usuario)`** — 0 chamadas ao Portal, 1 transação no primário:
1. Advisory lock.
2. Recusar se `ambiente ≠ 'producao'` ou se o DTO estiver vencido (D-20).
3. Revalidar **só localmente**, com `normalizarNumeroDue` dos dois lados:
   - rascunho exato → `tipo_adocao = RASCUNHO`, guardar `estado_anterior_due`, chamar `adotarNoRascunho`;
   - rascunho parcial → RASCUNHO_PARCIAL.
4. Adoção NOVA:
   - `INSERT due` com `status = 'REGISTRADA'`, `numero`, `ambiente = 'producao'`;
   - `ruc` do DTO;
   - `crt_id` = único CRT comum (`:578-579`), senão NULL;
   - `moeda` única (`:237`), senão NULL;
   - `declarante_cnpj`;
   - `json_retorno = {origem:'CONCILIACAO', lote, conciliacao_id, em}`;
   - `data_registro` do evento "Registro" (`:1398-1399`).
   - `INSERT due_nfes`.
5. Gravar `numero_due_anterior`, depois `espelharNumeroDue`.
6. `aplicarConsultaDueTx(c, …)`, evento `ADOTADA_POR_CONCILIACAO` (origem SISTEMA) e `adotada_em`.

**23505 nunca vira JA_ADOTADA automaticamente**
1. ROLLBACK.
2. Reler no primário.
3. JA_ADOTADA só se existir `due(numero = N, producao, viva)` com `due_nfes` idêntico.
4. Senão: CONFLITO_INDICE ou RASCUNHO_PARCIAL.

**Rotas (D-16):** `POST /api/due/conciliacao/consultar` e `POST /api/due/conciliacao/adotar {conciliacao_id}`, **registradas antes de qualquer `/:id`**, com teste.

**Retificação**
- Já bloqueada, porque `xml_enviado` é NULL.
- Se a origem `CONCILIACAO` for acrescentada às listas, acrescentar nas duas: `transmitidaAqui` e `SQL_TRANSMITIDA_AQUI`.
- Teste "retificar adotada → 409" como guarda.

**Lista de DU-E:** fallback de leitura do valor pelos itens do Portal quando `due_itens` estiver vazio.

**Testes (`due-conciliacao.check.ts`, fixtures sem dados pessoais)**
1. exata → ADOTADA
2. nota que não é nossa → DIVERGENTE
3. várias DU-E → VARIAS
4. DU-E cancelada → CANCELADA
5. Portal responde 204 → NAO_ENCONTRADA
6. formato não reconhecido → NAO_RECONHECIDA
7. número com hífen igual ao do Portal → sem conflito
8. número diferente → CONFLITO_NUMERO
9. rascunho exato → adoção sobre o rascunho
10. rascunho parcial → RASCUNHO_PARCIAL
11. repetição → JA_ADOTADA provada
12. corrida com `createDue` → CONFLITO_INDICE
13. número já existente localmente → NUMERO_JA_LOCAL
14. processos com DU-E de validação viva → adota em produção sem espelhar a validação
15. **`config_due.ambiente = 'validacao'`** → a consulta continua em produção
16. `DUE_MOCK` ativo → recusa
17. tenant sem chave → SEM_CREDENCIAL
18. LIMITE persistido → 0 chamadas
19. DTO vencido → recusa
20. rota não colide com `/:id/consultar`
21. retificação de adotada → 409

**`reverterLote(lote, numeros?)` — uma única transação** (advisory lock, `/*NO LOAD BALANCE*/`), fora de 09:00–10:00 UTC (janela do cron) e da janela da F6.
- **Adoção NOVA**
  - restaurar `numero_due` só onde ele ainda é N (normalizado);
  - restaurar `atualizado_em` só se ainda for igual a `adotada_em`; processo editado depois → reportar, não tocar;
  - `DELETE FROM due` por `due_id` e `json_retorno->>'conciliacao_id'` (o cascade leva `due_nfes` e `due_eventos`; `due_conciliacao.due_id` vira NULL).
- **Adoção sobre RASCUNHO**
  - **nunca DELETE**;
  - `UPDATE due` voltando `estado_anterior_due` (`status = 'RASCUNHO'`, número NULL, `ruc`, `json_retorno`, `json_consulta`, situação, canal, datas, `ambiente`, `motivo_rejeicao`);
  - apagar os `due_eventos` com `criado_em ≥ adotada_em`;
  - restaurar `numero_due`.
- Marcar REVERTIDA.
- Testar os dois tipos.

**Saída:** 21 testes verdes; ensaio na tela do softhamdev; reversão testada.

**Aborto:** precisar do Portal real; diff em `registrarDue` ou `sincronizarDue` além da F1; reversão não idempotente.

**Orçamento:** 170k tokens · 0 Portal · 6 rodadas de teste · 5 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: DU-E errada em processo de produção
```

---

### Fase 4 — BACKFILL da Colorado (lote de até 30 DU-E, POR_NUMERO) — supervisionado (D-14)

**Pré-condições**
- F0 a F3 concluídas e F3 reauditada.
- Migration aplicada antes do deploy.
- D-01, D-11 a D-16, D-20 e D-21 aprovados. **D-17 já aprovado** em 30/11.
- B-01 respondido.
- Nenhuma NF-e em PROCESSANDO.
- Operadores avisados para não criar DU-E.
- Fora de 09:00–10:00 UTC (cron) e de 08:00–09:00 UTC (F6, se já instalada).

**Antes da frase de aprovação, autorizados** (exceção à instrução 3; não tocam `processos` nem `due`)
- **(P1)** O `dba` cria `colorado._bkp_processos_numero_due_<data>` com `(id, numero, numero_due, chave_due, atualizado_em)`.
- **(P2)** Ensaio POR_NUMERO com os números fixados na F0: 1 GET `numero-da-due` por DU-E, 9 s de intervalo. Grava só em `due_conciliacao` (`lote = 'BF-COLORADO-1'`).
- **(P3)** Relatório por DU-E.

**PARADA OBRIGATÓRIA** até o humano escrever: "Aprovo adoção do lote BF-COLORADO-1".

**Adoção**
- `adotarConciliacao`, 0 chamadas novas.
- DTO válido por até 24 h para AVERBADA_* (D-20). Vencido → reconsultar só esses, dentro da folga.
- Uma DU-E por transação.
- **Qualquer resultado diferente de ADOTADA ou de JA_ADOTADA provada aborta o lote.**

**Verificação**
- **(a)** `due_nfes` igual ao Portal; DU-E viva, em produção; `numero_due` = N em todos os processos; `ruc`, `crt_id` e `moeda` conforme F3.
- **(b)** O total sem DU-E cai de 371 para 1 (mais os casos reportados).
- **(c)** Contra o baseline: `bi.saude` sobe, "em andamento" cai, "Recentes" mudam, o **KPI principal não muda**.
- **(d)** Os 14 processos das validações 26BR0000032954 e 26BR0000033144 recebem os números de produção 26BR0021194171 e 26BR0015509417. As validações ficam intactas.
- **(e)** Pré-visualização de 2 MIC e 1 CRT antigos mostra a DU-E.
- **(f)** `consultar-dues --ensaio`: averbadas de até 30 dias entram na fila semanal das 09:30 UTC.
- **(g)** **O Memorando de Exportação do baseline da F0 passa a trazer a DU-E certa em cada nota.** É o benefício confirmado pelo dono: a emissão destravada.

**Reversão:** `reverterLote` atômico.

**Ação → reação → contra-ação**
- PUCX-ER1001 → gravar LIMITE e parar o lote.
- PLAT-ER2033 → esperar 70 s uma vez; repetiu, parar.
- CONFLITO, 23505 não provado ou NUMERO_JA_LOCAL → abortar.

**Saída:** `outputs/fases/F4.md` (até 30 linhas, total de chamadas, verificações (a)–(g)) e registro no `PLANO_DUE_E_DESPACHANTES.md`.

**Aborto**
- mais de 36 chamadas;
- mais de 3 DU-E não adotáveis;
- 23505 não provado;
- KPI principal alterado.

**Orçamento:** 70k tokens · **≤ 36 chamadas** `numero-da-due` · 1 janela de até 1 h · no máximo 2 janelas.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: DU-E errada em documento de fronteira
```

---

### Fase 5 — Avisos: Hub + MIC/CRT (só leitura; publicar depois da F4)

1. No `dashboard` (`processos.controller.ts:172-237`), `sem_due` = processo ativo, cuja última NF-e 7501 AUTORIZADA foi autorizada há **mais de 2 dias corridos** (D-02), e com `COALESCE(NULLIF(numero_due,''),NULLIF(chave_due,'')) IS NULL` (mesmo predicado de `:63/:532`).
   - Retorna contagem e até 6 itens.
   - **Verificar o nome real da coluna de autorização** em `nfes_saida`.
2. Linha nova em "Ação agora" do `HubPage.tsx`, sem redesenho.
3. `getMicPrint` (`mic.controller.ts:516`) e `getCrtPrint` (`crt.controller.ts:267`) passam a devolver `processos_sem_due` (vazio no modo enlastre-branco).
4. Faixa de aviso nos modais (`MicPage.tsx:564-570`, `CrtPage.tsx:287-331`). Imprimir continua habilitado.

**Efeito de N = 2 em fim de semana e feriado**
- NF-e de sexta com DU-E só na segunda: o alerta aparece no domingo e é visto na segunda de manhã.
- A rotina das 08:10 UTC de segunda (05:10 BRT) ainda não acha a DU-E, porque o registro acontece no meio do dia. O alerta some na terça cedo ou antes, pelo botão.
- Resultado: **1 dia de alerta falso**. Aceitável por ser só aviso (D-10). Feriado prolonga da mesma forma.

**Saída:** prints das 3 telas. **Nenhum `disabled` novo ligado à DU-E** (os `disabled={!d}` já existentes em `CrtPage.tsx:331` e `MicPage.tsx:719` não contam).

**Aborto:** mudança de layout existente; qualquer bloqueio.

**Orçamento:** 70k tokens · 0 Portal · 2 h · 2 tentativas.

**Despacho**
```yaml
modelo: sonnet
esforco: medium
```

---

### Fase 6 — Rotina diária (ENSAIO → AUTOMATICA) e instalação no crontab

**O que será feito**
1. `backend/scripts/conciliar-dues.ts`, no molde do `consultar-dues.ts`:
   - modo POR_NOTA;
   - respeita `conciliacao_modo`;
   - `pg_try_advisory_lock` por tenant;
   - orçamento por pessoa (D-01);
   - verifica LIMITE persistido antes de cada pessoa;
   - PUCX-ER1001 → grava LIMITE e marca a pessoa em todas as empresas;
   - PLAT-ER2033 → encerra a empresa;
   - recusa rodar com `DUE_MOCK` ativo.
2. **Cadência (revista com o B-03).** Entram NF-e sem DU-E de produção:
   - **autorizadas até o dia anterior (a partir de D+1)**: consulta diária até D+7;
   - de D+8 a D+45: 1 vez por semana;
   - depois de D+45: só alerta e botão.
   - Exemplo: a NF-e de hoje com DU-E feita hoje é encontrada amanhã às 05:10 BRT, antes do alerta de D+2.
3. **Mudança mínima permitida em `consultar-dues.ts`:** só leitura das linhas LIMITE vigentes no início de cada empresa, preenchendo `pessoasBloqueadas` (`:41`).
4. **Instalação no crontab do usuário `nodejs`** (D-03) — **passo de infraestrutura compartilhada, exige OK escrito do dono:**
   - backup antes: `crontab -l > ~/crontab_bkp_<data>.txt`;
   - novo bloco com os marcadores próprios `# >>> ADUANEXP-CONCILIA-DUE` … `# <<< ADUANEXP-CONCILIA-DUE <<<`;
   - linha `10 8 * * * cd /home/jelastic/ROOT/aduanexp/backend && /usr/bin/flock -n /tmp/aduanexp-concilia-due.lock /usr/bin/node dist/scripts/conciliar-dues.js >> ../logs/conciliar-dues.log 2>&1`;
   - **08:10 UTC = 05:10 BRT**;
   - não tocar nenhuma outra linha (há blocos de outros apps e os blocos ADUANEXP-CONSULTA-DUE e ADUANEXP-ATRIBUTOS-NCM);
   - conferir depois do deploy que `dist/scripts/conciliar-dues.js` existe (hipótese: o build compila `scripts/` como faz com `consultar-dues`);
   - reversão: remover o bloco ou restaurar o backup.

**Orçamento diário estimado, por pessoa (Colorado)**
- Volume histórico: ≈ 3,4 NF-e por dia e 1 DU-E a cada ≈ 3,8 dias (30 DU-E em ≈ 115 dias; 12,5 NF-e por DU-E).
- Em regime, a rotina faz **≈ 4 a 10 chamadas por dia**: sementes do dia anterior mais as ainda não encontradas até D+7, mais 1 por DU-E achada, mais a cauda semanal.
- Teto: **20**.
- Somado ao `consultar-dues` (≤ 40, que depois da F4 inclui as averbadas de até 30 dias semanalmente), o total fica ≤ 60 por dia, em janelas de hora diferentes (08 e 09 UTC).

**Saída:** 7 execuções em ENSAIO conferidas pelo humano; depois, reconfirmar o D-04 e ligar AUTOMATICA.

**Aborto**
- proposta errada no ensaio;
- LIMITE com 5 chamadas ou menos;
- edição do crontab sem OK ou sem backup.

**Orçamento:** 90k tokens · ≤ 20 chamadas por dia × 7 · 3 h · 2 tentativas · 1 edição de crontab.

**Despacho**
```yaml
modelo: sonnet
esforco: high
risco: bloquear o João; mexer em crontab compartilhado
```

---

### Fase 7 — Cosmos e Aquidaban (quando houver chave)
- Repetir: F0 → scan de leitura (POR_NOTA, ≤ 70 chamadas por janela) → F4 → ligar o modo na F6.
- Sem chave: SEM_CREDENCIAL (D-07). O alerta da F5 funciona do mesmo jeito.
- Antes de usar a chave de outro tenant, nova autorização do dono, aos moldes do D-17.

**Despacho:** sonnet, esforço high.

---

## Cenários ação → reação → contra-ação

| # | Ação | Reação | Contra-ação |
|---|---|---|---|
| C1 | NF-e presa a um rascunho de produção | 23505 | Rascunho exato → adota no rascunho; parcial → reporta (aborto na F4). |
| C2 | `numero_due` digitado | Seria sobrescrito (`:1062`) | Normaliza; diferente → CONFLITO_NUMERO. |
| C3 | 17685–17694 e 17418–17421 têm validação local (32954 / 33144) | Sem conflito (índice por ambiente) | Adota as de produção 1194171 / 15509417; as de validação ficam TESTE. |
| C4 | `createDue` concorrente | 23505 | Prova por releitura, senão CONFLITO_INDICE. |
| C5 | Retificação no Portal depois da adoção | Conjunto de NF-e fica desatualizado | D-19: detectar e reportar. |
| C6 | DU-E cancelada no Portal | `sincronizarDue` desfaz o espelho enquanto consultar (`:1321-1323`) | Botão Consultar. |
| C7 | NF-e cancelada depois | `due_nfes` continua viva | Reportar (B-10). |
| C8 | Fatura editada ou excluída | Sem efeito; FK SET NULL | Nenhuma. |
| C9 | Reversão com o cron no meio | — | Uma transação, fora das janelas 08 e 09 UTC. |
| C10 | LIMITE às 08:10 UTC e cron às 09:30 UTC | Contadores em memória separados | LIMITE persistido e lido pelos dois. |
| C11 | Restart no meio | Transação desfeita | Rerun; JA_ADOTADA só com prova. |
| C12 | Execução de 01/12 consulta a 88 e acha credencial recusada | 88 parada | Registrar na F0; corrigir é decisão humana. |
| C13 | Horário pensado em BRT e escrito em UTC (ou o contrário) | Rotina na hora do João | Ledger fixa 08:10 UTC; F6 confere o log no primeiro dia. |

## Unknown unknowns
- **Known knowns:**
  - lote de 30;
  - faturas 87/88 adotadas;
  - validação ≠ produção;
  - prazo e KPI principal não dependem de `numero_due`;
  - chave autorizada;
  - DU-E em D0/D+1;
  - crontab em UTC, `consultar-dues` às 09:30 UTC;
  - memorando nunca sai sem DU-E.
- **Known unknowns:**
  - limite real por funcionalidade (B-01);
  - se o uso manual do João soma ao da API (é a mesma pessoa, então é provável);
  - se a busca por nota lista DU-E canceladas (B-07);
  - se as telas aguentam `due_itens` vazio (B-08);
  - se o build compila o script novo.
- **Unknown knowns:** números do OEA (B-05).
- **Unknown unknowns:**
  - DU-E com NF-e do Delphi legado;
  - mudança de formato do Portal;
  - DU-E com NF-e de dois tenants;
  - mudança de crontab feita por outro app da conta compartilhada.

## Critérios de saída globais
- Colorado com ≤ 1 NF-e sem DU-E, mais as reportadas.
- Rotina em AUTOMATICA há 14 dias sem LIMITE.
- Avisos no ar.
- Consultar separado de adotar.
- Reversão testada.
- Revisor aprovou F3, F4 e F6.

## Critérios de aborto globais
Qualquer um destes: parar tudo e voltar ao arquiteto.
- DU-E espelhada em processo cuja NF-e não está nela;
- número de validação em `numero_due`;
- bloqueio de 6 h ou mais do João;
- reversão não atômica;
- crontab alterado fora do bloco próprio;
- mudança em `registrarDue`, `sincronizarDue` (além do invólucro) ou nos triggers.

## Instruções pro executor (frio)
1. Leia `CLAUDE.md`, este arquivo, `ledger.md` e `RISCOS.md`.
2. Execute **só** a fase autorizada.
3. Escrita em tenant real só em:
   - F2;
   - F4 P1/P2 e, depois da frase de aprovação, a adoção;
   - F6 no modo autorizado;
   - reversão sob ordem expressa.
4. **Crontab só na F6, com OK escrito do dono e backup antes.**
5. Portal só na F4, F6 e F7.
6. Horários do servidor em **UTC**.
7. Banco via `dba`.
8. Se travar, vá ao `RISCOS.md`.
9. Ao terminar: relatório, ledger atualizado, e PARE.

## Comandos
- **Iniciar:** "Leia o WAR-GAME.md (v2 rev.1). Não replaneje. Execute somente a Fase 0. Não avance sem autorização. Se encontrar falha, consulte RISCOS.md. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a Fase N aprovada. Não pule critérios de saída. Não altere D-* sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte WAR-GAME.md, RISCOS.md e ledger.md. Diga o risco, o sinal, a contra-ação e se continuamos, abortamos ou voltamos ao estrategista."
- **Rollback (F4):** "Execute `reverterLote('BF-COLORADO-1', [<números>])` numa única transação, fora das janelas 08 e 09 UTC. Mostre antes e depois. Pare."
- **Rollback (F6):** "Restaure o crontab a partir de `~/crontab_bkp_<data>.txt`, ou remova só o bloco ADUANEXP-CONCILIA-DUE. Mostre `crontab -l` antes e depois. Pare."

## Comandos de auditoria (revisor)
- **Plano:** "Reaudite a v2 rev.1 contra os 14 achados e as respostas do dono. Procure: número errado em processo; validação espelhada; 23505 tratado como sucesso; reversão com estado intermediário; FK que bloqueia; horário UTC/BRT trocado; edição do crontab fora do bloco. Cite arquivo:linha."
- **F3:** "Refute `adotarConciliacao` e `reverterLote` (corrida com `createDue`, rascunho, hífen, configuração em validação, DTO vencido, colisão de rota, DUE_MOCK, LIMITE)."
- **F4:** "Prove (a) cada `numero_due` do lote ↔ DU-E do Portal contém a NF-e; (b) 26BR0000032954 e 26BR0000033144 intactas e nunca espelhadas; (c) a reversão volta ao `_bkp`; (g) o memorando traz a DU-E certa."
- **F6:** "Simule LIMITE às 08:10 UTC e prove que o `consultar-dues` das 09:30 UTC não chama a mesma pessoa; confira o crontab: só o bloco novo mudou."

## Próxima ação recomendada (HUMANA)
1. Aprovar D-01, D-02, D-03, D-11 a D-16, D-20 e D-21 (o D-17 já está aprovado).
2. Responder o B-01 antes da F4.
3. Pedir ao revisor a reauditoria desta versão.
4. Liberar a Fase 0.
