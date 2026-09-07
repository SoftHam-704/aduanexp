# Ledger — Cosmos + Exportação Parcial (aberto em 2026-08-07)

Registro do que **não se sabe** e do que foi **decidido**. Hipótese nunca vira fato aqui.

## Decisões (aguardando o humano)

| # | Decisão | Status | Aprovado em |
|---|---|---|---|
| D-01 | Fechar as chaves de produção do `softhamdev` | ✅ **resolvido pelo dono** — ver nota abaixo | 2026-08-07 |
| D-02 | Momento da baixa de estoque (vínculo × autorização) | ⏳ aguardando | — |
| D-03 | Formato do aviso de parcial no Hub | ⏳ aguardando | — |
| D-04 | "Parcial" por item ou por nota | ⏳ aguardando | — |
| D-05 | Virar a Cosmos para produção hoje | ⏳ aguardando | — |
| D-06 | Venda local (2ª perna da reconciliação) entra agora | ⏳ aguardando | — |

## Indefinidos — precisam de resposta humana

| # | Pergunta | Para quem | Por que trava |
|---|---|---|---|
| L-01 | Quantas notas de entrada parciais a Cosmos terá por mês? | dono / gerente | decide se o aviso é lista ou agregado (R-08) |
| L-02 | O resto da exportação parcial vira **venda local** ou fica em estoque? | gerente da Cosmos | `vendas_locais = 0` — rotina nunca usada (E-5) |
| L-03 | O prazo de fim específico da Cosmos é 90 ou 180 dias? | contador | material de construção pode cair nos dois |
| L-04 | A numeração fiscal da Cosmos confere com o Delphi dela? **`NFE_EXPORT=17973 · MIC=6754 · CRT=841`** | dono / gerente | R-06, colisão de numeração |
| L-05 | O certificado enviado ao ACBr em 04/08 para a Cosmos é **dela**? | dono | emitir com certificado de terceiro é inválido |
| L-06 | Os XMLs de entrada da Cosmos entram por importação ou digitação? | gerente | define o volume e o caminho do ETL |

## Correções de registro

- **2026-08-07** — memória e corpus afirmavam `cosmos.ambiente = 2` (homologação). **Falso:** está
  `1` (produção); quem segura é `producao_liberada = false`. Corpus e memória corrigidos no mesmo dia.
- **2026-08-07** — eu li `config_emitente.numero` como numeração fiscal. **Errado:** é o **número do
  endereço** do emitente (Colorado 177 = Rua Alexandre Gusmão 177). A numeração fiscal de verdade
  vive em **`numeracao_fiscal`**, por tipo de documento.
- **2026-08-07 · D-01 resolvido pelo dono** — o `softhamdev` foi para **homologação** (`ambiente=2`)
  em vez de perder o CNPJ: **o tenant é necessário para demonstrações**. Está correto — nota de
  homologação não tem valor fiscal, não consome numeração da Colorado e não a afeta.
  *Residual aceito:* `producao_liberada` continua `true` no `softhamdev`, então a dupla chave virou
  chave única ali — o seletor de ambiente da tela, sozinho, reabre produção. Aceitável enquanto o
  tenant for de demonstração e o dono souber; registrado para não virar surpresa.

## Achado de cadastro (Cosmos)

`config_emitente` da Cosmos tem `endereco = 'RUA AEROPORTO VIRACOPOS N. 201'` **e** `numero = '50'` —
o número aparece dentro do nome da rua e outro número no campo próprio. Isso **imprime no campo 1 do
CRT e no campo 1 do MIC**. Conferir antes de emitir (mesma classe do endereço 173×177 da Colorado).

## Fora de escopo (registrado para não perder)

- **R-07** — não há CHECK nem trigger impedindo `qtd_em_estoque` negativo; hoje a garantia é o lock
  no código (`processos.controller.ts:1638`). Vale uma constraint.
- **R-05 / D-06** — a segunda perna da reconciliação (venda local) nunca rodou em nenhum tenant.
