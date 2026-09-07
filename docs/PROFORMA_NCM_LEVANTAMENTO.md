# Levantamento — de onde tirar o NCM na Factura Proforma

> **Estado:** levantamento, **nada implementado**. Escrito em 2026-08-08 a pedido do dono:
> *"vamos fazer o levantamento de como podemos implementar isso, já que no pedido de orçamento que
> o lojista faz não tem o NCM dos produtos."*
> Complementa `docs/PROFORMA_ESTUDO.md` (desenho geral do módulo).

---

## 1. O documento de entrada — o que ele REALMENTE é

O dono mostrou o pedido real (`R-114143.051.pdf`). Ele **não** é uma lista escrita pelo lojista:
é um **orçamento impresso pelo sistema do FABRICANTE**.

```
METALURGICA RAMASSOL LTDA · AV PINO VENDRAMINI · MIRASSOL/SP
Pedido Nro.: 554419        Data de Emissão: 30/07/2026
Cliente: (18246) RIO AQUIDABAN IMPORT E · CNPJ 11.807.017/0001-71
Pagamento: Orçamento

Codigo    Produto                              Qtde  Unit.Frete  Unitario     Total
1017808   PTA QUADR UNIC SOL LISO 83 R120 DIR     6       33,21    486,57  2.919,41
…
Volume: 16,29    Peso: 1.281,76    Sub-Total: 34.271,88    Frete: 2.674,93
```

E os itens batem **exatamente** com a Factura Proforma 028/2026 — mesmo código, mesma quantidade,
mesmo unitário, mesmo total. **A proforma é montada 1:1 a partir deste orçamento.**

### 1.1 A consequência que muda o desenho

> 🔴 **No momento da proforma, a compra ainda NÃO aconteceu.** É um orçamento, pré-venda. Não
> existe NF-e, não existe XML, e portanto **não existe NCM em documento nenhum** para esta operação.

Isto derruba a saída mais óbvia ("peça o XML da nota") — não há nota a pedir. O NCM só nasce
depois, quando o fabricante fatura a mercadoria com fim específico. A proforma vem **antes**.

### 1.2 O que o orçamento entrega de bom

Nem tudo falta. O documento do fabricante já traz, prontos para a proforma:

| do orçamento | serve para |
|---|---|
| Código, Produto, Qtde, Unitário, Total | a grade de itens |
| **Volume: 16,29** | campo de volumes da proforma |
| **Peso: 1.281,76** | pesos bruto/líquido |
| Valor do Frete | composição do valor |
| Fabricante (razão social, cidade/UF) | a chave do NCM — ver §3 |

Falta **um campo só**: o NCM.

---

## 2. 🔴 A evidência que orienta tudo: semelhança de texto ERRA

Antes de propor qualquer coisa, testei a saída mais tentadora — deduzir o NCM pela semelhança da
descrição. `pg_trgm` está instalada e `public.ncm` tem os **13.730 códigos oficiais**.

```sql
SELECT codigo, descricao, similarity(descricao, 'PORTA LAMINADA DE FERRO') s
  FROM public.ncm WHERE descricao % 'PORTA LAMINADA DE FERRO' ORDER BY s DESC;
```

| devolveu | descrição oficial | similaridade |
|---|---|---|
| `72106990` | Outros laminados de ferro/aço | **0,43** |
| `73083000` | Portas e janelas, e seus caixilhos… de ferro | *nem apareceu* |

A busca se agarrou em **"laminada"** — que descreve o *acabamento* — e ignorou **"porta"**, que é o
que o produto **é**. Resultado plausível, com número e descrição oficial, e **errado**.

> É por isso que `SUGERIDO_IA` nunca se aplica sozinho. Não é excesso de zelo: é o comportamento
> medido da ferramenta contra o dado real deste cliente.

---

## 3. ✅ A resposta está dentro de casa: `(fabricante, código) → NCM`

O orçamento traz o **código do fabricante** (`1017808`) e diz **qual fabricante é**. E o AduanExp
**já guarda exatamente esse par**, com NCM, em toda nota de entrada que importa.

Medido na Colorado em 08/08/2026:

```
notas_entrada_itens:  80 itens · 100% com codigo_fornecedor · 100% com NCM

ASTRA S/A. INDUSTRIA E COMERCIO   CS2            39174090   Caixa Sifonada 3Entr.
ASTRA S/A. INDUSTRIA E COMERCIO   TQD/K*GE-17    39222000   Assento Quadra Almofadado
INCOPISOS IND. E COMERCIO         MAC575003A     69072200   PISO CONCRET GRAY MAC
```

**A memória de NCM não precisa ser construída — ela já existe e se alimenta sozinha.** Cada XML
importado em Compras grava o código do fabricante e o NCM que ELE declarou. Não é palpite: é a
classificação que o próprio fabricante assinou num documento fiscal.

### 3.1 O ciclo que fecha

```
1ª vez:  orçamento Ramassol cód. 1017808 → NCM desconhecido → operador informa (uma vez)
         ↓
         a compra acontece; o XML da Ramassol entra em Compras com 1017808 + NCM
         ↓
2ª vez em diante: orçamento Ramassol cód. 1017808 → NCM vem sozinho, do histórico
```

O esforço manual **decai a cada operação** e tende a zero para fabricante recorrente — que é o caso:
a Rio Aquidaban compra das mesmas indústrias.

E há um efeito colateral bom: quando o NCM vem do histórico e o fabricante depois fatura com **outro**
NCM, o sistema tem como detectar a divergência entre o que a proforma prometeu e o que a nota trouxe.

---

## 4. Desenho proposto: o resolvedor em cascata

Para cada item do orçamento, tenta as fontes **na ordem de confiança** e para na primeira que
responde — sempre carimbando **de onde veio**.

```
item do orçamento (código · descrição · qtd · preço)
   │
   ├─ 1. a PRÓPRIA proforma já usou este fabricante+código  → MEMORIA     ✅ aplica
   │     (proforma_ncm_memoria — memória do módulo, sem depender de nada)
   ├─ 2. mesmo FABRICANTE + mesmo CÓDIGO já entrou          → HISTORICO   ✅ aplica marcado
   │     (notas_entrada_itens — SÓ LEITURA · D-P6)
   ├─ 3. descrição idêntica em outra entrada                → HISTORICO_D ⚠️ aplica e destaca
   ├─ 4. semelhança de descrição (trigram / IA)             → SUGERIDO_IA 🚫 só propõe
   └─ 5. nada                                               → PENDENTE    🚫 bloqueia a impressão
```

> ⚠️ **A ordem importa e mudou em 08/08/2026.** A memória PRÓPRIA da proforma vem primeiro, e o
> histórico de compras depois. Motivo: a proforma é uma rotina **AVULSA** (ver
> `PROFORMA_ESTUDO.md` §1b) — ela precisa funcionar inteira sem o fluxo de exportação. O histórico
> é assistência de leitura, aprovada pelo dono como **D-P6**, não fundação. Se ele sumir, a rotina
> não perde nenhuma capacidade: só volta a perguntar o NCM na primeira vez de cada código.

Os níveis 1 e 2 entram sozinhos porque alguém com responsabilidade já os afirmou — o fabricante na
nota fiscal, ou o operador numa proforma anterior. Os níveis 3 e 4 **exigem clique humano**, e o 4
aparece marcado como palpite, com a descrição oficial de `public.ncm` ao lado para o operador
julgar.

### 4.1 A tela: resolver em lote

Da proforma real: **40+ itens, todos com o mesmo NCM** (`73083000`). O caso comum é uma lista
inteira do mesmo tipo de mercadoria, de um único fabricante — então a ação principal não é digitar
40 vezes:

```
┌──────────────────────────────────────────────────────────────────────┐
│  Orçamento 554419 · METALURGICA RAMASSOL                             │
│  34 itens resolvidos pelo histórico · 6 pendentes                    │
│                                                                      │
│  Pendentes (6)                          [ aplicar NCM a todos ▾ ]    │
│  ─────────────────────────────────────────────────────────────────   │
│  1017808  PTA QUADR UNIC SOL LISO 83     [ NCM ____ ] 🔍             │
│                                                                      │
│  ⓘ 73083000 · Portas e janelas, e seus caixilhos, alizares e         │
│    soleiras, de ferro fundido, ferro ou aço                          │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 5. Como o orçamento entra no sistema

O PDF é **gerado por sistema** (rodapé: *"Lançado pelo Sistema Remoto"*), com layout regular em
colunas — não é digitalização. Isso favorece a leitura automática pela IRIS, no molde de duas fases
do RepOne (`cadastrar-itens-tabela.ts`): ela extrai, mostra a prévia, o humano confirma.

⚠️ **Ressalva honesta:** a extração de texto deste PDF específico **falhou** na minha tentativa — a
fonte está embarcada com subset e o texto não sai por leitura direta. Ou se usa OCR/visão, ou se
pede ao fabricante um formato melhor. **Isso precisa ser testado antes de prometer a leitura
automática** — é a pergunta N-2 abaixo.

Caminho alternativo, sem depender de leitura de PDF: **colar a lista** (o operador copia do PDF e
cola numa caixa de texto) — que é exatamente como o REP faz no RepOne hoje, e funciona.

---

## 6. Impacto no modelo de dados

Acréscimos ao que `PROFORMA_ESTUDO.md` já previa:

```
proforma_itens
  ncm            varchar(8)
  ncm_origem     varchar(12)   HISTORICO | MEMORIA | HISTORICO_D | DIGITADO | SUGERIDO_IA
  ncm_confirmado boolean       false enquanto for palpite não confirmado
```

**Impressão bloqueada** enquanto houver item sem NCM ou com palpite não confirmado. Documento de
comércio exterior com classificação em branco ou adivinhada não sai da tela.

Índices necessários:

```sql
-- fonte 1, a mais usada: busca por fabricante + código do fabricante
CREATE INDEX ON notas_entrada_itens (codigo_fornecedor);      -- por tenant

-- fonte 4 (busca assistida na tabela oficial) — objeto GLOBAL, vai em public
CREATE INDEX ON public.ncm USING gin (descricao gin_trgm_ops);
```

⚠️ `pg_trgm` já vive em `public` (movida para lá em 26/06 por ser objeto global) — o índice
acompanha, **nunca dentro de schema de tenant**.

---

## 7. O que este levantamento NÃO resolve

- **Classificar mercadoria nova.** Fabricante inédito, código inédito: alguém classifica. O sistema
  encontra, copia, confere e registra — não decide.
- **NCM errado na origem.** Se o fabricante classificou errado na nota, o erro se propaga. O rastro
  (`ncm_origem = HISTORICO`) ao menos diz de onde veio e permite corrigir em lote depois.
- **A leitura automática do PDF**, enquanto N-2 não for respondida.

---

## 8. Perguntas para o dono / operação

| # | Pergunta | Por que importa |
|---|---|---|
| **N-1** | Confirma que a proforma sai **1:1 do orçamento do fabricante**, sem margem? Na 028/2026 os unitários são idênticos. | Se houver margem, entra um percentual de acréscimo — igual ao que já existe em Compras |
| **N-2** | O PDF do fabricante pode ser testado com OCR/visão, ou o operador prefere **colar a lista**? | Minha extração de texto falhou; define o caminho da Fase E |
| **N-3** | Quando o fabricante é novo e ninguém sabe o NCM, quem classifica — a exportadora ou o despachante? | Define se a tela precisa de um fluxo de "enviar para classificação" |
| **N-4** | O orçamento traz **Volume e Peso totais**. Confirma que é dali que saem os campos da proforma? | Evita redigitação e diverge menos do que o fabricante vai faturar |

---

**Ver também:** `docs/PROFORMA_ESTUDO.md` · `backend/src/modules/compras/nfe-xml.ts` (parser que já
extrai código do fornecedor + NCM) · `RepOne/backend/src/modules/iris/tools/cadastrar-itens-tabela.ts`.
