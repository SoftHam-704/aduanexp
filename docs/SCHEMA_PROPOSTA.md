# Proposta de Schema NOVO — Aduanexp (ex-MastersExport) — ERP de Exportação, multi-tenant schema-per-tenant

> Documento de DESENHO e RECOMENDAÇÃO. Não altera `schema.ts`. Serve para levar ao dono antes
> de qualquer migration. Autor: DBA. Data: 2026-06-26.
> Projeto migrou para `E:\Sistemas_ia\Aduanexp`. Fonte de verdade legada analisada:
> `Projeto/src/api/database/schema.ts` + uso real em `Projeto/src/api/index.ts` (do MastersExport).

---

## DECISÕES APROVADAS PELO DONO (2026-06-26)

1. **Convenção PT + snake_case + uuid PK (tenant) / integer (referência `public`)** — APROVADO. (§2)
2. **CRT 1:N MIC** — confirmado: um CRT contém 1+ MICs → `mics.crt_id → crts`. (§3.8) — **Fase 2.**
3. **★ REFINAMENTO DE DOMÍNIO (muda a reconciliação): 3 destinos da nota de entrada.**
   Nem sempre se exporta 100% da compra. O que não couber no caminhão (ou outro motivo) é **vendido no
   mercado interno** (módulo Venda Local, NF-e doméstica). Logo, toda nota de entrada se distribui em:
   **`comprado = exportado + vendido_interno + em_estoque`**.
   - `consumo_entrada` (item × nota_entrada COM quantidade) passa a cobrir **os dois caminhos de baixa**:
     itens de venda de **EXPORTAÇÃO** (manifesto) **e** itens de **VENDA LOCAL** (mercado interno).
     A view `v_saldo_entrada` reflete os 3 destinos. (§3.4 e §5)
   - Os campos de **preço/margem de venda interna** do produto **NÃO são zumbis** — a Venda Local os usa.
     Mantidos. Poda só o que for puramente PDV/kardex de varejo sem aplicação aqui. (§3.1)
4. **CRT placeholder.** Estrutura definitiva do CRT virá depois (Fase 2). Mantido apenas como entidade
   1:N com MIC, sem fechar colunas agora. (§3.8)

### ★ REV. 2 (2026-06-26) — PROCESSO como base da NF-e de exportação
5. **Renome:** `manifestos` → `processos`; `itens_venda` → `itens_processo` (+ FKs/índices/constraints:
   `processo_id`, `item_processo_id`, `idx_processos_*`, `idx_itens_processo_*`). Já aplicado em
   `db/fase1_nucleo.sql`. (O caminho de venda interna `item_venda_local_id → vendas_locais_itens` permanece.)
6. **PROCESSO = base da NF-e de exportação.** É a raiz que agrega as filhas:
   `itens_processo`, `det_itens_processo` (= **detExport**: nRE + chave da `nfe_compra` + qExport; era
   `consumo_entrada`), `nfe_compra` (era `notas_entrada`), `transportador (veículo)`, `volumes transportados`.
7. **Exportação é IMUNE — SEM imposto.** Nenhum campo de tributação no item. Os códigos fiscais são do
   **CFOP**, não do item: o **7501 "VENDA EXPORTAÇÃO"** fixa **CST 41 / CSOSN 300 / PIS 07 / COFINS 07 /
   IPI 54 / Origem 0** (confirmado no print do legado). → `public.cfop` passa a carregar
   `cst_icms, csosn, pis_cst, cofins_cst, ipi_cst, origem` (+ tipo E/S, ativo). O builder da NF-e aplica
   **CST** (empresa Normal/CRT 3) ou **CSOSN** (Simples) conforme o CRT da empresa.
8. **`itens_processo`** = só referência ao CFOP (`cfop`/`cfop_id → public.cfop`) +
   `unidade_tributavel` / `quantidade_tributavel` / `valor_unitario_tributavel` (uTrib/qTrib/vUnTrib —
   exigência de schema da NF-e, **não é imposto**) + `informacao_adicional_item` (opcional). detExport é
   **derivado** de `det_itens_processo` + `nfe_compra` — não duplicar.
9. **`processos`** ganha cabeçalho fiscal NÃO-imposto: `natureza_operacao, serie, finalidade,
   modalidade_frete, uf_embarque, local_embarque, local_despacho, valor_frete, valor_seguro,
   valor_outras_despesas, informacoes_adicionais`.
10. **EM ABERTO — decidir ao construir a rotina de memorando/processos:** `nfe_compra` é filha de UM
   processo (FK direta) OU compartilhada entre processos (sustentando o saldo/reconciliação
   `comprado = exportado + vendido_interno + em_estoque`). Recomendação do DBA: **compartilhada**.

**Status de execução:** Fase 1 (núcleo) escrita em `E:\Sistemas_ia\Aduanexp\db\fase1_nucleo.sql`;
rename para processos/itens_processo aplicado (Rev. 2). A reestruturação completa das filhas
(`det_itens_processo`/`nfe_compra`/transporte/volumes) será fechada junto da rotina de memorando/processos.

---

## 0. TL;DR (a opinião profissional, sem rodeio)

O dono está certo. O schema atual é um **Firebird vestido de Postgres**: nomes `man_*`/`ite_*`/`cli_*`,
vínculos por **string** onde deviam ser FK, **PKs misturadas** (serial × uuid × integer sem default),
campos **desnormalizados** (nome do cliente gravado na venda) convivendo com campos **zumbis** legados.
Funciona, mas é exatamente o "sistema de retalhos" que ele não quer.

**Recomendação:** schema NOVO, limpo, em **schema-per-tenant** (mantém a arquitetura inegociável), com
**ETL fidelidade-primeiro-cura-depois** a partir do `colorado`. NÃO refatorar in-place — refatorar uma
estrutura legada in-place produz justamente mais remendos. Mas o corte é **faseado e reversível**, não
big-bang: o legado fica intacto até a paridade ser provada.

O que **NÃO** muda: schema-per-tenant, `public` como referência compartilhada, e a **EXCEÇÃO FISCAL**
(snapshot da NF-e emitida — `outbound_invoices.payload`/`chave_acesso` e itens — é intocável).

---

## 1. Crítica honesta do schema atual

### 1.1. Vínculos por string em vez de FK (o pecado capital)
- `manifestos.memorando` é `varchar(10)` e casa com `memorandos.referencia` (`"8204/2026"`).
  As rotas fazem `eq(manifestos.memorando, memo.referencia)` (index.ts:1068, 1090, 1140).
  **Pior:** o DELETE de memorando apaga manifestos **por string** (index.ts:1140) — sem FK, sem
  `ON DELETE`, sem integridade. Trocar a referência do memorando órfã todos os manifestos silenciosamente.
- `manifestoItens.nfeReferencia` (`ite_nferef varchar(60)`) e `itensNfeVinculos.nfeReferencia`
  (`det_nferef`) amarram item de venda à nota de entrada **por string de chave**, não por FK. É a raiz
  do "pesadelo da reconciliação": não dá pra somar quantidade exportada por item de forma confiável
  quando o vínculo é texto solto.
- `manifestos.crt`/`mic` são `varchar(15)` — número do documento **escrito à mão na venda**, não uma
  entidade. MIC e CRT são documentos complexos (múltiplos veículos, 2 motoristas, regras SEFAZ duras)
  espremidos num campo texto. Impossível modelar o N:N real (um MIC agrupa várias NF-e; um CRT agrupa
  vários MIC).

### 1.2. PKs inconsistentes (serial × uuid × integer cru)
- `manifestos.id` = `uuid` **mas** `manifestoItens.produtoId`/`nfeEntradaId` são `integer` apontando
  pra tabelas `serial`. `nfesEntrada.fornecedorId` é `uuid` (`nfe_fornec`) enquanto
  `fornecedores.id` é `serial` **integer** — o tipo nem bate, essa FK nunca poderia ser criada de fato.
- `manifestos.clienteId` é `uuid` (ok, aponta `clientes_exportacao`) mas `vendedorId`/`transportadoraId`
  são `integer`. Mistura de mundos: tabelas novas (uuid) e tabelas migradas do Firebird (integer com PK
  do legado preservada). Hoje convivem por acidente, não por desenho.
- `empresas.id`, `paises.id`, `ncm.id` etc. são `integer` **sem** default/sequence — PK manual herdada.

### 1.3. Desnormalização derivável (sai)
- `manifestos.clienteNome` (`man_clinome`) — nome do comprador gravado na venda. JOIN em
  `clientes_exportacao`. (NÃO confundir com snapshot fiscal: o nome **na NF-e emitida** é snapshot e fica;
  o nome **na venda/manifesto** é derivável e sai.)
- `finContasPagar.fornecedorNome` / `finContasReceber.clienteNome` — idem, JOIN no cadastro.
- `clientesLocais.nomePais`/`pais` lado a lado de `cidadeId` — redundância geográfica do legado.

### 1.4. Campos zumbis / suspeitos (investigar uso antes de cortar, mas candidatos fortes)
- `manifestos.numeroNotaEntrada`, `chaveXmlEntrada`, `pathXmlEntrada`, `protocoloEntrada` — dados de
  **uma** nota de entrada no cabeçalho da venda, quando entrada é N:N (várias notas por manifesto, já
  modeladas em `nfes_entrada`). Cheira a resíduo de quando era 1:1. `pathXmlEntrada` (caminho de
  arquivo no disco do Delphi) é zumbi clássico.
- `manifestos.micCheck` (`man_miccheck varchar(1)`), `man_perdesc`/`man_desconto` duplicando intenção,
  `produtos.precoVenda2` (`ite_venda2`), toda a cadeia de custo do produto (`ite_custobruto`,
  `ite_cusoper`, `ite_outroscustos`, `ite_custofinal`, `ite_margem`) — herança de PDV/precificação que
  um ERP de **exportação** provavelmente não usa. **Investigar grep antes de cortar.**
- `manifestoItens` tem `lancamento`, `numeroManifesto` E `manifestoId` (uuid FK). Três formas de
  apontar pro mesmo pai — duas são legado de ETL.

### 1.5. Tipos errados (armadilha postgres.js: NUMERIC volta string)
- Mistura `decimal` (NUMERIC, volta **string** no driver) com `doublePrecision` para grandezas similares.
  Ex.: `manifestoItens.quantidade` é `decimal` mas `manifestoItens.pesoBruto` é `doublePrecision`;
  `produtos` usa `doublePrecision` pra custo (`ite_custobruto` é decimal, mas `ite_icms` é double).
  **Regra:** dinheiro e quantidade fiscal = `NUMERIC` sempre (precisão exata), e o app **normaliza string→number**
  antes de calcular. `doublePrecision` para dinheiro é bug fiscal esperando acontecer (erro de arredondamento).
- `nfesEntrada.chave` é `varchar(50)` — chave NF-e tem **exatamente 44**. `manifestos.chaveDue varchar(30)`,
  ok, mas `char(44)` para chave de acesso evita lixo.

### 1.6. Faltando NOT NULL / default / índice
- Quase nenhuma FK do legado tem índice (Postgres não cria sozinho). O schema já recebeu uma boa rodada
  de índices (bom!), mas as FKs **lógicas por string** não têm como ser bem indexadas enquanto forem string.
- `manifestos.data`, `status` aceitam NULL — venda sem data/status é lixo operacional.

---

## 2. Convenção do schema NOVO (decisão + justificativa)

**Decisão: nomes de TABELA e COLUNA em português, `snake_case`, sem prefixo de tabela.**

- **PT, não EN:** o domínio é fiscal brasileiro (memorando, manifesto, CRT, MIC, DU-E, fornecedor). O
  dono e os 2 operadores pensam em PT. Metade do schema atual já é PT. Misturar `outbound_invoices` +
  `manifestos` é outro retalho. Padroniza tudo em PT. (Mantemos `outbound_invoices`? Não — renomeia para
  `nfes_saida` no schema novo. Ver §3.6.)
- **`snake_case` no banco, camelCase no Drizzle** (já é o padrão do projeto: `coluna("nome_db")`).
- **Sem prefixo `man_`/`ite_`/`cli_`:** a tabela já dá o contexto. `manifestos.cliente_id`, não
  `manifestos.man_clifor`. Mais limpo, mais legível nos JOINs.
- **PK: `uuid` (defaultRandom) em TODAS as tabelas operacionais do tenant.** Justificativa: uuid evita
  colisão de sequence entre tenants em qualquer consolidação futura, e some com o problema de "serial do
  Firebird preservado". **Exceção:** tabelas de **referência `public`** (paises, ncm, moedas, cidades,
  cfop...) ficam `integer`/`serial` — são poucas, estáveis, e códigos oficiais (NCM, IBGE) já são chave
  natural. Não há ganho em uuid lá.
- **Colunas padrão em toda tabela operacional:** `id uuid pk`, `ativo boolean default true` (soft delete
  onde fizer sentido), `criado_em timestamptz default now()`, `atualizado_em timestamptz`.
- **`timestamptz`, não `timestamp`** — exportação envolve fuso, datas SEFAZ. Já corrige o atual que usa
  `timestamp` sem timezone.
- **Dinheiro/quantidade = `NUMERIC` sempre.** `numeric(15,2)` dinheiro, `numeric(15,4)` quantidade,
  `numeric(15,6)` cotação. App normaliza string→number (skill nfe-routines / feedback-pg-numeric).

---

## 3. Proposta de tabelas (schema do tenant)

> Notação resumida. `→ tabela` = FK. Índice listado com a query que o justifica. Tipos: `uuid`,
> `num(p,s)` = numeric, `ts` = timestamptz. Toda FK ganha índice (Postgres não indexa FK sozinho).

### 3.1. Cadastros (base)
Mantêm-se conceitualmente, **renomeados/limpos** e re-tipados (uuid PK, sem prefixo, sem zumbi):

- **`fornecedores`** (indústria brasileira): documento (cnpj), ie, nome, fantasia, endereço, cidade_id → `public.cidades`, contato. Índice: `cnpj`.
- **`clientes`** (comprador estrangeiro — hoje `clientes_exportacao`): tipo, documento (tax id), razao_social, pais_id → `public.paises`, moeda_padrao_id, incoterm_padrao_id, endereço. Índices: `documento`, `pais_id`, `lower(razao_social)` via pg_trgm p/ busca.
- **`clientes_locais`** (lojista do saldo doméstico): limpo dos campos geográficos duplicados.
- **`transportadoras`**: cnpj, ie, nome, endereço, rntrc. Índice: `cnpj`.
- **`motoristas`**: nome, cpf (unique), cnh, categoria, vencimento. Já está decente hoje — mantém.
- **`veiculos`**: **re-modelado** (ver §3.5 — composição veicular).
- **`produtos`**: Mantém cod_fabrica, cod_barras, nome, ncm, cest, unidade, peso_bruto/liquido, marca, fornecedor_id → `fornecedores`. **★ MANTÉM preço/margem de venda** (`preco_venda`, `preco_venda2`, `margem`) — **NÃO são zumbis**: a **Venda Local** (mercado interno) usa esse preço base como referência do `valor_base` dos itens. Poda só o que for puramente PDV/kardex de varejo sem uso aqui (revalidar por grep antes de cortar). Índices: `(cod_fabrica, fornecedor_id)` unique, `cod_barras`, `cod_fabrica`.

### 3.2. Núcleo do processo — memorando → manifesto → item

```
memorandos
  id            uuid pk
  numero        int        not null
  ano           int        not null
  referencia    varchar(15) not null   -- "8204/2026" (gerado de numero/ano; mantém p/ exibição e busca legada)
  data          date       not null
  fornecedor_id uuid  → fornecedores   not null
  status        char(1)    default 'A'
  funcionario_id uuid → usuarios
  ... ativo, criado_em, atualizado_em
  UNIQUE (numero, ano)                  -- referência é derivável, mas (numero,ano) é a chave real
  INDEX (fornecedor_id)                 -- leftJoin fornecedores em /memorandos
  INDEX (criado_em desc)
```

```
manifestos                              -- A VENDA DE EXPORTAÇÃO
  id              uuid pk
  memorando_id    uuid → memorandos  not null   -- ★ FK REAL (era man_memorando string)
  numero          int                          -- nº sequencial da venda (era man_lancamento serial)
  data            date    not null
  status          char(1) not null default 'A'
  cliente_id      uuid → clientes    not null   -- comprador estrangeiro (sem clienteNome desnormalizado)
  transportadora_id uuid → transportadoras
  vendedor_id     uuid → usuarios
  moeda_id        int  → public.moedas
  incoterm_id     int  → public.incoterms
  registro_exportacao varchar(60)
  declaracao_despacho varchar(60)
  chave_due       varchar(44)
  fatura_agregada_id uuid → faturas_agregadas   -- ★ era man_numfatagr string
  observacoes     text
  -- TOTAIS (materializados, recalculáveis dos itens — ver §5 reconciliação):
  total_produtos  num(15,2)
  total_nota      num(15,2)
  valor_desconto  num(15,2)
  ... ativo, criado_em, atualizado_em
  INDEX (memorando_id)        -- manifestos de um memorando (era where string)
  INDEX (cliente_id)          -- leftJoin clientes na lista outbound
  INDEX (data desc)           -- faturamento
  INDEX (status)              -- pendências
```
**Some do manifesto:** `crt`/`mic`/`micCheck` (viram entidades, §3.7/3.8), `clienteNome` (JOIN),
`numeroNotaEntrada`/`chaveXmlEntrada`/`pathXmlEntrada`/`protocoloEntrada` (entrada é N:N, vive em
`itens_venda`↔`notas_entrada`).

```
itens_venda                             -- itens do manifesto (era manifesto_itens)
  id              uuid pk
  manifesto_id    uuid → manifestos (ON DELETE CASCADE) not null
  produto_id      uuid → produtos
  sequencia       int not null          -- ordem no XML/nota
  -- snapshot do que foi vendido (cod/descr como vendidos — ver §3.6 sobre fiscal):
  codigo_fabrica  varchar(20) not null
  descricao       varchar(120)
  ncm             char(8)
  quantidade      num(15,4) not null
  unidade         varchar(6)
  valor_unitario  num(15,6) not null
  valor_total     num(15,2) not null
  registro_exportacao varchar(20)
  peso_bruto      num(15,4)
  peso_liquido    num(15,4)
  ... 
  INDEX (manifesto_id)
  INDEX (produto_id)
  INDEX (ncm)                 -- relatórios fiscais por NCM
```

### 3.3. Compras / Notas de entrada (NF-e do fabricante compradas no Brasil)
```
notas_entrada                           -- era "compras" (renomeia p/ clareza de domínio)
  id              uuid pk
  chave           char(44) not null     -- ★ char(44), era varchar(50)
  numero          varchar(20) not null
  serie           varchar(5)
  fornecedor_id   uuid → fornecedores not null
  data_emissao    date
  data_entrada    date default now()
  valor_total     num(12,2)
  valor_produtos  num(12,2)
  -- impostos (bc_icms, vlr_icms, vlr_ipi...) num(12,2)
  xml_conteudo    text                  -- XML completo da NF-e de entrada (snapshot legal — fica)
  ... ativo, criado_em
  UNIQUE (chave)              -- dedup da NF-e de entrada por chave
  INDEX (fornecedor_id)
  INDEX (data_emissao desc)
```
```
notas_entrada_itens                     -- era compras_itens
  id              uuid pk
  nota_entrada_id uuid → notas_entrada (CASCADE) not null
  produto_id      uuid → produtos
  numero_item     int
  codigo_fornecedor varchar(60)
  descricao       varchar(150)
  ncm             char(8)
  cfop            varchar(5)
  unidade         varchar(6)
  quantidade      num(15,4) not null    -- ★ NUMERIC, era doublePrecision
  valor_unitario  num(12,4)
  valor_total     num(12,2)
  -- impostos...
  -- ★ SALDO materializado por DESTINO (reconciliado — §5). Comprado = export + interno + estoque:
  quantidade_exportada      num(15,4) not null default 0   -- baixou para EXPORTAÇÃO (manifesto)
  quantidade_vendida_interna num(15,4) not null default 0  -- baixou para VENDA LOCAL (mercado interno)
  INDEX (nota_entrada_id)
  INDEX (produto_id)
  INDEX (ncm)
```

### 3.4. ★ Vínculo item-de-venda ↔ nota_entrada — reconciliação POR ITEM/QUANTIDADE, 2 caminhos de baixa
Esta é a tabela que resolve o "pesadelo do gerente". **N:N com quantidade**, não string-match. Cobre os
**dois caminhos de baixa** de uma nota de entrada: item de **exportação** (manifesto) **e** item de
**venda local** (mercado interno). Para isso o "item de venda" é **polimórfico** (origem export OU local):
```
consumo_entrada            -- "desta nota de entrada, X kg/un foram para este item de venda (export OU interno)"
  id                  uuid pk
  origem              varchar(8) not null    -- ★ 'EXPORT' | 'INTERNO'  (CHECK)
  item_venda_id       uuid → itens_venda      (CASCADE)   -- preenchido quando origem='EXPORT'
  item_venda_local_id uuid → vendas_locais_itens (CASCADE) -- preenchido quando origem='INTERNO'
  nota_entrada_item_id uuid → notas_entrada_itens not null  -- ★ FK por ITEM, não por chave string
  quantidade          num(15,4) not null    -- quanto desta entrada foi para este item de venda
  registro_exportacao varchar(20)           -- só faz sentido em EXPORT
  ... criado_em
  -- exatamente um dos dois alvos preenchido, coerente com a origem:
  CHECK ( (origem='EXPORT'  AND item_venda_id IS NOT NULL AND item_venda_local_id IS NULL)
       OR (origem='INTERNO' AND item_venda_local_id IS NOT NULL AND item_venda_id IS NULL) )
  -- impede consumir o MESMO item de venda da MESMA entrada em duas linhas (idempotência do vínculo):
  UNIQUE (nota_entrada_item_id, origem, item_venda_id)
  UNIQUE (nota_entrada_item_id, origem, item_venda_local_id)
  INDEX (item_venda_id)
  INDEX (item_venda_local_id)
  INDEX (nota_entrada_item_id)            -- "quanto já saiu desta entrada?" = SUM por aqui
```
Com isto, **saldo da entrada = comprado − (exportado + vendido_interno)**, onde
`exportado`/`vendido_interno = SUM(consumo_entrada.quantidade)` filtrado por `origem`. Preciso por item e
por quantidade (kg/un), não mais "por chave aproximada". Substitui `manifestoItens.nfeReferencia` +
`itens_nfe_vinculos` (string) por relação real **e** passa a contabilizar a baixa interna que o legado
não amarrava.

> **Decisão de modelagem (FK polimórfica vs. 2 tabelas):** optei por **uma** tabela `consumo_entrada` com
> `origem` + dois alvos exclusivos (CHECK garante exatamente um) em vez de `consumo_export` + `consumo_interno`
> separadas. Motivo: a query de saldo (e a VIEW) varre os dois caminhos juntos o tempo todo — uma tabela
> única com índice em `nota_entrada_item_id` faz isso num só SUM agrupado por origem, sem UNION. O CHECK
> preserva a integridade que a FK polimórfica sozinha perderia.

### 3.5. ★ Veículos e composição veicular (MIC exige cavalo + reboque + semi + substituto)
Hoje `veiculos` empilha `reboquePlaca`/`semiReboquePlaca` como **texto no registro do cavalo** — não dá
pra ter "caminhão substituto" nem múltiplos reboques. Modela como **cadastro + composição por MIC**:
```
veiculos                                -- cadastro unitário (1 placa = 1 registro), sem campos de conjunto
  id   uuid pk
  tipo varchar(20) not null             -- CAVALO | REBOQUE | SEMI_REBOQUE | CAMINHAO
  placa varchar(15) not null
  uf char(2), ano int, marca, capacidade num(10,2), tara num(10,2), renavam
  proprio boolean default true
  -- dados de proprietário (TAC/agregado) ficam aqui, são do veículo
  INDEX (placa)
```
A relação "quais veículos compõem ESTE MIC e em que papel" vai em `mic_veiculos` (§3.7).

### 3.6. NF-e de SAÍDA (exportação) — EXCEÇÃO FISCAL
Renomeia `outbound_invoices` → **`nfes_saida`** (consistência PT), mas o **conteúdo fiscal é intocável**:
```
nfes_saida
  id             uuid pk
  manifesto_id   uuid → manifestos        -- a venda que originou
  tipo           varchar(12) default 'EXPORTACAO'   -- EXPORTACAO | LOCAL
  venda_local_id uuid → vendas_locais     -- quando LOCAL
  status         varchar(40) default 'PENDING_ACBR'
  acbr_id, acbr_status, acbr_environment, xml_url, pdf_url
  chave_acesso   char(44)                 -- ★ SNAPSHOT LEGAL — NUNCA normalizar
  numero         int                      -- nº da NF-e autorizada
  motivo_rejeicao text
  payload        jsonb                    -- ★ SNAPSHOT LEGAL (infNFe emitido) — NUNCA tocar
  criado_em, atualizado_em
  INDEX (status) WHERE status='PENDING_ACBR'   -- parcial, job de sync
  INDEX (acbr_id)
  INDEX (manifesto_id)
  INDEX (chave_acesso)         -- buscar NF-e por chave; vínculo com MIC
```
**EXCEÇÃO FISCAL (regra dura):** `payload`, `chave_acesso`, e os itens **como emitidos** preservam a
emissão legal. Não normalizar, não "limpar", não derivar por JOIN. A NF-e autorizada é a prova de
exportação — vale o que está nela, mesmo que produto/cliente mudem depois.

Vínculo NF-e saída ↔ notas de entrada (o `detExport`/chaves de entrada dentro da NF-e de exportação)
fica refletido na própria `payload` (snapshot) **e** operacionalmente via `consumo_entrada` (§3.4) →
`itens_venda` → `manifesto` → `nfes_saida`. Não duplicar tabela de detExport: ela é derivável do consumo.

### 3.7. ★ MIC (Manifesto Internacional de Cargas) + N:N com NF-e de saída
```
mics
  id             uuid pk
  numero         varchar(20) not null
  data           date not null
  data_retorno   date
  remetente_id   uuid → fornecedores      -- ou emitente; confirmar
  cliente_id     uuid → clientes not null
  transportadora_id uuid → transportadoras not null
  moeda_id       int → public.moedas
  crt_numero     varchar(20)              -- nº CRT impresso (além do vínculo crt_id em §3.8)
  transito_aduaneiro varchar(...)
  alfandega_origem  varchar(120)
  alfandega_destino varchar(120)
  rota           varchar(200)
  local_destino  varchar(200)
  -- valores (regras SEFAZ duras, todos obrigatórios):
  valor_fot      num(15,2)
  valor_frete    num(15,2)
  qtd_volumes    int
  tipo_volumes   varchar(60)
  peso_bruto     num(15,4)
  peso_liquido   num(15,4)
  numero_conhecimento varchar(40)
  fatura_comercial varchar(60)
  chave_due      varchar(44)
  marca_numeros_volumes text
  documentos_anexos text
  ... ativo, criado_em, atualizado_em
  INDEX (cliente_id), INDEX (transportadora_id), INDEX (data desc), INDEX (numero)
```
**Veículos do MIC** (cavalo + reboque + semi + substituto, cada um marca/placa/ano):
```
mic_veiculos
  id         uuid pk
  mic_id     uuid → mics (CASCADE) not null
  veiculo_id uuid → veiculos not null
  papel      varchar(20) not null   -- CAVALO | REBOQUE | SEMI_REBOQUE | SUBSTITUTO
  INDEX (mic_id), INDEX (veiculo_id)
```
**Motoristas do MIC** (motorista do MIC + "en lastre" — 2 papéis):
```
mic_motoristas
  id           uuid pk
  mic_id       uuid → mics (CASCADE) not null
  motorista_id uuid → motoristas not null
  papel        varchar(20) not null   -- TITULAR | EN_LASTRE
  UNIQUE (mic_id, papel)              -- 1 titular, 1 en_lastre
  INDEX (mic_id), INDEX (motorista_id)
```
> Decisão: motorista e veículo como **FK ao cadastro** (não texto), em **tabela de junção com papel**.
> É o que permite reuso de cadastro, validação SEFAZ e relatório. Texto livre só onde a SEFAZ exige
> um literal que não é cadastro (ex.: marca/números de volumes).

**N:N MIC ↔ NF-e de saída** (um MIC agrupa 1+ NF-e de exportação AUTORIZADAS):
```
mic_nfes_saida
  id           uuid pk
  mic_id       uuid → mics (CASCADE) not null
  nfe_saida_id uuid → nfes_saida not null
  UNIQUE (mic_id, nfe_saida_id)
  INDEX (mic_id), INDEX (nfe_saida_id)
```
Regra de negócio (no service, não no schema): só entra NF-e com `status` autorizado.

### 3.8. ★ CRT (Conhecimento Rodoviário de Transporte) — agrupa MICs
**★ CRT = Fase 2 (estrutura legada JÁ recebida).** O dono passou o DDL Firebird do CRT — registrado em
`E:\Sistemas_ia\Aduanexp\docs\LEGADO_CRT.md` (insumo da Fase 2, NÃO modelado aqui). Pontos-chave a honrar
no desenho da Fase 2: partes (remetente/destinatário/consignatário/notify/transportador) = **FK ao
cadastro + snapshot do bloco impresso** (exceção documental — o impresso legal se preserva); 3 cidades FK
(emissão/transportador/entrega) + locais texto; pesos bruto/líquido/cubado(m³); moeda FK; valores
mercadoria/declarado/frete em `numeric`; `crt_nfs` do legado NÃO vira coluna — **deriva das NF-es via os
MICs** (CRT 1:N MIC; MIC N:N nfes_saida); RE (`crt_res`), DU-E/DD-E (`crt_ddes`), fatura comercial, prazo
de entrega, docs anexos. Por ora fixa-se só a **entidade** e a **cardinalidade aprovada (1 CRT : N MIC)**.
```
crts
  id          uuid pk
  numero      varchar(20) not null
  data        date not null
  -- COLUNAS DEFINITIVAS A DEFINIR PELO DONO (Fase 2) — não modelar no escuro
  ativo, criado_em
  INDEX (numero)
```
Relação **CRT 1:N MIC (CONFIRMADA pelo dono):** cada MIC pertence a um CRT → `mics.crt_id uuid → crts` +
`INDEX (crt_id)`. Nada de junção `crt_mics` / N:N. A FK `mics.crt_id` será adicionada na Fase 2 junto
com as colunas do CRT.

### 3.9. Fatura Agregada
```
faturas_agregadas                       -- era man_numfatagr (string solta no manifesto)
  id        uuid pk
  numero    varchar(30) not null
  data      date
  moeda_id  int → public.moedas
  valor_total num(15,2)
  ... criado_em
  UNIQUE (numero)
  INDEX (numero)
```
Manifesto aponta `manifestos.fatura_agregada_id → faturas_agregadas` (1 fatura agrega N manifestos).

### 3.10. Restante (mantém, re-tipa/poda)
- Financeiro (`fin_*`): bom desenho relacional, já indexado. Apenas: remover `fornecedorNome`/`clienteNome`
  desnormalizados (JOIN), padronizar uuid/PT se for no pacote de limpeza, `num` em vez de `decimal` mantém
  (decimal já É numeric — ok). **Risco baixo, prioridade baixa** — pode ficar pra fase 2.
- `acbr_tenant_config`, `dfe_distribuicao`, `hub_permissoes`, `cotacoes*` — estão razoáveis. Manter.
- `vendas_locais`/`vendas_locais_itens` — já novas e limpas. Manter (uuid se padronizar).

---

## 4. Tabelas de referência `public` (compartilhadas — NÃO mudam de lugar)
`paises, cidades, ncm, moedas, cotacoes, incoterms, portos, unidades_medida` permanecem em `public`,
PK integer. Adicionar `pg_trgm` e índice GIN em `clientes.razao_social`/`fornecedores.nome` (busca).
Confirmar se falta `cfop`/`cest` em public (o CLAUDE.md cita, o schema atual não tem — investigar).

---

## 5. Reconciliação Entrada × Saída (o saldo) — 3 DESTINOS — VIEW + saldo materializado

Modelo de domínio (decisão 3 do dono): **`comprado = exportado + vendido_interno + em_estoque`**.
A nota de entrada não precisa exportar 100% — o que não couber no caminhão vira **venda local**; o
restante é **estoque**. A view contabiliza os dois caminhos de baixa de `consumo_entrada` (por `origem`).

**(a) Verdade calculada — VIEW (sempre correta, custo de query):**
```sql
CREATE OR REPLACE VIEW v_saldo_entrada AS
SELECT nei.id            AS nota_entrada_item_id,
       nei.nota_entrada_id,
       nei.produto_id,
       nei.quantidade    AS qtd_comprada,
       COALESCE(SUM(ce.quantidade) FILTER (WHERE ce.origem = 'EXPORT'),  0) AS qtd_exportada,
       COALESCE(SUM(ce.quantidade) FILTER (WHERE ce.origem = 'INTERNO'), 0) AS qtd_vendida_interna,
       nei.quantidade
         - COALESCE(SUM(ce.quantidade), 0)                                  AS qtd_em_estoque  -- saldo
FROM notas_entrada_itens nei
LEFT JOIN consumo_entrada ce ON ce.nota_entrada_item_id = nei.id
GROUP BY nei.id;
```
Fonte de verdade. Mostra, por item de entrada (kg/un) e agregável por nota/fornecedor/NCM: quanto foi
**exportado**, quanto foi **vendido no mercado interno** e quanto **resta em estoque** (`qtd_em_estoque`).
O regime de benefício exige destinar 100% — `qtd_em_estoque` é o que o gerente precisa zerar (exportando
ou vendendo internamente).

**(b) Saldo materializado — colunas `notas_entrada_itens.quantidade_exportada` e `.quantidade_vendida_interna`**
(performance em telas/dashboards), **com rotina de reconciliação documentada** (CLAUDE.md §4.5): job que
recomputa as duas colunas a partir da VIEW e loga divergências. Saldo materializado é legítimo **desde que
reconciliado** — nunca fonte única. Para volume de 2 operadores, começar **só com a VIEW** (sem materializar)
é o mais seguro; materializar só se EXPLAIN mostrar gargalo. (A Fase 1 já cria as colunas, mas elas ficam
em `default 0` até a rotina de reconciliação entrar — a VIEW é a verdade enquanto isso.)

Mesmo padrão para `manifestos.total_*` (recalculável de `itens_venda`) e saldos financeiros.

---

## 6. Resumo de índices (justificados pela query)
| Tabela | Índice | Query que serve |
|---|---|---|
| manifestos | `(memorando_id)` | manifestos de um memorando (era string) |
| manifestos | `(cliente_id)` | leftJoin clientes / lista outbound |
| manifestos | `(data desc)`, `(status)` | faturamento, pendências |
| itens_venda | `(manifesto_id)`, `(produto_id)`, `(ncm)` | itens da venda, NF-e, relatório NCM |
| consumo_entrada | `(item_venda_id)`, `(nota_entrada_item_id)` | reconciliação SUM por entrada |
| notas_entrada | `(chave)` unique, `(fornecedor_id)`, `(data_emissao desc)` | dedup, lista compras |
| notas_entrada_itens | `(nota_entrada_id)`, `(produto_id)`, `(ncm)` | itens, saldo |
| nfes_saida | `(status) WHERE pending` parcial, `(acbr_id)`, `(manifesto_id)`, `(chave_acesso)` | job sync, callback, vínculo MIC |
| mic_veiculos / mic_motoristas / mic_nfes_saida | ambos lados da junção | montar MIC, agrupar NF-e |
| mics | `(cliente_id)`, `(transportadora_id)`, `(data desc)`, `(numero)`, `(crt_id)` | listas e CRT |
| memorandos | `(numero,ano)` unique, `(fornecedor_id)`, `(criado_em desc)` | busca, JOIN, lista |
| produtos | `(cod_fabrica,fornecedor_id)` unique, `(cod_barras)`, `(cod_fabrica)` | vínculo NF-e, busca |
| clientes/fornecedores | GIN trgm em nome/razão, `(documento)` | busca por nome/CNPJ |

**EXCEÇÃO FISCAL (onde NÃO normalizar):** `nfes_saida.payload`, `nfes_saida.chave_acesso`, itens da NF-e
como emitidos, `notas_entrada.xml_conteudo`. Snapshot legal — preservar sempre.

---

## 7. Recomendação de ABORDAGEM

### 7.1. Novo vs. refatorar in-place → **NOVO, faseado e reversível**
Refatorar in-place o `colorado` significaria 30+ `ALTER TABLE`/renomeações/migração de FK-string→FK-real
**no banco de produção com dados reais**, cada passo arriscando os 2 usuários ativos e a integridade
fiscal. É o caminho do remendo. **Schema novo** (paralelo) + **ETL** + **cutover** dá:
- legado intacto até a paridade ser provada (rollback = só apontar o login pro schema velho);
- chance de **curar** (poda, FK, tipos) no destino sem pressão;
- um schema **idêntico e limpo** que vira o template de TODO tenant novo.

### 7.2. ETL: fidelidade primeiro, cura depois (CLAUDE.md §5)
1. **Espelho fiel (staging):** importar `colorado` 1:1 para um schema `colorado_stg` (ou tabelas
   `_legado`), **sem perder nada**. Inclui os campos zumbis e as strings. Preserva PKs do legado.
2. **Mapa de transformação:** tabela de-para `id_legado → uuid_novo` por entidade (memorando, manifesto,
   item, nota_entrada, produto, cliente...). É a peça-chave que converte string-match em FK real:
   - `manifestos.man_memorando` (string) → busca `memorandos.referencia` → grava `memorando_id` (uuid).
   - `manifesto_itens.ite_nferef` / `itens_nfe_vinculos.det_nferef` (string chave) → casa com
     `notas_entrada` por chave 44 → cria linhas em `consumo_entrada` com `quantidade` (a parte mais
     delicada: onde a quantidade não bater, **logar divergência**, não inventar).
3. **Cura no destino:** aplicar o schema novo (§3), rodar o ETL transformador staging→novo, **validar
   paridade** (contagens, somatórios de valor/peso por manifesto, saldo entrada×saída batendo com o que
   o gerente conhece).
4. **Cutover por tenant:** quando `colorado` novo passa na validação, apontar o login (`public.empresas.
   db_schema`) pro schema novo. Tenant a tenant (hoje 1 real: colorado).

### 7.3. Faseamento sugerido
- **Fase 0 — congelar e espelhar:** backup do `colorado`, staging fiel. Nada destrutivo.
- **Fase 1 — núcleo do processo:** memorando→manifesto→itens_venda→notas_entrada→consumo_entrada
  (FK reais + reconciliação). É o coração e o maior ganho. Validar saldo entrada×saída aqui.
- **Fase 2 — documentos de transporte:** nfes_saida, MIC (+veículos/motoristas/N:N), CRT, fatura agregada.
- **Fase 3 — financeiro + cadastros residuais:** poda de zumbis, desnormalização (nomes via JOIN),
  re-tipagem decimal→numeric onde faltar.
- **Fase 4 — cutover + template:** schema novo vira o `template` para provisionar novos tenants.

---

## 8. Riscos e o que NÃO fazer

**Riscos:**
- **Reconciliação por quantidade no ETL:** o legado vincula por **chave** (string), não por quantidade
  item-a-item. Reconstruir `consumo_entrada.quantidade` pode ter ambiguidade (uma entrada usada em vários
  itens). Mitigação: regra determinística + **log de divergência** revisado pelo gerente; onde não houver
  quantidade, gravar o vínculo com `quantidade = quantidade_do_item` e marcar `revisar=true`.
- **Snapshot fiscal:** NF-e autorizadas migradas **não podem** ter `payload`/`chave_acesso`/itens
  alterados pela "cura". Migrar como blob fiel. Errar aqui é problema legal, não só de schema.
- **Sequences/numeração fiscal:** `acbr_tenant_config.nfe_proximo`, números de manifesto/MIC/CRT — migrar
  e dar `setval(max)` certo. Numeração fiscal duplicada = rejeição SEFAZ.
- **Janela de cutover:** os 2 operadores não podem lançar no schema velho durante o ETL final. Congelar.

**O que NÃO fazer:**
- NÃO refatorar in-place o `colorado` de produção com ALTERs em sequência.
- NÃO normalizar/limpar snapshot fiscal (payload, chave, itens emitidos, xml de entrada).
- NÃO usar `doublePrecision` para dinheiro/quantidade fiscal — `numeric` sempre.
- NÃO migrar para row-level (`company_id`) — schema-per-tenant é inegociável.
- NÃO fazer big-bang sem staging fiel e sem validação de paridade (somatórios) antes do cutover.
- NÃO dropar nada do legado antes do cutover validado + backup retido.
- NÃO deixar os schemas de tenants divergirem: o schema novo é UM template aplicado igual a todos.

---

## 9. Próximo passo concreto (quando o dono aprovar)
1. Validar com o dono: convenção PT/uuid, relação CRT↔MIC (1:N vs N:N), lista de campos do produto a
   podar (grep de uso confirma), campos exatos do CRT.
2. Escrever `schema.ts` novo (Fase 1: núcleo) + migration drizzle-kit.
3. Montar o ETL staging→novo com o de-para e o log de divergência de reconciliação.
4. Rodar num clone do `colorado`, validar paridade, então planejar cutover.

> Nada disto altera o `schema.ts` ou o banco ainda. É desenho para decisão.
