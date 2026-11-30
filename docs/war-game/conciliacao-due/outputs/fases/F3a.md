# F3a — Adoção enxuta, rotas, interface mínima e testes — 30/11/2026

Tenant dos testes: `softhamdev` (constante TENANT nos dois checks). Portal: 0 chamadas reais (ChamarPortal injetado). Nenhum acesso a servidor, nenhuma escrita em tenant real.
D-* conferidos como aprovados: D-06, D-07, D-08, D-11, D-12, D-13, D-16, D-19, D-20, D-21, D-22 (D-10: nenhum bloqueio novo).

## Arquivos por função
- `backend/src/modules/due/due-conciliacao.ts` (NOVO): `consultarConciliacao` (POR_NOTA por cobertura de sementes e POR_NUMERO), `adotarConciliacao`, `limiteVigente`, `hashPessoa`/`pessoaHashDoTenant` (para a F3b/consultar-dues usar o MESMO hash), handlers HTTP e schemas zod.
- `backend/src/modules/due/due.routes.ts`: `POST /conciliacao/consultar` e `/conciliacao/adotar`, com `validate(zod)`, registradas ANTES de `/:id`, sem `requireRole` (mesmo papel do Informar).
- `backend/src/modules/due/due.controller.ts`: só `export` em `httpErr, Qr, SQL_NFES_BASE, sqlNfeLivre, vivosDe, chamarPortalReal, RE_NUMERO_DUE, adotarNoRascunho`; origem `'CONCILIACAO'` acrescentada a `transmitidaAqui` e a `SQL_TRANSMITIDA_AQUI`; `listDue` com fallback de LEITURA do valor (soma `json_consulta.itens[].valorDaMercadoriaNaCondicaoDeVenda` só quando `due_itens` está vazio; nada criado).
- `frontend/src/modules/due/pages/DuePage.tsx`: rótulo do botão e do texto de ajuda "Procurar e trazer do Portal" (só o rótulo).
- `db/due_conciliacao_unico_adotada_2026-11-30.sql` (NOVO): `CREATE UNIQUE INDEX IF NOT EXISTS uq_due_conciliacao_adotada_numero ON due_conciliacao (numero_portal) WHERE resultado = 'ADOTADA'`, com guardas (public, réplica, tabela ausente, duplicata prévia) e `lock_timeout` 3 s. **Aplicado SÓ no softhamdev** (2 execuções, idempotente). Colorado, cosmos e aquidaban NÃO tocados (F3.5, via dba).
- `backend/src/modules/due/due-conciliacao.check.ts` (NOVO): 41 verificações cobrindo os testes 1–24, 27 e 28.

## Como a adoção ficou (resumo)
Ambiente `'producao'` literal; chave por `carregarChave(db,'producao')`; LIMITE vigente (hash do Client-Id) lido antes de cada GET; advisory lock por número → `FOR UPDATE` na linha → guarda de estado (só PROPOSTA avança; ADOTADA = sucesso idempotente sem gravar) → recusa de ambiente/validade (D-20: 24 h AVERBADA_*, 30 min demais → EXPIRADA) → prova de JA_ADOTADA (due viva de produção com as mesmas NF-e) ou NUMERO_JA_LOCAL → revalidação `SQL_NFES_BASE ... FOR SHARE OF ns` + igualdade de conjuntos (CONFLITO_NFE) → titulares (rascunho exato / RASCUNHO_PARCIAL / conflito) → `FOR UPDATE` em `processos` + `normalizarNumeroDue` (CONFLITO_NUMERO) → RASCUNHO (via `adotarNoRascunho`) ou NOVA (INSERT due + due_nfes) → `espelharNumeroDue` → `aplicarConsultaDueTx` → evento `ADOTADA_POR_CONCILIACAO` → UPDATE da linha com `adotada_em = now()`. 23505: rollback, nova transação, JA_ADOTADA só com prova, senão CONFLITO_INDICE (ramo NOVA) ou RASCUNHO_PARCIAL (ramo RASCUNHO).

## Resultados
- `due-conciliacao.check.ts`: 41 verdes / 0 falhas, SEM o índice único (1ª rodada) e COM o índice (rodadas seguintes, 3 execuções).
- `due.check.ts`: antes 75 verdes (F1); depois 75 verdes. Nenhuma asserção editada (arquivo não foi tocado). Houve 1 execução isolada com `6f` vermelho (XML da retificação) sem qualquer relação com o diff: o :12998 é pgpool com balanceamento e o teste lê logo após escrever; as execuções seguintes voltaram a 75/75. Não editei o teste. Recomendo o coordenador tratar como flake pré-existente.
- `siscomex.client.check.ts`: "TODOS OS CENÁRIOS OK".
- `npx tsc --noEmit` backend: limpo. Frontend `npx tsc --noEmit -p .`: limpo.
- Rodadas de teste do check novo: 5 (1ª sem índice; aplicação do índice; 2ª com índice com falha só no teste 17 por leitura em réplica atrasada; correção no teste; 3 verdes). Tentativas: 1 (sem retrabalho de spec).

## Desvios e decisões em lacunas da spec
1. **Retorno de `consultarConciliacao`**: `{linhas, chamadas, parado, puladas}`. `orcamento = {max}` (teto de GET da execução). Spec não definia o formato.
2. **Bloqueio já vigente**: devolve linha `LIMITE` em memória (`id: null`) e NÃO grava outra linha (a existente é o registro). Só o primeiro PUCX-ER1001 grava LIMITE (1 h → 6 h → 24 h pela reincidência em 48 h). PLAT-ER2033, 401/403 e erro inesperado gravam ERRO_PORTAL e param a execução.
3. **Botão**: orçamento de 10 chamadas por hora (D-01) calculado somando `chamadas` das linhas BOTAO da última hora; sem saldo → HTTP 429. Não é bloqueio de digitação/salvamento/impressão/emissão.
4. **POR_NUMERO com número já local**: NUMERO_JA_LOCAL com 0 chamadas (antes de ir ao Portal). JA_ADOTADA é decidido com prova: no `adotar` (linha PROPOSTA duplicada) e no pós-23505, e também na consulta POR_NOTA quando o DTO cai numa DU-E já local com as mesmas NF-e.
5. **Classificação de titulares** já na CONSULTA (e refeita no ADOTAR): RASCUNHO exato (só `status='RASCUNHO'`, sem número, mesmo conjunto de chaves, de produção) → `tipo_previsto RASCUNHO`; rascunho(s) diferentes → RASCUNHO_PARCIAL; qualquer outra DU-E viva de produção → CONFLITO_NFE. Validação nunca entra (`vivosDe` filtra por ambiente).
6. **"Igualdade de conjuntos"**: achadas = chaves do Portal, uma por processo (o predicado `SQL_NFES_BASE` já garante "última NF-e do processo"; duas NF-e do Portal no mesmo processo viram DIVERGENTE na consulta e CONFLITO_NFE na adoção).
7. **`numero_due_anterior`** guarda `atualizado_em` como TEXTO com microssegundos (`atualizado_em::text`), para a reversão da F3b restaurar sem perder precisão (JS Date perderia).
8. **`DUE_MOCK`** recusa em `consultarConciliacao` E em `adotarConciliacao` (409, `errorCode DUE_MOCK_ATIVO`), pois adotar um DTO simulado é igualmente indevido.
9. **`origem 'CONCILIACAO'` adicionada às duas listas** (`transmitidaAqui` e `SQL_TRANSMITIDA_AQUI`) como defesa (a retificação já era bloqueada por `xml_enviado` NULL); teste 21 confirma 409.
10. **Teste 12 (corrida)** é simulado: o proxy lança um 23505 sintético no `INSERT INTO due_nfes` e o rascunho concorrente é criado DEPOIS do rollback (o `FOR UPDATE` em `processos` impede um createDue real de inserir `due_nfes` no meio da transação). Prova a releitura/classificação pós-23505, não a corrida física.
11. **Teste 17/leitura em réplica**: o check envolve o `db` com `/*NO LOAD BALANCE*/` em SELECTs de teste. O código de produção só usa a dica nas leituras que precisam do primário (lock, limite, estado local); `carregarChave` segue como estava.
12. Fixtures do check: processos 999911/999912, memorando 999911, CRT `DUECONC-CRT`, fatura `DUECONC/2026`, números `26BR00000005xx`/`26BR00000006xx`; chave de produção fictícia gravada em `config_due` do softhamdev durante o teste e RESTAURADA no `finally` (valor original salvo no início).
13. Telas: o detalhe da DU-E adotada já funcionava com `due_itens` vazio (usa `itens_portal`); nenhuma mudança no frontend além do rótulo. O teste 1g confirma pelo backend; não rodei o app no navegador.

## O que ficou para a F3b
- `backend/scripts/conciliar-dues.ts` (flags `--tenant --lote --numeros --ensaio --adotar --reverter`, `flock`, modo rotina) e `reverterLote` (testes 25 e 26).
- Leitura do LIMITE em `consultar-dues.ts` (`pessoasBloqueadas`) e a parte "inclusive no consultar-dues" do teste 18. Usar `pessoaHashDoTenant`/`hashPessoa`/`limiteVigente` exportados aqui.
- Aplicação do índice único nos 3 tenants reais (F3.5, via dba) e deploy.
- A reversão deve marcar a linha como REVERTIDA (libera o índice único) e usar `numero_due_anterior[].atualizado_em` (texto) e `estado_anterior_due` (jsonb) gravados pela adoção.
