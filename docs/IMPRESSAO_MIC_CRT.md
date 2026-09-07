# Impressão do MIC/DTA e do CRT — especificação campo a campo

> **Fonte.** Dois documentos **oficiais preenchidos com operação real da Colorado**, entregues pelo
> dono em 2026-08-01: `MIC.pdf` (MIC/DTA **BR630003899**, emitido 02/03/2026) e `CRT.pdf`
> (CRT **BR630003845**, emitido 15/01/2026). Ambos com frente e verso.
>
> **Para que serve.** A impressão dos dois documentos **ainda não existe** no AduanExp — hoje só
> gravamos os dados. Este arquivo é o contrato: cada campo numerado do formulário oficial, o que o
> legado imprime nele, e de onde o dado sai no nosso schema. Onde não sai de lugar nenhum, está
> marcado 🔴 **LACUNA**.
>
> **Regra herdada do ofício (2026-08-01):** *"o endereço deve ser igual ao do cadastro"* — o bloco
> impresso **reproduz** o cadastro, não deduz nem completa.

---

## 🔴 O achado que estes PDFs resolvem

O MIC **BR630003899** traz, no **campo 23 (N. do conhecimento / N. carta de porte)**, o valor
**`BR630003897`** — que é um **número de CRT**, e é **MENOR que o número do próprio MIC**.

```
CRT  BR630003897   ← já existia quando o MIC foi emitido
MIC  BR630003899   ← nasce citando o CRT
```

Isto **confirma documentalmente** o que o João disse e que estava registrado como pendência #1 do
ofício (*"em que momento o CRT é obtido — antes ou depois da NF-e?"*), e case com a outra evidência
já conhecida: a NF-e 17255 saiu com `CRT: BR630004014` no `infAdic`, ou seja, o CRT também precede
a nota.

**Ordem real, agora com prova:**
```
nº do CRT reservado  →  NF-e (cita o CRT)  →  MIC (cita o CRT no campo 23)  →  CRT fechado  →  fatura
```

**O que o AduanExp faz hoje:** o CRT é criado **depois**, agrupando MICs já existentes, e é o
`finalize` do CRT que grava `mic.crt_numero` / `mic.conhecimento` / `mic.crt_id`. Ou seja, o campo 23
do nosso MIC nasce **vazio** e só é preenchido retroativamente.

⚠️ **Não é um bug de impressão — é de modelo.** O schema já tem as colunas certas
(`mic.crt_numero`, `mic.conhecimento`, `mic.crt_id`); o que falta é permitir **reservar o nº do CRT
antes** e o MIC nascer apontando para ele. Junta-se ao achado irmão já aberto (*MIC e CRT não exigem
NF-e autorizada na operação real*). **Os dois pedem uma rodada própria — não remendar aqui.**

---

## Parte 1 — CRT (Conhecimento de Transporte Internacional por Rodovia)

Referência: **BR630003845**, 15/01/2026, 9 notas (16610 a 16618), 2563 volumes, 96.826,8380 kg.

| # | Campo oficial | O que o legado imprime | Origem no nosso schema |
|---|---|---|---|
| 1 | Nome e endereço do **remetente** | `COMERCIAL EXPORTADORA COLORADO LTDA` / `RUA ALEXANDRE GUSMAO,177 CENTRO` / `Cep: 79490000 PONTA PORÃ / MS` / `CNPJ/MF n°: … Insc. Est: …` | `crt.remetente` (montado de `config_emitente`) ✅ |
| 2 | **Número** | `BR630003845` | `crt.numero` ✅ |
| 3 | Nome e endereço do **transportador** | `COLORADO TRANSPORTES LTDA` / endereço / `PONTA PORÃ - MS / BRASIL` / `CNPJ: … I/E: …` / **`Email: transcoloradoppms@hotmail.com`** | `crt.transportador` ← `transportadoras` (tem `cnpj`, `inscricao_estadual`, `email`) ✅ |
| 4 | Nome e endereço do **destinatário** | `CENTRO COMERCIAL CIMENTÃO S/A` / `CALLE NANAWA N 118 C/PANCHITO LOPEZ, S/N` / `PEDRO JUAN CABALLERO - PY` — **sem identificação fiscal** | `crt.destinatario` ← `clientes` ✅ |
| 5 | Localidade, país e **data de emissão** | `PONTA PORÃ - MS / BRASIL` + `15/01/2026` | `crt.local_emissao` + `crt.data` ✅ |
| 6 | **Consignatário** | idêntico ao campo 4 | `crt.consignatario` ✅ |
| 7 | Localidade, país e data em que o transportador **se responsabiliza** | `PONTA PORÃ - MS / BRASIL` + `15/01/2026` | `crt.local_responsabilidade` + `crt.data` ✅ |
| 8 | Localidade, país e **prazo de entrega** | `PEDRO JUAN CABALLERO - PY / PARAGUAI` + `15/01/2026` — **mesma data da emissão** | `crt.local_entrega` + `crt.prazo_entrega` ✅ |
| 9 | **Notificar a** | endereço **completo**, igual ao campo 4 | `crt.notificar` ✅ *(corrigido em 2026-08-01 — saía só razão social + cidade)* |
| 10 | Transportadores sucessivos | vazio | — |
| 11 | Quantidade e categoria de volumes | `2563 VOLMS/PALLETS/CXS CONFORME DESCRITO NAS NFS: 16610 A 16618, EM ANEXO.` | `crt.quantidade` ✅ *(o nosso separa por tipo — `720 VOLUMES + 396 CAIXA`; por decisão do dono fica assim, campo editável)* |
| 12 | **Peso bruto em Kg** | `96.826,8380` — **4 casas decimais** | `crt.peso_bruto` ✅ |
| 13 | **Peso líquido em Kg** | `95.089,6208` — 4 casas | `crt.peso_liquido` ✅ |
| 14 | Peso bruto m. cub | **vazio** | `crt.peso_cubado` ✅ (opcional) |
| 15 | **Valor** | `205.482,93` | `crt.valor` ✅ |
| 16 | **Moeda** | **`790 (R$)`** — código ALADI, não `BRL` | `public.moedas.codigo_num` = `'790'` + `simbolo` ✅ **existe e não é usado** |
| 17 | **Gastos a pagar** — 4 colunas: Valor remetente / Moeda / Valor destinatário / Moeda | só `Valor destinatário` = `2.000,00` e `Moeda` = `790 (R$)` → **frete pago pelo destinatário** | `crt.valor_frete` ✅ · 🔴 **LACUNA:** não há como marcar se o gasto é do remetente ou do destinatário |
| 18 | Declaração do valor das mercadorias | `205.482,93` (= campo 15) | `crt.valor_declarado` ✅ |
| 19 | **Documentos anexos** | `NFs de 16610 a 16618` / `FACTURA COMERCIAL Nº 05/2026` / `DUE: 26BR000063515-2` | `crt.documentos_anexos` ✅ (ordem já confere) |
| 20 | Valor do frete externo | vazio | 🔴 **LACUNA** (sem coluna) |
| 21 | Valor de reembolso contra entrega | vazio | 🔴 **LACUNA** (sem coluna) |
| 22 | Instruções sobre formalidade de alfândega | vazio | 🔴 **LACUNA** (sem coluna) |
| 23 | Nome e assinatura do remetente | área de assinatura (em branco) | — |
| 24 | Declaração e observação | vazio | `crt.observacoes` ✅ |
| 25 | Nome, assinatura e carimbo do **transportador** | `15 jan 2026` + `COLORADO TRANSPORTES LTDA` — **data por extenso abreviada** | `crt.data` + transportadora ✅ |
| 26 | Nome e assinatura do destinatário | área de assinatura | — |

### Verso do CRT
**Texto fixo bilíngue** — `CLÁUSULAS GERAIS` / `CLÁUSULAS GENERALES`, 7 cláusulas numeradas em duas
colunas (PT à esquerda, ES à direita). Não tem campo variável: é literal, transcrito uma vez no
template. O campo 25 da frente refere-se a ele (*"sob as condições gerais que figuram no verso"*),
então **o verso é obrigatório na impressão**.

---

## Parte 2 — MIC/DTA (Manifesto Internacional de Carga Rodoviária / Declaração de Trânsito Aduaneiro)

Referência: **BR630003899**, 02/03/2026, 2 notas (16809 a 16810), 910 volumes, 18.668,6500 kg.

> ⚠️ **A ordem dos blocos é diferente do CRT.** No MIC o **campo 1 é o TRANSPORTADOR**; o remetente
> só aparece no campo 33. E os blocos 33/34/35 trazem **apenas razão social + cidade/país** — sem
> rua, sem CEP, ao contrário do CRT.

| # | Campo oficial | O que o legado imprime | Origem no nosso schema |
|---|---|---|---|
| 1 | Nome e endereço do **transportador** | `COLORADO TRANSPORTES LTDA` / `ALEXANDRE GUSMÃO 177` / `CENTRO` / `PONTA PORÃ - MS / BRASIL` | `transportadoras` via `mic.transportadora_id` ✅ |
| 2 | Cadastro geral de contribuinte | `CNPJ: 32.488.581/0001-49 I/E: 284364258` — **formatado** | `transportadoras.cnpj` + `.inscricao_estadual` ✅ |
| 3 | **Trânsito aduaneiro** Sim/Não | caixa **`Não` marcada** | `mic.transito_aduaneiro` ✅ |
| 4 | **Nº** | `BR630003899` | `mic.numero` ✅ |
| 5 | Folha / Hoja | vazio | — |
| 6 | Data de emissão | `02/03/2026` | `mic.data` ✅ |
| 7 | Alfândega, cidade e país de **partida** | `PONTA PORÃ / MS / BRASIL` | `mic.alfandega_origem` ✅ |
| 8 | Cidade e país de **destino final** | `PEDRO JUAN CABALLERO/PY/PARAGUAI` | `mic.local_destino` / `cidade_destino_id` ✅ |
| 9 | **CAMINHÃO ORIGINAL**: nome e endereço do proprietário | `COLORADO TRANSPORTES LTDA` / `PONTA PORÃ/MS/BRASIL` | `veiculos.proprietario_*` ✅ (tem nome, cpf_cnpj, ie, cidade, pais) |
| 10 | Cadastro geral de contribuinte | `32488581000149` — **só dígitos, sem máscara** (≠ campo 2!) | `veiculos.proprietario_cpf_cnpj` ✅ |
| 11 | **Placa do caminhão** | `ADZ-8H72` | `mic_veiculos.placa` (papel = cavalo) ✅ |
| 12 | **Marca e número** | `SCANIA - 00521156726` / `RANDON - 00735827206` / `...` — **vários veículos concatenados** | `mic_veiculos.marca` ✅ · 🔴 **LACUNA:** o número (chassi/renavam) não está em `mic_veiculos` (só em `veiculos.renavam`) |
| 13 | Capacidade de tração (t) | `40 TON` | `mic.capacidade` ✅ |
| 14 | **Ano** | `1987 - 2000 - -` — anos concatenados **na mesma ordem do campo 12** | `mic_veiculos.ano` ✅ |
| 15 | Semi-reboque / Reboque + **Placa** | `X Semi-reboque`, `Placa: MAT-1973` | `mic_veiculos.papel` + `.placa` ✅ |
| 16–22 | **CAMINHÃO SUBSTITUTO** (espelho de 9–15) | vazio neste MIC | `mic_veiculos.papel = substituto` ✅ |
| 23 | **N. do conhecimento / N. carta de porte** | **`BR630003897` — o nº do CRT** | `mic.crt_numero` / `mic.conhecimento` ⚠️ *(hoje só preenchido no finalize do CRT — ver achado no topo)* |
| 24 | Alfândega de destino | `PONTA PORÃ/MS/BRASIL` | `mic.alfandega_destino` ✅ |
| 25 | **Moeda** | `790 (R$)` | `public.moedas.codigo_num` ✅ |
| 26 | **Origem das mercadorias** | `BRASILEIRA` | `mic.origem_mercadoria` ✅ |
| 27 | **Valor FOT** | `54.487,01` — é **FOT** (*Free On Truck*), não FOB | `mic.valor` ✅ |
| 28 | **Frete** | `500,00` | `mic.frete` ✅ |
| 29 | **Seguro em US$** | vazio — o campo é **explicitamente em dólar**, ao contrário de todo o resto | `mic.seguro` ✅ ⚠️ documentar a moeda |
| 30 | Tipo de volumes | `VOLUMES` | `mic.tipo_volumes` ✅ |
| 31 | Quantidade de vol. | `910` | `mic.qtd_volumes` ✅ |
| 32 | **Peso bruto (Kg)** | `18.668,6500` — 4 casas | `mic.peso_bruto` ✅ |
| 33 | **Remetente** | `COMERCIAL EXPORTADORA COLORADO LTDA` / `PONTA PORÃ / MS / BRASIL` — **sem rua** | `mic.remetente` ✅ ⚠️ formato ≠ CRT |
| 34 | **Destinatário** | `CENTRO COMERCIAL CIMENTÃO S/A` / `PEDRO JUAN CABALLERO/PY/PARAGUAI` — **sem rua** | `mic.destinatario` ✅ ⚠️ formato ≠ CRT |
| 35 | **Consignatário** | idêntico ao 34 | `mic.consignatario` ✅ |
| 36 | **Documentos anexos** | `MOTORISTA` / `ROBINSON GONZALEZ PINAZO` / `RG 3883086 CPF:` / `NF Nº 16809 A 16810` / `DUE: 26BR000351417-8` / `FAT. COM: 18/2026` | `mic_motoristas` + notas + `mic.registro_exportacao`/DUE + `mic.fatura_comercial` ✅ · 🔴 **LACUNA:** o legado imprime **RG** do motorista; `motoristas` só tem `cpf` e `cnh` |
| 37 | **Número de lacres** | `*********************` — **asteriscos quando não há lacre** | 🔴 **LACUNA** (sem coluna) |
| 38 | Marcas e números dos volumes, descrição | `910 VOLUMES CONFORME DESCRITO NAS NFS: 16809 A 16810, EM ANEXO.` | `mic.marca_volumes` ✅ |
| 39 | Assinatura e carimbo do transportador | `02 mar 2026` + `COLORADO TRANSPORTES LTDA` | `mic.data` + transportadora ✅ |
| 40 | N. DTA rota e prazo de transporte | vazio (preenchido pela aduana) | `mic.rota_id` ✅ |
| 41 | Assinatura e carimbo da **Alfândega de partida** | vazio (carimbo físico) | — |

### Verso do MIC
Três blocos de **trânsito aduaneiro**, texto fixo bilíngue: `País de partida` (1 quadro),
`País de Trânsito` (2 quadros). Cada um tem `Rota e prazo de transporte`, `Observações`, área de
`Assinatura e carimbo da Alfândega de saída` e `Data`. **Tudo em branco na emissão** — é espaço para
a aduana carimbar ao longo do percurso. Deve ser impresso mesmo assim.

---

## Lacunas consolidadas (o que falta no schema para imprimir 100%)

| Doc | Campo | O que falta | Peso |
|---|---|---|---|
| MIC | 37 | número de lacres | baixo (legado imprime asteriscos) |
| MIC | 12 | chassi/nº do veículo em `mic_veiculos` | médio (existe em `veiculos.renavam`, falta o snapshot) |
| MIC | 36 | **RG do motorista** | médio (documento de identidade que a aduana confere) |
| CRT | 17 | distinguir gasto do remetente × do destinatário | médio |
| CRT | 20/21/22 | frete externo, reembolso, instruções de alfândega | baixo (vazios no legado) |
| ambos | 16/25 | usar `moedas.codigo_num` (`790 (R$)`) em vez de `BRL` | **alto** — é o que a aduana lê |

> **Nota de fidelidade (mesma regra da NF-e):** os blocos `remetente`/`destinatario`/`consignatario`
> são colunas **de texto** em `mic` e `crt` — ou seja, **snapshot do que foi impresso**. Isso é
> deliberado e segue a exceção fiscal do CLAUDE.md: documento emitido não se normaliza via JOIN
> depois. Ao **criar** o documento monta-se do cadastro; a partir dali o texto é o que vale.
