# Plano de trabalho — DU-E (acompanhamento) e o nicho de despachantes

> **Criado em 26/11/2026.** Origem: o levantamento do FazComex (`docs/concorrencia/FAZCOMEX_LEVANTAMENTO_2026-11-26.md`)
> e a **auditoria adversarial do Fable** sobre ele, que o reprovou como base de decisão para um módulo de despachante.
> Ordem = **importância**. Não se pula etapa: cada item diz o que o libera.
> Atualize o campo **Situação** e o **Registro** no fim do arquivo a cada passo.

## Como ler
- **Situação:** ⬜ a fazer · 🟨 em andamento · ✅ feito · ⏸️ congelado · ❌ descartado
- **Quem decide:** itens marcados **[DONO]** só andam com o OK do Hamilton.
- **Evidência:** `E0` hipótese · `E2` lido no código / documentação oficial · `E3` testado · `E4` em produção real.

---

## 0. Decisões pendentes do dono (antes de qualquer outra coisa)

| # | Decisão | Por que agora | Situação |
|---|---|---|---|
| D1 | **[DONO]** O documento do levantamento fica no repositório? (ler antes os **termos de uso do FazComex** pela conta legítima) | O acesso foi feito com a conta de um cliente (Colorado); se houver violação, recai sobre ele. Os commits `cd98d08` e `c33aac5` estão só na máquina local — dá para decidir **antes** do push e do `sync-repo`. | ⬜ |
| D2 | **[DONO]** Autorizar 1–2 consultas de **leitura** ao Portal Único com a credencial da Colorado em **produção** (item 2.1) | É o único jeito de validar a rotina de acompanhamento com dado real. | ✅ autorizado 26/11 — feita **1** consulta (HTTP 200) |
| D3 | **[DONO]** Não repetir sessão no FazComex com conta de cliente | Regra para o futuro. | ⬜ |

---

## 1. Prioridade máxima — 1ª DU-E de produção registrada pelo AduanExp e a cobrança

**Por quê:** é o objetivo do dono desde 24/11 e a decisão de 22/08 ("prioridade é quilometragem, não feature"). Hoje há **zero** DU-E de produção registrada pelo sistema; a cobrança do serviço depende da primeira. Nada abaixo passa na frente disto.

| # | Passo | Critério de pronto | Situação |
|---|---|---|---|
| 1.1 | João registra a 1ª DU-E pelo AduanExp (Colorado, que tem os 17/17 atributos) e mostra a Amarildo/Rubens | DU-E com número de produção gravada na tabela `due` do tenant `colorado` | 🟨 01/12: fatura pedida ao João; falta ligar `DUE_REGISTRO_HABILITADO` no servidor (OK do dono). **02/12: tentativa à tarde (NF-e 17728–17738, 2 carretas, 1 DU-E) não avançou; o João vai registrar no Portal e o AduanExp puxa de lá. A 1ª DU-E direta segue pendente; falta apurar o que travou. Registrada fora em 02/12 15:21: DU-E 26BR002218710-1. Rateio de peso por quantidade (como o FazComex) publicado em 02/12 e testado no rascunho das 11 notas: bateu com o Portal. Ensaio do XML com LPCO (sem transmitir) bateu nos totais e nas amostras. 03/12: DU-E puxada do Portal para o AduanExp (Registrada, 11 NF-e, 41 itens); valores e pesos por nota batem com os MICs BR630004135/4136 e o CRT BR630004135** |
| 1.2 | **[DONO]** Cobrar o serviço depois da demonstração | — | ⬜ |
| 1.3 | Cosmos e Aquidaban: chave de acesso + atributos | Mesmo critério do 1.1 por tenant | ⬜ |

Memórias relacionadas: `due_cobranca_demonstracao`, `due_pesquisa_2026-11-24`, `feedback_due_peso_manual` (João remaneja peso à mão — **sem** distribuição automática).

---

## 2. Correções no acompanhamento da DU-E (defeitos reais, confirmados no código)

**Por quê:** o acompanhamento até a averbação **já existe** (cron `backend/scripts/consultar-dues.ts`, eventos/canal/averbação em `due.controller.ts`, tela com "Caminho até a averbação"). Mas ele nunca rodou com dado real do Portal e tem 3 defeitos. Quando a 1ª DU-E real existir (item 1), estes defeitos aparecem na frente do cliente.

| # | Passo | Evidência | Critério de pronto | Situação |
|---|---|---|---|---|
| 2.1 | **Validar com JSON real:** buscar a consulta de uma DU-E já averbada da Colorado (ex.: 26BR002119417-1, que tem 10 NF-es nossas) e passá-la por `aplicarConsultaDue` no `softhamdev`. Trocar o payload fictício de `due.check.ts` pelo real (sem dados pessoais). | `E2` — o check usa `situacao: 70`, `canal: 'verde'` e eventos com nome de enum; o Portal devolve texto | Check verde com o JSON real; divergências listadas e corrigidas | ✅ 26/11 (`E3`) — fixture `backend/src/modules/due/fixtures/due-consulta-averbada.json` (sem dados pessoais); `due.check.ts` 5b–5e verdes |
| 2.2 | **Datas de desembaraço e averbação:** usar `dataDaAverbacao` do Portal em vez da data do último evento; corrigir o casamento de "desembaraçada" | `E2` — `due.controller.ts:1203-1215` | Datas iguais às do Portal na DU-E de teste | ✅ código 26/11 (`E3`); **falta publicar** |
| 2.3 | **Sessão e trava de 60 s por pessoa, não por CNPJ:** a chave PF age por pessoa; hoje a chave da sessão é `cnpj:ambiente:credencial` e a trava/limite são por empresa. Mesma pessoa em dois tenants → o 2º leva PLAT-ER2033 e o cron pula a empresa inteira | `E2` — `siscomex.client.ts:56,61,173`; `consultar-dues.ts:32,62` | Cron agrupa por credencial; teste com 2 tenants e a mesma chave passa | ✅ código 26/11 (`E3` em teste, sem rede): sessão/trava por pessoa (`chaveDaCredencial`), cron com orçamento e bloqueio por pessoa; `siscomex.client.check.ts` cenário 6 (7 aceites). **Falta publicar** |
| 2.4 | **Exigência depois da averbação:** o cron exclui `AVERBADA%`; uma exigência fiscal posterior nunca aparece | `E2` — `consultar-dues.ts:76` | Averbadas recentes (ex.: até 30 dias) seguem sendo consultadas com frequência menor | ✅ código 26/11: 1×/semana por 30 dias após a averbação, depois das em andamento; SQL validado em modo ENSAIO nos 4 tenants. **Falta publicar** |

---

## 3. Ganhos para os clientes atuais (têm base no código)

| # | Passo | Evidência | Situação |
|---|---|---|---|
| 3.1 | **Descobrir DU-E registrada fora** (pelo FazComex, por exemplo) a partir da chave da NF-e que **nós** emitimos: `GET /ext/due?nota-fiscal={chave}`. Reaproveitar `createDue` e o "informar registro". Na DU-E adotada, mostrar os itens/pesos do `json_consulta` (os que o João registrou), não os calculados por nós (`DueWizard.tsx` soma os itens locais). | `E3` em teste (Portal simulado, `due.check` 8a–8h) | ✅ código 26/11 — botão **Procurar no Portal** na janela "Informar DU-E registrada"; 2 chamadas no caso feliz; só adota se as NF-e baterem; **falta publicar e o 1º uso real** (a DU-E que o João registrar por fora) |
| 3.2 | **Alertas:** ler `exigenciaAtiva`, `bloqueio` e `impedidoDeEmbarque`, que já chegam no `json_consulta` e ninguém usa | `E3` em teste (`due.check` 5h–5i) | ✅ código 26/11 — coluna **Alerta** na lista (Impedida / Bloqueio / Exigência) e faixa no acompanhamento; **falta publicar** |
| 3.3 | **Webhook `duex-historico`** (aviso do Portal quando a DU-E muda), reduzindo consultas. Requisitos: HTTPS na 443, resposta em até 3,5 s; o corpo traz só tipo/data/número/RUC (a consulta continua necessária); **não** cobre manifestação/entrega de carga (isso é CCT). Já previsto: `DUE_BLUEPRINT.md`, `db/due_fase3_tenant.sql` (`origem` aceita 'WEBHOOK') | `E2` — docs.portalunico.siscomex.gov.br/pages/webhooks e /pages/duex_eventos | ⬜ |
| 3.4 | Consulta ao **CCT** (estoque por NF-e, documentos de transporte por RUC com placa) — conversa com MIC e chaveamento | `E2` — pesquisa em `docs/due/CCT_PESQUISA_2026-11-26.md`: consultas existem (DU-E/RUC, estoque por NF-e, situação do MIC); **a documentação não diz se o perfil IMPEXP pode chamá-las** | ✅ testado 26/11 (`E4` — 3 GETs reais, HTTP 200): **IMPEXP tem acesso**. Consulta do MIC devolve situação ("Concluído"), transportador, condutor e placas — **candidata a funcionalidade** (situação do MIC + divergência com o nosso MIC). DU-E averbada não aparece no CCT; a NF-e 7501 não está no estoque (seria a nota de remessa — não testado). |
| 3.5 | **Catálogo de produtos a partir das notas de compra** (decisão do dono 26/11/2026: anotar e fazer depois de fechar a correção das datas e a 1ª DU-E). O cadastro `produtos` está **vazio nos 3 tenants** — a tela de Produtos aparece sem nada e a ligação item-da-nota → produto (já prevista na importação do XML, por `codigo_fornecedor` + fornecedor) nunca acontece; o EAN dos documentos sai sempre em branco. As notas já trazem tudo: Colorado **1.310** produtos distintos (62 fornecedores, 149 NCMs), Cosmos **422**, Aquidaban **822**; 0 itens sem código. Passos: desenho com o **DBA** (chave fornecedor+código, descrição mais recente, ligação retroativa de `notas_entrada_itens.produto_id`), teste no `softhamdev`, depois tenants reais com OK. Base para o Catálogo do Siscomex (atributos NCM, unidade estatística) visto no FazComex — que lá estava **todo em rascunho, nunca transmitido**. | `E2` (contagem real, só leitura) | ⏸️ depois do item 1 |
| 3.6 | **Manifestação de carga no CCT pela transportadora** — pedido da Colorado (áudio no WhatsApp, 26/11/2026): "é tipo fazer uma DU-E, mas é a parte de cargas, a parte da **transportadora**"; quem explica o passo a passo é a **própria pessoa do áudio**, não o Jefferson (que hoje faz no Portal). É a etapa **seguinte** à DU-E: a averbação depende da manifestação de embarque no CCT (FAQ 3.23); "Carga em apresentação" na lista de DU-E é reflexo dela. **Diferenças em relação à DU-E:** quem registra é o **transportador** (Colorado Transportes, empresa irmã) com perfil **TRANSPORT** — a chave que temos é de **exportador** (IMPEXP), que só *consulta* o CCT; é um **registro (POST)**, não leitura; regras do CCT ainda não estudadas. **O AduanExp já tem quase todos os dados:** o MIC (cavalo, reboque/semi, condutor, transportadora, NF-es), o CRT e a DU-E; e já **consulta** a situação do MIC no CCT. **Passos, quando chegar a vez:** (1) conversa com quem gravou o áudio, com o Portal aberto, passo a passo; (2) prints de cada tela da manifestação; (3) pesquisa da documentação oficial do registro no CCT (`cct-ext.json`, endpoints de manifestação) e de quem precisa de qual credencial; (4) só então desenhar a tela. **1ª tentativa (26/11, ~15h55):** login no Portal com o e-CNPJ da Colorado Transportes em Cadeia Logística → Transportador foi recusado — `PLAT-ER2023` "não possui habilitação para atuar no perfil selecionado" **[TRANSPORT]**. Ou quem faz hoje entra com e-CPF de representante, ou a empresa precisa pedir a habilitação (página "Acesso a Sistemas Aduaneiros", gov.br). Perguntar a quem gravou o áudio **com qual certificado entra**. **Resposta do dono (26/11):** o registro no Portal está no nome do **Christian** (filho do Sr. Jonas) — entrar com o **e-CPF dele** (ou gov.br dele) e escolher a Colorado Transportes como representada. **Visita feita (26/11, só leitura):** formulário e manifestação real da fatura 86 levantados, **API existe** — `POST /cct/api/ext/carga/manifestacao-dados-embarque-pre-acd` (XML, MIC/DTA pré-ACD), credencial = **chave de acesso** com perfil TRANSPORT gerada pelo representante — **gerada e provada no mesmo dia** (chave PF, autenticou e consultou o MIC com HTTP 200). Tudo em `docs/due/CCT_MANIFESTACAO_2026-11-26.md`. Faltam no cadastro: chassi, licença TNTI, tara em kg, códigos de aduana/recinto/UN-LOCODE do corredor, código do tipo de volume; frete do CCT é em dólar. | `E1` (pedido do cliente, sem pesquisa do registro) | 🔶 **antecipado pelo dono em 26/11** — travado na habilitação do perfil TRANSPORT |
| 3.7 | **Puxar DU-E pela nota, sem depender de CRT feito no AduanExp.** Hoje o "Informar DU-E registrada"/"Procurar no Portal" (3.1) só age sobre uma DU-E criada aqui **a partir de um CRT daqui**; com o CRT feito no sistema antigo as NF-e aparecem soltas (uma por nota), o número entra em **uma** só e a segunda bate em `unq_due_numero`; o "Procurar" também recusa (NF-e não batem: Portal 13 × rascunho 1). Caso real: fatura 87/2026, 13 processos (17703–17716, sem o 17707), DU-E 26BR002170621-0. **Proposta:** na tela do processo (ou da DU-E), informar uma NF-e ou o nº da DU-E → `GET /ext/due?nota-fiscal={chave}` → a DU-E devolve a lista de NF-e → gravar `numero_due` em **todos** os processos dessas notas (mesma regra do `espelharNumeroDue`: só produção). Reaproveita `procurarDueNoPortal`. | `E3` no código (caminho do 3.1 lido; grupos `nfe:<id>` em `crtsElegiveis`) | ⬜ anotado 26/11 |
| 3.8 | **Nº da DU-E só no texto livre do CRT.** Nos CRTs da Colorado feitos no AduanExp, a DU-E está digitada em "Documentos anexos" ("DUE: 26BR…"), mas o campo `crt.due` e `processos.numero_due` ficam **vazios** — até 26/11 **nenhum** processo tinha `numero_due`. Resultado: o Hub mostra tudo "Em andamento", o checklist não marca a DU-E e o MIC não puxa o número, embora ele exista no papel. **Passos:** (a) o CRT passar a ler o nº do processo em vez de o usuário digitar no texto; (b) leitura única (com o **DBA**, teste no `softhamdev`, OK do dono por tenant) copiando o nº de cada CRT para os processos dele. | `E4` (leitura do banco da Colorado, 26/11) | ⬜ anotado 26/11 |

---

## 4. Validação de mercado — despachantes (sem código)

**Por quê:** o levantamento observou uma conta de **exportador**, não de despachante. Nenhum despachante foi ouvido. Sem isto, a "metade 2" seria desenhada a partir de telas nunca vistas em uso.

| # | Pergunta / ação | Situação |
|---|---|---|
| 4.1 | **Quem é o João comercialmente?** Funcionário da Colorado ou despachante independente? Atende quantos exportadores? Tem conta própria no FazComex? Quanto paga? O que mais o irrita lá? (o "tipo Despachante" visto é só um campo de cadastro dentro da conta da Colorado) | ⬜ **[DONO]** |
| 4.2 | Conversar com **2–3 despachantes** do corredor Ponta Porã / Corumbá / Bioceânica | ⬜ **[DONO]** |
| 4.3 | Pela via pública (site, material comercial): preço atual do FazComex e se algum plano faz **MIC/CRT** (base da nossa vantagem) | ⬜ |
| 4.4 | Pesquisar quantos despachantes atuam no corredor de MS | ⬜ |
| 4.5 | Pesquisar a regra de credenciamento/representação do despachante (IN RFB 1.984/2020) | ⬜ |

---

## 5. Congelado até o item 4 responder — "metade 2" (produto para despachante)

| # | Tema | Riscos já conhecidos | Situação |
|---|---|---|---|
| 5.1 | **Vários exportadores no mesmo login** | Duas opções a comparar em **war game** (arquiteto + DBA): (a) trocar de tenant no login — barato, preserva o isolamento; (b) vários emitentes num tenant — mexe em ~74 usos de `singleton` em 16 arquivos e fere a regra 1 do `CLAUDE.md`. Em ambas, a credencial do Portal é da **pessoa**, não do exportador (ver 2.3) | ⏸️ |
| 5.2 | **Custódia da chave PF do despachante** | Ela age por todos os CNPJs que ele representa, inclusive quem não é cliente da SoftHam | ⏸️ |
| 5.3 | **DU-E avulsa** (NF-e emitida por outro sistema) | Contradiz a decisão de 22/08 (vender o sistema inteiro, a vantagem é a cadeia); ali se compete com o FazComex no terreno dele | ⏸️ |
| 5.4 | **Financeiro do despachante** (serviços, numerário, despesas) | Formulários do concorrente não foram vistos; reaproveitaria o módulo financeiro | ⏸️ |
| 5.5 | **Conflito de canal** | Registrar a DU-E no AduanExp tira trabalho de quem hoje registra pelo FazComex; se o despachante virar cliente, a Colorado existiria em dois lugares sem fonte de verdade definida | ⏸️ |

---

## 6. Descartados (com o motivo, para não voltar à mesa)

| Item | Motivo |
|---|---|
| Catálogo de produtos com conversão para unidade estatística | Não resolve o remanejo de peso do João (campos diferentes); a qtd. estatística já sai do qTrib da nossa NF-e 7501. É problema de quem recebe NF-e de ERP alheio. |
| ~~"Relatório de Recepção de Carga"~~ | **REABERTO 01/12/2026:** o dono confirmou que a Colorado usa no FazComex. Pesquisa em `docs/due/LACUNAS_FAZCOMEX_2026-12-01.md`. |
| ~~Dossiê / anexação com assinatura eletrônica~~ | **REABERTO 01/12/2026:** a Colorado usa (o cliente "pediu"). A API de anexação aceita DU-E; ver pesquisa acima. |
| "Consulta de DU-E de terceiros" automática | Só pelo Acesso Público, com captcha — "não sendo possível automatizar" (FAQ 3.22/3.41). |

---

## Registro

| Data | O quê |
|---|---|
| 26/11/2026 | Plano criado a partir do levantamento do FazComex e da auditoria do Fable. Defeitos 2.2–2.4 conferidos no código no mesmo dia. |
| 26/11/2026 | **D2 autorizado.** 1 GET de leitura (DU-E 26BR002119417-1, Colorado, produção, averbada). Confirmado: `situacao` textual (`AVERBADA_SEM_DIVERGENCIA`), canal `"VERDE"`, 12 eventos com nome humano ("Desembaraço", "Averbação", "Manifestação de dados de embarque - Veículo …", "Entrega de carga …"), datas oficiais no DTO (`dataDoAcd`, `dataDoDesembaraco`, `dataDoCCE`, `dataDaAverbacao`) e os campos de alerta (`bloqueio`, `impedidoDeEmbarque`, `exigenciaAtiva`). Divergências corrigidas (2.2). **Observação:** `dataDeRegistro` veio = data da averbação (19/11 16:34), não a do evento "Registro" (18/11 10:57) — o código **não** usa esse campo; não passar a usar sem entender. |
| 26/11/2026 | 2.3 e 2.4 feitos no código (não publicados — publicação combinada para o horário do almoço). Ensaio do cron: **nenhuma DU-E de produção a acompanhar em nenhum tenant** — confirma que o item 1 é o que destrava o valor do item 2. Suítes: `due.check` 57 ✓, `siscomex.client.check` todos ✓. |
| 26/11/2026 | **[DONO] Colorado com a DU-E em PRODUÇÃO** (`config_due.ambiente` validacao → producao, 12:31 UTC, só esse campo; vale na hora, sem deploy). Tela de acompanhamento: DU-E registrada **fora** mostra os itens **como registrados no Portal** (`itensDoPortal`) — conferido contra o JSON real: 51 itens, 10 NF-es, 55.356,937 kg, VMLE R$ 117.122,75. Não publicado (almoço). |
| 26/11/2026 | 3.1 feito no código: `procurarDueNoPortal` (GET `/ext/due?nota-fiscal=` → GET da DU-E → adota só se as NF-e baterem; nenhuma/várias/cancelada/divergente não gravam nada). Origem `DESCOBERTA_NO_PORTAL` tratada como "registrada fora" (não retifica daqui, tela mostra os itens do Portal). `due.check`: todos os aceites passam (8 novos). Não publicado. |
| 26/11/2026 | 3.2 feito no código. **Achado:** o registro em PRODUÇÃO tem uma 2ª trava no servidor (`DUE_REGISTRO_HABILITADO`); não foi possível ler o valor no servidor (acesso negado) — a tela de DU-E mostra se o botão Registrar está liberado. |
| 26/11/2026 | 3.4 pesquisado (sem chamar o Portal). A manifestação por veículo e as entregas **já chegam** nos eventos da consulta da DU-E; o CCT acrescentaria impedimento de embarque, saldo por NF-e e situação do MIC — se o perfil IMPEXP tiver acesso (não documentado). |
| 26/11/2026 | **D2 estendido pelo dono: 3 GETs de leitura no CCT** (due-ruc, estoque por NF-e, MIC). Todos HTTP 200 — perfil IMPEXP tem acesso. Detalhes em `docs/due/CCT_PESQUISA_2026-11-26.md`. |
| 26/11/2026 | **Situação do MIC no Portal** feita no código (só leitura, sob demanda): botão na lista do MIC → consulta o CCT e mostra situação, RUT, transportador, condutor e placas, apontando divergência de cavalo, reboque/semi, condutor titular e CNPJ do transportador. `mic-portal.check.ts` 11 ✓ (forma real); conferido com o MIC real BR630004123 × resposta real: encontrado, "Concluído", 0 divergências. Sem coluna nova no banco (guardar o resultado / cron fica para depois, com o DBA). Não publicado. |
| 26/11/2026 ~10h40 BRT | **PUBLICADO** (deploy com os 9 commits de código: datas oficiais, trava por pessoa + segredo, cron das averbadas, itens do Portal, Procurar no Portal, alertas, situação do MIC e correções da revisão). Antes: verificação de atividade nos 3 tenants (nenhuma NF-e em transmissão, nada nos últimos 5 min). Supervisor avisado para publicar o Corpus. |
| 26/11/2026 ~14h BRT | **3.6 anotado** (decisão do dono): manifestação de carga no CCT pela transportadora, pedida pela Colorado em áudio. Fica para depois da 1ª DU-E de produção; nada de código nem de chamada ao Portal até a conversa com quem pediu. Mesmo dia: a DU-E da fatura 87 (NF-e 17703, CRT br630004128 feito **fora** do AduanExp) deu `SPED-ER0101` no FazComex — SEFAZ lenta para achar a NF-e ou a referenciada (Dexco, SP); João tentando de novo. |
| 26/11/2026 ~17h–18h BRT | **3.6 construído** (dono: "siga em frente" — prospect com ~20 carretas/dia): chave TRANSPORT gerada e provada; builder XML pelo XSD (golden + XSD + 13 recusas); migrations do DBA aplicadas só no `softhamdev` + `public` (só acréscimo); módulo `cct` (montagem com pendências, chaves por transportadora cifradas, envio com rastro e EM_DUVIDA, trava de produção do master); menu **Exportação → CCT**; cadastros com seção CCT. Ensaio no softhamdev: XML montado do banco **passa no XSD oficial**. Rota PP_PJC conferida com a manifestação real. Revisão adversarial em andamento. **Não publicado**: falta migration nos 3 tenants + deploy (OK do dono). |
| 26/11/2026 ~17h25 BRT (relógio do app) | **Chassi no MIC (reclamação do Rubens/Aquidaban) + aviso do CCT no painel — PUBLICADO.** Campo 12 imprime marca + `veiculos.chassi` (depois renavam). Com OK do dono, DBA separou o chassi colado no fim da marca: aquidaban 21, cosmos 654 (5 casos ambíguos + 3 conhecidos ficaram para acerto manual na tela; backup `_bkp_veiculos_marca_20261126` nos dois tenants — dropar quando o cliente confirmar o MIC impresso). Aviso "Novo no AduanExp · CCT" abaixo do da OEA. |
| 26/11/2026 ~17h10 BRT (relógio do app) | **CCT PUBLICADO** (OK do dono: "pode aplicar nas 3 e publicar com o reload"). Antes: atividade zerada nos 3 tenants. `cct_manifestacao_tenant.sql` aplicado em colorado/cosmos/aquidaban numa ÚNICA transação no primário (2× cada, FK sem índice = 0, trigger ativo, dados intactos: 100/141/17 MICs). Deploy com health-check OK. Conferido na tela: 51 MICs da Colorado, ambiente Validação, produção travada; conferência do BR630004126 lista 11 pendências de cadastro (tipo de transporte, chave, tara, chassi, capacidade, tipo de doc. do motorista, padrões, frete USD). **Próximo:** Colorado preencher cadastro; chave de VALIDAÇÃO do Cristian; 1º envio em validação. |
| 26/11/2026 ~19h BRT | **Revisão adversarial do CCT: "pode publicar com correções"** — 1 crítico (deploy antes da migration quebra cadastros → ordem obrigatória: migration nos 3 tenants ANTES do deploy), 2 altos (substituto como reboque; consulta marcando ERRO terminal), 4 médios, 6 baixos. **Corrigidos** 2–10, 12, 13 (commit bf26d54); trigger ajustado (ERRO→MANIFESTADA quando o Portal mostra) e reaplicado no softhamdev; ensaio do fluxo com Portal simulado OK. Abertos: 11 (sessão não separa Role-Type — só se a mesma chave for colada na DU-E e no CCT), lacres sem tela, e **confirmar em validação se o Portal aceita `cnpjManifestador` = CNPJ da transportadora** com a chave PF do representante. |
| 01/12/2026 | **[DONO] Decisão: eliminar o FazComex.** A Colorado usa lá: DU-E, anexação eletrônica (dossiê), LPCO e o Relatório de Recepção de Carga (os 3 últimos o AduanExp não tem → pesquisa em `docs/due/LACUNAS_FAZCOMEX_2026-12-01.md`). Prontidão do item 1.1 conferida só com leitura: `config_due` da Colorado = produção, registro habilitado, IMPEXP, URF 0147800, recinto 1941902 — **idênticos** às 32 DU-E que o João registrou no FazComex (forma POR_CONTA_PRÓPRIA, recinto alfandegado). Itens das 32: 1.908, todos enquadramento 80000 e com nota de remessa (o montador já faz); 154 com atributo; tratamento administrativo MAPA (25), IBAMA (4), **ANP com LPCO deferido em 2 DU-E (NCM 2715.00.00)**. **Falta a 2ª trava:** `DUE_REGISTRO_HABILITADO` não existe no `.env` do servidor (= falso) → hoje o Registrar em produção recusa com 409. O dono pediu ao João uma fatura hoje para a 1ª DU-E direta. |
| 01/12/2026 | **Pesquisa das 3 lacunas** (`docs/due/LACUNAS_FAZCOMEX_2026-12-01.md`, sem chamar o Portal): anexação = API `POST /edocex/api/ext/documentos-operacao` (DU-E, base64, sem assinatura desde 2026, sem DELETE) — M; LPCO = API `/talpco` (consultar P, pedir só ANP M) — pedido é ato formal na ANP; "Relatório de Recepção de Carga" = sem documento oficial com esse nome, provável PDF do FazComex montado com GETs do CCT que a IMPEXP já faz — P–M, sem risco. Ordem: relatório (pedir PDF de exemplo ao João) → anexação → consulta LPCO → pedido LPCO ANP. Incerto: se a chave IMPEXP pode chamar edocex/talpco (1 GET de cada resolve). |
| 26/11/2026 ~15h BRT | **DU-E da fatura 87 registrada pelo João no FazComex: 26BR002170621-0.** Com o OK do dono, gravada em `processos.numero_due` **só no 17703**; os outros 12 processos da fatura (17704–17716, sem o 17707) aguardam a confirmação de que a DU-E cobre todas as notas. O botão do 3.1 não serviu (CRT feito fora) → nasceram **3.7** e **3.8**. Mesmo dia: o dono antecipou o **3.6** — login no CCT como Transportador recusado (`PLAT-ER2023`, CNPJ da Colorado Transportes sem habilitação no perfil TRANSPORT); nada gravado. |

---

## 7. Achados da revisão adversarial (Fable, 26/11/2026) — veredito: **pode publicar**

Corrigidos antes do deploy:
- ✅ **A1** "Procurar no Portal" pré-preenchia o campo manual com número recusado (várias / divergente) → não preenche mais; sucesso mostra a mensagem antes de fechar (A13).
- ✅ **A2** sessão compartilhada reaproveitada só pelo Client-Id → agora exige o mesmo segredo (HMAC por processo); teste novo.
- ✅ **A5** MIC: condutor comparado só com o CPF → compara com documento do MIC + CPF + RG/cédula do cadastro; aceita o caminhão substituto; a tela lista o que **não** foi comparado. Conferido com o MIC real: o documento do condutor agora é comparado e confere.
- ✅ **A11** coluna Alerta estourava a lista em 1203 px → o sinal ⚠ foi para dentro da coluna Nº DU-E.
- ✅ **A12** janela "Informar" sem rolagem → rola por dentro.

Abertos (nenhum bloqueia; ordem de importância):
| # | Achado | Quando importa |
|---|---|---|
| A3 | "Pessoa" = Client-Id, não CPF: a mesma pessoa com uma chave por empresa volta a esbarrar na trava de 60 s; o cron trata PLAT-ER2033 como credencial recusada | quando a mesma pessoa tiver chave em 2+ tenants — trava/orçamento por `chave_cpf_titular`; PLAT-ER2033 = esperar 60 s |
| A4 | Lógica do cron por pessoa nunca executada (ensaio pula antes dela) | antes de 2 tenants com chave — extrair para função pura com teste |
| A6 | Alerta congelado depois que o cron para de consultar (averbada > 30 dias, cancelada, > 120 dias) | manter na fila enquanto houver alerta no `json_consulta` |
| A7 | Empresa sem consulta por ordem alfabética quando a 1ª consome o orçamento da pessoa | volume maior |
| A8 | ✅ **corrigido 26/11** — resposta fora do formato agora é `nao_reconhecida` (busca/consulta), número com hífen aceito, 1º uso real registrado no log (`[DUE-PROCURAR]`); `due.check` 8i–8l | — |
| A9 | "Não encontrada" não diz em que ambiente procurou | tenant em validação |
| A10 | `aplicarConsultaDue` fora da transação da adoção (500 enganoso, sem corromper) | raro |
| A14 | Averbada com `data_averbacao` NULL reconsultada até 120 dias | inofensivo |
| A15 | Falha de rede vira 500 sem log (MIC portal / procurar) | diagnóstico |
| A16 | Testes que provam menos que o nome (8e sem ambiente/espelho; rollback; reserva por nome de evento) | reforço de teste |
| A17 | Cabeçalho do cron desatualizado; `--validacao` cortado pelo orçamento de produção | cosmético |

