# Fase 7 — fontes no pacote + correção da devolução (11/12/2026)

Sem commit, push, deploy, DDL ou escrita no banco. Nenhum download nem pacote instalado.

## Tarefa 1 — devolução: NÃO implementada (condição de parada)

O risco existe: `conferir()` e `emitir()` usam `salvoId || await salvar()`, e o que muda depois de salvar é ignorado.
A regravação pedida (apagar + criar) não é segura com o backend atual. Nenhum código foi alterado.

**(a) Numeração.** Criar o rascunho (`POST /devolucao`) não reserva nem consome número. O número só é consumido
em `emitir` (`proximoNumero`).

**Por que a regravação não é segura:**
1. `DELETE /devolucao/:id` só bloqueia AUTORIZADA, PROCESSANDO e CANCELADA. Havendo só **REJEITADA**, executa
   `DELETE FROM nfes_saida` e apaga motivo, payload, `acbr_id` e o rastro dos números pulados (204/539), que o próprio
   `devolucao-emissao.ts` declara que "FICAM gravadas". Corrigir depois de rejeitada é o caminho mais comum de edição.
2. `salvar()` engole a falha do `DELETE` e faz o `POST` assim mesmo. Se a devolução já está AUTORIZADA ou
   PROCESSANDO (409), nasce um **segundo rascunho** da mesma devolução, que pode ser emitido (documento duplicado).
   Hoje `emitir` está protegido porque reusa o `salvoId` (409); com regravação automática deixaria de estar.

**Isso já acontece hoje pelo botão "Salvar rascunho" (e Ctrl de salvar):** apaga o histórico de rejeição, duplica
quando o `DELETE` é recusado e, se o `DELETE` passa e o `POST` falha, deixa o `salvoId` apontando para rascunho apagado.

**(b) Reabertura.** Restaura os valores gravados: itens selecionados, quantidades, CFOP, observações, transporte e XML.
Só o campo "percentual" volta a 100 (não é gravado e não altera nada sem o operador mexer nele).

**Alternativa proposta (precisa de aprovação; sem DDL):**
- `PUT /devolucao/:id`: numa transação, trava a linha de `vendas_locais`, recusa (409) se houver nota AUTORIZADA,
  PROCESSANDO ou CANCELADA, atualiza o cabeçalho e substitui os itens. Não toca em `nfes_saida`. O id não muda: some o
  problema do id órfão, da duplicação e da perda de histórico.
- Frontend: guardar a foto `JSON.stringify({ xml, sel, obs, tr })` do último salvamento (na reabertura, a foto do
  formulário restaurado); `salvar()` usa `PUT` quando há `salvoId`; `conferir`/`emitir` só regravam se a foto mudou.
- A trava da emissão (`ativa`) deve olhar a mesma linha travada, para um `PUT` não correr junto com uma emissão.

## Tarefa 2 — fontes

### Feito
- `frontend/src/modules/sobre/sobre.css`: `@font-face` locais com os mesmos nomes e pesos que vinham do Google
  (`Inter` 300/400/500/700 e `JetBrains Mono` 400/500; subconjuntos latin e latin-ext), apontando para os woff2
  variáveis de `@fontsource-variable` já instalados.
- `frontend/index.html`: o link do Google da Sobre agora pede só `Syne`. Saíram `Inter`, `JetBrains Mono` e `Sora`
  (Sora não é usada em lugar nenhum).
- `frontend/public/fonts/inter/LICENSE-OFL.txt` e `frontend/public/fonts/jetbrains-mono/LICENSE-OFL.txt` (copiadas do
  pacote). A Satoshi já era local, com licença; o arquivo não foi tocado.

Folhas impressas e janelas `window.open`: nada mudou (usam Arial/Times; nenhuma usa as famílias movidas). O
`dom-pdf` escolhe Courier/Helvetica/Times pelo nome da família, e nenhum nome mudou.

### Falta arquivo (ficaram vindo do Google, sem alteração)

| Família | Pesos (normal) | Fonte oficial (OFL 1.1) | Tamanho aprox. (woff2, latin + latin-ext) | Onde é usada |
|---|---|---|---|---|
| IBM Plex Sans | 300, 400, 500, 600, 700 | github.com/IBM/plex (ou npm `@fontsource/ibm-plex-sans`) | ~200 KB | `--ae-font-sans` (`DS/tokens/typography.css`), `HubPage.tsx` |
| IBM Plex Mono | 400, 500, 600 | github.com/IBM/plex (ou npm `@fontsource/ibm-plex-mono`) | ~80 KB | `mono` em `CrtPage`, `FaturaPage`, `MicPage`, `RelatoriosPage` (folha), `HubPage`; fallback em `DataGrid` e `FichaShell`; `--ae-font-mono` |
| Syne | 700, 800 | github.com/bonjour-monde/syne-typeface (ou npm `@fontsource/syne`) | ~60 KB | página Sobre (`sobre.css`) |

Tamanhos são estimativas. Referências mantidas: `frontend/index.html` (2 `preconnect`, link do Plex, link da Syne) e
o `@import` de `DS/tokens/fonts.css`. Com os arquivos no repositório, o resto é `@font-face` com os mesmos nomes e a
retirada dessas linhas.

Os HTML de maquete em `DS/*.dc.html` e `docs/_superseded/` também citam o Google, mas não entram no sistema.

## Critérios
- `npx tsc --noEmit` (frontend): OK. Backend não foi alterado.
- `vite build` para pasta temporária (fora de `dist`): OK; as 12 faces saem apontando para arquivos do pacote e as
  licenças são copiadas.
- Critério da F7 "zero requisição externa": **não atingido** (IBM Plex e Syne, falta de arquivo).
- **Não verificado em navegador:** aparência da Sobre. Conferir ao abrir (pesos de Inter e JetBrains Mono).
