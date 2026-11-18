# Painel inicial do AduanExp — relatório de BI (skill consultor-bi) · 18/11/2026

> **Premissa:** setor = comercial exportadora com **exportação indireta (fim específico)** na fronteira MS–Paraguai
> (corredor rodoviário Ponta Porã/Pedro Juan), canal B2B, **porte pequeno** (uma unidade, o dono decide;
> ~4 NF-e/dia). Clientes: Colorado, Cosmos, Rio Aquidaban. Me corrija se o porte mudar.
>
> **Escopo:** melhorar o painel que JÁ existe (`frontend/src/modules/hub/pages/HubPage.tsx` +
> `GET /processos/dashboard`). Nada aqui remove o mapa nem o layout atual — são acréscimos e correções.

## Resumo em 3 linhas
- **Cenário:** MS exporta em ritmo recorde em 2026, mas o risco da comercial exportadora não é vender pouco — é deixar
  nota de compra **sem exportar no prazo** (vira passivo de tributo do fornecedor) e a incerteza do IBS/CBS na exportação indireta.
- **KPI mais importante:** **valor em estoque com fim específico perto de vencer** (o painel já mostra — está certo).
- **Primeiro passo:** corrigir o card **"Exportado"**, que compara o mês em curso (parcial) com o mês anterior **inteiro** —
  todo início de mês ele "despenca" sem motivo.

## 1. 📊 Cenário atual
- MS exportou **US$ 9,21 bi de jan a set/2026 (+12,53%)** (Semadesc) e teve o **maior 1º semestre da história** (Correio do Estado).
- **Exportação indireta** é a operação de maior incerteza na transição para IBS/CBS (LC 214): a suspensão para a ECE existe,
  mas a regulamentação ainda se assenta (NetCPA, Barbieri Advogados).
- **Prazo do fim específico:** se a exportação não é comprovada no prazo (180 dias da NF do fornecedor no PIS/COFINS;
  90 ou 180 conforme o produto no ICMS/IPI — ver memória do projeto), **a comercial exportadora responde pelos tributos do
  fornecedor, com juros e multa**; vender no mercado interno gera a mesma obrigação (Fiscalia, Tributo Devido).
- **OEA-C Essencial (IN 2.318/2026)** passou a existir só para comercial exportadora e exige **gerenciamento de riscos aduaneiros** contínuo.

**O que isso significa aqui:** o painel do gerente precisa responder, toda manhã, "o que pode virar multa" e "o que está
travado" — antes de "quanto vendi". O Hub atual já foi desenhado assim; os ajustes abaixo afinam.

## 2. 🎯 KPIs essenciais

| KPI | Fórmula | Por que importa | Freq. | Dá no sistema? |
|---|---|---|---|---|
| Estoque com fim específico a vencer | Σ saldo (R$) das entradas por faixa de dias desde a emissão (vencido / ≤30 / 31–60 / >60) | É o passivo potencial; decide o que embarcar primeiro | diária | ✅ `v_saldo_entrada` + `notas_entrada.data_emissao` — ⚠️ prazo 90×180 depende da classificação do produto (o sistema não sabe; usa o pior caso) |
| % exportado do comprado | Σ exportado (R$) ÷ Σ custo das entradas do período | Mede o giro da operação | mensal | ✅ (mesma conta do Mapa de Entradas) |
| Exportado no mês | Σ `total_nota` dos processos com NF-e autorizada, **mês até hoje vs. mesmo trecho do mês anterior** | Ritmo comercial | diária/semanal | ✅ — ❗ hoje compara mês parcial com mês cheio |
| Dias até exportar (lead time) | média e p90 de (data NF-e de saída − emissão da NF de entrada), por consumo | Antecipa o estouro do prazo; mostra fornecedor/produto que "encalha" | semanal | ✅ `consumo_entrada` → `itens_processo` → `nfes_saida` |
| Retrabalho na SEFAZ | NF-e com ≥1 rejeição ÷ NF-e autorizadas no mês (e motivo mais frequente) | Rejeição = caminhão parado; aponta cadastro ruim | semanal | ✅ `nfes_saida.status/acbr_status` (várias linhas por número) |
| Venda no mercado interno | Σ consumo INTERNO (R$) ÷ comprado | Cada real aqui é tributo do fornecedor a recolher | mensal | ✅ `consumo_entrada.origem='INTERNO'` |
| Margem bruta da exportação | (Σ venda dos itens − Σ custo rateado consumido) ÷ Σ venda | Saber se a operação paga a conta | mensal | ⚠️ custo em `notas_entrada_itens` (custo_rateado) × consumo; conferir notas antigas sem rateio |
| Concentração | % do exportado nos 3 maiores importadores / fornecedores | Risco de dependência | mensal | ✅ (o backend já calcula `porImportador`) |

## 3. 💡 Oportunidades
- **Painel de riscos = evidência OEA:** os mesmos alertas (prazo, retrabalho, venda interna) são o "gerenciamento de riscos
  aduaneiros" que o OEA-C Essencial exige — o painel vira produto (ver `docs/PROJETO_OEA.md`).
- **Fornecedor que encalha:** lead time por fornecedor mostra de quem comprar menos ou combinar entrega mais tarde.
- **Margem por importador:** quem compra mais nem sempre é quem dá mais margem.

## 4. ⚠️ Riscos e sinais
| Risco | Sinal no dado (antes de estourar) |
|---|---|
| Prazo do fim específico | saldo na faixa ≤30 dias crescendo semana a semana |
| Venda interna de mercadoria com fim específico | consumo INTERNO > 0 no mês |
| Cadastro ruim (NCM, país, unitário) | taxa de rejeição subindo; mesmo motivo repetido |
| Dependência de um importador | top-1 > 50% do exportado no trimestre |
| Numeração disputada com o legado | rejeições 204/539 no mês |

## 5. 📈 Dashboards (porte pequeno)
- **Operacional (o Hub — completo):** *Ação agora* (lista), *prazo do fim específico* (barras por faixa — comparar faixas),
  *esteira* (funil — onde trava), **novo:** *5 notas mais antigas com saldo* (lista: cada linha é uma tarefa, com link ao
  Mapa de Entradas) e *retrabalho SEFAZ do mês* (cartão com o motivo mais frequente).
- **Tático (1 linha):** exportado por mês com o mesmo mês do ano anterior (linha — tendência), % exportado e lead time (cartões).
- **Estratégico (1 linha):** margem e concentração por importador no trimestre (barras horizontais — comparar categorias).

## 6. ✅ Comece por estes 3
1. **Corrigir o comparativo do "Exportado"** — mês até hoje × mesmo trecho do mês anterior. Bug de leitura que gera alarme falso todo início de mês; mudança pequena no `/processos/dashboard`.
2. **"Notas mais antigas com saldo" no Hub** — lista das 5 entradas com saldo mais velhas (dias, saldo R$, fornecedor) com clique para o Mapa de Entradas. Transforma o prazo em ação.
3. **Cartão "Retrabalho SEFAZ"** — NF-e rejeitadas antes de autorizar no mês e o motivo mais frequente (a 630 da Aquidaban teria aparecido no 1º dia).

## Fontes
- Semadesc — Carta de Conjuntura do Setor Externo (2026): https://www.semadesc.ms.gov.br/wp-content/uploads/2026/05/04.-Carta-de-Conjuntura-do-Setor-Externo-Abril-2026.pdf
- Correio do Estado — cotação da soja / recorde do semestre: https://correiodoestado.com.br/cidades/cotacao-da-soja-melhora-mas-produtor-nao-ve-a-cor-do-dinheiro/469102/
- Sindifisco-MS — exportações de MS: https://www.sindifisco-ms.org.br/exportacoes-de-mato-grosso-do-sul-chegam-a-us-72-bilhoes-ate-julho/
- NetCPA — exportação indireta na reforma tributária: https://netcpa.com.br/colunas/exportacao-indireta-na-reforma-tributaria-entre-o-controle-fiscal-e-a-usurpacao-da-imunidade/28412
- Barbieri Advogados — exportação indireta / IBS-CBS: https://barbieriadvogados.com/?p=6606
- Tributo Devido — fim específico de exportação: https://tributodevido.com.br/portal/exportacao-indireta-entenda-o-fim-especifico-de-exportacao/
- Fiscalia — prazo de 180 dias e passivo da comercial exportadora: https://fiscalia.app/blog/reintegra-prazo-180-dias-passivo-comercial-exportadora
