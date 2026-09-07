# Colorado — Análise dos Dados Reais (export legado) e Mapeamento p/ o Schema Novo

> Fonte: `C:\tbsExport\colorado\*.json` (formato `{ "RecordSet": [...] }`, UTF-8 íntegro — os
> caracteres "CIMENT�O" eram só do console; Node lê UTF-8 por padrão).
> Carga de validação no tenant DEV `softhamdev` via `backend/scripts/etl-colorado.ts`.

## 1. O que os dados revelam da rotina real da Colorado

A Colorado é **comercial exportadora** (exportação **indireta**, CFOP 7501) na fronteira seca
Ponta Porã/MS ↔ Pedro Juan Caballero/PY. O fluxo observado nos dados:

1. **Memorando** abre o processo de compra junto a um **fornecedor/indústria BR** (`MEM_FORNEC`).
   661 memorandos, todos com `numero/ano` único, ligados a um fornecedor e a um funcionário.
2. **Processo** (= venda de exportação; `VEN_LANCAMENTO` é a PK) referencia o memorando por
   **texto** (`VEN_MEMORANDO` = "7560/2024") e aponta o **cliente importador** (`VEN_CLIFOR` +
   `VEN_CLINOME`). 2.198 processos.
3. **Itens do processo** (8.570) trazem produto, qtd, valor unitário/total, unidade tributável (KG),
   peso. O item carrega `PED_NFEENTR`/`PED_SEQXML` (rastreio da NF-e de entrada).
4. **Notas de entrada referenciadas** (2.229): as NF-es fim-específico do fabricante (CFOP 5501/6501),
   chave de 44 dígitos, qtd, peso, valor — a prova da compra no Brasil.
5. **Detalhes** (9.483): ligam **item do processo × chave da NF-e de entrada × quantidade** — é a
   RECONCILIAÇÃO (consumo de entrada por kg/un).

### Volume por ano (data do processo) — universo completo do export
| Ano  | Processos | Valor total (VEN_TOTNOTA) |
|------|-----------|----------------------------|
| 2024 |   673     | R$ 10.388.983,86           |
| 2025 | 1.255     | R$ 17.293.957,54           |
| 2026 |   270     | R$  3.562.846,33           |
| **Total** | **2.198** | **R$ 31.245.787,73**  |

> **ESCOPO DA CARGA (ajuste do dono): SÓ 2025+.** O ETL filtra os dados OPERACIONAIS a
> **memorandos `MEM_ANO >= 2025`** e **processos `year(VEN_DATA) >= 2025`** (itens/notas/consumo
> cascateiam dos processos mantidos; clientes derivam só dos processos 2025+). Cadastros base
> (fornecedores/usuarios) seguem completos.

> **PESO**: `PED_PESOBRU/PED_PESOLIQ` dos itens estão **TODOS ZERO** no export. O peso real (kg) vive
> nas **notas de entrada referenciadas** (`NFE_PESOB`/`NFE_PESOL`, 2.223/2.229 com peso > 0). Como
> `notas_entrada_itens` **não tem coluna de peso** no schema atual, o KPI de peso carregado sai 0.
> Peso real por ano (fonte, 2025+): **2025 ≈ 13.044 t bruto / 12.846 t líq.; 2026 ≈ 2.921 t / 2.889 t**.
> Para acender o KPI no banco, recomenda-se (follow-up de compras/DBA) adicionar
> `peso_bruto/peso_liquido` em `notas_entrada_itens` e carregar de `NFE_PESOB/NFE_PESOL` — fora do
> escopo desta carga.

### DU-E x RE (Registro de Exportação antigo)
- **~96% dos processos já têm chave DU-E** (`VEN_CHAVEDUE`): 2.060 têm DU-E **e** RE antigo
  (transição), 57 só DU-E, 1 só RE, 80 sem nenhum. Prefixos de DDE: `24BR` (604), `25BR` (1.229),
  `26BR` (254), além de `DUE:` (30) e alguns `PART/REST`. → A Colorado **já migrou para DU-E**;
  o RE antigo sobrevive como referência histórica.

### Itens / notas por processo
- ~3,9 itens por processo em média (8.570 itens / 2.198 processos).
- ~1 nota de entrada por processo na média (2.229 refs / 2.198 processos); mas a **chave** se repete
  entre processos (2.097 chaves distintas de 2.229 refs) — a mesma NF-e do fabricante abastece
  mais de um processo de exportação.

### Corredor / destino / taxa de exportação
- **Corredor não é inferível com segurança** dos dados (não há campo de corredor; todos são fronteira
  Ponta Porã). Carregado como **NULL** — a definir por regra de negócio depois.
- **Clientes importadores**: só **13 distintos** (Paraguai/construção civil): Cimentão, San Miguel,
  Cerâmica Aral Moreira, Japi, Fragnani, Embramaco, Saint-Gobain, Cortag, etc.
- **Taxa 100% x parcial**: não dá para afirmar pelos dados — a venda local (mercado interno) **não
  veio neste export**, então `consumo_entrada` aqui é só EXPORT. O saldo em estoque sairá da
  `v_saldo_entrada` (comprado − exportado), mas sem o lado INTERNO ele superestima "em estoque".

### Cadastros
- **194 empresas, TODAS `CLI_TIPOEMP='F'`** → são **fornecedores** (indústrias BR). **Não há registro
  de importador no arquivo empresas** — os 13 importadores vêm dos próprios processos
  (`VEN_CLIFOR`/`VEN_CLINOME`). Mapeados para `clientes` (tipo IMPORTADOR).
- 232 funcionários → `usuarios` (login desativado; senha placeholder).

## 2. Tabela de mapeamento legado → schema novo

### empresas.json → `fornecedores` (CLI_TIPOEMP='F', todos)
| Legado | Novo `fornecedores` | Obs |
|--------|---------------------|-----|
| CLI_ID | (mapa legado→uuid) | chave de resolução de FK |
| CLI_CNPJCPF | cnpj | |
| CLI_NOME | nome | NOT NULL |
| CLI_FANTASIA | nome_fantasia | |
| CLI_UF | uf | quase todos null no export |
| CLI_TELEFONE | telefone | |
| CLI_EMAIL | email | |
| CLI_INSCRICAO | inscricao_estadual | |
| — | cidade_id | null (sem mapa IBGE confiável) |

### processos.json (VEN_CLIFOR/VEN_CLINOME distintos) → `clientes` (tipo IMPORTADOR)
| Legado | Novo `clientes` | Obs |
|--------|-----------------|-----|
| VEN_CLIFOR | (mapa legado→uuid) | |
| VEN_CLINOME | razao_social | NOT NULL |
| — | documento | NOT NULL → placeholder `LEGADO-<id>` (sem tax id no export) |
| — | tipo | 'IMPORTADOR' (default) |
| — | pais_id | null (não há mapa) |

### funcionarios.json → `usuarios`
| Legado | Novo `usuarios` | Obs |
|--------|-----------------|-----|
| VEN_CODIGO | (mapa legado→uuid) | |
| VEN_NOME | nome + sobrenome | split no 1º espaço; NOT NULL ambos |
| VEN_NOMEUSU | usuario | UNIQUE; null vira null |
| — | senha | NOT NULL → bcrypt placeholder fixo (login real depois) |
| — | perfil | 'OPERADOR' (default) |

### memorandos.json → `memorandos`
| Legado | Novo | Obs |
|--------|------|-----|
| MEM_NUMERO | numero | preservado (fidelidade) |
| MEM_ANO | ano | preservado |
| MEM_REFERENCIA | referencia | "7560/2024" |
| MEM_DATA (dd.mm.yyyy) | data | → date |
| MEM_FORNEC | fornecedor_id | mapa; 42 órfãos → fornecedor placeholder |
| MEM_STATUS | status | 'A' |
| MEM_FUNCIONARIO | funcionario_id | mapa usuarios |

### processos.json → `processos`
| Legado | Novo | Obs |
|--------|------|-----|
| VEN_LANCAMENTO | numero (+ mapa→uuid) | PK legado |
| VEN_MEMORANDO ("num/ano") | memorando_id | via referencia → memorandos |
| VEN_DATA | data | → date |
| VEN_STATUS (T/I) | status | 'T'/'I' mantido (1 char) |
| VEN_CLIFOR | cliente_id | mapa clientes; órfão/null → cliente placeholder |
| VEN_TRANSP | transportadora_id | null nesta fase (transportadoras não carregadas) |
| VEN_TOTPROD | total_produtos | |
| VEN_TOTNOTA | total_nota | |
| VEN_DESCONTO | valor_desconto | |
| VEN_RE | registro_exportacao | |
| VEN_DDE | declaracao_despacho | |
| VEN_CHAVEDUE | chave_due | (≤44) |
| — | tipo_exportacao | 'INDIRETA' (default) |
| — | corredor_codigo / modal / pais_destino_id | NULL (não inferível) |

### itens_processos.json → `itens_processo`
| Legado | Novo | Obs |
|--------|------|-----|
| PED_LANCAMENTO | (identidade da linha; mapa via (NUMVENDA,ITEM)) | row PK legado |
| PED_NUMVENDA | processo_id | → VEN_LANCAMENTO → uuid |
| PED_ITEM | sequencia | |
| PED_CODFRABRICA | codigo_fabrica | NOT NULL → '' se vazio |
| PED_ITEMNOME | descricao | |
| PED_QUANT | quantidade | NOT NULL |
| PED_UNTRIB | unidade | |
| PED_UNITARIO | valor_unitario | NOT NULL |
| PED_TOTAL | valor_total | NOT NULL |
| PED_RE | registro_exportacao | |
| PED_PESOBRU/PED_PESOLIQ | peso_bruto/peso_liquido | |
| — | produto_id | null (catálogo produtos não populado nesta carga) |

### notas_entrada_referenciada_processos.json → `notas_entrada` (dedup por chave) + `notas_entrada_itens` (1 item sintético/nota)
| Legado | Novo `notas_entrada` | Obs |
|--------|----------------------|-----|
| NFE_CHAVE (44) | chave | UNIQUE — dedup global |
| NFE_NUMERO | numero | |
| NFE_DATA | data_emissao | → date |
| NFE_FORNEC | fornecedor_id | mapa; órfão → placeholder |
| NFE_VALOR | valor_total/valor_produtos | |
| — | serie | '1' (não há no export) |
> `notas_entrada_itens`: **1 item sintético por nota** para satisfazer a FK de `consumo_entrada` e a
> `v_saldo_entrada` (o export não traz itemização da NF-e de entrada). A **quantidade comprada** do
> item sintético = **maior `NFE_QUANT`** visto p/ aquela chave (o TOTAL da NF-e), e NÃO `NFE_QTD`
> (que é só a fração consumida por um processo). Sem isso a mesma chave consumida por vários processos
> faz `exportado > comprado` (saldo negativo). Com a correção, a reconciliação fecha positiva.

### detalhes_itens_processos.json → `consumo_entrada` (origem EXPORT)
| Legado | Novo | Obs |
|--------|------|-----|
| DET_VENDA + DET_ITEM | item_processo_id | via (NUMVENDA,ITEM) → uuid |
| DET_NFEREF (44) | nota_entrada_item_id | via chave → item sintético da nota |
| DET_QTD | quantidade | agregada por (item, nota) p/ unicidade |
| DET_RE | registro_exportacao | "00/0000000-000" vira null |
| — | origem | 'EXPORT' (lado INTERNO não veio no export) |

## 3. O que NÃO tem destino no schema atual (fica de fora / Fase 2)

- **mic.json (735), transportador_processo.json (2.176), volumes_transp_processos.json (2.195)** —
  documentos de transporte (MIC/CRT, veículos, motoristas, volumes). **Fase 2** (não modelada).
- **fatura_agregada.json (172)** — existe `faturas_agregadas` no núcleo, mas o vínculo é
  `processos.fatura_agregada_id`; **não carregada nesta rodada** (foco no núcleo do dashboard).
  `VEN_NUMFATAGR` fica registrável depois.
- **NF-e de SAÍDA (exportação) / nfes_saida** — o export não traz o snapshot fiscal emitido; a "prova"
  no legado é o DU-E/DDE (carregado em `processos.chave_due/declaracao_despacho`).
- **vendas_locais / mercado interno** — não vieram neste export → `consumo_entrada` só tem EXPORT.
- **produtos (catálogo)** — não populado; `itens_processo.produto_id` fica null (descrição/código no
  próprio item bastam para os KPIs).
- **percentual_acrescimo** (CLI_PERACRES) — todos null no export.

## 4. Decisões tomadas na carga (campos NOT NULL sem fonte)
- `clientes.documento` NOT NULL → `LEGADO-<CLI_ID>` (sem tax id no export).
- `usuarios.senha` NOT NULL → hash bcrypt placeholder fixo (login desativado).
- `usuarios.sobrenome` NOT NULL → split do VEN_NOME; se sem sobrenome, '.'.
- `itens_processo.codigo_fabrica` NOT NULL → '' quando vazio.
- `notas_entrada.serie` → '1' (ausente no export).
- **Fornecedor/cliente placeholder** criado p/ resolver FKs órfãs (42 mem, 48 notas, 13 clientes
  fora de empresas); linhas com FK irresolúvel que não puder cair no placeholder são **contadas e
  puladas**, nunca abortam.
- **corredor_codigo = NULL** (não inferível).
