# 18. Envio ao Contador

## Para que serve
Mandar ao contador, por e-mail e de uma vez, os **XMLs das NF-es de exportação autorizadas** num período — sem baixar nota por nota. E ficar com o **registro** do que já foi enviado, para não duplicar nem esquecer nota.

## Objetivo
Escolher um período, conferir as notas, informar o e-mail do contador e enviar **um único arquivo `.zip`** com os XMLs.

## Como acessar
Menu lateral **Fiscal › Envio ao Contador** — rota `/fiscal/envio-contador`.
Título da página: **Envio de XML ao Contador** — subtítulo "NF-es de exportação autorizadas no período, em um .zip único". No canto superior direito há o botão **Histórico**.

## Antes de começar
- O **e-mail (SMTP) precisa estar configurado** em **Configurações › E-mail**, com servidor e remetente preenchidos. Sem isso, o envio é recusado com a mensagem "Configure o e-mail (SMTP) em Configurações antes de enviar."
- Só entram **NF-es de exportação AUTORIZADAS**. Mercado interno e devolução ficam de fora por enquanto.

## Passo a passo
1. Abra **Fiscal › Envio ao Contador**.
2. Ajuste **De** e **Até**. Ao abrir, o período é do **primeiro dia do mês até hoje**. A lista recarrega sozinha a cada mudança de data; à direita aparece "N NF-e(s) autorizada(s) no período".
3. Confira a lista (colunas **NF-e**, **Processo**, **Data**, **Cliente**). Cada linha tem uma caixa de seleção.
4. Veja o que já vem marcado: **só as notas que nunca foram enviadas**. As que já foram enviadas antes ficam **desmarcadas** e levam o aviso amarelo **"já enviada antes"**.
5. Ajuste a seleção, se quiser: marque/desmarque linhas, ou use **Marcar todas** / **Desmarcar todas** no rodapé da lista. O contador "N selecionada(s)" mostra quantas estão marcadas.
6. Preencha **E-mail do contador**. Se já houve um envio bem-sucedido antes, este campo (e a **Cópia**) já vêm preenchidos com os dados do último envio — mude se precisar.
7. **Cópia (opcional)**: outro e-mail para receber cópia.
8. **Mensagem (opcional)**: texto do e-mail. Se ficar em branco, o sistema usa um texto padrão que cita o período e a quantidade de notas.
9. Clique em **Enviar .zip (N notas)**. Durante o envio o botão mostra "Enviando…".
10. Sucesso: faixa verde com "N NF-e(s) enviada(s) ao contador (e-mail)". A lista recarrega e as notas enviadas passam a mostrar "já enviada antes".

`[print: Envio de XML ao Contador — lista de NF-es, destinatário e botão Enviar]`

## O que vai no e-mail
- **Assunto:** "XML das NF-es de Exportação — período de AAAA-MM-DD a AAAA-MM-DD".
- **Anexo:** um arquivo `XML-Contador-<de>_a_<até>.zip` contendo **um XML por nota** (nome `NFe-<número>-<chave>.xml`).
- **Só XML.** O código não anexa o PDF (DANFE) das notas.
- O XML é buscado no emissor fiscal (ACBr) no momento do envio.

## O histórico
O botão **Histórico** abre uma janela "Histórico de envios ao contador" com os **100 envios mais recentes**:

| Coluna | O que mostra |
|---|---|
| **Enviado em** | data e hora do envio |
| **Período** | intervalo De – Até do envio |
| **Notas** | quantidade de notas do envio |
| **Destinatário** | e-mail do contador |
| **Status** | **ENVIADO** (verde) ou **ERRO** (vermelho) |

Tentativas que falharam também ficam registradas como **ERRO**. A tela do histórico **não exibe o motivo** do erro.

## A regra que faz tudo funcionar
O sistema grava cada envio e **quais notas** foram nele. É isso que gera o aviso "já enviada antes". A nota só passa a contar como enviada quando o envio é concluído com sucesso (o vínculo nota-envio só é gravado nesse caso); tentativa com ERRO não marca a nota. O reenvio de nota já mandada é decisão sua: o sistema avisa ("⚠ N já enviada(s) antes — será reenviada") mas não impede.

O período é filtrado pela **data em que a NF-e foi criada no AduanExp**, e a coluna **Data** mostra essa mesma data.

## Erros comuns e o que fazer
| Mensagem | O que significa / o que fazer |
|---|---|
| "Informe o e-mail do contador." | Campo vazio. Preencha. |
| "Selecione ao menos uma NF-e." | Nenhuma linha marcada. O botão fica apagado sem seleção. |
| "Informe um e-mail de destinatário válido." | O e-mail não tem formato `algo@dominio.ext`. |
| "Configure o e-mail (SMTP) em Configurações antes de enviar." | Falta configurar **Configurações › E-mail**. |
| "Nenhuma das NF-es selecionadas está autorizada." | As notas marcadas não estão mais autorizadas. Recarregue a lista. |
| "Nenhuma NF-e de exportação autorizada neste período." | Lista vazia: mude o período. |
| Outras falhas do servidor de e-mail | A tela mostra a mensagem do erro; verifique o SMTP e tente de novo. |

⚠️ **Nota sem XML disponível:** se o XML de uma nota não puder ser obtido no emissor, ela é **pulada em silêncio** — o envio das outras segue. O texto de sucesso e o histórico contam as notas **selecionadas**, não necessariamente as que entraram no `.zip`. Em caso de dúvida, peça ao contador para conferir a quantidade de XMLs dentro do arquivo.

⚠️ O e-mail só é "lembrado" depois de um **envio com sucesso**; um envio que deu ERRO não grava o destinatário como sugestão.

---

**Nível de evidência: `E2`** — escrito a partir do código-fonte (`EnvioContadorPage.tsx`, `contador.controller.ts`, `email.routes.ts`); ainda não dirigido na tela ao vivo.

---

⬅️ Anterior: [Relatórios](17-relatorios.md)  ·  ➡️ Próximo: [Auditoria Trib.](19-auditoria-trib.md)
