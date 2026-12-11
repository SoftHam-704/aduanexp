# Fase 4 — Grade padrão, placa e lista do MIC (11/12/2026)

Situação: **implementada; falta a verificação visual** e o OK do dono/João. Sem commit, push ou deploy.

## Arquivos
- `frontend/src/shared/components/DataGrid.tsx` — prop opcional `acoes` (botões 32 px, confirmação na linha) e tipo
  `GridAcao`. Sem a prop, o grid renderiza como antes (a prop `actions` continua).
- `frontend/src/shared/components/Placa.tsx` e `Placa.css` — novos.
- `frontend/src/modules/mic/pages/MicPage.tsx` — só a lista e `excluir()` (sem `window.confirm`).
- `frontend/src/shared/styles/identidade.css` — bloco `idm-` no fim.
- `backend/src/modules/mic/mic.controller.ts` — `listMic` devolve `veiculos: [{papel, placa, uf}]`.

## Checado
- `npx tsc --noEmit` no frontend e no backend: sem erros.
- A consulta do `listMic` em `softhamdev` e `demoexport`, em transação somente leitura: 4 linhas em cada,
  execução abaixo de 1 ms. Uma agregação para a lista inteira (sem consulta por MIC).
- Índices: `idx_mic_veiculos_mic_id` **existe** (conferido no banco nesses dois schemas e nos SQL
  `mic_fase2_tenant.sql` e `cria_tenant_{colorado,cosmos,aquidaban,demoexport}`). Nenhum índice novo.
- `MicPrintModal`, folhas impressas e formulário do MIC sem alteração. As janelas continuam fora do `.id-raiz`;
  a impressão abre janela própria com CSS próprio.

## Não checado
- Nada em navegador: aparência × `mic-amostra.html`, container query, ordenar/redimensionar, cliques das ações,
  confirmação Sim/Não, atalho F2.
- Gabaritos de impressão contra a F0.
- Tempo da consulta na `cosmos` (não consultada).
- `revisor` e `dba` não foram acionados.

## Decisões em lacunas
- Placas: cavalo, reboque e semi; **o caminhão substituto não entra** na coluna.
- A UF aparece só na dica da placa brasileira (a amostra não a mostra).
- O cartão "Modelos de placa" e a faixa de aviso da amostra não foram levados à tela.
- Selecionar a linha ao clicar em ação foi mantido (comportamento de 09/09); excluir não seleciona, como antes.
- No celular (até 620 px de área) a coluna Ações deixa de ser fixa, para não cobrir a lista.
- Número da placa pequena em 12 px (a amostra usa 11,5; piso D-06).
- As janelas "MICs sugeridos" e "Portal" ficaram como estavam (ainda com mostarda em "Montar MIC").

## Riscos
- Placa uruguaia (`LLL NNNN`) e argentina antiga (`LLL NNN`) têm o mesmo formato das antigas BR e PY e saem com
  esses países.
- Larguras: as colunas flexíveis do grid têm piso de 180 px (a amostra, menos); em tela de ~1200 px o grid pode
  rolar na horizontal mais que a amostra. As ações continuam fixas à direita.
- A lista agora é só escura (o botão de tema claro não a afeta; D-07 = c).
