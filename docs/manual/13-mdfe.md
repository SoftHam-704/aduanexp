# 13. MDF-e — Manifesto Eletrônico de Documentos Fiscais

## Para que serve
O **MDF-e** (modelo 58) é o documento que a SEFAZ exige para o **trecho brasileiro** do transporte: ele junta, num só manifesto, as NF-e de exportação que estão no caminhão, com veículo, condutor e percurso. O trecho internacional continua sendo coberto pelo MIC e pelo CRT; o MDF-e cobre só o lado de cá da fronteira.

> **O ponto que mais dá problema no MDF-e é o encerramento.** Manifesto autorizado e **não encerrado** fica pendente na SEFAZ e **pode impedir o próximo**. Todo MDF-e autorizado precisa ser **encerrado** ao fim da viagem.

## Objetivo
Criar o manifesto a partir das NF-e de exportação autorizadas, conferir, transmitir à SEFAZ, acompanhar e **encerrar** — e tratar o que acontece no meio da viagem (motorista que trocou, NF-e a mais, caminhão que quebrou).

## Como acessar
Menu **Fiscal › MDF-e** (rota `/fiscal/mdfe`).

Hero da página: **“MDF-e · Manifesto Eletrônico de Documentos Fiscais”** · *Modelo 58 · trecho brasileiro do transporte · manifesta as NF-es de exportação autorizadas*. Botão no canto: **Novo MDF-e**.

`[print: lista de MDF-e com a faixa amarela de pendência de encerramento]`

## Antes de começar

| Item | Onde se resolve |
|---|---|
| **NF-e de exportação autorizada** e ainda não manifestada em outro MDF-e | Processos › Emitir NF-e |
| **Dados do emitente** com CNPJ, razão social, UF e **município com código IBGE** | Configurações › Dados gerais |
| **Veículo** cadastrado, com **proprietário** (e RNTRC, se for de terceiro) | Cadastros › Veículos |
| **Motorista** com **CPF válido** | Cadastros › Motoristas |
| **Numeração do MDF-e** (série e próximo número) | Configurações (sequência fiscal) |
| **E-mail (SMTP)**, se for enviar por e-mail | Configurações › E-mail |

## A lista de MDF-e
Colunas: **Série/Nº · Emissão · Situação · Emitente · Placa · Percurso · Docs · Peso (kg) · Valor.** Todas ordenáveis pelo cabeçalho.

**Situações:** Rascunho · Processando · Autorizado · Rejeitado · Cancelado · **Encerrado** (é o estado final desejado, não um “cancelado leve”).

**Faixa amarela de aviso:** se existir MDF-e autorizado e não encerrado, a página mostra *“N manifesto(s) autorizado(s) e não encerrado(s). MDF-e sem encerramento fica pendente na SEFAZ e pode impedir o próximo — encerre ao fim de cada viagem.”*

### Ações no fim de cada linha (por situação)
| Situação | Ícones disponíveis |
|---|---|
| **Rascunho** | Editar · Transmitir à SEFAZ · Excluir |
| **Rejeitado** | Editar · Transmitir à SEFAZ (para tentar de novo) |
| **Processando** | Consultar situação na SEFAZ |
| **Autorizado** | Consultar · **Incluir condutor** · **Incluir documento** · **Trocar veículo** · **Encerrar a viagem** · **Cancelar o manifesto** · DAMDFE (PDF) · Baixar o XML · Enviar por e-mail |
| **Encerrado** | DAMDFE (PDF) · Baixar o XML · Enviar por e-mail |
| **Cancelado** | DAMDFE (PDF) · Baixar o XML |

## Passo a passo: criar o MDF-e
1. Clique em **Novo MDF-e**. O formulário abre já com **Série** e **Número** vindos da sequência fiscal do MDF-e (o número só pode ser alterado na criação — útil para retomar a numeração de outro sistema).
2. Preencha o cabeçalho:
   - **Tipo de emitente:** use **“Carga própria — manifesta NF-es”** para o caso da exportação. A outra opção, “Prestador de serviço — manifesta CT-es”, exige **RNTRC** e leva CT-e, não NF-e (a tela avisa).
   - **UF início** e **UF fim** do percurso;
   - **Município de carregamento** (obrigatório para transmitir);
   - **Veículo de tração**, **Transportadora**, **Produto predominante**, **RNTRC (se prestador)**, **Unidade do peso** (KG ou TON) e **Observações**.
3. Em **Condutores**, clique em **Adicionar** e escolha o motorista **“Do cadastro”** — nome e CPF vêm sozinhos. O MDF-e exige **CPF válido de 11 dígitos**; motorista estrangeiro sem CPF **não pode** conduzir o trecho brasileiro manifestado.
4. Em **NF-es de exportação a manifestar**, **marque** as notas. Só aparecem notas **autorizadas** e ainda não manifestadas em outro MDF-e. **Peso total** e **Valor da carga** são **somados das notas** — não se digitam.
5. Opcional: o botão **Preencher das NF-es** traz do processo das notas escolhidas o veículo, a transportadora, o RNTRC, o produto predominante e o condutor. **Ele só preenche o que está vazio** — nunca sobrescreve o que você digitou. Se as notas divergem entre si, a tela avisa em vez de preencher.
6. Clique em **Salvar**. É preciso ter ao menos uma NF-e marcada e as UFs de início e fim.

## Antes de transmitir: a pré-checagem
Ao clicar em **Transmitir à SEFAZ**, o sistema primeiro faz uma **pré-checagem sem transmitir** (não gasta número nem crédito). Se faltar algo, mostra *“Faltam N item(ns) antes de transmitir: …”* com a lista. Entre as regras que o código confere:

- dados do emitente: CNPJ de 14 dígitos, razão social, UF e **código IBGE do município** (sem ele, a SEFAZ rejeita);
- **município de carregamento**, UFs de início e fim e **produto predominante**;
- **veículo de tração** e dono do veículo: veículo de **terceiro** exige o **RNTRC do proprietário**, e o proprietário só pode ter **CPF (11) ou CNPJ (14)** — veículo com dono estrangeiro **não** pode ser manifestado no trecho brasileiro;
- ao menos **um condutor**, cada um com **nome** e **CPF com dígito verificador válido**;
- **valor** e **peso** da carga maiores que zero;
- ao menos **um documento**, cada um com **chave de 44 dígitos** e **dígito verificador válido**;
- emitente “Prestador de serviço” exige **RNTRC** e **não** aceita NF-e; “Carga própria” não aceita CT-e.

## Transmitir
1. Corrija as pendências, se houver.
2. Clique no ícone **Transmitir à SEFAZ** e confirme *“Transmitir o MDF-e série/número à SEFAZ?”*.
3. O manifesto passa a **Processando** e depois **Autorizado** (ou **Rejeitado**, com o motivo na faixa de mensagem). Se a resposta demorar, use **Consultar**.
4. **MDF-e Rejeitado** pode ser **editado e transmitido de novo**: a chave da tentativa anterior é descartada.
5. MDF-e já autorizado **não** é retransmitido (o sistema recusa e manda usar **Consultar**).

> O ambiente (homologação ou produção) do MDF-e **segue o ambiente configurado do emitente**. Confira antes de transmitir.

## Consultar
O ícone **Consultar situação na SEFAZ** (Processando ou Autorizado) sincroniza o status com a SEFAZ. Só serve para MDF-e já transmitido.

## Encerrar a viagem (obrigatório)
1. Na linha do MDF-e **Autorizado**, clique no ícone da bandeira, **Encerrar a viagem**.
2. A janela **“Encerrar MDF-e série/número”** pede **UF** (já vem a de fim do percurso) e **Município** — **onde a viagem terminou**. O botão **Encerrar viagem** só liga com o município escolhido.
3. O manifesto passa a **Encerrado**.

> ⚠️ **Não deixe MDF-e autorizado sem encerrar.** Fica pendente na SEFAZ e pode impedir o próximo. A faixa amarela da lista existe para lembrar disso.

## Cancelar
Só MDF-e **Autorizado** pode ser cancelado. Clique em **Cancelar o manifesto** e digite a **justificativa — mínimo de 15 caracteres** (exigência da SEFAZ). Cancelado é cancelado: para continuar, emita outro.

## No meio da viagem: eventos sobre o manifesto autorizado

> **Aviso de franqueza:** estes três recursos — incluir condutor, incluir documento e trocar veículo — foram **publicados em 26/11/2026** e **ainda não têm uso real registrado**. Foram conferidos no código, não numa viagem de verdade. Na primeira vez que usar, acompanhe de perto e anote o que ver.

Todos valem **somente para MDF-e Autorizado**.

### Incluir condutor
Use quando o **motorista trocou durante a viagem**. Ícone **Incluir condutor**, janela **“Incluir condutor”**: escolha o **Motorista** na lista e clique em **Enviar à SEFAZ**.
- O **CPF** do motorista é validado (com dígito verificador) antes de enviar; se estiver errado, corrija em Cadastros › Motoristas.
- Condutor que **já consta** no manifesto é recusado.
- O evento fica registrado no manifesto, **sem emitir outro MDF-e**.

### Incluir documento
Use quando o caminhão **pegou mais carga** (uma NF-e a mais). Ícone **Incluir documento**, janela **“Incluir documento”**: cole a **chave de acesso de 44 dígitos** de cada NF-e (uma por linha; a janela conta quantas chaves leu) e clique em **Enviar à SEFAZ**.
- Cada chave é validada (44 dígitos **e dígito verificador**) antes de enviar.
- O **município de carregamento do próprio manifesto** é usado no evento; se o manifesto não tiver município de carregamento, o sistema **não consegue** incluir.
- Chave que **já consta** no manifesto, ou que está em **outro MDF-e ativo**, é recusada.

### Trocar veículo
Use quando o **caminhão quebrou** e outro assume a carga.

> **A SEFAZ não tem evento de troca de veículo.** O caminho correto é **encerrar o manifesto atual e abrir outro com o veículo novo**. O sistema faz os dois passos, guiado.

1. Ícone **Trocar veículo**, janela **“Trocar veículo”**.
2. Escolha o **Veículo que assume a carga** (a lista não mostra o veículo atual) e a **UF onde parou** e o **Município onde parou**.
3. Clique em **Encerrar e abrir rascunho**.
4. O sistema monta o **RASCUNHO novo** — com a mesma carga, condutores e documentos e **só o veículo trocado**, já com o próximo número da sequência — e **encerra** o manifesto atual (no município em que o caminhão parou). Se o encerramento for recusado, o rascunho novo é **descartado** e nada fica pela metade. A mensagem confirma: *“MDF-e X/Y encerrado. Rascunho Z/W criado com o veículo … — confira e transmita.”*
5. **Você confere o rascunho e transmite** (como qualquer MDF-e). O sistema **não transmite sozinho**.

> ⚠️ **O encerramento do manifesto atual é irreversível**, e acontece no passo 4 — antes de você ver o rascunho. Se o veículo ou o município estiverem errados, o manifesto antigo já foi encerrado. Confira antes de clicar.

## DAMDFE, XML e e-mail
Disponíveis para MDF-e **Autorizado** e **Encerrado** (o **Cancelado** também tem PDF e XML, mas não envio por e-mail). Só existem depois de transmitido.

- **Imprimir o DAMDFE:** ícone **DAMDFE (PDF)** — abre o PDF numa nova aba, de onde se imprime.
- **Baixar o XML:** ícone **Baixar o XML** — baixa o arquivo `mdfe-<número>.xml` (usa a cópia guardada no sistema quando existe).
- **Enviar por e-mail:** ícone **Enviar por e-mail (PDF + XML)**, janela **“Enviar MDF-e série/número por e-mail”**. Informe o **Destinatário** (um e-mail válido) e, se quiser, a **Mensagem**; sem mensagem, vai um texto padrão com percurso, placa e chave. Anexa o **DAMDFE (PDF)** e o **XML** e usa o **SMTP de Configurações › E-mail**. Sem SMTP configurado o envio é recusado, com a instrução de configurar. O envio, com sucesso ou erro, fica no histórico de e-mails.

## Armadilhas
- **Esquecer de encerrar** — a mais comum e a mais cara (veja acima).
- **CPF do motorista inválido ou ausente** — a pré-checagem barra; corrija no cadastro do motorista.
- **Veículo de dono estrangeiro** — não pode ser manifestado no trecho brasileiro (o grupo do proprietário só aceita CPF/CNPJ).
- **Município do emitente sem código IBGE** — corrija em Configurações › Dados gerais; sem isso a SEFAZ rejeita.
- **Chave com dígito verificador errado** (ao incluir documento) — confira a chave copiada.
- **Trocar veículo** — o encerramento do manifesto atual não tem volta.
- **"A SEFAZ ACEITOU o evento… NÃO repita a operação"** — o evento (encerrar, incluir condutor ou documento) **valeu na SEFAZ**, mas o sistema não conseguiu gravá-lo aqui depois de 3 tentativas (o banco ficou indisponível). **Não repita:** use **Consultar** para sincronizar a situação e avise o suporte. Na troca de veículo, o rascunho novo **fica mantido** nesse caso. Se a SEFAZ disser que o manifesto **já está encerrado**, o sistema confere e sincroniza sozinho.
- **Número duplicado** — se já existe MDF-e com a mesma série e número, a criação é recusada; ajuste a numeração nas configurações de transporte.
- **Editar manifesto já transmitido** — não dá: só Rascunho e Rejeitado são editáveis; para mudar algo no meio da viagem use os eventos acima, ou cancele e emita outro.

---

**Evidência:** `E2` — rótulos, regras e fluxos conferidos no código-fonte em 26/11/2026 (`MdfePage.tsx`, `mdfe.controller.ts`, `mdfe.validator.ts`, `mdfe.routes.ts`, `BarraLateral.tsx`). **Não** foi dirigido ao vivo; os eventos de **incluir condutor, incluir documento e trocar veículo** (publicados em 26/11/2026) **ainda não têm uso real registrado**. Ao dirigir no tenant demo, promova para `E3` apenas o que realmente vir acontecer.

⬅️ Anterior: [DU-E](12-due.md)  ·  ➡️ Próximo: [Devolução](14-devolucao.md)
