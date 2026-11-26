# Manual do Usuário — AduanExp

Guia prático do AduanExp, o sistema de exportação aduaneira da SoftHam. Escrito para o operador de comércio exterior — **passo a passo, sem juridiquês**.

> 🌐 **Acesso:** https://www.aduanexp.com.br
> ⚠️ **Homologação é o padrão; produção é liberada empresa a empresa.** Se a sua empresa ainda não foi liberada, a NF-e vai para o ambiente de **teste** da SEFAZ e não tem valor fiscal — pode treinar à vontade. Nas empresas já em produção, **a nota é real**: confira antes de transmitir. Ver [NF-e 7501](05-nfe-7501.md).

## Índice

1. [Primeiros passos](01-primeiros-passos.md) — login, tela inicial, como navegar
2. [Cadastros](02-cadastros.md) — fornecedores, clientes, produtos, transporte, usuários
3. [Compras (entrada)](03-compras.md) — importar XML de NF-e e gerar estoque + conta a pagar
4. [Processos de exportação](04-processos.md) — o coração do sistema
5. [NF-e de Exportação (7501)](05-nfe-7501.md) — emitir e transmitir à SEFAZ
6. [MIC e Enlastre](06-mic.md) — manifesto de cargas e documentos da aduana paraguaia
7. [CRT — Carta de Porte](07-crt.md) — agrupando MICs
8. [Fatura, Pack List e Remision](08-fatura.md) — faturamento dos processos
9. [Financeiro](09-financeiro.md) — contas a pagar/receber, livro caixa
10. [Configurações e E-mail](10-config-email.md) — empresa, certificado, numeração, envio de documentos
11. [Chaveamento de Notas](11-chaveamento.md) — a prova de fim específico apresentada à SEFAZ
12. [DU-E](12-due.md) — Declaração Única de Exportação: registro no Siscomex, retificação e averbação
13. [MDF-e](13-mdfe.md) — manifesto do trecho brasileiro: encerrar, incluir condutor/documento, trocar veículo
14. [Devolução](14-devolucao.md) — NF-e de devolução de compra
15. [Factura Proforma](15-proforma.md) — proposta comercial avulsa e leitura do orçamento por IA (Magic Load)
16. [Mapa de Entradas](16-mapa-entradas.md) — saldo das notas de compra e o prazo do fim específico
17. [Relatórios](17-relatorios.md) — os cinco relatórios do menu Relatórios
18. [Envio ao Contador](18-envio-contador.md) — mandar os XMLs do período ao contador
19. [Auditoria Trib.](19-auditoria-trib.md) — conferência do que foi gravado × o que foi transmitido

## Como este manual funciona

- Cada capítulo é independente — vá direto no que precisa.
- **Como chegar** indica o caminho no menu.
- **Passo a passo** é a sequência exata de cliques.
- 💡 **Dica** = atalho ou boa prática. ⚠️ **Atenção** = onde as pessoas erram.
- *(Os espaços marcados com `[print]` são para inserir capturas de tela na versão final.)*

## Nível de evidência

Cada capítulo termina dizendo **de onde vem** o que está escrito:

| Marca | Significa |
|---|---|
| **`E2`** | Confirmado no **código-fonte** — rótulos e regras lidos no programa, ainda não vistos na tela. |
| **`E3`** | **Dirigido ao vivo** no tenant de teste — a nota transmitiu, o saldo mexeu, o documento saiu. |

Isso existe porque este manual **alimenta a IRIS** e vira **vídeo publicado**: uma frase errada aqui vira resposta errada dela. Onde não houve teste ao vivo, o capítulo diz isso em vez de fingir.

## Onde estamos (01/08/2026)

**`E3`** — Processos, NF-e 7501, MIC, CRT, Fatura e Chaveamento foram dirigidos ao vivo no dia do go-live, com dados reais: três NF-es autorizadas, dois MICs, um CRT, uma fatura e um chaveamento.

**`E2`** — Primeiros passos, Cadastros, Compras, Financeiro e Configurações seguem escritos a partir do código. **As impressões do MIC e do CRT** também: existem em código e têm especificação campo a campo em `docs/IMPRESSAO_MIC_CRT.md`, mas não foram vistas na tela.

**Revisado em 26/11/2026:** os capítulos 01 a 12 foram conferidos contra o código de 26/11 e corrigidos onde estavam defasados (login, painel inicial, **menu lateral**, numeração da NF-e, MIC/DU-E, Fatura, Financeiro, Configurações). O capítulo 12 (DU-E) foi reescrito (uma DU-E por CRT, credencial por chave de acesso, retificação, LPCO). Os capítulos **13 a 19** são novos desta data — MDF-e, Devolução, Proforma, Mapa de Entradas, Relatórios, Envio ao Contador e Auditoria Trib. Tudo o que foi escrito ou reescrito em 26/11 é **`E2`** (lido no código, não dirigido ao vivo): o manual diz isso no rodapé de cada capítulo.

> Documento vivo — cresce conforme novos módulos entram no ar. Última atualização: **26/11/2026**.
