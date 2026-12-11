# Fase 6, lote D — NF-e, MDF-e, Devolução e Configurações (11/12/2026)

Situação: **implementado; falta a verificação visual** (capturas), o `revisor` (exigido no lote D) e o OK do dono.
Sem commit, push ou deploy. Backend e banco não foram tocados.

## Arquivos (em `frontend/src/`) e rotas
| Arquivo | Rota |
|---|---|
| `modules/fiscal/pages/FiscalNfePage.tsx` (lista, barra de ações, janelas de cancelamento, CC-e e e-mail) | `/fiscal/nfe` |
| `modules/mdfe/pages/MdfePage.tsx` (lista, 6 janelas, formulário e conferência) | `/fiscal/mdfe` |
| `modules/devolucao/pages/DevolucaoPage.tsx` (lista e editor) | `/exportacao/devolucao` |
| `modules/config/pages/ConfiguracoesPage.tsx` (todas as abas) | `/utilitarios/config` |
| `shared/styles/identidade.css` | bloco `idg-` no fim |

`DataGrid` e `Placa` foram reaproveitados sem alteração.

## Comparação com o HEAD (AST do TypeScript, as 4 telas)
| Item | NF-e | MDF-e | Devolução | Configurações |
|---|---|---|---|---|
| chamadas `api.*` (texto completo, com payload) | 17 = | 69 = | 17 = | 20 = |
| `confirm`/`prompt`/`alert` | 9 = | 5 → 4 (1) | 4 → 3 (1) | 1 = |
| `disabled=` | 12 = | 19 = | 6 = | 22 = |
| `onClick` | 20 = | 47 = | 12 = | 24 = |
| `onChange`, `value`, `checked`, `maxLength`, `placeholder`, `accept` | = | = | = | = |
| `data-atalho` | 7 = | 8 = | 3 = | 2 = |
| `useState`/`useEffect`/`useRef`/recarga | 32 = | 74 = | 20 = | 45 = |

(`=` quer dizer idêntico.) Diferenças, todas esperadas:
1. MDF-e e Devolução: saiu o `confirm()` de excluir/descartar **rascunho** (só `api.delete`, sem SEFAZ), trocado pela
   confirmação na linha (D-13). A chamada e o tratamento de erro são os mesmos.
2. Devolução: as três condições `!emitida` dos botões da linha viraram uma só, na lista de ações.
3. NF-e: saiu o `if (!off)` do efeito de passar o mouse (agora é CSS); entrou a condição do selo de produção.
4. MDF-e: entrou `m.placa ? <Placa> : '—'`.
5. Configurações: um `type="button"` a mais (as abas).

Os `confirm`/`prompt` de emissão (devolução), cancelamento (justificativa do MDF-e), encerramento em lote,
transmissão em produção e apagar chave da DU-E continuam iguais.

## Outras checagens
- `npx tsc --noEmit` no frontend: sem erros. Vite responde 200 para os cinco arquivos.
- `DanfeModal`, `DanfeDevolucaoModal` e `DanfeFolha` não foram alterados e os dois modais ficam **fora** do
  `.id-raiz`. O DAMDFE é PDF do servidor.

## Não checado
- Nada em navegador: aparência, container query, larguras de coluna, confirmação na linha, janelas, atalhos, abas,
  contraste real.
- Gabaritos de DANFE/PDF contra a F0 (só a garantia de que os componentes não mudaram e estão fora do `.id-raiz`).
- Nenhuma ação de SEFAZ, ACBr ou Portal Único foi executada.

## Decisões em lacunas
- **Ações de linha** do MDF-e e da Devolução viraram botões quadrados (`acoes`), como nas outras listas. O botão
  "Conferir" do MDF-e **perdeu o texto** (ficou o ícone de envio em verde, com a dica completa).
- **Ambiente:** na conferência do MDF-e, produção agora tem faixa âmbar com borda dupla e botão âmbar cheio
  (antes a faixa era verde nos dois ambientes). No cancelamento da NF-e, "PRODUÇÃO" virou selo âmbar. O campo
  "Ambiente de emissão" das Configurações não mudou.
- Configurações: cabeçalho e abas ficam fixos e o conteúdo rola por dentro.
- Letra abaixo de 12 px subiu para 12 px (D-06).
- A barra da janela do DANFE da devolução (mostarda/verde) não mudou, como as barras de impressão do lote C.
- `FichaShell` (compartilhado com a DU-E) não mudou; só o MDF-e estreita o trilho em área pequena, por CSS.

## Riscos
- MDF-e autorizado mostra 10 botões na linha (coluna de ações de 400 px); em ~1200 px o grid rola na horizontal.
- NF-e: a coluna da chave de acesso passou a largura fixa de 360 px; idem a "Nota devolvida" na devolução.
- A janela de histórico, encerramento etc. do MDF-e e as da NF-e agora ficam fora da região com container query:
  conferir na captura que o fundo escuro cobre a tela toda.
- Telas agora só escuras (D-07 = c).

## Visto e não alterado (anterior a este lote)
- Devolução, **editor**: o botão "Conferir DANFE" grava o rascunho e pede a prévia, mas a janela só é desenhada na
  lista (o `return <Editor/>` vem antes). Pelo código, a prévia só aparece depois de fechar o editor. É mudança de
  fluxo; ficou como está, para o dono decidir.
