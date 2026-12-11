# Fase 6, lote A — login, e-mails, revisão de proprietários, barra de status, IRIS e rotas sem tela (11/12/2026)

Situação: **implementado; falta a verificação visual** (capturas) e o OK do dono. Sem commit, push ou deploy.

## Arquivos (em `frontend/src/`)
- `modules/auth/pages/LoginPage.tsx` — `.id-raiz`. "ADUAN" ficava preto porque o texto (HTML, não imagem) não tinha cor
  definida; agora é branco, e "Exp" segue no verde da marca. Ícone do logo sem alteração. Janela baixa: rola só a
  região do login.
- `modules/email/pages/EmailsPage.tsx` — identidade no modelo da lista do MIC; abas viraram pílulas; selos de situação.
- `modules/cadastros/proprietarios/RevisaoProprietariosPage.tsx` — identidade; abaixo de 760 px de área, lista em
  cima e decisões embaixo.
- `shared/components/layout/StatusBar.tsx` — identidade; esconde itens por largura (container query).
- `shared/components/iris/IrisModal.tsx` — só a pele (fundos, bordas, letra, âmbar). Avatar, verde-água e
  comportamento iguais.
- `shared/components/iris/IrisButton.tsx` — cores e letra (o componente não é montado em lugar nenhum hoje).
- `App.tsx` — só o `ModulePlaceholder`.
- `shared/styles/identidade.css` — bloco `idl-`/`idb-` no fim.

## Ordem de sumiço na barra (largura da própria barra)
| Até | Some |
|---|---|
| 1440 px | Estação e Banco |
| 1180 px | data por extenso vira dd/mm/aaaa |
| 1000 px | CNPJ, "por" e o selo "Sobre" |
| 860 px | data |
| 620 px | relógio, textos "SoftHam" e "Tema" (ficam os ícones) |

Nome da empresa e "Atualizar versão" ficam sempre; o nome só ganha reticências se não couber de jeito nenhum.

## Checado
- `npx tsc --noEmit` no frontend: sem erros.
- Vite responde 200 para `App.tsx`, `EmailsPage.tsx` e `identidade.css`.
- Busca nos arquivos do lote: sem `#06243C`, `#FFD200`, IBM Plex ou `confirm(` (nenhuma tela do lote tinha `confirm(`).
- Pelo código: login, "Lembrar credenciais" e armazenamento, chamadas de API, `data-atalho`, `data-form-aba` e
  `useRecarregarAoVoltar` sem alteração.

## Não checado
- Nada em navegador: aparência, os degraus da barra (as larguras foram estimadas, não medidas), contraste real,
  teclado, IRIS aberta.
- `revisor` não é exigido no lote A.

## Decisões em lacunas
- A 1203 e 1366 px de largura, Estação e Banco deixam de aparecer (os menos importantes).
- IRIS: o verde-água é a identidade dela e ficou; fundos e letra passaram à identidade do AduanExp (o comentário
  antigo dizia que a paleta era igual em toda a frota).
- Login e revisão usam a borda de campo `--idc-campo-borda` (≥ 3:1).
- Textos abaixo de 12 px subiram para 12 px (D-06).
- Corpo do e-mail aberto continua em fundo branco (é o conteúdo de quem enviou).
- O erro do login passou ao âmbar da identidade.

## Fora do lote (visto, não alterado)
- `shared/components/AvisoNovaVersao.tsx` ainda usa navy e mostarda; não está no inventário.
