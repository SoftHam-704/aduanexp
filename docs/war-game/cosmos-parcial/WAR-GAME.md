# WAR GAME — Cosmos + Exportação Parcial (miudezas) + Aviso no Dashboard

**Data:** 2026-08-07 · **Modelo:** Opus 5, esforço alto · **Metade 1 (planejamento)** — nada implementado.
**Pedido do dono:** *"Hoje começaremos na Cosmos, precisamos rever se está tudo certo. Eles exportam
bastante produtos parcialmente (miudezas), e isso precisa estar bem revisado. Os XMLs exportados
parcialmente precisam de algum tipo de aviso no dashboard inicial — ontem pedi e não resolveu."*

---

## 1. Resumo executivo

Três frentes, em ordem de urgência:

1. **Contenção.** O tenant `softhamdev` está com as **duas chaves de produção giradas** e com o
   **CNPJ e o certificado reais da Colorado**. Teste em DEV = nota fiscal real. Risco vivo agora.
2. **A verdade do saldo.** O estoque baixa quando o item é **vinculado ao processo**, não quando a
   NF-e é **autorizada**. Processo rascunho já esconde a mercadoria do relógio do fim específico.
   Para quem exporta parcialmente — o caso da Cosmos — é justamente o resto que some do radar.
3. **O aviso que não saiu ontem.** O dashboard já tem o relógio dos prazos, mas ele trata igual
   duas coisas diferentes: nota **intocada** (nada exportado) e nota **parcialmente exportada**
   (a promessa de fim específico foi cumprida pela metade). A segunda é a perigosa, e é invisível.

**Nada disso é implementado neste documento.** Cada fase abaixo precisa de aprovação `D-*`.

---

## 2. Evidências (grounding — 2026-08-07, banco de produção)

| # | Evidência | Onde |
|---|---|---|
| **E-1** | `v_saldo_entrada` é **por item**: `qtd_comprada − Σ consumo = qtd_em_estoque`, com `origem` EXPORT/INTERNO. | `pg_get_viewdef('cosmos.v_saldo_entrada')` |
| **E-2** | `consumo_entrada` é gravado **ao vincular o item ao processo**, não na autorização da NF-e. | `processos.controller.ts:780` |
| **E-3** | O dashboard filtra `qtd_em_estoque > 0` para estoque **e** para o relógio de prazo — **não distingue parcial de intocado**. | `processos.controller.ts:181` e `:212` |
| **E-4** | Colorado hoje: **1 item parcial**, 4 intocados, 32 zerados (37 itens de entrada, 33 consumos EXPORT). | consulta a `v_saldo_entrada` |
| **E-5** | `consumo_entrada` com `origem='INTERNO'` = **0** e `vendas_locais` = **0** nos dois tenants: a segunda perna da reconciliação **nunca foi exercida**. | contagem direta |
| **E-6** | `softhamdev`: CNPJ `01.524.628/0001-59` (**o real da Colorado**), `ambiente=1`, `producao_liberada=true`, certificado enviado em 04/08. | `config_emitente` |
| **E-7** | `cosmos`: CNPJ próprio `15.463.649/0001-16`, `ambiente=1`, `producao_liberada=**false**`, certificado enviado 04/08. Numeração fiscal: **NFE_EXPORT 17973 · MIC 6754 · CRT 841**. | `config_emitente` · `numeracao_fiscal` |
| **E-8** | `cosmos` é **estruturalmente idêntico** ao `colorado`: 53 tabelas, zero diferença de tabela ou coluna. | `information_schema` |
| **E-9** | `cosmos` está **vazio de operação**: 1 nota de entrada, 1 item, 1 processo, **0 NF-e autorizada**. | contagem direta |
| **E-10** | O processo `17323` da Colorado tem **0 NF-e autorizada** e mesmo assim consome estoque. É E-2 acontecendo. | consulta `processos × nfes_saida` |
| **E-11** | A edição de consumo tem lock (`FOR UPDATE`) e trava de saldo, mas **não há CHECK nem trigger** impedindo saldo negativo no banco. | `processos.controller.ts:1638` |

> ⚠️ **Correção de registro:** a memória e o corpus diziam `cosmos.ambiente = 2` (homologação).
> **Falso** — está `1`. O que segura a Cosmos é a **segunda** chave, não a primeira.

---

## 3. O que NÃO pode acontecer

1. **Nota fiscal real emitida a partir do `softhamdev`.** Numeração da Colorado queimada, documento
   irreversível, e ninguém procurando porque "era só um teste".
2. **Mercadoria com prazo correndo fora do radar.** Item vinculado a processo natimorto sai da
   lista de prazos e o fim específico vence em silêncio → tributo cheio, com juros e multa, sem
   crédito de PIS/COFINS na aquisição.
3. **Aviso que grita para tudo.** Se o card marcar toda nota com saldo, ele volta a ser o card que
   nunca dá boa notícia — o defeito que o Hub já teve com a DU-E e foi corrigido em 03/08.
4. **Cosmos virar para produção sem numeração conferida.** `numero='50'` precisa ser o último do
   Delphi dela; errar aqui é colisão de numeração com o sistema oficial da empresa.
5. **Dado da Colorado aparecer no tenant da Cosmos** (ou vice-versa) — são empresas reais e são
   vizinhas.

---

## 4. Fases

Cada fase tem **critério de saída**, **critério de aborto** e **orçamento de tentativas**.
Nenhuma avança sem o humano aprovar a `D-*` correspondente.

### Fase 0 — Contenção do `softhamdev` `D-01` ✅ RESOLVIDA EM 2026-08-07
> O dono levou o `softhamdev` para **homologação** (`ambiente = 2`) em vez de trocar o CNPJ: **o
> tenant é necessário para demonstrações**. Correto — nota de homologação não tem valor fiscal, não
> consome a numeração da Colorado e não a afeta. O texto abaixo fica como registro do raciocínio.
> *Residual aceito:* `producao_liberada` segue `true` ali; a dupla chave virou única.

**Ação:** fechar as duas chaves do tenant de DEV e tirar dele a identidade da Colorado.
**Reação esperada:** nada quebra — DEV não emite em produção por desenho.
**Contra-ação se quebrar:** se alguma rotina de teste dependia de `producao_liberada`, ela estava
testando o caminho errado; corrigir o teste, não reabrir a chave.
**Critério de saída:** `softhamdev` com `ambiente=2`, `producao_liberada=false` e CNPJ que **não**
seja o de uma empresa real.
**Critério de aborto:** se o CNPJ do `softhamdev` estiver sendo usado por algum vínculo com dado
real (processos, notas), **parar** e escalar — trocar CNPJ pode órfãos.
**Orçamento:** 1 tentativa. É `UPDATE` de 3 colunas.

### Fase 1 — A verdade do saldo `D-02`
**Pergunta a decidir:** o estoque deve baixar no **vínculo** ou na **autorização da NF-e**?

| | Baixa no vínculo (hoje) | Baixa na autorização |
|---|---|---|
| Evita vender duas vezes o mesmo saldo | ✅ | ❌ (dois processos podem prometer o mesmo item) |
| Relógio de prazo mostra a verdade | ❌ (processo natimorto esconde) | ✅ |
| Complexidade | nenhuma (é o que existe) | alta (estorno em cancelamento/rejeição) |

**Recomendação:** **não trocar o mecanismo** — trocar o que o painel *mostra*. Manter a baixa no
vínculo (ela protege contra dupla promessa) e criar a noção de **"comprometido mas não exportado"**:
item com consumo `EXPORT` cujo processo **não tem NF-e autorizada**. Isso resolve E-2/E-10 sem tocar
na mecânica de estoque, que é a parte cara de errar.
**Critério de saída:** consulta que classifica cada item de nota de entrada em quatro estados —
`exportado`, `comprometido`, `em estoque`, `vendido interno` — e cuja soma bate com `qtd_comprada`.
**Critério de aborto:** se a soma não fechar em algum item da Colorado, parar e investigar antes de
mostrar qualquer número na tela.
**Orçamento:** 2 tentativas de consulta, com conferência contra os 37 itens da Colorado.

### Fase 2 — Distinguir parcial de intocado (backend) `D-03` `D-04`
**Ação:** o endpoint do dashboard passa a devolver, além do que já devolve, o recorte de **notas de
entrada parcialmente exportadas** — nota com **pelo menos um item exportado** e **pelo menos um
item (ou fração) com saldo**.
**Decisão pendente `D-04`:** o "parcial" é por **item** (exportou 30 de 100 do mesmo item) ou por
**nota** (exportou o item A inteiro e não tocou no B)? **Os dois existem e são diferentes.**
Recomendação: contar os dois e mostrar por **nota**, porque o prazo é da nota.
**Critério de saída:** número de notas parciais na Colorado igual ao contado à mão na conferência.
**Critério de aborto:** divergência entre o número da API e a conferência manual.
**Orçamento:** 2 tentativas.

### Fase 3 — O aviso no dashboard (frontend) `D-03`
**Ação:** o relógio do fim específico deixa de tratar tudo como "estoque" e passa a separar:
- **Parcialmente exportada** — a nota já foi usada, sobrou resto. É a linha que a Cosmos vai ter às
  centenas.
- **Intocada** — comprada e ainda não usada.
- **Comprometida sem nota autorizada** — prometida a um processo que não transmitiu (E-10).

**Reação esperada:** o gerente enxerga o resto das miudezas.
**Contra-ação:** se o volume da Cosmos tornar a lista ilegível (centenas de notas), agrupar por
fornecedor e por faixa de prazo, com o detalhe atrás de um clique.
**Critério de saída:** o dono olha o Hub e identifica, sem perguntar, quais notas têm resto.
**Critério de aborto:** se o card virar um muro de números, voltar ao desenho.
**Orçamento:** 2 rodadas de ajuste visual.

### Fase 4 — Cosmos: dados e cadastro `D-05`
**Ação:** conferir o que a Cosmos precisa antes de qualquer emissão — numeração real, certificado,
cadastro (frota, motoristas com cédula, transportadoras, países), corredor e alfândegas.
**Estado hoje (E-7/E-9):** estrutura pronta, operação vazia, segunda chave fechada.
**Critério de saída:** checklist assinado pelo dono, item a item.
**Critério de aborto:** faltando numeração real do Delphi → **não virar a chave**.
**Orçamento:** sem limite — é conferência, não construção.

### Fase 5 — Verificação adversarial
**Ação:** subagente `revisor` (postura de refutar) sobre as fases 1–3, com foco em: a soma dos
quatro estados fecha? o parcial conta duas vezes? o aviso mente em algum caso de borda?
**Critério de saída:** zero achado crítico ou alto em aberto.

---

## 5. Tabela mestra de riscos

| # | Risco | Prob. | Impacto | Detecção | Mitigação |
|---|---|---|---|---|---|
| **R-01** | Nota real emitida do `softhamdev` | média | **crítico** | só depois, na SEFAZ | Fase 0 |
| **R-02** | Resto de exportação parcial vence o fim específico em silêncio | **alta** (é o caso da Cosmos) | alto | nenhuma hoje | Fases 2–3 |
| **R-03** | Processo natimorto esconde mercadoria do relógio | confirmada (E-10) | alto | conferência manual | Fase 1 |
| **R-04** | Aviso genérico vira ruído e é ignorado | alta | médio | dono para de olhar o card | Fase 3, critério de aborto |
| **R-05** | Venda local nunca exercida (E-5); resto sem destino | alta na Cosmos | médio | `vendas_locais = 0` | fora deste war game — abrir frente própria |
| **R-06** | Numeração da Cosmos colidir com o Delphi | média | **crítico** | rejeição SEFAZ ou nota duplicada | Fase 4, aborto |
| **R-07** | Saldo negativo (sem CHECK no banco, E-11) | baixa | alto | consulta de auditoria | fora de escopo; registrar |
| **R-08** | Volume da Cosmos (miudezas) tornar o painel lento | média | médio | tempo de resposta do Hub | medir antes de desenhar |

---

## 6. Unknown unknowns (o que eu sei que não sei)

- **Quantas notas parciais a Cosmos terá?** O tenant está vazio (E-9). Se forem centenas, o desenho
  do aviso muda de "lista" para "agregado". Não dá para decidir sem o volume real.
- **O resto vira venda local ou fica em estoque?** `vendas_locais = 0` nos dois tenants — a rotina
  existe e nunca foi usada. Se a Cosmos usa, ela vira caminho crítico e nunca foi testada em campo.
- **O prazo da Cosmos é 90 ou 180?** Material de construção pode cair nos dois lados. O sistema não
  classifica, e classificar é ato do contador.
- **A data que conta é a de emissão da nota de entrada?** Para o IPI sim; para o ICMS é a **saída**,
  data que não temos com precisão. Já registrado no código, mas nunca confrontado com o contador.

---

## 7. Decisões que exigem aprovação humana

| # | Decisão | Recomendação |
|---|---|---|
| **D-01** | Fechar o `softhamdev`? | **(a)** `ambiente=2` + `producao_liberada=false` + CNPJ fictício. Sim, hoje, antes de tudo. |
| **D-02** | Mudar o momento da baixa de estoque? | **(a) NÃO mudar.** Manter baixa no vínculo e criar o estado "comprometido" só no painel. |
| **D-03** | Formato do aviso no Hub | **(a)** Separar o relógio de prazo em três estados, com "parcialmente exportada" em primeiro. |
| **D-04** | "Parcial" por item ou por nota? | **(a)** Calcular os dois, exibir por **nota** (o prazo é da nota). |
| **D-05** | Virar a Cosmos hoje? | **(b) Não antes da Fase 4** — sem numeração real conferida, não girar a segunda chave. |
| **D-06** | Venda local (R-05) entra agora? | **(b)** Frente separada. Não misturar com o aviso. |

Formato de aprovação: `Aprovo D-01 conforme (a). Registre no ledger. Não implemente ainda.`

---

## 8. Comandos para o executor (depois do gate)

> Leia o `WAR-GAME.md` completo. Não replaneje. Execute **somente a Fase N**. Não avance sem
> autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Ao final:
> relatório curto, `ledger.md` atualizado, e **pare**.

## 9. Comandos de auditoria

```sql
-- A soma dos quatro estados fecha com o comprado?
SELECT count(*) FILTER (WHERE abs(qtd_comprada - (qtd_exportada + qtd_vendida_interna + qtd_em_estoque)) > 1e-6) AS quebradas
  FROM v_saldo_entrada;

-- Saldo negativo (R-07)
SELECT * FROM v_saldo_entrada WHERE qtd_em_estoque < 0;

-- Chaves de produção por tenant (R-01)
SELECT current_schema(), ambiente, producao_liberada, cnpj FROM config_emitente;
```

## 10. Recomendação final — próxima ação HUMANA

**Aprovar ou recusar o `D-01` agora.** É o único item com risco vivo: enquanto o `softhamdev`
estiver com as duas chaves e o CNPJ da Colorado, qualquer teste pode virar documento fiscal real.
As demais decisões podem esperar a conversa.
