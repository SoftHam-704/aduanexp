# Tabela mestra de riscos — conciliação DU-E (v2 rev.2)

| Cód | Risco | Prob. | Impacto | Como detectar | Como recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-01 | DU-E adotada errada (número em processo cuja NF-e não está nela) | Baixa | Crítico | F4 (a); revisor | `reverterLote` | 1 caso → aborto global | Dono |
| R-02 | Dupla viva ou 23505 tratado como sucesso (`:457-591`; `unq_due_numero` global) | Média | Alto | Releitura com prova | CONFLITO_INDICE | 23505 não provado | Arquiteto + dono |
| R-03 | Validação gravada em `numero_due` | Baixa | Crítico | Testes 14, 15, 27; F4 (d) | `reverterLote` | 1 caso → aborto global | Dono |
| R-04 | Ambiente lido da config (`:1361-1362`) | Média | Alto | CHECK + recusa + teste 15 | Revert F3 | Na revisão | Arquiteto |
| R-05 | Limite do João estourado | Média | Alto | PUCX-ER1001 | LIMITE; parar | Primeiro PUCX-ER1001 | Dono (D-01) |
| R-06 | Escalada do bloqueio entre processos (`consultar-dues.ts:40-41`) | Média | Alto | LIMITE vigente | Leitura pelo cron desde a F3.5 (D-21) | LIMITE em 2 dias | Dono |
| R-07 | Chave usada por rotina sem supervisão | Certa | Médio | Log e `due_conciliacao` | `DESLIGADA` / remover o bloco do crontab | Chamada que não seja GET ou fora do orçamento | Dono (D-17) |
| R-08 | `createDue` barra a adoção (nota sem chave, sem remessa, NCM) | Alta se usado | Médio | 422 | D-11 | — | Dono |
| R-09 | `createDue` barra a adoção (processo sem país ou itens) | Média | Médio | 422 | D-11 | — | Dono |
| R-10 | NF-e cancelada depois | Baixa | Médio | Alerta | Humano | — | Operador |
| R-11 | DU-E cancelada ou retificada no Portal depois | Baixa | Médio | Cron; D-19 | Reportar | — | Dono |
| R-12 | Fatura editada ou excluída | Média | Baixo | — | SET NULL | — | — |
| R-13 | `numero_due` digitado sobrescrito (`:1062`), inclusive por edição concorrente | Média | Alto | `FOR UPDATE` + CONFLITO_NUMERO (teste 24) | `numero_due_anterior` / `_bkp` | Sobrescrita | Dono |
| R-14 | Falso conflito por hífen | Alta sem normalizar | Médio | Teste 7 | `normalizarNumeroDue` | — | Arquiteto |
| R-15 | Regressão em registrar / informar / sincronizar / procurar | Média | Alto | Suítes | `git revert` | Asserção muda | Arquiteto |
| R-16 | `aplicarConsultaDue` com PoolClient | Alta se seguir a v1 | Alto | Typecheck | `aplicarConsultaDueTx` | — | Arquiteto |
| R-17 | Colisão de rota (`due.routes.ts:47`) | Alta se registrada depois | Médio | Teste 20; smoke F3.5 | Registrar antes de `/:id` | — | Arquiteto |
| R-18 | Reversão não atômica ou incompleta | Média | Crítico | Testes 25, 26; revisor | Uma transação; rascunho restaurado, nunca apagado | Script não testado | Revisor + dono |
| R-19 | Reversão perde a auditoria | Média | Alto | `pg_constraint` | SET NULL | — | DBA |
| R-20 | FK nova bloqueia o usuário (`fatura.controller.ts:307`) | Alta sem SET NULL | Médio | `pg_constraint` | SET NULL | — | DBA |
| R-21 | Lock em `config_due` | Média | Alto | `lock_timeout` | Repetir fora do expediente | 2 falhas | DBA |
| R-22 | DROP de `due_conciliacao` com adoções vivas | Baixa | Crítico | Linhas ADOTADA | Proibido; `_bkp` | Sempre | Dono |
| R-23 | DTO vencido | Média | Médio | `consultado_em` | EXPIRADA; refazer P2 | Mais de 2 janelas | Dono (D-20) |
| R-24 | Orçamento incoerente (POR_NOTA) | Alta se usado | Alto | Contagem | POR_NUMERO | > 36 por janela | Arquiteto |
| R-25 | Janela de deploy ou restart | Baixa | Médio | Checar atividade | Rerun idempotente | Atividade em curso | Dono |
| R-26 | Deploy antes da migration | Média | Alto | 42P01 / 42703 | Ordem F2 → F3.5 | Invertida | Arquiteto |
| R-27 | Migration em 3 tenants reais | Baixa | Alto | Idempotência | Script do `dba` | Erro que não seja lock | DBA + dono |
| R-28 | Alerta inunda o Hub antes da F4 | Alta se invertido | Médio | Contagem | Publicar depois da F4 | — | Dono |
| R-29 | `DUE_MOCK` ativo | Baixa | Médio | Recusa | Apagar linhas | Mock | Arquiteto |
| R-30 | Carga do cron com averbadas ≤ 30 dias | Certa depois da F4 | Baixo | Log | Teto 40 na janela 09 UTC | LIMITE às 09 UTC | Dono |
| R-31 | Premissa errada sobre o impacto | Média | Médio | Baseline × F4 | Comunicar | KPI principal mudou | Dono (B-05) |
| R-32 | Reimpressão antiga muda o conteúdo; memorando com DU-E (benefício) | Certa | Baixo / positivo | F4 (e)(g) | Avisar | — | Dono |
| R-33 | Formato do Portal muda | Baixa | Médio | NAO_RECONHECIDA | Fixture | 2 dias | Arquiteto |
| R-34 | Execuções sobrepostas | Baixa | Baixo | Locks / `flock` | Saída limpa | — | — |
| R-35 | Edição do crontab compartilhado | Baixa | Alto | `diff` só no bloco | `crontab` com o backup | Linha fora do bloco | Dono |
| R-36 | UTC × BRT trocado / caminho de binário presumido | Média | Médio | Linha copiada; log do primeiro dia | Corrigir o bloco | Execução fora de 08 UTC | Arquiteto |
| R-37 | Cron de 01/12 falha na 88 | Baixa / média | Médio | F0 passo 7 (pendente até 09:30 UTC) | Botão Consultar | — | Dono |
| R-38 | `dist/scripts/conciliar-dues.js` ausente (B-11) | Baixa | Médio | Smoke F3.5 | Ajustar build | Smoke falhou | Arquiteto |
| R-39 | **Duplo clique ou retry rebaixa ADOTADA para JA_ADOTADA** e a reversão perde a DU-E | Média sem guarda | Alto | Teste 22 | Lock por número + `FOR UPDATE` + guarda de estado | Linha ADOTADA alterada | Arquiteto |
| R-40 | **NF-e muda entre a consulta e a adoção** (deixa de ser a última ou de estar AUTORIZADA) | Baixa | Alto | Teste 23 | CONFLITO_NFE | Na F4: aborto | Arquiteto |
| R-41 | **Exclusão de CRT com DU-E adotada dá 409** (`fk_due_crt` RESTRICT; `crt.controller.ts:454-456`) | Certa se D-22 (a) | Baixo (mesma regra de qualquer DU-E) | Teste 28 | Excluir ou ajustar a DU-E antes; ou D-22 (b) | — | Dono (D-22) |
| R-42 | **`chave_due` com texto livre** (17337, 17342) distorce baseline e alerta | Certa | Baixo | F0 com `ehChaveDue` | Predicado com `ehChaveDue`; limpeza pelo operador (B-12) | — | Dono |
| R-43 | **Execução da F4 no servidor** (código errado, `.env` errado, segredo em log) | Baixa | Alto | Smoke F3.5; log sem segredo | Parar; reverter o lote sob ordem | Segredo aparece em log | Dono (D-23) |
| R-44 | **Aborto no meio da adoção** deixa o lote parcial | Média | Baixo (cada DU-E é atômica e válida) | Relatório da F4 | Manter as k; reverter só sob ordem | — | Dono |
