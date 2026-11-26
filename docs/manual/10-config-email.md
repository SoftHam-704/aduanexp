# 10. Configurações e E-mail

## Configurações da empresa
Menu **Utilitários › Configurações**. Aqui ficam os dados da **empresa emitente** (a exportadora) e os parâmetros fiscais usados em todos os documentos.

A tela tem abas: **Dados gerais**, **Perfil fiscal**, **NF-e (modelo 55)**, **Certificado & Logo**, **Transporte**, **E-mail** e **DU-E**. **NF-e (modelo 55)** e **Certificado & Logo** só aparecem quando a empresa emite NF-e (e a **Transporte**, quando usa MIC ou CRT).

- **Dados da empresa:** razão social, CNPJ, Inscrição Estadual, endereço, município.
- **Certificado digital (A1):** usado para emitir a NF-e. Para enviar, informe o arquivo do certificado e a **senha**.
- **Cód. AANT:** o código do agente que prefixa a numeração de MIC e CRT (ex.: BR0000).
- **Alfândegas:** locais de origem/destino usados nos documentos de transporte.

⚠️ **Atenção:** esses dados saem nos documentos oficiais (NF-e, MIC, CRT, Fatura). Confira com cuidado — um CNPJ ou IE errado reflete em tudo.

`[print: tela de Configurações]`

## E-mail
O e-mail próprio da empresa, usado para **enviar documentos** (como a NF-e em PDF + XML), é configurado **somente** em **Utilitários › Configurações › aba E-mail**.

O item **Utilitários › E-mails** é outra coisa: a **Central de E-mails**, com as abas **Entrada** (caixa de entrada via IMAP) e **Saída** (histórico de enviados). Ela não tem configuração própria — se a entrada não carregar, a tela manda configurar o IMAP em Configurações › E-mail.

### Configurar o envio (SMTP)
1. Em Configurações, abra a aba **E-mail** e preencha **Envio de e-mail (SMTP)**: servidor, porta, segurança (TLS/SSL), e-mail e nome do remetente, usuário e senha (no Gmail/Office365, use uma senha de app).
2. Clique em **Testar conexão** — o sistema confirma se consegue enviar.
3. Salve.

### Receber e-mails (IMAP)
Na mesma aba há o bloco **Central de E-mails — IMAP**: servidor, porta, SSL e o botão **Testar IMAP**; o botão **Central ativa** liga o recebimento.

### Enviar uma NF-e por e-mail
A partir da NF-e autorizada, use a opção de **enviar por e-mail**: o sistema anexa o **PDF (DANFE)** e o **XML** e dispara para o destinatário. O **MDF-e** também pode ser enviado por e-mail (DAMDFE em PDF + XML) com o mesmo SMTP; os envios ficam no histórico da aba **Saída** da Central de E-mails.

💡 **Dica:** sempre teste a conexão depois de mudar qualquer dado do servidor — assim você descobre um erro de configuração antes de precisar enviar um documento de verdade.

---

⬅️ Anterior: [Financeiro](09-financeiro.md)  ·  🏠 [Voltar ao índice](README.md)
