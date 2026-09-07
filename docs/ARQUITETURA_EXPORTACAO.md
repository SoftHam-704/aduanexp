# Arquitetura da Rotina de Exportação — AduanExp (corredor-aware)

> Desenhada como exportador/despachante (15 anos). Princípio-mestre: **uma rotina só**, parametrizada
> por **corredor**, que serve a fronteira seca (Ponta Porã↔PJC), Corumbá (Bolívia + Hidrovia) e
> Porto Murtinho (Bioceânica + Hidrovia). Nada de fluxo hard-coded. Ancorada nas skills
> `nfe-routines`, `due-routines`, `mdfe-routines`.

## 0. A virada conceitual
A cadeia que já construímos (Compras → estoque → financeiro) **é a primeira metade da exportação indireta**:
na export indireta o **fabricante BR vende com FIM ESPECÍFICO de exportação** (CFOP **5501/6501**) para a
trading (Colorado). Essas notas são as nossas **`notas_entrada`** (rotina de Compras) → entram no estoque
(`v_saldo_entrada`). A trading então **exporta** (NF-e **CFOP 7501**), e essas mesmas notas do fabricante
são **referenciadas** no `detExport/exportInd.chNFe` da NF-e e na **DU-E**. Ou seja: **a Compras alimenta a
Exportação**. Reconciliação fecha: `comprado = exportado + vendido_interno + em_estoque`.

## 1. A cadeia completa (indireta)
```
Processo de Exportação  (cabeça; define CORREDOR + modal + regime + aduanas + incoterm + país + importador)
  ├─ Notas de remessa fim específico do fabricante (CFOP 5501/6501)  ← já = notas_entrada (Compras/estoque)
  ├─ NF-e de Exportação CFOP 7501 (nfes_saida)  → autorizada SEFAZ PRODUÇÃO
  │     └─ detExport/exportInd.chNFe = chaves das notas do fabricante (fim específico)
  ├─ DU-E (Siscomex Portal Único)  → referencia a chave da NF-e 7501; RUC; eventos até AVERBAÇÃO
  └─ Transporte (DERIVADO do corredor/modal):
        • Rodoviário Mercosul (PP, Bioceânica): MIC/DTA + CRT  (ATIT)
        • Fluvial (Corumbá/Porto Murtinho, Hidrovia): conhec. aquaviário + manifesto fluvial
        • + Fatura (Agregada), Packing List, Certificado de Origem (quando há preferência ACE)
```

## 2. Parametrização do Processo (o coração corredor-aware)
O `processos` ganha os campos que tornam a rotina genérica:
- **corredor_id** → tabela de corredores (ver §4).
- **modal**: RODOVIARIO | FLUVIAL | MULTIMODAL.
- **regime**: DEFINITIVA | FICTA | DRAWBACK | TRANSITO.
- **aduana_despacho** e **aduana_saida** (unidade RFB / ponto de fronteira).
- **pais_destino_id** (public.paises), **incoterm_id** (public.incoterms).
- **cliente_importador_id** (cadastro de clientes exportação — já temos).
- **tipo_exportacao**: INDIRETA (7501) | DIRETA (7101/7102).

Daí o sistema **deriva o checklist de documentos** exigidos (matriz corredor×modal — §4), e cada documento
(NF-e, DU-E, MIC, CRT, Fatura, Cert. Origem, Conhec. aquaviário) vira uma **etapa condicional**, não fixa.

## 3. A DU-E como espinha (grounded em due-routines)
- Integração **DIRETA com Siscomex Portal Único** (a ACBr **não** faz DU-E). Auth **mTLS e-CNPJ** + JWT + CSRF
  (mesmo PFX da NF-e). Payload **XML WCO GoodsDeclaration**.
- Fluxo: NF-e 7501 autorizada (PROD) → **registra DU-E** (ref. chave 44) → recepção carga → desembaraço →
  CCE → **averbação** (comprova saída; volta evento ao SPED).
- Indireta: a **trading é declarante**; as notas do fabricante (5501/6501) entram como **notas referenciadas**.
- Lifecycle = status do processo fiscal: REGISTRADA → DISTRIBUICAO → DESEMBARACADA → CCE →
  AVERBADA_SEM_DIVERGENCIA (+ RETIFICACAO/CANCELAMENTO).
- Modelo: `due` (numero, ruc, status, chave_nfe, xml_enviado/retorno, ambiente) + `due_itens` +
  `due_notas_ref` (notas do fabricante) + `due_eventos`. Ver due-routines §7.
- ⚠ Pendências do due-routines a resolver no XSD/cliente: formato do RUC, mecanismo das notas 5501/6501 no XML,
  Catálogo de Produtos como pré-requisito, credenciamento Radar multi-tenant, polling de eventos.

## 4. Corredores + matriz de documentos (referência)
`public.corredores` (referência compartilhada, read-only p/ o app — regra 1):
| corredor | modal padrão | aduana saída | países | obs |
|---|---|---|---|---|
| PP-PJC (fronteira seca) | RODOVIARIO | Ponta Porã | PY | ACE-18 Mercosul |
| Corumbá-Bolívia | RODOVIARIO | Corumbá (Quijarro) | BO | ACE-36 |
| Corumbá-Hidrovia | FLUVIAL | Porto Corumbá | AR/UY (Prata) | barcaça/comboio |
| Bioceânica (Porto Murtinho) | RODOVIARIO | Porto Murtinho/Carmelo Peralta | PY→AR→CL | ATIT por trecho; ACE-35 Chile |
| Hidrovia Porto Murtinho | FLUVIAL | Porto Murtinho | hidrovia | — |

`public.corredor_documentos` (corredor × tipo_documento × obrigatório) → gera o checklist.
`public.tipos_documento_fiscal` já existe (NFE_EXPORT, MIC, CRT, FATURA_AGREGADA, DUE) → estender com
CERT_ORIGEM, PACKING_LIST, CONHEC_AQUAVIARIO, MIC_DTA.

## 5. O que já existe e se conecta
- **Compras / `notas_entrada` + itens** = notas de remessa fim específico (fabricante) → estoque.
- **`v_saldo_entrada` / `consumo_entrada`** = reconciliação (export consome o saldo do processo).
- **`nfes_saida`** = NF-e 7501 (snapshot legal) — emissão via ACBr (nfe-routines).
- **`config_emitente` / `config_nfe`** = emitente + padrões fiscais export (CFOP 7501, CST 41…).
- **Financeiro** = contas a receber da exportação (câmbio/fatura) e a pagar (fabricante, frete, despachante).

## 6. Fases de implementação (sugestão)
1. **Processo corredor-aware** (DBA: enrich `processos` + `public.corredores` + `corredor_documentos`) +
   tela do Processo com seleção de corredor → checklist dinâmico.
2. **Vínculo Compra→Processo** (consumo_entrada EXPORT): escolher quais itens de `notas_entrada` entram no
   processo (baixa de estoque por kg/un).
3. **NF-e 7501** via ACBr (nfe-routines) com `detExport/exportInd` referenciando as notas do fabricante.
4. **DU-E** (due-routines): serviço Siscomex mTLS + XML WCO + lifecycle/averbação.
5. **Transporte por corredor**: MIC/CRT (rodoviário) ou conhecimento aquaviário (fluvial) + Fatura Agregada.

## 7. Por que isso é estratégico (Bioceânica)
O mesmo motor que opera a fronteira seca de hoje já nasce pronto pro corredor Bioceânico (modal/aduana/incoterm
parametrizados). Quando a ponte consolidar, a Colorado/AduanExp **já tem o sistema** — e a carteira (ver
`docs/PROSPECCAO_BIOCEANICA.md`, em pesquisa) — pra operar Porto Murtinho antes da concorrência.
