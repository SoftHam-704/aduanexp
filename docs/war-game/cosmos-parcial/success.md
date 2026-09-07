# Success — como saberemos que deu certo

## O teste de uma frase
O gerente abre o Hub de manhã e, **sem perguntar a ninguém**, sabe quais notas de entrada têm resto
a exportar e quanto tempo falta — mesmo quando o resto é miudeza.

## Critérios objetivos

| # | Critério | Como medir |
|---|---|---|
| S-1 | Nenhum tenant de teste consegue emitir em produção | `SELECT ambiente, producao_liberada FROM config_emitente` no `softhamdev` → `2, false` |
| S-2 | A soma dos estados fecha com o comprado, item a item | consulta de auditoria §9 do WAR-GAME → `quebradas = 0` |
| S-3 | Nota parcialmente exportada aparece **separada** de nota intocada | conferência visual no Hub da Colorado (hoje: 1 parcial, 4 intocadas) |
| S-4 | Mercadoria prometida a processo sem NF-e autorizada **não some** do radar | processo `17323` da Colorado precisa aparecer em algum lugar do painel |
| S-5 | O aviso não vira ruído | o dono continua olhando o card depois de uma semana |
| S-6 | Cosmos só emite depois do checklist | `producao_liberada` só vira `true` com L-04 e L-05 respondidos |

## Como saberemos que deu ERRADO

- O card de parcial acende para todas as notas → virou o card da DU-E de novo (o que nunca dá boa notícia).
- A soma dos quatro estados não fecha em algum item → o painel está mentindo, e mentira em prazo
  fiscal é pior que ausência.
- O gerente pergunta "mas essa nota já foi exportada?" olhando para o painel → o aviso não comunicou.
