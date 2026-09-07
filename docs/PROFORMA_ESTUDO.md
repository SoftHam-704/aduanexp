# Estudo — Factura Proforma (serviço a terceiros) + importação com a IRIS

> **Estado:** estudo fechado, **nada implementado**. Escrito em 2026-08-07 a pedido do dono, para
> ser executado "quando chegar o momento". Fonte primária: `FACTURA PROFORMA 028-2026 - MELISSA S A.docx`
> (documento real da Rio Aquidaban) e o padrão de escrita da IRIS no RepOne.

---

## 1. O serviço, como ele acontece hoje

Um **lojista brasileiro comum** precisa exportar mercadoria e não tem estrutura para isso. Ele
procura a exportadora, **envia a relação dos itens** que quer exportar, e a exportadora lança os
itens e imprime a **Factura Proforma** — o documento que o importador do outro lado usa para abrir
o negócio, pedir licença e fechar câmbio.

```
lojista envia a relação  →  operador lança os itens  →  sistema imprime a Proforma
```

É um serviço **avulso**: a mercadoria não é da exportadora, não passou pelo estoque dela e pode
nunca virar uma exportação de fato — a proforma é uma **proposta**, não um documento fiscal.

---

## 1b. 🔴 A REGRA QUE GOVERNA TUDO — a proforma é AVULSA

> Dono, 08/08/2026: *"essa rotina não tem relação alguma com os outros processos, ela deve ser
> encarada como algo AVULSO."*

Não é preferência de organização: é a fronteira do módulo. A proforma **não participa da cadeia de
exportação**. Ela não vira processo, não gera NF-e, não movimenta estoque e não entra na prova de
fim específico.

### "E quando o produto não for cadastrado?"

**Esse é o caso NORMAL, não a exceção.** A proforma nunca exige produto cadastrado — o item vive
inteiro dentro dela, como texto:

```
proforma_itens
  codigo          ← código do fabricante, texto puro ("1017808")
  descricao       ← texto puro
  ncm             ← 8 dígitos
  quantidade · valor_unitario · valor_total
```

Não existe `produto_id`. Não há busca em catálogo, não há "cadastre antes de usar", não há criação
silenciosa de produto. O operador digita, cola ou importa, e o item existe **só ali**.

### O isolamento é ESTRUTURAL, não disciplina de código

| o que a proforma **não tem** | consequência |
|---|---|
| `produto_id` | não cria nem depende de `produtos` |
| escrita em `consumo_entrada` | não baixa estoque |
| presença em `v_saldo_entrada` | não entra na reconciliação nem no Hub |
| vínculo com `processos` | não aparece na esteira, no MIC, no CRT, no chaveamento |
| `nota_entrada_item_id` | não amarra a fim específico |

**Não há por onde vazar**, porque as colunas que fariam a ponte não existem. É a mesma escolha que
protege o fluxo fiscal em outros pontos do sistema: garantir por ausência, não por regra que
alguém precisa lembrar de respeitar.

### A única ponte permitida — e ela é de MÃO ÚNICA

`DECISÃO D-P6 (dono, 08/08/2026)`: a proforma **pode CONSULTAR** o histórico de notas de entrada
(`notas_entrada_itens`) para sugerir NCM por `(fabricante, código)` — ver `PROFORMA_NCM_LEVANTAMENTO.md`.

Condições que mantêm o "avulso" de pé:
- **somente leitura** — nenhuma escrita, em nenhuma tabela do fluxo de exportação;
- a origem aparece **marcada na tela** (`HISTORICO`) e o operador confirma;
- **degrada para zero**: se o histórico estiver vazio ou sumir, a rotina continua funcionando — o
  operador informa o NCM e a memória própria da proforma passa a responder da próxima vez.

Ou seja: o fluxo de exportação **não sabe que a proforma existe**. A proforma é que espia o
histórico, e sobrevive sem ele.

---

## 2. A restrição central — itens de terceiros NÃO entram no cadastro

> Dono, 07/08/2026: *"os itens não são oriundos de exportação, são de terceiros e não devem ficar
> cadastrados."*

Isso não é preferência de organização, é **proteção do fluxo fiscal**. A tabela `produtos` do
AduanExp tem `fornecedor_id` e alimenta a cadeia de fim específico: estoque de entrada, vínculo
com processo, chaveamento, `v_saldo_entrada`. Um item de terceiro entrando ali:

- aparece como mercadoria disponível para vincular a um processo de exportação **que ele não pode
  compor** — é de outro dono;
- polui a busca de produtos do operador com centenas de itens que nunca mais serão usados;
- e, no pior caso, entra num chaveamento e **quebra a prova de fim específico**.

**Decisão do estudo:** os itens da proforma vivem em tabela própria, **desnormalizados** (snapshot
do que foi impresso), sem FK para `produtos`. É a mesma exceção já praticada na casa para a NF-e
(`CLAUDE.md` §4: snapshot fiscal não se normaliza via JOIN).

---

## 3. 🔴 O problema do NCM — o coração deste estudo

A proforma **exige NCM por item**: é documento de comércio exterior, e o NCM determina tratamento
tributário, licenciamento e destino aduaneiro. Só que:

| fato | consequência |
|---|---|
| O item é de terceiro | a exportadora não tem o NCM no cadastro dela |
| A relação do lojista costuma trazer **código, descrição, quantidade e preço** | o NCM frequentemente **não vem** |
| Classificar NCM é **ato fiscal** | não é do sistema nem da IA — é do contador/despachante |
| Sem NCM não se imprime | e imprimir com NCM errado é pior que não imprimir |

### 3.1 O que a evidência mostra

Na proforma real analisada (028/2026, 40+ itens), **todos os itens têm o mesmo NCM: `73083000`**
(construções e partes de ferro/aço — portas, janelas, venezianas). Isso importa muito para o
desenho: na prática o caso comum é **uma lista inteira de um mesmo tipo de mercadoria**, vinda de
um único fabricante.

**Consequência de projeto:** a ação mais valiosa da tela não é digitar NCM item a item — é
**"aplicar este NCM a todos os itens que estão sem"**. Um clique resolve 90% do esforço, e o
humano continua sendo quem escolhe o código.

### 3.2 As quatro origens possíveis do NCM

Cada item guarda **de onde veio o NCM**, porque a confiança é diferente em cada caso:

| origem | quando | quem responde |
|---|---|---|
| `ARQUIVO` | veio na relação enviada pelo lojista | o lojista |
| `MEMORIA` | mesmo lojista, mesmo código, proforma anterior | o operador que confirmou da primeira vez |
| `DIGITADO` | o operador informou agora | o operador |
| `SUGERIDO_IA` | a IRIS propôs por semelhança | **ninguém ainda** — exige confirmação explícita |

`SUGERIDO_IA` **nunca é aplicado sozinho**. Ele aparece marcado na tela e só vira NCM efetivo
depois que um humano confirma. É a regra da aresta do Corpus aplicada: *número de domínio regulado
não se escreve sozinho* — a IA sabe **apresentar** o número, não sabe se a classificação está certa.

### 3.3 A memória de itens de terceiros

Para não redigitar o NCM a cada proforma do mesmo lojista, uma tabela de **memória** — que é um
cache de conveniência, **não um cadastro de produto**:

```
proforma_itens_memoria
  solicitante_id      → quem enviou a relação
  codigo_norm         → código do lojista, normalizado (maiúsculas, só alfanumérico)
  descricao           → última descrição usada
  ncm                 → último NCM confirmado
  ncm_origem          → como ele foi obtido
  usos, ultima_vez    → para envelhecer o que não é mais usado
```

Diferença essencial para `produtos`: **não tem preço, não tem estoque, não tem fornecedor, não
entra em nenhuma consulta do fluxo de exportação.** Serve a uma única pergunta: *"o que este
lojista chamou de `1004234` da última vez, e com que NCM?"*

---

## 4. Modelo de dados proposto

```
proformas                                  proforma_itens
  id                                         id
  numero          int    ─┐                  proforma_id
  ano             int     │ máscara 999/9999 sequencia
  referencia      varchar ┘ (028/2026)       codigo            ← texto, do lojista
  data            date                       descricao         ← texto
  solicitante_id  uuid  → quem pediu         ncm               ← obrigatório p/ imprimir
  importador_id   uuid  → clientes           ncm_origem        ← ARQUIVO|MEMORIA|DIGITADO|SUGERIDO_IA
  incoterm_id     uuid                       quantidade        numeric
  forma_pagamento varchar                    valor_unitario    numeric
  moeda_id        uuid                       valor_total       numeric  (gerado)
  volumes_qtd     numeric
  volumes_especie varchar  (CX)            proforma_itens_memoria
  peso_bruto      numeric                    (seção 3.3)
  peso_liquido    numeric
  porto_embarque  varchar
  porto_destino   varchar
  fronteira_cruze varchar
  pais_origem     varchar
  pais_destino    varchar
  transporte      varchar  (RODOVIARIO)
  valor_total     numeric  (soma dos itens)
  status          varchar  (RASCUNHO|EMITIDA|CANCELADA)
  processo_id     uuid NULL → se um dia virar exportação de verdade
```

**Numeração:** `999/9999` — três dígitos e ano, exatamente a máscara definida para o memorando em
07/08/2026. Reaproveitar o helper `refMemorando` (renomeando para algo genérico) em vez de escrever
a segunda implementação da mesma regra.

**Isolamento garantido por ausência:** `proforma_itens` não tem `produto_id`, não escreve em
`consumo_entrada`, não aparece em `v_saldo_entrada` e não entra no painel de fim específico. O
isolamento é estrutural, não uma regra que alguém precisa lembrar de respeitar.

---

## 5. A importação com a IRIS

### 5.1 O molde já existe

O RepOne tem exatamente esta rotina em produção:
`backend/src/modules/iris/tools/cadastrar-itens-tabela.ts` — o REP manda a relação de itens, a
IRIS monta e grava. As regras que valem copiar, uma a uma:

1. **Duas fases.** `confirmar=false` devolve **prévia** e não grava; `confirmar=true` grava em
   transação. A IRIS nunca escreve no primeiro turno.
2. **Contexto obrigatório.** Lá é a indústria; aqui é o **solicitante** (o lojista). Sem ele, a
   tool responde `{ precisa: 'solicitante' }` e pergunta — não cadastra no escuro.
3. **Mínimo declarado.** Lá é código + preço; aqui é **código + quantidade + valor unitário**. O
   NCM é tratado à parte (seção 3).
4. **Normalização de número brasileiro.** `parsePrecoBR` já resolve `1.234,56` × `45,90` × `45.90`.
   Copiar, não reescrever.
5. **Código normalizado** (`normCod`: maiúsculas, só alfanumérico) — é a chave da memória de NCM.

### 5.2 O fluxo

```
operador anexa o PDF/planilha do lojista
        ↓
IRIS extrai: código · descrição · quantidade · valor unitário · (NCM, se houver)
        ↓
IRIS cruza com a memória do MESMO solicitante → preenche NCM conhecido, marca MEMORIA
        ↓
PRÉVIA na tela: itens prontos em cima, itens SEM NCM destacados embaixo
        ↓
operador aplica NCM (um a um, ou "aplicar a todos os sem NCM")
        ↓
confirmar → grava proforma + itens + atualiza a memória
```

### 5.3 O que a IRIS NÃO faz aqui

- **Não inventa NCM.** Se não veio no arquivo e não está na memória, ela **diz quais itens estão
  sem** e para. Sugestão por semelhança é permitida, mas sai marcada `SUGERIDO_IA` e não vale como
  preenchido.
- **Não cadastra produto.** Nenhum caminho desta tool escreve em `produtos`.
- **Não imprime.** Gerar o documento é ação do operador, depois de conferir.
- **Não completa quantidade nem preço.** Faltou, ela pergunta.

---

## 6. A impressão — gabarito extraído do documento real

Conferido campo a campo contra `FACTURA PROFORMA 028-2026`:

**Cabeçalho** — razão social do exportador, endereço completo com CEP, telefone, e-mail.

**Bloco de identificação** — `Factura Proforma: 028/2026` · `Data` · `Importador` (razão social) ·
`RUC` · `Endereço` do importador · `Incoterms` · `Forma de pagamento` · `Exportador` · `CNPJ` ·
`Endereço` do exportador.

**Grade de produtos** — `Cod` · `Produto` (com `ncm: XXXXXXXX` na mesma célula, ao final da
descrição) · `Qtd` · `Valor uni.` · `Valor total`.

**Rodapé em duas colunas:**

| esquerda | direita |
|---|---|
| VALOR TOTAL FACTURA · R$ | INCOTERM |
| VOLUMES TOTAL · CX | TRANSPORTE |
| PESO BRUTO TOTAL · KG | PORTO DE EMBARQUE |
| PESO LIQUIDO TOTAL · KG | PORTO DE DESTINO |
| PAIS DE ORIGEM | FRONTEIRA DE CRUZE |
| PAIS DE DESTINO | CONDIÇÕES DE PAGAMENTO |
| **VALOR POR EXTENSO** | |

Fecha com linha de assinatura, razão social e CNPJ do exportador.

> ⚠️ **Valor por extenso** exige uma rotina de número→texto em português (*"NOVENTA MIL,
> QUATROCENTOS E VINTE REAIS E SETENTA E SEIS CENTAVOS"*). Não há biblioteca no projeto — escrever
> a função, como já foi feito com o gerador de `.xlsx` do chaveamento. É pequena e precisa de teste
> com centavos, zero, singular ("UM REAL") e a faixa do milhão.

---

## 7. Fases de implementação

| # | Fase | Entrega | Depende de |
|---|---|---|---|
| A | Schema | 3 tabelas + numeração + índices | decisão D-P1 |
| B | CRUD e tela | proforma manual, item a item, sem IRIS | A |
| C | Impressão | gabarito da seção 6 + valor por extenso | B |
| D | Memória de NCM | preenchimento automático por solicitante | B |
| E | Tool da IRIS | extração do arquivo, prévia, 2 fases | B, D |
| F | Ponte para exportação | proforma aprovada → processo | D-P3 |

**Ordem recomendada:** A → B → C entrega o serviço funcionando (já melhor que o Word). D → E é a
economia de tempo. F só quando houver decisão de negócio.

---

## 8. Decisões pendentes (não decidir sozinho)

| # | Pergunta | Por que trava |
|---|---|---|
| **D-P1** | O **solicitante** (lojista) reusa `clientes_locais` ou ganha tabela própria? | `clientes_locais` já tem CNPJ, endereço e `percentual_acrescimo`, mas semanticamente é "cliente do mercado interno". Reusar é barato; separar é mais limpo. |
| **D-P2** | Proforma cancelada/substituída — versiona ou cria nova? | O importador pode ter recebido a v1; rastrear qual foi enviada importa para o câmbio. |
| **D-P3** | Quando a proforma vira exportação de verdade, **qual a modalidade**? | Mercadoria de terceiro exportada pela trading pode ser *por conta e ordem* — tratamento fiscal e responsabilidade diferentes. **Pergunta para o despachante, não para nós.** |
| **D-P4** | A memória de NCM é por **solicitante** ou global do tenant? | Por solicitante é mais seguro (o código `1004234` de um lojista não é o de outro). Global economiza mais digitação e erra mais. O estudo recomenda **por solicitante**. |
| **D-P5** | O `R-114143.051.pdf` (relação enviada pelo lojista) vem em formato extraível? | Não consegui extrair o texto — fonte com subset. Se for PDF gerado por sistema, a IRIS lê fácil; se for imagem/scan, muda o esforço da Fase E. |

---

## 9. O que este estudo NÃO resolve

- **Classificação fiscal.** O sistema guarda e reaproveita NCM; nunca decide qual é o certo.
- **Câmbio, licenciamento e anuência.** Fora da raia do produto.
- **Se a proforma vira exportação.** Ela é proposta comercial — o que acontece depois é D-P3.

---

**Ver também:** `docs/IMPRESSAO_MIC_CRT.md` (padrão de impressão fiel ao legado) ·
`CLAUDE.md` §4 (exceção do snapshot fiscal) ·
`RepOne/backend/src/modules/iris/tools/cadastrar-itens-tabela.ts` (molde da tool de escrita).
