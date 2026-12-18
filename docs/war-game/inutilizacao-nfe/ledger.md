# Ledger: inutilização de numeração NF-e

## Decisões aprovadas pelo dono (18/12/2026, "aprovo as quatro como recomendado, pode começar pelo softhamdev")
- D-01: só gerência e master.
- D-02: faixa com número de processo sem nota = avisar quais processos e deixar confirmar.
- D-03: acima de 50 números, digitar o número final de novo.
- D-04: séries na tela: 1 (exportação) e 2 (devolução).

## Fases
- [x] 1. Banco (softhamdev): `db/nfe_inutilizacoes_2026-12-18.sql`, rodado 2x (18/12)

## Aberto
- D-05 APROVADA (18/12): pular HOMOLOGADA e PENDENTE; índice `idx_nfe_inut_bloqueada`.
- Fase 2: avançar só quando o número cair dentro de uma faixa (nunca MAX(numero_final)).
- Fase 3: conferir `ano` com 2 ou 4 dígitos na ACBr; impedir pedidos sobrepostos (advisory lock).
- Fase 3: `nfes_saida` não tem série: usar `tipo` (exportação = 1, devolução = 2) e `acbr_environment`.
- Fase 5: DDL em colorado, cosmos, aquidaban **e demoexport** antes do deploy.
- [x] 2. Numeração: `shared/utils/numeracao-inutilizada.ts` + check no softhamdev (18/12). Sem commit nem deploy.
      ⚠️ NÃO fazer NENHUM deploy antes de a tabela existir nos 4 tenants (a numeração consulta a tabela).
- [x] 3. Envio (homologação), 18/12: `modules/fiscal/inutilizacao.controller.ts` + rotas; softhamdev 999500-999501 série 1 = 102 (prot. 150260000274602), reenvio = 563 sem duplicar. `ano` 4 dígitos OK (XML sai 26). Teste: `inutilizacao.check.ts`. Falta exercitar: D-02 (softhamdev sem processo sem nota) e as rotas por HTTP com perfil. Sem commit nem deploy.
- [x] 4. Tela, 18/12: botão em Fiscal › NF-e (gerência/master) + `modules/fiscal/components/InutilizacaoModal.tsx`. Pela tela no softhamdev: 999502 = 102 (prot. 150260000274609), XML/PDF, ordenar, redimensionar, sem rolagem de janela, confirmação >50 e D-02 (processos 110-111, sem enviar). Rotas por HTTP: 401 sem sessão, 403 operador. Corrigido na fase 3: resposta 563 guardava o id do evento rejeitado. Sem commit nem deploy.
- [ ] 5. Revisão e publicação (DDL nas empresas reais e deploy exigem aprovação própria)
- 18/12: DDL aplicado em colorado, cosmos, aquidaban e demoexport (aprovação do dono no chat: "aprovo, pode criar a tabela nos quatro tenants"), adiantado da fase 5. Tabelas vazias, idênticas ao softhamdev. O bloqueio de deploy por falta de tabela caiu; fases 3 e 4 seguem pendentes e o deploy ainda exige OK próprio.
- [ ] 5. Revisão 18/12: `revisor` reprovou por B1 (tela podia dizer homologação e o envio ir para produção). Corrigidos B1, I1a (exige producao_liberada em produção), N1 (reenvio só após 2 min; 102 atrasado recupera o XML) e N3; checks passam. Aberto: I1b (softhamdev), N2 (anterior a esta feature: reemissão após REJEITADA/erro usa número novo), N4/N5. Falta deploy com OK do dono.
- [x] 5. Publicado 18/12: commit b65e3b8 + deploy com health-check OK (aprovação do dono no chat: "pode commitar e publicar"). Sem push. Abertos: I1b, N2, N4, N5.
