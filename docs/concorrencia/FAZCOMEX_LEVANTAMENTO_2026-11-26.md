# FazComex — levantamento tela a tela (26/11/2026)

> ⚠️ **Revisado e REPROVADO como base de decisão (auditoria do Fable, 26/11/2026).** Correções principais:
> (1) a §7 diz que o AduanExp "registra e para" — **falso**: acompanhamento até a averbação já existe no código;
> (2) o aviso de eventos do Portal já estava pesquisado no repositório; (3) o catálogo com conversão **não** resolve o
> remanejo de peso do João; (4) a conta observada é de **exportador**, não de despachante — não serve de evidência do nicho
> nem de preço. O que fazer está em **`docs/PLANO_DUE_E_DESPACHANTES.md`**.

> **Como foi feito:** somente leitura, com a sessão do despachante da Colorado, no **ambiente de Produção** do
> FazComex (app2.fazcomex.com.br, v2.88.532). Regra combinada com o dono: abrir e ler qualquer tela; **nunca**
> Salvar / Transmitir / Registrar / Retificar / Excluir / Sincronizar / Duplicar / "Preencher com IA" / Adicionar.
> Dados pessoais (CPF, e-mail, telefone) deliberadamente fora deste documento.

## 1. Mapa do sistema

| Menu | Telas |
|---|---|
| **Cadastro** | Pessoas (`/cadastro/pessoas`, com **tipo**: Exportador, **Despachante**…, grupo de pessoas) · Operador Estrangeiro (`/cadastro/operadores`, TIN, país, versão, transmissão P.U.) · **Catálogo de Produtos** (`/cadastro/produtos`) · Follow Up (`/cadastro/follows`) |
| **Exportação** | Processos · **DU-Es** · LPCOs |
| **Siscomex** (tabelas) | NCMs · Enquadramentos (80000 Exportação normal, 80101, 80102…) · Incoterms · Moedas · Países · Unidades de Medida · Unidades da RFB / alfandegados |
| **Engrenagem** | Perfil · Caixa de entrada · Configurações · Notas de versão (vazio) · Notificações (avisos da própria FazComex: "Lentidão no Portal Único", "CBS/IBS em processos de importação"…) |
| **Dashboard** | Painéis configuráveis ("Adicionar Painel"): cotação das moedas (Banco Central), **validade dos certificados**, data de atualização das tabelas Siscomex |

**API pública em GraphQL** (`/api/docs`) com módulos: Analytics, Cadastro, Configurações, Exportação, **Faturamento, Financeiro, Importação**, Siscomex, **Tracking**. Ou seja: o produto vai além da exportação.

## 2. DU-E — o coração do FazComex

### Lista (`/exportacao/dues`)
Colunas: Identificação (ex.: *"fatura : 86/2026"*), nº DU-E, chave, **Processo** (todas da Colorado aparecem **"Sem Processo"**), Declarante, **VMCV / VMLE**, peso líquido, data de registro, **Canal** (ícone), **Situação + data/hora**, **Alertas**, Transmissão Portal (ambiente + quem transmitiu), **IA**.
**761 DU-Es** no histórico da Colorado.

Filtro de **Situação** com as **19 situações** do Portal:
Em elaboração · Registrada · Declaração Apresentada para Despacho · Carga Apresentada para Despacho · ACD em processamento · Liberada sem conferência (canal verde) · Selecionada para conferência · Embarque antecipado pendente de LPCO / autorizado / pendente de autorização · Em análise fiscal · Concluída análise fiscal · Desembaraço aguardando resolução de pendência administrativa · Desembaraçada · **Averbada** · Cancelada pelo Exportador / por Expiração de Prazo / pela Aduana / pela Aduana a pedido do exportador · Interrompida.

**Ações da lista:** Consulta periódica · Relatórios (montador de filtros: nº, chave, data de registro, situação especial, RUC, CPF/CNPJ…) · Relatório de DU-Es emitidas (por CPF/CNPJ e período) · **Eventos Portal Único** · Excluir.

### Painel lateral (clique na linha)
Resumo (nº, chave, **RUC**, situação especial, forma de exportação, VMCV/VMLE/peso, ambiente e transmissor) + 7 botões:
**Visualizar** · Retificar · **Consultar DU-E** (vai ao Portal) · **Anexação Eletrônica** · Relatório resumo (PDF) · **Relatório de Recepção de Carga (PDF)** · Duplicar.

### Visualizar DU-E (`/exportacao/dues/view/{id}`) — 11 abas
1. **Dados Gerais** — declarante, exportadores, **informações gerenciais (Despachante/Parceiro, ETD, ETA, Deadline)**, RUC, situação, **Canal (VERDE)**, situação especial, motivo de dispensa de NF, forma de exportação, exportação consorciada, **local de despacho e de embarque** (Unidade RFB + recinto aduaneiro), via especial, informações complementares.
2. **Negociação** — enquadramentos (até 4; "Enquadramento por CFOP"), moeda, condição de venda, país destino, comissão do agente, tratamento prioritário, **regra de cálculo dos totais** (Totais por NF; VMLE = valor líquido do item; "Somar peso líquido das NF-es?").
3. **NF Exportação** — uma linha por NF-e: chave, qtd. itens, emissão, cotação, valor, VMCV, VMLE, peso, situação (AUTORIZADO).
4. **Itens** — item, nota/série/item + CFOP, NCM, qtd./unid. comercial, valor, **qtd./unid. estatística**, VMCV, VMLE, peso.
5. **Totais DU-E** — NF × soma dos itens (peso, outros, descontos, frete, seguro, VMLE, VMCV), lado a lado.
6. **Descrições** — descrição e descrição complementar por item.
7. **Atributos NCM** — por NCM, com destaque.
8. **Resumo por NCM** — itens, qtd. estatística, qtd. comercial, valor, VMCV, VMLE, peso.
9. **LPCO** — por NCM.
10. **NF Referenciada** — por item da DU-E: NF de exportação, qtd. estatística, **total vinculado, saldo a vincular**, NF de entrada referenciada (fim específico) + quantidade tributável + **saldo no CCT**.
11. **Eventos** — **a vida inteira da DU-E vinda do Portal**, com data/hora e responsável. Exemplo real (fatura 85/2026):
    Registro → **Manifestação de dados de embarque (uma por veículo: 3 placas)** → Apresentação para despacho → **Liberação sem conferência – Canal Verde** → Desembaraço → **Entrega de carga (URF/RA)** ×3 → **Carga completamente exportada** (data do embarque) → **Averbação**. Tudo "Automático".
    Abas ocultas no HTML: Tratamento administrativo, **Atos concessórios (drawback)**, **GenIA**.

### Anexação Eletrônica (`/anexacao-eletronica/{id}`)
Envio de arquivos para o **dossiê digital** da DU-E, com **assinatura eletrônica** ("pode levar até 2 minutos") e botão **Registrar Dossiê**.

### Consulta periódica / Eventos Portal Único
- **Consulta periódica:** cadastra uma DU-E (por nº ou identificador + exportador) para ser consultada de tempos em tempos — inclusive DU-E registrada **fora** do sistema ("Criar Due", "Consultar no Acesso Público?", "Contabilizar no serviço operacional do processo?").
- **Eventos Portal Único:** ativação, por exportador, da **"Notificação da DU-E"** — sugere que o Portal Único avisa (assinatura de eventos) em vez de exigir só consulta. **Verificar na documentação oficial do Portal antes de construir.**

## 3. Catálogo de Produtos (`/cadastro/produtos`)
Lista: exportador, modalidade, código P.U., SKU, nome, NCM, **situação do produto** (Em Elaboração), **situação P.U.** (Rascunho), versão, alertas, transmissão.
**Ações:** Sincronizar Portal Único · Desvincular P.U. · Arquivo JSON do Portal · Adicionar/Editar em lote · Relatórios em planilha · **Classificação fiscal** · **Preencher atributos com IA** · **Descrição por NCM** · Eventos P.U.
**Produto aberto — 8 abas:** Dados gerais (NCM + descrição, unidade estatística, alíquotas II/IPI/PIS/COFINS, Naladi, UNSPSC, GPC, atributos de importação e exportação, descrição complementar para Catálogo/DUIMP e para DU-E/DI/LI) · **Fabricante/Produtor** · **Adquirentes** · **Unidade Estatística** (conversão unidade/qtd. comercial → qtd. estatística, por produto) · **Nota Fiscal** (item da NF-e ↔ produto) · Alterações (de/para/usuário) · Histórico · **Tributação (IBS/CBS cClassTrib)**.

## 4. Processos (`/exportacao/processos`) — feito para o despachante
Lista: nº, abertura, exportador, VMCV, VMLE, peso, **Deadline documental**, **Previsão de embarque**, situação, alertas, IA. Filtros extras: cliente, exportador, **nº do booking**, **nº do contêiner/caminhão**.
Situações: Aberto · Em Faturamento · Reaberto · Despacho Cancelado · Conclusão Operacional · Faturamento Reaberto · Faturamento Complementar (com tela própria de **Alterar Status**).
**Ações:** adicionar/editar em lote · relatórios em planilha e PDF por template · **Painel de Deadline** · **Extrato financeiro / de despesas / de numerários** · lançar despesas em lote · desbloquear eventos · adicionar documentos em lote.
A Colorado **não usa** (0 processos) — usa só a DU-E.

## 5. Configurações (o que revela do modelo de negócio)
Empresas, **unidades operacionais**, **usuários do cliente**, grupos, grupos econômicos, centro de custos, **despesas e serviços comerciais** (o despachante fatura o cliente pelo sistema), eventos de processo configuráveis, **deadlines**, feriados, justificativas, embalagens, templates e **templates de contrato**, textos padronizados, modelos de planilha, painéis, notificações, logs, **restrição de acesso por IP e horário**, **torre de controle** (não habilitada nesse plano), GenIA.

**Assinatura da Colorado:** *"Licenciamento Módulo Exportação – 20 Processos — R$ 250,00"*, desde 21/10/2019. (A tela não informa a periodicidade. Referência de preço para o nicho.)

## 6. O que NÃO foi visto
Formulários de criação/edição (Processo, DU-E, LPCO, Follow Up, Operador) — evitados de propósito, para não criar rascunho em produção. Telas de "Preencher atributos com IA", "Classificação fiscal" e "Descrição por NCM" (podem disparar processamento). PDFs dos relatórios. Torre de controle (fora do plano). Conteúdo da documentação da API além da introdução.

## 7. Leitura para o AduanExp

**O que eles têm e nós não, por valor para o nosso cliente atual:**
1. **Eventos e situação da DU-E até a averbação** (aba Eventos + 19 situações + canal). Nós registramos e paramos. Gancho: o cron `consultar-dues` já existe. Bônus: a **manifestação de embarque por veículo** conversa com o nosso MIC (placas).
2. **NF Referenciada com saldo** (total vinculado × saldo a vincular × saldo no CCT) — é a nossa prova de fim específico/chaveamento, vista do lado da DU-E.
3. **Catálogo de produtos com conversão para unidade estatística por produto** — resolveria na origem o problema de peso/quantidade que o João acerta à mão (sem distribuição automática — ver memória `feedback_due_peso_manual`).
4. **Relatório de Recepção de Carga** e **Anexação eletrônica (dossiê)**.
5. **ETD/ETA/Deadline** e "Despachante/Parceiro" na DU-E; deadline e previsão de embarque no processo.

**O nicho (despachantes):** o FazComex é DU-E-cêntrico e **multi-cliente** (pessoa do tipo Despachante, usuários do cliente, unidades operacionais, faturamento de serviços e numerário). A DU-E vive **sem processo**. Nossa vantagem é a cadeia inteira (memorando → processo → NF-e 7501 → MIC → CRT → DU-E) com fiscal próprio; para vender ao despachante faltariam: DU-E avulsa (de NF-e emitida fora), vários exportadores por login, e financeiro de serviços/numerário. Preço de referência: **R$ 250,00 pelo módulo Exportação – 20 processos** (a tela não diz se é mensal; plano de 2019).
