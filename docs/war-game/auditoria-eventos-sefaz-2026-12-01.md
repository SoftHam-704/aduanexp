# Auditoria — eventos SEFAZ/Portal que confiam no HTTP e não no veredito (01/12/2026)

> Origem: dois defeitos reais no mesmo dia — espelho do DANFE da devolução com o próximo número (Aquidaban, NF-e 10)
> e cancelamento gravado sem a SEFAZ aceitar (Colorado, NF-e 17707). Auditoria adversarial do `revisor` (somente
> leitura) + medição de exposição nos 3 tenants (leitura) + consulta à ACBr (GET, pelo servidor).
> Veredito do revisor: **REPROVADO**. [C] = confirmado no código · [H] = depende do formato real da resposta.

## Já corrigido hoje
| Commit | O quê | Situação |
|---|---|---|
| 1a8ff82 | Espelho do DANFE da devolução mostra a nota emitida (XML autorizado) | publicado |
| cfbae80 | Cancelamento NF-e só vale com 135/136/155; MDF-e cancelar/encerrar com `recusaDaSefaz` | publicado |
| e1af67d | CC-e só vale com 135/136; recusada = `CCE_RECUSADA`; janela lista só CC-e aceitas | **não publicado** |
| (dba) | NF-e 17707 Colorado restaurada para AUTORIZADA (backup `colorado._bkp_nfes_saida_17707_20261201`) | feito |

## Exposição medida nos dados reais (01/12, leitura)
- **Nenhuma** nota duplicada (processo ou venda local com 2+ NF-e AUTORIZADA) em nenhum tenant.
- **Memorando / NCM por Nota com número do PROCESSO ao lado da chave da NF-e real:** Cosmos **171** processos,
  Aquidaban **24**, Colorado **6** (nota reemitida com outro número).
- **Possíveis NF-e órfãs (Colorado):** 17379, 17443, 17571 — tentativas com timeout SOAP na SEFAZ-MS; a ACBr só sabe
  "erro"; o sistema gravou REJEITADA e reemitiu com número novo (17398, 17444, 17572). Se a SEFAZ autorizou algum,
  existe NF-e autorizada que o AduanExp não conhece. **Verificar na SEFAZ pela chave** (ou o contador tentar
  inutilizar — inutilização recusada = número usado).
- FK `nfe_eventos → nfes_saida ON DELETE CASCADE` nos 3 tenants (achado 8).
- MDF-e em PROCESSANDO: 0. CCT: produção ainda travada (sem manifestação real).

## Achados (ordem de gravidade)
1. **BLOQUEIA — reemissão após `erro`/timeout sai com número NOVO** [C caminho, H desfecho] — `processos.controller.ts`
   ~1801-1807, ~2001-2006, ~2038-2042; `devolucao-emissao.ts` ~285-299, ~322-325 (o catch de rede devolve o número).
   Comentário em `fiscal.controller.ts` ~139-143 afirma o contrário. Correção: depois de `erro`/sem resposta,
   reemitir com o MESMO número; no 204/539 ler a chave do motivo e, se for deste processo, parar e reconsultar.
   → **war game antes** (numeração fiscal, produção).
2. **CCT manifestar grava MANIFESTADA para qualquer 2xx** [H forte] — `cct.controller.ts` ~197-209. Ler `mensagens`/
   `erros`; `-ER` = REJEITADA; sem confirmação = EM_DUVIDA.
3. **Memorando de Exportação e NCM por Nota imprimem `p.numero`** [C] — `processos.controller.ts` 2427, 2458, 2483.
   Usar `ns.numero` (e data) da NF-e AUTORIZADA, como `fatura.controller.ts` ~62.
4. **Espelho NF-e (processo) depois de emitida usa o próximo número** [C] — `processos.controller.ts` ~2338.
   Mesma regra da devolução: emitida mostra a emitida.
5. **MDF-e `status:"erro"` fica PROCESSANDO para sempre** [C] — `mdfe.controller.ts` ~698-705. `erro` → REJEITADO.
6. **Inclusão de condutor / DF-e trata "sem código" como aceito** [C/H] — `mdfe.controller.ts` ~869-873. Usar `recusaDaSefaz`.
7. **Lacunas do cfbae80** — sem estado INDETERMINADO (pendente/erro sem código → "não cancelou"); duplicidade de evento
   (573/631) vira "não cancelou"; reconciliação do encerramento só no caminho de exceção; recusa de MDF-e sem rastro em
   `mdfe_eventos`; erro de rede (`fetch` sem timeout) não vira AcbrError. Correção: 3 saídas (OK/RECUSADO/INDETERMINADO);
   indeterminado e duplicidade → `consultar` e decidir pelo `status` da raiz; gravar recusa do MDF-e.
8. **Excluir devolução apaga NF-e CANCELADA e seus eventos (CASCADE)** [C] — `devolucao-emissao.ts` ~52-61. Bloquear se
   houver `nfes_saida` com `acbr_id` (ou FK NO ACTION, via dba).
9. **DU-E "Informar" grava REGISTRADA sem confirmar no Portal** [C] — `due-informar.ts` ~53-62; `sincronizarDue` não
   confere as NF-e. Gravar REGISTRADA_LOCAL_PENDENTE; conferir chaves.
10. **Distribuição DF-e avança o NSU mesmo com documento que falhou** [C] — `compras.controller.ts` ~267-278.
11. **Denegada tratada como rejeição** (110/301/302 devolvem o número) [C] — precisa estado DENEGADA (schema → dba).
12. DU-E vai a EM_DUVIDA quando nada foi enviado (trava 60 s / 401) [C] — cosmético.
13. Retificação "incerta" da DU-E sem evento [C] — cosmético.
14. E-mail de NF-e habilitado para CANCELADA/REJEITADA [C/H] — cosmético.
15. Dados velhos: devolução autorizada pela reconsulta não atualiza `vendas_locais`; MDF-e ENCERRADO pela consulta sem
    `encerrado_em` [C] — cosmético.

## Não verificado pelo revisor
Formato real das respostas da ACBr para cancelamento/encerramento/condutor/DF-e/distribuição em casos pendente/erro e
duplicidade de evento; se a ACBr pode devolver `erro` com a nota autorizada (as 3 órfãs acima são esse caso); formato
do POST de manifestação no CCT; consulta de DU-E de outra empresa; `due-conciliacao-lote.ts` (leitura superficial).
