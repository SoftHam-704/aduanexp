# ledger.md — bloqueios e indefinições · Devolução de Compra

> Regra: o que não se sabe é `[INDEFINIDO]` com a pergunta. **Nunca vira palpite escrito como
> verdade.** Cada item diz qual fase trava.

---

## D-01 · Enquadramento fiscal da devolução (CONTADOR) 🔴 BLOQUEIA TUDO
**O que falta:** o desenho fiscal aprovado por quem responde pela escrituração.
**Por que importa:** devolução espelha imposto. Errar gera crédito indevido para um dos dois
lados e o erro só aparece na fiscalização — meses depois, com multa.
**Fase que depende:** todas (é a Fase 0).
**Pode assumir temporariamente:** nada. É o único item que não aceita suposição.
**Perguntas ao contador:**
1. CFOP de devolução por CFOP de origem — confirma `6101 → 6202` (comercialização) ou `6201`
   (industrialização)? E `6401 → 6411`?
2. O **IPI** (R$ 151,04 na nota da ASTRA) entra como `vIPIDevol` (IPI devolvido, comercial →
   indústria) ou como IPI próprio do item?
3. A **ST** (vBCST 21.442,49 · vST 2.674,53) é reproduzida na devolução? Em que campos?
4. **IBS/CBS** (CST 000 na origem): a devolução espelha o mesmo par CST/cClassTrib, ou existe
   par específico de devolução na tabela da reforma?
5. Devolução usa a **mesma série 1** da NF-e de exportação ou série própria?

## D-02 · Fonte dos impostos: XML, não banco 🔴 ARQUITETURAL
**Evidência:** `notas_entrada_itens` guarda apenas `bc_icms`, `valor_icms`, `valor_ipi`
(db/cria_tenant_colorado.sql). **Não guarda** CST, `orig`, `pICMS`, nada de ST
(`vBCST`/`pICMSST`/`vICMSST`), PIS/COFINS nem IBS/CBS.
**Consequência:** espelhar imposto exige **reparsear `notas_entrada.xml_conteudo`** (que existe e
é preservado como emitido — Regra 4).
**Decisão a aprovar:** (a) parsear o XML sob demanda na montagem da devolução [RECOMENDADO — zero
schema novo, fidelidade máxima, honra a Regra 4]; (b) desnormalizar os impostos em colunas novas
[mais rápido em runtime, mas duplica verdade fiscal e viola o espírito da Regra 4].
**Risco de assumir errado:** (b) cria uma segunda versão do imposto que pode divergir do XML.

## D-03 · Quarto destino no saldo 🔴 ARQUITETURAL
**Evidência:** `chk_consumo_origem` aceita SOMENTE `'EXPORT'`+`item_processo_id` ou
`'INTERNO'`+`item_venda_local_id`. `v_saldo_entrada` calcula
`qtd_em_estoque = quantidade − SUM(consumo)` com 3 destinos.
**Consequência:** devolução é o **4º destino** e hoje **não cabe** — nem no CHECK nem na view.
**Decisão a aprovar:** (a) nova origem `'DEVOLUCAO'` + `item_devolucao_id` no CHECK, coluna
`qtd_devolvida` na view, reconciliação vira
`comprado = exportado + vendido_interno + devolvido + em_estoque` [RECOMENDADO]; (b) tratar
devolução como estorno da compra (reduzir `notas_entrada_itens.quantidade`) [REJEITAR: destrói o
histórico e faz a nota divergir do XML — viola Regra 4].

## D-04 · CHECK bloqueia a linha da devolução 🔴 BLOQUEIO FÍSICO
**Evidência:** `chk_nfes_saida_origem CHECK ((tipo='EXPORTACAO' AND processo_id IS NOT NULL) OR
(tipo='LOCAL' AND venda_local_id IS NOT NULL))`.
**Consequência:** `INSERT` de devolução (sem processo_id e sem venda_local_id) **falha hoje**.
**Decisão a aprovar:** estender o CHECK com o braço `('DEVOLUCAO' AND devolucao_id IS NOT NULL)`.
Migration idempotente, testada em `softhamdev` antes de Colorado/Cosmos.

## D-05 · Total ou parcial, e o gatilho
**O que falta:** a devolução da ASTRA é dos 18 itens ou de alguns? E o motivo?
**Por que importa:** se o motivo for **CFOP errado** (a ASTRA mandou 6101/6401, venda normal, em
vez de 6501/6502 remessa com fim específico), o instrumento correto pode ser a **ASTRA cancelar e
reemitir** — não a Colorado devolver mercadoria fisicamente.
**Fase que depende:** Fase 0 (decide se o caso-piloto é este mesmo).

## D-06 · Devolução de mercadoria JÁ EXPORTADA
**O que falta:** o que fazer quando o item a devolver já tem `consumo_entrada` de EXPORT.
**Por que importa:** o cadeado D-02/A-01 impede mexer em consumo com NF-e ativa. Devolver algo já
exportado é contradição física — mas o sistema precisa **recusar com mensagem clara**, não
travar com erro de constraint.
**Pode assumir:** bloquear devolução acima de `qtd_em_estoque` (mesma trava do vincularCore).

## D-07 · Quem pode emitir devolução (RBAC)
**O que falta:** perfil autorizado. Devolução é documento fiscal com valor — não deveria ser
qualquer operador.
**Pode assumir temporariamente:** mesmo perfil que emite NF-e de exportação.

## D-08 · A nota devolvida está no estoque do AduanExp?
**O que falta:** confirmar se a NF-e 2.344.729 da ASTRA foi importada via Compras.
**Por que importa:** se NÃO entrou, não há de onde baixar saldo e a devolução seria emitida
"solta"; se entrou, a baixa é obrigatória sob pena de quebrar a reconciliação.
**Como responder:** `SELECT id, chave FROM notas_entrada WHERE chave = '35260750949528001232550010023447291951050517'` (somente leitura).

---

# REVISÃO v2 — 2026-08-17 (correções do dono)

## D-03 · Quarto destino no saldo — ✅ FECHADO, NÃO PROCEDE
Saída não-exportação **já é** o destino `INTERNO`, já contado em `v_saldo_entrada.qtd_vendida_interna`.
Não há quarto destino. A view fica como está.

## D-04 · CHECK bloqueia a devolução — ✅ FECHADO, NÃO PROCEDE
`chk_nfes_saida_origem` **já aceita** `tipo='LOCAL' AND venda_local_id IS NOT NULL`.
Não há migration de CHECK. O erro da v1 foi ler o DDL e não abrir o módulo de venda local.

## D-08 · A nota está no estoque? — ✅ RESPONDIDO (dono)
**A nota nunca deu entrada. Está totalmente AVULSA.**
Consequência: não há estoque a baixar neste caso. A devolução emite referenciando a chave, e o
XML entra por **upload**, não pelo banco. A baixa de estoque vira caminho OPCIONAL do módulo,
usado só quando a nota de origem existir no sistema.

## D-09 · Escopo da v1 do módulo — ⏳ PERGUNTA ABERTA
A v1 entrega só **devolução avulsa** (menor entrega que resolve o caso ASTRA) ou já sai com
**venda local** junto, fechando o menu órfão?
**Evidência do órfão:** `AppHeader.tsx:48` → `/exportacao/vendas-locais`; sem rota em `App.tsx`,
sem `app.use` em `app.ts`. Tabelas existem no DDL desde a Fase 1.

## D-10 · Detector de CFOP fora do enquadramento — ✅ APROVADO (dono)
Estender o aviso T3 (`itens_fora_fim_especifico`, hoje só no preview de importação) para a nota
que chega pela **Distribuição DF-e** — avisar CFOP incompatível ANTES de a mercadoria virar
problema. Independente do módulo de devolução; pode ir antes e é barato.
