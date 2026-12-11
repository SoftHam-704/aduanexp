# Fases 2 e 3 — painel novo no app (11/12/2026, branch layout-frotas, sem commit)

## Feito
- `identidade.css`: só acréscimo (classes `idp-*` sob `.id-raiz`; Satoshi no texto e fundo `#010101` só em `.id-painel`).
- Painel novo: `modules/hub/pages/PainelNovoPage.tsx` (view pura + container) e `components/PainelPecas.tsx`.
- `modules/hub/painelBase.tsx`: formatação, períodos, `Delta` e a busca dos dados saíram do `HubBIPage` para os dois painéis usarem o mesmo código.
- `HubRoot`: painel novo é o padrão; botão "Painel BI" (chave `aduanexp.hub.bi`); no Painel BI, "Ver painel novo"; clássico como antes.
- Backend (somente leitura): `GET /processos/dashboard`, lista `acao_agora`, ganhou `tem_due`, `tem_mic`, `tem_crt`, `tem_fatura`, `chaveado`, `dias_nota_antiga`. SQL sem parâmetro de entrada do usuário.

## Diferenças para a amostra
- Botão "Painel BI" no lugar de "Painel clássico"; segunda linha no topo com o período de comparação e a hora da leitura.
- Mantido do painel atual: ticket médio, comprado (com nº de notas), comparações, linha do ano anterior, contagem por faixa, retrabalho %, nº por etapa, aviso de concentração, venda interna, todos os avisos (inclusive o da faixa), dispensar OEA/CCT.
- "84% do estoque ainda no prazo" virou "com mais de 30 dias de prazo" (a conta exclui vencido e até 30 dias).
- Ação agora: clicar na linha seleciona o dossiê; quem navega é "Abrir processo" (no Painel BI a linha navegava).
- Dossiê: o motivo da rejeição aparece sem o cStat (a lista não o traz).

## Conferência
- `tsc --noEmit` frontend e backend: sem erro.
- Harness temporário com dados fictícios (Chrome headless, movimento reduzido), removido ao final: sem rolagem de janela, sem erro de console, sem texto abaixo de 12px (o número da rosca é SVG ampliado), 1203x729 e 1536x1500.
- Em 1203x729 a primeira dobra vai até o meio do bento (cabeçalho, faixa, número, mostrador, curva em parte).

## Não verificado
- O SQL novo não foi executado em banco (rodar em `softhamdev`).
- App real com dados, abas, OeaModal, cliques e números lado a lado com o Painel BI.
- Desempenho em PC modesto; revisor ainda não leu o diff.
