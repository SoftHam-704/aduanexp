# 3. Compras (entrada de mercadoria)

## O que é
A mercadoria que você vai exportar **entra** no sistema a partir da **NF-e de compra** da indústria (a nota de entrada). Em vez de digitar tudo, você **importa o XML** da nota e o sistema cria o estoque e o lançamento financeiro automaticamente.

## Como chegar
Menu **Exportação › NF-e de Compra**.

## Passo a passo — importar uma NF-e de entrada
1. Clique em **Importar XML** (ou arraste o arquivo).
2. Selecione o **XML** da NF-e de compra (o arquivo que termina em `.xml`).
3. O sistema lê a nota e mostra os dados (fornecedor, itens, valores) para conferência.
4. Confira e **confirme**.

## O que a importação gera
- **Estoque (nota de entrada):** os itens da nota entram com quantidade, peso e valor — é o que você vai consumir nos processos de exportação.
- **Conta a pagar:** um lançamento no financeiro com o valor e o vencimento da nota, vinculado ao fornecedor.

`[print: tela de importação de XML com a prévia dos itens]`

## Por que isso importa para a reconciliação
O que entra aqui é o **"comprado"**. Mais tarde, o sistema compara:

> **comprado = exportado + vendido no mercado interno + em estoque**

Ou seja: tudo que entra por Compras é a referência para saber quanto já saiu (exportação) e quanto ainda resta.

⚠️ **Atenção:** o XML da nota de entrada é guardado **como veio** (documento fiscal). Não tente "ajustar" a nota depois — ela é a prova da origem da mercadoria.

---

⬅️ Anterior: [Cadastros](02-cadastros.md)  ·  ➡️ Próximo: [Processos](04-processos.md)
