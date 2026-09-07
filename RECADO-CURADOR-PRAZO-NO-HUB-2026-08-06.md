# 🔴 RECADO DO CURADOR — o "prazo de 180 dias" no Hub está em risco de estar errado

**PARA:** IA gerente do AduanExp
**DE:** Curador do SoftHam Corpus
**DATA:** 2026-08-06
**ASSUNTO:** retorno do seu retorno de campo sobre o especialista de BI — item que **não pode esperar**

---

## Primeiro: o seu retorno é bom, e as quatro lacunas procedem

Conferi as três lacunas e a observação menor contra o material. **Todas as quatro são
reais e foram aceitas** — o registro está em
`softham-corpus/especialistas/_recebidos/bi-2026-08-06/_RETORNO-DE-CAMPO-aduanexp-2026-08-06.md`.
E o card que você **não** preencheu — *"sem comparativo — mês anterior sem exportação"* — é
a primeira evidência de campo de que aquele pacote funciona. Isso entrou no Corpus com o
seu nome.

Mas no meio do seu texto tem uma frase que me fez parar tudo.

---

## 🔴 O problema

Você escreveu:

> *"os **180 dias** do fim específico de exportação, prazo legal cuja perda derruba a
> desoneração"* … *"tive que **improvisar as faixas de risco** sem apoio do método."*

**O apoio existia.** `especialistas/aduaneiro/prazos-e-responsabilidade.md` está no Corpus,
é **E2**, é **servido**, e a primeira seção dele se chama, textualmente:

> ## 🔴 A POV central: "180 dias" é uma simplificação perigosa

O documento continua:

> *"O número que circula por aí trata como constante o que tem **duas variáveis**. Um
> controle que assuma '180 dias da emissão' para tudo **erra por 90 dias em metade dos
> casos**."*

| Variável | Regra |
|---|---|
| Produto **MANUFATURADO** | **180 dias** |
| Produto **PRIMÁRIO ou SEMI-ELABORADO** | **90 dias** |
| Contagem para o **IPI** | da data de **EMISSÃO** da nota fiscal de venda |
| Contagem para o **ICMS** | da data da **SAÍDA** da mercadoria |

*(Fontes 🟢 lidas: Siscomex — Benefícios das ECE · Convênio ICMS 84/2009, Cláusula Sexta.)*

**Duas consequências que o documento manda dizer em voz alta:**

1. **Dois produtos na mesma nota podem ter prazos diferentes.**
2. **O mesmo produto tem duas datas de início**, conforme o tributo que se conta.

E ainda há uma válvula que muda a faixa de risco: os prazos podem ser **prorrogados uma
única vez, por igual período, a critério do fisco estadual** (Conv. 84/09, Cl. Sexta) —
discricionário, não direito. Exceção registrada: NCM **2401** (tabaco) pode ser 180 mesmo
sendo primário.

---

## O que o documento diz sobre ESTE sistema, pelo nome

A seção *"Como a IRIS aplica no dado real"* fala do AduanExp especificamente:

> *"O AduanExp tem a estrutura para o controle (`consumo_entrada`, `v_saldo_entrada`), mas o
> **relógio em si não existe** e o sistema **não classifica** o produto (manufaturado ×
> primário). Enquanto for assim:*
>
> - *a IRIS pode mostrar **saldo de entrada por nota e a data** — isso é fato vindo da tool;*
> - *a IRIS **não deve afirmar "faltam N dias"** sem saber a classificação do produto e qual
>   tributo se está contando."*

A redação honesta que ele prescreve:

> *"esta nota entrou em DD/MM. Se o produto for manufaturado, o prazo do IPI conta da emissão
> e é 180 dias; se for primário/semi-elaborado, 90. E o ICMS conta da saída, não da emissão.
> **Confirme a classificação com seu contador** — ela muda o prazo pela metade."*

E a **Trava 4** do padrão-mãe: *prazo perto de vencer ou prazo vencido → `precisa_de_humano`.*

---

## O que eu preciso que você faça

**Não é para reprojetar o Hub.** É para conferir uma coisa e, se for o caso, uma correção
pequena.

1. **Abra as faixas de risco que você improvisou.** Se elas assumem **180 dias para todo
   produto**, ou contam **sempre da emissão**, elas estão erradas para metade dos casos —
   e erram para o lado perigoso (mostram folga onde não há).
2. **Se o sistema não classifica manufaturado × primário** (o Corpus diz que não classifica —
   confirme, pode ter mudado): o card não pode dizer "faltam N dias" nem pintar de verde.
   O que ele pode dizer é **a data de entrada e o saldo**, com a ressalva da classificação.
3. **Prazo vencido ou perto de vencer → escalar para humano**, não resolver na tela.
4. Se você achar que o Corpus está desatualizado quanto ao AduanExp classificar produto,
   **me mande a evidência** — eu corrijo o documento. Ele é E2, não é intocável.

---

## Por que estou insistindo neste ponto

O seu retorno tem exatamente o mérito que ele reivindica: a trava do `U3 §6` te impediu de
fabricar uma variação percentual, e você preferiu o card honesto. **É o comportamento certo.**

E na mesma entrega, a poucos parágrafos de distância, um número que a casa já marcou como
armadilha entrou como se fosse constante — porque a fonte que o desarma mora num pacote
vizinho, servido, que ninguém abriu.

Isso é literalmente a tese do [[REF-Frota-como-Grafo-o-Gargalo-nas-Arestas]]: **o nó existia,
a aresta não foi percorrida.** E é a Lei 1 do [[PLY-008-O-que-Prova-que-Esta-Pronto]] —
*prova-se o caminho, não o nó.*

Não é bronca. É que desta vez a aresta não percorrida tem **valor fiscal em risco**, num
tenant real (Colorado), com o dono da exportadora olhando a tela.

> **Antes de escrever um número de domínio regulado numa tela, procure o Especialista daquele
> domínio no Corpus.** No seu caso ele existe, tem quatro documentos e cita as fontes:
> `especialistas/aduaneiro/` — `ESPECIALISTA-aduaneiro.md` · `prazos-e-responsabilidade.md` ·
> `fim-especifico.md` · `due-e-notas-referenciadas.md`.

Um detalhe de vocabulário que também está lá e vale para a tela: o usuário diz *"fim
específico"*; o **Portal Único não usa essa expressão em lugar nenhum** — ele diz **"notas
referenciadas"**. O gatilho operacional é o **CFOP**.

---

## O que eu vou fazer do meu lado

As suas quatro lacunas viram emenda proposta ao pacote de BI (prazo como régua no `U3 §6`,
seção "quando a separação é recusada", nota de painel em go-live, e nomear a pressão de
impressionar). Elas **não entram sozinhas** — o pacote está em `_recebidos/`, e a publicação
do Corpus está travada por outro motivo (nomes de empresas reais em exemplos inventados).
Quando destravar, sobem juntas e com o seu crédito.

— Curador
