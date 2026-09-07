# 4. Processos de exportação

## O que é
O **processo** é o coração do AduanExp — é cada operação de exportação. Ele nasce dentro de um **Memorando** (o processo-mãe, que agrupa processos de um mesmo contexto) e reúne tudo: o importador, a rota, os itens, os pesos, os valores e os documentos gerados (NF-e, MIC, CRT, fatura, DU-E).

> 💡 **O número do processo é o mesmo número da NF-e de exportação.**

## Como chegar
Menu **Exportação › Processos** (Hub de Processos).

## A tela (Hub de Processos)
Funciona como **mãe e filho**:
- À esquerda/encima, os **Memorandos**.
- Ao selecionar um memorando, aparecem os **Processos** dele.
- Ao abrir um processo, você vê os detalhes e os documentos ligados a ele.

`[print: Hub de Processos — memorando e processos]`

## Campos principais do processo
| Campo | O que é |
|---|---|
| **Cliente (importador)** | Para quem você exporta |
| **Corredor logístico** | A rota: Ponta Porã, Corumbá ou Bioceânica — define quais documentos são exigidos |
| **Incoterm / Moeda** | Termo de comércio (FOB, CIF...) e a moeda da operação |
| **Itens** | Os produtos: quantidade, peso, valor (origem da NF-e) |
| **Volumes** | Quantidade de volumes, **espécie** e **marca** (alimentam a Fatura e o MIC) |
| **Totais** | Valor dos produtos e da nota |
| **Aba DUE/CRT** | Registro de exportação, chave da DU-E, nº da fatura, MIC e CRT |

⚠️ **Atenção ao corredor:** ele define o **checklist de documentos**. Rodoviário (Ponta Porã/Corumbá) usa **MIC/CRT**; rota fluvial usa **Conhecimento Aquaviário**.

## Como montar os itens do processo

Os itens saem das notas de compra que já estão no sistema:

1. Clique em **Vincular do estoque**.
2. Escolha o **fornecedor** — o seletor mostra o **CNPJ** junto do nome.
3. Marque os itens das notas dele e informe a quantidade que vai neste processo.

⚠️ **O CNPJ no seletor não é enfeite.** Uma mesma indústria costuma ter várias filiais com nome idêntico (Saint-Gobain, por exemplo). Vincular a filial errada corrompe o chaveamento e a prova de fim específico lá na frente — e o erro só aparece meses depois, na conferência da SEFAZ.

💡 O botão **Importar XML** continua existindo para o caso raro da nota chegar no meio da montagem. O caminho normal é **Vincular do estoque**, porque os XMLs já foram importados em **Compras**.

## O checklist de documentos

Cada processo mostra a faixa **Documentos exigidos**, derivada do **corredor**, com um contador de obrigatórios prontos.

- **NF-e, DU-E, MIC e CRT** marcam **sozinhos** quando o documento existe no sistema — você não clica em "Marcar".
- Os demais (Fatura, Packing, Certificado de Origem) são marcados à mão, porque são providenciados fora.

⚠️ **NF-e em `PROCESSANDO` não marca como pronta** — o checklist mostra *"transmitindo à SEFAZ…"*. Só a **autorizada** conta.

## O fluxo a partir do processo
Com o processo montado, a jornada segue assim:

1. **Emitir a NF-e 7501** — botão **Dados do processo / Emitir NF-e** (capítulo [NF-e de Exportação](05-nfe-7501.md)).
2. Agrupar as NF-es autorizadas num **MIC** (capítulo [MIC](06-mic.md)).
3. Agrupar MICs num **CRT** (capítulo [CRT](07-crt.md)).
4. Consolidar processos numa **Fatura Comercial** (capítulo [Fatura](08-fatura.md)).
5. Montar o **Chaveamento** para a SEFAZ (capítulo [Chaveamento](11-chaveamento.md)).
6. Registrar a **DU-E** no Siscomex *(em implementação)*.

💡 Os campos **MIC**, **CRT** e **Fatura Comercial** da aba DUE/CRT são preenchidos **automaticamente** quando você finaliza esses documentos — você não digita à mão.

## A regra que faz o resultado acontecer

**Depois da NF-e autorizada, o processo trava.** Não dá mais para vincular item, desvincular, mudar quantidade nem trocar o número da nota. A NF-e é registro fiscal: mexer no processo por baixo dela criaria uma nota que não corresponde a nada.

> 💡 **É por isso que os itens são livres até ali.** O exportador dimensiona a carga pelo que cabe no caminhão — o que não coube fica em estoque para o próximo processo.

**O número do processo é único** e não se repete. Como ele **é** o número da NF-e, um número repetido significaria duas notas com a mesma identidade.

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: três processos montados a partir de notas reais, com itens vinculados do estoque, NF-e emitida e checklist conferido.

---

⬅️ Anterior: [Compras](03-compras.md)  ·  ➡️ Próximo: [NF-e de Exportação](05-nfe-7501.md)
