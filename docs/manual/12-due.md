# 12. DU-E — Declaração Única de Exportação

## Para que serve
A NF-e 7501 prova que a exportadora **vendeu** para o exterior. A **DU-E** é o que diz à Receita Federal que aquela mercadoria **vai sair do país** — ela abre o despacho aduaneiro e, no fim, recebe a **averbação de embarque**, a prova de que a mercadoria saiu de verdade.

> Sem DU-E averbada, a exportação não se comprova. É a averbação que fecha o ciclo do fim específico, lá atrás, na compra sem ICMS.

## Objetivo
Montar a DU-E **a partir do CRT** — uma DU-E por CRT, com todas as NF-e de exportação dele — conferir os dados, **registrar no Portal Único Siscomex** (ou trazer de volta o número que o despachante registrou), acompanhar até a averbação e, se preciso, **retificar**.

## Como acessar
Menu **Exportação › DU-E** (rota `/exportacao/due`).

Hero da página: sobretítulo **“Exportação · Portal Único Siscomex”**, título **“DU-E · Declaração Única de Exportação”** e a frase *“Do CRT à averbação, com o andamento num lugar só. Uma DU-E por CRT, com todas as NF-e de exportação dele.”*

Botão no canto superior direito: **Nova DU-E**.

`[print: lista de DU-E com filtros, os 4 indicadores e a tabela]`

## Antes de começar (o que precisa estar pronto)

| Item | Onde se resolve |
|---|---|
| **NF-e 7501 autorizada** (e de **produção**, veja o aviso abaixo) | Processos › Emitir NF-e |
| **CRT** emitido com as NF-e dentro | Exportação › CRT |
| **Chave de acesso do Portal Único** (do responsável legal) | Configurações › DU-E |
| **URF/recinto de despacho e de embarque**, forma de exportação | Configurações › DU-E |
| **Registro habilitado** | Configurações › DU-E (só perfil master) |
| **Atributos por NCM** (quando a NCM exige) | Configurações › DU-E (veja a seção própria) |

> ⚠️ **A DU-E exige NF-e de produção, mesmo quando você registra em ambiente de validação.** A tela de Configurações diz isso: *“a DU-E exige NF-e de PRODUÇÃO … no ambiente de validação a DU-E também usa NF-e de produção (sem efeito jurídico)”*. NF-e de homologação não serve de base.

> ⚠️ **A DU-E só existe depois da NF-e.** Sem nota autorizada não há o que declarar. Se o CRT não aparece na lista da “Nova DU-E”, é quase sempre isso.

## A lista de DU-E

### Filtros
Botões em pílula com a contagem de cada grupo: **Todas · Rascunho · Aguardando averbação · Averbadas · Com problema**. DU-E cancelada conta junto do rascunho (“o que não anda”), não de “Com problema”.

Ao lado, o aviso: *“O Portal é consultado toda manhã às 06:30 · para ver agora, abra a DU-E e use Consultar”*.

### Os 4 indicadores do topo
**Contam só DU-E de PRODUÇÃO** — DU-E de validação é teste e não entra.

| Indicador | O que mostra |
|---|---|
| **Aguardando averbação** | quantas DU-E de produção estão andando e há quantos dias a mais antiga foi registrada |
| **Averbadas no mês** | as averbadas no mês corrente (“fecham o fim específico”) |
| **Valor registrado no mês** | soma das DU-E registradas no mês, na moeda de maior valor (avisa “+ N outra moeda” se houver mais de uma) |
| **CRTs sem DU-E** | CRTs com NF-e dos últimos 30 dias que ainda não têm DU-E aqui |

### Colunas
**CRT · NF-e · Processos · Importador · Nº DU-E · Alerta · Ambiente · Situação · Valor · Registro.** Todas ordenáveis pelo cabeçalho e com largura ajustável (padrão de todo grid do sistema). Clicar na linha abre a DU-E.

Em validação, o selo de Situação fica **neutro** (cinza): nada ali vale perante a Receita, não pode parecer que “anda”.

A coluna **Alerta** mostra o que o Portal sinalizou na última consulta: **Impedida** (impedida de embarque) e **Bloqueio** em vermelho, **Exigência** (exigência fiscal ativa) em âmbar; “—” quando não há nada. Ordenar por ela traz as mais graves para cima.

### Ações no fim de cada linha
- **✓ Informar DU-E registrada** — aparece só se a DU-E ainda **não tem número** e está em Rascunho, Rejeitada ou Erro. Veja a seção própria abaixo.
- **⤓ Baixar pacote de dados** — baixa uma planilha **CSV** (`DUE_CRT_<número>.csv`) com os dados na ordem das telas do Portal, para quem registra a DU-E. **Não transmite nada ao Siscomex.**
- **🗑 Excluir** — só exclui DU-E em **Rascunho, Rejeitada ou Erro e sem número**. DU-E que já chegou ao Portal é preservada; DU-E em “Situação indeterminada” não se exclui (tem fluxo próprio, mais abaixo).

## Passo a passo: criar a DU-E

1. Clique em **Nova DU-E**. Abre a janela **“Nova DU-E — escolha o CRT”**, com o texto *“Uma DU-E leva todas as NF-e 7501 autorizadas do CRT.”*
2. Cada linha é um CRT: número, quantidade de NF-e, valor, processos, importador e país. Os **mais recentes aparecem primeiro**.
3. **Marque** um ou vários CRTs (há “Marcar todos”). Para um só, o botão fica **Criar 1 DU-E**; para vários, **Criar N DU-Es**.
4. Criando **um**, a DU-E abre direto no assistente. Criando **vários**, o sistema cria em sequência e volta à lista — o próximo passo é percorrer os rascunhos.

**CRT que não pode ser marcado** (linha apagada, com o motivo em vermelho):
- *“NF-e de países diferentes — a DU-E aceita um único país de importador.”*
- *“NF-e em moedas diferentes — a DU-E tem uma só moeda.”*
- *“Falta o país de destino em algum processo.”*

**CRT que já tem DU-E** continua na lista, marcado **“Já tem DU-E · <situação>”**, e um clique em **abrir ›** leva à que existe. Se o CRT tem NF-e novas além das já declaradas, aparece o aviso de que a nova DU-E leva só as **NF-e restantes**.

**NF-e sem CRT** (por exemplo, transporte fluvial) aparecem uma a uma como “NF-e <número> · sem CRT”.

Se o servidor devolver avisos na criação (importadores diferentes, NF-e que ficou de fora…), eles aparecem na janela — leia antes de seguir.

## O assistente de 4 etapas

A DU-E em rascunho abre num **assistente**. A barra do topo mostra as quatro etapas (**01 Conferir a carga · 02 Valores e pesos · 03 Classificação · 04 Registrar**); cada pílula é clicável, dá para pular direto. No rodapé ficam **Voltar** e **Avançar** e, o tempo todo, a lista de **pendências de todas as etapas** como links — clique na pendência e a tela vai para a etapa certa.

No cabeçalho: **Voltar** (para a lista), **Ver XML**, **Salvar**. O título mostra “DU-E do CRT <número>” (ou “DU-E do processo <n>” quando não há CRT), a situação, o ambiente e a contagem de NF-e e processos.

> A tela é **conferência, não formulário**: o que está certo aparece como texto; **só o que falta vira campo, com fundo vermelho**.

### Etapa 1 · Conferir a carga
**Só leitura.** Faixa com CRT, processo(s), quantidade de NF-e, quantidade de itens, valor total e moeda; a lista das NF-e de exportação (número, processo e chave); e a tabela dos itens com **Seq, NCM, Descrição, Quantidade, Valor** e **Notas de remessa do produtor** já amarradas item a item. Quando a DU-E tem mais de uma NF-e, os itens vêm agrupados por nota e a numeração (Seq) é contínua na DU-E inteira.

Nada se digita aqui. Se algum dado estiver errado, o conserto é **no processo**, não na DU-E.

### Etapa 2 · Valores e pesos
Colunas: **Seq, Descrição, Valor no embarque (VMLE), Valor cond. venda (VMCV), Peso líquido (kg), R$/kg, Qtd. estatística.** Os valores já vêm da NF-e; o que está faltando (zero/vazio) aparece em vermelho para você preencher. Os campos numéricos aceitam só dígitos e se formatam sozinhos.

> A nota da tela explica: o **valor no embarque** é quanto a mercadoria vale ao cruzar a fronteira; o **valor da condição de venda** é o combinado com o importador (FCA, FOB…). Nascem iguais porque, na exportação indireta, o preço é o mesmo — só divergem quando há frete ou seguro embutidos na condição.

#### O peso líquido é o que mais falta
Ele só desce sozinho quando a unidade tributável da nota do fabricante é **KG**. Nos outros casos, o peso existe no processo (aba **Volumes**) — o mesmo que vai no MIC e que a aduana pesa.

Quando há item sem peso, aparece o aviso “**N de M itens sem peso líquido**” e o botão **“Usar o peso do processo”**:
- ele **só preenche o que está AUSENTE** — quem já tem peso informado não é alterado;
- **processo de um item só:** o peso todo do processo é daquele item (valor exato);
- **vários itens:** o que sobra do peso do processo é **rateado pelo valor** dos itens sem peso — isso é **estimativa**;
- se os itens que já têm peso já somam o peso do processo (ou mais), o sistema **recusa** e explica que não sobra peso para distribuir.

> ⚠️ Rateio é estimativa. Confira e ajuste antes de registrar. O botão **não** roda sozinho na criação, de propósito.

#### Cartão de conferência do peso
Acima da tabela há um cartão **só informativo**: **Soma dos itens**, **Peso dos processos** e **Diferença** (“✓ fecha” ou “sobram/faltam X kg”) e a **Média da DU-E** em R$/kg. Na coluna **R$/kg**, o item cujo valor por quilo passa de **3 vezes a média** da DU-E aparece com **▲** em âmbar — e o cartão avisa que “o fiscal pode estranhar”.

> **O sistema NÃO redistribui peso por conta própria.** O botão acima só preenche o que falta. **Remanejar peso entre itens** (por exemplo, para o R$/kg não destoar) é decisão e trabalho do **operador**, direto na coluna Peso líquido. O aviso ▲ é uma comparação com a média **desta** DU-E, não uma regra da Receita.

### Etapa 3 · Classificação
**Enquadramento.** Diz à Receita que tipo de exportação é esta. No seletor há três opções:

| Código | Descrição na tela |
|---|---|
| 80000 | Exportação definitiva comum |
| 81018 | Exportação com fim específico (trading / comercial exportadora) |
| 80100 | Exportação de mercadoria nacionalizada |

Escolha e clique em **“Aplicar aos N itens”** — quase sempre é o mesmo para todos. Item sem enquadramento fica com o campo vermelho.

**Resumo por NCM e licenças (LPCO).** Tabela somada por NCM com **Itens, Valor cond. venda (VMCV), Valor local embarque (VMLE), Peso líquido (kg)** e **LPCO**, mais a linha de **Total**. Se a NCM exige licença, digite o número no campo da NCM e clique em **Incluir** (ou Enter): **o LPCO vale para todos os itens daquela NCM.** Aceita **letras e números, de 1 a 11 caracteres**; dá para incluir mais de um e remover pelo **×**.

**Atributos avançados (ATT_\*).** O botão **“Mostrar atributos avançados (ATT_\*)”** abre um campo (formato JSON) por item. É **exceção**: os atributos já vêm preenchidos sozinhos a partir do padrão da empresa (próxima seção). O certo, se estiver errado, é corrigir **lá**, uma vez — não item a item.

### Etapa 4 · Registrar
Mostra o **ambiente em destaque**:
- **“Ambiente de VALIDAÇÃO — documento de teste”** (discreto): *“Nada aqui vale perante a Receita.”*
- **“⚠ Ambiente de PRODUÇÃO — documento oficial”** (vermelho): *“Esta DU-E vale perante a Receita. Depois de registrada, só se desfaz por retificação ou cancelamento no Portal.”*

Em seguida, o resumo: CRT, processo(s), NF-e, itens, valor total, peso líquido e enquadramento.

- Se algo falta, aparece **“Ainda não dá para registrar.”** com a lista de pendências e links **“ir para o passo N”**.
- Se tudo está conferido mas o registro está travado: **“Registro desabilitado.”** — ligue **Registro habilitado** em Configurações › DU-E (exige perfil master); em produção também é preciso a segunda chave no servidor.
- Com tudo certo: *“✓ Tudo conferido. Clique em Registrar no Portal abaixo.”*

O botão **Registrar no Portal** fica no rodapé. Passe o mouse nele quando estiver apagado: a tela diz o motivo.

> **Registrar é irreversível.** É transmissão a órgão de governo. Confira as etapas 2 e 3 antes.

`[print: etapa 4 com o resumo e o aviso de ambiente]`

### Ver XML
O botão **Ver XML** no cabeçalho mostra uma **prévia** do XML que seria transmitido. **Não transmite nada.** Serve para conferir ou para mostrar ao suporte.

## Depois de registrada

O assistente some e a tela vira **acompanhamento**. Formulário sobre documento já transmitido só confunde.

**Cartões do topo:** **Número da DU-E** (com o **RUC**, ou “RUC ainda não recebido”), **Canal** (verde = sem conferência; os demais = com conferência; antes da apresentação, “sai na apresentação”), **Valor**, **Peso líquido** e **Registrada** (data e hora).

**Caminho até a averbação** — cinco elos:

```
Registrada → Carga apresentada → Desembaraço → Embarque → Averbada
```

Cada elo concluído mostra o ✓ e a data; o elo atual mostra “aguardando”. Se a DU-E parou por problema (recusa, erro, interrupção) ou foi cancelada, o elo onde parou fica marcado com **!** e a situação.

A **situação** aparece com rótulo legível — por exemplo *Registrada*, *Carga apresentada*, *Em análise fiscal*, *Selecionada para fiscalização*, *Conferência concluída*, *Desembaraçada*, *Desembaraçada · LPCO*, *Averbada*, *Cancelada pelo exportador*, *Interrompida*. Se o Portal devolver uma situação que o sistema ainda não conhece, ela aparece com o nome do Portal, sem sinal de cor.

**Averbada** é o fim feliz (teal): comprova a saída do país. “Averbada com divergência” aparece em âmbar.

**Faixa de alerta:** se o Portal sinalizar *impedida de embarque*, *bloqueio* ou *exigência fiscal ativa*, aparece uma faixa vermelha acima do caminho, dizendo o quê. Confira no Portal Único — o AduanExp só avisa.

**Itens de uma DU-E registrada fora do AduanExp:** depois do primeiro **Consultar** (ou do **Procurar no Portal**), a tabela mostra os itens **como foram registrados no Portal** — pesos e valores declarados por quem registrou —, com o aviso *“Itens como registrados no Portal Único”*. Antes disso, a tela avisa que os itens ainda são o rascunho daqui.

**Datas:** as de **desembaraço** e **averbação** vêm das datas oficiais que o Portal devolve na consulta.

**Histórico** (coluna da direita): os eventos do Portal e do AduanExp, **o mais recente no topo**. Eventos gravados pelo próprio sistema ganham texto de gente — *“Retificação enviada ao Portal”*, *“Retificação recusada pelo Portal”*, *“Alterada no AduanExp — retificação ainda não enviada”*, entre outros.

### Consultar e a consulta automática
- **Consultar** (botão no cabeçalho de DU-E registrada) pergunta ao Portal **agora** e atualiza a situação, o RUC e os eventos.
- A tela informa que o Portal é consultado **toda manhã às 06:30**; para DU-E de teste ela diz *“Ambiente de teste — a Receita não acompanha esta DU-E”*. A consulta é feita por uma rotina **agendada no servidor** (`backend/scripts/consultar-dues.ts`), **só para DU-E de PRODUÇÃO**; se a atualização não vier sozinha, use **Consultar**.
- A DU-E **averbada** continua sendo consultada **uma vez por semana durante 30 dias** — uma exigência fiscal pode chegar depois da averbação.
- O Portal limita os acessos **por pessoa** (a dona da chave de acesso). Se a mesma pessoa responde por mais de uma empresa, a rotina divide o limite entre elas e, se o Portal bloquear essa pessoa, para em **todas** as empresas dela naquela manhã (insistir aumenta o bloqueio: 1 h → 6 h → 24 h).

> **Em ambiente de validação o número NÃO entra no processo.** O painel não conta o processo como exportado e o MIC não imprime a DU-E de teste no campo 36. O número fica visível na tela da DU-E. Só DU-E de **produção** é espelhada no processo.

## Registrar a DU-E direto no Portal: dados para copiar
Se a DU-E é digitada no Portal Único, e não registrada pelo AduanExp, não procure as chaves à mão. Em **Fiscal › NF-e**, selecione a nota autorizada e clique em **Dados para a DU-E**.

1. **Nota de exportação** — a chave da sua NF-e. Entra **só no começo** da DU-E.
2. **Notas fiscais referenciadas, em cada item** — a chave da nota do **fornecedor**, com o botão **Copiar**, o **Item na nota** e a **Quantidade**. O botão vira **Copiado ✓**, para você saber onde parou.

> ⚠️ Nunca use a chave da própria NF-e de exportação nas notas referenciadas. O Portal recusa todos os itens (erros `DUEX-ER0162` e `DUEX-ER0363`).

Se aparecer o quadro **“Confira antes de ir ao Portal”**, leia antes de digitar: ele aponta o item que o Portal deve recusar e o motivo. Na venda direta, a janela avisa que os itens não pedem nota do fornecedor.

## Informar uma DU-E registrada pelo despachante
Quando quem registrou foi o despachante (ou você, direto no Portal), use o ícone **✓ “Informar DU-E registrada”** na linha da lista. A janela tem dois caminhos.

### 1º — Procurar no Portal (automático)
Clique em **Procurar no Portal**. O sistema pergunta ao Portal Único pela chave da **NF-e** desta DU-E e, se achar a DU-E, confere se as NF-e de lá são **exatamente** as daqui. Só então traz para o sistema: número, RUC, situação, canal, eventos e itens como registrados. Usa o **ambiente configurado** em Configurações › DU-E (em produção, o número vai para o processo, o Hub e o MIC).

Quando **não** traz nada, a janela explica por quê:
- *não tem DU-E com esta NF-e* — se foi registrada há pouco, tente de novo em alguns minutos;
- *mais de uma DU-E com esta NF-e* (por exemplo, uma cancelada e a refeita) — confira no Portal qual é a válida e digite o número no caminho manual (o sistema **não** preenche, de propósito);
- *a DU-E está cancelada* — nada é trazido;
- *as NF-e não são as mesmas deste rascunho* — confira o rascunho (faltou ou sobrou nota); nada é preenchido.
- *o Portal respondeu num formato que o sistema ainda não reconhece* — nada é trazido; use o caminho manual. A resposta fica registrada para o suporte ajustar.

### 2º — Informar à mão
Abaixo, em **“Ou informe o número à mão”**:

- **Número da DU-E** (obrigatório; ex.: `26BR0000000000`, em maiúsculas, até 20 caracteres);
- **Data do registro (opcional)**;
- a caixa **“Registrada no Portal de PRODUÇÃO (não é treinamento/validação)”** — **desligada por padrão**. Só marcada o número vai para o Hub, o checklist e o campo 36 do MIC.

> ⚠️ Marque a caixa **somente** se foi no Portal de produção. Número de treinamento marcado como produção faz o painel mentir.

Uma DU-E informada desse jeito **não pode ser retificada pelo AduanExp** (veja abaixo).

## Retificar
Retificar corrige uma DU-E **já registrada pelo AduanExp**. O botão **Retificar** (âmbar, no cabeçalho) só aparece quando isso é possível.

**Quando NÃO dá:**
- DU-E sem número ou sem RUC (use **Consultar** primeiro);
- DU-E **registrada fora do AduanExp** (despachante/Portal): o sistema não tem a versão enviada e **sobrescreveria** o que o despachante declarou — retifique no próprio Portal;
- DU-E cancelada;
- DU-E em Rascunho, Rejeitada, Erro, Enviando ao Portal, Situação indeterminada ou “Registrada · sincronizar”.

**Como funciona:**
1. Clique em **Retificar**. A DU-E **volta ao assistente**, editável, em uma faixa âmbar de “Retificação da DU-E <número>”.
2. Altere o que precisa nas etapas 2 e 3.
3. A **etapa 4 vira “Enviar retificação”**. Escreva o **motivo**, de **20 a 1000 caracteres**, dizendo **o que mudou e por quê** — o Portal recusa motivo genérico (“ajuste”, “correção”). Há contador de caracteres.
4. Clique em **Enviar retificação**. O Portal recebe a DU-E inteira de novo, com as correções e o motivo.

**Saiba antes de enviar** (aviso da própria tela):
- a **quantidade estatística não pode aumentar** numa DU-E com nota fiscal — só diminuir;
- enquanto a carga está **“apresentada para despacho”**, o Portal **recusa** a retificação — espere a próxima situação;
- depois da apresentação da carga, a retificação **pode cair em análise da Receita** — a situação aparece no acompanhamento;
- cada envio, com o motivo e quem enviou, fica no **Histórico**;
- **cancelar** uma DU-E **não é retificação**: o cancelamento é pedido **no próprio Portal Único**. O AduanExp não tem botão de cancelar DU-E.

Se você **salvou** alterações mas não enviou, a tela avisa em faixa âmbar: *“Há alterações salvas que ainda NÃO foram enviadas ao Portal”*, com o link **Continuar a retificação**. **Sair da retificação** descarta o que não foi salvo.

A retificação respeita as mesmas travas do registro (**Registro habilitado**).

## Situação indeterminada (EM_DUVIDA)
Se a transmissão foi interrompida e o sistema **não sabe** se o Portal registrou, a DU-E fica em **“Situação indeterminada”** e aparece uma faixa âmbar: *“confirme no Portal Único antes de decidir”*. Ela **não se exclui nem se registra de novo** até você decidir.

Abra o Portal Único, confira e use o seletor **“Decisão (verificada no Portal)”** e o botão **Resolver**:
- **NÃO registrada — liberar para novo registro**: a DU-E volta a poder ser registrada;
- **REGISTRADA — informar o número**: digite o **Número visto no Portal**; depois use **Consultar** para confirmar o número e trazer o RUC.

> Nunca resolva “de cabeça”. Quem confere é o Portal.

## Configurações › DU-E
Aba **DU-E** em **Configurações**. **Só o perfil master edita** (os outros veem os campos desabilitados). Há quatro blocos.

### Parâmetros da DU-E
**Ambiente** (Validação (homologação) / Produção), **Role-Type** (padrão IMPEXP), **Forma de exportação (CUS)** (padrão 1001), **URF despacho**, **Recinto despacho**, **Tipo recinto despacho**, **Via de transporte (TRA)**, **URF embarque**, **Recinto embarque**, **Tipo recinto embarque** (281 alfandegado · 22 não-dom. · 19 domiciliar). Os códigos de URF e recinto vêm do despachante. Botão **Salvar** no rodapé da aba.

### Atributos da DU-E por NCM
Algumas NCMs exigem atributos no Portal (ex.: o atributo `ATT_1090`, “Destaque”, na NCM 7308.30.00). A lista vem do **catálogo oficial do Siscomex** cruzado com o que a empresa exporta: para cada NCM exigente, **escolha a opção uma vez** (botão **Definir**) e ela é preenchida **sozinha** nos itens ao **criar** a DU-E.

- O contador mostra **“N faltando definir”** ou **“todas definidas”**.
- Abaixo, **Definidos pela empresa** (com **excluir**) e um cadastro manual (NCM, Atributo, Valor, Descrição) para o que o catálogo não cobre.
- **Vale para as DU-E criadas daqui em diante** (a tela confirma ao cadastrar: *“Vale para as DU-E criadas daqui em diante”*). Para uma DU-E que já existe, ajuste na etapa 3 (atributos avançados).
- A opção certa depende do produto: na dúvida, confira numa DU-E anterior do despachante.

### Credencial do Portal Único (chave de acesso)
> ⚠️ **Não é o certificado A1.** A DU-E é registrada **em nome do responsável legal**, com a **chave de acesso** que ele gera no Portal Único (ícone do usuário → *Perfil do Usuário* → *Chaves de acesso*, tipo Pessoa Física, perfil IMPEXP). O certificado digital da NF-e é outra coisa e não substitui esta chave.

- **Uma credencial por ambiente**: botões **Produção** e **Validação (testes)**, cada um com a marca “configurada” ou “sem chave”.
- Campos: **Chave (Client-Id)**, **Segredo (Client-Secret)**, **CPF do titular da chave** e **Validade da chave**. O segredo é gravado **criptografado** e **nunca é mostrado de novo**.
- Mostra o Client-Id mascarado, o CPF do titular e a validade, com a contagem de dias — **fica em alerta quando faltam 30 dias ou menos** e mostra “VENCIDA” depois.
- Botões: **Salvar chave** / **Substituir chave**, **Apagar chave** e **Testar** (só autentica, não lê nem grava DU-E; o Portal exige 60 s entre tentativas).

### Trava de registro no Siscomex
Duas chaves impedem a transmissão acidental:
- **registro_habilitado (chave da empresa)** — a caixa em Configurações, só o master liga. **Vale para registrar e retificar.**
- **2ª chave (servidor)** — a variável `DUE_REGISTRO_HABILITADO`, que **não** se liga por nenhuma tela (a tela só mostra “ligada/desligada”).

Em **validação** basta a chave da empresa. Em **produção**, que vale perante a Receita, as **duas** precisam estar ligadas.

## Pegadinhas que já aconteceram
**“O CRT sumiu da lista de Nova DU-E.”** Ele não some: se já tem DU-E, aparece marcado **“Já tem DU-E”** com **abrir ›**. Se está apagado, leia o motivo em vermelho (país ou moeda diferentes).

**“O botão Registrar está apagado.”** Passe o mouse: a tela diz o motivo. As causas mais comuns são etapa 2 ou 3 incompletas, **Registro habilitado** desligado, ou — em produção — a segunda chave do servidor desligada.

**“O número não aparece no processo/MIC.”** Provavelmente a DU-E é de **validação**. Só produção é espelhada.

**“O Portal recusou por um atributo.”** A mensagem do Portal diz qual. Defina o atributo em Configurações › DU-E › Atributos por NCM (vale para as próximas) e, para esta DU-E, ajuste na etapa 3.

**Rascunho velho ocupando a vaga.** Se a NF-e foi cancelada e reemitida, o rascunho antigo continua lá. Use **Excluir** no rascunho e crie de novo — só rascunho/rejeitada/erro sem número pode ser excluído.

**Cancelar a NF-e depois de registrar a DU-E.** Não faça sem antes resolver a DU-E. A ordem que funciona é **cancelar a DU-E no Portal → cancelar a NF-e → refazer**.

**Retificar não aparece.** A DU-E foi registrada fora do AduanExp, está cancelada ou ainda sem RUC (use **Consultar**).

**“Os pesos da DU-E não batem com os do processo.”** Se a DU-E foi registrada fora, o que vale é o que foi declarado no Portal (quem registrou pode ter remanejado pesos entre itens). Depois do **Consultar**, a tela mostra os itens do Portal — compare por eles, não pelo rascunho.

---

**Evidência:** `E2` — rótulos, regras e fluxos conferidos no código-fonte em 26/11/2026 (`DuePage.tsx`, `DueWizard.tsx`, `dueVisual.tsx`, `ConfiguracoesPage.tsx`, `due.controller.ts`, `due-peso.ts`, `due.routes.ts`, `backend/scripts/consultar-dues.ts`). **Não** foi dirigido ao vivo. **Atualização de 26/11/2026 (tarde):** coluna Alerta, faixa de alerta, itens do Portal, datas oficiais, consulta das averbadas, limite por pessoa e **Procurar no Portal** — `E2`/`E3` em teste (Portal simulado e a forma real de uma DU-E averbada de produção); ainda não usados em operação. Limites desta revisão: (1) a rotina das **06:30** roda por agendamento no servidor (`consultar-dues.ts`); (2) regras e prazos do Portal Único/Siscomex não foram confirmados aqui e **não** entram neste capítulo — consulte o manual oficial do Portal.

⬅️ Anterior: [Chaveamento de Notas](11-chaveamento.md)  ·  ➡️ Próximo: [MDF-e](13-mdfe.md)
