# 7. CRT — Carta de Porte

## O que é
O **CRT** (Conhecimento Rodoviário de Transporte / Carta de Porte Internacional) é o documento que **agrupa vários MICs** (relação 1 CRT : N MICs). É o conhecimento de transporte oficial do Mercosul, com campos numerados (1–26) e um verso de cláusulas gerais bilíngue (PT/ES).

## Como chegar
Menu **Exportação › CRT**.

## Passo a passo — criar um CRT
1. Clique em **Novo CRT**.
2. O número já vem preenchido — o CRT tem **numeração própria** (Cód. AANT + sequência), **independente** do MIC.
3. No painel de **MICs disponíveis**, marque os MICs que entram neste CRT.
4. Clique em **Preencher dos MICs** para somar pesos, valores e montar a relação de NF-es/documentos.
5. Clique em **Finalizar CRT**.

⚠️ **Atenção:** em CRT novo aparecem **só os MICs que ainda não estão em nenhum CRT**. Abrindo um CRT já gravado, a lista mostra **apenas os MICs dele**.

`[print: formulário do CRT com painel de MICs]`

## A numeração do CRT

O CRT tem **sequência própria**, em **Configurações › Transporte**, campo **Próximo nº do CRT**. Ao gravar, o contador avança sozinho.

⚠️ **Não acompanha o MIC.** Como um CRT engloba vários MICs, as duas sequências nunca coincidem — são contadores separados, de propósito.

## O que acontece ao finalizar
- Cada **MIC filho recebe o número do CRT** — o número aparece na coluna **CRT** da lista de MICs e no campo **CRT / Conhecimento** do formulário.
- Nos **processos** ligados, a aba DUE/CRT é atualizada com os números de **MIC** e **CRT**, e o **checklist do processo marca MIC e CRT sozinho** (você não precisa clicar em "Marcar").

## Imprimir a Carta de Porte
Na lista, clique no botão de impressão 🖨️. Saem:
- **Página 1:** os campos numerados **1–26** (remetente=exportadora, transportador, destinatário/consignatário=importador, pesos, valor, **moeda no campo 16 = "790 (R$)"**, documentos anexos com NFs/Fatura/DU-E).
- **Página 2:** as **cláusulas gerais** fixas, em duas colunas — português à esquerda, espanhol à direita —, com as 7 cláusulas numeradas. É o texto padrão do formulário; nada ali depende do CRT.

> 💡 A grafia do verso é a **do formulário que os clientes apresentam há anos** (tem alguns erros de digitação de origem). Foi mantida de propósito: o documento precisa bater com o que já foi entregue à aduana.

💡 O campo **Documentos anexos** já traz a faixa de NFs, o número da Fatura Comercial e a DU-E — montados a partir dos processos.

## Os blocos impressos (campos 1, 3, 4, 6 e 9)

Os quadros com nome e endereço são montados **a partir do cadastro**, sem completar nem deduzir nada — o que estiver no cadastro é o que sai impresso.

- **Campos 4, 6 e 9** (destinatário, consignatário e "notificar a") são o **mesmo bloco**: razão social, endereço completo e cidade/país. O formulário pede *"nome e endereço"* — **não leva identificação fiscal**, então o RUC não aparece aqui.
- **Campos 5, 7 e 8** trazem **cidade, UF e país** (ex.: `PONTA PORÃ - MS / BRASIL`, `PEDRO JUAN CABALLERO - PY / PARAGUAI`) **e a data**. O campo 8 usa o prazo de entrega quando você digita um; se não digitar, repete a data do CRT — Ponta Porã e Pedro Juan Caballero são cidades coladas, a entrega é no mesmo dia.
- **Campo 3** (transportador) leva CNPJ, Inscrição Estadual **e o e-mail** — preencha o e-mail no cadastro da transportadora, senão a linha sai faltando.
- **Campo 16** é a moeda em código ALADI: **`790 (R$)`**.
- **Campo 17 (Gastos a pagar)** tem uma primeira coluna com o **trecho** cobrado, em três linhas — origem, `A`, destino, sem o país:

  ```
  PONTA PORÃ - MS
         A
  PEDRO JUAN CABALLERO - PY
  ```

  O trecho é montado sozinho a partir dos campos 5 e 8. O valor do frete aparece na coluna
  **Valor destinatário**, com a moeda ao lado.

⚠️ **Endereço torto no documento = cadastro torto.** Se sair número repetido ou vírgula sobrando, conserte em **Cadastros › Clientes** — o sistema não "arruma" na impressão de propósito, para o documento refletir o cadastro.

> 💡 Quando o número já está escrito na rua (comum no Paraguai: *"CALLE NANAWA N 118 C/PANCHITO LOPEZ"*), grave o campo **Número** como **`S/N`**, como faz o documento oficial.

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: CRT `BR000000001` agrupando 2 MICs, com a cascata conferida (MICs e processos receberam o número).

⚠️ **Ainda não dirigido:** a impressão da Carta de Porte permanece em `E2`. Especificação campo a campo (frente e verso) em `docs/IMPRESSAO_MIC_CRT.md`.

---

⬅️ Anterior: [MIC e Enlastre](06-mic.md)  ·  ➡️ Próximo: [Fatura, Pack List e Remision](08-fatura.md)
