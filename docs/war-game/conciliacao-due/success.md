# success.md — critérios deste War Game (v2 rev.2)

## Um War Game bom tem
- [x] Fases pequenas e paráveis: F0, F1, F2, F3, **F3.5**, F4, F5, F6, F7.
- [x] **Linha "D-* exigidos" em cada fase.**
- [x] Riscos com arquivo:linha, probabilidade, impacto e quem decide.
- [x] Recuperação atômica (adoção NOVA e sobre rascunho), reversão de deploy e de crontab.
- [x] Saída, aborto e orçamento coerentes (F4: ≤ 36 por janela; ensaio > 3 aborta; adoção aborta no primeiro problema).
- [x] Tabela mestra completa.
- [x] Executor frio, com exceções de escrita, servidor e crontab explícitas.
- [x] Versionamento: v1, v2, rev.1 e rev.2 no log.
- [x] Ledger: abertos B-01, B-05, B-07 a B-12; resolvidos B-02, B-03, B-04, B-06.
- [x] Despacho por fase; horários em UTC.

## Os NÃOs
- [x] Nada executado: sem código, escrita, Portal, servidor ou crontab.
- [x] Sem caminho feliz.
- [x] Incertezas no ledger.
- [x] Fatos do banco (revisor) e do servidor (coordenador) com fonte.
- [x] Nenhum D-* decidido pela IA. Decididos: D-10 e D-18 (escopo do dono) e D-17 (aprovado por escrito).
- [x] Nenhum bloqueio de digitação, salvamento, impressão ou emissão. A restrição de exclusão de CRT (D-22) está explícita e depende de aprovação.

## Condições do revisor (rev.2)
- [x] Lock e guarda de estado; JA_ADOTADA nunca sobrescreve ADOTADA; teste 22.
- [x] `SQL_NFES_BASE` + igualdade de conjuntos na transação.
- [x] `adotada_em = now()` da transação; testes 25 e 26.
- [x] F4 coerente.
- [x] D-* por fase; próxima ação alinhada.
- [x] F3.5 Deploy; D-23 (onde roda a F4).
- [x] Crontab literal, instalado por arquivo com `diff`.
- [x] LIMITE lido pelo cron desde a F3.
- [x] Rascunho exato só de produção.
- [x] D-22.
- [x] `ehChaveDue`.
- [x] F7 por janela.
- [x] F0 passo 7 pendente.
- [x] `FOR UPDATE` em `processos`.
- [ ] **Revisor reauditou F3 e F4 da rev.2.**

## Gate humano final
- [ ] **D-01 a D-09, D-11 a D-16 e D-19 a D-23** aprovados por escrito. O D-17 já está aprovado; D-10 e D-18 já estão decididos.
- [ ] B-01 respondido antes da F4.
- [ ] OK do dono para a janela de deploy (F3.5), para as execuções no servidor (F4) e para o crontab (F6).
- [ ] Humano registrou o gate.
