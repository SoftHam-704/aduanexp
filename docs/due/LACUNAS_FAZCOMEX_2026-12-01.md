# Lacunas para deixar o FazComex — anexação, LPCO e "Relatório de Recepção de Carga" (01/12/2026)

> **Pesquisa somente leitura.** Nenhuma chamada ao Portal Único, nenhum acesso ao FazComex, nenhum segredo lido.
> Fontes: documentação pública do Portal (`docs.portalunico.siscomex.gov.br`, baixada em 01/12/2026), manuais
> oficiais em `gov.br/siscomex` e arquivos do repositório.
> Marcação: **[DOC]** = está escrito na fonte citada · **[HIPÓTESE]** = dedução minha, precisa de prova.

Especificações oficiais usadas (baixar de novo antes de programar; versões de 01/12/2026):
- Anexação: `https://docs.portalunico.siscomex.gov.br/api/anex/edocex.json` (OpenAPI 3.0.1, "Anexação Eletrônica de Documentos" 1.2.0).
- LPCO: `https://docs.portalunico.siscomex.gov.br/api/talp/talpco.json` (Swagger 2.0, basePath `/talpco/api`).
- CCT recepção assíncrona: `https://docs.portalunico.siscomex.gov.br/api/cctr/cct-rcar.json`.
- CCT: `https://docs.portalunico.siscomex.gov.br/api/cctr/cct-ext.json` — **idêntico** ao `docs/due/cct-ext.json` do repo (conferido byte a byte).

---

## 1. Anexação eletrônica de documentos (dossiê da DU-E)

### O que é e quando a exportadora precisa
- Quando a DU-E cai em canal diferente de verde, ou a fiscalização pede documento, **a anexação é feita na própria DU-E**. [DOC] `docs/due/oficial-2026-11/faq_exportacao.txt:450-451` (FAQ 3.21).
- Na exportação, os documentos vão **direto na DU-E ou no LPCO**. [DOC] Manual do Módulo Anexação, versão de 27/11/2026, seção 3.1 — `https://www.gov.br/siscomex/pt-br/informacoes/manual-anexacao-v5`.
- **O dossiê da DU-E nasce sozinho**: "Nos processos em que a Anexação de Documentos é feita diretamente no LPCO, na DU-E ou na Duimp, os dossiês são criados automaticamente pelo sistema". [DOC] mesmo manual, seção 5.
- Tipos de documento previstos incluem **Fatura Comercial (49), Fatura Proforma (50), Romaneio de Carga / packing list (73), MIC/DTA ou TIF/DTA (60), Conhecimento de Embarque (30), Certificado de Origem (19), Laudo Técnico (56)**. [DOC] `https://docs.portalunico.siscomex.gov.br/pages/exemplos/anex/anex-tipos-documento-operacao` (exemplo; a lista real para DU-E vem do serviço de tipos).
- Formatos aceitos: TXT, RTF, DOC(X), ODT, CSV, XLS(X), ODS, **PDF**, PPT(X), ODP, XML, BMP, PNG, JPG; **15 MB por arquivo**. [DOC] manual Anexação, seção 3.1; e `edocex.json` campo `arquivo` ("15MB, aproximadamente 20MB em BASE64").

### API oficial — **existe e aceita DU-E**
| Passo | Endpoint | Observação |
|---|---|---|
| Tipos de documento da DU-E | `GET /edocex/api/ext/tipos-documentos-operacao/DUE` | [DOC] `edocex.json` |
| Palavras-chave do tipo | `GET /edocex/api/ext/tipos-documentos/{idTipoDocumento}/palavras-chave` | "a palavra-chave obrigatória deve ser a primeira da lista" [DOC] descrição da API |
| **Anexar** | `POST /edocex/api/ext/documentos-operacao` — JSON: `tipoOperacao: "DUE"`, `numeroOperacao` (14 car., ex. `19BR0000000530`, sem hífen), `idTipoDocumento`, `palavrasChave`, `nomeArquivo`, `arquivo` (base64), `tipoAcesso` | Obrigatórios: arquivo, idTipoDocumento, nomeArquivo, numeroOperacao, palavrasChave, tipoOperacao. [DOC] schema `ParametroAnexarDocumentoPorOperacao` |
| Listar o que já foi anexado | `GET /edocex/api/ext/documentos-operacao/v2/DUE/{numero}` | A versão sem `v2` é descontinuada na 1ª release de 2026. [DOC] |
| Aviso de documento novo | evento push `anex-disp-doc` | [DOC] `https://docs.portalunico.siscomex.gov.br/pages/exemplos/anex/anex-eventos-disp-doc/` |

- **Assinatura digital: não precisa mais.** "A partir da primeira release de 2026, os documentos anexados não serão mais assinados digitalmente. O campo 'assinatura' será removido da API e, caso enviado, será ignorado." [DOC] `edocex.json`, descrição de `POST /documentos-operacao`. O schema atual já não tem o campo `assinatura` (conferido).
- `tipoAcesso` para DU-E, perfis privados: `1` = todos os órgãos da operação; `2` = só RFB e SEFAZ. [DOC] schema, campo `tipoAcesso`.
- **"Criar dossiê" e "vincular dossiê" são só para DI/LI/RE/DT** [DOC] `edocex.json` (`POST /dossies`, `POST /vinculos-dossies`). Para DU-E não é preciso: o dossiê é automático (manual, seção 5).
- **Não há DELETE** na API. [DOC] lista de caminhos do `edocex.json`.
- **O Portal não devolve o arquivo que o setor privado anexou**: "Não é possível realizar o download de documentos anexados pelos perfis privados." [DOC] `GET /documentos/download/{idDocumento}`. → o AduanExp precisa guardar a própria cópia.

### Credencial
- A API não cita perfil por endpoint. O schema fala em "Perfis do setor privado" (campo `tipoAcesso`). O manual fala em "importador, exportador e seus representantes legais". [DOC]
- **Nossa chave PF IMPEXP deve servir — [HIPÓTESE] provável, não documentada.** A mensagem "Não é possível a anexação de documentos em DU-E no perfil de acesso público" (`docs/due/oficial-2026-11/duex_mensagens-alerta-due.txt:25`) indica que o bloqueio é para o acesso público, não para o declarante.
- Prova barata: 1 `GET tipos-documentos-operacao/DUE` com a chave da Colorado (leitura; precisa de OK do dono). A chave TRANSPORT não tem papel aqui.

### Por que foi descartado antes, e o que mudou
- `docs/PLANO_DUE_E_DESPACHANTES.md:99` descartou por dois motivos: (a) "registrar dossiê só está descrito para DI/LI/RE/DT"; (b) anexos deixariam de ser assinados.
- (a) **não se aplica**: a DU-E não precisa registrar dossiê (é automático) e `POST /documentos-operacao` aceita `DUE`. (b) **joga a favor**: sem assinatura, o envio é um JSON simples.
- O cliente confirmou que usa (pedido do dono, 01/12). O FazComex mostra "Registrar Dossiê" e assinatura de até 2 min (`docs/concorrencia/FAZCOMEX_LEVANTAMENTO_2026-11-26.md:56-57`) — **[HIPÓTESE]** tela antiga ou genérica para DI/LI.

### Tamanho e riscos
- **Tamanho: M.** O cliente HTTP já faz sessão, CSRF e rolling (`backend/src/modules/due/siscomex.client.ts`), mas força `Content-Type: application/xml` em POST/PUT (`siscomex.client.ts:288`). Precisa aceitar JSON. Falta: tabela para guardar o arquivo e o recibo (DBA), tela de envio (tipo + palavras-chave + arquivo) e lista do que já foi enviado.
- **Ganho grande:** o AduanExp já gera **Fatura Comercial e Packing List** por processo (`frontend/src/modules/processos/components/DocsProcessoModal.tsx:5-14`) e o MIC. Dá para anexar sem o usuário baixar e subir arquivo. Ressalva: esses PDFs saem no navegador (`exportarPdf`); o envio teria de partir do navegador (PDF → base64 → backend) ou o PDF teria de ser gerado no servidor.
- **Risco: irreversível.** Sem DELETE: documento errado fica no dossiê, visível à RFB (e aos órgãos, se `tipoAcesso=1`). Pede confirmação forte antes de enviar.
- **Não muda dado da DU-E nem o canal.** Não trava despacho. Ajuda a cumprir exigência (há `GET /due/api/ext/due/{numero-da-due}/exigencias-fiscais` para ler a exigência — `docs/due/duex.swagger.json`).

---

## 2. LPCO — o PEDIDO da licença

### O que é e quando a exportadora precisa
- LPCO = Licenças, Permissões, Certificados e Outros documentos, exigidos pelo órgão anuente conforme NCM/atributos/enquadramento. Saber se precisa: simulador de tratamento administrativo. [DOC] `faq_exportacao.txt:518-519` (FAQ 3.39).
- Pode vincular LPCO **ainda não deferido**: a DU-E fica com controle administrativo "pendente" e o embarque bloqueado, se o modelo impedir o desembaraço. [DOC] `faq_exportacao.txt:692-693` (FAQ 9.3).
- Pode pedir o LPCO **depois** da DU-E, mas aí precisa **retificar** a DU-E para informar o número; campos "origem DU-E" precisam ser **iguais** na DU-E e no LPCO. [DOC] `faq_exportacao.txt:712-713` (FAQ 9.11) e `:718-719` (FAQ 9.14).
- Divergência dá "O LPCO … é incompatível com a operação". [DOC] `faq_exportacao.txt:696-697` (FAQ 9.5).
- Prazo do anuente: até 30 dias. [DOC] `faq_exportacao.txt:688-689` (FAQ 9.1).
- Regra geral: LPCO "FLEX" vale para várias DU-E (prazo/quantidade/valor); exceções valem para uma só. [DOC] `faq_exportacao.txt:734-744` (FAQ 9.20).
- Pode alterar antes do deferimento **só se ainda não vinculado** a DU-E. [DOC] `faq_exportacao.txt:710-711` (FAQ 9.10).
- **ANP:** o pedido de exportação com anuência prévia é analisado pela ANP via Siscomex, com país, URFs, NCM, unidade e quantidade estatística, peso líquido, descrição, valor em US$ e contato do responsável. [DOC] Resolução ANP 959/2023, arts. 8 e 10 (texto em `https://leis.org/anp/lei/resolucao/2023/959/...`; conferir no DOU antes de citar ao cliente). Exportar exige **autorização da ANP para comércio exterior** (art. 3), com dispensas no art. 4 — e "a dispensa … não acarreta a dispensa de anuência prévia" (art. 4, §2).
- Código do modelo ANP: o site do FazComex cita "E0079" (`https://www.fazcomex.com.br/npe/lpco-exportacao-anp/`). **[HIPÓTESE]** formato oficial tem 6 caracteres (`ONNNNN`, `talpco.json`), então deve ser `E00079` — **não confirmado**. Fonte oficial: planilha "Tratamentos Administrativos, Modelos de LPCO e Atributos na Exportação" (Siscomex → Tratamento Administrativo de Exportação → "Download de todos os tratamentos") ou `GET /ext/lpco/modelo/consulta/ANP`.
- Número do caso real `E2600520308` bate com a lei de formação `OAANNNNNNNN` (E + ano 26 + sequencial). [DOC] `talpco.json`, parâmetro `numero`.
- MAPA e IBAMA sem LPCO: a DU-E mostra `situacaoDoTratamentoAdministrativo` (DEFERIDO/DISPENSADO/PENDENTE/EM_PROCESSAMENTO/IMPEDIDO) e, por item, `tratamentosAdministrativos` com `codigoLPCO`, `orgaos`, `situacao`, `impeditivoDeEmbarque`. [DOC] `docs/due/duex.swagger.json` (definições `DUE` e `TratamentoAdministrativo`). A DU-E de exemplo do repo veio `DISPENSADO` (`backend/src/modules/due/fixtures/due-consulta-averbada.json`).

### Como o AduanExp está hoje
- Só **cita** o número: `AdditionalDocument CategoryCode=LPCO`, por item (`backend/src/modules/due/due-xml-builder.ts:66` e `:148-155`). O LPCO é cadastrado por NCM (`backend/src/modules/due/due.controller.ts:827-845`). O próprio código avisa que a posição do elemento não foi provada em registro real (`due-xml-builder.ts:149-150`).

### API oficial — **existe, JSON, sem assinatura digital citada**
| Passo | Endpoint | Observação |
|---|---|---|
| Precisa de LPCO? | `POST /talpco/api/ext/simular-ta/exportacao` (ncm, país, enquadramento, situação especial, atributos) | [DOC] `talpco.json`, `SimularTaExportacaoFiltros` |
| Modelos do órgão | `GET /ext/lpco/modelo/consulta/{codigoOrgao}` (ex.: ANP) | [DOC] |
| Formulário do modelo | `GET /ext/lpco/modelo/{codigoModelo}` e `GET /ext/lpco/modelo/{codigoModelo}/{ncm}` | Campos variam por modelo e NCM [DOC] |
| **Pedir** | `POST /ext/lpco` — `codigoModelo`, `listaCamposFormulario[]`, `listaNcm[]`, `informacaoAdicional`, `dispensaTaxa`… | Obrigatórios: `codigoModelo`, `listaCamposFormulario`. Exemplo completo: `https://docs.portalunico.siscomex.gov.br/pages/exemplos/talp/lpco-exportacao/` |
| Acompanhar | `GET /ext/lpco/{numero}`, `GET /ext/lpco/consulta` (filtros: exportador, `due`, NCM, situação…), `GET /ext/lpco/{numero}/historico` | Situações: PARA_ANALISE, EM_ANALISE, EM_EXIGENCIA, DEFERIDO, INDEFERIDO, VENCIDO, AGUARDANDO_PAGAMENTO… [DOC] |
| Exigência | `GET /ext/lpco/exigencia/{numeroLpco}`, `PUT /ext/lpco/exigencia/cumprir/{numeroLpco}/{n}` | [DOC] |
| Taxa | `POST /ext/lpco/{numero}/pagamento-taxa` | Alguns órgãos cobram taxa de anuência. [DOC] manual LPCO, item 2.1 |
| Prorrogar / retificar | `POST /ext/lpco/prorrogacao/{numLpco}`, `POST /ext/lpco/retificacao/{numeroLpco}` | [DOC] |
| Anexar documento ao LPCO | anexação com `tipoOperacao: "LPCO"` (seção 1) | O LPCO tem dossiê automático, até 40 documentos. [DOC] manual LPCO v22, item 1.3 |
| Avisos | eventos push `talp-altsit-lpco-anu`, `talp-inclusao-exig`… | [DOC] `https://docs.portalunico.siscomex.gov.br/pages/lpco_eventos_intervenientes/` |

- Alguns endpoints são do **anuente** (alterar situação, incluir exigência, aceitar/negar prorrogação ou retificação). [HIPÓTESE] pelo nome e pelo schema `AlterarSituacaoLpcoRequest` (datas de vigência, canal); o exportador só usa pedir/consultar/cumprir/prorrogar/retificar.
- Na tela, o Portal permite **criar LPCO a partir de outro do mesmo modelo** [DOC] manual LPCO v22 (versão de 26/11/2026), item 1.1 d. Na API não existe "copiar". **[HIPÓTESE]** dá para ler o LPCO anterior (`GET /ext/lpco/{numero}`) e reenviar os campos num `POST` novo — conferir se o formato de leitura casa com o de envio.
- Limite novo: no máximo 100 itens por pedido. [DOC] `https://docs.portalunico.siscomex.gov.br/rn/r77-azuis/`.

### Credencial
- O manual fala em "perfil do Exportador" e valida se o usuário "representa o CPF/CNPJ" (manual LPCO v22, itens 1.2 e 5). `talpco.json` não cita IMPEXP; só diz que a consulta por chave de acesso é do perfil TERCEIROS. **IMPEXP: [HIPÓTESE] provável, não documentada.**
- Prova barata e útil: `GET /talpco/api/ext/lpco/consulta?tipo-operacao=EXPORTACAO&importador-exportador=<CNPJ>&orgao-anuente=ANP` (leitura; OK do dono). Se der 200, já traz os 2 LPCO ANP reais e, com `GET /ext/lpco/{numero}`, o modelo e os campos usados — base para "repetir o último pedido".

### Tamanho e riscos
- **Consultar e acompanhar LPCO (situação, vínculo, vencimento, alerta): P.**
- **Pedido só do modelo ANP: M.** Formulário dirigido por `GET modelo/{codigo}/{ncm}`, preenchido com dados da NF-e/DU-E.
- **Pedido genérico (qualquer órgão/modelo): G.** Formulário dinâmico, atributos compostos (`valorComposto`), taxas, exigências.
- **Riscos:** pedir LPCO é um **ato formal perante a ANP** — prazo de até 30 dias, pode ter taxa, gera histórico no órgão. Campo "origem DU-E" diferente → LPCO incompatível → **desembaraço travado** até retificar. Vincular LPCO pendente bloqueia embarque se o modelo impedir. Depois de vinculado, o LPCO não pode mais ser alterado (FAQ 9.10). Volume baixo (2 de 32 DU-E) → retorno pequeno para o tamanho G.

---

## 3. "Relatório de Recepção de Carga" (PDF do FazComex)

### O que é
- **Não achei nenhum documento oficial do Portal com esse nome.** Varri o índice da documentação (`https://docs.portalunico.siscomex.gov.br/`), os exemplos do CCT e o manual de exportação da RFB. Os mais próximos são a "Consulta de Estoque" e a "Consulta de Extrato da Recepção" (protocolo assíncrono). A FAQ diz que não existe PDF completo da DU-E, só extrato simplificado (`faq_exportacao.txt:483-487`, FAQ 3.26).
- **[HIPÓTESE] É um PDF montado pelo FazComex** com dados da recepção da carga no CCT. Ele aparece no painel da DU-E ao lado de "Relatório resumo (PDF)" (`docs/concorrencia/FAZCOMEX_LEVANTAMENTO_2026-11-26.md:39`), e o PDF nunca foi aberto (`docs/PLANO_DUE_E_DESPACHANTES.md:98`).
- Contexto oficial: a recepção é registrada pelo **depositário** no CCT, com base nas notas fiscais que acompanharam a carga. Se a nota é recepcionada no local de despacho da DU-E com quantidade e NCM compatíveis, a carga é apresentada para despacho (ACD) automaticamente. [DOC] FAQ de exportação do Siscomex, `https://www.gov.br/siscomex/pt-br/informacoes/perguntas-frequentes/perguntas-frequentes-exportacao`.
- A consulta de estoque mostra "em que local e sob a responsabilidade de quem se encontram as cargas" e "todas as movimentações (recepção e entrega)"; é livre, sem dado sigiloso. [DOC] Manual de Exportação da RFB, "Consulta de Estoque" (`https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/manuais/exportacao-portal-unico/copy3_of_introducao/consulta-de-estoque`).

### De onde podemos tirar os dados (tudo GET; IMPEXP já provado nos 3 primeiros)
| Fonte | O que traz para um "relatório de recepção" | Situação |
|---|---|---|
| `GET /cct/api/ext/deposito-carga/estoque-nota-fiscal/{chaves}` | por NF-e: URF, **recinto**, **data do registro em estoque**, **responsável (depositário)**, **peso aferido** na recepção ou motivo de não pesagem, e **saldo por item/NCM** | [DOC] `docs/due/cct-ext.json`, `estoqueNFE`. IMPEXP = 200, mas a NF-e 7501 da Colorado voltou "inexistente" (`docs/due/CCT_PESQUISA_2026-11-26.md:52`) |
| `GET /cct/api/ext/carga/due-ruc?nrDocumento=` | impedimento de embarque, desembaraço, documentos de transporte com veículo, volumes/granel | [DOC] `cct-ext.json`. 200, mas **vazio depois da averbação** (`CCTR-ER0172`) — `CCT_PESQUISA_2026-11-26.md:51` |
| `GET /cct/api/ext/documento-transporte/mic?documentos=` | situação do MIC, RUT, transportador, condutor, placas | Já em uso ("Situação do MIC no Portal") — `CCT_PESQUISA_2026-11-26.md:53` |
| `GET /cct/api/ext/deposito-carga/estoque-antes-acd` / `estoque-pos-acd` | notas recepcionadas aguardando DU-E / cargas da DU-E em estoque, com recinto e responsável | [DOC] `cct-ext.json`. Não testado |
| Consulta da DU-E (já feita) | `situacoesDaCarga` (código, descrição, recinto, URF, responsável), `dataDoAcd`, `responsavelPeloACD` (`RECEPCAO_NO_CCT`), eventos ("Apresentação para despacho", "Entrega de carga - URF … RA …", "Carga Completamente Exportada") | [DOC] `duex.swagger.json` (`SituacaoDaCargaDTO`); forma real em `backend/src/modules/due/fixtures/due-consulta-averbada.json` |
| `GET /cct/api/ext/recepcao/{numeroMIC}/{data}/extrato` | só o **protocolo** da recepção assíncrona (situações do processamento e erros), não os dados da carga | [DOC] `cct-rcar.json`. Perfil não documentado; [HIPÓTESE] pensado para quem registrou (depositário) |

### Dá para gerar a partir do que já consultamos?
- **Sim, em boa parte — [HIPÓTESE] até ver um PDF real.** Um relatório "recepcionada em <recinto>, por <depositário>, em <data>, peso aferido X kg × peso declarado Y kg, saldo por item" sai do `estoque-nota-fiscal` + DU-E + MIC.
- **Dois cuidados:**
  1. **Momento.** O CCT apaga a visão da carga depois da averbação (due-ruc). **[HIPÓTESE]** o estoque também. O relatório teria de ser **fotografado e guardado** enquanto a DU-E anda (no cron que já consulta a DU-E), não gerado depois.
  2. **Qual nota consultar.** A NF-e 7501 não aparece no estoque. **[HIPÓTESE]** no corredor rodoviário (MIC/DTA pré-ACD) a recepção é pelo documento de transporte, ou pelas notas de remessa da indústria (fim específico). Testar com a chave de uma **nota de remessa** e com uma DU-E **em andamento** (já previsto em `CCT_PESQUISA_2026-11-26.md:57-58`).
- **Tamanho: P–M.** P se o PDF for um extrato do que já temos (motor de PDF próprio, skill `documento-pdf-vetorial`). M se precisar de snapshot no cron + tabela (DBA).
- **Risco: nenhum para o despacho.** Só leitura. Custo = consultas no limite de acesso por hora do Portal (`docs/due/oficial-2026-11/pages_limites-acesso.txt`).
- **Passo que tira a dúvida de graça:** pedir ao cliente (João) **um PDF desse relatório** e para que ele o usa. Nós não abrimos o FazComex.

---

## 4. Credenciais — resumo
- Chave PF **IMPEXP**: provada em DU-E e em 3 GETs do CCT (`CCT_PESQUISA_2026-11-26.md:46-53`). Para **anexação** e **LPCO** a documentação **não diz** por endpoint; o texto dos manuais (exportador e representantes legais) indica que serve. Prova: 1 GET de leitura em cada API, com OK do dono.
- Chave PF **TRANSPORT**: não é necessária para nenhum dos três itens.
- Lista de perfis do Portal não associa perfil a endpoint (`docs/due/oficial-2026-11/pages_perfis-acesso.txt:8`).

## 5. Tabela final

| Item | API existe? | Credencial | Tamanho | Recomendação de ordem |
|---|---|---|---|---|
| Relatório de Recepção de Carga | Não há "relatório" oficial; os **dados** existem por GET no CCT e na DU-E | IMPEXP (provada nos GETs do CCT) | P–M | **1º** — pedir o PDF de exemplo ao cliente; depois montar com snapshot enquanto a DU-E anda. Sem risco ao despacho. |
| Anexação eletrônica (dossiê da DU-E) | **Sim** — `POST /edocex/api/ext/documentos-operacao` com `tipoOperacao=DUE`, JSON + base64, **sem assinatura** desde 2026 | IMPEXP provável (não documentada) — provar com 1 GET | M | **2º** — provar o perfil; anexar Fatura/Packing List/MIC já gerados pelo AduanExp. Irreversível (sem DELETE): confirmação forte antes de enviar. |
| LPCO — consultar/acompanhar | **Sim** — `GET /talpco/api/ext/lpco/consulta` e `/{numero}` | IMPEXP provável — provar com 1 GET | P | **3º** — junto com a prova de perfil; alerta de situação/vencimento na DU-E. |
| LPCO — pedido | **Sim** — `POST /talpco/api/ext/lpco` (formulário dinâmico por modelo/NCM) | IMPEXP provável | M (só ANP) / G (genérico) | **4º** — só o modelo ANP, com "repetir o último pedido"; genérico só se outro cliente pedir. Ato formal no órgão; divergência com a DU-E trava o desembaraço. |

## 6. O que ficou incerto
1. Se a chave PF IMPEXP chama `edocex` e `talpco` (não documentado). Resolve com 1 GET em cada (OK do dono).
2. O conteúdo exato do "Relatório de Recepção de Carga" do FazComex. Resolve com 1 PDF de exemplo do cliente.
3. Se os dados de estoque do CCT somem depois da averbação, e qual chave de nota (remessa? MIC?) aparece no estoque da Colorado.
4. Código oficial do modelo de LPCO da ANP (E00079?) e se ele é FLEX, cobra taxa e impede o desembaraço.
5. Se o formato de `GET /ext/lpco/{numero}` serve para reenviar num `POST` (copiar pedido).
6. A posição do `AdditionalDocument` LPCO no XML da DU-E ainda não foi provada em registro real (`due-xml-builder.ts:149-150`).
