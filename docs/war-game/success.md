# success.md — o que faz este War Game ser BOM

> Peça exigida pela Seção 15 do prompt-mestre v2 (`estudos/war-game-pa-chat/06-ORDEM-war-game-v2-completa.md`).
> Não descreve o projeto — descreve **a qualidade do plano**. É a régua contra a qual o próprio
> war game é auditado, inclusive por outro agente que chegue frio.
>
> Rodada: pré-go-live do AduanExp · 2026-08-01.

---

## 1. Os critérios (um war game bom tem TODOS)

| # | Critério | Como se verifica | Status desta rodada |
|---|---|---|---|
| 1 | **Fases claras** | cada fase tem objetivo, o que NÃO será feito, ação→reação→contra-ação | ✅ Fases 0/1/2 |
| 2 | **Riscos reais**, não genéricos | cada risco tem cenário concreto, não "pode dar erro" | ✅ R-01..R-07 |
| 3 | **Caminhos de recuperação** | toda falha prevista tem "como recuperar" | ✅ |
| 4 | **Critérios de saída** | dá pra saber que a fase acabou sem perguntar | ✅ |
| 5 | **Condições de aborto** | dá pra saber quando PARAR e chamar humano | ✅ |
| 6 | **Tabela mestra de riscos** | probabilidade · impacto · detectar · recuperar · **quem decide** | ✅ |
| 7 | **Instruções pra executor frio** | agente sem contexto anterior consegue executar | ✅ (3 execuções provaram) |
| 8 | **Controle de versões** | `versions/`, nunca sobrescrever versão boa | ✅ *(corrigido em 01/08 — ver §4)* |
| 9 | **Ledger de bloqueios** | tudo indefinido tem pergunta endereçada ao humano | ✅ B-01..B-07 |
| 10 | **Armadilhas de ferramentas** | §11 do prompt-mestre | ✅ *(corrigido em 01/08)* |

## 2. Os NÃOs (violou um, o war game está quebrado)

Um war game bom **não**:

1. executa nada;
2. escreve código de produção durante o planejamento;
3. roda comandos, instala dependências, faz deploy;
4. altera banco, API, servidor;
5. **assume caminho feliz**;
6. esconde incertezas;
7. gera plano genérico;
8. pula riscos;
9. avança para implementação sem gate humano;
10. **sobrescreve uma versão boa**;
11. mistura planejamento com execução no mesmo passo;
12. **inventa fato ausente**;
13. deixa decisão `D-*` para a IA;
14. aceita autoaprovação do agente;
15. refina ao infinito (anti-loop: uma versão + **uma** revisão + parar).

## 3. Como esta rodada foi auditada contra a régua

- **Verificação adversarial:** o `revisor` (Opus, postura de refutar) recebeu os 8 achados
  críticos/altos do `arquiteto` e **derrubou um** (A-03) e rebaixou dois a PARCIAL (A-06, A-07).
  Um plano que não perde nenhum achado na refutação não foi refutado de verdade.
- **Manifesto de completude (2026-08-01):** depois de 6 alterações no mesmo controller, foi
  rodada uma varredura de 13 invariantes (as correções A-02/A-01/A-04 + travas T1/T2/T3) para
  provar que nenhuma correção posterior desfez uma anterior — **13/13 [OK]**. Método herdado da
  Fase 10.1 do estudo `formato-curso-v5` (o remédio contra whack-a-mole).
- **O UAT achou o que a revisão não achou:** o seletor de fornecedor sem CNPJ e a importação de
  XML sem trava não apareceram em nenhuma das três auditorias de código — apareceram no primeiro
  contato do dono com dados reais. É a lição-mãe do estudo aplicada: *"uma regra escrita na spec
  não basta; ela precisa ser testada contra geração real."*

## 4. Falhas do próprio war game (auto-crítica registrada)

Registradas porque esconder isso violaria o NÃO nº 6.

| Falha | Consequência | Corrigido? |
|---|---|---|
| Instrumento errado: era **auditoria**, não war game (PLY-004 diz que sistema quase-pronto se audita) | artefato saiu com forma de plano de construção | assumido; conteúdo é de auditoria |
| Relatórios dos agentes vieram **no chat**, não em arquivo | contraria a regra de ouro (preserva cache) | ⚠️ aberto |
| **`versions/` não existia** quando o dono aprovou D-01..D-03 | não havia para onde voltar | ✅ criado em 01/08 |
| **§11 (armadilhas de ferramentas) ausente** | metade dos erros do dia foram desse tipo | ✅ criada em 01/08 |
| **`success.md` e HTML** nunca criados | plano incompleto pela Seção 21 | ✅ este arquivo + HTML |
| Datas carimbadas como **2026-07-29** sendo 2026-08-01 | evidência com data errada | ⚠️ aberto (docs locais) |

## 5. Critério de parada desta rodada

Esta rodada está encerrada quando: Fases 0/1/2 no ar ✅ · ledger com todas as `D-*` decididas ✅ ·
`success.md` + HTML + `versions/` + §11 + Melhorias futuras entregues ✅ · **UAT manual com um
processo completo ponta a ponta** ⏳ *(em andamento)*.

Depois disso: **parar e aguardar instrução humana.** Não replanejar.
