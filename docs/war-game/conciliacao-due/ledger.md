# ledger.md — conciliação DU-E — **v2 (rev. 2, 30/11/2026)**

## Bloqueios / indefinições (abertos)

| ID | O que falta | Por que importa | Fase | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-01 | **[INDEFINIDO]** Limite real por hora de `numero-da-due` e `?nota-fiscal=` (a chave é do João, o uso manual dele provavelmente soma) | Orçamento | F4, F6, F7 | ≥ 62/h | Bloqueio 1 h → 6 h → 24 h | Aceita ≤ 36 por janela no lote/scan, ≤ 20 na rotina e ≤ 40 no cron, sempre em horas diferentes? |
| B-05 | **[INDEFINIDO]** Números do OEA que dependem de DU-E no sistema | Pedido do coordenador | pós-F4 | Nenhum | Plano OEA errado | Quais? |
| B-07 | **[INDEFINIDO]** A busca por nota devolve DU-E cancelada? | Cancelar e registrar de novo vira VARIAS | F6 | Sim → reporta | Pendência eterna | Aceita que esses casos fiquem no botão? |
| B-08 | Telas com `due_itens` vazio | Adoção enxuta | F3 | Detalhe usa `itensDoPortal` | Tela quebra | (técnico) |
| B-09 | Chave de cosmos e aquidaban | F7 | F7 | Inexistente | — | Quando, e de quem? |
| B-10 | **[INDEFINIDO]** A SEFAZ cancela NF-e 7501 com DU-E? | R-10 | F6 | Não | DU-E viva com NF-e cancelada | (pesquisa) |
| B-11 | **[HIPÓTESE]** O build gera `dist/scripts/conciliar-dues.js` | F3.5, F4 | F3.5 | Sim | Script inexistente | (conferido no smoke da F3.5) |
| B-12 | `chave_due` com texto livre nos processos 17337 e 17342 | Distorce baseline e alerta | F0, F5 | Tratado por `ehChaveDue`; não se limpa | Contagem errada em 2 | Quer que o operador limpe pela tela do processo? (fora do escopo deste plano) |

## Resolvidos pelo dono em 30/11/2026

| ID | Resposta | Efeito |
|---|---|---|
| B-02 | "A chave foi fornecida pelo João a nós, você pode usar para o que for preciso com responsabilidade." | D-17 aprovado. "Com responsabilidade" = só GET, D-01, parar no primeiro erro de limite, nunca bloquear o João. |
| B-03 | DU-E sai em D0 ou D+1. | D-02 = 2 dias corridos; F6 começa em D+1. |
| B-04 | Crontab do usuário `nodejs`, UTC; `consultar-dues` `30 9 * * *` com marcadores `ADUANEXP-CONSULTA-DUE`; `ADUANEXP-ATRIBUTOS-NCM` `30 4 * * *` (arquivo público). | F0 passo 7 (pendente até 01/12 09:30 UTC); F6 com a linha copiada literalmente às 08:10 UTC. |
| B-06 | "Nunca um memorando é entregue sem a DU-E." | O backfill destrava o memorando; verificação F4 (g). |

## Decisões humanas (D-*)
Formato da aprovação: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`

| ID | Decisão | Opções | Recomendação e consequência | Exigido por | Status |
|---|---|---|---|---|---|
| D-01 | **Orçamento de chamadas, por janela de hora** *(rev.2)* | (a) Tetos por janela e por pessoa, nunca duas rotinas nossas na mesma hora, parada no primeiro erro de limite, LIMITE persistido. (b) Contador persistido para toda chamada. (c) Sem teto. | **(a).** Lote/scan: ≤ 36 por janela, intervalo 9 s. Rotina: ≤ 20 (janela 08 UTC; regime de 4 a 10). Cron: ≤ 40 (janela 09 UTC). Botão: ≤ 10 por hora. Cadência: D+1 a D+7 diária, D+8 a D+45 semanal. O antigo "≤ 60 por dia" vira só estimativa, porque o limite do Portal é por hora. | F4, F6, F7 | **aprovado 30/11/2026 (dono)** |
| D-02 | N dias do alerta | (a) 2 dias corridos. (b) 2 úteis. (c) 3 corridos. | **(a).** Até 1 dia de alerta falso em fim de semana ou feriado. | F5 | **aprovado 30/11/2026 (dono)** |
| D-03 | Mecanismo e horário | (a) Crontab `nodejs`, bloco ADUANEXP-CONCILIA-DUE, `10 8 * * *` UTC (= 05:10 BRT), prefixo copiado da linha existente, instalação por arquivo com backup e `diff`. (b) Timer no app. (c) Só o botão. | **(a).** | F6 | **aprovado 30/11/2026 (dono)** |
| D-04 | Automático × sugerir | (a) Automático já. (b) Sempre sugerir. (c) ENSAIO por 7 execuções, depois AUTOMATICA. | **(c).** | F6 | **aprovado 30/11/2026 (dono)** |
| D-05 | Auditoria | (a) `due_conciliacao` + evento ao adotar. (b) Só `due_eventos`. (c) Log. | **(a).** `due_eventos.due_id` é NOT NULL e tem UNIQUE **(due_id, evento, data_evento)** (`due_fase3_tenant.sql:136,147`): não registra tentativas sem DU-E. | F2 | **aprovado 30/11/2026 (dono)** |
| D-06 | Unidade de consulta | (a) Cobertura pela DU-E do Portal; POR_NUMERO no backfill. (b) Por CRT. (c) Uma chamada por NF-e. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-07 | Tenant sem chave | (a) SEM_CREDENCIAL. (b) PFX. (c) Esconder. | **(a).** | F3, F7 | **aprovado 30/11/2026 (dono)** |
| D-08 | DUE_MOCK | (a) Recusar. (b) Rodar. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-09 | Ordem dos tenants | (a) DDL softhamdev → aquidaban → cosmos → colorado; ativação só colorado. (b) Só colorado. | **(a).** | F2, F3.5 | **aprovado 30/11/2026 (dono)** |
| D-10 | **Item 3: bloqueio** | — | **DESCARTADA pelo dono.** Nenhum bloqueio de digitação, salvamento, impressão ou emissão. FKs novas SET NULL. A exceção do D-22 está registrada. | todas | **decidida (descartada)** |
| D-11 | Caminho de adoção *(rev.2)* | (a) Enxuta, com lock por número, `FOR UPDATE` na linha, guarda de estado (só PROPOSTA avança; ADOTADA idempotente; JA_ADOTADA nunca sobrescreve ADOTADA), predicado `SQL_NFES_BASE` + igualdade de conjuntos na transação, `FOR UPDATE` em `processos`, `adotada_em = now()` da transação, `aplicarConsultaDueTx`. (b) `createDue` + procurar. | **(a).** | F1, F3 | **aprovado 30/11/2026 (dono)** |
| D-12 | "Exatamente as mesmas NF-e" | (a) Conjunto do Portal = conjunto local elegível (revalidado na transação). (b) = NF-e da fatura. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-13 | `numero_due` já preenchido | (a) Normaliza com `FOR UPDATE`; diferente → CONFLITO_NUMERO. (b) Sobrescreve. (c) Adota sem espelhar. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-14 | Backfill da Colorado *(rev.2)* | (a) Lote único supervisionado de 30, POR_NUMERO; ensaio aborta com mais de 3 não adotáveis; adoção aborta no primeiro problema e mantém as k já feitas; aprovação depois de 24 h → refazer o ensaio; reversão só sob ordem. (b) Rotina. (c) Botão. (d) 2 × 15. | **(a).** (d) só se o B-01 indicar menos de 40/h. | F4 | **aprovado 30/11/2026 (dono)** |
| D-15 | Validação × produção | (a) Manter 26BR0000032954 e 26BR0000033144 como TESTE; adotar 26BR0021194171 e 26BR0015509417 como NOVA. (b) Apagar as de validação. | **(a).** Rascunho "exato" só se for de produção. | F4 | **aprovado 30/11/2026 (dono)** |
| D-16 | Contrato HTTP e interface | (a) `POST /api/due/conciliacao/{consultar,adotar}` antes de `/:id`, com teste; ambiente literal; papel igual ao do Informar; botão renomeado **na F3**. (b) Prefixo próprio. (c) Adotar só master. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-17 | Uso da chave de produção da Colorado | (a) Autorizado. (b) Só botão. | **(a) APROVADO pelo dono em 30/11/2026** ("…pode usar para o que for preciso com responsabilidade"). Só GET, D-01, parar no primeiro erro de limite, nunca bloquear o João. Só Colorado. | F4, F6 | **aprovado 30/11 (dono)** |
| D-18 | Divergente / cancelada / várias | — | **Decidida pelo dono:** só reporta. | — | **decidida** |
| D-19 | Dessincronia depois da adoção | (a) Detectar e reportar. (b) Corrigir. | **(a).** | F3, F6 | **aprovado 30/11/2026 (dono)** |
| D-20 | Validade do DTO | (a) 24 h para AVERBADA_*, 30 min para as demais; vencido → EXPIRADA e refazer o ensaio em outra janela ou dia; revalidação local. (b) 30 min sempre. (c) Sem validade. | **(a).** | F3, F4 | **aprovado 30/11/2026 (dono)** |
| D-21 | LIMITE persistido *(rev.2)* | (a) Gravado pela conciliação; lido pelo botão, pelo `conciliar-dues` e pelo `consultar-dues` (**mudança só de leitura na F3**, em produção desde a F3.5). (b) O cron também grava. (c) Memória. | **(a).** | F3 | **aprovado 30/11/2026 (dono)** |
| D-22 | **`crt_id` na DU-E adotada** *(nova rev.2)* | (a) Gravar o CRT comum único, como qualquer DU-E. Consequência: `fk_due_crt` RESTRICT (`due_por_crt:72-77`) faz `deleteCrt` devolver 409 `CRT_COM_DUE` (`crt.controller.ts:454-456`) nesses CRTs. (b) Gravar NULL. | **(a).** Mantém o vínculo CRT↔DU-E usado em `crtsElegiveis` (`due.controller.ts:334-341`), com a mesma regra já vigente para DU-E criada aqui. Não é bloqueio de digitação, salvamento, impressão ou emissão. (b) evita o 409, mas perde o vínculo e diverge do resto do sistema. | F3, F4 | **aprovado 30/11/2026 (dono)** |
| D-23 | **Onde roda a F4** *(nova rev.2)* | (a) Script `dist/scripts/conciliar-dues.js` **no servidor**, usuário `nodejs`, código publicado, `.env` do servidor (primário), chave cifrada em `config_due` decifrada no processo, só GET, OK do dono a cada execução. (b) Script local na máquina de dev (como o scan). (c) Endpoint HTTP com JWT de master. | **(a).** Mesmo código e ambiente da rotina; auditoria no log do servidor. (b) roda código diferente do publicado e escreve em produção a partir de máquina local. (c) requisição longa (30 × 9 s) sujeita a timeout de proxy, e exige o executor manusear token de master. | F4 | **aprovado 30/11/2026 (dono)** |

## Log de versões

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v1 | 30/11 | Plano inicial | Pedido |
| v2 | 30/11 | 14 achados do revisor | Reprovação |
| v2 rev.1 | 30/11 | Respostas do dono (D-17, B-02/03/04/06), N = 2, crontab UTC | Dono |
| **v2 rev.2** | 30/11 | Ver lista abaixo | Reauditoria "aprovado com ajustes" (14 itens + cosméticos) e fatos do banco conferidos pelo revisor |

**O que mudou na rev.2:**
- **Adoção:** lock por número + `FOR UPDATE` + guarda de estado (teste 22); revalidação de `SQL_NFES_BASE` e igualdade de conjuntos na transação (CONFLITO_NFE); `adotada_em = now()` e reversão de eventos por igualdade (testes 25 e 26); `FOR UPDATE` em `processos`; rascunho "exato" só de produção.
- **F4:** coerente (ensaio > 3 aborta; adoção aborta no primeiro problema; ≤ 36 por janela; EXPIRADA → refazer o ensaio; k mantidas; reversão só sob ordem).
- **Estrutura:** linha "D-\* exigidos" em cada fase; nova **F3.5 Deploy**; **D-23** (F4 no servidor).
- **Crontab:** linha copiada literalmente e instalação por arquivo com `diff`.
- **LIMITE:** leitura pelo `consultar-dues` movida para a F3.
- **Novos itens:** **D-22** (`crt_id` / 409 no `deleteCrt`); `ehChaveDue` na F0/F5 e **B-12** (17337, 17342); F7 por janela; F0 passo 7 PENDENTE.
- **Cosméticos:** renomeação do botão movida para a F3; UNIQUE do D-05 corrigido.
| **v2 rev.2 + gate** | 30/11/2026 | Dono escreveu: "Aprovo D-01 a D-09, D-11 a D-16 e D-19 a D-23 conforme recomendação." (D-10, D-17, D-18 já decididas). **Metade 2 liberada fase a fase**; F0 concluída em 30/11 (outputs/fases/F0.md). | Aprovação do dono |
