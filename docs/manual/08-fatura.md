# 8. Fatura, Pack List e Remision

## O que é
A **Fatura Comercial Agregada** consolida **vários processos** numa única fatura comercial (pode até misturar processos de indústrias diferentes). A partir dela saem três impressões: **Fatura Comercial**, **Pack List** e **Remision**.

## Como chegar
Menu **Exportação › Fatura Agregada**.

## Passo a passo — montar uma fatura
1. Clique em **Nova Fatura**.
2. O número já vem preenchido no formato **NN/AAAA** (ex.: `01/2026`) — dois dígitos e o ano.
3. No painel **Relação de notas**, marque os processos que entram na fatura.
4. Clique em **Processar (somatória)** — o sistema soma volumes, pesos, valor e junta marcas/espécies.
5. Confira e clique em **Salvar Fatura**.

⚠️ **Atenção:** em fatura nova aparecem **só os processos que ainda não estão em nenhuma Fatura Agregada**. Quem já tem um número de fatura **digitado à mão** no processo **continua aparecendo**, marcado com o aviso **nº anotado: …** — o texto digitado não esconde o processo. Abrindo uma fatura já gravada, a lista mostra **apenas os processos dela**. Ao salvar, o número é gravado no campo "Fatura Comercial" de cada processo.

## A numeração da fatura

A sequência é **própria de cada ano e volta ao 1 na virada** — a fatura seguinte a `47/2026` é `01/2027`. Não há contador em Configurações: o sistema calcula pelo maior número já usado **naquele ano**.

⚠️ O número é editável. Se você digitar algo fora do padrão `NN/AAAA`, a sugestão automática ignora aquele registro em vez de travar — mas o próximo número pode sair diferente do esperado.

💡 O total **Marcas** e **Espécies** vem do campo correspondente na aba **Volumes** de cada processo. Já a **marca de cada linha** da Fatura Comercial vem da **nota de entrada** (e do cadastro do fornecedor).

💡 O formulário tem o campo **Prazo de pagamento** (ex.: `AL CONTADO`, `30 DÍAS`). Quando preenchido, ele sai no fim da Fatura Comercial, na faixa **INCOTERM / PLAZO DE PAGO** (só aparece o que tiver valor).

⚠️ **A fatura é o último documento do fluxo.** A ordem real é `processo → NF-e 7501 → MIC → CRT → fatura`. Preencher o número da fatura antes disso é antecipação — na NF-e ele nem aparece.

## A regra das linhas da fatura

Cada linha da Fatura Comercial usa a medida **comercial** do item: **quantidade, unidade e preço unitário do que foi vendido** (peças, caixas, m²). Por isso `quantidade × preço unitário` **fecha exatamente** com o total da linha.

A coluna **Validade** mostra a **validade do lote** informada no item do processo (**Processos › Detalhe do item › Validade do lote**, ao lado de **Número do lote**); se ninguém informou, a célula sai em branco. O **peso** não entra na linha — ele aparece nos totais (**Peso bruto total** e **Peso líq. total**), que é onde a aduana o procura.

> 💡 O mesmo item costuma ter duas medidas (ex.: `100 PEC` comercial e `129 KG` tributável). A fatura é documento de **venda**, então mostra a comercial. A NF-e carrega as duas.

`[print: Fatura Agregada — relação de notas + processar]`

## As três impressões
Na lista, cada fatura tem três botões:

| Botão | O que é |
|---|---|
| **Imprimir Fatura** 🖨️ | A **Fatura Comercial** — documento com cabeçalho da exportadora, remetente/destinatário, itens **agrupados por NCM** (com subtotais; colunas Quant, Und, Lote, Validade, Produto, Marca, Vl. Unit. e Total), totais, faixa INCOTERM / PLAZO DE PAGO, valor por extenso e assinatura |
| **P.List** 📋 | O **Pack List** — lista corrida de todos os itens com **código de barras**, NCM, lote e preço; rodapé com quantidades, marcas e pesos |
| **Remision** 🌐 | O **remito paraguaio** — é o **mesmo Pack List**, com o valor por extenso em **inglês** |

💡 A **Fatura Comercial** usa um cabeçalho com a logo e os dados da exportadora (é documento comercial). O **Pack List** e o **Remision** trazem o bloco do emitente no topo, no formato do modelo da aduana.

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: fatura `01/2026` consolidando 3 processos, com as três impressões conferidas. Os totais bateram com o CRT (`43.622,3210 kg` bruto · `41.179,2162 kg` líquido · `R$ 43.829,64`).

---

⬅️ Anterior: [CRT](07-crt.md)  ·  ➡️ Próximo: [Financeiro](09-financeiro.md)
