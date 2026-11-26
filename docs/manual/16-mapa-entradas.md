# 16. Mapa de Entradas × Saídas

## Para que serve
Responde, nota a nota, à pergunta do dia a dia: **"das notas de entrada que comprei, o que já foi exportado, o que foi vendido no mercado interno e o que ainda está parado em estoque?"** Também é a tela para onde o **Hub** (painel inicial) leva você quando há **nota perto de vencer ou já vencida** no prazo do fim específico.

## Objetivo
Dar o saldo de cada nota de entrada em reais, com a situação (em estoque, parcial, exportada, baixada), os **dias desde a emissão** e as **NF-e de saída** que consumiram aquela nota — para você agir **antes** de o prazo do fim específico estourar.

## Como acessar
- Menu lateral **Exportação › Mapa de Entradas** (rota `/exportacao/mapa-entradas`).
- Título da página: **Mapa de Entradas × Saídas**. Subtítulo: *O que entrou, o que já saiu em exportação ou venda interna e o que continua em estoque — nota a nota.*
- Pelo **Hub** (primeira opção do menu lateral): o cartão **Prazo do fim específico** tem o botão **Mapa de Entradas ›**; e o trilho **Avisos do dia** traz os avisos **Prazo · vencido** e **Prazo · até 30 dias** com o link **Ver no Mapa de Entradas ›**.

## Como o Hub leva até o Mapa
No **Hub**, o cartão **Prazo do fim específico** mostra o **saldo em estoque por faixa**, na hipótese do **pior caso (90 dias)**:

| Faixa | Significa (dias que **faltam** para vencer, a partir da emissão da nota) |
|---|---|
| **Vencido** | Já passou do prazo (faltam menos de zero dias) |
| **Até 30 dias** | Faltam de 0 a 30 dias |
| **31 a 60 dias** | Faltam de 31 a 60 dias |
| **Mais de 60** | Faltam mais de 60 dias |

Cada faixa mostra o valor e o número de notas. Abaixo, **Notas que vencem primeiro** lista até 5 notas (`Nd atrás` ou `em Nd`, nº da NF, fornecedor e valor). Um texto no rodapé do cartão declara a hipótese: *"Dias na hipótese de 90; manufaturado tem 180. Quem classifica o produto é o contador."*

💡 **O Hub já leva o filtro (desde 26/11/2026).** O botão **Mapa de Entradas ›** do cartão e o link do aviso **"Prazo · vencido"** abrem o Mapa em **Todo o histórico**, com **"Só com saldo há mais de 90 dias"** marcado e uma faixa amarela *"Aberto pelo painel…"*; o aviso **"Prazo · até 30 dias"** abre com **60 dias** (as já vencidas e as que vencem em até 30). Isso existe porque uma nota vencida na hipótese de 90 dias foi emitida **há mais de 90 dias** e ficaria fora do período padrão. Para voltar ao mapa normal, clique em **Ver o mapa normal** na faixa.

## Antes de começar
- As notas aparecem aqui quando foram **importadas em NF-e Compra** (com itens). Nota sem itens importados aparece como **Sem itens**.
- O saldo vem do controle de consumo das notas (a mesma conta do restante do sistema: **comprado = exportado + vendido no mercado interno + em estoque**).

## Passo a passo
1. Abra **Exportação › Mapa de Entradas**.
2. Escolha o **Período** pelos atalhos **Este mês**, **Mês passado**, **Últimos 90 dias** (padrão), **Este ano** ou **Todo o histórico** — ou digite as datas em **De** e **Até**. A data inicial não pode ser depois da final (*"Escolha as duas datas. A data inicial não pode ser depois da final."*). O período filtra pela **data de emissão da nota de entrada**.
3. (Opcional) Escolha um **Fornecedor** na lista; o padrão é **Todos**.
4. Leia a **frase de leitura** logo abaixo dos filtros, por exemplo: *"12 notas de entrada (R$ … em custo de itens): R$ … já exportado (x%), R$ … vendido no mercado interno e R$ … ainda em estoque. N notas com saldo há mais de 90 dias."*
5. Use os botões de **situação** (com contador) para filtrar: **Todas**, **Em estoque**, **Parcial**, **Exportada**, **Baixada**.
6. Para achar notas antigas com saldo, marque **Só com saldo há mais de** e escolha **60, 90 ou 180 dias**.
7. Para localizar uma nota, digite no campo **NF, chave, fornecedor ou NF-e de saída** (filtra o que já está na tela).
8. **Clique na linha** da nota para abrir o painel lateral com os **itens** (clique de novo na linha, ou no **×**, para fechar).
9. Para levar ao Excel, clique em **⬇ Excel**.

## O que a tela mostra
### Colunas do grid
| Coluna | O que é |
|---|---|
| **Emissão** | Data de emissão da nota de entrada |
| **NF entrada** | Número (e série) da nota |
| **Fornecedor** | Quem vendeu (cadastro ou, na falta, o nome do emitente da nota) |
| **Custo itens** | Soma do valor dos itens da nota |
| **Exportado** | Parte do custo que já saiu em exportação |
| **Venda int.** | Parte vendida no mercado interno (aparece em amarelo quando há) |
| **Saldo** | Parte ainda em estoque (em azul quando há) |
| **% exp.** | Exportado ÷ Custo itens |
| **Situação** | Selo — ver abaixo |
| **Dias** | **Dias corridos desde a emissão** da nota (não os que faltam). Fica **vermelho** quando a nota tem saldo e passou do limite escolhido (60/90/180) |
| **NF-e de saída** | Números das NF-e de exportação autorizadas que consumiram a nota (ou `proc. N` se o processo ainda não tem NF-e autorizada) |

O rodapé do grid soma **Custo itens**, **Exportado**, **Venda int.** e **Saldo** do que está filtrado, com a contagem de notas. Como em todo grid do sistema, dá para **ordenar** clicando no cabeçalho e **ajustar a largura** arrastando.

💡 Os valores em R$ são **ponderados**: o custo de cada item × a fração consumida. É o jeito de somar itens de unidades diferentes (caixa, kg, m²) sem misturar. A **quantidade** só aparece no painel de itens.

### Situação (selo)
| Situação | Regra |
|---|---|
| **Em estoque** | Nada da nota saiu ainda |
| **Parcial** | Parte já saiu (exportação ou venda interna) e parte continua em estoque |
| **Exportada** | A nota zerou, **só com exportação** |
| **Baixada** | A nota zerou, com parte (ou tudo) **vendida no mercado interno** |
| **Sem itens** | Nota sem itens importados |

### Painel de itens (clique na linha)
Mostra, por item: descrição, **NCM**, **custo** e quatro números — **Comprado**, **Exportado**, **Venda int.**, **Saldo** (4 casas decimais, com a unidade) — uma barra de progresso do exportado e, abaixo, os **destinos** de cada quantidade: `NF-e <número> · proc. <número> · data` (exportação) ou `Venda interna · NF <número> · data`.

### Excel
**⬇ Excel** gera `mapa-entradas_<de>_a_<até>.xlsx` com o **período, o fornecedor e a situação** que estão na tela. ⚠️ O filtro **"Só com saldo há mais de…"** e o **campo de busca** **não** entram na planilha. Colunas: EMISSÃO, NF ENTRADA, SÉRIE, FORNECEDOR, CHAVE, VALOR NOTA, CUSTO ITENS, EXPORTADO (R$), VENDA INTERNA (R$), SALDO (R$), % EXPORTADO, SITUAÇÃO, DIAS, NF-e DE SAÍDA.

## A regra do prazo — o que o número NÃO garante
O prazo do **fim específico de exportação** não é uma constante. O código documenta duas hipóteses:
- **90 dias** — produto **primário ou semi-elaborado**;
- **180 dias** — produto **manufaturado**.

⚠️ **O AduanExp não classifica o produto.** Quem diz se o produto é primário/semi-elaborado ou manufaturado é o **contador**. Por isso o Hub calcula **pelo pior caso (90 dias)** — alerta cedo, nunca tarde — e declara a hipótese na tela. No Mapa, o limite de **60/90/180 dias** do filtro é **escolha sua**; ele só pinta a coluna **Dias** e filtra a lista, **não** muda nenhum documento. O texto de ajuda do filtro diz: *"Prazo do fim específico: 90 dias para produto primário/semielaborado, 180 para manufaturado."*

O código também registra que a **contagem** difere por tributo (IPI conta da **emissão** da nota; ICMS conta da **saída** da mercadoria, data que o sistema não tem com precisão). O Hub conta da emissão. **Prazo vencido ou perto de vencer não se resolve na tela:** procure o contador/despachante.

## Erros comuns e o que fazer
| O que aparece | O que fazer |
|---|---|
| *Nenhuma nota de entrada no período escolhido.* | Amplie o período ou tire o fornecedor. |
| Vim do aviso "vencido" e não vejo a nota | Pelo aviso do painel o Mapa abre em **Todo o histórico** com o filtro de saldo antigo; se você saiu do foco (**Ver o mapa normal**) ou abriu o Mapa pelo menu, o período volta a ser **Últimos 90 dias** — escolha **Todo o histórico**. |
| *O período tem mais de 3.000 notas e a tela traz só as primeiras. Escolha um fornecedor ou um período menor.* | Reduza o período ou filtre por fornecedor. |
| Nota aparece como **Sem itens** | A nota não teve itens importados. Veja em NF-e Compra. |
| *Não foi possível carregar os itens.* | Feche e clique de novo na linha; se persistir, avise o suporte. |
| *Não foi possível gerar a planilha.* | Tente de novo; confira se há notas na tela. |
| Nota no Hub "sem data" | O relógio do Hub só conta notas com **data de emissão**; sem data não há de onde contar. |

---

**Nível de evidência: `E2`** (atualizado em 26/11/2026, depois da correção do link do painel) — confirmado no código-fonte (`MapaEntradasPage.tsx`, `mapa-entradas.controller.ts`, `HubBIPage.tsx`, `PainelAvisos.tsx`, `processos.controller.ts`); ainda não dirigido na tela ao vivo neste capítulo.

---

⬅️ Anterior: [Factura Proforma](15-proforma.md)  ·  ➡️ Próximo: [Relatórios](17-relatorios.md)
