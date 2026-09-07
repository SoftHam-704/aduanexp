# 11. Chaveamento de Notas

## Para que serve
A indústria vendeu para a exportadora **sem ICMS**, com CFOP de fim específico de exportação (5501/6501). Isso é uma promessa: *"esta mercadoria vai ser exportada"*. O **chaveamento** é o documento que **prova à SEFAZ que a promessa foi cumprida** — mostrando, item a item, que cada pedaço da nota de compra virou exportação.

> É o documento que responde à pergunta do fiscal: **“a nota de entrada foi exportada integralmente?”**

## Objetivo
Uma planilha (`.xlsx`) com o amarrado completo: cada item da NF-e de exportação apontando para o item exato da nota da indústria, com a quantidade.

## Como acessar
Menu **Exportação › Chaveamento** (rota `/exportacao/chaveamento`).

Hero da página: **“Chaveamento de Notas”** · *Prova de fim específico · amarra item da NF-e de exportação ao item da nota de compra*.

## Como preencher / passo a passo
1. Clique em **Novo Chaveamento**.
2. O **Número** já vem preenchido (sequencial). É controle interno — **não sai na planilha**.
3. No painel da direita, **NF-es autorizadas · selecione as notas**, marque as notas do lote.
4. Clique em **Processar**.
5. A tabela central mostra as linhas que serão entregues. Confira.
6. Clique em **Salvar**.
7. Na lista, use o botão **⬇** para baixar o arquivo `CHAVEAMENTO-<nº>.xlsx`.

`[print: tela de chaveamento com painel de notas e a tabela processada]`

## As 6 colunas da planilha

| Coluna | O que é |
|---|---|
| **NFE** | Número da NF-e de exportação |
| **NFE_CHAVE** | Chave de acesso (44 dígitos) da nota de exportação |
| **SEQSAI** | Número do item **dentro da nota de exportação** |
| **NOTA DE COMPRA** | Chave de acesso da nota da indústria |
| **SEQENTR** | Número do item **dentro da nota de compra** |
| **QTD. TRIB.** | Quantidade tributável consumida daquele item |

> A planilha **não traz número nem data** — só as 6 colunas. O número do chaveamento serve para você saber o que já entregou.

## A regra que faz o resultado acontecer

**As duas sequências são de documentos diferentes e não se confundem.** O `SEQSAI` é a posição do item **na nota de exportação**; o `SEQENTR` é a posição **na nota da indústria**. O mesmo produto pode ser o item 1 de um lado e o item 3 do outro — e é justamente esse cruzamento que a SEFAZ confere contra os XMLs.

**O `SEQSAI` acompanha o XML autorizado, não o cadastro.** O sistema numera os itens exatamente como eles foram transmitidos na NF-e. Se ele usasse a sequência herdada da nota de entrada, a planilha apontaria itens que não existem na nota de saída — e o documento que existe para provar conformidade seria reprovado na conferência.

**O chaveamento sai da vinculação, não de digitação.** As linhas vêm do vínculo que você já fez no processo entre o item vendido e a nota de compra que o originou. Se um item não aparece na planilha, é porque falta esse vínculo — não é problema do chaveamento.

**Uma nota entra em um único chaveamento.** O sistema trava. Se a mesma nota entrasse em dois lotes, a mesma exportação seria declarada duas vezes à SEFAZ e a reconciliação (`comprado = exportado + vendido interno + em estoque`) passaria a mentir.

## Armadilhas

⚠️ **Só entram NF-es autorizadas.** A planilha carrega a **chave de acesso**, que só existe depois da autorização. Nota rejeitada ou em processamento não prova nada.

⚠️ **Em chaveamento novo aparecem só notas nunca chaveadas.** Se a lista abrir vazia com a mensagem *“Nenhuma NF-e autorizada disponível — todas já foram chaveadas”*, é porque não sobrou nota, não porque a tela quebrou.

⚠️ **Abrindo um chaveamento existente, a seleção fica travada** e mostra só as notas dele. Para trocar a composição do lote, exclua e refaça — ao excluir, as notas **voltam a ficar disponíveis**.

⚠️ **Confira o conteúdo da planilha, não só se ela baixou.** Um chaveamento sem vínculo de itens produziria um arquivo com as colunas e nenhuma linha. Hoje o sistema **recusa o download** nesse caso, mas o hábito de abrir e olhar vale para sempre.

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: chaveamento nº 1 com 3 notas, 4 linhas, planilha baixada e aberta no Excel.

---

⬅️ Anterior: [Configurações e E-mail](10-config-email.md)  ·  🏠 [Índice](README.md)
