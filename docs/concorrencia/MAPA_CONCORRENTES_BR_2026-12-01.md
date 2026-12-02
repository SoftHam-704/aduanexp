# Mapa de concorrentes no Brasil — 01/12/2026

> Pesquisa nos sites oficiais (firecrawl, 01/12/2026). Só o que a página **diz**; não testamos nenhum produto.
> Reddit, X e YouTube quase não falam deste nicho: nenhuma discussão útil de usuário foi achada.
> O AduanExp cobre a cadeia inteira da **comercial exportadora de fronteira**: memorando → NF-e 7501 com fim específico
> e prazo → MIC/CRT → fatura agregada → DU-E (registro + conciliação + averbação) → CCT → XML ao contador/fornecedor.

## 1. Lado do transporte (MIC/DTA, CRT, CCT) — concorrência MAIS direta na fronteira

| Produto | Onde | O que a página diz | Público | Fonte |
|---|---|---|---|---|
| **Propulsor** (DBSystem) | São Borja/RS | MIC e CRT "em menos de 1 minuto"; manifestação no CCT; busca as NF-es pela DU-E e valida peso; avisos de fronteira pelo WhatsApp; integra CS Rodovias Mercosul e Multilog | transportadora, exportador, despachante | propulsor.net.br; Instagram @sistemapropulsor |
| **RotNet** (Sysnext, Clomos, Sistrade) | Uruguaiana/RS, desde 1990 | CRT, MIC/DTA, manifestação CCT (importação e exportação), averbação AT&M, despacho aduaneiro; "500+ clientes ativos" | transportadora, comex | connsystem.com.br |
| **TranspNet / SmartGT** | Foz do Iguaçu/PR | TMS com CT-e, MDF-e, CRT, MIC/DTA, Portal Único; multi-moeda (PYG, ARS); BR/AR/PY/UY/CL/BO | transportadora | transp.net |
| **Sistema GTI** | Foz do Iguaçu/PR | ERP web de transporte; MIC, CRT, CT-e; cobrança com fatura/MIC/CRT anexados | transportadora | sistemagti.com.br |
| **LANSIS** (TMS Internacional) | não consta | MIC/DTA, CRT, CRM + WMS | transportadora | lansistemas.com.br |
| **Synora** | não consta | CRT, MIC/DTA, manifesto no CCT, presença de carga, DTA; cita **Ponta Porã e Corumbá** | transportadora, representante aduaneiro | synoralogistica.com |

**Leitura:** todos são **TMS de transportadora**. Nenhum diz emitir NF-e 7501, controlar fim específico ou memorando. O Propulsor é o mais
parecido com a nossa ponte MIC↔DU-E (puxa NF-es pela DU-E).

## 2. Lado da DU-E (Portal Único)

| Produto | Onde | O que a página diz | Fonte |
|---|---|---|---|
| **FazComex** | — | DU-E web para despachante; LPCO, anexação, Relatório de Recepção de Carga (é o que a Colorado usa) | fazcomex.com.br; `FAZCOMEX_LEVANTAMENTO_2026-11-26.md` |
| **F5 Legis — Software DUE** | não consta | registro direto no Portal Único, importação do XML da NF-e e de Excel, LPCO (vincular/desvincular), documentos e anexos, retificação, acompanhamento, financeiro do processo, kanban | f5legis.com.br/due |
| **Commex Tech** | Joinville/SC | módulo DU-E + NF-e de exportação + LPCO + cadastro de produtos + integração com ERP | commextech.com/du-e |
| **iData** | não consta | ERP de comex; registro da DU-E e acompanhamento automático da averbação | idata.com.br |

**Leitura:** F5 Legis e Commex Tech são as ameaças mais próximas à **DU-E sem FazComex**. Nenhum diz fazer MIC/CRT.

## 3. ERPs de comex grandes (outra liga)
Conexos Cloud (com NTT DATA, 25+ anos), Narwal (Florianópolis/SC, foco em importação/DUIMP; clientes Natura, Braskem, C&A — a
página **não** menciona MIC, CRT nem fim específico), Gett ("+1000 importadores e exportadores", fala de comercial exportadora mas
não detalha funções), Mainô, Tradexa. Atendem grande porte, marítimo, importação. Não disputam o caminhão de fronteira.

## 4. O que ninguém diz fazer (o nosso fosso)
- NF-e **7501** com nota de remessa e **prazo do fim específico** (90/180 dias) num painel.
- MIC e CRT **sugeridos a partir da nota** + número da DU-E voltando sozinho (conciliação).
- A cadeia inteira num sistema só, para a **comercial exportadora** (não para a transportadora nem para o despachante).

## 5. Riscos
- Propulsor e RotNet já estão dentro das **transportadoras** — se a Colorado Transportes ou a Conti usarem um deles, o MIC/CCT do
  AduanExp vira concorrente, não complemento. Perguntar a cada cliente/prospect o que a transportadora usa.
- F5 Legis tem LPCO e anexação, que nós ainda não temos (ver `docs/due/LACUNAS_FAZCOMEX_2026-12-01.md`).
- Preço: nenhum site publica. Para comparar, só pedindo demonstração.
