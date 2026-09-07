# success.md — o que faz este War Game ser BOM

Critérios de qualidade do PLANO (não do produto). Se algum falhar, o plano volta para revisão
antes do gate humano.

- [ ] Fases claras, com o que **NÃO** será feito escrito em cada uma
- [ ] Riscos REAIS deste sistema (não genéricos de "projeto de software")
- [ ] Todo risco tem: como detectar · como recuperar · quando parar · **quem decide**
- [ ] Critérios de saída objetivos por fase (verificáveis, não "está bom")
- [ ] Critérios de aborto explícitos (quando parar e chamar humano)
- [ ] Orçamento de tentativas por fase (evita loop de agente)
- [ ] Instruções que um executor FRIO (sem contexto desta sessão) consegue seguir
- [ ] Ledger com o que está indefinido — e a pergunta exata a responder
- [ ] Controle de versões (nunca sobrescrever plano bom)
- [ ] Toda afirmação técnica com EVIDÊNCIA (arquivo:linha ou DDL); sem evidência = ledger

## Os NÃOs desta etapa

Não executa nada · não escreve código de produção · não roda migration · não chama ACBr/SEFAZ ·
não altera banco · não assume caminho feliz · não esconde incerteza · não gera plano genérico ·
não sobrescreve versão boa · **não inventa fato fiscal ausente**.

## Critério específico deste war game (fiscal)

- [ ] Nenhuma regra fiscal foi INVENTADA. O que depende do contador está no ledger como pergunta.
- [ ] O plano preserva a Regra 4 (snapshot fiscal imutável) e o cadeado D-02/A-01.
- [ ] A reconciliação `comprado = exportado + vendido_interno + em_estoque` continua fechando
      DEPOIS da devolução existir — e o plano diz como.
