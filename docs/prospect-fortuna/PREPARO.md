# Preparo — conversa com a Fortuna (uso interno)

> 11/12/2026 · **Hipóteses, não fatos.** Nada aqui veio da Fortuna: veio de pesquisa pública, do que o dono contou e do que o sistema faz hoje. O trabalho da conversa é confirmar ou derrubar cada hipótese.
> Não citar o nome da empresa nem clientes nossos em material externo sem OK do dono.

## O que se sabe (e a fonte)
- Atacado de cerveja, chope e refrigerante, com atacado de construção, elétrica e alimentos. ETC com RNTRC ativo desde 2005 (frota própria). Matriz e uma filial em Ponta Porã/MS. Pesquisa pública.
- Porte: o dono construiu um dos maiores shoppings da fronteira, em Pedro Juan Caballero. Informação do dono, não verificada.
- Não se sabe: volume de exportação, sistema atual, quem decide, regime tributário, se há TI própria.

## Dores prováveis × o que o AduanExp faz hoje

| # | Dor provável (hipótese) | O que temos hoje | Lacuna ou cuidado |
|---|---|---|---|
| 1 | **Volume diário de documentos** (NF-e, MIC, CRT, DU-E, CCT por carreta) com digitação e erro | Cadeia completa: compra com fim específico, NF-e 7501, DU-E, MIC, CRT, MDF-e, CCT, fatura agregada. Pico real de ~23 NF-e/dia em um tenant | Eles teriam ~3x esse volume. Falta teste de carga, manifestação em lote no CCT e conferir o limite por hora do Portal da DU-E |
| 2 | **Prazo do fim específico e reconciliação** (comprado × exportado × em estoque) | Saldo efetivo por item, faixas de prazo no Painel, mapa de entradas, conciliação da DU-E (fases 0 a 3.5) | A conciliação da DU-E (fases 4 em diante) ainda não foi concluída |
| 3 | **Rejeição da SEFAZ e retrabalho** | Reemissão com o mesmo número, tratamento de 204/539, cStat 120, painel de "emissão sem rejeição" | Depende de ACBr e SEFAZ. Não prometer taxa zero de rejeição |
| 4 | **Frota própria:** MDF-e, CIOT, motoristas, documentos vencendo | MDF-e (1º em produção em 07/12), frota 360, MIC multi-veículo | O CIOT depende de integração externa. O benchmark mostrou que o lock-in dos concorrentes é o CIOT |
| 5 | **Registro da DU-E sem despachante** | Wizard de DU-E, XML, validação, dossiê | **O registro direto ainda não está ligado em produção.** A primeira DU-E direta é a da Aquidaban, segunda-feira. Não vender como pronto antes disso |
| 6 | **Venda no mercado interno** (ST, IPI e monofásico de bebida) | Tabelas e consumo `INTERNO` prontos; war game leve escrito | **Não existe a tela nem a emissão.** Depende do contador (D-01). Só vender se eles exigirem |
| 7 | **Grupo com várias empresas** | Um tenant por CNPJ, com isolamento de falha fiscal | Não há visão consolidada de grupo. Matriz e filial com mesmo CNPJ base precisam de conferência |
| 8 | **Financeiro e contas a pagar** | Hub financeiro, contas a pagar, livro caixa | Conferir se querem conciliação bancária, câmbio e centro de custo |
| 9 | **Status em tempo real sem perguntar** (WhatsApp) | Painel e Processos com situação e motivo | WhatsApp ainda não existe. O IRIS (assistente) está só em briefing |
| 10 | **Conformidade e certificação (OEA)** | Projeto OEA em andamento na Colorado | Ainda não concluído. Citar como "em andamento" |

## Perguntas de descoberta (ordem sugerida)
1. Qual o volume por dia: carretas, NF-e, DU-E?
2. O que é exportação e o que é mercado interno?
3. Que sistema usam hoje? Quem digita as DU-E? Despachante próprio ou de fora?
4. O que mais atrasa ou gera retrabalho? Qual foi o último problema que custou dinheiro?
5. Têm sofrido com prazo do fim específico, rejeição de nota ou multa?
6. Quantas empresas e CNPJs fazem parte da operação?
7. Têm TI própria? Quem decide a compra de sistema?
8. Querem trocar o sistema todo ou resolver o comércio exterior?
9. O comprador final é no Paraguai? Passam pelo CCT hoje?

## Perguntas difíceis que eles podem fazer
- **"Quantas empresas usam e com que volume?"** Três tenants reais (exportadoras de fronteira). Dizer o volume real e que o isolamento por empresa protege uma da outra.
- **"E se cair?"** Há backup, health-check com rollback automático no deploy e um incidente real de 06/12 que foi recuperado. Não esconder isso se perguntarem.
- **"Onde ficam os dados?"** Cluster SaveInCloud, em São Paulo, com réplica. Isolamento por schema por empresa.
- **"Integra com o nosso ERP?"** Não sei, e precisa confirmar qual ERP eles usam antes de responder.
- **"Preço?"** Não há valor definido para esse porte. Modelo em estudo: preço híbrido com autonomia em degraus (ver memória de estratégia).
- **"Já fazem DU-E direta?"** Ainda em validação. Falar em piloto, não em produto fechado.

## Proposta de entrada
Piloto de 30 a 60 dias em **um fluxo** (exportação por rodovia: NF-e 7501, MIC/CRT, MDF-e e acompanhamento da DU-E), com tenant próprio, sem trocar o ERP deles. Critério de sucesso combinado antes: tempo por carreta, retrabalho e prazo do fim específico sob controle.

## Antes da conversa
- Ensaiar a demo de 15 minutos no `demoexport` (dados fictícios, sem nomes de clientes).
- Ter na mão o pico real de volume dos nossos tenants (sem citar nomes).

## Depois da conversa
- Preencher a coluna "o que ouvi" nesta mesma tabela e reordenar as dores.
- Só então abrir a Venda Local (war game leve já escrito) ou o que for a maior dor.

## Medição de limites (11/12/2026)
Método: consulta do saldo efetivo (a mais pesada e compartilhada), medida nos dados reais da Colorado (só leitura) e em tabelas **temporárias** no `softhamdev` (nada persistido, `ROLLBACK`), com as mesmas proporções da Colorado multiplicadas.

| Escala (× Colorado) | Itens de nota | Tempo da consulta |
|---|---|---|
| 1× (real hoje) | 2.190 | ~45 ms |
| 3× (tamanho estimado da Fortuna) | 6.570 | ~55 a 90 ms |
| 10× | 21.900 | ~100 a 150 ms |
| 30× | 65.700 | ~240 a 330 ms |

- Cresce de forma **linear**, sem salto quadrático. O banco não é o gargalo até pelo menos 30×.
- **Concorrência** (pool de 5 conexões, igual ao app): 10 requisições simultâneas p95 ~370 ms; 30, ~610 ms; 60, ~1,1 s. Cada carga de tela dispara várias consultas, então com muitos operadores ao mesmo tempo a fila do pool é o primeiro limite a aparecer. O cluster compartilhado tem teto de ~100 conexões somando todos os apps.
- **Não medido** (dependem de terceiros, e não se testa sem tocar em SEFAZ/Portal): tempo de autorização da NF-e no ACBr, ritmo de manifestação do CCT (hoje sequencial, até 50 MICs por envio, uma chamada por MIC) e limite por hora do Portal da DU-E (por pessoa, bloqueio progressivo de 1 h, 6 h e 24 h; nosso consumo de consulta já é orçado em 10, 20 e 36 por hora).
- Só o saldo foi medido. As listas de Processos e Memorandos, medidas antes, ficaram entre 37 e 113 ms com o volume atual.
