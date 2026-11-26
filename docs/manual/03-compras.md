# 3. Compras (entrada de mercadoria)

## O que é
A mercadoria que você vai exportar **entra** no sistema a partir da **NF-e de compra** da indústria (a nota de entrada). Em vez de digitar tudo, você **importa o XML** da nota e o sistema cria o estoque e o lançamento financeiro automaticamente.

## Como chegar
Menu lateral **Exportação › NF-e Compra** (rota `/exportacao/nfe-compra`). Título da tela: **Compras — Entrada de NF-e** (subtítulo: *Importa a NF-e do fornecedor → estoque (e financeiro)*).

## Passo a passo — importar uma NF-e de entrada
1. Se quiser, ajuste antes os campos da barra de importação (veja abaixo).
2. Clique em **Importar XML** e selecione o **XML** da NF-e de compra (o arquivo que termina em `.xml`). Não há arrastar-e-soltar.
3. A importação é **direta**: não existe tela de prévia nem botão de confirmar. O sistema importa e mostra a mensagem de resultado; a nota aparece na lista, e ao abri-la você confere fornecedor, itens e valores.

Campos da barra de importação (valem para a nota que você importar em seguida):
- **% acréscimo (margem)** — aplicado sobre o custo para formar o valor de venda dos itens. Já vem preenchido com o padrão da empresa (Configurações › Dados gerais).
- **Custo adicional** — frete, IPI e outras despesas que compõem o custo. Vazio = usa o que vier no XML; preenchido = vale o seu valor, rateado entre os itens antes da margem.
- **Plano de contas (a pagar)** e **Centro de custo** — classificação da conta a pagar gerada pela nota.

Em vez do arquivo, há duas outras formas de trazer a nota:
- **Buscar XMLs (CNPJ)** — busca na SEFAZ as NF-e emitidas contra o CNPJ da empresa.
- **Por chave** — digite a **chave de acesso** (44 dígitos) e clique em **Buscar e importar**.

A lista tem busca (número, chave, fornecedor, produto) e filtro por período.

## O que a importação gera
- **Estoque (nota de entrada):** os itens da nota entram com quantidade, peso e valor — é o que você vai consumir nos processos de exportação.
- **Conta a pagar:** um lançamento no financeiro com o valor e o vencimento da nota, vinculado ao fornecedor.

Ao abrir uma nota, a coluna **Marca** de cada item é **editável**: a marca sai na Fatura Agregada. O texto em cinza é a marca que viria do cadastro do fornecedor (ou o nome dele); digite para sobrepor só aquele item.

`[print: tela de importação de XML]`

## Por que isso importa para a reconciliação
O que entra aqui é o **"comprado"**. Mais tarde, o sistema compara:

> **comprado = exportado + vendido no mercado interno + em estoque**

Ou seja: tudo que entra por Compras é a referência para saber quanto já saiu (exportação) e quanto ainda resta.

⚠️ **Atenção:** o XML da nota de entrada é guardado **como veio** (documento fiscal). Não tente "ajustar" a nota depois — ela é a prova da origem da mercadoria.

---

⬅️ Anterior: [Cadastros](02-cadastros.md)  ·  ➡️ Próximo: [Processos](04-processos.md)
