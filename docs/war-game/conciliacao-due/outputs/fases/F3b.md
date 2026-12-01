# F3b — lote, rotina e reversão da conciliação da DU-E (fechamento)

## Arquivos
- backend/scripts/conciliar-dues.ts (novo) — script de lote/rotina/reversão
- backend/src/modules/due/due-conciliacao-lote.ts (novo) — ensaio, adotarLote, reverter (reverterLote), rotina, trava por tenant, impressão
- backend/src/modules/due/due-conciliacao.ts — reverterLote, janelaReservada etc.
- backend/src/modules/due/consultar-dues-limite.harness.ts (novo) — arnês do teste 18 no consultar-dues
- backend/scripts/consultar-dues.ts — SOMENTE LEITURA do LIMITE (tolera 42P01/42703; preenche pessoasBloqueadas)
- backend/src/modules/due/due-conciliacao.check.ts — testes 18a–f, 19, 25a–j, 26a–f, 27, 28, S1–S12, R1–R6
- backend/src/modules/due/due.check.ts — apenas o hint `/*NO LOAD BALANCE*/` em 21 SELECTs de verificação

## Flags do script (sem segredos)
- `--tenant <schema>` obrigatório. Sem `--lote`: modo rotina (só roda se config_due.conciliacao_modo ≠ DESLIGADA; pg_try_advisory_lock por tenant; ≤20 chamadas/execução, ≥5 s).
- `--lote L --numeros arq.txt --ensaio` — consulta por número (≤36 chamadas/janela, 9 s entre chamadas) e registra PROPOSTA.
- `--lote L --adotar [--numeros arq.txt]` — adota as PROPOSTA do lote (0 Portal; aborta no 1º problema).
- `--lote L --reverter [--numeros arq.txt]` — reverterLote em uma transação (recusa nas janelas 08/09 UTC).
- Recusa DUE_MOCK; PARA no 1º PUCX-ER1001/PLAT-ER2033 (LIMITE persistido com hash); saída nunca traz Client-Id/segredo/chave de 44 dígitos.

## Causa do R3 (bug do CÓDIGO)
A rotina (cadência) excluía NF-e "já tentada" só por `due_conciliacao.nfe_saida_id = ns.id`. Uma DU-E achada a partir da semente NF-e A cobre também a NF-e B; B não tinha linha própria e era reconsultada minutos depois (violando D-01). Conserto em due-conciliacao-lote.ts: o NOT EXISTS agora também considera `dc.chaves_locais ? ns.chave_acesso` (jsonb), isto é, NF-e coberta por tentativa recente. Asserção intacta.

## Instabilidade do due.check
Reproduzida (1 em 3 rodadas antes: 6i; antes 6f/6j): as verificações liam via pgpool com balanceamento (réplica atrasada após UPDATE do próprio teste). Acrescentado `/*NO LOAD BALANCE*/` nos 21 SELECTs de verificação restantes; nenhuma asserção editada. Depois: 3 rodadas verdes. Risco residual: leituras sem hint dentro do controller (fora do escopo) poderiam, em tese, ainda atrasar.

## Resultados
- Antes: due-conciliacao.check 76 verdes + 1 falha (R3). Depois: 77 verdes, 0 falha (sem DUE_MOCK, tenant softhamdev).
- due.check (DUE_MOCK=1): antes 1 falha em 3 rodadas; depois 75/75 em 3 rodadas.
- siscomex.client.check: TODOS OS CENÁRIOS OK. `npx tsc --noEmit` limpo.
- Build: tsconfig inclui scripts/**; `tsc --outDir` temporário gerou conciliar-dues.js e consultar-dues.js; dist/ está no .gitignore.

## Desvios / lacunas
- Nenhum teste faltante identificado (reverter 2×, parcial, janelas UTC, modos --ensaio/--adotar/--reverter e rotina já cobertos).
- Zero chamadas ao Portal real, nada em tenants reais, sem commit, crontab não tocado (F6).
