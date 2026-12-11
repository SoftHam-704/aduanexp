# Fase 6, lote E — Processos, DU-E e Financeiro, só pele; correção da prévia na Devolução (11/12/2026)

Situação: **implementado; falta a verificação visual** (capturas antes/depois), o `revisor` (lote E e a correção
fiscal) e o OK do dono (D-08). Sem commit, push ou deploy. Backend e banco não foram tocados.

## Parte 1 — Devolução: "Conferir DANFE" dentro do editor
`modules/devolucao/pages/DevolucaoPage.tsx` (`/exportacao/devolucao`): a janela da prévia passou a ser montada
também junto do editor, que continua montado por baixo (nada digitado se perde). É a mesma janela da lista, irmã
da tela, fora do `.id-raiz`. Chamadas, ordem, validações e o que é gravado não mudaram. O atalho de salvar não
alcança o editor com a prévia aberta (`useAtalhos` usa a janela da frente).

**Comportamento anterior, não alterado, que o dono precisa conhecer:** depois que o rascunho tem número
(`salvoId`), "Conferir DANFE" e "Emitir" **não regravam**. Em rascunho reaberto, ou ao mexer no formulário depois
de conferir, a prévia e a emissão usam a versão **salva**, não a que está na tela. Como a prévia agora aparece na
hora, esse caminho (conferir, corrigir, emitir) fica mais provável. Para valer o que está digitado, é preciso
"Salvar rascunho" antes. Corrigir muda o que é gravado; fica para decisão do dono.

## Parte 2 — lote E
| Arquivo (`frontend/src/`) | Rota | O que mudou |
|---|---|---|
| `modules/processos/pages/ProcessosHubPage.tsx` | `/exportacao/processos` | vermelho antigo da área de emissão e fallback navy viraram tokens; letra de tela < 12 px subiu para 12; excluir memorando confirma no próprio cartão; cabeçalhos quebram linha quando não cabem |
| `modules/due/pages/DuePage.tsx`, `components/DueWizard.tsx` | `/exportacao/due` | fundo navy do "Ver XML" virou token; topo e números se ajustam em área estreita |
| `modules/financeiro/pages/FinanceiroHubPage.tsx` | `/financeiro` | topo e 4 números se ajustam em área estreita; "do período" da rosca em 12 px |
| `modules/financeiro/components/FinVisual.tsx` | as 4 telas | idem (topo e números) |
| `PlanoContasPage.tsx` | `/financeiro/plano-contas` | fonte técnica; inativar confirma na linha (botões quadrados, coluna 96 → 190 px) |
| `CentroCustoPage.tsx` | `/financeiro/centro-custo` | idem, com o aviso inteiro de "em uso" na linha (coluna 96 → 220 px) |
| `ContasPagarPage.tsx` | `/financeiro/contas-pagar` | letra ≥ 12 px, "Baixar"/"Extrato" em pílula, vermelho antigo virou token, coluna de ações 150 → 170 px |
| `LivroCaixaPage.tsx`, `components/BaixaLoteModal.tsx` | `/financeiro/livro-caixa`, baixa em lote | fonte técnica, letra ≥ 12 px, fallback navy removido |
| `shared/styles/identidade.css` | — | bloco `idh-` no fim (só vale com o topo abaixo de 900 px) |

## `confirm()` — o que mudou e o que ficou
Trocados pela confirmação na linha (3): excluir memorando (o servidor recusa se houver processo), inativar conta do
plano, inativar centro de custo.

Mantidos: excluir processo (cascata nos itens); desvincular item (o consumo cai em cascata e devolve saldo);
remover marcação de documento do processo (apaga também o anexo, e o cartão do checklist não é uma linha); excluir
DU-E; excluir lançamento do livro caixa, excluir conta a pagar (uma e em lote), estornar, baixa em lote e conta
duplicada (dinheiro); substituir dados pelo XML (não é exclusão).

## Comparação com o HEAD (AST do TypeScript)
- `DuePage`, `DueWizard`, `BaixaLoteModal`, `FinVisual`, `ContasPagarPage`, `FinanceiroHubPage`, `LivroCaixaPage`:
  `api.*`, `confirm`/`prompt`/`alert`, `disabled`, `onClick`, `onChange`, `value`, `data-atalho`, hooks: **idênticos**.
- `PlanoContasPage` e `CentroCustoPage`: `api.*` e `disabled` idênticos; saiu um `confirm` em cada; os `onClick` dos
  botões da linha viraram itens de `acoes`, com as mesmas funções.
- `ProcessosHubPage`: `disabled` e demais `api.*` idênticos; saiu o `confirm` do memorando; entraram o estado
  `excluindoMemo` e os `onClick` de "Sim/Não". As 2 chamadas e o `useEffect` a mais são do `abrirPedido`, que já
  estava sem commit antes deste lote e foi preservado.

## Outras checagens
- `npx tsc --noEmit` no frontend: sem erros. Vite responde 200 para os 12 arquivos tocados.
- Folhas impressas (carta, memorando, NCM, espelho, relatório de contas), `DanfeModal`, `DocsProcessoModal`, PDF e
  `window.open` não foram alterados. Os `#06243C` que sobram em Processos são todos de folha.

## Não checado
- Nada em navegador: aparência, antes/depois, larguras estreitas, confirmação na linha, a prévia sobre o editor,
  atalhos e abas.
- Gabaritos de impressão contra a F0. Nenhuma ação de SEFAZ, Portal Único ou baixa foi executada.

## Decisões em lacunas e riscos
- As barras das janelas de impressão (`DanfeModal`, `DocsProcessoModal`, mostarda/verde) não mudaram, como nos
  lotes C e D. A barra do relatório de contas e a folha também não.
- Não ajustados em área estreita: detalhe da DU-E (grade de 5 números e histórico de 330 px) e o trilho de
  memorandos de 300 px em Processos.
- Plano de Contas e Centro de Custo: os ícones soltos viraram botões quadrados e a coluna de ações alargou; é a
  única mudança visível de leiaute em tela aprovada em largura normal, conferir na captura.
