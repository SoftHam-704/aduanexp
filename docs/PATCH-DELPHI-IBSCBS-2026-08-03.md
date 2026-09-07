# Patch IBS/CBS nos sistemas Delphi legados — 03/08/2026

> **Para:** quem compila o Delphi. **De:** gerente do AduanExp.
> **Urgência:** hoje é o prazo de **produção** para **CRT 3 (regime normal)**. As duas empresas são
> CRT 3 — confirmado no XML (`<CRT>3</CRT>`).
>
> ⚠️ **Eu não compilo Delphi.** Este documento é especificação pronta; a construção e o teste são de
> quem tem o IDE.

---

## Veredito: NÃO precisa atualizar componente

Levantamento feito em 03/08/2026 na máquina:

| Checagem | Resultado |
|---|---|
| ACBr instalado | `E:\Acbr` (cópia SVN), instalado no IDE em **31/mar** |
| Fonte do ACBrNFe | **2026-04-18** |
| `IBSCBS` no ACBrNFe | ✅ **existe** — `property IBSCBS: TIBSCBS` e `property IBSCBSTot: TIBSCBSTot` |
| Quando entrou | changelog do ACBrNFe: trabalho de Reforma desde **03/12/2025** — **antes** da instalação de 31/mar |
| Componente vendorizado no projeto? | Não — está no **IDE**, então vale para os dois sistemas |

⇒ **É trabalho de código, não de infraestrutura.** As propriedades já estão lá.

> 🔎 **Única coisa a confirmar ao abrir o IDE:** se a BPL de 31/mar realmente expõe `IBSCBS`
> (o fonte foi atualizado depois, em 18/abr). Se o `Ctrl+Espaço` não mostrar a propriedade,
> reinstale o ACBr a partir de `E:\Acbr` — é **rebuild do mesmo**, não upgrade de versão.

---

## Os valores — já provados, não são hipótese

Emitimos **três NF-es 7501 autorizadas** (`cStat 100`) em 01/08/2026 com exatamente esta forma.
A trilha de rejeições até acertar foi `701 → 1115 → 1119 → 629 → 100`.

**No ITEM:**
```
CST        = 410      (imunidade / não incidência)
cClassTrib = 410004   (Exportações de bens e serviços)
```
**Sem grupo de cálculo.** Mandar valores junto com CST 410 é **rejeição 1021**.

**Na NOTA:** o totalizador IBS/CBS **é obrigatório mesmo zerado** — sem ele, **rejeição 1119**.

> A estrutura do componente Delphi é **idêntica** à da API REST que usamos no AduanExp — o que
> descobrimos lá traduz 1:1 aqui.

---

## Onde mexer

### Colorado — `E:\Sistemas\tbsExport\Exportacao\uGerarNFe.pas`

| O quê | Linha aprox. |
|---|---|
| Grupo de imposto do **item** | **459** — `with Imposto do` |
| **Totalizador** da nota | **669** — bloco `Total.ICMSTot.*` |

### Cosmos — `E:\Sistemas\tbsNewExport\uNFe.pas`

| O quê | Linha aprox. |
|---|---|
| **Totalizador** da nota | **1658** — bloco `Total.ICMSTot.*` |
| Grupo de imposto do item | localizar o `with Imposto do` correspondente |

⚠️ **Os dois códigos DIVERGIRAM** (~2.785 linhas diferentes no `uNFe.pas`). **A alteração não porta
por cópia** — tem que ser feita duas vezes, conferindo o contexto de cada uma.

---

## O código

### 1) No item, dentro do `with Imposto do`

```pascal
// Reforma Tributária (NT 2025.002) — exportação é IMUNE.
// CST 410 + cClassTrib 410004. Sem grupo de cálculo: valores junto = rejeição 1021.
IBSCBS.CST        := cst410;
IBSCBS.cClassTrib := '410004';
```

O enum é `TCSTIBSCBS`; a constante do 410 é **`cst410`**. Se preferir por string, existe
`StrToCSTIBSCBS('410')`.

> O próprio ACBr comenta no fonte: *"cst410 = Imunidade e não incidência … mas não se calcula
> IBS/CBS"* — o componente já trata este CST como "só código".

### 2) Na nota, junto do bloco `Total.ICMSTot`

```pascal
// Totalizador IBS/CBS — OBRIGATÓRIO mesmo zerado (ausência = rejeição 1119).
Total.IBSCBSTot.vBCIBSCBS := 0;

Total.IBSCBSTot.gIBS.vIBS             := 0;
Total.IBSCBSTot.gIBS.vCredPres        := 0;
Total.IBSCBSTot.gIBS.vCredPresCondSus := 0;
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

> ⚠️ **Conferir no IDE os nomes exatos de `gIBSUFTot`/`gIBSMunTot`** (`vIBSUF` × `vIBS`). As
> propriedades acima saíram do fonte `ACBrNFe.Classes.pas`, mas o autocomplete é a fonte final.
> Se o ACBr já preencher o totalizador sozinho a partir dos itens, **estes zeros são redundantes e
> inofensivos** — mas não deixe de emitir o grupo.

---

## Como testar (custo zero)

**Nota rejeitada não é fato fiscal.** Emita uma nota real e leia o retorno:

| Retorno | Significa |
|---|---|
| **100** | Autorizada. Acabou. |
| **1115** | O grupo do **item** não saiu. |
| **1119** | O **totalizador** não saiu. |
| **1021** | Mandou valores junto com CST 410 — tire o grupo de cálculo. |
| **1024** | `cClassTrib` fora da faixa do CST (410 → 410xxx). |

Foi exatamente essa trilha que percorremos no sábado. **Cada rejeição é o *próximo* problema, não o
único** — a SEFAZ responde um por vez.

---

## Riscos, ditos na cara

- 🔴 **O ACBr está instalado no IDE, não no projeto.** Reinstalar afeta **os dois sistemas e qualquer
  outro produto Delphi compilado nessa máquina** — ao mesmo tempo. Se der para não reinstalar
  (a BPL de 31/mar já ter a propriedade), **não reinstale hoje**.
- 🔴 **Duas bases divergentes = dois patches.** Não copie o bloco de um para o outro sem ler o
  contexto: o `uNFe.pas` deles difere em ~2.785 linhas.
- 🟡 **Faça um por vez.** Comece pela empresa que embarca primeiro. Fazer as duas em paralelo hoje é
  o caminho para perder as duas.
- 🟡 **Guarde o XML da primeira nota autorizada.** Ele é a prova de que o formato passou, e vale mais
  que qualquer documentação.

---

## Por que este caminho, e não migrar para o AduanExp hoje

O AduanExp **nunca emitiu em produção** — certificado, ambiente e numeração real nunca foram
exercidos. E tem um bloqueio concreto: no AduanExp o **nº da NF-e é o nº do processo**, e os
processos começam em 1, enquanto a série real está na casa dos **17 mil**. É problema conhecido e
resolvível, mas **não é ligar um interruptor** — e o dia do prazo não é o dia de descobrir isso.

O Delphi tem uma vantagem que o AduanExp ainda não tem: **ele já emite em produção e funciona.**
