# WAR-GAME v2 — Saída Não-Exportação (Venda Local + Devolução)

> v2 · 2026-08-17 · **substitui a v1**, que superdimensionou o problema.
> v1 preservada em `versions/war-game-v1.md` (regra: nunca sobrescrever versão).

## Por que a v1 caiu

Três correções do dono derrubaram metade do plano anterior:

| v1 dizia | Realidade | Efeito |
|---|---|---|
| "`nfes_saida` recusa devolução — migration obrigatória" (F1) | `chk_nfes_saida_origem` **já aceita** `tipo='LOCAL' AND venda_local_id IS NOT NULL` | **D-04 morto.** Sem migration no CHECK |
| "Devolução é 4º destino do saldo" (F3) | Saída não-exportação **já é** o destino `INTERNO`, já contado em `v_saldo_entrada.qtd_vendida_interna` | **D-03 morto.** Sem view nova |
| "Devolução é classe de documento nova" | É **saída não-exportação** — mesmo nicho da venda local | Sem tabelas novas |
| D-08 em aberto (nota está no estoque?) | **Nota totalmente avulsa** — nunca deu entrada | Sem baixa de estoque neste caso |

**A lição:** eu tinha `tipo='LOCAL'` e `origem='INTERNO'` na frente, no mesmo DDL que li, e
concluí "só existe exportação" sem abrir o módulo de venda local. Grounding de schema não
substitui grounding de módulo.

## O achado que sobrou, e é o principal

**A rotina de venda local nunca foi construída.** Evidência:
- `vendas_locais` e `vendas_locais_itens` existem no DDL (Fase 1) — inclusive com **CFOP por item**
- `AppHeader.tsx:48` tem o menu "Vendas Locais" → `/exportacao/vendas-locais`
- **Não há** rota em `App.tsx`, **não há** `app.use('/api/vendas...')` em `app.ts`

O menu leva a lugar nenhum. Devolução não precisa de casa nova — precisa da casa projetada e
não construída. E a memória do projeto já registrava isso: *"Mercado interno: saldo não-exportado
→ Venda Local (vendas_locais) [2º caminho de baixa]"*.

## Objetivo revisado

Construir o módulo **Saída Não-Exportação**, com duas finalidades sobre a mesma estrutura:

| Finalidade | finNFe | CFOP | NFref | Pagamento | Estoque |
|---|---|---|---|---|---|
| **Venda local** | 1 | 5102/6102 | não | real | consome (`INTERNO`) |
| **Devolução de compra** | 4 | 6202 / 6411 | **obrigatória** | tPag 90 · vPag 0 | consome **se** a nota de origem estiver no sistema |

O caso ASTRA é devolução **avulsa**: emite referenciando a chave, sem tocar em estoque.

## Fases (revisadas)

**Fase 0 — Verdade fiscal (contador).** Inalterada da v1. Continua bloqueando: matriz
CFOP-origem→CFOP-devolução, IPI devolvido, ST, IBS/CBS, série. Ver `ledger.md` D-01.

**Fase 1 — Módulo de saída (backend).** `vendas_locais.finalidade` (`VENDA`|`DEVOLUCAO`) +
`chave_referenciada` para o NFref. Rotas `/api/vendas-locais`. Consumo de estoque **opcional**:
só quando houver `nota_entrada_item_id` vinculado. Migration mínima (2 colunas), não estrutural.
*NÃO será feito:* mexer no CHECK, na view ou no cadeado D-02/A-01.
*Saída:* CRUD gravando, com e sem vínculo de estoque; reconciliação inalterada quando avulsa.

**Fase 2 — Extrator de impostos do XML.** Inalterada da v1 e ainda necessária: F2 continua de pé
— `notas_entrada_itens` não guarda CST, `orig`, alíquota, ST, PIS/COFINS nem IBS/CBS. Na
devolução avulsa o XML nem está no banco: entra por **upload**, reusando o parser de
`compras.controller` (`parseNFe`).
*Saída:* golden test ao centavo contra a nota da ASTRA (18 itens, 2 grupos, ST + IPI).

**Fase 3 — Builder do payload.** Uma função, duas finalidades. Devolução: `finNFe 4`, `NFref`,
CFOP pela matriz, impostos espelhados com rateio, `pag 90/0`.
*Saída:* payload total e parcial batendo com `ICMSTot` da origem.

**Fase 4 — Emissão + baixa condicional.** Reusa o padrão de reserva/poll do `emitirNfe`.
Baixa só quando vinculada. Avulsa não toca `consumo_entrada`.

**Fase 5 — Frontend.** A tela `/exportacao/vendas-locais` que o menu já promete. Coluna Saldo no
modo vinculado; upload de XML no modo devolução avulsa.

**Fase 6 — Homologação → produção**, tenant a tenant. Inalterada.

## Riscos que permanecem

| # | Risco | Por que continua |
|---|---|---|
| R-01 | Imposto espelhado errado (ST/IPI) | **Crítico.** Não mudou nada aqui |
| R-05 | Parser cair em default e inventar imposto | Idem — falha explícita, nunca default |
| R-06 | Query lendo `nfes_saida` sem filtrar `tipo` | Devolução cria linha `LOCAL`; as 8 queries do F5 seguem expostas |
| R-08 | Devolução parcial não fechar o total | Rateio continua sendo rateio |
| R-12 | IBS/CBS na devolução | Reforma tributária obrigatória em produção |

Mortos na v2: R-03 (migration quebrar saldo) e R-04 (devolver item já exportado) — o primeiro
porque não há migration estrutural, o segundo porque no caso avulso não há estoque.

## Item aprovado fora do escopo original

**Detector de CFOP fora do enquadramento** — aprovado pelo dono nesta rodada. A nota da ASTRA
veio 6101/6401 (venda normal com ST) em vez de 6501/6502 (remessa com fim específico). O aviso
T3 já existe no preview de importação (`itens_fora_fim_especifico`); o que falta é ele valer
também para nota que chega pela **Distribuição DF-e**, antes de a mercadoria virar problema.
Item barato e provavelmente de retorno maior que o próprio módulo de devolução, se a causa
dominante de devolução no ramo for CFOP errado na origem.

## Próxima ação humana

1. **D-01 ao contador** (5 perguntas) — único bloqueio absoluto.
2. **D-05:** a devolução da ASTRA é total ou parcial, e o motivo é CFOP errado? Se for, avaliar
   com o fornecedor se o certo não é a ASTRA **cancelar e reemitir** com 6501.
3. **Confirmar o escopo da v1 do módulo:** só devolução avulsa (resolve o caso de hoje, menor
   entrega possível) ou já com venda local junto (fecha o menu órfão)?
