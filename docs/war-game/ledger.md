# ledger.md — bloqueios, indefinições e decisões humanas

> Tudo que está indefinido, bloqueando, ou que exige uma decisão que **NÃO é da IA**. O executor
> consulta este arquivo antes de improvisar. Nada aqui vira código sem o humano responder.
>
> Rodada corrente: `WAR-GAME-pre-golive-2026-07-29.md` (v1).
> Rodada anterior: `WAR-GAME-revisao-geral-2026-07-19.md` (D-01..D-07, fechada — numeração D-*
> daquela rodada é independente desta).

## Bloqueios / indefinições

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-01 | Confirmar se os índices do war game de 19/07 (`unq mic.numero`, `unq crt.numero`, `unq mic_nfes_saida(nfe_saida_id)`, `unq fornecedores(cnpj)`, `idx_nfes_saida_processo_ativo`) estão realmente aplicados nos 3 tenants | A severidade de A-09/A-10 depende disso — sem os uniques, viram ALTO (duplicata em vez de erro) | Fase 3 (A-08) | Assume-se aplicados (o doc de 19/07 afirma, e o `softhamdev` recebeu ao vivo) | Achar que está protegido e não estar | Rodar `SELECT indexname FROM pg_indexes WHERE schemaname=$1` por tenant e comparar — posso rodar? (é read-only) |
| B-02 | A NT vigente (2025.002 v1.40) aceita `exportInd/nRE` quando a operação é amparada por DU-E? | A-16: `nfe-export-payload.ts:73` aplica `clean()` (só dígitos) num identificador alfanumérico — `19BR0000056196` vira `190000056196` | Frente reforma tributária | Nenhuma — hipótese não promovida a fato | Snapshot fiscal imutável gravado com identificador que não corresponde a nada | **Contador/despachante:** com DU-E, o que vai no `detExport`? |
| B-03 | `processos.status` e `memorandos.status` (`char(1)`) têm semântica pretendida? Nenhum controller lê ou escreve | Seria o lugar natural do travamento pós-emissão (D-02) | Fase 1 | Assume-se campo morto; a guarda consulta `nfes_saida` diretamente | Reimplementar um conceito que já existia | **Dono:** existe "processo fechado" na operação da Colorado? |
| B-04 | A Colorado (e a Cosmos) cumprem os requisitos do art. 82 da LC 214/2025 para a **suspensão** na exportação indireta? (OEA, PL ≥ R$ 1 mi, DTE, ECD, regularidade fiscal) | Se não cumprirem, não há suspensão — o fornecedor tributa normal e o custo da operação muda | Fora do war game (negócio) | Nenhuma | Modelar um regime tributário que não se aplica | **Contador:** cumprimos os requisitos? |
| B-05 | Achados A-09..A-20 (MÉDIO/BAIXO) do relatório do arquiteto **não** passaram pela refutação do revisor | Podem conter falso-positivo como o A-03 (que foi refutado) | Pós-corte | Tratados como **hipóteses**, não fatos | Gastar tempo corrigindo o que não é bug | Vale rodar o revisor sobre eles depois do dia 1º? |
| B-06 | Módulos `financeiro`, `livro-caixa`, `config`, `cadastros`, `email`, `fiscal` e `scripts/deploy.sh` **não foram auditados** nesta rodada | Cobertura parcial não é cobertura | — | Nada se afirma sobre eles | Achar que o sistema inteiro foi revisado | Auditar numa 2ª rodada? |
| B-07 | Residual de 19/07 ainda aberto por declaração: `estornoBaixaPagar` sem lock; reaper de DU-E órfã em `REGISTRANDO` por hard-crash | Herdados, não re-verificados aqui | — | Seguem abertos | — | Entram em alguma fase? |

## Decisões humanas (D-*)

Toda decisão estratégica. **Nenhuma é da IA.** Aprovação no formato:
`Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`

| ID | Decisão | Opções (a/b/c) | Recomendação | Status | Aprovado por / quando |
|---|---|---|---|---|---|
| D-01 | **A-02** — valor fiscal transmitido ≠ valor conferido | (a) assert que aborta a emissão **+** unificar a fórmula (payload leva `vDesc`/`vOutro`, recompute soma frete, espelho alinhado) · (b) só o assert agora, unificação depois · (c) não mexer | **(a)** — mas se o tempo apertar, (b) já impede o dano | ✅ **APROVADA (a)** | Dono · 2026-07-29 ("pode seguir para o pacote no-go agora") |
| D-02 | **A-01** — processo editável após NF-e autorizada | (a) estado terminal com 409 nos 5 endpoints + trava no frontend · (b) só avisar na tela · (c) não mexer | **(a)** — menor custo e maior retorno da lista | ✅ **APROVADA (a)** | Dono · 2026-07-29 (idem) |
| D-03 | **A-04** — `processos.numero` sem UNIQUE | (a) unique index + próximo número com lock + `23505`→409 · (b) só o unique index · (c) migrar numeração para `numeracao_fiscal` (ver A-18) | **(a)**; (c) é decisão maior, fica pro pós-corte | ✅ **APROVADA (a)** | Dono · 2026-07-29 (idem) |
| D-04 | **A-06** — Venda Local não existe no backend | (a) implementar mínimo (cabeçalho + itens + consumo `INTERNO` com `FOR UPDATE`) · (b) assumir baixa fora do sistema, tirar do menu e documentar que `qtd_em_estoque` significa "não-exportado" · (c) adiar sem decidir | **Sua.** Peso novo: sob a LC 214/2025 a redestinação ao mercado interno **torna exigível o IBS/CBS suspenso**, e o responsável é a comercial exportadora — deixou de ser relatório gerencial e virou fato gerador | **pendente** | |
| D-05 | **A-08** — templates de tenant sem as correções de 19/07 | (a) consolidar nos arquivos-fonte + `db/hardening_atual.sql` idempotente obrigatório no provisionamento · (b) manter o clone via `pg_dump` do `softhamdev` como único caminho e documentar · (c) nada | **(a)** — mas é pós-corte; nenhum tenant novo está previsto | **pendente** | |
| D-06 | Ordem de execução das fases | (a) Fase 0 (A-02) → Fase 1 (A-01) → Fase 2 (A-04), conforme o revisor · (b) A-01 primeiro, conforme o arquiteto | **(a)** — A-02 é o único que dispara em **uso normal**, sem concorrência e sem rejeição da SEFAZ que avise | ✅ **APROVADA (a)** | Dono · 2026-07-29 (implícita na aprovação do pacote no-go) |

## 🔖 PONTO DE RETOMADA (2026-07-29, fim do dia)

Três coisas paradas esperando o dono — **nenhuma perdida, nenhuma em andamento**:

1. **Deploy da Fase 0** — código pronto e verificado (`tsc` exit 0), **não subiu**. Recomendação: subir junto com as Fases 1 e 2 (um deploy, um health-check) em vez de três idas ao servidor.
2. **Fase 1 (D-02 · A-01)** — aprovada pelo dono, **não iniciada**. Antes de codar é preciso fechar o `B-03`: confirmar o **domínio real de `nfes_saida.status`**. Assumir errado = guarda que nunca dispara (falso negativo, pior desfecho). É leitura de código.
3. **R-06 (reforma tributária / rejeição 1115)** — risco de **maior probabilidade** da tabela e **fora de todas as fases**. Se a SEFAZ-MS já rejeita NF-e sem grupo IBS/CBS em homologação (obrigatório desde 01/07/2026 para CRT 3), as três correções deste war game protegem um fluxo que não roda em 01/08. Teste proposto e **não autorizado**: emitir uma 7501 no `softhamdev` e ler o `cStat`. Detalhes na memória `retomar_reforma_tributaria`.

## Log de execução (Metade 2)

| Fase | Decisão | Status | Data | Resultado |
|---|---|---|---|---|
| Fase 0 | D-01 (A-02) | ✅ **CONCLUÍDA — código; não deployada** | 2026-07-29 | Fórmula única `vNF = vProd − vDesc + vOutro + vFrete` nos 3 pontos + assert 409 `DIVERGENCIA_TOTAIS` antes da reserva em `nfes_saida`. Arquivos: `nfe-export-payload.ts:62-66,111-116,188`, `processos.controller.ts:417-429,610,690-691,694-706`. Espelho conferido, **não** precisou de alteração. `tsc --noEmit` exit 0 (verificado). Sem backfill do histórico (R-01 evitado por construção: recompute só roda quando o processo é tocado). Verificação extra: as 5 rotas de escrita chamam `recomputeProcessoTotais` (incl. `updateProcesso:313`, após o upsert de `processo_volumes`) → o assert não dispara em caso legítimo. |
| Fase 1 | D-02 (A-01) | ✅ **CONCLUÍDA — código; não deployada** | 2026-08-01 | Helper `processoTemNfeAtiva` com o predicado **idêntico** ao do índice F1 (`tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO')`). 7 pontos de guarda → 409 `PROCESSO_COM_NFE_ATIVA`: `vincularItens:533`, `importarXmlNoProcesso:558`, `updateConsumo:1041`, `updateItemProcesso:1074`, `desvincularItem:1122`, e `updateProcesso:301` (estreita — só `numero_nota`, com normalização `Number` dos dois lados). `getProcesso`/`listProcessos` devolvem `bloqueado_fiscal`; frontend desabilita 🗑/Importar/Vincular e o modal do item. NF-e `REJEITADA`/`ERRO`/`CANCELADA`/`PENDING_ACBR` **não travam** (R-02 evitado). `tsc` backend e frontend exit 0 (verificado). |
| Fase 2 — banco | D-03 (A-04) | ✅ **APLICADA nos 3 tenants** | 2026-08-01 | `CREATE UNIQUE INDEX unq_processos_numero ON processos (numero)` em `softhamdev`, `colorado`, `cosmos`. Rodado no **primário** (`pg_is_in_recovery=false` confirmado antes). Checagem prévia: **0 duplicatas** nos 3 (processos: softhamdev 0, colorado 0, cosmos 1). Reversível: `DROP INDEX <schema>.unq_processos_numero`. |
| Fase 2 — código | D-03 (A-04) | ✅ **CONCLUÍDA — código; não deployada** | 2026-08-01 | `pg_advisory_xact_lock(hashtext(current_schema()\|\|':processos_numero'))` em `createProcesso:358`, **antes** do `MAX(numero)+1` da linha 359, na mesma transação (lock por tenant, liberado no commit). `23505` → 409 `NUMERO_PROCESSO_DUPLICADO`; idem `createMemorando` → 409 `NUMERO_MEMORANDO_DUPLICADO`. **DDL persistido** em `db/fix_golive_2026-08-01.sql` (novo) **e** em `db/fase1_nucleo.sql:216` — para não repetir o A-08 (correção viva que nunca entrou nos arquivos). `tsc` exit 0 (verificado). |

### 🟠 RESIDUAL do A-04 — descoberto na execução da Fase 2 (2026-08-01)

**O número transmitido à SEFAZ não é `processos.numero`.** É `numero_nota || numero`
(`processos.controller.ts:695` → payload em `:733`). O `UNIQUE` criado protege **só** `numero`;
**`numero_nota` não tem unique em nenhum `db/*.sql`** (varredura confirmada).

→ Dois processos com `numero` distinto podem transmitir o **mesmo nNF** se alguém preencher
`numero_nota` (campo "Nº Nota Export." da tela). **O D-03 fecha ~80% do A-04.**

**✅ RESOLVIDO em 2026-08-01** (aprovado pelo dono: *"o numero da nota deve ser indice unico"*):
```sql
CREATE UNIQUE INDEX IF NOT EXISTS unq_processos_numero_nota
  ON processos (numero_nota) WHERE numero_nota IS NOT NULL;
```
Aplicado nos 3 tenants no primário (0 preenchidos, 0 duplicatas). Persistido em
`db/fix_golive_2026-08-01.sql` e `db/fase1_nucleo.sql`. Código: `updateProcesso` traduz `23505` →
409 `NUMERO_NOTA_DUPLICADO` (sem isso o operador levava 500 cru e perdia o formulário).

Relaciona-se com **A-18** (`numeracao_fiscal` é tabela zumbi) — a decisão de fundo sobre de onde sai
o número da NF-e **continua aberta**: ter dois campos com semântica de "número da nota" (`numero` e
`numero_nota`) é a causa-raiz deste residual.

---

## 🚀 DEPLOY — 2026-08-01 (autorizado pelo dono: *"faça um deploy apenas"*)

**Um único deploy** carregando Fases 0, 1 e 2 (código). `bash scripts/deploy.sh` →
staging → backup → swap atômico → health-check → **DEPLOY-OK**. `softham-aduanexp` online (pm2 id 6).
Verificação independente: `HTTP 200` em 0,27s em https://www.aduanexp.com.br.

**Estado do banco no momento do deploy:** `unq_processos_numero` e `unq_processos_numero_nota`
já aplicados nos 3 tenants — banco protegido **antes** de o código subir, sem janela de exposição.

### ⏭️ Próximo passo combinado: UAT manual no `softhamdev`
Montar **um processo completo** ponta a ponta (entrada → processo → NF-e 7501 → MIC).
Motivo: `colorado` tem **0 processos** e `softhamdev` **0** — o sistema entra em operação sem nunca
ter tido um processo montado de ponta a ponta. As correções de hoje blindam contra os bugs
**encontrados**; não contra o que ninguém exercitou.

## Log de mudanças de versão

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v1 | 2026-07-29 | Plano inicial da rodada pré-go-live. 8 achados verificados (5 confirmados, 2 parciais, 1 refutado); 3 fases no caminho crítico; 7 riscos; 7 bloqueios; 6 decisões | Corte de operação definitiva em 01/08/2026 |
