# Auditoria do banco de exportação — índices e relacionamentos (11/11/2026)

Feita pelo agente `dba`, **somente leitura** (nada foi alterado em nenhum tenant). Escopo: `softhamdev` (DEV),
`aquidaban`, `colorado` e `cosmos` (reais) + `public`. Migration proposta, **não aplicada**:
`db/auditoria_indices_fks_2026-11-11.sql` (com bloco de rollback).

## Resumo
- **Performance de índices não é o problema.** Maior tenant (colorado) = 13 MB; maior tabela = 2,8 MB; consultas quentes de 0,2 a 21 ms.
- **O risco está nos relacionamentos:** pagamentos sem pai (colorado) e uma regra fiscal que o banco não garante (unicidade do nº da NF-e).
- **Estrutura idêntica** nos 4 tenants em índices, constraints e colunas. Única diferença: `config_emitente.exige_doc_importador`
  existe em softhamdev e aquidaban, mas não em colorado/cosmos (o código lê de forma defensiva — inofensivo).
- **FK sem índice: zero** nos 4 tenants e em `public`.

## Achados priorizados
| ID | Gravidade | Onde | Problema | Evidência | Correção proposta |
|---|---|---|---|---|---|
| F-02 | alto | colorado | `fin_baixas_pagar.id_parcela` sem FK; `deleteContaPagar` apaga parcelas e deixa a baixa | 39 baixas órfãs = R$ 258.806,09 (03/08 a hoje); 0 nos outros tenants | FK `ON DELETE CASCADE` (NOT VALID, depois VALIDATE). **Financeiro decide o destino das 39 antes.** Mesma FK em `fin_baixas_receber` |
| F-03 | alto | todos | `nfes_saida.numero` sem UNIQUE (A-04 cobriu só `processos`) | 0 duplicatas vivas hoje; `MAX(numero)` faz Seq Scan | UNIQUE parcial `(numero) WHERE tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO')` — serve também de índice p/ numeração |
| F-04 | médio | todos | `memorandos.funcionario_id` sem FK nem índice (usado em JOIN no Hub) | 0 órfãos | índice + FK `ON DELETE SET NULL` |
| F-05 | médio | todos | colunas p/ países, incoterms, moedas (`public`) sem FK | 0 órfãos em `processos` e `clientes` | FKs NOT VALID + 2 índices em `clientes` (precedente: `mdfe`, `proformas`) |
| F-06 | médio | todos | `processos` com 2 FKs idênticas p/ `fatura_agregada_id` | duplicada nos 4 | dropar `processos_fatura_agregada_id_fkey` |
| F-07 | baixo | todos | 6 índices cópia/prefixo de UNIQUE existente | 16–40 kB cada; um (`idx_vendas_locais_itens_processo_id`) indexa `venda_id` | dropar |
| F-08 | baixo | todos | `idx_nfes_saida_status_pending` (status que o código não grava mais) | 0 `PENDING_ACBR` em `backend/src`; 0 scans | dropar |
| F-09 | médio | todos | `nfe_eventos` (cancelamento, CC-e) apaga em cascata com `nfes_saida` | únicos DELETE em `nfes_saida` são reservas de número, sem evento | trocar para NO ACTION (opcional, comentado) |
| F-10 | baixo | todos | zumbis candidatos (nenhuma ação executada) | tabelas 0 linhas: `despesas`, `livro_caixa_*`, `produtos`; colunas 100% nulas: `processos.vendedor_id/moeda_id`, `mic.rota_id/cidade_destino_id/local_origem`; sem uso no código: `nfes_saida.pdf_url/xml_url`; em `public`: `cotacoes`, `cotacoes_log`, `portos`, `unidades_medida`, `empresas`; schema `colorado_legado` (1,7 MB, 32 tabelas) | decisão do dono |
| F-11 | médio | cluster | `pg_stat_statements` criada mas `shared_preload_libraries` vazio | view retorna erro de preload | pedir à infra preload + restart |

## O que já está bom
Zero FK sem índice · sem `double` e sem tabela sem PK · nenhum objeto global dentro de tenant · sem órfãos nas demais relações ·
saldo fecha (`comprado = exportado + vendido + em estoque`, nenhum negativo) · `v_saldo_entrada` e consultas quentes com plano saudável
(Hub usa Index Only Scan) · sem inchaço, autovacuum ok · `idx_scan = 0` em 74 índices é efeito de tabelas pequenas (só dropar cópias exatas).

## Pontos de atenção (não viraram achado)
- Dashboard `esteira`: Seq Scan em `mic_nfes_saida` dentro de loop de 328 processos (21 ms, 3.252 buffers) — quadrático com 10× mais dados; reescrever a consulta, não criar índice.
- `listNotas` com `ILIKE '%x%'` em itens: 10 ms no colorado; trigram só compensa em volume bem maior.
- Conexões do cluster em 82/100 na hora da auditoria (maioria de outros produtos SoftHam).
- `salesmasters_master.empresas` (produto SoftHam, não AduanExp): índices duplicados `idx_empresas_cnpj`/`empresas_cnpj_key`; login usa `regexp_replace(cnpj,...)` sem índice (77 linhas, sem impacto).

## Ordem recomendada
1. Testar no `softhamdev` o UNIQUE de F-03 (emitir, reemitir após rejeição, devolução); pré-checagem de duplicatas já deu 0 nos 4 → propagar.
2. Financeiro da Colorado revisa as 39 baixas (F-02); depois FK NOT VALID nos 4 tenants (barra novas órfãs sem tocar nas existentes).
3. F-06, F-07, F-08 (baixo risco); depois F-04 e F-05.
4. Em paralelo: propagar `exige_doc_importador` a colorado/cosmos; pedir à infra o preload do `pg_stat_statements`.

Observação operacional: blocos com `CREATE INDEX CONCURRENTLY` exigem autocommit e não passam pelo `scripts/run-migration.cjs`
(que embrulha em BEGIN); o cabeçalho da migration explica como rodar cada bloco por tenant.
