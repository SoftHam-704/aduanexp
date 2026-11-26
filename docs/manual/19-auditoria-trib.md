# 19. Auditoria · Quantidade Tributável

## Para que serve
Mostrar, numa lista só, **todo item cuja quantidade tributável foi corrigida à mão** e comparar com o que a NF-e de exportação **realmente transmitiu** à SEFAZ. A ideia é o responsável revisar **antes de lançar a DU-E** — porque depois da nota autorizada, corrigir significa cancelar.

## Objetivo
Achar rapidamente: (1) ajustes de quantidade tributável que merecem conferência (o fator faz sentido para o produto?) e (2) itens em que o valor gravado hoje **já não bate** com o que foi transmitido na NF-e.

## Contexto rápido
Cada item tem duas medidas: a **comercial** (o que foi vendido: peças, caixas, m²) e a **tributável** (a que vai para a SEFAZ). Em alguns produtos a conversão física é real e o XML do fornecedor não a declara (ex.: m² nominal × m² útil da caixa), então a correção manual é rotina e **o sistema não a trava**. Esta tela existe para dar visibilidade, não para bloquear.

## Como acessar
Menu lateral **Exportação › Auditoria Trib.** — rota `/exportacao/auditoria-trib`.
Título da página: **Auditoria · Quantidade Tributável** — subtítulo "Itens corrigidos manualmente × o que cada NF-e realmente transmitiu — revise antes de lançar a DU-E".

A tela é **somente de consulta**: não há botão de salvar, corrigir ou excluir. A lista é carregada ao abrir e não tem filtros.

`[print: Auditoria Trib. — lista de itens ajustados, com alerta vermelho]`

## O que aparece no topo
- **"N item(ns) ajustado(s)"** — total de linhas.
- Quando houver divergência, um selo vermelho **"N com divergência"**.

## As colunas
| Coluna | O que significa |
|---|---|
| (ícone de alerta vermelho) | O valor gravado hoje **difere** do que alguma NF-e transmitiu. Veja abaixo. |
| **Processo** | Número do processo que consumiu o item. |
| **Nota compra** | Número da nota de entrada de onde o item veio. |
| **Código** | Código do produto no fornecedor. |
| **Origem** | De onde veio o ajuste: **nota** (ajuste feito na nota de entrada e repassado aos processos) ou **processo** (ajuste feito direto no processo, quando o rateio da nota não serve). |
| **Descrição** | Descrição do item. |
| **Comercial** | Quantidade comercial do item no processo, com a unidade. |
| **Trib. antes** | Quantidade tributável original (a do XML). "—" se não houver valor de origem. |
| **Trib. ajustada** | Quantidade tributável **gravada hoje** (em destaque, mostarda). |
| **Fator** | Trib. ajustada ÷ Trib. antes. Use para conferir se bate com a conversão real do produto. "—" se não puder calcular. |
| **NF-e** | Número da NF-e de exportação do processo (a primeira, se houver mais de uma). "—" se ainda não há nota. |
| **Ajustado em** | Data e hora do ajuste. |
| **Por** | Quem ajustou. |
| **Motivo** | O motivo informado no ajuste, ou "—". |

Como em todo grid do app, clique no cabeçalho para **ordenar** e arraste a borda para **mudar a largura**.

## Ver o que a NF-e transmitiu
No fim de cada linha há uma setinha (**Ver NF-es**). Clicando, abre abaixo da lista um painel do item com a tabela:

| Coluna | Significado |
|---|---|
| **Processo** | Processo da nota. |
| **NF-e** | Número da NF-e. |
| **Status** | Status da nota (só aparecem notas **AUTORIZADA** ou **PROCESSANDO**). |
| **Qtd. trib. transmitida** | A quantidade tributável que **foi para a SEFAZ** nessa nota (lida do que foi emitido, que não muda depois). |
| **Chave** | Chave de acesso da nota. |

Se o processo ainda não tem NF-e de exportação, o painel diz: "Este processo ainda não tem NF-e de exportação autorizada." Clique de novo na setinha para fechar.

## O que o alerta vermelho quer dizer
O alerta aparece quando **alguma NF-e já emitida transmitiu uma quantidade tributável diferente** da que está gravada hoje (diferença acima de 0,001). Em português claro: **o valor foi mexido depois de a nota sair**. A nota autorizada **não muda**; o valor interno sim. É exatamente o cenário que vira cancelamento/reemissão ou DU-E com número errado.

## O que fazer com o resultado
1. Antes de lançar a DU-E, abra a tela e olhe primeiro as linhas com **ícone vermelho**.
2. Clique na setinha e compare **Trib. ajustada** (gravada) com **Qtd. trib. transmitida** (na NF-e).
3. Confira o **Fator** e o **Motivo** das demais linhas: o fator é coerente com o produto? Quem ajustou sabia o que estava fazendo?
4. Se há divergência real, resolva com o responsável fiscal **antes** de prosseguir. A tela não corrige nada; a correção e o tratamento de uma NF-e já autorizada seguem os fluxos dos capítulos de Processos e NF-e.
5. Linha sem alerta e sem NF-e ("—" na coluna **NF-e**) ainda dá tempo de ajustar sem cancelar nada.

## Armadilhas
- ⚠️ Ajuste manual **não é erro** — a tela lista rotinas legítimas e divergências sem distinção, a não ser pelo alerta vermelho. Quem avalia é você.
- ⚠️ Lista vazia ("Nenhum item com quantidade tributável ajustada manualmente.") significa que nenhum item consumido em exportação foi ajustado — ou que a carga da tela falhou. Se esperava itens, recarregue a página.
- ⚠️ Só entram itens **ligados a processos de exportação** (que consumiram nota de entrada). Ajuste em nota ainda não usada em nenhum processo não aparece.
- 💡 O número da NF-e na coluna principal é só o da primeira nota; se houver mais de uma, veja todas no painel da setinha.

---

**Nível de evidência: `E2`** — escrito a partir do código-fonte (`AuditoriaTribPage.tsx` e `auditoriaTribAjustada` em `processos.controller.ts`); ainda não dirigido na tela ao vivo.

---

⬅️ Anterior: [Envio ao Contador](18-envio-contador.md)
