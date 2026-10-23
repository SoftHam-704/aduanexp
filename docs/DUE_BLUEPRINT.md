# DU-E — Blueprint de Implementação (fundação fechada)

> **Missão deste documento:** permitir que executores baratos (sonnet/haiku) implementem a rotina de
> DU-E fase a fase **sem pesquisar nem re-decidir arquitetura**. Tudo aqui foi aterrado no código real
> do AduanExp (2026-07-19) e confirmado nos docs oficiais do Portal Único Siscomex (fontes citadas).
> O que não foi confirmado está marcado **⚠ ABERTO** — não chutar.
>
> ## ⚠️ ERRATA — levantamento de 23/10/2026 (fontes primárias: manual v25 de 09/07/2026, plat-auth v75)
> Leia isto ANTES do restante; três premissas abaixo foram corrigidas:
> 1. **Perfil `IMPEXP` só aceita e-CPF** (erro `PLAT-ER2008` com e-CNPJ). As linhas que dizem que o
>    e-CNPJ do tenant/da NF-e serve para a DU-E (tabela §9 "Auth", A6, pergunta 3 do §final) estão
>    **desatualizadas**. Não testado ao vivo — confirmar com despachante antes de qualquer registro direto.
> 2. **Quem registra é pessoa**: "somente o despachante ou o próprio exportador" (manual v25); o
>    despachante é representante (Cadastro de Intervenientes), não declarante. Existe também
>    `POST /portal/api/autenticar/chave-acesso` (Client-Id/Secret/Role-Type, sem certificado).
> 3. **Não há upload de XML de DU-E pela tela do Portal** (só por serviço ou digitando); a NF-e entra
>    pela chave de 44 dígitos. O manual de referência atual é a **v25** (este documento cita a v16).
> 4. **Ambiente de validação**: a afirmação de que só aceita NF-e de produção **não tem fonte primária**.
> Consequência no produto: o AduanExp entrega o **pacote de dados** (`GET /api/due/:id/pacote`) e recebe o
> número de volta (`POST /api/due/:id/informar-registro`); o registro direto fica congelado.
> Detalhes e fontes: memória `due_levantamento_2026-10-23`.
>
> Artefatos de apoio já no repo:
> - `db/due_fase3_tenant.sql` — DDL pronto p/ rodar num tenant DEV.
> - `docs/due/duex.swagger.json` — spec OpenAPI 2.0 oficial da API DUEX (baixado de
>   `https://docs.portalunico.siscomex.gov.br/api/duex/duex.json`).
> - `docs/due/exemplos/*.xml` — exemplos XML OFICIAIS (golden files p/ o builder e testes).
> - Skill `due-routines` (`C:\Users\Systems\.claude\skills\due-routines\SKILL.md`) — cheat sheet base.

---

## 1. Tensão fiscal produção × homologação — DECISÃO A LEVAR AO DONO

**O conflito.** Regra inegociável do AduanExp: *nunca emitir NF-e em produção* (Colorado e Cosmos são
empresas reais; só homologação). Mas a DU-E — mesmo testada no ambiente de **validação**
(`val.portalunico.siscomex.gov.br`) — só aceita referência a NF-e **autorizada em PRODUÇÃO** na SEFAZ,
porque o Portal importa os dados da nota via integração Siscomex↔SPED (não existe "SEFAZ de
homologação" espelhada no Portal Único).

**Consequência:** com o AduanExp emitindo só em homologação, é **impossível registrar uma DU-E de
teste ponta-a-ponta** usando uma NF-e emitida pelo AduanExp.

**Proposta (recomendada) — 3 camadas, sem violar a regra:**
1. **Construir o módulo completo** (banco, cliente mTLS, builder XML, telas) com o registro real
   **travado por dupla chave**: `config_due.registro_habilitado = false` (por tenant) **e**
   env `DUE_REGISTRO_HABILITADO=false` (por servidor). O endpoint `/registrar` gera e valida o XML,
   grava o rascunho, mas recusa transmitir enquanto qualquer trava estiver fechada.
2. **Testar em validação com NF-e real do sistema LEGADO:** a Colorado emite NF-e de produção hoje
   pelo exportador Delphi (tbsExport). Uma chave 44 real dessas notas pode ser digitada manualmente
   num processo de teste e usada para registrar DU-E **no ambiente de validação** (que não gera efeito
   fiscal). O AduanExp continua sem emitir produção. É o único caminho de teste ponta-a-ponta hoje.
3. **Go-live real de DU-E** só quando o dono decidir levar a emissão da NF-e do AduanExp a produção
   (fim do UAT do gerente da Colorado). Aí abrem-se as duas travas e `config_due.ambiente='producao'`.

**Pergunta objetiva ao dono:** *"Aprova testar a DU-E em validação usando uma chave de NF-e de
produção emitida pelo sistema atual (Delphi) da Colorado? O AduanExp seguiria sem emitir produção."*

---

## 2. Lacunas da skill: RESOLVIDAS × ABERTAS

### 2.1 Resolvidas (confirmação em fonte oficial, 2026-07-19)

| # | Item ⚠ da skill | O que os docs confirmaram | Fonte |
|---|---|---|---|
| 1 | Paths exatos DUEX | `basePath /due/api` confirmado. **POST `/due/api/ext/due`** (registrar; body XML, `consumes application/xml`) · **PUT `/due/api/ext/due/{numero}`** (retificar; XML) · **GET `/due/api/ext/due`** (lista de links) · **GET `/due/api/ext/due/numero-da-due/{numero}`** (consulta JSON completa) · **GET `/due/api/ext/due/numero-da-ruc/{numero}`** · **GET `/due/api/ext/due/consultarDadosResumidosDUE`** · GETs de drawback/exigências. Headers obrigatórios em todas: `Authorization` (JWT) + `X-CSRF-Token`. Respostas 200/400/401/403/**422**/500. | `docs/due/duex.swagger.json` (de docs.portalunico.siscomex.gov.br/api/duex/duex.json) |
| 2 | **Não existe endpoint de CANCELAMENTO** na API externa DUEX 1.0.0 | Nenhum path de cancelar no spec. Os estados `CANCELADA_*` existem (80–83) mas a solicitação de cancelamento é feita no Portal web (ou via retificação, conforme o caso). Nossa rotina **acompanha** o cancelamento pelos eventos; não o dispara. | idem |
| 3 | Retorno do registro | `PucomexReturn`: `{ due: "NNAANNNNNNNNNN" (14, ex. 19BR0000056196), ruc: (35), message, date, cpf }`. | idem |
| 4 | Formato do nº da DU-E | 14 chars `NNAANNNNNNNNNN` (ex.: `19BR0000056196`). ⇒ `nRE` da NF-e (máx 12 díg) = **só os dígitos** do número (2+10) — bate com a nota nº 20 do MastersExport. | idem |
| 5 | Notas do produtor (5501/6501) na DU-E indireta | Mecanismo CONFIRMADO no exemplo oficial "DUE com NFe possuindo notas referenciadas (notas de remessa)": **(a)** nível-nota: dentro do `<Invoice>` da NF-e 7501, um `<ReferencedInvoice>` por nota de remessa com `<ID>` = chave da NF-e/NFF de remessa, `<TypeCode>REM</TypeCode>` e `<Submitter><ID schemeID="token">CNPJ_do_produtor</ID></Submitter>`; **(b)** nível-item: dentro de `Commodity/InvoiceLine`, um `<ReferencedInvoiceLine>` por consumo com `SequenceNumeric` (nº do item na nota de remessa), `InvoiceIdentificationID` (chave da remessa) e `GoodsMeasure/TariffQuantity` (quantidade consumida). **Isso mapeia 1:1 no nosso `consumo_entrada`** (item × nota_entrada × quantidade). | docs.portalunico.siscomex.gov.br/pages/exemplos/duex/registro-retificacao/ → `docs/due/exemplos/notas_referenciadas_remessa.fragmento.xml` |
| 6 | RUC | Até 35 chars: `<ano 1 díg (último do ano)><BR><CNPJ-raiz 8 díg (ou CPF 11)><década 1 díg (penúltimo do ano)><serial alfanumérico até 23>`. **Opcional no registro** — omitindo, o Portal gera e devolve no `PucomexReturn.ruc`. Só é obrigatório enviar `<UCR><TraderAssignedReferenceID>` na **retificação**. **Decisão: NÃO gerar RUC nós mesmos; deixar o Portal gerar.** | Manual de Preenchimento DU-E (siscomex.gov.br/.../Manual-de-Preenchimento-DU-E-v16.pdf) via interseas.com.br; exemplo oficial de retificação |
| 7 | Catálogo de Produtos pré-requisito? | **NÃO para a DU-E com NF-e.** No exemplo oficial `DeclarationNFe`, o item NÃO referencia produto de catálogo — NCM/quantidades vêm da própria NF-e (chave + `InvoiceLine/SequenceNumeric` = nItem). O que PODE ser exigido são **atributos por NCM** via `<ProductCharacteristics><TypeCode>ATT_xxxxxxxxx</TypeCode><Description>valor</Description>` (erro oficial: "Não é permitido informar atributos de NCM com valores nulos"). Catálogo obrigatório é história da DUIMP (importação). | `docs/due/exemplos/registro_1_nfe.xml`, `atributos_ncm.fragmento.xml`; docs.portalunico.siscomex.gov.br/pages/exemplos/duex/mensagens-erro-due/ |
| 8 | Ambientes | Produção `https://portalunico.siscomex.gov.br` · Validação `https://val.portalunico.siscomex.gov.br` (público, p/ dev/teste; manutenção seg–sex 18h–7h e fins de semana) · Homologação Serpro `https://hom.pucomex.serpro.gov.br` (acesso RESTRITO — não contar com ele). | docs.portalunico.siscomex.gov.br/ambientes/ |
| 9 | Auth | `POST /portal/api/autenticar` com mTLS ICP-Brasil A1/A3 + header `Role-Type` (obrigatório p/ interveniente privado; valor p/ nós: **`IMPEXP`** = Declarante Importador/Exportador). Resposta: `Set-Token` (JWT), `X-CSRF-Token` (60 min), `X-CSRF-Expiration` (ms). **Token rolling**: cada resposta regenera o token — usar sempre o da última resposta, não reautenticar por chamada. | docs.portalunico.siscomex.gov.br/introducao-api-publica/ e /pages/perfis-acesso/ |
| 10 | Eventos: push ou polling? | **Push via webhook** é o mecanismo oficial: API de notificação `POST/GET/PUT/DELETE /portal/api/ext/webhook`, evento **`duex-historico`**, payload `{tipo, descricao, data, due:{numero, ruc}}`. Receptor precisa de HTTPS público :443, TLS≥1.2, aceitar IPs 161.148.0.0/16, 189.9.0.0/16, 200.198.192.0/18, responder <3,5 s; assinatura cancela após 30 dias de falha. **Polling alternativo viável**: `GET /due/api/ext/due/numero-da-due/{numero}` devolve `situacao` + `eventosDoHistorico[]` (EventoDoHistoricoDTO: evento ≤150, motivo, detalhes ≤400, informacoesAdicionais ≤4000, responsavel, dataEHoraDoEvento). **Decisão: começar por POLLING sob demanda + botão "Atualizar"; webhook é fase futura** (exige URL pública estável). | docs.portalunico.siscomex.gov.br/pages/duex_eventos/ e /pages/webhooks/; duex.swagger.json |
| 11 | Domínio numérico `situacaoDUE` | 1 Em elaboração · 10 Registrada · 11 Apresentada p/ despacho · 15 ACD em processamento · 20 Liberada sem conferência · 21 Selecionada p/ conferência · 24/25/26 Embarque antecipado (pend. LPCO/autorizado/pend. autorização) · 30 Em análise fiscal · 35 Concluída análise fiscal · 36 Desembaraço pendente de LPCO · **40 Desembaraçada** · **70 Averbada** · 80 Cancelada pelo exportador · 81 Cancelada por expiração de prazo · 82 Cancelada pela RFB · 83 Cancelada pela RFB a pedido · 86 Interrompida. | duex.swagger.json (definição DUERemoteDTO/situacaoDUE) |
| 12 | Estrutura do XML de registro | Exemplo oficial completo salvo em `docs/due/exemplos/registro_1_nfe.xml`: `Declaration` (ns `urn:wco:datamodel:WCO:GoodsDeclaration:1`, schema `GoodsDeclaration_1p0_DUE.xsd`) → `DeclarationNFe` → `DeclarationOffice` (URF despacho + `Warehouse` recinto + TypeCode 281/22/19), `AdditionalInformation` (CUS=forma exportação 1001, TRA=via especial, AAI=observações), `CurrencyExchange/CurrencyTypeCode` (USD), `Declarant/ID` (CNPJ), `ExitOffice` (URF embarque), `GoodsShipment` → `GovernmentAgencyGoodsItem` (CustomsValueAmount, SequenceNumeric 0001, Destination/CountryCode+TariffQuantity, Commodity/{Description, ValueAmount, InvoiceLine/SequenceNumeric}, GoodsMeasure/NetNetWeightMeasure, GovernmentProcedure/CurrentCode=enquadramento 80000) + `Invoice`(chave 44, TypeCode 388) + `TradeTerms/ConditionCode` (Incoterm). | `docs/due/exemplos/registro_1_nfe.xml` |

### 2.2 Que seguem ⚠ ABERTAS

| # | Item | O que falta / onde confirmar |
|---|---|---|
| A1 | **XSD `GoodsDeclaration_1p0_DUE.xsd` (arquivo)** | O nome é referenciado nos exemplos, mas o download do arquivo não foi localizado nas páginas públicas. Obter no Manual DU-E/portal (ou por engenharia dos exemplos — os 6 golden files no repo cobrem nossos casos). Sem o XSD, a validação da Fase D é estrutural (golden files), não schema-formal. |
| A2 | **Regra oficial de preenchimento do `nRE`/detExport quando a DU-E ainda não existe** | Na prática (MastersExport, nota 20) o nRE levou os dígitos da DU-E — o que implica DU-E registrada ANTES da NF-e 7501?? Ordem real usada pela Colorado a confirmar com o despachante/gerente. O motor atual (`nfe-export-payload.ts`) usa `processos.registro_exportacao || chave_due` — flexível para as duas ordens. Confirmar no Manual da NF-e (Anexo II, grupo detExport) e com o contador. |
| A3 | **Códigos operacionais da Colorado**: URF de despacho/embarque, recintos, enquadramento (80000 = exportação definitiva comum?), forma de exportação p/ **indireta** (CUS: 1001 é "por conta própria" — indireta pode exigir outro código) | Tabelas de domínio TABX: docs.portalunico.siscomex.gov.br/pages/tabelas_dominio/ + despachante da Colorado. São PARÂMETROS (config_due), não arquitetura — não bloqueiam nenhuma fase de código. |
| A4 | **Atributos ATT_* exigidos pelas NCMs da Colorado** | Depende da NCM real exportada. Estratégia: registrar em validação e tratar o 422 (mensagem cita o atributo faltante); ou consultar módulo Classif/Atributos. Campo `due_itens.atributos jsonb` já previsto. |
| A5 | **Pós-averbação → SPED/NF-e** | O retorno da averbação ao SPED é automático do lado da Receita (evento de averbação na NF-e). Não achamos doc que exija ação do ERP. Tratar como "nenhuma ação"; validar na 1ª averbação real. |
| A6 | **Credenciamento do ambiente de validação** | Docs dizem que `val` é público, mas exige o mesmo mTLS + Role-Type — logo o e-CNPJ da Colorado precisa estar habilitado (Radar/Portal). Checar com o despachante se o CNPJ já opera o Portal (provável: já registram DU-E manualmente hoje). |

---

## 3. Modelagem de dados — DDL pronto

**Arquivo: `db/due_fase3_tenant.sql`** (rodar no tenant DEV `softhamdev` primeiro; via subagente `dba`).

Desenho (tudo no schema do tenant, FKs indexadas, `numeric`, snapshots imutáveis):

```
due            1 processo → N tentativas; ÍNDICE ÚNICO PARCIAL garante 1 DU-E "viva"
               por processo (lição F1 do war game). numero(14) NNAANNNNNNNNNN + CHECK,
               ruc(35), status (RASCUNHO/REGISTRANDO/REJEITADA/ERRO + eventos Siscomex
               verbatim), situacao_siscomex (int, domínio item 2.1#11), ambiente
               validacao|producao, xml_enviado/json_retorno/json_consulta = SNAPSHOT.
               FK → processos.id e nfes_saida.id (a chave 44 vive lá).
due_itens      espelho do GovernmentAgencyGoodsItem ENVIADO: sequencia, invoice_line
               (nItem da 7501), valores numeric, enquadramentos varchar(5)[],
               atributos jsonb. FK → itens_processo.id. UNIQUE (due_id, sequencia).
due_notas_ref  tipo EXPORT (Invoice 388 = NF-e 7501) | REMESSA (ReferencedInvoice REM =
               nota do produtor 5501/6501). Nível-nota (due_item_id NULL) e nível-item
               (due_item_id + item_nota + quantidade = ReferencedInvoiceLine).
               FK → notas_entrada.id amarra no estoque.
due_eventos    EventoDoHistoricoDTO; UNIQUE (due_id, evento, data_evento) = idempotência
               de consulta/webhook.
config_due     singleton: ambiente, registro_habilitado (trava da decisão do dono),
               role_type IMPEXP, URFs/recintos/forma de exportação (⚠ A3).
config_certificado  singleton: PFX bytea + senha AES-256-GCM (ver §5).
```

**De onde vem cada dado do XML** (mapa fonte→destino p/ o executor da Fase D):

| Elemento XML | Fonte no AduanExp |
|---|---|
| `Declarant/ID` | `config_emitente.cnpj` |
| `DeclarationOffice`, `ExitOffice`, `Warehouse`, CUS/TRA | `config_due` (singleton) |
| `CurrencyExchange/CurrencyTypeCode` | `processos.moeda_id → public.moedas` (código ISO) |
| `TradeTerms/ConditionCode` | `processos.incoterm_id → public.incoterms` (sigla) |
| `Invoice/ID` (chave 44) | `nfes_saida.chave_acesso` (status='AUTORIZADA', tipo='EXPORTACAO') |
| `Invoice/ReferencedInvoice` (REM) | `consumo_entrada(origem='EXPORT') → notas_entrada.chave` + `fornecedores.cnpj` (Submitter) |
| item: `Commodity/InvoiceLine/SequenceNumeric` | `itens_processo.sequencia` (nItem de saída) |
| item: `ReferencedInvoiceLine` | `consumo_entrada.quantidade` + `notas_entrada_itens.numero_item` (= `itens_processo.sequencia_xml`) |
| item: `CustomsValueAmount` / `ValueAmount` | `itens_processo.valor_total` (± frete conforme incoterm — regra a fechar c/ despachante, ⚠ A3) |
| item: `NetNetWeightMeasure` | `itens_processo.peso_liquido` |
| item: `Destination/CountryCode` | `processos.pais_destino_id → public.paises` (ISO alfa-2) |

Compatibilidade: ao registrar com sucesso, gravar `due.numero` também em `processos.chave_due`
(as telas/checklist existentes já leem esse campo — ver `processos.controller.ts` linha 266).

---

## 4. Arquitetura do módulo backend

Padrão RepOne, espelhando `modules/mic/`:

```
backend/src/modules/due/
├── due.routes.ts          # authMiddleware + tenantMiddleware; rotas abaixo
├── due.controller.ts      # handlers (query pg direta via req.db)
├── siscomex.client.ts     # mTLS + auth token rolling + wrappers HTTP + parser 422
├── due-xml-builder.ts     # WCO GoodsDeclaration via xmlbuilder2
└── due_schema.sql -> ../../../../db/due_fase3_tenant.sql (referência)
```

### 4.1 Contrato de rotas (montar em `app.ts` como `/api/due`)

| Método/rota | Faz | Resposta |
|---|---|---|
| `GET /` | lista DU-Es do tenant (join processos: numero, cliente, status, numero_due, data_registro) | `{success, data:[...]}` |
| `GET /processos-elegiveis` | processos com NF-e 7501 `AUTORIZADA` em `nfes_saida` e sem DU-E "viva" | idem |
| `GET /:id` | detalhe: due + itens + notas_ref + eventos ordenados | idem |
| `POST /` | body `{processo_id}` → monta rascunho (itens de `itens_processo`, notas de `consumo_entrada`), grava `due` status `RASCUNHO` + filhos | 201 |
| `PUT /:id` | edita campos do rascunho (valores, enquadramentos, atributos) — só status `RASCUNHO`/`REJEITADA` | 200 |
| `GET /:id/xml` | gera o XML (builder) SEM transmitir — preview/validação | `{xml}` |
| `POST /:id/registrar` | **travas**: `config_due.registro_habilitado` && `env DUE_REGISTRO_HABILITADO` (senão 409 explicando §1). Gera XML → `POST {base}/due/api/ext/due` → grava `numero`/`ruc`/`xml_enviado`/`json_retorno`, status `REGISTRADA`, espelha `processos.chave_due` | 200 / 422 |
| `POST /:id/consultar` | `GET {base}/due/api/ext/due/numero-da-due/{numero}` → atualiza `situacao_siscomex`, `canal`, datas, `json_consulta`; upsert `due_eventos` (UNIQUE ignora repetidos); status ← último evento | 200 |
| `PUT /:id/retificar` | regenera XML **com `<UCR>`** → `PUT {base}/due/api/ext/due/{numero}` | 200 / 422 |
| `DELETE /:id` | apaga só `RASCUNHO`/`REJEITADA`/`ERRO` (nunca DU-E registrada) | 200 |

**Sem rota de cancelar** (não existe na API externa — item 2.1#2); o cancelamento aparece via consulta.

### 4.2 `siscomex.client.ts` — cliente mTLS + sessão rolling

```ts
// Esqueleto de referência (Fase C implementa)
import https from 'https';
import { request } from 'undici'; // ou axios com httpsAgent

const BASES = {
  validacao: 'https://val.portalunico.siscomex.gov.br',
  producao:  'https://portalunico.siscomex.gov.br',
};

interface Sessao { jwt: string; csrf: string; expiraEm: number; agent: https.Agent }
const sessoes = new Map<string, Sessao>();          // key = `${cnpj}:${ambiente}`

// 1) Agent mTLS por tenant: https.Agent({ pfx: Buffer, passphrase, keepAlive: true })
//    PFX/senha vêm de config_certificado (§5) — senha decifrada com CERT_SECRET_KEY.
// 2) autenticar(): POST {base}/portal/api/autenticar, headers { 'Role-Type': config_due.role_type }.
//    Captura headers da RESPOSTA: 'set-token' → jwt, 'x-csrf-token' → csrf,
//    'x-csrf-expiration' → expiraEm (ms epoch).
// 3) chamar(metodo, path, body?): usa sessão em cache se expiraEm - now > 60s, senão autentica.
//    Headers de envio: { Authorization: jwt, 'X-CSRF-Token': csrf,
//                        'Content-Type': 'application/xml' (POST/PUT XML) }.
//    APÓS CADA RESPOSTA: se vierem set-token/x-csrf-token novos, ATUALIZAR a sessão
//    (token rolling 60 min — NUNCA reautenticar a cada chamada).
//    401 → invalidar sessão, reautenticar 1x, repetir a chamada (retry único).
// 4) parse422(body): registro/retificação devolvem 422 com lista de mensagens
//    (formato das páginas mensagens-erro-due) — extrair texto amigável tipo
//    extractErrorMessage da ACBr; guardar bruto em due.motivo_rejeicao.
// 5) DUE_MOCK=1 (env): curto-circuito que devolve PucomexReturn fake
//    ({due:'26BR0000000001', ruc:'6BR12345678201MOCK...'}) sem rede — p/ dev/testes.
```

**Libs:** `xmlbuilder2` (serialização — já é a recomendação da skill), `fast-xml-parser` (parse de
retornos XML se necessário; consultas são JSON). HTTP: `undici` nativo ou `axios` com `httpsAgent`
— seguir o que o projeto já usa no servidor (axios é o padrão do frontend; no backend a ACBr usa
fetch/axios — verificar `services/acbr.service.ts` na Fase C e manter o mesmo).

### 4.3 Máquina de estados (`due.status`)

```
RASCUNHO ── registrar() ──► REGISTRANDO ──► 200 ─► REGISTRADA  (grava numero+ruc, snapshot XML)
   ▲                            │
   │                            ├─► 422 ─► REJEITADA  (motivo_rejeicao; editável e re-registrável)
   └────── PUT /:id ◄───────────┴─► erro rede/5xx ─► ERRO (retry manual; NÃO apagar linha)
REGISTRADA ── consultar()/webhook ──► status = último evento Siscomex verbatim:
   DISTRIBUICAO → CONCLUSAO_DA_CONFERENCIA_ADUANA → DESEMBARACADA (40)
   → CARGA_COMPLETAMENTE_EXPORTADA → AVERBADA_SEM_DIVERGENCIA (70, terminal-feliz)
   | CANCELADA_* (terminais; liberam o processo p/ nova DU-E via índice parcial)
```
Espelha o `nfe_status`/fluxo de `emitirNfe` (reserva → transmite → atualiza ou marca rejeição);
a "reserva" aqui é a linha `RASCUNHO`, e o índice único parcial `unq_due_processo_viva` faz o papel
do `idx_nfes_saida_processo_ativo` (impede corrida de dupla DU-E).

---

## 5. Gap do certificado — proposta concreta

**Hoje** (`config.controller.ts` → `enviarCertificado`): o PFX+senha chegam por
`PUT /api/config/certificado` e vão **direto à ACBr** (`acbr.uploadCertificado`, campo `password` —
ver memória `acbr_cert_dto_password`); **nada fica no nosso banco** (só o timestamp
`certificado_enviado_em`). A DU-E é integração **direta** → o mTLS precisa do PFX **do nosso lado**.

**Proposta (Fase B):**
1. Nova tabela **`config_certificado`** (já no DDL): `pfx bytea` + `senha_cifrada text` +
   `validade_ate` — singleton por tenant (o isolamento schema-per-tenant é a fronteira natural;
   cada tenant só enxerga o próprio certificado).
2. **Alterar `enviarCertificado`** para, na MESMA transação: (a) continuar enviando à ACBr como hoje
   (NF-e não muda); (b) gravar o PFX em `config_certificado.pfx` e a senha cifrada com
   **AES-256-GCM** usando chave de servidor `CERT_SECRET_KEY` (env novo, 32 bytes; formato
   `ivB64:tagB64:cipherB64`; helper em `shared/utils/crypto.ts` com `encryptSecret`/`decryptSecret`
   via `node:crypto`); (c) extrair `validade_ate` do cert (parse PKCS#12 com `node-forge` OU deixar
   nulo na v1 — não bloquear a fase por isso).
3. **Regras duras:** a senha nunca sai em resposta de API; nunca logar; `GET` de config devolve só
   `{tem_certificado: true, validade_ate}`. Deploy: `CERT_SECRET_KEY` entra no `.env` do servidor
   (processo à parte, como o SMTP/nodemailer — deploy não toca env).
4. Migração operacional: o cert da Colorado precisa ser **re-enviado** uma vez pela tela de
   Configurações após o deploy (não há como recuperar da ACBr). Documentar no manual.

---

## 6. Frontend (esboço)

- **Navegação:** menu **EXPORTAÇÃO**, junto de MIC/CRT/Fatura Agregada (memória
  `nav_mic_crt_due_sao_exportacao` — DU-E já estava prevista lá). Rota **`/exportacao/due`**.
- **Módulo:** `frontend/src/modules/due/pages/DuePage.tsx` seguindo o padrão das telas de MIC/CRT
  (DataGrid com sort+resize, sem scroll de janela, DS areia/navy/mostarda).
- **Tela mínima (Fase F):**
  1. Grid de DU-Es (processo, cliente, nº DU-E, RUC, status com badge, data registro) + botão
     "Nova DU-E" que lista os **processos elegíveis** (NF-e 7501 autorizada, sem DU-E viva).
  2. Painel/rota de detalhe: dados do rascunho (valores, enquadramento, URFs herdadas da config),
     itens com as notas de remessa vinculadas (de `consumo_entrada` — só leitura), botão
     **"Ver XML"** (preview), **"Registrar"** (desabilitado com tooltip da trava §1 enquanto
     `registro_habilitado=false`) e **"Atualizar status"** (consulta).
  3. Timeline de eventos (due_eventos) no detalhe — análogo ao acompanhamento da NF-e.
- **Configurações:** aba DU-E em Configurações (config_due: ambiente, URFs/recintos, forma de
  exportação, trava registro_habilitado — trava só editável por admin).

---

## 7. Plano FASEADO para executores (specs fechadas)

> Ordem: A → B → C → D → E → F. C e D são paralelizáveis após A/B. Modelo sugerido por fase.
> Toda fase termina com os critérios de aceite verificados e SEM tocar em nada fora dos arquivos listados.

### Fase A — DDL no tenant DEV (executor: **sonnet** — banco = via subagente `dba`)
- **Fazer:** revisar e aplicar `db/due_fase3_tenant.sql` no `softhamdev` (primário SP1,
  `SET search_path TO "softhamdev", public`). NÃO propagar a colorado/cosmos ainda.
- **Aceite:** (1) script roda 2× sem erro (idempotência); (2) `unq_due_processo_viva` barra 2ª DU-E
  ativa no mesmo processo (INSERT de teste + rollback); (3) `chk_due_numero` barra `'12345'`;
  (4) auditoria FK-sem-índice = 0 nas 6 tabelas novas; (5) singletons barram 2ª linha.

### Fase B — Certificado local + crypto (executor: **sonnet**)
- **Fazer:** `shared/utils/crypto.ts` (AES-256-GCM encrypt/decrypt com `CERT_SECRET_KEY`);
  alterar `config.controller.ts#enviarCertificado` conforme §5; `env.ts` ganha `CERT_SECRET_KEY`
  (obrigatório em produção, default dev); GET de config passa a devolver `{tem_certificado, validade_ate}`.
- **Arquivos:** `backend/src/modules/config/config.controller.ts`, `backend/src/shared/utils/crypto.ts`
  (novo), `backend/src/config/env.ts`.
- **Aceite:** upload de um PFX de teste grava linha em `config_certificado` com `pfx` não-nulo e
  `senha_cifrada` no formato `iv:tag:cipher`; `decryptSecret(senha_cifrada)` devolve a senha original
  (teste unitário); nenhuma resposta de API contém a senha ou o base64 do PFX; ACBr continua
  recebendo o cert (fluxo NF-e inalterado).

### Fase C — Cliente Siscomex mTLS (executor: **sonnet**)
- **Fazer:** `backend/src/modules/due/siscomex.client.ts` conforme §4.2 (autenticar, sessão rolling
  por `cnpj:ambiente`, chamar(), parse422, `DUE_MOCK=1`). Sem rotas ainda.
- **Aceite:** testes unitários (sem rede, mockando o HTTP): (1) 1ª chamada autentica e as 2 seguintes
  NÃO reautenticam; (2) headers `set-token`/`x-csrf-token` de cada resposta substituem os da sessão;
  (3) 401 dispara reautenticação única + retry; (4) 422 com corpo de exemplo vira mensagem amigável
  + bruto preservado; (5) `DUE_MOCK=1` devolve PucomexReturn fake sem rede.

### Fase D — Builder XML WCO + golden tests (executor: **sonnet**)
- **Fazer:** `backend/src/modules/due/due-xml-builder.ts` com `xmlbuilder2`: função
  `buildDueXml(dados)` → variante `DeclarationNFe`, na ordem exata do exemplo oficial
  (`DeclarationOffice → AdditionalInformation(CUS/TRA/AAI) → CurrencyExchange → Declarant →
  ExitOffice → GoodsShipment{GovernmentAgencyGoodsItem*, Invoice+ReferencedInvoice*, TradeTerms}
  [→ UCR só na retificação]`). Entrada = shape agregado do §3 (mapa fonte→destino). Números com
  ponto decimal, sem separador de milhar; chave 44 com `schemeID="token"`.
- **Aceite:** golden tests comparando a SAÍDA do builder (alimentado com os dados dos exemplos)
  contra `docs/due/exemplos/registro_1_nfe.xml` e `notas_referenciadas_remessa.fragmento.xml`
  (normalizar whitespace/comentários antes do diff); round-trip `fast-xml-parser` sem perda;
  retificação inclui `<UCR>` e registro NÃO inclui.

### Fase E — Rotas/controller/estados (executor: **sonnet**)
- **Fazer:** `due.routes.ts` + `due.controller.ts` conforme §4.1 e §4.3; montar em `app.ts`
  (`/api/due`); queries de elegibilidade/montagem do rascunho a partir de `processos`,
  `itens_processo`, `nfes_saida`, `consumo_entrada`, `notas_entrada(_itens)`, `fornecedores`;
  travas do §1 no `/registrar`; espelho `processos.chave_due`.
- **Aceite:** com `DUE_MOCK=1` num tenant DEV semeado: criar rascunho de um processo com NF-e
  autorizada (itens e notas_ref materializados corretos vs consumo_entrada); `/registrar` com travas
  fechadas → 409 com mensagem da decisão; travas abertas + mock → status REGISTRADA, numero/ruc
  gravados, `xml_enviado` não-nulo, `processos.chave_due` atualizado; 2º registro do mesmo processo
  → barrado pelo índice; `/consultar` (mock de payload DUE com eventosDoHistorico) upserta eventos
  sem duplicar ao repetir.

### Fase F — Frontend (executor: **sonnet**; layout mecânico pode descer p/ **haiku** com o padrão MIC aberto ao lado)
- **Fazer:** §6 — grid + detalhe + timeline + aba de config. Copiar padrões de
  `frontend/src/modules/mic/` (grid sort/resize, layout sem scroll de janela).
- **Aceite:** navegação EXPORTAÇÃO → DU-E lista as DU-Es; fluxo completo com backend em `DUE_MOCK=1`
  funciona da tela (criar → ver XML → registrar → timeline); botão Registrar desabilitado com
  tooltip quando travado; nenhum componente definido dentro de render (memória
  `feedback_componente_no_render`).

### Fase G — Hardening/futuro (backlog, não bloqueia)
- Webhook receptor (`POST /api/due/webhook` público + assinatura em `/portal/api/ext/webhook`) —
  exige URL pública e IPs liberados (item 2.1#10).
- Retificação pós-ACD, drawback, LPCO (exemplos oficiais já salvos como referência).
- Job de polling automático das DU-Es não-terminais (cron leve, análogo ao sync da NF-e).
- Propagar DDL a colorado/cosmos + capítulo do manual do usuário.

### O que NUNCA delegar sem revisão (revisor/arquiteto)
Mudanças em: snapshot fiscal (`xml_enviado`), índice `unq_due_processo_viva`, crypto do certificado,
travas do registro. São os 4 pontos caros de errar.

---

## 8. Perguntas para o dono / contador / despachante (NÃO-código)

1. **(Decisão §1)** Aprova testar DU-E em **validação** usando chave de NF-e de produção emitida pelo
   sistema Delphi atual da Colorado? (AduanExp segue sem emitir produção.)
2. O CNPJ da Colorado já está **habilitado no Radar** e opera o Portal Único (registram DU-E
   manualmente hoje? por despachante próprio ou terceirizado?). Quem detém o perfil **IMPEXP**?
3. O **e-CNPJ A1** da Colorado (o mesmo da NF-e) está vinculado/aceito no Portal Único? Há
   procuração eletrônica para despachante que precise ser mantida?
4. **Códigos operacionais** (⚠ A3): URF de despacho e de embarque, códigos de recinto (Ponta Porã /
   Corumbá — corredores), enquadramento da operação (80000?), forma de exportação correta para
   **exportação indireta por trading** (CUS), Incoterm praticado (TradeTerms).
5. Ordem real praticada hoje: a DU-E é registrada **antes ou depois** da NF-e 7501? Como preenchem o
   `nRE`/campo de registro na nota? (⚠ A2)
6. As NCMs exportadas exigem **atributos** no Portal? (o despachante sabe de cabeça; senão o 422 do
   ambiente de validação nos conta — ⚠ A4)
7. Quando a averbação sai, o processo interno deles faz algo com o comprovante (arquivo o extrato da
   DU-E? contabilidade precisa do PDF)? — define se precisamos de impressão/extrato na tela.

---

*Blueprint produzido em 2026-07-19 (arquiteto Fable). Fontes primárias: docs.portalunico.siscomex.gov.br
(duex.json, exemplos duex, introducao-api-publica, ambientes, perfis-acesso, duex_eventos, webhooks),
Manual de Preenchimento DU-E v16 (siscomex.gov.br). Grounding: processos.controller.ts,
nfe-export-payload.ts, config.controller.ts, database.ts, fase1_nucleo.sql, exportacao_fase1_processos_tenant.sql.*
