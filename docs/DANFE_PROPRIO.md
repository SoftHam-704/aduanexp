# DANFE próprio — gabarito extraído do modelo oficial da ACBr

**Por que existe este documento.** O João pede, desde 06/08/2026, que o DANFE mostre as **duas
unidades** (comercial e tributável) dentro das colunas UNID / QTDE / VALOR UNITÁRIO, como o sistema
Delphi antigo faz. Hoje o AduanExp emite pela **API REST** da ACBr, que renderiza o DANFE no
servidor deles com layout fixo — e a propriedade que faz isso **não é exposta pela API**.

O contorno que está no ar (`infAdProd`, implementado em 06/08) escreve a informação **abaixo da
descrição do produto**:

```
Qtd. comercial: 6,0000 UN x 95,4396 | Qtd. tributavel: 8,6400 KG x 66,277778
```

Informação certa, lugar errado. O despachante recusou.

---

## 1. O que foi verificado (10/08/2026)

**A propriedade existe — no componente Delphi, não na API.**
`TImprimirUnidQtdeValor = (iuComercial, iuTributavel, iuComercialETributavel)` em
`E:\Acbr\Fontes\ACBrDFe\ACBrNFe\Base\ACBrNFe.Conversao.pas:127`. O legado usa o índice 2
(`E:\Sistemas\tbsExport\Exportacao\uNFe.pas:347`).

**A API REST não expõe.** Conferido contra a especificação OpenAPI oficial
(`https://prod.acbr.api.br/openapi/swagger.json`, v3.1.7, 179 rotas, 729 definições):

| endpoint | tudo o que aceita |
| --- | --- |
| `GET /nfe/{id}/pdf` | `logotipo`, `nome_fantasia`, `formato`, `mensagem_rodape`, `canhoto` |
| `POST /nfe/previa/pdf` | os mesmos cinco |
| `PUT /empresas/{cnpj}/nfe` (`EmpresaConfigNfe`) | `CRT`, `ambiente` |

Busca no arquivo inteiro: **zero** ocorrências de `ImprimeValor`, `unidade_tributavel`,
`tributavel` ou `iuComercial`. Também não há upload de layout customizado.

Consequência: enquanto o layout for da ACBr, toda exigência da fronteira depende do roadmap deles.
**Já são duas**: as duas unidades e o **Código ANTT**, que segue em branco no DANFE (ver comentário
em `backend/src/modules/processos/nfe-export-payload.ts`).

---

## 2. Como o DANFE oficial imprime as duas unidades

Não é layout — é **texto com quebra de linha dentro da mesma célula**, e a célula cresce.
Fonte: `E:\Acbr\Fontes\ACBrDFe\ACBrNFe\DANFE\NFe\Fast\ACBrNFeDANFEFRDM.pas:1070` e os auxiliares em
`ACBrDFeDANFeReport.pas:418-437`.

```
se uCom = uTrib:
    Unidade       = uCom
    Quantidade    = fmt(qCom)
    ValorUnitario = fmt(vUnCom)          ← não repete número igual: seria ruído
senão:
    Unidade       = trim(uCom)    + ⏎ + trim(uTrib)     (só se uTrib não vazio)
    Quantidade    = fmt(qCom)     + ⏎ + fmt(qTrib)      (só se qTrib > 0)
    ValorUnitario = fmt(vUnCom)   + ⏎ + fmt(vUnTrib)    (só se vUnTrib > 0)
```

As três células têm `StretchMode="smMaxHeight"` no `.fr3` — é o que abre a segunda linha.
Casas decimais conforme o print do legado: **4 para quantidade e 4 para valor unitário**.

---

## 3. Régua do quadro "DADOS DOS PRODUTOS / SERVIÇOS"

Extraída de `E:\Acbr\Exemplos\ACBrDFe\ACBrNFe\Delphi\Report\NFe\DANFeRetrato.fr3`.
Unidades em pixels a 96 dpi. **A soma bate com a faixa útil (744,56 de 744,57)** — é a régua oficial,
não uma aproximação.

| x | largura | alinhamento | campo |
| ---: | ---: | :--- | :--- |
| 0 | 60,47 | centro | `cProd` |
| 60,47 | 221,48 | justificado | `xProd` (descrição) |
| 281,91 | 37,80 | centro | `NCM` |
| 319,70 | 26,46 | centro | `origem` + `CST` |
| 346,16 | 24,57 | centro | `CFOP` |
| **370,72** | **22,68** | **centro** | **`uCom` ⏎ `uTrib`** |
| **393,40** | **51,02** | **direita** | **`qCom` ⏎ `qTrib`** |
| **444,43** | **45,35** | **direita** | **`vUnCom` ⏎ `vUnTrib`** |
| 489,96 | 39,31 | direita | `vDesc` |
| 529,13 | 45,35 | direita | `vProd` |
| 574,49 | 45,35 | direita | `vBC` |
| 619,84 | 41,57 | direita | `vICMS` |
| 661,42 | 41,57 | direita | `vIPI` |
| 702,99 | 20,79 | centro | `pICMS` |
| 723,78 | 20,79 | centro | `pIPI` |

Fonte da linha: **Times New Roman 8px**. Altura base da linha: **11,34px**, esticando conforme o
conteúdo. Todas as células têm moldura de 0,5px.

Página: **A4 210×297mm**, margens **esquerda 6 · direita 7 · superior 7 · inferior 7 mm**.

## 4. Bandas do documento, na ordem

| banda | altura | observação |
| --- | ---: | --- |
| `Emitente` (cabeçalho de página) | 173,86 | logo, DANFE, nº/série, chave, código de barras |
| `Destinatario` | 96,27 | |
| `LocalRetirada` / `LocalEntrega` | 96,38 / 94,49 | não se aplica à exportação 7501 |
| `Fatura` + `Duplicatas` + `Pagamentos` | 37,8 / 37,8 / 26,46 | zeradas na exportação |
| `Imposto` | 70,03 | |
| `TransportadorVolumes` | 69,92 | **onde entra o Código ANTT que hoje falta** |
| `Volumes` | 26,46 | |
| `DadosProdutosHeader` | 41,20 | repete em toda página |
| `DadosProdutos` | 11,34 | a linha de item — a régua da seção 3 |
| `ContDadosAdicionais` | 30,21 | |
| `Rodape` | 17,90 | |

---

## 5. O que falta para construir

O material pesado já existe na casa:

- **os dados** — o XML autorizado, com `uCom`/`qCom`/`vUnCom` e `uTrib`/`qTrib`/`vUnTrib` (o payload
  já leva as duas grandezas desde 01/08);
- **o motor de PDF vetorial** — `frontend/src/shared/lib/pdf.ts` + `dom-pdf.ts`, escrito em 10/08 para
  a Fatura Agregada: gera PDF real a partir do HTML renderizado, com paginação e repetição de
  cabeçalho de tabela, sem dependência externa;
- **um layout tipo DANFE em HTML** — o espelho da NF-e em `ProcessosHubPage.tsx`, que já mostra as
  duas unidades (hoje em colunas separadas).

Falta:

1. montar o HTML do DANFE com a régua da seção 3 (é transcrição, não invenção);
2. o **código de barras Code128C** da chave de 44 dígitos — desenhável com os retângulos que o
   motor de PDF já tem;
3. o bloco do protocolo de autorização;
4. validar contra uma NF-e real da Colorado, lado a lado com o PDF da ACBr.

**Risco fiscal:** baixo. O valor fiscal está no XML autorizado; o DANFE é representação, e cada ERP
do mercado tem a sua. O que não pode faltar é chave, código de barras, protocolo e as faixas do
Anexo II do MOC — tudo previsto acima.

**Ganho colateral:** o Código ANTT deixa de depender da ACBr, e qualquer exigência futura do
despachante passa a ser trabalho nosso, não espera.
