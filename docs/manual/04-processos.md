# 4. Processos de exportação

## O que é
O **processo** é o coração do AduanExp — é cada operação de exportação. Ele nasce dentro de um **Memorando** (o processo-mãe, que agrupa processos de um mesmo contexto) e reúne tudo: o importador, a rota, os itens, os pesos, os valores e os documentos gerados (NF-e, MIC, CRT, fatura, DU-E).

> 💡 **Na primeira emissão, a NF-e normalmente sai com o número do processo** — mas isso não é regra fixa: o campo **Nº Nota Export.** permite fixar outro número à mão, e na reemissão o número vem da sequência fiscal (veja *A numeração*, no final deste capítulo). Na lista, **Nº Processo** e **Nº NF-e** são colunas separadas.

## Como chegar
Menu lateral **Exportação › Processos** (rota `/exportacao/processos`). Título da tela: **Processos de Exportação** (sobretítulo *Memorando → Processo*).

## A tela
No topo ficam: o **seletor de ano** (setas ao lado do ano), a **busca** (fornecedor, referência, nº do processo ou nº da NF-e), os chips de resumo **Memorandos**, **Processos**, **Exportado** (valor) e **Peso**, o botão **Fila de Emissão** e o botão **Novo Memorando**. A tela usa a **largura inteira** da janela.

Funciona como **mãe e filho**: à esquerda a coluna de **Memorandos**; à direita, o conteúdo muda conforme o que você seleciona.

### Tela inicial (nenhum memorando selecionado)
Em vez de uma área vazia, a direita mostra:
- **Precisa de você** — só aparece quando há processo **com itens e ainda sem NF-e de exportação autorizada** (ou em transmissão). Cada linha traz memorando, fornecedor, cliente, corredor, nº de itens e valor; **clicar abre o memorando e o processo direto**. O botão **Fila de Emissão** fica no cabeçalho do bloco.
- **Memorandos** — lista larga com número, data, fornecedor, nº de processos e valor; clicar abre o memorando. Se não houver nada esperando NF-e, o cabeçalho diz *"tudo em dia"*.

### Memorando selecionado
Aparece a lista de **Processos** dele, com as colunas **Nº Processo**, **Cliente (importador)**, **Nº NF-e**, **Documentos**, **Data**, **Corredor**, **Valor** e **Status**. A coluna **Documentos** mostra **cinco marcas** por processo — **NF-e**, **Fatura**, **DU-E**, **MIC** e **CRT** — cada uma com **ponto + texto** (nunca só cor):
- ponto cheio = **pronto**; ponto vazio/cinza = **pendente**; na NF-e, âmbar = **transmitindo à SEFAZ**.
- Passar o mouse mostra o número (ex.: *MIC BR000000001*). A coluna ordena pela quantidade de documentos prontos.
- As marcas seguem **a mesma regra do checklist** do processo (próxima seção): NF-e só conta se **autorizada**; MIC e CRT vêm da relação NF-e → MIC → CRT; **DU-E** conta com nº de DU-E registrada ou chave; **Fatura** conta quando a fatura comercial foi **marcada como pronta** no processo (o campo *Fatura comercial nº* sozinho não conta).

### Processo aberto (detalhe)
- **Cabeçalho:** *Nº do processo · cliente*, selo **NF-e emitida / NF-e pendente**, botões **Excluir** e **Fechar**.
- **Ficha:** corredor, modal, Incoterm, país de destino, transportadora, veículo (cavalo + reboque/semi), aduana de saída e **MIC / CRT**; ao lado, o cartão **Total da nota** (com o nº da NF-e, ou *"NF-e ainda não emitida"*).
- **Documentos exigidos** (checklist — veja abaixo) e a grade de **Itens do processo**, com **Importar XML** e **Vincular do estoque**.
- **Barra de baixo:** menu **Imprimir ▾** (Carta, Espelho NF-e, Fatura Comercial, Packing List, Fatura Pallets; **DANFE (ACBr)** e **DANFE 2 unidades** só aparecem com a NF-e emitida; *Memos/Data* aparece apagado, **"em breve"**), botão de **atualizar** (ícone) e, à direita, **Dados do processo / Emitir NF-e**.

`[print: Processos de Exportação — tela inicial / lista com marcas / detalhe]`

## Campos principais do processo
| Campo | O que é |
|---|---|
| **Cliente (importador)** | Para quem você exporta |
| **Corredor logístico** | A rota: Ponta Porã, Corumbá ou Bioceânica — define quais documentos são exigidos |
| **Incoterm / Moeda** | Termo de comércio (FOB, CIF...) e a moeda da operação |
| **Itens** | Os produtos: quantidade, peso, valor (origem da NF-e) |
| **Volumes** | Quantidade de volumes, **espécie** e **marca** (alimentam a Fatura e o MIC) |
| **Totais** | Valor dos produtos e da nota |
| **Aba DUE / CRT** | **DU-E nº**, **DU-E (chave de acesso)**, **MIC nº**, **CRT nº**, **Fatura comercial nº** e **Declaração de despacho** |

⚠️ **Atenção ao corredor:** ele define o **checklist de documentos**. Rodoviário (Ponta Porã/Corumbá) usa **MIC/CRT**; rota fluvial usa **Conhecimento Aquaviário**.

## Como montar os itens do processo

Os itens saem das notas de compra que já estão no sistema:

1. Clique em **Vincular do estoque**.
2. Escolha o **fornecedor** — o seletor mostra o **CNPJ** junto do nome.
3. Marque os itens das notas dele e informe a quantidade que vai neste processo.

**Mudar a quantidade depois** (por exemplo, não coube tudo no caminhão): edite a quantidade do item no processo. O sistema recalcula junto o valor, a **quantidade tributável** e, quando ela é em KG, o **peso líquido**, na proporção da nota do fornecedor. Se você já tinha corrigido a quantidade tributável à mão, a sua correção é mantida, na mesma proporção.

⚠️ **O CNPJ no seletor não é enfeite.** Uma mesma indústria costuma ter várias filiais com nome idêntico. Vincular a filial errada corrompe o chaveamento e a prova de fim específico lá na frente — e o erro só aparece meses depois, na conferência da SEFAZ.

💡 O botão **Importar XML** continua existindo para o caso raro da nota chegar no meio da montagem. O caminho normal é **Vincular do estoque**, porque os XMLs já foram importados em **Compras**.

## O checklist de documentos

Cada processo mostra o quadro **Documentos exigidos**, derivado do **corredor**, com um contador de obrigatórios prontos. Cada documento é uma pílula com a sigla, um círculo (cheio = pronto) e, quando falta, o botão **+** para marcar como pronto (o `*` indica obrigatório; passe o mouse para ver o que é o documento).

- **NF-e, DU-E, MIC e CRT** marcam **sozinhos** — você não clica em "Marcar". A NF-e marca quando está autorizada; MIC e CRT, quando o documento existe no sistema. A **DU-E** só marca se o processo tiver o **DU-E nº** (gravado automaticamente apenas por uma DU-E registrada em **produção**) ou a **DU-E (chave de acesso)** digitada na aba DUE / CRT. DU-E em rascunho ou registrada só em **validação** **não** marca o item.
- Os demais (Fatura, Packing, Certificado de Origem) são marcados à mão, porque são providenciados fora.

⚠️ **NF-e em `PROCESSANDO` não marca como pronta** — o checklist mostra *"transmitindo à SEFAZ…"*. Só a **autorizada** conta.

## O modal "Processo Nº X · dados e emissão"
Abre pelo botão **Dados do processo / Emitir NF-e**. As seções ficam em **abas na lateral esquerda** do modal: **Cabeçalho** (campos em grade: nº da nota, corredor, modal, tipo de exportação, regime, Incoterm, país destino, aduanas), **Transportador**, **DUE / CRT**, **Volumes** e **Dados adicionais**. O selo no topo indica *NF-e pendente* ou *NF-e emitida*.

## O fluxo a partir do processo
Com o processo montado, a jornada segue assim:

1. **Emitir a NF-e 7501** — botão **Dados do processo / Emitir NF-e** (capítulo [NF-e de Exportação](05-nfe-7501.md)).
2. Agrupar as NF-es autorizadas num **MIC** (capítulo [MIC](06-mic.md)).
3. Agrupar MICs num **CRT** (capítulo [CRT](07-crt.md)).
4. Consolidar processos numa **Fatura Comercial** (capítulo [Fatura](08-fatura.md)).
5. Montar o **Chaveamento** para a SEFAZ (capítulo [Chaveamento](11-chaveamento.md)).
6. Registrar a **DU-E** no Siscomex (capítulo [DU-E](12-due.md) — o módulo está no ar e trabalha **por CRT**).

💡 Os campos **MIC nº**, **CRT nº** e **Fatura comercial nº** da aba DUE / CRT são preenchidos **automaticamente** quando você finaliza esses documentos — você não digita à mão.

## A regra que faz o resultado acontecer

**Depois da NF-e autorizada, o processo trava.** Não dá mais para vincular item, desvincular, mudar quantidade nem trocar o número da nota. A NF-e é registro fiscal: mexer no processo por baixo dela criaria uma nota que não corresponde a nada.

> 💡 **É por isso que os itens são livres até ali.** O exportador dimensiona a carga pelo que cabe no caminhão — o que não coube fica em estoque para o próximo processo.

**O número do processo é único** e não se repete (*"Já existe um processo com este número."*).

## A numeração da NF-e
- **Primeira emissão:** se o campo **Nº Nota Export.** (aba **Cabeçalho**) estiver vazio, o sistema tenta o número do processo — o campo mostra apenas uma *sugestão*. Se outro processo emitir antes, o número real pode ser outro; a nota nunca sai com número repetido.
- **Número fixado à mão:** preenchendo **Nº Nota Export.**, esse número tem prioridade.
- **Reemissão** (por exemplo, após cancelamento): o número anterior já está queimado na SEFAZ; se o campo estiver vazio, o número vem da **sequência fiscal** (Configurações › NF-e). Se preferir, digite o próximo número livre no campo.
- **Duplicidade na SEFAZ (204/539):** o sistema avança sozinho para o próximo número livre e tenta de novo, **até 5 tentativas**. O número que a nota levou fica gravado no processo.

## A Fila de Emissão
Botão **Fila de Emissão**, no topo da tela. Abre a janela **Fila de Emissão · todos os fornecedores**, que lista os **processos prontos para emitir** de todos os memorandos (sem precisar trocar de fornecedor a cada nota), com as colunas **Processo**, **Fornecedor**, **Cliente** e **Nº Nota**.
1. Digite o **Nº Nota** de cada processo (o campo mostra *sugestão: nº do processo*); ao sair do campo, o número é salvo.
2. Clique em **Espelho** para conferir a nota e emitir.
3. Ao fechar o espelho a lista recarrega: o processo que já emitiu sai da fila. Sem pendências, aparece *"Nenhum processo pendente de emissão agora."*

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: três processos montados a partir de notas reais, com itens vinculados do estoque, NF-e emitida e checklist conferido.

---

⬅️ Anterior: [Compras](03-compras.md)  ·  ➡️ Próximo: [NF-e de Exportação](05-nfe-7501.md)

> **Atualização de 26/11/2026 (tarde):** a tela inicial, a lista de processos com as marcas de documentos, o detalhe do processo e o menu **Imprimir ▾** foram redesenhados e são **`E2`** (lidos no código; o redesenho foi conferido em imagem de tela pelo dono, mas o capítulo não foi dirigido passo a passo). A antiga linha *NF-e → DU-E → Averbada* **deixou de existir**.
>
> **Atualização de 26/11/2026:** as partes reescritas nesta data (numeração da NF-e, Fila de Emissão, modal de dados com abas na lateral, botões da tela de NF-e) são **`E2`** — lidas no código, não dirigidas ao vivo. O nível do rodapé acima vale para o que já era do capítulo em agosto.
