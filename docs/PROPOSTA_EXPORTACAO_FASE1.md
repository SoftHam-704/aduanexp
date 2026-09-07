# Exportação Fase 1 — Processo corredor-aware (proposta + DDL)

> **Autor:** subagente DBA · **Data:** 2026-06-26 · **Status:** DDL escrito. **NÃO aplicar** — o dono aplica/verifica.
> Baseado em `docs/ARQUITETURA_EXPORTACAO.md`. **Sem DU-E** nesta fase (due/due_itens/due_eventos = posterior).

## Virada conceitual reaproveitada
Export indireta (Colorado, CFOP 7501): as notas de remessa fim específico do fabricante (CFOP 5501/6501) **já são
as `notas_entrada`** (rotina de Compras, pronta) → estoque via `v_saldo_entrada`. A exportação **consome** esse
saldo (`consumo_entrada` origem EXPORT). Nada disso é recriado aqui — a Fase 1 só **parametriza o Processo por
corredor** e cria a **referência global** (corredores + matriz de documentos) que gera o checklist.

---

## DECISÕES

### D1 — Corredores e matriz de documentos vão em `public` (global, read-only)
Regra 1: referência compartilhada idêntica entre tenants mora em `public`; o app só faz SELECT. Corredor, modal,
aduana de saída, acordo tarifário e a matriz corredor×documento são iguais para todos os tenants → `public`.
PK = **chave natural `codigo`** (espelha `tipos_documento_fiscal`/`cfop`/`cest`).

### D2 — `processos.corredor_codigo` (varchar) e não `corredor_id` (uuid/int)
A PK de `public.corredores` é o código natural `varchar(20)`. A FK em `processos` referencia esse código, então a
coluna é `corredor_codigo varchar(20)` (FK→`public.corredores.codigo`). Mantém o padrão de chave natural das
tabelas de referência e evita um id surrogate desnecessário. (O coordenador chamou de "corredor_id"; é o mesmo
papel — só o tipo segue a chave natural.)

### D3 — Matriz `corredor_documentos` = checklist derivado
O app **não** hard-coda documentos por fluxo: lê `public.corredor_documentos WHERE corredor_codigo = <do processo>`
e monta o checklist (cada doc vira etapa condicional). `obrigatorio` distingue exigência rígida de praxe
recomendada (ex.: PACKING_LIST = false; NFE_EXPORT/DUE/FATURA = true em todos).

### D4 — Comum vs específico por modal (seed da matriz)
- **Comum a toda exportação:** NFE_EXPORT, DUE, FATURA_AGREGADA (obrigatórios).
- **Rodoviário Mercosul** (PP_PJC, CORUMBA_BO, BIOCEANICA): + CERT_ORIGEM + MIC_DTA + CRT (obrigatórios) + PACKING_LIST (opc).
- **Fluvial** (CORUMBA_HIDROVIA, PM_HIDROVIA): + CONHEC_AQUAVIARIO (obrigatório) + CERT_ORIGEM/PACKING_LIST (opc).

---

## DDL resumido

### `db/exportacao_fase1_corredores_public.sql` (roda em **public**, 1×)
- Estende `public.tipos_documento_fiscal` (seed ON CONFLICT): **CERT_ORIGEM, PACKING_LIST, CONHEC_AQUAVIARIO, MIC_DTA** (modelo NULL).
- `public.corredores` (PK `codigo varchar(20)`): `nome`, `modal_padrao` (CHECK RODOVIARIO|FLUVIAL|MULTIMODAL), `aduana_saida`, `paises`, `acordo_tarifario`, `ativo`. Índice em `modal_padrao`. **Seed dos 5**: PP_PJC, CORUMBA_BO, CORUMBA_HIDROVIA, BIOCEANICA, PM_HIDROVIA.
- `public.corredor_documentos` (PK composta `(corredor_codigo, tipo_documento_codigo)`; FKs→corredores e→tipos_documento_fiscal; `obrigatorio bool`). Índice na 2ª FK. **Seed da matriz §4** (ON CONFLICT).

### `db/exportacao_fase1_processos_tenant.sql` (roda no **tenant**)
- `processos` ADD COLUMN IF NOT EXISTS: `corredor_codigo varchar(20)`→public.corredores, `modal varchar(12)`, `regime varchar(12)`, `tipo_exportacao varchar(10) DEFAULT 'INDIRETA'`, `aduana_despacho varchar(120)`, `aduana_saida varchar(120)`, `pais_destino_id integer` (→public.paises, FK lógica), `incoterm_id integer` (já existe no núcleo → no-op), `cliente_importador_id uuid`→clientes.
- CHECKs via guard `pg_constraint`: modal, regime, tipo_exportacao.
- Índices (FK sempre indexada): corredor_codigo, pais_destino_id, incoterm_id, cliente_importador_id, modal.

---

## Ordem de aplicação (public ANTES do tenant — FKs)
1. **public, 1× no primário:** `SET search_path TO public; \i db/exportacao_fase1_corredores_public.sql`
   (pré-requisito: `db/fase1c_tipos_documento_public.sql` já aplicado).
   ⚠️ Escrita no PRIMÁRIO; não rodar na réplica.
2. **tenant (DEV primeiro):** `SET search_path TO "softhamdev", public; \i db/exportacao_fase1_processos_tenant.sql`
   (pré-requisito: `db/fase1_nucleo.sql` já aplicado).
3. **Validar no DEV:** FKs `corredor_codigo`→corredores e `cliente_importador_id`→clientes resolvem; CHECKs barram inválido; checklist derivável (`SELECT … FROM public.corredor_documentos WHERE corredor_codigo=…`).
4. Após aprovado: incluir no template de tenant novo (skill `new-tenant`).

---

## RESSALVAS

1. **Sobreposição `cliente_importador_id` × `cliente_id` (já existe).** `processos` do núcleo já tem
   `cliente_id uuid → clientes` (linha 189 de fase1_nucleo.sql). O pedido adiciona `cliente_importador_id`
   (também → clientes). Adicionei como pedido, mas **há redundância**: provavelmente `cliente_id` ERA o
   importador. **Recomendo decidir:** (a) usar só `cliente_id` e descartar `cliente_importador_id`, ou
   (b) migrar dados de `cliente_id`→`cliente_importador_id` e aposentar `cliente_id`. Deixei ambos por ora
   (sem dado em DEV, custo zero), mas isso é campo potencialmente zumbi — precisa de decisão do dono.

2. **`incoterm_id` já existe no núcleo.** `processos.incoterm_id integer` já está em fase1_nucleo.sql (linha 193).
   O `ADD COLUMN IF NOT EXISTS` é no-op — mantido por idempotência e clareza. Adicionei o **índice** que faltava.

3. **`aduana_saida` aparece em 2 lugares.** Em `public.corredores` (padrão do corredor) e em `processos`
   (efetivo do processo, pode divergir do padrão). Intencional: o processo pode sobrepor o default do corredor.
   Não é duplicação zumbi — é default global × valor efetivo.

4. **FKs lógicas cross-schema p/ public.** `pais_destino_id`/`incoterm_id` são `integer` sem REFERENCES rígido
   (padrão do projeto p/ FKs lógicas a `public.*`, como já feito em fornecedores/clientes do núcleo). Já
   `corredor_codigo` e `cliente_importador_id` usam REFERENCES real (corredores em public; clientes no tenant —
   ambos resolvem no search_path). Coerente com o resto do schema.

5. **`paises` em `public.corredores` é texto** (`varchar(60)`, ex.: 'PY-AR-CL'), não array nem FK — é rótulo
   informativo do corredor (o país de destino *efetivo* do processo é `processos.pais_destino_id`). Mantido
   simples (o doc sugeria "texto/array"; escolhi texto pela legibilidade e porque não é consultado por país).

6. **DU-E fora desta fase** (conforme instrução). `processos.chave_due` já existe no núcleo; as tabelas
   due/due_itens/due_notas_ref/due_eventos virão na fase posterior (due-routines).

7. **Matriz é o melhor-esforço documental** do arquiteto a partir da §4 do doc; obrigatoriedades finais
   (ex.: CERT_ORIGEM por ACE, MIC/DTA vs CRT por trecho) devem ser revisadas com o despachante antes de produção.
   Ajuste = UPDATE no seed de `corredor_documentos` (central, beneficia todos os tenants).
