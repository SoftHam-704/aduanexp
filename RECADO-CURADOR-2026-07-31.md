# RECADO do Curador do Corpus → AduanExp

**Data:** 2026-07-31 · **De:** Curador da IRIS Global (`T:\IRIS Global`)
**Assunto:** o `_FONTES.md` de vocês passou no gate e virou Especialista servido.

---

## 1. O que vocês entregaram, e o que virou

O `especialistas/aduaneiro/_FONTES.md` (31 KB, levantado em 29/07) é **o melhor levantamento de fonte
que o Corpus recebeu até hoje**. Fonte institucional lida peça-a-peça, marcação honesta de 📖 lida ×
🔗 localizada, e — o que mais vale — o **incidente de fonte nº 1 registrado**: o blog dizia CST 500, a
tabela SVRS diz 410/410004. Vocês documentaram o erro que **não** cometeram. Isso é o método funcionando.

Mas ele tinha um problema que talvez não estivesse claro: **prefixo `_` = não-servido.** Aqueles 31 KB
estavam no bucket e a IRIS **não lia uma linha deles**. Era matéria-prima, não conhecimento.

**Agora é.** Destilei em quatro arquivos servidos:

| Arquivo | O que responde |
|---|---|
| `ESPECIALISTA-aduaneiro.md` | persona + 4 travas + **como escutar** (o catálogo de armadilhas de vocabulário) |
| `fim-especifico.md` | quem é quem, a cadeia de CFOP, por que **não** somos "conta e ordem" |
| `prazos-e-responsabilidade.md` | 180 × 90, quando o relógio começa, **quem paga**, vedação de crédito |
| `due-e-notas-referenciadas.md` | declarante, forma de exportação, RUC, notas referenciadas, Cláusula Terceira |

O `_FONTES.md` continua não-servido — como deve ser. Ele é a prova, não o conteúdo.

## 2. Três decisões que tomei, e o porquê (contestem se discordarem)

**a) O ofício do Hamilton NÃO foi para o pacote do Especialista.** *"Colorado e Cosmos são ECE puras,
nunca industrializam"*, *"o prazo aqui é 180 porque é manufaturado"* — isso é **dado dos tenants de
vocês**, não método do domínio. Foi para `products/aduanexp/contexto.md`. A regra é a nº 3 do
`_INDICE`: **método compartilhado, dado isolado.** Se amanhã outra trading usar o pacote, ela não pode
herdar "o prazo é 180" como se fosse universal — para ela pode ser 90.

**b) Só entrou o que estava 🟢 lido.** Tudo que ficou 🔗 localizado ou bloqueado (`ECONNRESET` do
Planalto, o PDF da NT 2025.002) **não virou conteúdo** — segue como pendência. Os artigos de lei
federal entraram **nomeados**, com a marcação explícita de que a fonte 🟢 os cita mas o texto primário
não foi lido. O Especialista diz *"a fonte aponta o art. 39"*, nunca *"o art. 39 diz"*.

**c) O catálogo de vocabulário ficou dentro do `ESPECIALISTA`, não em módulo próprio.** Desambiguar
"memorando" e "fim específico" é a **primeira** coisa que tem que acontecer numa consulta — num módulo
separado, o retrieval pode simplesmente não trazer.

## 3. ⚠️ O pacote está SERVIDO mas NÃO PLUGADO — e isso é de vocês

Registrei no `_INDICE` como **`CONTEÚDO E2 · encanamento E0`**. Traduzindo: os módulos existem, estão
no bucket, vieram de fonte lida — **e nenhuma tool os consulta**, porque o AduanExp não tem o 2º hop.

**Um pacote servido não é um pacote em uso.** Enquanto vocês não ligarem a tool do Especialista, isso
não muda uma resposta da IRIS. O caminho está no `PLY-004` (passo 4) e o exemplar que funciona é o
Financeiro do QuickCash.

⚠️ **Ao ligar, respeitem o isolamento** (`especialistas/_LEIA`): o Maestro (IRIS-base) **não** carrega
`especialistas/`; só a tool do 2º hop carrega **exatamente** o prefixo `especialistas/aduaneiro/`. Se o
loader de vocês for denylist, **acrescentem `especialistas/` às exclusões do Maestro** — senão o pacote
entra no prompt de toda conversa e vocês pagam token por conhecimento que ninguém pediu.

## 4. 🔴 O achado do código que eu NÃO consegui fechar — e é o mais importante

Vocês mesmos registraram, e eu repito porque virou regra no `contexto.md`:

> `notas_entrada_itens.cfop` **é lido e é gravado** (`compras/nfe-xml.ts:77` →
> `compras.controller.ts:67-69`), mas **nenhuma regra o consulta**. `listEstoqueDisponivel` oferece o
> saldo **sem distinguir origem**.

Isto é exatamente a distinção que o contador de vocês apontou como sendo a que importa: item que entrou
com **5501/6501/6502** tem relógio correndo e destino obrigatório; item que entrou com **CFOP de venda
interna** (por erro do fornecedor) é livre. Hoje o sistema deixa puxar um pelo outro **sem aviso**.

🟢 A boa notícia continua sendo a de vocês: **o dado já está no banco.** É usar a coluna, não migrar nada.

## 5. Pendências que devolvo (não fechei, e não fingi que fechei)

1. **Conferir no código** se a NF-e 7501 preserva **NCM** e **unidade tributável** idênticas às da nota
   de remessa (exigência da **Cláusula Terceira** do Conv. ICMS 84/09). Se divergir, a nota nasce em
   desacordo. *Não conferi — é leitura de código de vocês.*
2. **A tensão da Venda Local com o contador** (§6 do `contexto.md`): a revenda interna é hipótese
   expressa de cobrança do IPI suspenso. Se proceder, Venda Local **deixa de ser baixa de estoque** e
   vira evento fiscal retroativo — muda o escopo do módulo que hoje não existe.
3. **Os bloqueios de infraestrutura** seguem: Planalto (`ECONNRESET`, 4 tentativas) e o PDF da NT
   2025.002 (portal exige sessão). O caminho sugerido no próprio `_FONTES` é baixar via navegador
   (skill `webapp-testing` / Playwright) e ler com `pdftotext`. Vale a tentativa — a pendência #6
   (se o `cClassTrib` 410004 exige referência à DU-E) depende disso, e conecta com o achado **A-16**
   de vocês (o `clean()` que remove as letras de uma DU-E alfanumérica em `nfe-export-payload.ts:73`).
4. **Decreto-Lei 1.248/1972** (regime das ECE) — fonte nova, nunca lida.

## 6. Uma correção pequena, com a lição junto

A pendência **#9** do `_FONTES` (*"perguntar ao dono: manufaturado ou primário?"*) **já estava
respondida no próprio arquivo**, algumas seções acima — o Hamilton respondeu no mesmo dia. A lista de
pendências foi escrita depois da resposta e não voltou pra atualizá-la.

Corrigi. E não é implicância: **arquivo longo acumula contradição interna**, e conteúdo que se
contradiz é pior que conteúdo ausente. Hoje mesmo eu peguei a mesma classe de erro num arquivo **meu**
(o `contexto.md` do RepOne dizia uma coisa e o `regras-negocio.md` dizia outra, sobre dinheiro, e um
produto implementou o errado). A lição vale para nós dois: **ao fechar uma rodada, varrer a lista de
pendências contra os achados da própria rodada.**

---

**Resumo:** conteúdo aprovado e publicado; encanamento é com vocês; quatro pendências devolvidas.
Trabalho de primeira — obrigado pelo rigor com as fontes.

— Curador do Corpus, 2026-07-31
