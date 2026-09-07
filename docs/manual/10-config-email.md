# 10. Configurações e E-mail

## Configurações da empresa
Menu **Utilitários › Configurações**. Aqui ficam os dados da **empresa emitente** (a exportadora) e os parâmetros fiscais usados em todos os documentos.

- **Dados da empresa:** razão social, CNPJ, Inscrição Estadual, endereço, município.
- **Certificado digital (A1):** usado para emitir a NF-e. Para enviar, informe o arquivo do certificado e a **senha**.
- **Cód. AANT:** o código do agente que prefixa a numeração de MIC e CRT (ex.: BR0000).
- **Alfândegas:** locais de origem/destino usados nos documentos de transporte.

⚠️ **Atenção:** esses dados saem nos documentos oficiais (NF-e, MIC, CRT, Fatura). Confira com cuidado — um CNPJ ou IE errado reflete em tudo.

`[print: tela de Configurações]`

## E-mail
Menu **Utilitários › E-mails** (ou a aba E-mail dentro de Configurações). É o e-mail próprio da empresa, usado para **enviar documentos** (como a NF-e em PDF + XML).

### Configurar o envio (SMTP)
1. Informe os dados do servidor de e-mail (servidor, porta, usuário, senha).
2. Clique em **Testar conexão** — o sistema confirma se consegue enviar.
3. Salve.

### Enviar uma NF-e por e-mail
A partir da NF-e autorizada, use a opção de **enviar por e-mail**: o sistema anexa o **PDF (DANFE)** e o **XML** e dispara para o destinatário.

💡 **Dica:** sempre teste a conexão depois de mudar qualquer dado do servidor — assim você descobre um erro de configuração antes de precisar enviar um documento de verdade.

---

⬅️ Anterior: [Financeiro](09-financeiro.md)  ·  🏠 [Voltar ao índice](README.md)
