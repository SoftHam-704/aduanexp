# 🔴 LEIA-ME — RETOMAR AQUI (handoff 2026-07-29)

> Parceiro, este é o ponto de retomada. Leia o TL;DR, depois a fila de trabalho. O contexto detalhado
> de cada módulo está na **memória** (`MEMORY.md` carrega automático) e nos docs apontados no fim.

---

## 🔥 TL;DR — PRIORIDADE #1: REFORMA TRIBUTÁRIA (entra em vigor 01/08/2026, ~3 dias)

O que precisa ser decidido/feito **antes** de codar (foi onde paramos a conversa):
- **Particularidade do nosso caso:** a NF-e de **exportação (CFOP 7501) é IMUNE** — sem imposto. Então o
  impacto provável no AduanExp é **layout/schema** (a SEFAZ passou a exigir os novos grupos
  **CBS/IBS/IS** no XML da NF-e, mesmo zerados na exportação), + as **notas de ENTRADA** dos
  fornecedores que virão no layout novo.
- **PERGUNTAS ABERTAS (pro dono/contador/despachante):**
  1. O que exatamente entra em vigor 01/08 no nosso caso? Obrigatoriedade do novo layout NF-e (grupo
     IBS/CBS na emissão)? Algo do lado do ACBr? Tem NT específica (ex.: NT 2025.002)?
  2. Foco é a **emissão** (nossa 7501) ou a **entrada** (importar XML já no layout novo)?
- **AÇÃO PROPOSTA (não executada ainda):** eu pesquisar a **NT vigente da SEFAZ** (o que muda no XML da
  NF-e a partir de 01/08 e como o **ACBr** trata) e trazer o escopo exato. Skills relevantes:
  `nfe-routines` (nosso emissor de referência = `e:/Sistemas_ia/SoftHam-emissor`), `due-routines`.
- ⚠️ **Regra imutável:** AduanExp **NUNCA emite NF-e em produção** — só homologação (Colorado/Cosmos são
  reais). Ver [[regra_nunca_producao]].

---

## ✅ ESTADO ATUAL — o que está PRONTO e NO AR

### Módulo DU-E (Declaração Única de Exportação) — COMPLETO A–F, deployado, TRAVADO
- Banco (6 tabelas + config) nos **3 tenants**; certificado local cifrado; cliente mTLS Siscomex;
  builder XML WCO (golden-validado); 11 rotas `/api/due`; máquina de estados endurecida (**3 rodadas de
  revisão adversarial** pegaram e fecharam dupla-emissão/funil EM_DUVIDA/beco nº errado); aba de
  Configurações (só-master).
- **Registro TRAVADO por dupla chave:** `config_due.registro_habilitado` (aba, admin) +
  `DUE_REGISTRO_HABILITADO` (env do servidor). Nada transmite ao Siscomex sem abrir as DUAS.
- **`config_due` já preenchida com os códigos REAIS da Colorado** (confirmados numa DU-E averbada do
  FazComex): URF despacho=embarque **0147800** (ALF Ponta Porã), recinto **1941902**, tipo **281**,
  forma exportação **1001** (por conta própria), via de transporte **vazia** (por isso viramos opcional).
  Detalhes: [[due_blueprint_fase3]]. Blueprint: `docs/DUE_BLUEPRINT.md`.
- **Pendente pro teste real:** resposta "o ambiente de validação do Portal aceita NF-e de **homologação**
  ou exige chave de **produção**?" — o despachante NÃO sabe → decidimos ir de **tentativa × acerto**.
  Temos **2 chaves de NF-e 7501 de PRODUÇÃO** guardadas (em `C:\tbsExport\colorado`, notas 17255/17256)
  pra usar como referência se o validation exigir produção.

### Revisão War Game — todas as falhas corrigidas e no ar
D-01..D-07 (crítico→baixo) fechadas, verificadas (revisor Fable) e deployadas. Deploy endurecido com
**rollback automático** (`scripts/deploy.sh`) — já evitou queda 2×. Ver [[revisao_war_game_2026-07-19]].

### softhamdev (tenant de TESTE) — ZERADO e pronto pro UAT manual
- Apaguei **19.982 linhas** de lançamentos (processos, memorandos, notas, consumo, MIC, DU-E,
  financeiro-mov). **Mantidos:** cadastros (fornecedores 199, clientes 13, transportadoras, motoristas,
  veículos, usuários 233, clientes_locais) **+ TODA a config** (config_due com códigos Colorado,
  emitente, numeração, plano de contas 46, centros de custo 8).
- **Plano:** montar os processos **manualmente pela tela** e ir "aparando as arestas". Comparar com a
  operação real da Colorado.

### Pool do banco — estabilizado
Cluster SaveInCloud é COMPARTILHADO (user `webadmin`, max 100 conns). Estava em 74/100 ("abrindo o
bico"). Encerrei idle velhas (→39/100) + enxuguei os pools do AduanExp (op 8→5, tenant 8→4, master 5→3).
**Hogs reais = salesspot/masterscount/basesales** (outros repos/infra do dono). Ver
[[pool_cluster_compartilhado]].

---

## 📋 FILA DE TRABALHO (retomar nesta ordem)

1. **[URGENTE] Reforma tributária** — pesquisar a NT da SEFAZ + escopo do que muda no emissor (ver TL;DR).
2. **`sync-repo` (ATRASADO)** — tem código não versionado: fix da via de transporte (opcional no
   validador + builder), enxugar pool (`database.ts`), este LEIA-ME. Rodar:
   `bash scripts/sync-repo.sh "reforma-prep + via opcional + pool enxuto + config Colorado + limpeza softhamdev"`
3. **UAT manual da cadeia** no softhamdev — importar as 13 notas de entrada (`C:\tbsExport\colorado`) no
   Compras → montar Processo → NF-e 7501 → MIC/CRT → DU-E; comparar com a operação real (deu 3 MICs + 1
   CRT lá na Colorado). Aparar arestas em tempo real.
4. **Tentativa DU-E** (depois do UAT): precisa do **certificado A1 da Colorado enviado** (Configurações →
   Certificado) + abrir as duas chaves da trava (só validação) → registrar 1 DU-E → ler a resposta do
   Portal (é ela que responde a pergunta homologação×produção).

---

## ⚙️ CONTEXTO OPERACIONAL CRÍTICO (não tropeçar)

- **Deploy:** `bash scripts/deploy.sh` (build+tar+pscp+plink+pm2 restart `softham-aduanexp`). Faz
  staging→backup→swap atômico→**health-check com rollback**. **NÃO toca no `node_modules` do servidor** →
  dependência nova tem que ser instalada à parte no servidor (foi assim com o `xmlbuilder2`, que já está
  lá). `--no-build` pula o build.
- **Tenants:** `softhamdev` = DEV/teste · `colorado` e `cosmos` = **empresas REAIS** (cuidado com
  escrita!). Banco `mastersexport`, schema-per-tenant. Porteiro = `salesmasters_master.empresas`.
- **Banco:** primário gravável `node254556-...:12998` · réplica read-only `node254557-...:13062` (NUNCA
  escrever na réplica — sempre checar `pg_is_in_recovery()=false` em script de manutenção).
- **DU-E travada** por 2 chaves — seguro deployar/testar sem transmitir nada.
- Credenciais do banco no `backend/.env` (user = `webadmin`). Deploy usa `scripts/deploy.env` (chave .ppk).

---

## 📂 ARQUIVOS-CHAVE

- `docs/DUE_BLUEPRINT.md` — blueprint fechado da DU-E (8 seções, plano A–G).
- `docs/war-game/WAR-GAME-revisao-geral-2026-07-19.md` — auditoria + correções.
- `docs/manual/INSTRUCOES-ESCRITOR.md` — método do manual do usuário (modelo = QuickCash).
- `db/due_fase3_tenant.sql` — DDL da DU-E (aplicado nos 3 tenants).
- `backend/src/modules/due/` — módulo DU-E (controller/routes/client/xml-builder/config).
- `C:\tbsExport\colorado\` — 13 XMLs de ENTRADA reais (produção, autorizadas) + 2 de exportação 7501
  (pegos por engano, mas úteis como chave de produção) + JSONs do legado (2024, não servem p/ sexta).

---

## 🧩 ARESTAS CONHECIDAS / PENDÊNCIAS MENORES
- **Numeração fiscal:** `numeracao_fiscal` ficou com o último nº da base antiga no softhamdev — pode dar
  conflito na 1ª emissão manual (ajustar quando aparecer).
- DU-E: retificação sem UI; reaper de órfã REGISTRANDO por hard-crash (follow-up); RBAC nas rotas de
  escrita da DU-E (segue padrão do emitir-nfe sem role).
- D7-cosmos: 21 CNPJs de fornecedor duplicados (dedup antes do unique).

---

## 🧠 MEMÓRIA (carrega automático via MEMORY.md — os principais)
[[due_blueprint_fase3]] · [[revisao_war_game_2026-07-19]] · [[pool_cluster_compartilhado]] ·
[[regra_nunca_producao]] · [[emissao_nfe_7501_motor]] · [[exportacao_status]] · [[uat_gerente_colorado]] ·
[[db_perf_audit]] · [[repo_sync_fim_sessao]]

> **Skill fiscal:** `nfe-routines` (emissor NF-e, ACBr) e `due-routines` (DU-E/Siscomex) — usar na
> reforma tributária. Emissor de referência: `e:/Sistemas_ia/SoftHam-emissor`.
