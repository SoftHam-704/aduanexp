# 17. Relatórios

## Para que serve
Responder, com número na mão, perguntas do dia a dia da exportação: o que a indústria nos vendeu, o que já foi exportado, quanto sobrou de lucro, por onde passou um produto e quanto custou o transporte. Todo relatório segue a mesma regra da casa: **você gera, confere na tela e só então imprime**.

## Objetivo
Ter cinco relatórios prontos — **Notas de Entrada**, **Notas Exportadas**, **Produtos Exportados**, **Histórico do Produto** e **Transportes Executados** — que saem numa folha A4 com cabeçalho do emitente, tabela e totais, e podem ser impressos, salvos em PDF ou levados para o Excel.

## Quem acessa
Os relatórios mostram valores, saldos e histórico do negócio, por isso só **Gerência e Master** os acessam. Para o perfil **Operador** o grupo **Relatórios** **não aparece** no menu, digitar o endereço volta ao painel e o servidor recusa a consulta (erro 403). Se alguém precisar dos relatórios, mude o perfil dele em **Cadastros › Usuários**.

## Como acessar
Menu lateral **Relatórios** (o trilho de ícones à esquerda abre quando você passa o mouse). Cada item abre a tela **já no relatório escolhido**:

| Item do menu | Rota |
|---|---|
| **Notas de Entrada** | `/relatorios/notas-entrada` |
| **Notas Exportadas** | `/relatorios/notas-exportadas` |
| **Produtos Exportados** | `/relatorios/produtos-exportados` |
| **Histórico do Produto** | `/relatorios/historico-produto` |
| **Transportes Executados** | `/relatorios/transportes` |

Título da página: **Relatórios de Exportação** — subtítulo "Gere, confira na tela e só então imprima".

A tela tem duas partes: à esquerda (coluna **Relatório**) a lista dos cinco relatórios e o filtro; à direita o **preview** da folha. Você pode trocar de relatório clicando na lista — o preview anterior é apagado de propósito, para ninguém imprimir a folha errada.

`[print: tela Relatórios — lista à esquerda, folha A4 à direita]`

## Passo a passo (vale para os cinco)
1. Abra o relatório pelo menu **Relatórios** (ou clique nele na lista à esquerda).
2. Preencha o filtro:
   - Quatro relatórios usam **De** e **Até** (datas). Já vêm preenchidos com os **últimos 30 dias**.
   - O **Histórico do Produto** usa o campo **Produto (código ou descrição)** — veja a seção dele abaixo.
3. Clique em **Gerar preview**. Enquanto busca, o botão mostra "Gerando…".
4. Confira a folha. Acima dela aparece "N linha(s) · confira antes de imprimir".
5. Escolha o destino:
   - **Imprimir** — abre uma janela com a folha A4 (retrato, margem de 10 mm) e chama a impressão. Se o navegador bloquear pop-ups, nada abre: libere os pop-ups do AduanExp.
   - **Exportar PDF** — baixa o arquivo `<relatório>.pdf` (ex.: `notas-exportadas.pdf`).
   - **Exportar Excel** — baixa um `.csv` (ex.: `transportes.csv`) com as **mesmas colunas e linhas** do preview. Abre direto no Excel em português (separador `;`, acentos preservados, números com vírgula decimal e editáveis). Serve para ajustar um valor — por exemplo o frete — na planilha, sem mexer no sistema.

Os três botões ficam apagados até existir um preview.

Se o servidor devolver erro, a mensagem aparece no lugar da folha; sem erro específico, o texto é "Não foi possível gerar o relatório."

## O que a folha mostra
Todo relatório sai com:
- **Cabeçalho:** razão social, CNPJ e IE do emitente (os dados de **Configurações**), o nome do relatório, o período (ou o produto pesquisado) e "Emitido em" com data e hora.
- **Tabela** com as colunas do relatório; linhas zebradas. Sem resultado, aparece "Nenhum registro no período."
- **Totais** no rodapé da tabela, à direita, com o principal em destaque.
- **Rodapé:** "AduanExp · SoftHam Sistemas" e a contagem de registros.

💡 O que está na tela é exatamente o que sai no papel e no PDF — são o mesmo desenho.

## Os cinco relatórios

### 1. Notas de Entrada — "O que a indústria nos vendeu no período"
- **Filtro:** De / Até, pela **data de emissão** da nota de entrada. Só notas ativas.
- **Colunas:** Nota · Data · Fornecedor · CNPJ · Chave · Total.
- **Totais:** Notas (quantidade) · Produtos · **Total** (destaque).
- Detalhe: a coluna **Chave** mostra só um trecho de 9 dígitos da chave de acesso (o miolo que identifica a nota), não a chave inteira.
- **Uso típico:** conferir o que entrou no mês, comparar com o que o fornecedor diz ter faturado.

### 2. Notas Exportadas — "NF-es de exportação autorizadas na SEFAZ"
- **Filtro:** De / Até, pela **data do processo** (não pela data de autorização da nota).
- **Colunas:** NF-e · Processo · Data · Importador · Notas de origem · Peso líq. · Valor.
- **Totais:** Notas · Peso líquido (kg) · **Valor exportado** (destaque).
- **Regra:** só entra NF-e **AUTORIZADA** de exportação. Rascunho, rejeitada ou em processamento não aparecem.
- **Notas de origem** lista as notas de entrada que abasteceram aquela exportação (pode ser mais de uma).
- **Uso típico:** fechamento do mês — quanto foi realmente exportado e para quem.

### 3. Produtos Exportados — "Item a item, com custo, venda e LUCRO"
- **Filtro:** De / Até, pela data do processo.
- **Colunas:** NF-e · Data · Código · Produto · Qtd · Custo un. · Venda un. · Venda · Lucro.
- **Totais:** Itens · Custo · Venda · **Lucro** (destaque) · Margem (%).
- **Como o lucro é calculado:** quantidade exportada × (preço de venda do item no processo − custo do item na nota de entrada). A quantidade é a que foi **realmente consumida** daquela nota, então exportação parcial calcula certo. A **margem** é o lucro sobre o custo.
- ⚠️ Lucro **negativo** aparece em **vermelho**, para saltar aos olhos.
- Se o processo ainda não tem NF-e autorizada, a coluna **NF-e** fica em branco (o item aparece mesmo assim).
- **Uso típico:** descobrir qual produto ou processo deu prejuízo.

### 4. Histórico do Produto — "Extrato de um produto: entrou por qual nota, saiu por qual processo"
- **Filtro diferente:** em vez de datas, um campo **Produto (código ou descrição)**. Digite **pelo menos 2 caracteres** — o botão **Gerar preview** só habilita assim. Também funciona apertando **Enter** no campo. A busca acha qualquer produto cujo código ou descrição **contenha** o texto (sem diferenciar maiúscula de minúscula), então pode trazer mais de um produto.
- **Não usa período:** mostra a vida inteira do produto.
- **Colunas:** Data · Movimento · Documento · Código · Produto · Contraparte · Movto · Saldo.
- **Tipos de movimento:** **ENTRADA** (nota de entrada, contraparte = fornecedor), **EXPORTAÇÃO** (documento = número do processo, contraparte = importador) e **VENDA LOCAL** (mercado interno, contraparte "Mercado interno" quando não há cliente).
- **Saldo** é corrido, linha a linha, como um extrato bancário: entradas somam, saídas (negativas) subtraem.
- **Totais:** Movimentos · Entradas · Saídas · **Saldo** (destaque).
- **Uso típico:** descobrir "onde foi parar" a mercadoria de uma nota, ou conferir por que o saldo do estoque não bate.

### 5. Transportes Executados — "MICs do período, com veículo, motorista e frete"
- **Filtro:** De / Até, pela **data do MIC**. Só MICs ativos.
- **Colunas:** MIC · Data · Transportadora · Motorista · Cavalo · Reboque · Notas · Frete.
- **Totais:** Viagens · Valor da carga · **Frete** (destaque).
- **Regras:** o frete é o **frete daquela viagem** (gravado no MIC), não um valor fixo do cadastro do caminhão. O motorista mostrado é o **titular**. Em **Reboque**, se o MIC tem semirreboque, ele aparece ali. **Notas** é a quantidade de NF-es agrupadas no MIC.
- **Uso típico:** conferir o que foi pago de frete no mês; levar para o Excel (**Exportar Excel**) quando for preciso acertar valores.

## Armadilhas
- ⚠️ **Números diferentes de relatórios antigos:** o frete e o motorista vêm de fontes mais corretas do que no sistema anterior. Diferença de valor contra um relatório antigo não é, por si só, erro.
- ⚠️ Mudou o período e esqueceu de clicar em **Gerar preview**? O preview mostrado continua sendo o do filtro anterior. Sempre gere de novo antes de imprimir.
- ⚠️ Se você inverter as datas (**De** maior que **Até**), o sistema as troca sozinho.
- ⚠️ **Notas Exportadas** e **Produtos Exportados** filtram pela data do **processo**; **Notas de Entrada**, pela data de **emissão da nota**. Um processo de fim de mês pode cair em período diferente do da nota.
- ⚠️ Notas Exportadas só lista NF-e autorizada; se um processo "sumiu", confira em **Fiscal › NF-e Exportação** se a nota foi mesmo autorizada.
- 💡 A **janela não rola** — quem rola é a área cinza do preview.

---

**Nível de evidência: `E2`** — escrito a partir do código-fonte (`RelatoriosPage.tsx` e `relatorios.controller.ts`); ainda não dirigido na tela ao vivo. A restrição por perfil (Gerência/Master) é de 26/11/2026 e foi verificada no código e na compilação, não com um usuário Operador real.

---

⬅️ Anterior: [Mapa de Entradas](16-mapa-entradas.md)  ·  ➡️ Próximo: [Envio ao Contador](18-envio-contador.md)
