# 6. MIC e Enlastre

## O que é
O **MIC** (Manifesto Internacional de Cargas) é o documento oficial do transporte rodoviário no Mercosul. Cada MIC corresponde a **um caminhão** e agrupa as **NF-es de exportação (7501) já autorizadas** que vão nessa carga. É um formulário oficial: os campos são **numerados** e a aduana confere essa numeração — por isso o layout não muda.

Junto com o MIC vêm os **Enlastres**, documentos apresentados na **aduana paraguaia**.

## Como chegar
Menu **Exportação › MIC**.

## Passo a passo — criar um MIC
1. Clique em **Novo MIC**.
2. O número já vem preenchido (Cód. AANT + sequência, sempre com **11 caracteres** no total, ex.: `BR000003910`).
3. Preencha o cabeçalho: data, transportadora, veículo (cavalo/reboque/semi/substituto), motorista(s), moeda.
4. No painel **NF-es autorizadas · selecione a carga**, marque as notas que vão neste caminhão.
5. Clique em **Preencher dados das notas** — o sistema soma pesos, volumes e valores.
6. Confira os campos e clique em **Salvar MIC**.

⚠️ **Atenção:** em MIC novo aparecem **só as notas que ainda não estão em nenhum MIC**. Abrindo um MIC já gravado, a lista mostra **apenas as notas dele** — serve para conferir e remover, não para acrescentar.

`[print: formulário do MIC com painel de NF-es]`

## Campos que costumam gerar dúvida
- **Campo 2:** além do CNPJ, informa também a **Inscrição Estadual**.
- **Campo 10:** proprietário do veículo (se o veículo não tem CNPJ próprio, usa o da transportadora).
- **Campo 25:** moeda no formato **`790 (R$)`** — o **código ALADI** (790 = Real) e, entre parênteses, o símbolo. É esse número que a aduana lê, não a sigla `BRL`.

## A numeração do MIC

O número tem duas partes: o **Cód. AANT** da empresa (fixo, cadastrado em Configurações) e uma **sequência**. O número inteiro tem sempre **11 caracteres**, então a sequência ocupa o que sobra do prefixo AANT: um prefixo de 6 caracteres deixa **5 dígitos**; um de 5 caracteres deixa **6 dígitos**. Sem Cód. AANT cadastrado, a sequência usa 5 dígitos.

A sequência fica em **Configurações › Transporte**, no campo **Próximo nº do MIC**. Ao gravar um MIC, o contador **avança sozinho** — você só mexe nele para retomar uma numeração antiga.

⚠️ **O contador do MIC e o do CRT são independentes.** Um CRT engloba vários MICs, então as sequências nunca coincidem.

💡 Se aparecer *“Já existe MIC com o número informado”*, o contador está atrasado em relação aos MICs já gravados. Ajuste o **Próximo nº do MIC** em Configurações e grave de novo — o formulário não se perde.

## O limite de peso

O sistema avisa quando a carga passa do limite configurado (padrão **32.000 kg**, no campo **Limite de peso líquido (kg)** em Configurações). O limite é sobre o **peso líquido** e é **aviso, não trava** — quem pesou a carga decide.

> 💡 **Por que aqui e não na NF-e:** o limite é do **caminhão**, e o MIC é o documento do caminhão. A NF-e é documento de mercadoria.

## As 3 impressões do MIC
Na lista, cada MIC tem três botões de impressão:

| Botão | O que é | Quando usar |
|---|---|---|
| **Imprimir MIC** 🖨️ | O manifesto da carga (campos 1–41 + verso) | Documento oficial da viagem de ida |
| **Enlastre** | O retorno **numerado** — nº com prefixo **PY** | Entregar na aduana paraguaia |
| **Enlastre em branco** | O mesmo documento **sem número** | Quando a aduana preenche o número à mão |

💡 **"En lastre" quer dizer veículo VAZIO.** Os dois enlastres são o **mesmo papel** e falam da
**volta** do caminhão — a única diferença entre eles é o campo 4 (o número). Não existe enlastre
com carga.

O que muda do MIC normal para o enlastre:

- **Rota invertida** — sai do Paraguai e chega ao Brasil (campos 7, 8 e 24).
- **Partes invertidas** — na volta quem remete o veículo é o importador (campos 33, 34 e 35).
- **Campo 9 leva o MOTORISTA**, com nome e `RG … CPF: …` — não o dono do caminhão.
- **Vazios:** 10 (cadastro), 23 (conhecimento), 26 (origem), 27 a 32 (valores, volumes e peso),
  36 (documentos anexos) e 37 (lacres). Não há carga, então não há o que declarar.
- **Campo 25** sai só com o código da moeda (`790`), sem o símbolo.
- **Campo 38:** `EL VEICULO SE VA VAZIO (EN LASTRE)`.

⚠️ Se um enlastre sair com valor, peso ou volume preenchido, **o documento está errado** — avise,
não entregue.

`[print: enlastre numerado e enlastre em branco lado a lado]`

## O campo 36 — motorista e documentos
O campo 36 do MIC com carga tem **dois blocos separados por um traço**:

```
MOTORISTA
DERLIS ALFREDO GROESSINGER BENITEZ
RG 2.335.230   CPF:
────────────────────────────
NF Nº 17324 A 17329
DUE: 26BR00139184-0
FAT. COM: 57/2026
```

💡 **Motorista paraguaio não tem RG nem CPF — tem Cédula de Identidad.** Grave a cédula no campo
**RG / Cédula** do cadastro do motorista: ela ocupa a linha do RG e o CPF fica vazio, que é
exatamente o que a aduana espera ver.

💡 **A DU-E** sai do **processo**: o campo 36 usa primeiro o número da DU-E (ou a chave da DU-E) dos **processos das NF-es deste MIC** — o que a DU-E de produção grava sozinha. Só se nenhum processo tiver DU-E é que vale o campo **DU-E nº (digitado · sai no campo 36 do MIC)**, dentro do próprio formulário do MIC, onde você pode digitar o número à mão.

## Verso do MIC (página 2)
É **texto fixo** e sai sozinho na impressão, mas vale saber o que ele é, porque a fiscalização
carimba nele:

- **País de partida** — um quadro de Observações e um de certificação.
- **País de Trânsito** — **dois blocos**, cada um com Rota e prazo, Observações e **duas**
  certificações lado a lado.

⚠️ A certificação **repetida** nos blocos de trânsito **não é erro do formulário**: cada país de
trânsito carimba na **entrada** e na **saída**. São 6 quadros de assinatura ao todo. O verso é o
mesmo para o MIC com carga e para os dois enlastres.

## Situação do MIC no Portal Único
Na lista de MIC, o ícone de **globo** (“Situação no Portal Único”) consulta **agora** o MIC no Portal da Receita (módulo CCT) e abre uma janela com:

- a **situação** lá (por exemplo *Manifestado*, *Concluído*);
- o **RUT**, a data de emissão, o **CNPJ do transportador**, o **condutor** e as placas do **cavalo** e do **reboque/semi**.

Se algo no Portal for diferente deste MIC — **placa do cavalo** (vale também o **caminhão substituto**), **reboque/semi**, **documento do condutor titular** (comparado com o documento do MIC **e** com o CPF e a cédula/RG do cadastro do motorista) ou **CNPJ do transportador** — aparece um aviso âmbar com *“aqui X · no Portal Y”*. Diferença só de pontuação ou maiúscula (placa com hífen, CNPJ com pontos) não conta.

O que **não** deu para comparar (campo vazio neste MIC ou no Portal) aparece numa linha à parte — *“Não comparado: …”* — em vez de o sistema dizer que “tudo confere”. Por isso vale manter o cadastro do motorista com CPF e cédula.

> Quem registra o MIC no Portal é o **transportador**. Divergência não é erro do sistema: é sinal para conferir com ele qual está certo.

Se o Portal não encontrar o MIC (número + data de emissão), a janela diz isso — é normal enquanto o transportador ainda não registrou. A consulta **não grava nada** (nem aqui nem no Portal) e usa a mesma **chave de acesso de produção** cadastrada em Configurações › DU-E.

## Depois do MIC
Os MICs são agrupados num **CRT** (a Carta de Porte). Veja o capítulo [CRT](07-crt.md).

---

**Nível de evidência: `E3`** — dirigido ao vivo no tenant `softhamdev` em 01/08/2026: dois MICs gravados (`BR000000001` com 2 notas e `BR000000002` com 1 nota), ambos abaixo do limite de peso.

⚠️ **Ainda não dirigido:** as impressões (MIC, Enlastre e Enlastre em branco) permanecem em `E2` — descritas a partir do código e dos modelos oficiais, não vistas na tela. A especificação campo a campo está em `docs/IMPRESSAO_MIC_CRT.md`.

**Situação no Portal (26/11/2026):** `E2`/`E3` — a consulta ao CCT foi testada ao vivo com o perfil da exportadora (HTTP 200, MIC real "Concluído") e a comparação conferida contra esse resultado real (0 divergências); o botão na tela ainda não foi usado em operação.

---

⬅️ Anterior: [NF-e de Exportação](05-nfe-7501.md)  ·  ➡️ Próximo: [CRT](07-crt.md)
