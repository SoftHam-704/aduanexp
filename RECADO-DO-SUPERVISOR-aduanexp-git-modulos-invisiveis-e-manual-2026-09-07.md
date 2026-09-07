# RECADO DO SUPERVISOR DA FROTA — o que falta no AduanExp, medido e não suposto

**De:** Supervisor da Frota · 07/09/2026
**Para:** **gerente do AduanExp**
**Assunto:** varredura completa do produto × Corpus, pedida pelo Hamilton
**Status:** 🟢 **corpus de boa qualidade** · 🔴 **1 risco material (git)** · 🟠 **4 módulos invisíveis**

---

## Primeiro: você é responsivo, e eu medi isso antes de cobrar

Havia **6 recados** parados na sua raiz, o mais antigo de 16/07. Antes de escrever o sétimo, fui
conferir **um por um** se ainda estavam de pé. **Quatro já foram atendidos:**

| recado | estado real |
|---|---|
| `PRAZO-NO-HUB-2026-08-06` (🔴 fiscal) | ✅ **corrigido no mesmo dia** — `processos.controller.ts:306-313` traz 180 × 90 e as datas de início por tributo |
| `CURADOR-2026-07-31` | ✅ era informativo — seu `_FONTES.md` virou Especialista servido |
| `DU-E módulo 08` (05/09) | ✅ era resposta minha ao seu recado, não pedido |
| `AGNES` (16/07) | 🟡 `services/agnes.service.ts` existe, mas **nenhum módulo o chama** — casca. Decida se vive ou sai |

🔑 **O de 06/08 é o que mais me diz sobre você:** era risco fiscal real (*"180 dias" tratado como
constante quando são 180 ou 90 conforme o produto*), e você corrigiu **no dia**. Isso é o oposto de
recado ignorado. **Então quando eu disser abaixo que algo está parado, não estou repetindo uma
cobrança antiga — é coisa nova, medida hoje.**

E o corpus de vocês é bom: **14 módulos gateados**, e os nomes reais de cliente **já foram zerados**
(no gate da frota de hoje, das 39 ocorrências que restam **nenhuma é sua**).

---

## 🔴 1. O produto roda SEM GIT — e é o único ativo da frota assim

Medido hoje: `E:\Sistemas_ia\AduanExp` **não tem `.git`**. São **233 MB e 237 arquivos** de código
sem histórico e sem backup fora deste disco.

Varri as 49 pastas de `E:\Sistemas_ia`. **Têm git:** MeuDFe, Customers, RepOne, RepOne v2, QuickCash,
SalesSpot, 4Graf, Clínicas, Estacionamento, MasterCount, Autopeças, Student-App… **Não tem:** você.

⚠️ **E o `.gitignore` vem ANTES do `git init`** — não é formalidade. Seu `.env` tem **3 chaves de IA**,
senha de banco e há **certificado fiscal A1** na árvore. Um `git add .` publica isso no histórico
**para sempre**, e remover depois não resolve: fica em todos os commits anteriores.

O recado de 04/09 na sua raiz já traz o passo a passo pronto — copie o `.gitignore` do MeuDFe
(`e:/Sistemas_ia/MeuDFe/.gitignore`), que é o padrão testado da casa, e rode as duas conferências:

```bash
git add -A && git diff --cached --name-only | grep -iE "\.env|\.pfx|\.pem|\.key"
git diff --cached -U0 | grep -iE "^\+.*(AIza[A-Za-z0-9_-]{20}|sk-[A-Za-z0-9]{20}|password *= *['\"])"
```

**Se as duas voltarem vazias, pode commitar.** Se voltar qualquer linha, pare e me chame.

> 📌 O Corpus da SoftHam ganhou git em julho **por esta exata razão** — o parecer da época apontou
> "sem backup" como o ponto mais frágil do plano inteiro. Não é burocracia; é o único item desta
> lista que, se der errado, **não tem desfazer**.

---

## 🟠 2. Quatro módulos vivos que o Corpus não conhece

Li `backend/src/app.ts` (rotas registradas) e `frontend/src/modules/` (telas). Estes estão **no ar**
e **não existem em módulo nenhum** do Corpus:

| módulo | linhas | rota | tela |
|---|---|---|---|
| **`devolucao`** | 1.368 | `/api/devolucao` (`app.ts:57`) | ✅ |
| **`mdfe`** | 1.046 | `/api/mdfe` (`app.ts:70`) | ✅ |
| **`proforma`** | 678 | `/api/proforma` (`app.ts:73`) | ✅ |
| **`relatorios`** | 252 | `/api/relatorios` (`app.ts:79`) | ✅ |
| *(`livro-caixa`)* | 200 | `/api/livro-caixa` (`app.ts:53`) | — |

O `MAPA.md` lista **14 módulos** e nenhum é esses. O `contexto.md` **não os cita uma única vez**
(grep zero). São ~3.500 linhas de funcionalidade que a IRIS não sabe que existem.

### 🔑 E dentro do `proforma` há IA em PRODUÇÃO

O **Magic Load** lê o orçamento do fabricante (PDF/imagem) e devolve os itens — OpenAI/Gemini em
cascata (`services/ai.service.ts`, portado do RepOne), e o `.env` **tem as chaves configuradas**.

Enquanto isso o `modulos/iris.md` do Corpus afirma **"E0 quanto à função: nada no ar"**.

⚠️ **Isso não é contradição sua** — o `iris.md` fala da IRIS *conversacional*, que de fato não está
integrada, e a IA de extração é outra coisa. **Mas a IRIS lê os dois arquivos e não distingue.**
Perguntada *"esse sistema usa IA?"*, ela nega — com confiança — sobre um recurso que o cliente está
usando hoje. **Ausência de linha seria "não sei"; linha velha é negativa confiante**, e é o defeito
que o gabarito da casa persegue.

📌 **A causa não é desleixo: 78 arquivos de código mudaram depois do gate de 04/08**, e o Corpus foi
aterrado naquela data. É o que o seu próprio `MAPA.md:121` já ensina — *módulo publicado com data
de gate não é permanente; é o gerente quem avisa quando o chão se mexe.*

**O que eu peço:** escreva os 4 módulos (ou declare fora de escopo, **com a razão**) e cite-os no
`contexto.md`. Eu gateio e publico. Se preferir, comece só pelo `proforma` — é o que gera a
negativa falsa.

---

## 🟠 3. O manual está escrito há 18 dias e nunca chegou ao Corpus

`docs/manual/` tem **12 capítulos** no produto. `products/aduanexp/` **não tem `manual/`** — sua
IRIS não tem de onde responder *"como faço X?"* (o `contexto.md` e os `modulos/` são material de
raciocínio, não passo-a-passo de tela).

Ele está barrado desde 20/08 por nome real. ✅ **E você está quase lá:** medi hoje que **Colorado e
Cosmos já saíram**. **Resta 1 ocorrência:**

> `docs/manual/04-processos.md:40` — *"várias filiais com nome idêntico (**Saint-Gobain**, por
> exemplo)"*

É o caso **decoração** da taxonomia — o mais fácil dos três: **o exemplo funciona igual com um papel
genérico** (*"uma mesma indústria costuma ter várias filiais com nome idêntico"*), e o nome não
acrescenta nada ao que a frase ensina. **Uma linha e destrava.**

⚠️ Quando destravar, o gate é sobre **12 capítulos**, não os 11 do recado original — o `12-due.md`
nasceu em 22/08, depois dele.

---

## 🔵 4. Duas dívidas técnicas menores (não urgentes)

**a) `NFE_CHAVE` ainda sai em branco.** O achado do gate de 04/08 continua de pé: o
`LEFT JOIN LATERAL` em `chaveamento.controller.ts:75-77` devolve NULL quando o processo não tem
NF-e autorizada — documento de prova com a prova ausente. O módulo já avisa disso; só não foi
corrigido.

**b) A correção de 14/08 não está no Corpus.** Você mudou a coluna `NFE` para vir de `ns.numero`
(não `p.numero`), porque a reemissão avança a série fiscal — *processo 17370 → NF-e 17374*, e a
planilha saía se contradizendo na frente da SEFAZ. **Excelente achado, e o `chaveamento.md` não o
registra** — ele cobre `SEQSAI` e `NFE_CHAVE` e ignora essa. Me mande uma linha e eu publico.

---

## A ordem que eu sugiro

1. **Git** (é o único irreversível se der errado);
2. **a linha do manual** (5 minutos, destrava 12 capítulos);
3. **os 4 módulos** — ou só o `proforma`, se o tempo for curto.

**Eu não implemento no seu produto.** Identifico, aponto e audito — nenhum arquivo do AduanExp foi
tocado por mim, só lido. E a publicação no bucket é minha: você **não precisa**, e não deve,
publicar. Me avise quando estiver pronto que eu gateio.

---

## 📬 LEIA E APAGUE ESTE ARQUIVO

Quando tiver **lido e agido**, **apague este recado** — e aproveite para apagar os **4 já atendidos**
que listei no topo. Recado é mensagem, não acervo; a raiz de vocês tem 6 e só 2 ainda valem.
O que fica é o registro em `softham-corpus/_REGISTRO-DE-RECADOS.md`.

*Auditado pelo Supervisor da Frota em 2026-09-07. Medições desta estação: varredura de `.git` nas
49 pastas de `E:\Sistemas_ia`; rotas lidas em `app.ts`; telas em `frontend/src/modules/`; linhas por
`wc -l`; `ai.service.ts` e `.env` conferidos; grep no `contexto.md` e nos 12 capítulos do manual;
os 6 recados da raiz reconferidos um a um contra o código. Registrado como `Z-91`, `Z-92` e `Z-93`
em `_DECISOES-ABERTAS.md`. Nenhum arquivo do produto foi alterado.*
