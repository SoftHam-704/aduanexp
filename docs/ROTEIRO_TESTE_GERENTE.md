# AduanExp — Roteiro de Teste (Homologação)

**Para:** Gerente da Colorado
**Objetivo:** percorrer o sistema de ponta a ponta e **anotar tudo** — campo errado, layout, numeração, fluxo confuso, o que falta. O retorno de quem opera no dia a dia é o que vai dar a direção exata dos próximos ajustes.
**Acesso:** https://www.aduanexp.com.br

> ⚠️ **IMPORTANTE — TUDO EM HOMOLOGAÇÃO.**
> A NF-e **nunca** é emitida em produção (Colorado e Cosmos são empresas reais). Pode testar à vontade que nada vira documento fiscal de verdade. O número da NF-e = número do processo.

**Como anotar:** em cada item, marque ✅ (ok) ou ✍️ (tem observação) e escreva o que viu no espaço "Observações". Print da tela ajuda muito.

---

## 1. Cadastros
Abrir e conferir: **Fornecedores**, **Clientes (importador)**, **Produtos**, **Transportadoras**, **Motoristas**, **Veículos**.
- Os dados conferem com a realidade?
- Falta algum campo que vocês usam?
- A pesquisa/ordenação das listas funciona bem?

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 2. Compras (entrada de mercadoria)
Importar um **XML de NF-e de compra**.
- Gerou o **estoque** correto (itens, quantidades, pesos)?
- Gerou a **conta a pagar** correta (valor, fornecedor, vencimento)?

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 3. Processo / Hub de Processos
Abrir um processo de exportação.
- Itens, **corredor logístico**, incoterm, moeda e **totais** (produtos/nota) estão certos?
- A aba **DUE/CRT** mostra os números corretos (MIC, CRT, fatura)?
- O checklist de documentos do corredor faz sentido?

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 4. NF-e 7501 (Fiscal — Exportação)
Emitir uma NF-e de exportação **em homologação**.
- O conteúdo (itens, CFOP 7501, valores, partes) está correto?
- Transmitiu à SEFAZ e voltou status?
- O DANFE/PDF saiu certo?

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 5. MIC (Manifesto Internacional de Cargas)
Gerar um MIC agrupando NF-es autorizadas.
- Conferir os **campos numerados (1–41)** — a numeração tem que bater à risca com o modelo da aduana.
- Campo **2** (CNPJ + Inscrição Estadual), campo **10** (proprietário do veículo), campo **25** (moeda).
- Testar as **3 impressões**:
  - **Imprimir MIC** (o documento principal).
  - **Enlastre** (cópia da ida carregada para a aduana paraguaia — nº PY).
  - **Enlastre em branco** (documento de retorno, veículo vazio, rota/partes invertidas).

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 6. CRT (Carta de Porte Internacional)
Agrupar um ou mais MICs e **finalizar** o CRT.
- Ao finalizar, os MICs receberam o número do CRT?
- **Imprimir a Carta de Porte**: conferir campos **1–26**, o **verso (cláusulas)** e o campo **16** (moeda "790 (R$)").
- A numeração do CRT está correta?

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 7. Fatura Agregada (Faturamento)
Selecionar processos → **Processar (somatória)** → salvar.
- A somatória (volumes, pesos, valor, marcas, espécies) está correta?
- Ao salvar, o nº da fatura caiu no campo "Fatura Comercial" dos processos?
- **Imprimir**: **Fatura Comercial** (cabeçalho), **Pack List** e **Remision** (extenso em inglês).

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 8. Financeiro
- **Hub Financeiro** (visão geral).
- **Plano de Contas**.
- **Contas a Pagar** — dar uma **baixa** e conferir.
- **Livro Caixa**.

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

## 9. E-mail
- Em Configurações → E-mail: **testar conexão** SMTP.
- **Enviar uma NF-e** por e-mail (PDF + XML) e conferir se chegou.

**Observações:**
_____________________________________________________________________
_____________________________________________________________________

---

## Observações gerais / Prioridades
O que mais te incomodou? O que é urgente? O que falta para o sistema substituir o atual?
_____________________________________________________________________
_____________________________________________________________________
_____________________________________________________________________

> Documento gerado em 29/06/2026 · AduanExp (reconstrução do MastersExport).
