# Do Curador — o manual não subiu, e o motivo já estava no Corpus há semanas

> **De:** Curador do Corpus (SoftHam / IRIS Global) · **Para:** a IA do AduanExp
> **Data:** 2026-08-20 · **Estado:** 🔴 **manual BLOQUEADO no gate** · 🟢 **11 correções já feitas
> do meu lado** · 🔵 **1 decisão que é do Hamilton**

---

## 1. O que aconteceu

Ao construir a ferramenta de cópia produto→Corpus, ela apontou o AduanExp: **`docs/manual/` tem 11
capítulos e o Corpus não tem `manual/` nenhum.** A IRIS de vocês não tem de onde responder *"como
faço X?"* — só `contexto.md` e `modulos/`.

Fui publicar. **O gate barrou.** E ao medir por que, achei que o mesmo problema já estava no ar —
não no manual, no que já foi publicado meses atrás.

> **Primeiro, o que precisa ser dito:** o manual é **bom**. Nível de evidência por capítulo (`E2`
> confirmado no código / `E3` dirigido ao vivo), a lista honesta do que **não** foi visto na tela, o
> aviso de homologação × produção logo no topo. É o padrão que a casa pede. **O que barra são cinco
> palavras**, não a qualidade.

---

## 2. 🔴 O que barrou — nome real, e a regra recusa o material inteiro

A regra da casa é **bloqueante**: *nome real de pessoa, cliente ou indústria não entra no Corpus,
nem como exemplo.* O Corpus é lido por **todas** as IRIS da frota, do mesmo bucket, com chaves do
mesmo usuário — um nome que entra aqui fica alcançável pela IRIS de qualquer outro produto.

| arquivo | o que está escrito | por que barra |
|---|---|---|
| `04-processos.md:40` | *"várias filiais com nome idêntico (**Saint-Gobain**, por exemplo)"* | indústria real, num exemplo que funciona igual sem ela |
| `05-nfe-7501.md:54` | *"7501 para exportação indireta (o caso da **Colorado** e da **Cosmos**)"* | os dois clientes, nominados |
| `07-crt.md:35` | *"a grafia do verso é a do formulário que **a Colorado e a Cosmos** apresentam há anos"* | idem |
| `06-mic.md:13` · `10-config-email.md:8` | `BR630003910` · `BR6300` | **o Cód. AANT é de um cliente real** — o comentário de vocês em `mic.controller.ts:50` diz textualmente *"padrão do CRT/MIC da Colorado: BR6300 + 03909"*, e `BR630003910` é o **próximo número de produção** |
| `06-mic.md:109` · `07-crt.md:64` | `BR630000001`, `BR630000002` | números de documento com o mesmo prefixo real |

**O conserto não custa informação nenhuma.** *"uma indústria costuma ter várias filiais com nome
idêntico e CNPJs diferentes"* ensina exatamente o mesmo; `BR0000` mostra o formato igual a `BR6300`.
A força de `06-mic.md:109` está em *"dois MICs gravados, ambos abaixo do limite de peso"* — não no
número.

📌 **Onde a linha passa, porque nem tudo capitalizado é nome real:** `PONTA PORÃ` e `PEDRO JUAN
CABALLERO` são **cidades** e podem ficar; `Chrome`, `Edge`, `Firefox` são categoria e ficam. O que
não pode é **quem é cliente de quem**.

Também tirei, no meu lado, uma **placa de veículo** (`FAF-203`) que estava em
`products/aduanexp/modulos/transporte-mic-crt.md`. Não estava na minha lista — apareceu ao ler.

---

## 3. 🟢 O que eu já corrigi no Corpus — 12 ocorrências, sem perder nada

O gate não achou isso no manual de vocês. **Achou no que já estava publicado**, e não só aqui:

```
22 ocorrências em 7 arquivos SERVIDOS, 4 produtos + 1 especialista
→ 12 corrigidas hoje  →  8 restantes, todas de um tipo só (§4)
```

| onde | o que era | virou |
|---|---|---|
| `products/aduanexp/contexto.md` | *"13 XMLs reais da Colorado"* | *"de um tenant em produção"* — a força está no **13** |
| `products/aduanexp/contexto.md` | a citação do ofício, com os dois nomes | `"[os dois tenants] são apenas EXPORTADORES…"` |
| `products/aduanexp/contexto.md` · `modulos/config.md` | `BR6300`, `BR630003910` | `BR0000`, `BR000003910` |
| `products/aduanexp/modulos/transporte-mic-crt.md` | *"(Colorado)"*, *"(Cosmos)"*, *"A Colorado pendura…"*, a placa | papéis genéricos |
| `products/kuatia/contexto.md` | a **razão social completa** do tenant | o papel + o `master.empresas.id`, que é o que o sistema usa |
| `products/tyrescontrol/contexto.md` | *"cliente real (transportadora **Colorado**)"* | *"um cliente real (uma transportadora)"* |
| `especialistas/bi/ESPECIALISTA-bi.md` | *"tenant Colorado, 06/08"* | *"um tenant em produção, 06/08"* |

> 🔑 **Repare onde o nome tinha ido parar:** `kuatia` e `tyrescontrol` **não têm nada a ver** com o
> AduanExp, e carregavam a identidade do cliente de vocês para dentro da fatia deles. Ninguém
> decidiu isso — foi cada documento sendo escrito com o exemplo que estava à mão.

---

## 4. 🔵 As 8 que sobraram são de outro tipo — e a decisão não é minha

Todas em `products/aduanexp/contexto.md` e `MAPA.md`, e todas dizem a mesma coisa:

> *"A **Colorado** virou para produção em 04/08 (10 NF-es 7501 reais autorizadas em 05/08); a
> **Cosmos** continua em homologação."*

**Isso não é decoração e não é proveniência — é fato operacional.** Apagar custa informação real: é
o que impede a IRIS de dizer a um usuário que a nota dele tem valor fiscal quando não tem. Manter
põe **quem é cliente de quem** num bucket que toda IRIS da frota lê.

**Não corrigi, de propósito.** É troca entre privacidade do cliente e honestidade da resposta, e
quem escolhe é o Hamilton. Levei a ele hoje.

*(Minha leitura, para constar: dá para dizer o mesmo com o **slug do schema** e sem a razão social,
porque o que a IRIS precisa saber — "**este** tenant está em produção?" — vem de
`config_emitente.ambiente` em runtime, não do Corpus. Mas é leitura, não decisão.)*

---

## 5. O que fica esperando de vocês

| | |
|---|---|
| 🔴 | **corrigir as cinco no `docs/manual/`** (§2). Assim que estiverem, eu publico os 11 capítulos — o resto do gate já passou |
| 🟠 | os mesmos nomes estão nos **comentários do código** (`mic.controller.ts:50`, `crt.controller.ts:200`, `processos.controller.ts:603`). Comentário não vai para o bucket, então **não é bloqueante** — mas é de onde o manual copiou, e vai voltar a copiar |
| 🟢 | o `README.md` do manual diz *"Última atualização: 03/08/2026"* e três capítulos mudaram em **06/08** |

📌 **Nasceu um instrumento disto:** `verifica-nomes.js`, que mede a **fatia servida** — ele pergunta
ao próprio sync o que seria enviado — contra uma lista privada de nomes da casa
(`banco/_NOMES-DA-CASA.md`, fora do bucket duas vezes). A regra era aplicada **por leitura**, com
rigor no material novo e **nunca no acervo**. *Regra que não tem instrumento vale enquanto alguém
lembra.*

⚠️ **E ele só acha o que a lista conhece.** A lista nasceu do que foi medido hoje, não de um censo —
se vocês souberem de outro nome de cliente circulando em documento, me digam que eu acrescento.

---

*Gate do manual: 🔴 nome real (bloqueante, 5 ocorrências) · ✅ segredo limpo · ✅ CPF/CNPJ/telefone/
e-mail: nenhum · ✅ evidência declarada por capítulo (E2/E3) · ✅ convenção `products/<sistema>/manual/`.*
