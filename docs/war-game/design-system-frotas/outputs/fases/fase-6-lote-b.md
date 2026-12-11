# Fase 6, lote B — Compras, Envio ao contador, Chaveamento, Auditoria, Mapa de entradas e Relatórios (11/12/2026)

Situação: **implementado; falta a verificação visual** (capturas) e o OK do dono. Sem commit, push ou deploy.

## Arquivos (em `frontend/src/`) e rotas
| Arquivo | Rota |
|---|---|
| `modules/compras/pages/ComprasPage.tsx` | `/exportacao/nfe-compra` |
| `modules/fiscal/pages/EnvioContadorPage.tsx` | `/fiscal/envio-contador` |
| `modules/chaveamento/pages/ChaveamentoPage.tsx` (lista e formulário) | `/exportacao/chaveamento` |
| `modules/chaveamento/pages/AuditoriaTribPage.tsx` | `/exportacao/auditoria-trib` |
| `modules/mapa-entradas/pages/MapaEntradasPage.tsx` | `/exportacao/mapa-entradas` (`?foco=vencidas` e `?foco=ate30`) |
| `modules/relatorios/pages/RelatoriosPage.tsx` (só a tela) | `/relatorios` e `/relatorios/:rel` |
| `shared/components/AvisoNovaVersao.tsx` | global (só aparece quando há versão nova) |
| `shared/styles/identidade.css` | bloco `ide-` no fim |

## Checado
- `npx tsc --noEmit` no frontend: sem erros.
- Vite responde 200 para os arquivos alterados.
- Busca nos arquivos do lote: sem mostarda, navy, `confirm()` de exclusão ou letra abaixo de 12 px nas telas. O que
  sobra está na folha do relatório (intocada) e no `confirm()` do envio ao fornecedor.
- Relatórios: `FolhaRelatorio`, `imprimir()` e o CSV são idênticos ao HEAD (comparação textual). A folha fica fora de
  qualquer `.id-raiz`.
- `data-atalho` (novo, busca, fechar, salvar) e `data-form-aba` mantidos. Chamadas de API, filtros, cálculos,
  validações e `?foco=` sem alteração.

## Não checado
- Nada em navegador: aparência, container query, larguras de coluna, cliques das ações, confirmação Sim/Não, atalhos,
  contraste real.
- Gabaritos de impresso/PDF contra a F0.

## Decisões em lacunas
- Confirmação na linha (D-13): excluir nota de entrada ("Excluir?") e excluir chaveamento ("Excluir N?"; o aviso de que
  as notas voltam a ficar disponíveis passou para a dica do botão).
- Mantidos: `window.confirm` do envio de XML ao fornecedor (não é exclusão de linha) e os `alert()` de erro.
- Compras: "Importar XML" subiu para o cabeçalho (botão principal), como nas outras listas; segue com `data-atalho="novo"`.
- Mapa: a cor mostarda de "venda interna/baixada" virou branco; "em estoque" virou ciano `#68ACBF`.
- Relatórios: o fundo atrás da folha passou de cinza para petróleo escuro (`#17262a`) e a centralização virou
  `safe center`, para a folha não ser cortada em área estreita.
- Os botões Excel e PDF dos Relatórios, os filtros e as chaves do layout não mudaram de ordem.

## Riscos
- Compras e Envio ao contador: em janela baixa a região da tela rola por dentro e o grid mantém 300 px.
- Mapa e formulário do chaveamento: abaixo de 900 px de área o painel lateral vai para baixo.
- A tabela de linhas do chaveamento e a de NF-es da auditoria continuam tabelas próprias (sem ordenar nem
  redimensionar), como antes.
- A folha do relatório usa `'IBM Plex Mono'` nos números (fonte do Google): tratar na F7, com OK, por ser impresso.
- Telas agora só escuras (o botão de tema claro não as afeta; D-07 = c).
