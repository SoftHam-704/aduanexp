# 12. DU-E — Declaração Única de Exportação

## Para que serve
A NF-e 7501 prova que a exportadora **vendeu** para o exterior. A **DU-E** é o que diz à Receita Federal que aquela mercadoria **vai sair do país** — é ela que abre o despacho aduaneiro e, no fim, recebe a **averbação de embarque**, que é a prova de que a mercadoria saiu de verdade.

> Sem DU-E averbada, a exportação não se comprova. E é a averbação que fecha o ciclo do fim específico lá atrás, na compra sem ICMS.

## Objetivo
Registrar a DU-E direto no **Portal Único Siscomex**, referenciando a NF-e de exportação já autorizada — sem redigitar nada no portal.

## Como acessar
Menu **Exportação › DU-E** (rota `/exportacao/due`).

Hero da página: **“Declaração Única de Exportação (DU-E)”** · *Registro direto no Portal Único Siscomex · 1 processo = 1 DU-E ativa*.

## Antes de começar (o que precisa estar pronto)

| Item | Onde se resolve |
|---|---|
| **NF-e 7501 autorizada** no processo | Processos › Emitir NF-e |
| **Certificado A1 (e-CNPJ)** enviado | Configurações › Certificado & Logo |
| **URF de despacho e de embarque**, recinto e forma de exportação | Configurações › DU-E |
| **Registro habilitado** | Configurações › DU-E |

> ⚠️ **A DU-E só existe depois da NF-e.** Ela referencia a chave da nota; sem nota autorizada não há o que registrar. Se o processo não aparece na lista de elegíveis, é quase sempre isso.

## Passo a passo

1. Clique em **Nova DU-E**.
2. Escolha o processo na lista. Dá para **marcar vários** e criar os rascunhos de uma vez.
3. A DU-E abre no **passo 1**. São quatro etapas, uma de cada vez, com **Voltar** e **Avançar** no rodapé. A barra do topo mostra onde você está — e é clicável, dá para pular direto.

### Passo 1 · Conferir a carga
Só leitura. Processo, importador, NF-e 7501 referenciada, e a tabela dos itens com as **notas de remessa do produtor** (5501/6501) já amarradas item a item.

Nada se digita aqui. Se algum dado estiver errado, o conserto é **no processo**, não na DU-E.

### Passo 2 · Valores e pesos
Os valores já vieram da NF-e — este passo é **conferência**, não digitação. O que está certo aparece como número; **só o que falta vira campo, com fundo vermelho**.

> **O peso líquido é o que mais falta.** Ele só desce sozinho quando a unidade tributável da nota do fabricante é **KG**. Quando é peça, caixa ou litro, fica vazio.
>
> Quando isso acontece, aparece o botão **“Usar o peso do processo”**. Ele pega o peso da aba **Volumes** do processo — o mesmo que vai no MIC e que a aduana pesa — e distribui pelos itens:
> - **Processo de um item só:** o peso todo é daquele item. Valor exato.
> - **Vários itens:** preserva quem já tem peso real e rateia o restante pelo valor. A soma sempre bate com o peso do processo.
>
> ⚠️ Rateio é **estimativa**. Confira antes de registrar.

### Passo 3 · Classificação
O **enquadramento** diz à Receita que tipo de exportação é esta. Escolha no seletor (vem com a descrição ao lado) e clique em **“Aplicar aos N itens”** — quase sempre é o mesmo para todos.

Os **atributos ATT_*** ficam escondidos atrás de *“Mostrar atributos avançados”*. Só mexa neles se a transmissão for rejeitada pedindo um atributo — a mensagem do Portal diz qual.

### Passo 4 · Registrar
Resumo do que vai ser transmitido, com o **ambiente em destaque**: validação em cinza, produção em vermelho. Confira e clique em **Registrar no Portal**.

`[print: passo 4 com o resumo e o aviso de ambiente]`

> **Registrar é irreversível.** É transmissão a órgão de governo — depois só se resolve por retificação ou cancelamento no próprio Portal. Confira os passos 2 e 3 antes.

### Se algo estiver faltando
O rodapé mostra as pendências de **todas** as etapas o tempo todo, como links. Clique na pendência e a tela vai direto para o passo certo. Você nunca precisa adivinhar onde está o problema.

## Depois de registrar

A tela **muda**: o wizard some e vira **acompanhamento**, com número da DU-E, RUC, canal, data de registro e a linha do tempo dos eventos do Siscomex. Formulário sobre documento já transmitido só confunde.

> **Em ambiente de validação o número NÃO entra no processo.** O painel não conta o processo como exportado e o MIC não imprime a DU-E de teste no campo 36. O número fica visível aqui, na tela da DU-E, que é onde ele vale. Só DU-E de **produção** é espelhada no processo.

Dali em diante a DU-E anda sozinha, e você acompanha pelo botão **Consultar**:

```
REGISTRADA → (conferência aduaneira) → DESEMBARACADA → carga exportada → AVERBADA
```

**AVERBADA** é o fim feliz: comprova a saída do país. O Siscomex devolve o evento à NF-e automaticamente — o sistema não precisa fazer nada.

Os status que aparecem na lista: `RASCUNHO` · `REGISTRADA` · `REJEITADA` · `ERRO` · `AVERBADA` · `CANCELADA`.

## Pegadinhas que já aconteceram de verdade

**“O processo sumiu da lista de Nova DU-E.”**
Cada processo só pode ter **uma DU-E ativa**. Se já existe um rascunho, o processo aparece marcado com **JÁ TEM · RASCUNHO** e um botão **abrir** — não some mais. Clique em **abrir** para continuar de onde parou, em vez de tentar criar outra.

**“O botão Registrar está apagado.”**
Passe o mouse nele: a tela diz o motivo. As causas mais comuns são o passo 2 ou 3 incompletos, ou o **registro desabilitado** em Configurações › DU-E.

**Rascunho velho ocupando a vaga.**
Se a NF-e do processo foi cancelada e reemitida, o rascunho antigo continua lá. Use **Excluir** no rascunho e crie de novo — só rascunho pode ser excluído; DU-E registrada, nunca.

**Cancelar a NF-e depois de registrar a DU-E.**
Não faça sem antes resolver a DU-E. A ordem que funciona é: **cancelar a DU-E no Portal → cancelar a NF-e → refazer**. Ao contrário, você fica preso: o sistema exige cancelar para refazer, e a DU-E exige a nota nova para retificar.

## Ambiente de validação × produção

O sistema tem **duas chaves** para impedir transmissão acidental:

- **Validação** — basta habilitar em **Configurações › DU-E**. É onde se testa.
- **Produção** — exige a chave da empresa **e** uma segunda chave no servidor, que não fica em nenhuma tela.

O rodapé da página mostra em qual ambiente você está. **Confira antes de registrar.**

---

**Evidência:** `E2` — rótulos, passos e regras conferidos no código-fonte (`DuePage.tsx`, `due.controller.ts`) em 21/08/2026. Ainda **não** promovido a `E3`: falta dirigir a tela ao vivo e registrar uma DU-E no ambiente de validação do Siscomex. Ao fazer isso, confirme se os nomes dos campos dos passos 2 e 3 batem com o que está escrito aqui e promova.
