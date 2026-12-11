# Fase 6, lote C — CRT, CCT, Proforma e Fatura (só a tela) (11/12/2026)

Situação: **implementado; falta a verificação visual** (capturas), o `revisor` (exigido no lote C) e o OK do dono.
Sem commit, push ou deploy. Backend e banco não foram tocados.

## Arquivos (em `frontend/src/`) e rotas
| Arquivo | Rota |
|---|---|
| `modules/crt/pages/CrtPage.tsx` (lista e janela "CRTs sugeridos"; o formulário não mudou) | `/exportacao/crt` |
| `modules/cct/pages/CctPage.tsx` (3 abas e 4 janelas) | `/exportacao/cct` |
| `modules/proforma/pages/ProformaPage.tsx` (lista e formulário) | `/exportacao/proforma` |
| `modules/fatura/pages/FaturaPage.tsx` (lista e formulário) | `/exportacao/fatura-agregada` |
| `shared/styles/identidade.css` | bloco `idf-` no fim |

`DataGrid` e `Placa` foram reaproveitados sem alteração.

## Checado
- `npx tsc --noEmit` no frontend: sem erros.
- Vite responde 200 para os cinco arquivos.
- Comparação textual com o HEAD, **idênticos**: `CrtPrintModal` e cláusulas do verso, `CrtForm`, `FaturaPrintModal`,
  `PackListModal` e `ProformaPrint`. As constantes usadas pelas folhas (`fz`, `mono`, `btnPri`, `btnSec`, `Ico`,
  formatadores) também não mudaram. As janelas de impressão ficam fora de qualquer `.id-raiz`.
- Comparação com o HEAD nos quatro arquivos: mesmas chamadas de API, `data-atalho` e condições de `disabled`. A única
  diferença em `confirm`/`alert`/`prompt` são os três `confirm()` de exclusão de linha (CRT, proforma, fatura).
- CCT: envio, passo de confirmação ("Sim, transmitir"), travas, `window.confirm` da produção e do apagar chave, e o
  envio do ambiente visto pelo operador não mudaram.

## Não checado
- Nada em navegador: aparência, container query, larguras de coluna, confirmação na linha com o aviso, atalhos, abas,
  janelas, contraste real, placas com dados reais.
- Gabaritos de impressão/PDF contra a F0 (só a comparação de código acima).

## Decisões em lacunas
- **Confirmação na linha (D-13), com o aviso visível:** "Excluir? Os MICs serão desvinculados." (CRT) e "Excluir? Os
  processos serão liberados." (fatura); o texto quebra dentro da coluna de ações. Proforma: "Excluir NNN/AAAA?".
- **CCT, apagar chave:** é exclusão de linha, mas o `window.confirm` ficou, porque a missão proibiu mexer em
  confirmação nessa tela. Os botões do CCT continuam com texto (`actions`), não ícones.
- **Barra das janelas de impressão** (Imprimir, Exportar PDF, Fechar) não mudou: o "Exportar PDF" da fatura segue
  mostarda. Os `#06243C` e a IBM Plex restantes são das folhas.
- CCT: o mostarda de "produção" passou a âmbar (selo, texto e caixa de confirmação); os botões principais, a branco.
- CCT: a coluna "Placas" usa o componente `Placa` (cavalo, reboque e semi, empilhadas), sem UF, porque a lista não a
  devolve.
- Lista do CRT ganhou o rodapé de contagem do modelo do MIC. **Sem placa:** a lista do CRT não tem veículo.
- Proforma: a janela `prompt()` de NCM ficou.

## Riscos
- CCT, janela da chave de acesso: é aberta de dentro da região com container query. Conforme o navegador, o fundo
  escuro pode cobrir só a área da tela (não o menu) e, em janela baixa, rolar junto. Conferir na captura.
- Proforma: em área estreita a tabela de itens rola na horizontal (largura mínima de 780 px).
- Fatura: abaixo de 900 px de área a relação de notas vai para baixo do formulário e a tela rola por dentro.
- Proforma e fatura: as colunas fixas somam bastante; em ~1200 px o grid pode rolar na horizontal (ações fixas).
- Telas agora só escuras (D-07 = c).
- As folhas seguem usando IBM Plex Mono (fonte do Google): tratar na F7, com OK, por ser impresso.
