# 15. Factura Proforma

## Para que serve
O fabricante manda um **orçamento** e a exportadora precisa devolver ao importador uma **proposta comercial** com os preços e as condições da venda. A **Factura Proforma** é essa proposta: você lança os itens do orçamento, completa os dados e **imprime**.

⚠️ **A proforma é um serviço AVULSO.** Ela **não é documento fiscal**, **não vira processo**, **não gera NF-e** e **não baixa nem movimenta estoque**. Nada nesta tela escreve em Processos, Produtos ou notas de entrada. Item sem cadastro é o caso normal: tudo é texto.

## Objetivo
Montar a proforma rapidamente a partir do orçamento do fabricante — o sistema lê os itens (por IA, por colagem ou digitação), ajuda a achar o **NCM** de cada um e só deixa **emitir** quando todos os NCM estiverem confirmados.

## Como acessar
- Menu lateral **Exportação › Factura Proforma** (rota `/exportacao/proforma`).
- Título da página: **Factura Proforma**. Subtítulo: *Proposta comercial avulsa · não gera NF-e nem movimenta estoque*.
- Botão **Nova Proforma** no canto superior direito.

## Passo a passo — criar uma proforma
1. Clique em **Nova Proforma**. A tela de cabeçalho abre com a data de hoje e alguns padrões (**Transporte** `RODOVIARIO`, **Espécie** `CX`, **País de origem** `BRASIL`, **País de destino** `PARAGUAY`) — todos editáveis.
2. Confira o **Nº da proforma**. O formato é **001–999/ANO**. O sistema **sugere o próximo número do ano** (maior número do ano + 1). Se ainda não há proforma naquele ano, o campo vem **vazio** e **você digita o primeiro número** — a sequência é sua. Ao sair do campo, o número é completado com zeros (ex.: `7` vira `007`). Depois de salva, o número **não pode mais ser alterado**.
3. Preencha o cabeçalho (campos abaixo).
4. Carregue os itens (Magic Load, colagem ou digitação — seções seguintes).
5. Resolva os NCM (seção **NCM**).
6. Clique em **Salvar**. Ela fica como **RASCUNHO**.
7. Na lista, clique no ícone **Emitir** (✓) quando estiver tudo conferido.
8. Clique no ícone **Imprimir** para abrir a folha e imprimir.

Exigências ao **Salvar**: o número entre 1 e 999 (*"Informe o número da proforma (1 a 999)."*) e **ao menos um item** (*"Adicione ao menos um item."*). Se o número já existir no ano: *"Já existe proforma com este número neste ano."*

### Campos do cabeçalho
| Campo | Observação |
|---|---|
| **Nº da proforma** | `NNN/ANO`; só editável ao criar |
| **Data** | Data da proforma |
| **Fabricante (origem do orçamento)** | Nome do fabricante |
| **CNPJ do fabricante** | Junto com o nome, identifica o fabricante para a **memória de NCM** |
| **Nº do pedido** | Pedido do orçamento |
| **Importador (do cadastro, opcional)** | Lista de **Clientes**; ao escolher, preenche razão social, documento e endereço. Opção *— digitar manualmente —* |
| **Importador — razão social**, **RUC / documento**, **Endereço do importador** | Editáveis mesmo após escolher do cadastro |
| **Incoterm** | Lista dos Incoterms |
| **Forma de pagamento** | Texto livre (ex.: `A VISTA`) |
| **Volumes**, **Espécie**, **Peso bruto (kg)**, **Peso líquido (kg)** | Totais da carga |
| **Transporte** | Texto livre |
| **Porto de embarque**, **Porto de destino**, **Fronteira de cruze** | Texto livre |
| **País de origem**, **País de destino** | Texto livre |
| **Valor do frete** | Campo gravado na proforma; **não** compõe o total dos itens |

## Carregar os itens do orçamento
Bloco **Carregar os itens do orçamento**. Os três caminhos **acrescentam** à lista — **nunca substituem** o que você já conferiu (dá para carregar dois orçamentos na mesma proforma).

### 1) Magic Load (IA)
1. Clique em **Magic Load (IA)** e escolha o arquivo: **PDF, PNG, JPG/JPEG, WEBP, TXT ou CSV**, de **até 15 MB**.
2. O botão mostra *"Lendo…"*. A IA devolve os itens — **código, descrição, quantidade e preço unitário** — **sem gravar nada**.
3. Aparece a mensagem *"N itens lidos por texto/imagem. Confira antes de salvar."* Os itens entram na lista abaixo.
4. **Confira quantidade e preço de cada item**, e só então salve.

Pontos que você precisa saber:
- ⚠️ **Privacidade: o conteúdo do orçamento é enviado a um provedor externo de IA** (OpenAI para texto; Gemini como reserva e **obrigatório** para ler PDF escaneado e imagens). Não envie o que não pode sair da empresa.
- **PDF digital** (com texto): o texto é extraído e enviado à IA. **PDF escaneado ou imagem**: vai por leitura de imagem (visão), que usa a Gemini.
- ⚠️ **NCM lido do documento entra como já confirmado.** Se o orçamento trouxer um NCM de 8 dígitos, o Magic Load o aceita como **digitado/confirmado**. **Confira mesmo assim** — a tela não vai mais cobrar você por ele.
- O Magic Load **não deduz NCM**: se o documento não traz, o campo fica vazio.
- Linhas **sem código** são descartadas pela leitura. Linhas de total, frete, peso e observações não são itens.
- Se o botão estiver apagado e aparecer *"leitura por IA indisponível neste servidor; use a colagem abaixo"*, o servidor não tem IA configurada.
- Mensagens possíveis: *"A leitura não encontrou itens no documento. Confira o arquivo ou cole a lista manualmente."* e *"Formato não suportado…"*.

### 2) Colar a lista
Em **Ou cole a lista**, cole o texto com colunas separadas por **TAB** ou **2 ou mais espaços** — na ordem **código · descrição · quantidade · unitário · total**.
- **Importar linhas** separa as colunas por uma **regra simples (heurística)**: a quantidade é o antepenúltimo número da linha e o unitário o penúltimo. **Confira cada linha** — texto de PDF colado costuma sair sem separador entre colunas e o resultado pode vir errado.
- **Separar com IA** manda o texto colado à IA (mesmo provedor externo do Magic Load) para separar as colunas — útil quando a colagem sai embaralhada.
- Linhas com menos de 3 colunas são ignoradas. Se nada for separado: *"Não consegui separar as colunas. Cole com TAB ou com espaçamento entre as colunas."*
- Aceita números no formato brasileiro (`1.234,56`) e americano (`1,234.56`).

### 3) Digitar
Clique em **+ Item** e preencha **Código**, **Descrição**, **NCM**, **Qtd** e **Unitário**. O **Total** da linha é Qtd × Unitário; o **Valor total** da proforma aparece no rodapé dos itens. O ícone da lixeira remove o item.

## NCM — a cascata e a trava
O orçamento do fabricante normalmente **não traz NCM**. O botão **Buscar NCM** roda a **cascata** (sem gravar nada) e **só preenche itens que estão sem NCM** — nunca sobrescreve o que você digitou.

| Ordem | Origem | Cor/texto na tela | Confirmado? |
|---|---|---|---|
| 1 | **Memória** — esta mesma proforma já usou este fabricante + código | verde — *memória* | Sim |
| 2 | **Histórico de compras** — o mesmo código do fornecedor já entrou numa nota de compra (o NCM mais recente) | azul — *histórico* | Sim |
| 3 | **Histórico por descrição** — descrição idêntica em outra entrada | amarelo — *histórico (descrição)* | **Não** — precisa ser confirmado |
| 4 | **Palpite por semelhança** de texto | vermelho — *palpite — confirme* | **Nunca aplicado sozinho** |
| — | **Digitado** por você (ou lido do documento pelo Magic Load) | verde — *digitado* | Sim |

- O **palpite** aparece como sugestão (*"palpite: NCM — descrição (xx%)"*) com o botão **usar**. Ele **não** é aplicado sozinho porque, nos testes do código, a semelhança de texto agarrou no acabamento ("laminada") em vez do produto — resultado plausível, com número oficial, e errado.
- Ao lado do NCM aparece a **descrição oficial** do código, para você conferir o que está aceitando.
- **Aplicar NCM a todos** pergunta um NCM de 8 dígitos e o aplica a **todos os itens que estão sem** (marca como digitado/confirmado).
- Para **confirmar** um NCM que veio como *histórico (descrição)*, edite o campo (digite o NCM de novo): editar marca como **digitado** e confirmado.
- Aviso acima da lista: *"⚠ N sem NCM confirmado — a proforma não pode ser emitida assim."* Na lista de proformas, a coluna **Sem NCM** mostra quantos itens estão pendentes.

### A trava de emissão
**Emitir** é recusado com *"N itens estão sem NCM confirmado. A proforma não pode ser emitida com classificação em branco ou por adivinhação."* enquanto houver item **sem NCM** ou **com NCM não confirmado**.

## Regras do ciclo de vida
| Situação | O que pode |
|---|---|
| **RASCUNHO** | Editar, **Emitir**, **Excluir**, Imprimir |
| **EMITIDA** | Só **Imprimir**. Não edita nem exclui (*"Proforma EMITIDA não pode ser alterada. Cancele e faça outra."* / *"Só rascunho pode ser excluído."*) |

- **Emitir fecha a proforma** e, no mesmo ato, a **memória de NCM aprende**: os NCM confirmados daquele fabricante + código passam a ser sugeridos nas próximas proformas (palpites **nunca** viram memória). Por isso o esforço de classificar diminui a cada proforma.
- A lista mostra as proformas do **ano corrente**.
- A tela exibe a situação **CANCELADA** caso exista, mas **não encontrei botão de cancelar** no código desta tela — não conte com ele.

## O que a tela mostra
### Lista
Colunas: **Nº** (`001/2026`), **Data**, **Importador**, **Fabricante / pedido**, **Itens**, **Sem NCM** (amarelo quando > 0), **Total** (R$), **Situação** (RASCUNHO / EMITIDA). Os ícones da linha: **Editar**, **Emitir**, **Excluir** (só rascunho) e **Imprimir** (sempre).

### Impressão
O ícone **Imprimir** abre a folha **Factura Proforma · NNN/ANO** com:
- Cabeçalho com **razão social e endereço da exportadora** (da configuração do emitente);
- **Factura Proforma**, **Data**, **Importador**, **RUC**, **Endereço**, **Incoterms**, **Forma de pagamento**, **Exportador/CNPJ**;
- Tabela **Produtos** (**Cod**, **Produto** com `ncm:` ao lado, **Qtd**, **V. Unit.**, **V. Total**);
- Quadro final: **VALOR TOTAL FACTURA**, **INCOTERM**, **VOLUMES TOTAL**, **TRANSPORTE**, **PESO BRUTO TOTAL**, **PESO LIQUIDO TOTAL**, **PORTO DE EMBARQUE**, **PORTO DE DESTINO**, **PAIS DE ORIGEM**, **FRONTEIRA DE CRUZE**, **PAIS DE DESTINO**, **CONDIÇÕES DE PAGAMENTO**;
- **VALOR POR EXTENSO** (em português, caixa alta no padrão do documento) e linha de assinatura da exportadora.

A impressão usa os dados **gravados**: salve antes de imprimir. Dá para imprimir também em rascunho.

## Erros comuns e o que fazer
| O que aparece | O que fazer |
|---|---|
| *N itens estão sem NCM confirmado…* ao emitir | Use **Buscar NCM**, confirme os amarelos/vermelhos e preencha o resto (ou **Aplicar NCM a todos**). |
| *Já existe proforma com este número neste ano.* | Troque o número. |
| *Informe o número da proforma (1 a 999).* | Digite um número de 1 a 999. |
| Magic Load: *Falha na leitura* / *A leitura não encontrou itens* | Tente outro arquivo, ou cole a lista manualmente. |
| Importar linhas: quantidade ou preço errados | A separação é heurística. Corrija à mão na lista. |
| Item com NCM errado vindo do Magic Load | O NCM do documento entra como confirmado. Corrija o campo; vale o que você deixar. |
| *Proforma EMITIDA não pode ser alterada* | Não há edição de emitida. Faça outra proforma. |

---

**Nível de evidência: `E2`** — confirmado no código-fonte (`ProformaPage.tsx`, `proforma.controller.ts`, `proforma.routes.ts`, `magic-load.ts`, `ncm-resolver.ts`, `ai.service.ts`, `valor-extenso.ts`); ainda não dirigido na tela ao vivo neste capítulo.

---

⬅️ Anterior: [Devolução](14-devolucao.md)  ·  ➡️ Próximo: [Mapa de Entradas](16-mapa-entradas.md)
