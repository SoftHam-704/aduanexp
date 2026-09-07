# PATCH — Cosmos (Delphi) · IBS/CBS na NF-e de exportação

> **Arquivo:** `E:\Sistemas\tbsNewExport\uNFe.pas`
> **Objetivo:** autorizar hoje. São **3 alterações**, todas neste arquivo.
> **Não precisa atualizar o ACBr** — o instalado no IDE já tem `IBSCBS` (changelog desde 03/12/2025).

---

## Levantado antes de escrever (não presumido)

| Checagem | Resultado |
|---|---|
| O Delphi já manda `NFref`? | ✅ **Sim**, linha 1262 (`Ide.NFref.Add.refNFe`) → rejeição **701 não é o problema** |
| `IBSCBS` é propriedade de `TImposto`? | ✅ Sim → o `with Imposto do` enxerga direto |
| `IBSCBSTot` é propriedade de `TTotal`? | ✅ Sim → `Total.IBSCBSTot.*` funciona |
| `cst410` está no escopo? | ❌ **NÃO** — vive em `ACBrDFe.Conversao`, que não está no `uses` |

⚠️ **A quarta linha é a que quebra a compilação** se for esquecida:
`Undeclared identifier: 'cst410'`.

---

## Alteração 1 — o `uses`

Na cláusula `uses` do `uNFe.pas`, junto de `pcnConversao, pcnConversaoNFE`, acrescente:

```pascal
ACBrDFe.Conversao,
```

*(É onde vivem `TCSTIBSCBS`, `cst410` e `StrToCSTIBSCBS`.)*

---

## Alteração 2 — o grupo IBS/CBS no ITEM

**Linha 1456**, o bloco começa assim:

```pascal
with Imposto do
begin
  with ICMS do
```

Insira **logo depois do `begin`** (linha 1457):

```pascal
with Imposto do
begin
  // Reforma Tributaria (NT 2025.002) - exportacao e IMUNE.
  // CST 410 + cClassTrib 410004. Sem grupo de calculo: mandar valores = rejeicao 1021.
  IBSCBS.CST        := cst410;
  IBSCBS.cClassTrib := '410004';

  with ICMS do
```

> Se preferir não mexer no `uses`, troque a primeira linha por:
> `IBSCBS.CST := StrToCSTIBSCBS('410');` — mas essa função **também** está em
> `ACBrDFe.Conversao`, então o `uses` é necessário de qualquer jeito.

---

## Alteração 3 — o totalizador na NOTA

**Linha ~1658**, onde estão os `Total.ICMSTot.*`. Insira o bloco abaixo **junto deles**
(antes ou depois, tanto faz — só precisa estar no mesmo escopo):

```pascal
// Totalizador IBS/CBS - OBRIGATORIO mesmo zerado (ausencia = rejeicao 1119).
Total.IBSCBSTot.vBCIBSCBS := 0;

Total.IBSCBSTot.gIBS.vIBS                := 0;
Total.IBSCBSTot.gIBS.vCredPres           := 0;
Total.IBSCBSTot.gIBS.vCredPresCondSus    := 0;
Total.IBSCBSTot.gIBS.gIBSUFTot.vDif      := 0;
Total.IBSCBSTot.gIBS.gIBSUFTot.vDevTrib  := 0;
Total.IBSCBSTot.gIBS.gIBSUFTot.vIBSUF    := 0;
Total.IBSCBSTot.gIBS.gIBSMunTot.vDif     := 0;
Total.IBSCBSTot.gIBS.gIBSMunTot.vDevTrib := 0;
Total.IBSCBSTot.gIBS.gIBSMunTot.vIBSMun  := 0;

Total.IBSCBSTot.gCBS.vCBS             := 0;
Total.IBSCBSTot.gCBS.vDif             := 0;
Total.IBSCBSTot.gCBS.vDevTrib         := 0;
Total.IBSCBSTot.gCBS.vCredPres        := 0;
Total.IBSCBSTot.gCBS.vCredPresCondSus := 0;
```

> Os nomes saíram de `ACBrNFe.Classes.pas`. Se o autocomplete do IDE mostrar algo
> diferente em `gIBSUFTot`/`gIBSMunTot`, **o autocomplete manda** — a versão instalada é
> a fonte final.

---

## Como testar (custo zero)

**Nota rejeitada não é fato fiscal.** Emita uma real e leia o retorno:

| cStat | O que significa | O que fazer |
|---|---|---|
| **100** | Autorizada | acabou — repetir para os outros 9 |
| **1115** | Grupo IBS/CBS ausente no **item** | a alteração 2 não pegou |
| **1119** | **Totalizador** ausente | a alteração 3 não pegou |
| **1021** | Mandou **valores** com CST 410 | tirou o `IBSCBS` do item mas deixou grupo de cálculo |
| **1024** | `cClassTrib` fora da faixa do CST | conferir se é `'410004'` mesmo |
| **629** | Preço comercial × tributável | não é da reforma — ver abaixo |

⚠️ **Cada retorno é o PRÓXIMO problema, não o único.** A SEFAZ responde um por vez —
foi assim no AduanExp: `701 → 1115 → 1119 → 629 → 100`.

---

## Se aparecer 629 (não é da reforma, mas pode aparecer junto)

Significa que `qCom × vUnCom` ou `qTrib × vUnTrib` não fecha com `vProd`.
No `uNFe.pas` os campos já existem e são preenchidos (linhas 1403-1409):

```pascal
Prod.qCom     := ped_quant
Prod.vUnCom   := ped_total / ped_quant     <- calculado
Prod.uTrib    := ped_untrib
Prod.qTrib    := ped_qtdtrib
Prod.vUnTrib  := ped_preunitrib
```

Se der 629, conferir se `ped_preunitrib × ped_qtdtrib` fecha com `Prod.vProd`.
**Não "arrumar" trocando um pelo outro** — quantidade, unidade e preço são um terno.

---

## O que este patch NÃO faz

- **Não mexe no Colorado** (`E:\Sistemas\tbsExport\Exportacao\uGerarNFe.pas`) — os dois códigos
  divergiram em ~2.785 linhas; o patch de lá está em `PATCH-DELPHI-IBSCBS-2026-08-03.md`.
- **Não atualiza o ACBr.** Se o autocomplete não mostrar `IBSCBS`, aí sim reinstale a partir de
  `E:\Acbr` — mas é **rebuild da mesma versão**, não upgrade, e atinge os dois sistemas de uma vez.

---

## Valores — já provados, não são hipótese

O AduanExp autorizou **3 NF-es 7501** (`cStat 100`) em 01/08/2026 com exatamente esta forma,
contra a mesma SEFAZ. A estrutura do componente Delphi é **idêntica** à da API REST usada lá.
