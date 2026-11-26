# 9. Financeiro

O módulo financeiro acompanha o dinheiro da operação: o que você tem a pagar e a receber e o movimento de caixa. Fica no menu **Financeiro** (Painel, Contas a Pagar, Plano de Contas, Centro de Custo e Livro Caixa).

## Painel
A **visão geral** — primeiro item do menu **Financeiro** (**Painel**); o título da tela é **Financeiro**. Quatro números:

| Card | O que mostra |
|---|---|
| **Vencido a pagar** | O que já passou do vencimento. Fica **verde** quando não há nada vencido. |
| **Total a pagar** | Tudo em aberto, com o que vence hoje e nos próximos 7 dias. |
| **Parado em mercadoria** | Quanto você comprou e **ainda não exportou nem vendeu**. Leva à Reconciliação. |
| **Exportado no período** | O que saiu com NF-e **autorizada**. Leva aos Processos. |

💡 **Por que "parado em mercadoria" está no financeiro:** numa comercial exportadora a dívida com a
indústria nasce da mercadoria que entrou. A pergunta que importa não é só *"quanto devo"*, mas
*"quanto do que devo ainda está no depósito"*. Esse número é dinheiro parado — e o relógio do fim
específico corre sobre ele.

⚠️ Diferente dos outros três, ele **não muda com o filtro de período**: é uma posição de hoje, não um
movimento do mês.

📌 **"A Receber" saiu do painel** enquanto o fluxo não existe (ver abaixo) — um card que só sabe
mostrar zero ensina a ignorar o painel. **Não há Contas a Receber no menu.**

`[print: Painel do Financeiro]`

## Plano de Contas
A **estrutura de categorias** (receitas e despesas) usada para classificar os lançamentos. Cadastre/organize aqui as contas que você usa no dia a dia.

## Centro de Custo
Tela própria no menu **Financeiro** para organizar os centros de custo.

## Contas a Pagar
Lista dos compromissos a pagar — inclusive os que vêm automaticamente das **Compras** (importação de XML gera a conta a pagar). Botões no topo da tela: **Baixa em lote**, **Relatório** e **Nova Conta**.

### Dar baixa em uma conta
1. Encontre a conta na lista.
2. Clique no botão **Baixar** da linha (registrar o pagamento). Para quitar várias parcelas de uma vez, use **Baixa em lote**.
3. Informe a data e o valor pago e confirme.

💡 A baixa é o que move a conta de "em aberto" para "paga" e reflete no caixa.

## Livro Caixa
O **movimento de entradas e saídas** — o extrato do caixa, com os lançamentos e o saldo.

## Contas a Receber
*(Ainda não existe — não há item no menu.)* Está previsto espelhar as Contas a Pagar, do lado do que se tem a receber.

---

⬅️ Anterior: [Fatura](08-fatura.md)  ·  ➡️ Próximo: [Configurações e E-mail](10-config-email.md)
