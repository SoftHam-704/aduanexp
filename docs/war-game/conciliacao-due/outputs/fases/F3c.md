# F3c — correção pós-auditoria da F3 (achados 1 e 3)

NÃO publicado, sem commit. Testes só no tenant `softhamdev`, Portal sempre injetado (0 chamada real).

## O que mudou
- **Achado 1 (PROPOSTA superada)** — `due-conciliacao.ts` (`adotarConciliacao`): dentro do lock/transação, logo após a guarda de estado, se existir linha do MESMO `numero_portal` com `COALESCE(consultado_em, criado_em)` maior e resultado informativo diferente de PROPOSTA (exclui ADOTADA, JA_ADOTADA, LIMITE, SEM_CREDENCIAL, ERRO_PORTAL, EXPIRADA), marca a linha EXPIRADA e devolve `falha('EXPIRADA')` sem adotar.
  `due-conciliacao-lote.ts` (`adotarLote`): `DISTINCT ON (numero_portal)` agora sobre linhas de QUALQUER resultado (ordem `consultado_em DESC`); só adota se a última for PROPOSTA.
- **Achado 3 (D-14)** — `adotarLote(db, lote, numeros?, { forcar })`: soma as últimas linhas não-PROPOSTA (sem contar NUMERO_JA_LOCAL, JA_ADOTADA, ADOTADA); se > 3 e sem `forcar`, devolve `parado='RECUSADO'` com mensagem, nenhuma adoção. `ensaioLote` acrescenta AVISO quando passa de 3 (o resumo por resultado já era impresso). Nova flag `--forcar-nao-adotaveis` (só com `--adotar`). `scripts/conciliar-dues.ts` passa a flag e sai com código 5 em RECUSADO.
- Nenhum bloqueio na tela do operador; a recusa é só do script administrativo.

## Testes (due-conciliacao.check.ts, só acrescentados)
Antes: 77 verdes. Depois: **87 verdes, 0 falha** (C1 CANCELADA, C2 DIVERGENTE, C3 PROPOSTA mais nova, C4 caminho normal, D1 4 recusa, D2 3 adota, D3 flag adota, D4 JA_LOCAL/JA_ADOTADA não contam, D5 aviso no ensaio, D6 flag).

## Desvio / decisão
- A superação em `adotarConciliacao` NÃO considera PROPOSTA mais nova (o teste existente 11 adota a antiga e espera JA_ADOTADA com a mais nova — asserção não editada). A proteção contra PROPOSTA antiga vs. nova está no `adotarLote` (só a última), conforme o item (b)/(c3) do pedido. Adoção direta de uma PROPOSTA antiga com outra PROPOSTA mais nova segue possível (resíduo aceito: ambas são consultas válidas do Portal).
- ADOTADA/JA_ADOTADA/LIMITE/ERRO_PORTAL mais novos não superam (ADOTADA já cai em JA_ADOTADA/NUMERO_JA_LOCAL pela checagem de DU-E local).
- ADOTADA também não conta como "não adotável" (reexecução idempotente do lote).
