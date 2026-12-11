# success.md — o que faz ESTE War Game ser bom

> Critério de qualidade do próprio plano. Se algum item falhar, o plano ainda não libera execução.

## Um War Game bom tem
- [x] Fases claras (F0–F8), cada uma com o que É e o que NÃO é feito.
- [x] Riscos reais e específicos (R-01 a R-30), com probabilidade, impacto e dono da decisão: impresso via `dom-pdf`,
      `DataGrid` compartilhado, número do painel, placa com hífen, retrato `mic_veiculos`.
- [x] Caminho de recuperação por modo de falha; rollback por commit, por escopo (`.id-raiz`) e por chave (painel).
- [x] Critério de saída, de aborto e orçamento (tokens, chamadas, tempo, tentativas) em toda fase.
- [x] Tabela mestra de riscos completa (seção 14 do `WAR-GAME.md`).
- [x] Instruções para executor FRIO (seções 18 e 19) e despacho (modelo, esforço) por fase.
- [x] Controle de versões: `versions/war-game-v1.md`. Nenhuma versão é sobrescrita: a próxima é v2.
- [x] `ledger.md` com todo indefinido virado pergunta (B-01 a B-15) e decisões D-01 a D-16 com recomendação.
- [x] Inventário de TODAS as telas (seção 8), mapa de tokens (seção 9), adotar/NÃO adotar (seção 10), "o painel" nos
      dois sistemas (seção 7), dissecação do efeito "obra-prima" com arquivo de origem e custo (seção 6).

## Específico deste projeto (reprova se faltar)
- [x] Nenhuma fase altera formulário impresso. Gabaritos da F0 provam isso a cada fase com impresso.
- [x] Piso de 12px preservado (D-06), rolagem só interna (R-03), grids ordenam e redimensionam, abas e atalhos
      protegidos (R-04, R-05).
- [x] Nenhum indicador inventado no painel (seção 7 + D-16 + R-08/R-09).
- [x] Fontes só do pacote; licença da Satoshi respeitada (R-17, F7).
- [x] Nada de bloqueio novo (R-30).
- [x] 1ª amostra = painel, justificada pelo inventário (seção 7, fim).

## Os NÃOs (se qualquer um foi violado, reprova)
- [x] NÃO executou nada / NÃO escreveu código de produção (só arquivos desta pasta).
- [x] NÃO instalou pacote, NÃO rodou build nem deploy, NÃO tocou no banco, NÃO abriu `.env`.
- [x] NÃO assumiu caminho feliz (suposição pessimista e contra-ação em toda fase).
- [x] NÃO escondeu incerteza (B-\* no ledger; hipóteses marcadas como hipótese, ex.: hífen da cosmos).
- [x] NÃO criou plano genérico (cada item cita arquivo e linha).
- [x] NÃO misturou planejamento com execução.
- [x] NÃO deixou decisão D-\* para a IA.

## Gate humano final (Metade 2 só começa quando todos forem verdade)
- [ ] D-\* da fase a executar aprovados por escrito e registrados no ledger.
- [ ] B-10 (branch) e B-11 (rollback de publicação) respondidos antes da 1ª publicação.
- [ ] `revisor` auditou o plano (toca impressos e tela inicial de produção).
- [ ] Humano registrou o gate no ledger.
