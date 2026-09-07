# Hierarquia de Modelos e Processos — lembrete (AduanExp)

> **Fonte canônica:** IRIS Global → `softham-corpus/playbooks/PLY-005-Hierarquia-de-Modelos-e-Processos.md`.
> Este arquivo é só um **lembrete local** (pra a IA que trabalha neste repo ver a regra). Mudança de
> doutrina se faz **no PLY-005**, não aqui — princípio de fonte-única da casa.

## O essencial

**Modelo FORTE pensa, modelo FRACO executa.** Nunca gastar o caro no mecânico; nunca confiar o crítico ao barato.

| Camada | Papel |
|---|---|
| Mais forte (Fable) | Orquestrador: triagem, estratégia, **delega** |
| Forte (Opus) | Análise, arquitetura, **revisão crítica** (dinheiro/fiscal/schema/auth) |
| Médio (Sonnet) | Execução **sob spec fechada** |
| Barato (Haiku) | Reconhecimento mecânico (mapear, extrair, contar) |

**Teste:** *"se isso sair errado, quanto custa?"* → caro = modelo forte; barato/reversível = modelo fraco.

**Papéis (sem pular etapas):** Orquestrador/Gerente → Arquiteto (read-only) → Batedor (read-only) →
Executor (escrita, sob spec) → Revisor/Inspetor (adversarial) → DBA.

**Fluxo (Art. 7):** Conhecimento → Arquitetura → Especificação → Implementação → Validação → Entrega.

**Regras de ouro:** spec fechada antes de delegar · grounding antes de código (evidência E0–E4) ·
verificação adversarial no crítico · nunca fingir certeza · não duplicar · registrar a decisão.

> Detalhe completo + tabelas de papéis: veja o **PLY-005** no Corpus. (Distinto do
> `architecture/llm-propria-orquestracao.md`, que é a IRIS Maestro em RUNTIME, não o build.)
