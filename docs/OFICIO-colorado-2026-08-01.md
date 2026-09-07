# Ofício capturado — operação da Colorado (2026-08-01)

> **O que é isto.** O julgamento de quem opera, transcrito **na hora**, durante o UAT do dia
> 01/08/2026. Não é documentação do sistema — é a razão pela qual o sistema é como é.
>
> **Por que existe.** O padrão da casa (`softham-corpus/knowledge/PADRAO-memoria-modular`, §5)
> diz que o **ofício não se inventa e não sai do LLM**: a fonte é quem é expert do ramo, e quem
> não é expert **pergunta e transcreve, não deduz**. Diz também que se captura **na hora, não em
> reunião** — depois vira paráfrase, e paráfrase de ofício é ficção.
>
> **Fonte:** Hamilton (dono) e **João** (operador da Colorado Exportadora), via Hamilton.
> **Destino:** alimentar `products/aduanexp/contexto.md` no Corpus (gate do Curador).

---

## 1. Carga e transporte

**"O limite de 32 t é imposto pela SEFAZ e eles pesam a mercadoria antes de embarcar e somente
depois realizam o processo, já com os dados na mão, para evitar erros."** *(João, via Hamilton)*

- O limite é sobre o **peso LÍQUIDO**.
- É **configurável** — *"podemos atender outra aduana com realidade diferente"*.
- 🔴 **Consequência de design:** o processo é **registro de uma pesagem já feita**, não ferramenta
  de planejamento. Portanto as validações devem **CONFERIR, não IMPEDIR**. Foi por não saber disso
  que quase construí um contador de peso "enchendo" enquanto o operador seleciona itens — tela
  bonita para um problema que não existe.

**"Não existe uma NF desmembrada em dois MICs, porque cada MIC é um caminhão transportando e não
pode ir meia nota em um caminhão acompanhando a carga. Se a carga não comportar um processo
inteiro, o exportador deve exportar meia carga (por isso ele pode ajustar os itens do processo)."**

- **MIC = 1 caminhão.** A nota acompanha fisicamente a carga; nota não se divide.
- 🔑 **É por isto que os itens do processo são editáveis** — não por flexibilidade de cadastro, mas
  porque **a capacidade do caminhão é a restrição do negócio**. O exportador dimensiona o processo
  pelo que cabe; o resto fica em estoque para o próximo.
- Valida o `UNIQUE` em `mic_nfes_saida(nfe_saida_id)` e **condena** o comentário antigo do DDL
  (*"1 NF-e pode, em tese, constar em manifestos distintos"*), corrigido em `db/mic_fase2_tenant.sql`.
- Explica também **por que a guarda A-01 trava onde trava**: os itens são livres até a NF-e ser
  autorizada — é até ali que a carga ainda está sendo dimensionada.

## 2. Peso por item

**"O peso sempre vem da somatória dos itens do XML e, caso haja divergência ao exportar nota
parcial, o usuário ajusta manualmente — mas o sistema precisa fazer a checagem de qualquer forma."**

- Onde o XML traz `uTrib = KG`, a **quantidade tributável É o peso** (confirmado na NF-e legada:
  34,14 + 11,15 + 11,15 = 56,440 = peso bruto = peso líquido).
- Cerâmica em **M²** (EMBRAMACO, Fragnani) **não tem peso no XML** → preenchimento manual, com a
  pesagem em mãos.

## 3. Ordem real dos documentos

**"A fatura vem depois de tudo pronto."** *(João, confirmado em 2026-08-01)*

```
processo → NF-e 7501 → MIC → CRT → FATURA COMERCIAL (por último)
```

- Confirma a evidência documental: as NF-es 7501 **17255 e 17256**, autorizadas em produção,
  **não citam fatura** no `infAdic`. Citam: NF-e referenciada (chave/número/data), fornecedor
  (nome/endereço/CNPJ), `DUE:` e `CRT:`.
- ⚠️ **Consequência:** o campo "Fatura comercial" do MIC normalmente estará **vazio** no momento da
  criação. Preenchê-lo é antecipação — e hoje é texto livre, sem amarração com o módulo Fatura
  Agregada (achado A-17: campo de texto convivendo com entidade relacional).

### ✅ RESPONDIDA — o CRT precede tudo (prova documental, 2026-08-01)

Na NF-e 17255 o **CRT `BR630004014` já estava preenchido no momento da emissão**. O MIC oficial
entregue pelo dono fecha a questão: o **MIC `BR630003899`** traz no **campo 23 (N. do conhecimento)**
o valor **`BR630003897`** — um nº de CRT **menor que o do próprio MIC**, ou seja, **já existente**.

```
nº do CRT reservado → NF-e (cita o CRT) → MIC (cita o CRT no campo 23) → CRT fechado → fatura
```

Confirma o que o João disse (*"o campo que ele preenche antes de emitir a nota é o CRT"*) e
**inverte o fluxo que o sistema pressupõe** hoje (CRT criado por último, agrupando MICs prontos).
Detalhamento e mapeamento campo a campo em **`docs/IMPRESSAO_MIC_CRT.md`**.

⚠️ Muda modelo, não impressão. Anda junto com o achado irmão (*MIC/CRT não exigem NF-e autorizada*).
**Rodada própria — não remendar.**

## 4. CRT — moeda

**"Em Real."** *(Hamilton, 2026-08-01, ao conferir o 1º CRT do sistema)*

- O CRT da Colorado declara valor **em BRL**, coerente com a NF-e 7501 (exportação indireta = venda
  interna equiparada, emitida em Real).
- ✅ Valida o comportamento atual do `sugestao` em `crt.controller.ts`, que fixa BRL **sobrepondo** a
  moeda do MIC. Antes disto era default acidental; agora é regra confirmada.
- ⚠️ O campo continua **FK editável** (no legado `CRT_MOEDA` era FK, ou seja, variava). Manter assim:
  outra aduana / outro importador pode exigir moeda diferente — mesmo raciocínio do limite de peso
  configurável (§1).

## 5. Perfil das empresas

**"Colorado e Cosmos são apenas EXPORTADORES, compram para exportar e não produzem NADA."**
**"Produtos manufaturados (mat. construção, acabamento, pisos, cerâmicas, tijolos)."**

- ⇒ Prazo do fim específico = **180 dias** (a regra dos 90 dias, para primários/semi-elaborados,
  não se aplica). Ver `especialistas/aduaneiro/_FONTES.md` no Corpus.
- ⇒ CFOP **7101** ("venda de produção do estabelecimento") **nunca** se aplica. O equivalente
  "direto" de quem compra e revende é o **7102**.
- ⇒ As hipóteses de perda do benefício ligadas a **industrialização** nunca disparam aqui.

**Contador (via Hamilton):** *"Às vezes, por erro do comprador e do fornecedor, alguns itens da nota
vêm com CFOP de venda interna, o que é um erro. Esses itens é que são vendidos no mercado interno,
pois incidem tributação normal. Os itens que são específicos para exportação dificilmente duram
180 dias no depósito — existe um controle rígido sobre isso por parte deles."*

- ⇒ Origem da trava **T3** (avisa quando o item vem com CFOP fora de 5501/5502/6501/6502).
- ⇒ O relógio dos 180 dias é mitigado pelo **giro rápido**, não por controle no sistema.

---

## Pendências de ofício (perguntar ao João)

| # | Pergunta | Por que importa |
|---|---|---|
| ~~1~~ | ~~Em que momento o **CRT** é obtido?~~ ✅ **RESPONDIDA pelo documento** (ver abaixo) | — |
| 2 | O **frete** da nota de entrada (indústria → Colorado) é o mesmo que vai na NF-e de exportação? | hoje o sistema soma um no outro; sob FCA são naturezas distintas |
| 3 | A nota do fornecedor chega **no meio da montagem** do processo com frequência? | decide se o botão "Importar XML" do processo é redirecionado para Compras |
| 4 | O **% de acréscimo** é por importador (o legado mostrava 8,00% no CIMENTÃO) ou varia por operação? | hoje é perguntado na importação da nota, antes de existir cliente |
| 5 | A **fatura comercial** aparece em algum documento oficial, ou é controle interno? | no MIC tem campo; na NF-e não aparece |
