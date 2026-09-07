# Backup — transporte do tenant `colorado` (antes do recadastro)

> Capturado em **04/08/2026**, antes de zerar motoristas/veículos para popular com dados reais.
> Motivo: o motorista está com **CPF e CNH fictícios**; os veículos aparentam ser reais.
> Nenhum MIC/CRT referenciava estes registros (`mic`, `mic_motoristas`, `mic_veiculos` = 0),
> então a remoção não quebra vínculo nenhum.

## Motorista (⚠️ documentos fictícios)

| campo | valor |
|---|---|
| nome | LOIDIMAR ROMERO ROSSATTI |
| CPF | `123.456.789-00` ← **fictício** |
| CNH | `01234567890` ← **fictício** |
| categoria | E |
| vencimento CNH | 30/05/2027 |
| telefone / e-mail | (vazios) |

## Veículos

| tipo | placa | UF | marca | ano | RENAVAM | carroceria | capacidade | tara |
|---|---|---|---|---|---|---|---|---|
| Cavalo | `AFC8881` | MS | SCANIA | 2008 | 00940448378 | — | 40,00 | 17,00 |
| Reboque | `ABB2691` | MS | KRONE | — | — | Granelera | 4000,00 | — |
| Semi-reboque | `ATP0C12` | MS | — | — | — | — | 3000,00 | — |

**Composição:** o cavalo `AFC8881` estava vinculado ao reboque `ABB2691` e ao semi-reboque
`ATP0C12`, todos com o mesmo motorista, todos `proprio = true`, país BRASIL.

**Proprietário do cavalo:** RODOPONTA TRANSPORTADORA LTDA-ME · RNTRC 44447300 · tipo `TAC-Agregado`.

## Transportadora

| campo | valor |
|---|---|
| nome | RODOPONTA TRANSPORTADORA LTDA |
| CNPJ | 12.902.419/0001-18 |
| RNTRC | 44447300 |
| UF | MS |

> ⚠️ Esse RNTRC (`44447300`) é o **mesmo** gravado em `config_emitente.rntrc` da Colorado.
> Vale conferir com eles qual é o certo: o RNTRC do emitente e o da transportadora serem
> idênticos pode ser correto (frota agregada) ou ser herança de preenchimento de teste.

## Para restaurar, se necessário

Os dados acima bastam para recriar os três veículos e a composição. Os `id` (UUID) originais
não são preservados — qualquer vínculo novo terá IDs diferentes, o que não afeta nada por não
haver movimento.
