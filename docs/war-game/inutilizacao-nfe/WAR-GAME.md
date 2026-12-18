# War game leve: inutilização de numeração da NF-e (18/12/2026)

Estado: **plano. Nada foi implementado.**

## O que se sabe (com origem)

- Não há inutilização no AduanExp (`fiscal.routes.ts`: só cancelar e carta de correção).
- ACBr: `POST /nfe/inutilizacoes` {cnpj, ambiente, ano, serie, numero_inicial, numero_final, justificativa 15–255}; há GET por id, XML e PDF (OpenAPI oficial, lido em 18/12). Resposta traz `status`, `codigo_status`, `numero_protocolo`.
- Exemplo Delphi: `E:\Acbr\...\Frm_ACBrNFe.pas:4857`. Sucesso = cStat 102; 563 = pedido da mesma faixa já existe.
- Séries: exportação = **1** (fixa no payload, `nfe-export-payload.ts:428`); devolução = **2** (`SERIE_DEVOLUCAO`).
- A numeração sai de 3 fórmulas: criação do processo, `numeroExportProjetado`/`proximoNumeroExport` e `SQL_PROX` da devolução.
- Rejeição que não é 204/539 devolve o número ao contador.
- `nfe_eventos` exige `nfe_saida_id`: não serve para inutilização.

## Fases

| Fase | Faz | Sai quando | Aborta se | Orçamento |
|---|---|---|---|---|
| 1. Banco | Tabela `nfe_inutilizacoes` (série, faixa, ano, ambiente, justificativa, status, cStat, protocolo, acbr_id, resposta, usuário); via `dba`, no `softhamdev` | Script idempotente roda 2x sem erro | Precisar alterar `nfes_saida` | 2 tentativas |
| 2. Numeração | 206 tratado como número ocupado; as 3 fórmulas pulam faixas inutilizadas **homologadas e do mesmo ambiente e série** | Check automático: faixa no meio, no início e emendada são puladas, na exportação e na devolução | Algum caminho de numeração não coberto | 2 tentativas |
| 3. Envio | Serviço ACBr + `POST /fiscal/nfe/inutilizacoes`; grava PENDENTE **antes** de chamar; reconsulta; XML/PDF | Homologação no `softhamdev`: 102 obtido e repetição dá 563 sem duplicar registro | Resposta real diferente do contrato e sem explicação | 3 envios |
| 4. Tela | Botão em Fiscal › NF-e, confirmação mostrando a faixa, lista com protocolo e XML | Fluxo completo em homologação; grid ordena e redimensiona; sem scroll de janela | — | 2 tentativas |
| 5. Revisão e publicação | `revisor` audita; migração nos tenants reais; deploy | Aprovação escrita do dono para DDL de produção e para o deploy | Revisor achar falha em numeração | 1 rodada + correção |

Fase 2 vem **antes** da 3: nunca pode existir número inutilizado que a numeração ainda ofereça.

## Riscos

| # | Como falha | Detecta | Recupera / quem decide |
|---|---|---|---|
| R1 | Inutiliza faixa errada (irreversível) | Confirmação lista números e processos atingidos | Não há volta. Operador decide na confirmação |
| R2 | Emissão fica repetindo número inutilizado | cStat 206 | 206 avança o número; check da fase 2 |
| R3 | Faixa tem nota autorizada/cancelada/em processamento | Consulta local antes; SEFAZ 241 | Recusar na tela |
| R4 | Número usado pelo Delphi, fora do AduanExp | SEFAZ 241 | Mostrar o motivo; dono/contador ajusta a faixa |
| R5 | Timeout: SEFAZ homologou e o sistema não soube | Registro PENDENTE | Reconsultar por id; 256/563 confirmam. Nunca apagar o registro |
| R6 | Homologação bloqueia número de produção | Filtro por ambiente | Coberto na fase 2 |
| R7 | Exportação: nº do processo = nº da NF-e; faixa atinge processo aberto | Cruzar faixa com `processos.numero` e `numero_nota` | Ver D-02 |
| R8 | Faixa gigante por erro de digitação (ex.: 18 → 18000) | Limite e total exibido | Ver D-03 |
| R9 | Contador não recebe o XML | Lista com download | Envio ao contador fica fora desta versão |

## Decisões que são do dono

- **D-01 Quem pode:** (a) só gerência e master **(recomendo)**; (b) só master; (c) qualquer operador.
- **D-02 Faixa com número de processo sem nota:** (a) avisar com os processos e deixar confirmar **(recomendo, segue a regra de avisar)**; (b) recusar.
- **D-03 Tamanho da faixa:** (a) acima de 50 números, exigir digitar o número final de novo **(recomendo)**; (b) recusar acima de 50; (c) sem limite.
- **D-04 Séries na tela:** (a) 1 (exportação) e 2 (devolução) **(recomendo)**; (b) só a 1.

Fora do escopo: MDF-e, NFC-e, inutilizar automaticamente, achar buracos na numeração.

A confirmar com o contador (não bloqueia): prazo legal do pedido (até o dia 10 do mês seguinte ao salto, pelo que sei; não verificado hoje).
