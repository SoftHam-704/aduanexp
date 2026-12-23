# War game leve: entrada de devolução de exportação (CFOP 3503) — 18/12/2026

Estado: **plano. Nada foi implementado.**

## Caso que motivou
Aquidaban, NF 10391 (14/11/2026, produção, 7501, R$ 75.865,30, 30 itens, 234 caixas, processo 10392,
MIC BR585008458). A carga não cabe na carreta e passou o prazo de cancelamento. Operador quer dar entrada
de devolução e emitir nova saída.

## O que se sabe (com origem)
- Modelo do sistema antigo: NF 10158 (ref. 10136), entrada (tpNF 0), "DEVOLUCAO MERCADORIA EXPORTADA",
  CFOP 3503, CST 41, destinatário o importador (exterior), série 1, informa CBS 49,37 e IBS 5,48.
  **Só temos o DANFE, não o XML.** O valor é pequeno (R$ 6.618,62): pode ter sido devolução PARCIAL.
- O código não tem 3503/1503. A devolução existente é de compra (saída, série 2, `vendas_locais`).
- `nfes_saida`: CHECK de origem só aceita EXPORTACAO (processo) e LOCAL (venda_local).
- Índice único `idx_nfes_saida_processo_ativo`: 1 nota PROCESSANDO/AUTORIZADA por processo.
- Saldo efetivo (`shared/utils/saldo-efetivo.ts`) conta como exportado o que tem nota AUTORIZADA.
- A numeração de exportação olha AUTORIZADA/PROCESSANDO.

## Desenho proposto
- A entrada é uma linha nova em `nfes_saida` (tipo próprio, ligada ao processo e à nota original).
- Só quando a SEFAZ autorizar a entrada (100), a original passa a `DEVOLVIDA`, na mesma transação.
  Isso libera o processo para ajustar itens e emitir de novo, e a sobra volta ao estoque.
- A original nunca é apagada nem vira "cancelada".

## Fases
| Fase | Faz | Sai quando | Aborta se | Orçamento |
|---|---|---|---|---|
| 0. Fiscal | Contador responde D-01 e D-03; obter o XML da NF 10158 | XML em mãos e decisões no ledger | Sem XML e sem definição do contador | — |
| 1. Banco | Tipo novo, vínculo com a original, índice "uma entrada ativa por original"; via `dba`, no softhamdev | Script roda 2x sem erro | Precisar alterar payload já emitido | 2 tentativas |
| 2. Regras | Revisar TODO leitor de `nfes_saida` (numeração, estoque, processo, MIC, CRT, DU-E, chaveamento, relatórios, contador, inutilização, reconsulta, cancelamento) | Check automático: processo liberado, saldo certo, número não reoferecido, DEVOLVIDA não "ressuscita" | Algum leitor sem comportamento definido | 2 tentativas |
| 3. Emissão | Payload espelhado do XML original (tpNF 0, finNFe 4, NFref, 3503), homologação no softhamdev | cStat 100; rejeição ou timeout deixam a original intacta | Rejeição sem explicação | 3 envios |
| 4. Tela | Botão na nota autorizada, conferência antes de enviar, avisos de MIC/CRT/DU-E | Fluxo completo: devolver, ajustar processo, reemitir | — | 2 tentativas |
| 5. Publicação | `revisor` audita; DDL nos 4 tenants; deploy | Aprovação escrita do dono | Falha em numeração ou estoque | 1 rodada + correção |

## Riscos
| # | Como falha | Detecta | Recupera / quem decide |
|---|---|---|---|
| R1 | CFOP ou IBS/CBS errado numa nota que depois de 24 h não se cancela | Contador (fase 0); homologação | Só com nota de ajuste; contador |
| R2 | Estoque liberado antes da autorização: mercadoria em dois processos | Check da fase 2 | Marcar DEVOLVIDA só com cStat 100 |
| R3 | Número da nota devolvida é oferecido de novo | Check da numeração | DEVOLVIDA e a entrada contam como usadas |
| R4 | "Reconsultar" volta a original para AUTORIZADA (já houve caso parecido em 05/08) | Check | Reconsulta nunca sai de DEVOLVIDA |
| R5 | MIC/CRT/MDF-e seguem com a nota devolvida e a carga é barrada na fronteira | Aviso na conferência | Operador troca a nota; ver D-05 |
| R6 | DU-E já registrada com a nota | Aviso; perguntar ao despachante | Despachante retifica ou cancela |
| R7 | Contador não recebe a original ou a entrada no envio de XML | Check de relatórios | As duas entram |
| R8 | Timeout: SEFAZ autorizou a entrada e o sistema não soube | Linha PROCESSANDO; reconsulta | Não emitir outra; reconsultar |
| R9 | Devolver nota cuja carga já saiu | Confirmação explícita na tela | Operador responde; não há trava automática |
| R10 | Sistema antigo emitindo na mesma série: número duplicado | cStat 204/539 | Retry que já existe |

## Decisões do dono (e do contador)
- **D-01 Total ou parcial:** (a) só total, com nova saída do que couber **(recomendo para a 1ª versão; é o que o operador pediu)**; (b) total e parcial (devolver só a sobra, mantendo a original).
- **D-02 Quem pode:** (a) gerência e master **(recomendo)**.
- **D-03 Tributação (contador):** 3503 vale para carga que não chegou a sair? Qual CST/cClassTrib de IBS/CBS?
- **D-04 Série:** (a) 1, como o sistema antigo **(recomendo)**; (b) 2.
- **D-05 MIC com a nota:** (a) avisar e o operador troca **(recomendo)**; (b) retirar do MIC sozinho.
- **D-06 A carga de agora:** (a) emitir a entrada no sistema antigo se a carreta não puder esperar; (b) esperar o AduanExp.

Fora do escopo: devolução de nota já embarcada/averbada, devolução de nota emitida fora do AduanExp.

## Atualização 18/12: XML da NF 10158 obtido
`C:\Users\Systems\Documents\50260911807017000171550010000101581000220752-nfe.xml` (autorizada, cStat 100).
- ide: série 1, tpNF 0, idDest 3, finNFe 4, indPres 1, indIntermed 0.
- **Duas** `NFref`: a nota do fornecedor (fim específico) e a exportação original.
- dest: `idEstrangeiro` vazio, indIEDest 9, UF EX, cPais 5860.
- Item: CFOP 3503, `detExport/exportInd` (nRE 999999999999, chave do fornecedor, qExport), ICMS40 CST 41
  orig 1, IPI CST 99, II zerado, PIS/COFINS 49, `impostoDevol` pDevol 0.
- IBS/CBS **misto**: 36 itens 000/000001 (0,1% e 0,9%) e 4 itens 410/410004. Contador decide (D-03).
- transp modFrete 1; cobr/fat presente; pag tPag 90.
