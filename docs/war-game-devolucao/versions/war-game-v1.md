# WAR-GAME — Módulo de Devolução de Compra (NF-e 55, finNFe=4)

> **Não execute ainda. Primeiro simule como este projeto pode falhar.**
> Documento de PLANEJAMENTO. Nada aqui foi implementado. A execução só começa depois do gate
> humano com aprovação dos D-* do `ledger.md`.

- **Versão:** v1 · 2026-08-17 · estrategista: Opus 5 (esforço alto)
- **Gate:** ⛔ NÃO APROVADO — aguardando D-01 (contador) e D-02/D-03/D-04 (dono)

---

## 1. Contexto

O AduanExp é o ERP de exportação da SoftHam, em PRODUÇÃO em duas empresas reais (Colorado e
Cosmos). Emite NF-e de **exportação** (CFOP 7501, indireta) e controla o estoque de mercadoria
comprada com fim específico.

Em 17/08/2026 apareceu o primeiro caso de **devolução de compra**: a Colorado precisa devolver
mercadoria à ASTRA S/A. O dono classificou como **constante no ramo** — não é exceção, é
capacidade que falta.

**Nota-piloto:** ASTRA S/A (Jundiaí/SP · CNPJ 50949528001232) → COLORADO (Ponta Porã/MS ·
CNPJ 01524628000159), NF-e 2.344.729, chave `35260750949528001232550010023447291951050517`,
emitida 14/07/2026, R$ 20.738,88.

| Grupo | Itens | CFOP | ICMS | Observação |
|---|---|---|---|---|
| A | 5 | 6101 | ICMS00 · CST 00 · orig 5 | tributado integral |
| B | 13 | 6401 | ICMS10 · CST 10 · orig 5 | **com Substituição Tributária** |

Totais: vProd 17.913,31 · vBC 17.913,31 · vICMS 1.253,93 · **vBCST 21.442,49 · vST 2.674,53** ·
vIPI 151,04 · vPIS 274,88 · vCOFINS 1.266,10 · **vNF 20.738,88**. Grupo IBS/CBS presente
(CST 000) — reforma tributária.

## 2. Objetivo

Dar ao AduanExp a capacidade de **emitir devolução de compra** a partir de uma nota de entrada já
importada: escolher itens e quantidades (total ou parcial), espelhar os impostos da origem, gerar
`NFref`, transmitir via ACBr e **dar baixa correta no estoque** sem quebrar a reconciliação.

## 3. Público

Operador fiscal da Colorado/Cosmos — não é desenvolvedor. Precisa de tela que **impeça** o erro,
não que o denuncie depois.

## 4. Stack

Backend Node + Express 4 + `pg` SQL cru + zod · Frontend React 19 + Vite + TS · Postgres
multi-tenant schema-per-tenant · emissão via **ACBr API REST** (`POST /nfe`, status em
`autorizacao.codigo_status`) · padrão RepOne.

## 5. Restrições invioláveis

1. **Regra 4 (exceção fiscal):** snapshot da NF-e emitida e XML da nota de entrada preservados
   COMO EMITIDOS. Nunca normalizar via JOIN.
2. **Cadeado D-02/A-01:** mercadoria com NF-e de exportação ativa não pode ter consumo alterado.
   A devolução mexe em saldo e **tem que conviver com o cadeado sem afrouxá-lo**.
3. `v_saldo_entrada` é a fonte de verdade. A reconciliação tem que continuar fechando.
4. Colorado e Cosmos são **empresas reais em PRODUÇÃO**. Toda migration passa antes por
   `softhamdev`.
5. Nada de retalho. Se a solução exigir gambiarra no schema, o plano volta.

## 6. O que NÃO pode acontecer

- **N-1** Emitir devolução com imposto diferente da origem (crédito indevido).
- **N-2** Baixar estoque errado — reconciliação parar de fechar silenciosamente.
- **N-3** Devolver mercadoria já exportada (mesma remessa em dois destinos).
- **N-4** Devolução furar a sequência fiscal da exportação.
- **N-5** Quebrar a emissão de exportação, que funciona e é o núcleo do produto.
- **N-6** Migration derrubar Colorado/Cosmos em produção.

---

## 7. Achados de grounding (evidência, não hipótese)

| # | Achado | Evidência | Impacto |
|---|---|---|---|
| **F1** | `nfes_saida` **rejeita** linha de devolução | `chk_nfes_saida_origem CHECK ((tipo='EXPORTACAO' AND processo_id IS NOT NULL) OR (tipo='LOCAL' AND venda_local_id IS NOT NULL))` | INSERT falha hoje → migration obrigatória (D-04) |
| **F2** | Impostos da origem **não estão no banco** | `notas_entrada_itens` só tem `bc_icms`, `valor_icms`, `valor_ipi`. Sem CST, `orig`, `pICMS`, ST, PIS/COFINS, IBS/CBS | Espelho vem de reparsear `notas_entrada.xml_conteudo` (D-02) |
| **F3** | Saldo só tem **3 destinos** | `chk_consumo_origem` aceita só `EXPORT`/`INTERNO`; `v_saldo_entrada` = `quantidade − SUM(consumo)` | Devolução é o 4º destino e não cabe (D-03) |
| **F4** | Numeração é por tipo+série | `numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)` | Cabe série própria para devolução (D-01.5) |
| **F5** | Queries leem `nfes_saida` sem filtrar `tipo` | `due.controller:161,224` · `email.controller:53,85` · `financeiro:87` · `crt:131,301,313` | Devolução cria linhas com `processo_id NULL` → repete a falha silenciosa de 17/08 |

> **F5 é a lição de hoje se repetindo.** A premissa "toda `nfes_saida` pertence a um processo de
> exportação" está espalhada e passa a ser falsa na Fase 1. Mapear ANTES, não depois.

---

## 8. Caminho crítico

```
D-01 contador ──► Fase 1 schema ──► Fase 3 builder ──► Fase 4 backend ──► Fase 6 homologação
       │                                  ▲                  │
       └──────────► Fase 2 extrator ──────┘                  │
                                                    Fase 5 frontend
```

Sem **D-01** nada começa. Fases 1 e 2 podem correr em paralelo (schema e parser não se tocam).

---

## FASE 0 — Congelar a verdade fiscal

**Objetivo:** transformar as 5 perguntas do D-01 em regra escrita e aprovada.
**Será feito:** reunião com contador + despachante; matriz CFOP-origem→CFOP-devolução; tratamento
de IPI/ST/IBS-CBS; decisão de série; responder D-05 e D-08.
**NÃO será feito:** nenhuma linha de código, nenhum SQL, nenhuma chamada à ACBr.
**Otimista:** o contador já tem o padrão do legado Delphi e responde numa conversa.
**Pessimista:** responde "depende" em ST e IPI, e o caso-piloto revela que o certo era a ASTRA
cancelar e reemitir (D-05) — o projeto segue, mas sem caso real para testar.
**Ação → Reação → Contra-ação:** perguntar as 5 → resposta parcial → registrar o respondido,
manter o resto `[INDEFINIDO]` e **reduzir o escopo da v1** ao definido (ex.: v1 só itens SEM ST).
**Modos de falha:** decidir por conta própria "porque parece certo" · aceitar resposta verbal sem
registrar · confundir devolução com cancelamento.
**Detectar:** qualquer regra fiscal no plano sem dono humano ao lado.
**Recuperar:** volta ao ledger como `[INDEFINIDO]`; nunca vira código.
**Saída:** `specs/regras-fiscais-devolucao.md` preenchido e **assinado pelo contador**.
**Aborto:** contador indisponível > 5 dias úteis → congelar. Não começar a Fase 1 "para adiantar":
schema errado é o mais caro de desfazer.
**Orçamento:** 2 rodadas de perguntas.

## FASE 1 — Schema (acionar subagente `dba`)

**Objetivo:** o banco comportar devolução sem mentir no saldo.
**Será feito:** migration idempotente com (a) braço `DEVOLUCAO` no `chk_nfes_saida_origem`;
(b) tabelas `devolucoes` + `devolucao_itens` com **snapshot fiscal** do item devolvido (Regra 4);
(c) origem `DEVOLUCAO` em `chk_consumo_origem` + coluna `item_devolucao_id`; (d) `v_saldo_entrada`
com `qtd_devolvida` e reconciliação de 4 destinos; (e) FKs indexadas; (f) linha em
`numeracao_fiscal` se D-01.5 pedir série própria.
**NÃO será feito:** tocar em `itens_processo`, no `consumo_entrada` existente ou no cadeado
D-02/A-01. Nenhum `UPDATE` de dado.
**Otimista:** `DROP/ADD CONSTRAINT` roda em milissegundos.
**Pessimista:** alterar a view exige `DROP VIEW` e há dependentes (`listEstoqueDisponivel`, Hub,
reconciliação) que quebram junto.
**Ação → Reação → Contra-ação:** aplicar em `softhamdev` → view não dropa por dependência →
mapear com `pg_depend` e recriar tudo na mesma transação.
**Modos de falha:** CHECK novo rejeitar linha ANTIGA válida · view nova mudar saldo de nota
existente · migration não idempotente rodar duas vezes.
**Detectar:** antes/depois — `SELECT count(*), SUM(qtd_em_estoque) FROM v_saldo_entrada` tem que
dar **exatamente igual** em `softhamdev` (devolução ainda não existe → nada pode mudar).
**Recuperar:** migration em transação única; `ROLLBACK` e reescrever.
**Saída:** roda em `softhamdev` · totais idênticos antes/depois · FK sem índice = 0 · `DEVOLUCAO`
aceito e combinação inválida **rejeitada** (teste negativo obrigatório).
**Aborto:** se a view não puder ser alterada sem afetar saldo existente → parar e rever D-03.
**Orçamento:** 3 tentativas em DEV. Produção só depois de DEV verde.

## FASE 2 — Extrator de impostos do XML

**Objetivo:** ler `notas_entrada.xml_conteudo` e devolver, por item, tudo que o espelho precisa.
**Será feito:** `parseNotaEntradaFiscal(xml)` → por `nItem`: CFOP, `orig`, CST/CSOSN, `pICMS`,
`vBC`, `vICMS`, `vBCST`, `pICMSST`, `vICMSST`, IPI (CST/`vIPI`), PIS/COFINS, IBS/CBS
(CST/`cClassTrib`/valores), `uCom`/`qCom`/`vUnCom`, `uTrib`/`qTrib`/`vUnTrib`.
**NÃO será feito:** gravar em coluna nova, "corrigir" valor do XML, inferir campo ausente.
**Otimista:** um parser cobre os dois grupos (ICMS00 e ICMS10) da nota-piloto.
**Pessimista:** cada fornecedor traz variação (ICMS20/51/60, CSOSN, IPI ausente) e o parser vira
um switch infinito.
**Ação → Reação → Contra-ação:** parsear a nota da ASTRA → aparece bloco não previsto → **falhar
explícito** ("bloco ICMSxx não suportado — devolução manual"), nunca cair em default silencioso.
**Modos de falha:** ⚠️ cair em default e **inventar imposto** (o pior de todos) · perder centavo
no `parseFloat` · esquecer que `pg` devolve NUMERIC como string.
**Detectar:** golden test — somar item a item e bater com `ICMSTot` do XML **ao centavo**.
**Recuperar:** lista branca de blocos suportados; fora dela, recusa explícita.
**Saída:** golden test verde contra a nota da ASTRA (18 itens, 2 grupos): Σ vProd 17.913,31 ·
Σ vICMS 1.253,93 · Σ vST 2.674,53 · Σ vIPI 151,04.
**Aborto:** soma não fechar ao centavo em 3 tentativas → o problema é de entendimento fiscal,
volta para a Fase 0.
**Orçamento:** 3 tentativas.

## FASE 3 — Builder do payload

**Objetivo:** montar o `POST /nfe` da devolução a partir da origem + itens escolhidos.
**Será feito:** `buildDevolucaoPayload()` — `finNFe: 4`, `NFref: [{refNFe: chave44}]`, `tpNF: 1`,
`idDest` por UF, CFOP pela matriz do D-01, impostos espelhados **rateados pela quantidade
devolvida**, `pag: {indPag:0, tPag:'90', vPag:0}`, `infRespTec`, `cNF` aleatório de 8 dígitos.
**NÃO será feito:** transmitir. A fase termina com payload + validação, sem tocar na ACBr.
**Otimista:** o builder de exportação serve de molde e sai em um passo.
**Pessimista:** o rateio em devolução parcial não fecha com `ICMSTot` e a SEFAZ rejeita com
"Total da BC ICMS difere do somatório dos itens".
**Ação → Reação → Contra-ação:** ratear por `qtd_devolvida / qtd_comprada` → sobra/falta centavo →
ajustar o **resíduo no último item** (padrão contábil) e documentar a regra na spec.
**Modos de falha:** rejeição de total divergente · CFOP de devolução com `finNFe` ≠ 4 · `vPag` ≠ 0
com `tPag` 90 · IBS/CBS ausente (rejeitado em produção desde 03/08/2026).
**Detectar:** validador local + **prévia estilo DANFE** na tela antes de transmitir.
**Recuperar:** catálogo de rejeições da skill `nfe-routines`.
**Saída:** payload de devolução TOTAL com Σ impostos == `ICMSTot` da origem; payload PARCIAL
(1 item) com rateio conferido à mão.
**Aborto:** 3 rejeições seguidas da mesma família → é enquadramento, volta para a Fase 0.
**Orçamento:** 5 tentativas em homologação.

## FASE 4 — Backend: rotas, controller e baixa de estoque

**Objetivo:** emitir de verdade e baixar o saldo na mesma transação.
**Será feito:** `POST /devolucoes` (rascunho), `POST /devolucoes/:id/emitir` (payload → ACBr →
poll → grava), consumo `DEVOLUCAO` gravado **na mesma transação** da reserva, com
`SELECT ... FOR UPDATE` no item de estoque (mesmo padrão do `vincularCore`).
**NÃO será feito:** afrouxar o cadeado D-02/A-01. Se o item tem NF-e de exportação ativa, a
devolução é **recusada com mensagem clara**, não permitida "com aviso".
**Otimista:** o fluxo espelha `emitirNfe` e reaproveita reserva + poll + tratamento de rejeição.
**Pessimista:** a devolução é autorizada na SEFAZ e a transação do estoque falha depois →
documento fiscal real existindo sem baixa no sistema (o pior estado possível).
**Ação → Reação → Contra-ação:** reservar linha ANTES de transmitir (padrão F1/F2 já existente) →
se a baixa falhar após autorizar, **NÃO fazer rollback do fiscal** (o documento existe no mundo) →
marcar `PENDENTE_BAIXA` e alertar na tela até um humano reconciliar.
**Modos de falha:** devolver acima do saldo · consumo órfão · dupla emissão por duplo clique ·
baixa aplicada duas vezes numa reconsulta.
**Detectar:** teste de concorrência (dois cliques simultâneos) · invariante de reconciliação
rodada após cada emissão.
**Recuperar:** índice único parcial por devolução ativa (espelho de
`idx_nfes_saida_processo_ativo`).
**Saída:** devolução total e parcial emitidas em homologação · reconciliação fechando ·
duplo clique rejeitado pelo unique · devolução acima do saldo recusada.
**Aborto:** qualquer cenário em que a nota autorize e o estoque não baixe **sem alarme visível**.
**Orçamento:** 5 tentativas.

## FASE 5 — Frontend

**Objetivo:** tela que impeça o erro.
**Será feito:** escolher nota de entrada → grid de itens com **coluna Saldo** (padrão já adotado
em 17/08), quantidade limitada ao disponível, itens sem saldo desmarcados e explicados · prévia
estilo DANFE · confirmação explícita antes de transmitir.
**NÃO será feito:** permitir digitar quantidade acima do saldo — nem "com aviso".
**Otimista:** reaproveita o modal de importação de XML já corrigido hoje.
**Pessimista:** o operador confunde devolução com cancelamento e emite documento errado.
**Ação → Reação → Contra-ação:** abrir a tela → operador em dúvida → texto explicando, na própria
tela, quando é devolução e quando é a ASTRA cancelar e reemitir.
**Modos de falha:** repetir o erro de 17/08 — campo que parece controlar algo e não controla.
**Detectar:** teste com o João antes de liberar.
**Saída:** o João emite uma devolução em homologação **sem perguntar nada**.
**Orçamento:** 3 rodadas de ajuste com o operador.

## FASE 6 — Homologação e primeira emissão real

**Objetivo:** provar a cadeia inteira e só então liberar produção.
**Será feito:** devolução total + parcial em homologação · conferência do DANFE · reconciliação ·
**revisor adversarial (Opus)** antes de produção · liberação tenant a tenant.
**NÃO será feito:** liberar Cosmos junto com Colorado. Uma empresa por vez.
**Aborto:** qualquer divergência de centavo entre origem e devolução.
**Orçamento:** ilimitado em homologação; **1 tentativa** em produção (é fato fiscal irreversível).

---

## 9. Tabela mestra de riscos

| # | Risco | Prob. | Impacto | Detectar | Recuperar | Parar quando | Quem decide |
|---|---|---|---|---|---|---|---|
| R-01 | Imposto espelhado errado (ST/IPI) | Alta | **Crítico** — crédito indevido | Golden test ao centavo | Cancelar NF-e no prazo | Divergência de 1 centavo | Contador |
| R-02 | Nota autoriza e estoque não baixa | Média | **Crítico** | Invariante pós-emissão | Estado `PENDENTE_BAIXA` + alarme | Sempre — nunca silenciar | Dono |
| R-03 | Migration quebra saldo existente | Média | **Crítico** | `SUM(qtd_em_estoque)` antes/depois | ROLLBACK | Qualquer diferença | DBA |
| R-04 | Devolver item já exportado | Média | Alto | Trava por `qtd_em_estoque` | Recusar | — | Automático |
| R-05 | Parser cai em default e inventa imposto | Média | **Crítico** | Lista branca de blocos | Falha explícita | Bloco não previsto | Automático |
| R-06 | `processo_id NULL` quebra query existente (F5) | **Alta** | Alto | Varredura das 8 queries do F5 | Filtrar `tipo` | Antes da Fase 4 | Executor |
| R-07 | Numeração colide com exportação | Média | Alto | Rejeição 204/539 | Série própria | — | Contador (D-01.5) |
| R-08 | Devolução parcial não fecha total | Alta | Médio | Validador local | Resíduo no último item | 3 rejeições | Executor |
| R-09 | Fornecedor com bloco ICMS não suportado | Alta | Médio | Parser recusa | Devolução manual fora do sistema | — | Operador |
| R-10 | Executor frio replaneja e foge da spec | Média | Alto | Revisão de diff por fase | Voltar ao WAR-GAME.md | Mudança de decisão D-* | Dono |
| R-11 | Emitir em produção antes da hora | Baixa | **Crítico** | Dupla chave já existente | `producao_liberada` | — | Dono |
| R-12 | Reforma tributária: IBS/CBS de devolução | Média | Alto | Rejeição SEFAZ | Tabela CST configurável | — | Contador |

## 10. Unknown unknowns

**Known knowns:** estrutura do XML de entrada · fluxo ACBr · schema atual · cadeado D-02/A-01.

**Known unknowns:** enquadramento fiscal (D-01) · série (D-01.5) · motivo da devolução (D-05) ·
se a nota está no estoque (D-08).

**Unknown knowns** (conhecimento tácito do dono, não escrito):
- Como a Colorado tratava devolução **no Delphi** — provavelmente existe rotina lá, e ela é a
  especificação real. Vale olhar `E:\Sistemas\tbsExport` antes de desenhar do zero.
- Se o fornecedor costuma **aceitar** devolução ou prefere carta de correção / troca.
- Se devolução no ramo é mais frequente **por CFOP errado** (como este caso parece) do que por
  defeito de mercadoria — isso mudaria o produto: o mais útil poderia ser um **detector de CFOP
  incompatível na entrada**, avisando ANTES de a mercadoria virar problema.

**Unknown unknowns** (o que nem sabemos perguntar):
- Devolução de mercadoria com **fim específico de exportação vencido** (90/180 dias) tem
  tratamento fiscal próprio? O prazo já é assunto conhecido da casa e pode interagir aqui.
- A devolução precisa aparecer na **DU-E** ou em algum documento aduaneiro se a mercadoria já
  tinha sido declarada?
- O **MDF-e** é exigido no transporte da devolução de volta a SP?

## 11. Comandos prontos para o executor

**Iniciar:** "Leia `docs/war-game-devolucao/WAR-GAME.md` completo. Não replaneje. Execute somente
a Fase 1. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de
improvisar. Pare ao final e entregue relatório curto em `outputs/fases/fase1.md`."

**Próxima fase:** "Execute somente a próxima fase aprovada. Não pule critérios de saída. Não
altere decisões D-* sem aprovação. Pare ao final."

**Travamento:** "A execução travou. Consulte WAR-GAME.md, a tabela de riscos e o ledger. Explique:
qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar /
abortar / voltar ao estrategista."

**Auditoria:** "Audite este plano. Não reescreva tudo. Procure riscos faltantes, fases fracas,
critérios ruins e pontos de loop. Proponha ajustes pontuais."

**Regra de ouro de cada fase:** relatório salvo · `ledger.md` atualizado · riscos atualizados ·
próximo passo recomendado · **parada antes da próxima fase**.

## 12. Próxima ação HUMANA (antes de qualquer execução)

1. **Levar o D-01 ao contador** — as 5 perguntas do ledger. É o único bloqueio absoluto.
2. **Responder D-05** (motivo e escopo da devolução da ASTRA) — pode dissolver o caso-piloto se a
   saída certa for a ASTRA cancelar e reemitir.
3. **Aprovar D-02, D-03, D-04** (dono) — são arquiteturais e independem do contador.
4. **Olhar o Delphi** (`E:\Sistemas\tbsExport`) atrás da rotina de devolução do legado.

Formato de aprovação: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`
