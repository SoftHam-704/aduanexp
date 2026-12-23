# Ledger: entrada de devolução de exportação (3503)

## Fases
- [ ] 0. Fiscal (contador + XML da NF 10158)
- [x] 1. Banco (18/12, só softhamdev)
- [x] 2. Regras (18/12, só softhamdev)
- [x] 3. Emissão (homologação): cStat 100 em 18/12
- [x] 4. Tela (18/12, homologação)
- [ ] 5. Revisão e publicação

## Aberto
- APROVADAS 18/12 ("aprovo D-01, D-02, D-04 e D-05"): só total; gerência e master; série 1; MIC só avisa.
- Dono 18/12: a devolução é da nota inteira e a 10391 NÃO foi exportada ainda.
- D-03 (contador) e D-06 (carga de agora) seguem abertos.
- [x] XML da NF 10158 obtido (18/12): o payload da fase 3 espelha este XML. D-03 segue aberto (IBS/CBS misto no antigo).
- Não se sabe se há DU-E registrada com a NF 10391.
- Se D-06 = (a): a 10391 fica AUTORIZADA no AduanExp, com o processo travado; acertar depois.

## Fases 1 e 2 (18/12)
- Aprovação do dono: "pode começar as fases 1 e 2, só no softhamdev".
- Banco: `db/nfe_entrada_devolucao_2026-12-18.sql` (aplicado só no softhamdev). Entrada sem `processo_id`, ligada por `nfe_origem_id`; índice único de número cobre EXPORTACAO e ENTRADA_DEV (AUTORIZADA, PROCESSANDO, DEVOLVIDA).
- Regras: `backend/src/modules/fiscal/entrada-devolucao.ts`; aceite `entrada-devolucao.check.ts` (14 pontos OK). Sem commit nem deploy.
- O código novo roda em tenant sem a coluna; ainda assim a fase 3 exige o DDL no tenant que for emitir.
- Fase 3: validar no app que a origem é EXPORTACAO autorizada (o banco não garante).
- Fase 4: selo DEVOLVIDA e linha de entrada na tela fiscal; esconder cancelar; aviso no MIC.


## Fase 3 (18/12) — "pode começar a fase 3, só em homologação"
- Rota `POST /api/fiscal/nfe/:id/devolucao` (gerência/master); recusa produção no código até a fase 5.
- 3 envios no softhamdev, original NF 2: 356 (tirar `exporta`), 255 (só UMA NFref: a original), 100.
- Chave autorizada em homologação: 50261201524628000159550010009999131231361845 (nº 999913, série 1).
- Atenção: a NF 10158 (produção, setembro) foi autorizada com DUAS NFref; a homologação hoje recusa.
- IBS/CBS repetiu o da original (410/410004) e foi autorizado em homologação. D-03 (contador) segue aberto.
- Fase 4: tela com conferência e avisos; resolver também a entrada presa sem acbr_id (hoje só reenvia chamando a rota de novo).


## Fase 4 (18/12) — "pode começar a fase 4, a tela"
- Fiscal › NF-e: botão Devolver (gerência/master, só nota de homologação), conferência com itens e avisos (MIC, CRT, MDF-e, DU-E), caixa "não saiu do país", digitar DEVOLVER; reenvio de entrada presa.
- Selo Devolvida, vínculo entre as duas notas, aviso no MIC (D-05).
- Testado no navegador com a ACBr simulada; dados de teste apagados.
- Não testado na tela: ajustar o processo e reemitir (a regra está no aceite; a tela de processo não foi aberta).
- Fase 5: revisor, DDL nos 4 tenants, liberar produção (trava em entrada-devolucao-emissao.ts e no botão), D-03.

## Revisão adversarial — 1ª rodada (18/12/2026): REPROVADO → correções aplicadas

- A1 lista quadrática: coluna `nfe_origem_id` detectada uma vez (`temDevolucao`) e usada direto.
- B1 reemissão repetia o número da devolvida: `numeroPresoPorDevolucao` na emissão e no espelho.
- B2 204 no reenvio virava REJEITADA: entrada AUTORIZADA sem `acbr_id`; `erro` sem código segue PROCESSANDO.
- B3 entrada autorizada não é rebaixada; reenvio com marca atômica.
- B4 cancelamento: original travada com entrada pendente; original restaurada antes de pedir o da entrada.
- B5 2ª chave de produção. B6 avisos na DU-E e no MDF-e (só avisam).
- Menores: papel para cancelar entrada, reenvio 400/422 vira REJEITADA, devolução de número sob trava,
  contagem sem as entradas, ambiente do teste restaurado, tenant sem o DDL recebe 409.
- Aceite: `entrada-devolucao.check.ts` cobre os cenários, inclusive devolver → emitir de novo por `emitirNfe`.
- `cct-fluxo.dev.check.ts` falha no softhamdev porque a nota 2 (que ele usa) ficou DEVOLVIDA no teste em homologação.

## Revisão adversarial — 2ª rodada (18/12/2026): REPROVADO → correções aplicadas, sem 3ª rodada ainda

- N1 204 só autoriza no reenvio do mesmo conteúdo (chave calculada); no 1º envio é número queimado; visto só na
  reconsulta, fica reenviável.
- N2 reconsulta que confirma a entrada autorizada remarca a original DEVOLVIDA.
- N3 entrada sem XML não é marcada como enviada ao contador. **Aberto:** ela não tem XML/DANFE/cancelamento pela tela
  (buscar pela distribuição DF-e é trabalho à parte).
- N4 reenvio só é rejeitado em `ValidationFailed`.
- DU-E legada também avisa. Aberto (só exibição): `pronto:false` e fila de emissão mostram o número antigo.

## Revisão adversarial — 3ª rodada (18/12/2026): REPROVADO para produção; nada impede publicar só em homologação

Abertos (sem correção ainda):
1. Produção: cancelamento da entrada sem resposta + "Validar XML" remarca a original DEVOLVIDA e libera o processo; se a
   SEFAZ aceitar o cancelamento depois, ficam duas exportações valendo.
2. 204 no reenvio é aceito como prova sem confirmar a chave (o motivo cita o recibo, não a chave). Não verificado na SEFAZ.
3. Reenvio recusado com 4xx fora de ValidationFailed deixa a entrada presa sem saída pela tela.
4. Menor: entrada sem XML fica para sempre nos pendentes do contador.

Correções da 3ª rodada (18/12, aprovadas pelo dono; ainda sem nova revisão):
1. Cancelamento sem resposta fica marcado; consultar não remarca a original: só a SEFAZ cancelando ou o desfecho
   informado pela gerência.
2 e 3. Nada de adivinhar pelo 204: entrada presa vai para "Resolver" (gerência consulta a chave no portal e informa,
   com protocolo), rota `/fiscal/nfe/:id/devolucao/desfecho` e `DesfechoModal`. Tela não conferida no navegador.

## Revisão 4 (18/12) e correções
Veredito: (a) homologação nos tenants sem DDL APROVA; (b) produção REPROVA (B1, B2, I1–I5).
Corrigido no código (testes 13b, 31, 31b, 31c, 37b, 37c, 41–44 no softhamdev; NÃO revisado depois):
- B1: devolução só para nota com todos os itens 7501. Venda direta (7102) depende do contador.
- B2: 204 nunca gera número novo, nem no 1º envio; vai para "Resolver".
- I1: "não existe" recusado com 204/539 gravado; 539 sobre número declarado inexistente reabre a entrada anterior.
- I2: desfecho do cancelamento espera 2 minutos; conflito de duas exportações grava "ATENÇÃO" nas notas.
- I3: segundo pedido de cancelamento recusado não apaga a pendência.
- I4: rejeição de reenvio não libera o número (exceto 539/206 e esquema recusado sem 204 anterior).
- I5: rejeição vista na reconsulta devolve o número.
- Menores: data do infCpl pelo dhEmi, mensagens da tela, dica no cartão Autorizadas.
Aberto: M1 só tem aviso (não há trava entre cancelar a original e emitir a entrada ao mesmo tempo).
M6: ao aplicar o DDL nas empresas, incluir o demoexport.
