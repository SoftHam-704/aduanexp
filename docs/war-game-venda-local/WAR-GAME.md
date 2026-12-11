# WAR-GAME (leve) — Venda Local (mercado interno)

> v1 · 2026-12-11 · formato leve (risco médio-alto, mas reversível até a Fase 5).
> Não se implementa nada até as decisões `D-*` abaixo receberem aprovação escrita.
> Parte do war game da Devolução (`docs/war-game-devolucao/`), que já abriu a casa `vendas_locais`.

## Objetivo
Entregar a rotina **Venda Local**: o segundo caminho de baixa do saldo (`comprado = exportado + vendido_interno + em_estoque`).
Motivo comercial: atacados de bebida (ex.: prospect de Ponta Porã) vendem também no mercado interno.

## O que já existe (grounding)
| Fato | Evidência |
|---|---|
| Tabelas `vendas_locais` e `vendas_locais_itens` | `db/cria_tenant_demoexport_2026-12-04.sql:3268`; já têm `percentual_acrescimo`, `finalidade`, `numero_nfe`, transporte, `destinatario_snapshot`, CFOP por item e `numero_item_origem` |
| `nfes_saida.tipo='LOCAL'` aceito pelo CHECK | `chk_nfes_saida_origem` |
| `consumo_entrada.origem='INTERNO'` e saldo efetivo já descontam `interna` | `backend/src/shared/utils/saldo-efetivo.ts` |
| Rota, tela e menu | Menu `/exportacao/vendas-locais` existe; **não há rota nem tela** (a Devolução só usa `finalidade='DEVOLUCAO'`) |
| Motor de payload e emissão | `devolucao-payload.ts`, `devolucao-emissao.ts` e `nfe-fiscal.ts` (1.576 linhas) a reaproveitar |
| Impostos por item | **Não** ficam em `notas_entrada_itens` (só `bc_icms`, `valor_icms`, `valor_ipi`); estão no XML preservado da entrada |
| Legado Delphi | Venda interna = venda com status `I`, itens vindos do XML da compra com margem %, lote e validade, mesmo motor de NF-e com CFOP 6xxx (`uVendasInterna.pas`, `uLancaNFeVenda.pas`) |

## Regra de produto aprovada (11/12)
A tela lista **só notas de entrada com saldo livre**, por item.
Saldo livre = comprado − exportado (autorizado ou pendente) − vendido interno.
Itens já vinculados a processo ficam fora da lista. Só avisos, nunca bloqueios, salvo o limite de quantidade ≤ saldo livre, que aparece como aviso com registro do excedente.

## Fases
Cada fase tem saída, aborto e orçamento. Estourou o orçamento, para e volta ao dono.

| # | Fase | Saída (pronto quando) | Aborto | Orçamento |
|---|---|---|---|---|
| 0 | **Verdade fiscal (contador)**: CFOP interno, ST, IPI, monofásico, IBS/CBS, série | D-01 respondida por escrito | Sem resposta: nenhuma emissão em produção | — (depende do contador) |
| 1 | **Backend CRUD** `/api/vendas-locais` (`finalidade='VENDA'`), lista de saldo livre por item, baixa `INTERNO` | Cria, edita, exclui; saldo bate com `v_saldo_entrada`; testes de reconciliação | Saldo diverge da view em qualquer teste | 2 tentativas por bug |
| 2 | **Extrator de impostos do XML da entrada** (reuso do parser da Devolução, D-02) | Golden test ao centavo com 2 notas reais anonimizadas | Parser cair em default silencioso | 2 tentativas |
| 3 | **Builder do payload** `finNFe=1`, CFOP por item, pagamento real, frete e volumes | Payload autoriza em **homologação** | 3 rejeições seguidas da mesma causa: para e consulta a skill `nfe-routines` | 3 tentativas |
| 4 | **Emissão e baixa**: reserva de número, polling, `consumo_entrada` só após AUTORIZADA, `tipo='LOCAL'` | Emite, cancela e reemite sem duplicar número nem baixa | Qualquer baixa dupla | 2 tentativas |
| 5 | **Frontend** `/exportacao/vendas-locais` no padrão Frotas 360 (lista com resumo, seleção de itens do saldo livre, margem, transporte) | Operador emite uma venda do início ao fim em homologação | Reprovado pelo dono em passo curto | — |
| 6 | **Homologação → produção**, tenant a tenant, `softhamdev` primeiro | NF-e real de teste cancelada com sucesso | Rejeição em produção: volta a Fase 3 | — |

Banco: toda migration passa pelo subagente `dba` e entra primeiro no `softhamdev`. Colorado, Cosmos e Aquidaban são produção real.
Hoje não deve ser necessária migration estrutural (tabelas e CHECKs já existem). Podem faltar colunas de condição de pagamento e vencimentos; isso só se confirma na Fase 1.

## Riscos principais
| # | Risco | Gravidade | Como evitar / recuperar | Quem decide |
|---|---|---|---|---|
| R-01 | Imposto errado (ST, IPI, monofásico de bebida, IBS/CBS) | **Crítico** | Fase 0 antes de produção; extrator lê o XML, não adivinha; sem default | Contador + dono |
| R-02 | Vender o que já está em processo de exportação | Alto | Só saldo livre; revalidar saldo no `FOR UPDATE` ao gravar (corrida entre dois operadores) | Dono |
| R-03 | Baixa dupla ou baixa sem NF-e autorizada | Alto | Baixa só após AUTORIZADA; idempotência por `venda_id`; teste de reconciliação | Revisor |
| R-04 | Queries antigas lendo `nfes_saida` sem filtrar `tipo` (já apontado na Devolução) | Alto | Auditar as ~8 queries antes da Fase 4 | Executor + revisor |
| R-05 | Número da NF-e: série compartilhada com a exportação e com o legado | Alto | Reuso da reserva e do auto-retry 204/539; só a SEFAZ sabe o próximo | Dono |
| R-06 | Lote e validade (bebida) não existem no modelo novo | Médio | D-03: decidir se entra no escopo antes da Fase 1 | Dono |
| R-07 | Contas a receber não nascem da venda | Médio | D-04: gerar títulos a partir das condições de pagamento | Dono |
| R-08 | Volume alto (dezenas de itens e notas por dia) e limite do pool do cluster | Médio | Índices em `consumo_entrada(nota_entrada_item_id)`; medir a lista de saldo com 10 mil itens | `dba` |
| R-09 | Cancelamento de NF-e local não devolve o saldo | Médio | Cancelar remove a baixa; testar o ciclo emitir, cancelar, reemitir | Revisor |
| R-10 | Cadastro de produto vazio (`produtos` = 0 nos três tenants) | Médio | Itens vêm do XML da entrada, como no legado; catálogo fica fora do escopo | Dono |

## Decisões abertas (`D-*`) — precisam de aprovação escrita
- **D-01 Fiscal (contador)**: CFOP interno por origem (5102/6102/5405/6405 etc.), tratamento de ST, IPI, monofásico (bebida), IBS/CBS e série. **Bloqueia a Fase 3 em produção.**
- **D-02 Fonte dos impostos**: reparsear o XML da entrada sob demanda (recomendado, fidelidade e Regra 4) ou desnormalizar em colunas.
- **D-03 Lote e validade**: entram agora (como no legado Delphi) ou ficam para depois? Recomendação: depois, a menos que a Fortuna exija.
- **D-04 Financeiro**: a venda gera contas a receber (condições e vencimentos)? Recomendação: sim, na Fase 4, reaproveitando o módulo financeiro.
- **D-05 Preço**: margem % sobre o custo da entrada, como no legado, ou preço digitado por item? Recomendação: margem como sugestão, preço editável.
- **D-06 Escopo comercial**: pedido, orçamento e comissão ficam **fora**. Só confirmar com o resultado da conversa com a Fortuna.

## Próxima ação humana
1. Conversa com a Fortuna (amanhã): validar o que eles vendem no mercado interno, o regime tributário e se precisam de lote e validade (D-03, D-06).
2. Levantar com o contador a D-01 (pode ser em paralelo, com a Colorado ou a Cosmos).
3. Aprovar D-02 a D-06 no formato: `Aprovo D-XX conforme recomendação. Registre no ledger. Não implemente ainda.`

Nada foi implementado nem alterado no banco.
