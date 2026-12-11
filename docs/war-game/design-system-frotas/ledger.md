# ledger.md — bloqueios, indefinições e decisões humanas (design system Frotas 360 → AduanExp)

> Tudo o que está indefinido, bloqueando ou que exige uma decisão que NÃO é da IA. O executor consulta este arquivo
> antes de improvisar. Nada aqui vira código sem o humano responder.
> Plano: `WAR-GAME.md` (war-game-v1, 11/12/2026).

## Bloqueios / indefinições (B-\*)

**Dados e banco**

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-02 | Por que 696 veículos da cosmos (UF MS) ficaram "fora dos formatos" na contagem de 11/12 | Define a regra do componente Placa | F0 → F4/F5 | Hífen. `backend/src/modules/mdfe/mdfe-import.controller.ts:9` registra "a Cosmos tem 733 de 737 placas COM hífen"; a contagem provavelmente não normalizou | Se for lixo de importação, a placa aparece neutra em massa e o João acha que o sistema "errou" | Autoriza o `dba` a rodar UM SELECT de contagem por formato normalizado, em transação READ ONLY, sem imprimir placa/nome/documento? |
| B-04 | Existem veículos de outros países (Argentina, Chile, Bolívia…) nos tenants? | Formatos fora de BR/PY precisam de caixa neutra ou desenho próprio | F0 → F4 | Só BR e PY | Placa estrangeira desenhada como "BRASIL" (o erro do Frotas) | Vem junto com o SELECT de B-02. |
| B-07 | Há rota leve que devolva o checklist de UM processo (NF-e → DU-E → MIC → CRT → fatura → chaveamento) para o dossiê do painel? A lógica existe em `processos.controller.ts` (~linhas 660–690) | Bloco D do painel (mestre-detalhe) | F3 | O dossiê da v1 mostra só o que a lista `acao_agora` já traz + "Abrir processo" | Dossiê pobre perto do Frotas | Aceita a v1 sem checklist completo, e o checklist entra depois (exigiria rota nova no backend, só leitura)? |
| B-08 | Fonte de dado para "documentos vencendo" (certificado A1, OEA, credenciais) no AduanExp | O bloco F da Torre ("Compliance Documental") só se porta com dado real | F1/F3 | O bloco F vira o trilho de avisos que já existe (OEA, CCT, prazos) | Inventar indicador | Quer um bloco de "documentos vencendo" no futuro? Se sim, quais documentos (certificado A1 de cada tenant? OEA?) |
| B-09 | Ranking por placa ou por transportadora (como o "Ranking de custo" da Torre) | Bloco G; hoje o `dashboard-bi` não traz | F3 | G = fornecedores × importadores, que já existem | Painel "menos Frotas" | Interessa um ranking "transportadoras/placas com mais MICs no período"? (consulta nova, só leitura) |

**Telas e impressos**

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-05 | Se CADA folha de impressão declara `font-family` e `color` próprios na raiz. Confirmado só em Fatura (2), CRT, Relatório de contas e Docs do processo (Arial). NÃO verificado: MIC/DTA, Enlastre, DANFE, DANFE de devolução, Proforma, Relatórios, DAMDFE, Carta/Memorando/Espelho | `dom-pdf.ts` lê a fonte CALCULADA: se a folha herdar a fonte do app, mudar a fonte do app muda o PDF | F0 → F2 em diante | Nenhuma: a F0 verifica | Impresso muda e o fiscal reclama | — (o executor verifica na F0; se alguma folha herdar, o dono decide se pode declarar a fonte nela) |
| B-03 | Como devem ser desenhadas as placas: PY antiga (formato?), BR antiga (cinza, com UF/cidade na faixa?), Mercosul com ou sem UF na faixa | Componente Placa | F4 | Mercosul: faixa azul com o nome do país, sem UF. Antiga: cinza com o nome do país | Desenho "inventado" que o João estranha | João, quais modelos de placa aparecem na operação e como cada um é? (Uma foto de cada já resolve.) |
| B-13 | Resolução e zoom das máquinas dos operadores (só a do dono é conhecida: 1203×729 CSS a 110%) | Bento do painel e larguras de grade | F1/F3 | 1203×729 e 1366×768 | Painel quebrado na máquina do operador | Quais telas usam João, Amarildo, Rubens e os operadores da Cosmos/Aquidaban? |
| B-14 | Alguém usa o tema claro hoje? | D-07 | F8 | Ninguém usa | Tirar algo que alguém usa | Algum usuário trabalha no claro? |

**Ambiente e desempenho**

| ID | O que falta | Por que importa | Fase dependente | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-01 | A Satoshi variável tem algarismos tabulares (`tnum`)? | Se D-02 = (a), números em Satoshi desalinham; por isso o Frotas põe números em JetBrains | F1 | Não tem: todo número vai em JetBrains Mono | Coluna de valores torta | — (o executor testa na amostra) |
| B-06 | Desempenho de vidro (`backdrop-filter`) + mapa animado em PC modesto (operador da Cosmos) | Painel lento é pior que painel simples | F1/F3 | Sem blur no vidro sobre fundo liso | Lentidão em produção | Dá para testar a amostra na máquina da Cosmos (ou numa parecida)? |
| B-10 | Em que branch este trabalho deve correr. O atual é `tenant-aquidaban`; o principal é `master` | Evita misturar frentes; base do rollback | Antes da F2 | Branch próprio criado a partir do branch PUBLICADO | Publicar trabalho de outra frente junto | Qual branch está publicado hoje e de onde devo partir? |
| B-11 | Procedimento de voltar uma publicação (o ecosystem do PM2 "diverge", memória de 06/12) | Rollback de verdade em produção | Antes da 1ª publicação (F3) | Rollback = publicar de novo o commit anterior pelo procedimento normal | Ficar sem saída se a publicação der errado | Como se volta uma publicação hoje? |
| B-12 | Manual do usuário (`docs/manual/`), corpus da IRIS e vídeos mostram as telas e cores antigas | Instruções podem citar cor ou posição | F8 | Os vídeos aprovados ficam como estão (memória); o manual é atualizado depois | Manual dizendo "botão amarelo" que não existe mais | Atualizar o manual e o corpus da IRIS no fim (e quando)? |
| B-15 | Quem aprova cada amostra: o dono sozinho ou o dono + o João? | Gate das F1, F4, F5 e F6 | F1 | Dono + João (como na amostra do MIC) | Retrabalho | Confirma? |

## Decisões humanas (D-\*)

Toda decisão estratégica. **Nenhuma é da IA.** Aprovação no formato:
`Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`

**Ordem e cara geral**

| ID | Decisão (em linguagem simples) | Opções | Recomendação | Status | Aprovado por / quando |
|---|---|---|---|---|---|
| D-01 | **Por onde começar?** | (a) Primeiro uma amostra do PAINEL inicial (como a do MIC), depois o painel no sistema, depois a lista do MIC, os cadastros e o resto em lotes. (b) Começar pela lista do MIC (amostra já aprovada). (c) Tudo de uma vez | **(a)**: o painel é o que o dono mais elogiou no Frotas, é a primeira tela de todos, não tem papel impresso e os dados já existem | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-02 | **Qual letra usar?** No Frotas, a letra Satoshi vai em tudo e os números vão numa letra "de máquina" (JetBrains). No AduanExp, hoje a Satoshi só aparece nos títulos e o resto usa Inter | (a) Igual ao Frotas: Satoshi em tudo + números em JetBrains, mas só depois de ver na amostra, lado a lado, uma grade cheia na tela de 1203 px. (b) Como está: Satoshi nos títulos, Inter no texto. (c) Inter em tudo | **(a), condicionada à amostra.** Se o João achar a grade pior de ler, fica (b) | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-03 | **O fundo fica mais preto?** O Frotas usa um preto quase absoluto (`#010101`) com "nuvens" de petróleo nos cantos; o AduanExp usa um preto esverdeado (`#041113`) | (a) Adotar o preto do Frotas com as nuvens, só no fundo das telas. (b) Manter o atual e acrescentar só as nuvens | **(a)**: o contraste do preto com o brilho é parte do "efeito Frotas". Decidir vendo a amostra | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-04 | **Quanto a tela se mexe?** O Frotas tem coisas que se mexem sozinhas: anéis pulsando sem parar, uma luz que segue o mouse, um relógio correndo | (a) Só uma entrada suave quando a tela abre (menos de meio segundo) e um brilho ao passar o mouse; nada se mexe sozinho depois. (b) Igual ao Frotas. (c) Nada de movimento | **(a)**: é a regra da casa ("nada se move sozinho"); pesa menos no PC mais fraco; quem pede "menos movimento" no Windows não vê nem a entrada | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-05 | **O mapa de rotas animado do topo do painel fica?** (decisão sua de 18/11) | (a) Fica, e o resto do painel ganha o visual do Frotas ao redor. (b) Sai, e entra o desenho parado do Frotas (pontos + anéis) | **(a)**: a decisão de 18/11 vale até você mudar. A amostra mostra as duas para você comparar | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-06 | **Letra mínima.** O Frotas usa letra de 10 e 11 pixels em muitos lugares; a regra da casa é no mínimo 12 | (a) Mantém o mínimo de 12 (o desenho do Frotas, com letras um pouco maiores). (b) Copia os tamanhos do Frotas | **(a)**: operadores e fiscais já reclamaram de letra pequena | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-16 | **O painel só mostra número que o sistema já tem?** O Frotas tem um "Índice de Saúde da Frota" (0 a 100) com fórmula própria | (a) Só indicadores que já existem. O mostrador redondo mostra "Emissão sem rejeição" (% de NF-e autorizadas sem rejeição antes) e as barrinhas mostram quanto da esteira já passou de cada etapa. (b) Criar um "índice de saúde da exportação" (o dono precisa dar a fórmula) | **(a)**: nada inventado; um índice novo pode vir depois, com fórmula aprovada | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |

**Telas e recursos**

| ID | Decisão (em linguagem simples) | Opções | Recomendação | Status | Aprovado por / quando |
|---|---|---|---|---|---|
| D-07 | **Modo claro.** Existe um botão de "tema claro" na barra de baixo, mas hoje ele só muda as telas antigas; as telas novas são só escuras. O Frotas tem claro e escuro | (a) Só escuro, e o botão sai no final. (b) Claro e escuro, como o Frotas (custa conferir cada tela duas vezes). (c) Adiar: escuro agora, o botão fica onde está, e decidimos o claro no fim | **(c)**: não tira nada sem você pedir e não dobra o trabalho agora | **aprovado (c)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-08 | **E as telas que você já aprovou** (DU-E, Processos, Painel BI, Painel Financeiro e as 4 do Financeiro)? | (a) Recebem só a "pele" nova (fundo, vidro, letra), sem mudar a posição de nada, e cada uma com foto antes/depois para você aprovar. (b) Ficam exatamente como estão. (c) Refazer à moda do Frotas | **(a)**, por último (lote E), e só se você aprovar a foto de cada uma | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-09 | **Instalar as bibliotecas que o Frotas usa** (Tailwind, motion, lucide)? | (a) Não instalar: o mesmo efeito é feito à mão, no arquivo de estilo que o AduanExp já tem. (b) Instalar só a de movimento. (c) Instalar todas | **(a)**: o efeito não depende delas; instalar mudaria a base do sistema inteiro e aumentaria o risco | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |
| D-10 | **Como o sistema sabe se a placa é do Brasil ou do Paraguai?** O cadastro de veículo tem UF, mas não tem país | (a) Pelo formato da placa (Mercosul do Brasil e do Paraguai e placas antigas têm letras e números em posições diferentes), sem mexer no banco; quando não der para saber, a placa aparece neutra, sem país. (b) Criar o campo "país" no cadastro do veículo (mudança no banco, testada primeiro no ambiente de teste). (c) Usar o país do proprietário | **(a) agora.** (b) só se a contagem da F0 mostrar muitos casos sem como saber. (c) não, porque dono paraguaio pode ter caminhão de placa brasileira e vice-versa | **APROVADO** (a) | 11/12/2026, no chat. Sem fotos por ora: usar os desenhos da amostra |
| D-11 | **Desenho da placa** | (a) Um desenho único do AduanExp: faixa azul com o nome do país (BRASIL / PARAGUAY), **sem bandeira desenhada**, e placa antiga cinza. O texto da faixa, que é enfeite, pode ficar abaixo de 12 px porque o número da placa fica grande e legível. (b) Com bandeira desenhada fielmente (mais trabalho, e precisa ficar certa). (c) Copiar do Frotas (que tem 3 desenhos diferentes e uma bandeira falsa) | **(a)** | **APROVADO** (a) | 11/12/2026, no chat. Sem fotos por ora: usar os desenhos da amostra |
| D-12 | **Cadastros: a tela de editar continua abrindo por cima da lista?** O Frotas separa em duas abas, "Listagem" e "Cadastro" | (a) Continua por cima (como hoje), só com o visual novo; a lista ganha os botões quadrados e a confirmação na linha. (b) Passa a ter duas abas, como o Frotas | **(a)**: muda a aparência sem mudar o jeito de trabalhar, e os atalhos continuam iguais | **APROVADO** (a) | 11/12/2026, no chat: edição por cima da lista |
| D-13 | **Excluir: confirmar na própria linha?** Hoje aparece a janelinha do navegador ("Excluir X? OK/Cancelar") em 33 lugares | (a) Trocar, aos poucos e tela por tela, pela confirmação na própria linha ("Excluir este MIC? Sim / Não"), como na amostra aprovada. (b) Manter a janelinha | **(a)**: já aprovado na amostra do MIC; as regras do servidor continuam iguais | **APROVADO** (a) | 11/12/2026, no chat. Sem fotos por ora: usar os desenhos da amostra |
| D-14 | **Letras puxadas da internet.** Hoje o AduanExp ainda busca letras no Google toda vez que abre (IBM Plex, Sora, Syne…) | (a) Parar de buscar fora: as que ainda são usadas passam a ir junto do sistema; a página "Sobre" fica com a mesma cara, só que com as letras guardadas no sistema (exige acrescentar os arquivos de letra com a licença deles). (b) Deixar como está | **(a)**, numa fase própria (F7) | **APROVADO** (a) | 11/12/2026, no chat |
| D-15 | **Painel clássico** (o antigo, azul-marinho, que ainda abre por uma chave) | (a) Fica como "botão de volta" até o painel novo ser aprovado no uso real e depois sai, com seu OK. (b) Sai já | **(a)** | **aprovado (a)** | Dono, 11/12/2026 ("pode registrar e montar a amostra do painel") |

## Log de mudanças de versão

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v1 | 11/12/2026 | Plano inicial (Metade 1). Incorpora os recados do dono: "obra-prima" (dissecar o efeito, seção 6) e "aba de transportadoras / painel inicial" (Torre de Controle bloco a bloco, seção 7; 1ª amostra = painel) | Pedido do dono, via coordenador |
| v1 | 11/12/2026 | Aprovados D-01 a D-09, D-15 e D-16. D-10 a D-14 seguem pendentes (em D-10 o coordenador propôs deduzir o país só nas placas Mercosul). Amostra da F1 montada: docs/amostras/painel-amostra.html | Aprovação do dono |
| v1 | 11/12/2026 | Fases 2 e 3 implementadas no branch layout-frotas (sem commit): painel novo é o padrão, Painel BI por botão. B-07 atendido com colunas de leitura na lista `acao_agora` (SQL ainda não executado em banco). Pendente: conferir números com o Painel BI em `softhamdev`, `revisor`, OK do dono. Relatório: outputs/fases/fase-2-3.md | Missão do coordenador |
