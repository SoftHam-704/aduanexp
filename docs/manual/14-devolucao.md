# 14. Devolução de Compra

## Para que serve
Quando você precisa **devolver mercadoria ao fornecedor** que vendeu para a empresa (avaria, erro de pedido, acerto comercial), é preciso emitir uma **NF-e de devolução**. Esta tela monta essa nota **a partir do XML da nota que o fornecedor mandou**, espelha os impostos dela, deixa você conferir o DANFE e só então transmite à SEFAZ.

## Objetivo
Emitir a NF-e de devolução **certa de primeira**: sem devolver mais do que foi comprado, com o CFOP de devolução à vista, com a composição do total conferível na tela e com o DANFE para o fornecedor conferir antes da coleta.

## Como acessar
- Menu lateral **Exportação › Devolução** (rota `/exportacao/devolucao`).
- Título da página: **Devolução de Compra**. Subtítulo: *NF-e ao fornecedor · espelha os impostos da nota de origem*.
- Botão **Nova Devolução** no canto superior direito.

> A devolução **não parte do estoque**: parte do **arquivo XML** da nota de compra. Por isso funciona mesmo para nota que nunca deu entrada no sistema.

## Antes de começar
- Tenha o **XML da NF-e** que o fornecedor emitiu para a empresa (a nota a devolver).
- O **CNPJ do emitente** e o **certificado A1** precisam estar configurados (Configurações). Sem isso a tela de conferência do DANFE e a emissão mostram uma lista do que falta.
- Se o **Ambiente de emissão** da empresa estiver em produção, a emissão só segue se a empresa estiver **liberada para produção**. Se não estiver, a tela avisa *"Emissão em PRODUÇÃO não liberada para esta empresa."* A liberação não é feita nesta tela — fale com a SoftHam.

## Passo a passo — o caminho em três tempos
O fluxo foi desenhado para você **não decidir com pressa**: subir o XML e escolher itens → **salvar rascunho** → **conferir o DANFE** → emitir.

1. Clique em **Nova Devolução**.
2. Em **XML da nota a devolver (NF-e recebida do fornecedor)**, escolha o arquivo `.xml`. A tela lê o arquivo (*"Lendo o XML…"*) e mostra a nota de origem. **Nada é gravado ainda.**
3. Confira o cabeçalho **Nota de origem**: Fornecedor, NF-e (número/série e data), Operação (**Interna** ou **Interestadual**), Total, **ST retida** e IPI.
4. Em **Itens a devolver**, marque os itens (todos vêm marcados; há **Marcar todos** e **Desmarcar**). Para cada item:
   - **CFOP orig.** — o CFOP da nota do fornecedor.
   - **CFOP dev.** — o CFOP de devolução, **sugerido** pelo sistema e **editável**.
   - **Comprado** — a quantidade da nota de origem (a tela **nunca deixa devolver acima disso**).
   - **ST retida** — aparece em destaque (selo **ST**) nos itens que tiveram ICMS-ST.
   - **Devolver** — a quantidade que volta.
5. Para devolver o **mesmo percentual de todos os itens**, use o campo **(%) a devolver** (aplica a todos; o padrão é 100).
6. Preencha **Transporte e volumes** (ver abaixo) e, se quiser, **Observações para o fornecedor**.
7. Confira a **Composição da NF-e de devolução** no rodapé.
8. Clique em **Salvar rascunho** (grava e volta à lista) **ou** **Conferir DANFE** (grava e abre a prévia).
9. Na prévia, confira o documento. Se estiver certo, feche e clique em **Emitir** (no editor) ou no ícone de envio na lista. A tela pede confirmação (*"É fato fiscal — depois só se desfaz por cancelamento, que tem prazo."*).

### CFOP de devolução
- O sistema sugere o CFOP pelo **CFOP de origem** e pela UF: o primeiro dígito é **5** (mesma UF) ou **6** (outra UF).
- Mapa que o código conhece (miolo do CFOP): 101/102/103/104 → 202; 401/402/403/404 → 411 (com ST); 910 → 911 e 911 → 910; 116/117 → 201; 501/504/505 → 503.
- Se **não houver mapa** para o CFOP de origem, o campo **CFOP DEV.** fica vazio e vermelho, e aparece o aviso *"o sistema não escolhe por você quando não tem mapa para a origem"*. Você **digita o CFOP**. Enquanto algum item marcado estiver sem CFOP, os botões **Conferir DANFE**, **Salvar rascunho** e **Emitir** ficam desabilitados.
- ⚠️ O código registra que a regra de ST/CFOP documentada é a de **SP** e que **outros estados podem divergir** — por isso o CFOP é sempre editável. A palavra final é sua (ou do contador).

### Transporte e volumes
Bloco **Transporte e volumes** — *"o que efetivamente volta — não é o que veio na nota de origem"*.
- **Frete por conta de**: padrão **1 — Destinatário** (normal na coleta reversa). Também há 0 Remetente, 2 Terceiros, 3 e 4 (transporte próprio) e **9 — Sem transporte**.
- **Qtd. de volumes (caixas)**, **Espécie**, **Marca**, **Peso bruto (kg)**, **Peso líquido (kg)**. Espécie e marca vêm sugeridas da nota de origem; **quantidade e pesos vêm vazios de propósito** — são o que você contou e pesou, não o que o fornecedor mandou.
- ⚠️ Sem **quantidade de volumes** e **peso bruto**, a tela mostra um aviso amarelo: a nota sai incompleta, e o fornecedor pode pedir carta de correção.
- **Transportadora e veículo** (some se o frete for **9**): **Nome / razão social**, **CNPJ / CPF**, **Inscrição estadual**, **Endereço**, **Município**, **UF**, **Placa do veículo**, **UF da placa**, **Código ANTT (RNTRC)**. Vêm sugeridos da transportadora da nota de origem; edite se quem vai buscar for outra. Esses dados saem na faixa **TRANSPORTADOR** do DANFE.
- 💡 O **Código ANTT (RNTRC)** é gravado, mas o código registra que o emissor (ACBr) não aceita esse campo no veículo — então ele **não vai na nota**.

### Observações
O campo **Observações para o fornecedor** sai em **INFORMAÇÕES COMPLEMENTARES** do DANFE (o campo que o fornecedor lê). A referência à nota de origem o sistema escreve sozinho (ex.: *"Devolucao total/parcial referente a NF-e…"*).

## O que a tela mostra
### Lista de devoluções
Colunas: **Nº NF-e**, **Data**, **Fornecedor (destinatário)**, **Nota devolvida** (chave da nota de origem), **Itens**, **Total**, **Situação**.

| Situação | Significa |
|---|---|
| **RASCUNHO** | Gravada, ainda não transmitida |
| **PROCESSANDO** | Enviada; aguardando retorno da SEFAZ |
| **AUTORIZADA** | NF-e autorizada |
| **REJEITADA** | A SEFAZ recusou (o motivo aparece na hora da emissão) |

Ícones por linha: **Conferir DANFE** (sempre), e — enquanto **não** autorizada — **Editar rascunho**, **Emitir NF-e** e **Descartar rascunho**.

### Composição da NF-e de devolução
O rodapé mostra exatamente o que será validado: **Mercadoria (vProd) + ST retida (vOutro) + IPI devolvido = Total da nota (vNF)**, e quantos itens (ex.: *3 de 5 itens*). Em **devolução total**, a tela confirma **"✓ bate com o total da origem"** ou avisa **"⚠ devolução total, mas difere da origem em R$ …"**.

> ⚠️ O texto de apoio dessa tela ainda diz que a ST entra em "outras despesas". O código de emissão foi **corrigido em 31/08/2026**: a ST vai **nos campos de ST** do ICMS (com o CST da origem), e o total não muda. O rodapé da tela não foi atualizado — vale o que está no DANFE.

### Avisos de conferência (em vermelho/amarelo)
- **NF-e destinada a outro CNPJ** — *"Não se devolve mercadoria que não se comprou — confira o arquivo."*
- **Já existe devolução gravada para esta nota** — emitir de novo criaria uma segunda devolução da mesma mercadoria.
- **A soma dos itens não bate com os totais do XML** — *"Emitir assim produziria devolução com imposto errado."*
- **Itens sem CFOP de devolução** (ver acima).

Esses avisos são **alertas**: no código lido, só a falta de CFOP trava os botões. Os demais pedem a sua atenção — não emita sem entender o aviso.

### Conferir DANFE (prévia)
Abre uma janela com o DANFE montado **do mesmo conteúdo que será transmitido** (nada é recalculado à parte). Mostra:
- **DANFE · Devolução nº …** e a faixa **PRÉVIA — ainda não transmitida** (enquanto não emitida) e **HOMOLOGAÇÃO** (quando o ambiente é de testes).
- A prévia **não consome número da série**: mostra o número projetado.
- Botões **Exportar PDF**, **Imprimir** e **Fechar**.
- Depois de **autorizada**, aparece o seletor **modelo: AduanExp / ACBr**. *AduanExp* é a folha da casa (fonte maior, as duas unidades quando existem); *ACBr* é o DANFE padrão do emissor, gerado do XML autorizado. A escolha fica **lembrada neste navegador**. Antes de autorizar só existe o modelo AduanExp (de propósito: o outro ainda não existe).
- Se faltar algo (CNPJ, certificado, liberação de produção, itens), a janela mostra **"Não dá para montar a prévia ainda:"** com a lista.

## A regra que faz o resultado acontecer
- **Série própria.** A NF-e de devolução sai na **série 2**, com contador próprio (documento `NFE_SAIDA_LOCAL`), separada da exportação. O motivo, registrado no código: na série 1 do cliente convivem notas do sistema antigo, e a SEFAZ identifica a nota por CNPJ + modelo + **série** + número (rejeição 539 na primeira emissão real).
- **Número pulado (204/539).** Se a SEFAZ responder que o número já existe, o sistema **tenta o próximo, até 5 vezes**, e informa quais números estavam queimados. Se as 5 falharem, a mensagem orienta ajustar **"Próximo nº a emitir"** do documento `NFE_SAIDA_LOCAL` em **Configurações › NF-e**. Qualquer outra rejeição é de **conteúdo** e **não** é repetida com outro número.
- **Falha antes de chegar à SEFAZ** (ex.: a ACBr recusa o JSON): o número é **devolvido à série** e a tela mostra a falha — nada foi transmitido.
- **Referência à nota de origem item a item.** Cada item da devolução aponta para o **número do item na nota de origem** (`DFeReferenciado`, NT 2025.002). Em devolução parcial a posição na nova nota e o item de origem são diferentes — o sistema usa o da origem. A referência **no cabeçalho** (NFref) **não é enviada**: com a referência por item, mandar as duas dá a rejeição 1010.
- **IPI devolvido.** Entra em grupo próprio e **compõe o total** (a SEFAZ confere `vNF = vProd + ST + vOutro + IPI devolvido`; rejeição 610). Em devolução total o `vNF` bate com o da origem.
- **Pagamento.** Sem fluxo financeiro (pagamento "sem pagamento", valor 0).
- **Emitente Simples × normal.** Se a nota de origem for de fornecedor do **Simples** (CSOSN) e a empresa emissora for regime normal, o código **converte** para CST: CSOSN 500 → CST 60; os demais → CST 90 destacando o crédito do Simples que a empresa aproveitou na entrada (art. 23 da LC 123/2006), e escreve isso no texto fiscal da nota.
- **IBS/CBS (reforma tributária).** Em regra o grupo é **espelhado da origem**. Exceção documentada no código: quando o **CFOP da devolução termina em 503** ("fim específico de exportação"), a devolução **não herda** o código de imunidade de exportação da origem (isso gerou a rejeição 1026) e usa um par **CST/cClassTrib** configurável — padrão **410 / 410999**. ⚠️ O próprio código diz que **não há fonte oficial 100% explícita** para esse par; por isso é configurável. **Não há campo na tela** para alterá-lo — mudança é feita pela SoftHam.
- **Homologação.** Em ambiente de testes o primeiro item sai com o texto padrão de homologação exigido pela SEFAZ.

## Erros comuns e o que fazer
| O que aparece | O que fazer |
|---|---|
| *Esta NF-e foi destinada ao CNPJ …, que não é o desta empresa* | Você subiu o XML errado. Confira o arquivo. |
| *Já existe devolução gravada para esta nota* | Abra a lista e veja a devolução existente antes de criar outra. |
| *A soma dos itens não bate com os totais do XML* | O XML pode estar adulterado ou incompleto. Peça outro ao fornecedor. |
| Campo **CFOP DEV.** vermelho / botões apagados | Sem mapa para o CFOP de origem. Digite o CFOP de devolução. |
| *Item N: devolvendo X de Y comprados* | Quantidade acima da nota de origem. Reduza. |
| *Este rascunho está sem o XML da nota de origem…* | Rascunho antigo sem XML: crie a devolução de novo a partir do arquivo. |
| *Rejeitada (cStat …)* | Leia o motivo. Corrija e use **Emitir** de novo pelo rascunho (a nota rejeitada continua na lista e aceita nova tentativa). |
| *Já existe emissão em andamento ou autorizada para esta devolução.* | Aguarde; PROCESSANDO e AUTORIZADA não permitem nova emissão. |
| *Devolução com NF-e autorizada não pode ser excluída. Cancele a nota antes.* | Só rascunho (ou rejeitada) pode ser descartado. Para desfazer a autorizada, é cancelamento fiscal — com prazo. |
| *Faltando: …* ao emitir | CNPJ, certificado, liberação de produção ou itens ausentes. Resolva em Configurações. |

⚠️ **Editar rascunho = regravar.** Ao salvar de novo, o sistema apaga o rascunho anterior e cria outro (documento curto, uma nota de origem). Não é problema, mas o registro novo substitui o antigo.

⚠️ **Emitir é fato fiscal.** Em ambiente de produção a nota é real. Confira o DANFE antes.

---

**Nível de evidência: `E2`** — confirmado no código-fonte (`DevolucaoPage.tsx`, `DanfeDevolucaoModal.tsx`, `devolucao.controller.ts`, `devolucao-emissao.ts`, `devolucao-payload.ts`); ainda não dirigido na tela ao vivo neste capítulo.

---

⬅️ Anterior: [MDF-e](13-mdfe.md)  ·  ➡️ Próximo: [Factura Proforma](15-proforma.md)
