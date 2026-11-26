# CCT Exportação — pesquisa para o plano DU-E, item 3.4 (26/11/2026)

> Fonte: documentação oficial do Portal Único. Especificação: `https://docs.portalunico.siscomex.gov.br/api/cctr/cct-ext.json`
> (Swagger 2.0, "CCT Exportação" 2.0.0, `basePath /cct/api`). Páginas de exemplo em `.../pages/exemplos/cctr/`.
> Nenhuma chamada foi feita ao Portal nesta pesquisa. Itens marcados **(resumo)** vieram de leitura resumida da
> especificação e devem ser conferidos no arquivo antes de programar.

## O que é o CCT (FAQ oficial, `oficial-2026-11/faq_exportacao.txt`)
Módulo de Controle de Carga e Trânsito. Quem **registra** nele é o **depositário** (recepção e entrega da carga no
recinto) e o **transportador** (manifestação dos dados de embarque). A averbação da DU-E depende da manifestação
de embarque no CCT (FAQ 3.23). O exportador não registra nada no CCT.

## Consultas (GET) que existem
| Consulta | Caminho | Entrada | O que devolve | Uso possível no AduanExp |
|---|---|---|---|---|
| DU-E / RUC | `/ext/carga/due-ruc` | `nrDocumento` (até 50) | desembaraço/embarque antecipado, **`existeImpedimentoEmbarque`**, documentos de transporte com **`identificacaoVeiculo`**, cargas soltas/veículos, mensagens | situação física da carga da DU-E |
| Estoque por NF-e **(resumo)** | `/ext/deposito-carga/estoque-nota-fiscal/{listaNfe}` | chaves de NF-e separadas por vírgula | saldo por item/NCM no recinto | onde está a carga de cada NF-e; conferência de fim específico |
| Estoque antes da ACD | `/ext/deposito-carga/estoque-antes-acd` | filtros opcionais (chave NF-e, emitente, URF, RA, datas…) | notas recepcionadas aguardando DU-E | — |
| Estoque depois da ACD | `/ext/deposito-carga/estoque-pos-acd` | `nrDocumento` (DU-E/RUC) + filtros | cargas da DU-E em estoque | — |
| MIC / DAT / DTAI / TIF **(resumo)** | `/ext/documento-transporte/mic` (e `/dat`, `/dtai`, `/tif`) | `documentos` = número + data de emissão, separados por `\|` | **`situacaoAtual`** (ex.: "Manifestado"), **placa** do veículo, cargas com `numeroDue`, contêineres | **situação do NOSSO MIC no Portal** |
| Dados de carga e trânsito | `/ext/anuentes/{due}` | número da DU-E | `InfoCargaTransitoDTO` | (pensado para órgãos anuentes) |

Não existe consulta por placa, nem consulta de manifestação ou de entrega — essas são só registros (POST) do
transportador e do depositário.

## Quem pode chamar — **NÃO DOCUMENTADO**
Nenhuma descrição de endpoint cita perfil. A única pista é o 403 genérico ("Usuário não tem permissão de acesso
ao recurso"). A página de perfis lista IMPEXP, DEPOSIT, TRANSPORT etc. sem associar a endpoints.
**Só um teste real responde** se o perfil IMPEXP da Colorado (chave de acesso do responsável legal) consegue
consultar — 200 ou 403.

## Limite de acessos
Regra geral do Portal (por usuário, janela de 1 h, bloqueio progressivo 1 h → 6 h → 24 h, `PUCX-ER1001`). Sem
número específico para o CCT.

## Conclusão para o plano
1. **O que o exportador mais queria ver já chega pela consulta da DU-E.** O JSON real da DU-E 26BR002119417-1
   (Colorado, 26/11) trouxe, em `eventosDoHistorico`, a **manifestação de embarque por veículo (placa)**, as
   **entregas de carga** e a **carga completamente exportada** — e o AduanExp já grava e mostra esses eventos.
2. O CCT acrescentaria: **impedimento de embarque** e situação física da carga (due-ruc), **saldo por NF-e** no
   recinto (estoque-nota-fiscal) e a **situação do MIC** no Portal (documento-transporte/mic).
3. **Antes de programar:** 1 teste de leitura por consulta com a credencial da Colorado (precisa de OK do dono)
   para saber se o perfil IMPEXP tem acesso. Se der 403, o item 3.4 é descartado para o exportador (seria só para
   transportador/depositário).

## Teste real — 26/11/2026 (autorizado pelo dono; 3 GETs de leitura, Colorado, produção, perfil IMPEXP por chave de acesso)
Todas as três responderam **HTTP 200 → o perfil IMPEXP do exportador TEM acesso às consultas do CCT.**

| Consulta | Entrada | Resposta | Leitura |
|---|---|---|---|
| `GET /cct/api/ext/carga/due-ruc?nrDocumento=` | DU-E 26BR0021194171 (averbada) | `listaRetorno: []` + `CCTR-ER0172 "DU-E … já está Averbada."` | Depois da averbação o CCT não devolve mais a carga. Serve para DU-E **em andamento** (impedimento de embarque, veículo) — ainda não visto com uma em andamento. |
| `GET /cct/api/ext/deposito-carga/estoque-nota-fiscal/{chave}` | chave da **NF-e 7501** (nossa) | `estoqueNotasFiscais: []` + `CCTR-ER0003 "Nota Fiscal … é inexistente."` | A NF-e de exportação **não** é a nota recepcionada no recinto. **Inferência (não testada):** na exportação indireta quem entra no estoque do CCT são as **notas de remessa** da indústria (fim específico); a consulta teria de ser feita com a chave da remessa. |
| `GET /cct/api/ext/documento-transporte/mic?documentos=BR630004123,19-11-2026` | **nosso MIC** + data de emissão (DD-MM-AAAA) | `situacaoAtual: "Concluído"`, nº do RUT, via rodoviária, CNPJ do transportador, local de origem/destino (Ponta Porã), **condutor**, **placa do cavalo e do reboque** (batem com o processo 17696: ADZ8H72 + MAT1973), `cargas: []` | **O mais útil:** prova que o MIC emitido pelo AduanExp está no Portal e em que situação; permite **conferir placa/condutor/transportador** do Portal contra o nosso MIC. |

### Recomendação
- **Candidato a funcionalidade:** "Situação do MIC no Portal" — botão/consulta no MIC (e no cron, para MIC de viagens em andamento) mostrando a situação (ex.: Manifestado → Concluído) e **apontando divergência** de placa, reboque, condutor ou transportador entre o Portal e o nosso MIC. 1 consulta aceita vários MIC (`|`).
- **Consulta da DU-E no CCT:** só tem valor com DU-E em andamento — testar quando a 1ª DU-E de produção estiver no meio do caminho.
- **Estoque:** testar com a chave de uma **nota de remessa** antes de qualquer decisão (precisa de novo OK).
