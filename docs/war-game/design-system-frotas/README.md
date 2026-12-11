# War Game — Padrão visual do SoftHam Frotas 360 no AduanExp

Planejamento (Metade 1) de 11/12/2026, formato completo. **Nada executado**: nenhum arquivo fora desta pasta foi
alterado, nada instalado, nenhum build, nenhum acesso ao banco.

**Ordem de leitura:** `WAR-GAME.md` → `ledger.md` (decisões D-\* e bloqueios B-\*) → `success.md`. A tabela mestra de
riscos está na seção 14 do `WAR-GAME.md`.

**Pedido do dono.** O AduanExp inteiro no padrão do Frotas 360, "inclusive o painel, a fonte adotada, as cores".

Recados posteriores do dono:
- "ficou magnífico, uma obra-prima";
- "a aba de transportadoras […] ficou muito elegante, principalmente o painel inicial".

A referência principal é a **Torre de Controle 360°** do perfil FROTA (`apps/web/src/components/ControlTower.tsx`).
Garagem/RENAVE é referência secundária.

**Em uma linha.** As cores dos dois já são quase iguais; o que encanta no Frotas é a composição (painel em "bento",
número gigante, vidro, brilho, entrada suave). O plano porta isso em CSS, sem instalar nada, sem mexer em impresso e
sem letra menor que 12px. **A primeira amostra é o painel.**

**Fases**

| Fase | O quê | Estado |
|---|---|---|
| F0 | Linha de base: capturas a 1203×729, gabaritos dos impressos, contagem de placas (READ ONLY, via `dba`) | aguardando liberação |
| F1 | Amostra HTML do painel, com variantes A/B | aguarda D-01..D-06, D-16 |
| F2 | Tokens e efeitos novos em `identidade.css` (nenhuma tela muda) | — |
| F3 | Painel novo no app, atrás de chave | — |
| F4 | `DataGrid` com Ações + confirmação na linha, componente Placa, placas no `GET /mic`, lista do MIC | — |
| F5 | Os 9 cadastros (com a placa na lista de Veículos) | — |
| F6 | Lotes A–E das telas restantes | — |
| F7 | Fontes 100% no pacote (fim do Google em tempo de execução) | — |
| F8 | Limpeza e documentação | — |

**Gate.** Nenhuma fase começa sem os D-\* dela aprovados por escrito no `ledger.md` e a auditoria do `revisor`.
Relatórios de fase em `outputs/fases/` (criar na F0). Versões em `versions/`, nunca sobrescritas.

**Referências fixadas:** Frotas 360 em `8f4c94d` (11/12/2026); AduanExp em `41415c7`, branch `tenant-aquidaban`.
