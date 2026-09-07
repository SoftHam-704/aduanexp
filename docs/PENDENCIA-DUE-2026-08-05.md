# DU-E — travou no UAT com o João (05/08/2026)

> **Anotado a pedido do dono para retomar na madrugada.** Nada foi alterado no módulo DU-E.
> Objetivo da próxima sessão: **simplificar**. Hoje o fluxo confunde e chega a um beco sem saída.

## O que aconteceu

Tentaram registrar a DU-E, "ficou muito confuso" e apareceu mensagem de **processo em andamento**.

## Causa raiz (diagnosticada, não suposta)

Existem **9 DU-Es em RASCUNHO** no tenant `colorado`, criadas entre **20:14 e 20:16** — uma por
processo, em sequência de segundos. Elas ficaram **amarradas às NF-es que cancelamos às 20:33**:

| processo (hoje) | DU-E | NF-e vinculada |
|---|---|---|
| 17324 … 17332 | RASCUNHO | 17314 … 17322 — todas **CANCELADAS** |

O bloqueio vem deste índice:

```sql
unq_due_processo_viva  UNIQUE (processo_id)
  WHERE status NOT IN ('REJEITADA','ERRO','CANCELADA_PELO_EXPORTADOR',
                       'CANCELADA_POR_EXPIRACAO_DE_PRAZO','CANCELADA_PELA_RFB',
                       'CANCELADA_PELA_RFB_A_PEDIDO_DO_EXPORTADOR')
```

**`RASCUNHO` não está na lista de "mortos"** → conta como DU-E VIVA. Qualquer tentativa de criar
outra DU-E para o mesmo processo bate no unique e volta 409
`DUE_ATIVA_EXISTENTE` — *"Já existe DU-E ativa para este processo"*.

> ✅ **CORREÇÃO (05/08, mesma noite):** eu havia escrito aqui que *"não existe caminho na tela
> para descartar o rascunho"*. **Estava errado** — o botão existe (ícone de lixeira na listagem,
> `DuePage.tsx:114`) e `DELETE /due/:id` aceita RASCUNHO/REJEITADA/ERRO sem número. A anotação
> foi feita por dedução a partir do índice, sem abrir a tela. Lição: não descrever ausência de
> recurso sem procurar por ele.

**A causa real do "muito confuso" era outra, e foi encontrada depois:** `processosElegiveis`
removia da lista de "Nova DU-E" todo processo que já tivesse DU-E viva. Criados os 9 rascunhos,
a tela de criação ficou **VAZIA** — os processos sumiram e nada dizia por quê. O rascunho que os
escondia estava noutra tela.

Obs.: a mensagem de `due.controller.ts:500` (*"Registro já em andamento… duplo clique?"*) é OUTRA
e não é esta — aquela exige status fora de RASCUNHO. Se ela também apareceu, há um segundo caminho
a investigar. O texto "duplo clique?" induz o operador a achar que a culpa foi dele.

## Feito na mesma noite (05/08)

1. ✅ **Processo com DU-E não some mais da lista.** Aparece marcado `JÁ TEM · <status>` e o
   clique **abre** a DU-E existente em vez de tentar criar outra. Era o filtro invisível que
   causava a tela vazia — antipadrão explícito no corpus de BI (`U3 §8`).
2. ✅ **Mensagens viraram instrução.** `REGISTRO_EM_ANDAMENTO` não diz mais "(duplo clique?)" —
   diz o que fazer (consultar; resolver dúvida se ficou presa). `DUE_ATIVA_EXISTENTE` aponta o
   caminho: abrir a DU-E do processo ou excluir o rascunho antigo.
   Mesmo princípio já aplicado à rejeição 204/539 da NF-e: **erro que não orienta é erro pela metade.**

⚠️ **Não exercitado:** o caminho `JÁ TEM` exige NF-e autorizada + rascunho. Como as 10 notas
estão canceladas, a lista de elegíveis está (corretamente) vazia. **Validar ao reemitir.**

## Ainda em aberto

1. **Rascunho deve seguir a NF-e vigente do processo.** Hoje congela o `nfe_saida_id` da criação;
   se a nota for cancelada e reemitida, aponta para documento morto. Ou se re-vincula sozinho, ou
   fica inválido explicitamente. **É o que fez os 9 rascunhos virarem lixo hoje.**
2. **`RASCUNHO` conta como "viva"** no `unq_due_processo_viva`. Com a lista corrigida o impasse
   deixa de ser invisível, mas a pergunta permanece: rascunho que nunca saiu daqui deveria mesmo
   bloquear? (Ver evidência: os 9 tinham `xml_enviado`, `numero`, `ruc` e `json_retorno` todos
   nulos — nunca tocaram o Portal.)
3. **Quantos passos até registrar** — levantar com o João onde ele perdeu o fio. A correção de
   hoje ataca a causa que ficou provada; o resto do fluxo ainda não foi observado em uso.

## Limpeza pendente (decidir antes de reemitir as notas)

Os 9 rascunhos são lixo: apontam para notas canceladas. Quando as 9 NF-es forem reemitidas nos
processos 17324–17332, esses rascunhos continuarão bloqueando. **Provavelmente devem ser apagados**
— mas não toquei neles sem decisão do dono.

```sql
-- NÃO EXECUTADO — para avaliar na retomada
DELETE FROM colorado.due
 WHERE status = 'RASCUNHO' AND numero IS NULL
   AND nfe_saida_id IN (SELECT id FROM colorado.nfes_saida WHERE status = 'CANCELADA');
```

## Contexto

O backend da DU-E (Fases A–E) está completo e deployado; ver `docs/DUE_BLUEPRINT.md`,
`db/due_fase3_tenant.sql` e a memória `[[due_blueprint_fase3]]`. A DU-E real
`26BR0014042272` foi **cancelada pelo despachante** hoje, porque o país do importador saía
"Estados Unidos" — ver `[[exportacao_real_2026-08-05]]`.

---

# 📌 PENDÊNCIAS ADICIONAIS (anotadas em 06/08/2026)

## 1. 🔴 Pgpool satura e derruba a emissão fiscal

Durante a emissão real das 9 NF-es, a porta 12998 recusou conexão. O dono reiniciou o **Pgpool
4.6.5** e voltou. Suspeita dele: o Curador da IRIS publicando novas especialidades no mesmo cluster.

**Descoberta que corrige a suposição anterior da casa:** a porta 12998 é o **Pgpool**, não o
Postgres. Todas as linhas de `pg_stat_activity` vêm de `10.100.33.74` (o próprio pooler), sem
`application_name` — não dá para identificar o app culpado por ali, e **o `idleTimeoutMillis` do
AduanExp não controla essas conexões**. Os pools do app já estão enxutos (5/4/3, idle 20 s);
apertar mais **não é a alavanca**.

A alavanca é a config do Pgpool (infra/painel): `num_init_children × max_pool` é o teto real de
conexões abertas no Postgres. Os `SHOW` desses parâmetros não respondem pela 12998 — precisam da
porta de administração.

**O que está em jogo:** emissão fiscal em produção dependendo de um pooler que outro sistema pode
saturar. O motor é resiliente (reserva antes de transmitir, índice único, `acbr_id` anti-órfão),
mas a experiência para o operador é um erro de banco cru no meio de uma transmissão à SEFAZ.

**Encaminhamentos possíveis** (decisão do dono): revisar o dimensionamento do Pgpool · reservar
conexões para o fiscal · ou separar o banco do AduanExp do cluster compartilhado.

## 2. `BaseRepository` não filtra `ativo`

Vale para **todos** os cadastros (clientes, fornecedores, veículos, motoristas, transportadoras):
desativar um registro **não o remove da tela**, porque `list()` faz `SELECT *` sem filtro. Foi o
que fez o dono ver duas COLORADO TRANSPORTES em 05/08. Resolvido pontualmente lá (removendo de
fato), mas o comportamento continua em todo o resto.

## 3. Código ANTT (RNTRC) fora do DANFE

A ACBr recusa `RNTRC` dentro de `veicTransp` (400 `InvalidJsonProperty`, tipo `TVeiculo`), embora
o layout NF-e 4.00 preveja o campo (X21). Removido em 06/08 para destravar a emissão. Some-se que
**o caminhão da operação é paraguaio e não tem RNTRC** (registro da ANTT é brasileiro) — o campo
provavelmente ficava vazio no legado também. **Confirmar com o operador** se o Código ANTT é
preenchido nos caminhões brasileiros antes de investir em achar onde a ACBr aceita o dado.

## 4. Impressão da CC-e nunca exercitada

`nfe_eventos` está zerada. O caminho (registrar → DACCe em PDF) foi implementado em 05/08 e nunca
rodou de verdade — o campo em que a ACBr devolve o id do evento é o único ponto não confirmado.
A resposta crua fica gravada em `nfe_eventos.resposta` justamente para diagnosticar na primeira vez.
