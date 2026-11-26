# 1. Primeiros passos

## Para que serve
Este capítulo mostra como **entrar no sistema**, o que aparece na **tela inicial** (o Painel BI), como **achar cada módulo** no menu lateral e o que significam os itens da **barra de status** no rodapé. É a base para os demais capítulos.

## Objetivo
Ao terminar, você consegue entrar, ler o painel, abrir qualquer módulo pelo menu e saber o que fazer quando o sistema parecer desatualizado.

## O que você precisa
- Um navegador atualizado (Chrome, Edge ou Firefox).
- O **CNPJ da empresa**, o seu **Nome**, o seu **Sobrenome** e a sua **Senha**. O cadastro do usuário é feito pelo administrador (ver [Cadastros › Usuários](02-cadastros.md)).
- Endereço: **https://www.aduanexp.com.br**

## Como acessar (login)
A tela de login mostra o logotipo, o texto **Sistema de Gestão Aduaneira** e o quadro **Acesso Restrito**.

1. Abra o endereço no navegador.
2. Em **CNPJ**, digite os números da empresa — a máscara (`00.000.000/0000-00`) é colocada sozinha.
3. Em **Nome** e **Sobrenome**, digite o seu nome e o seu sobrenome, nos dois campos lado a lado.
4. Em **Senha**, digite a senha. O link **ver** (à direita do campo) mostra o que você digitou; **ocultar** esconde de novo.
5. Se quiser, marque **Lembrar credenciais** (veja a regra abaixo).
6. Clique em **Autenticar Acesso**. Enquanto confere, o botão mostra **Autenticando…**.

Se algum dado estiver errado, aparece uma mensagem de erro em cima do botão (se o servidor não explicar o motivo, o texto é **Falha ao autenticar.**). Corrija e tente de novo. Se esqueceu a senha, fale com o administrador.

`[print: tela de login]`

### A regra do "Lembrar credenciais"
- Marcada, ela guarda **CNPJ, Nome e Sobrenome** neste navegador, e na próxima vez eles já vêm preenchidos.
- A **senha nunca é lembrada** — você digita sempre.
- Desmarcada, o login apaga o que estava guardado.

⚠️ **Atenção:** em computador compartilhado, deixe **Lembrar credenciais** desmarcada e use **Sair** no menu lateral ao terminar.

## A tela inicial: o Painel BI
Depois do login você cai no **Painel BI**, a tela inicial do sistema (no menu lateral, o item de entrada é **Hub**, o primeiro da lista). No alto, uma faixa com o título **AduanExp**, o subtítulo **Painel · Inteligência da operação** e um mapa animado de rotas ao fundo.

`[print: Painel BI]`

### O período
No canto direito da faixa ficam quatro botões de período:

| Botão | O que o painel considera |
|---|---|
| **Este mês** | Do dia 1º até hoje, comparado ao mesmo trecho do mês anterior. |
| **Mês passado** | O mês anterior inteiro, comparado ao mês antes dele. |
| **90 dias** | Os últimos 90 dias, comparados aos 90 dias anteriores. |
| **Este ano** | De 1º de janeiro até hoje, comparado ao mesmo trecho do ano passado. |

Abaixo do título, o painel escreve as datas do período e as da comparação, e a hora da última atualização. Trocar o botão **refaz a consulta**. O sistema lembra, neste navegador, o último período escolhido.

### Os cinco indicadores do topo
Cada um mostra o valor do período e a variação contra o período de comparação (seta para cima ou para baixo e o número). Passe o mouse sobre o cartão para ler a explicação.

| Indicador | O que mostra |
|---|---|
| **Exportado** | Soma dos processos com NF-e de exportação **autorizada** no período, e quantas NF-e foram. |
| **Ticket médio** | O exportado dividido pelo número de NF-e autorizadas, e quantos importadores foram atendidos. |
| **Comprado (indústrias)** | Valor das notas de entrada emitidas no período, e quantas notas. |
| **Dias até exportar** | Dias entre a nota de compra e a NF-e de exportação, nos itens exportados no período; mostra também em quantos dias saem 90% dos itens. Menos dias é melhor. |
| **Retrabalho na SEFAZ** | Percentual das NF-e autorizadas no período que tiveram pelo menos uma rejeição antes. Menos é melhor. |

Quando não há base de comparação, o cartão diz **sem base de comparação**.

### Os cartões do meio e de baixo
- **Prazo do fim específico** — o saldo em estoque dividido em quatro faixas: **Vencido**, **Até 30 dias**, **31 a 60 dias** e **Mais de 60**, com a lista **Notas que vencem primeiro**. O painel usa o pior caso (90 dias para primário ou semi-elaborado; o texto no cartão lembra que manufaturado tem 180). Quem classifica o produto é o contador. O botão **Mapa de Entradas ›** leva à tela de mesmo nome. Este cartão **não depende do período escolhido**.
- **Ação agora** — processos travados: sem NF-e ou com NF-e rejeitada. Fica com o selo **nada travado** quando não há pendência; com pendência, lista os processos (número, cliente e **Rejeitada** ou **Sem NF-e**) e cada linha leva a **Processos**. Também não depende do período.
- **Esteira dos processos** — quantos processos ativos chegaram a cada etapa: Processos ativos, NF-e autorizada, Em MIC, Em CRT, Com fatura e Chaveados. É onde o gargalo aparece. Não depende do período.
- **Exportado por mês** — gráfico dos últimos 12 meses até o fim do período, em R$ das NF-e autorizadas, com uma linha do mesmo mês do ano anterior (quando existe histórico no sistema).
- **Para quem exportamos** — participação de cada importador no exportado do período. Se um único importador passa de metade, o cartão avisa do risco de dependência.
- **De quem compramos** — as notas de entrada do período por fornecedor, e quanto de cada compra já foi exportado.
- **Qualidade da emissão** — as rejeições da SEFAZ no período (código, motivo e quantas vezes). Sem rejeição, mostra **Nenhuma rejeição no período.** Se houve venda no mercado interno no período, o cartão destaca o valor.

### Avisos do dia (coluna da direita)
O trilho **Avisos do dia** lê os números do painel e os transforma em frases, sem palpite — é uma leitura fixa, **não é a IRIS**. Cada aviso tem um selo com o tipo (por exemplo **Prazo · vencido**, **Prazo · até 30 dias**, **Processos travados**, **SEFAZ · rejeições**, **Dependência**, **Mercado interno**) e, quando cabe, um link que leva à tela certa. Quando não há nada urgente, o aviso diz isso. O rodapé do trilho mostra a hora da leitura, feita ao abrir a tela e ao trocar o período.

O primeiro aviso, **Certificação OEA · novo**, é informativo e vale para qualquer empresa. Clique em **Saiba mais e prazos ›** para abrir uma janela explicando o que é o OEA (Operador Econômico Autorizado), a modalidade mais enxuta para comercial exportadora, o que a empresa precisa ter em dia e os prazos. Na janela:
- **Entendi** fecha.
- **Não mostrar por 14 dias** esconde o aviso.
- O **✕** no próprio aviso também o esconde por 14 dias.
O aviso volta depois desse prazo.

### Painel clássico
O botão **Painel clássico** (ao lado dos períodos) troca para o painel anterior. Nele, o botão **Ver painel BI (novo)**, no canto superior direito, volta ao Painel BI. O sistema lembra a sua escolha neste navegador.

## Como navegar pelo menu lateral
O menu fica **na lateral esquerda** e acompanha você em todas as telas.

- **Recolhido (padrão):** é um trilho estreito (64 px) só com os ícones. Ao **passar o mouse**, ele se abre por cima do conteúdo. Ao tirar o mouse, volta ao trilho.
- **Fixo:** abra o menu e **desmarque** a caixa **Auto-ocultar menu lateral** (no rodapé do menu). Ele passa a ficar sempre aberto. Para voltar ao trilho, marque a caixa de novo. O sistema lembra a escolha neste navegador.
- **Hub:** o primeiro item leva de volta ao Painel BI. O logotipo no alto do menu também.
- **Grupos:** clique no nome do grupo para abrir a lista de módulos; o número ao lado do nome diz quantos itens ele tem. O grupo da tela em que você está abre sozinho.
- **Buscar módulo…:** com o menu aberto, digite no campo de busca (não precisa de acento nem de maiúscula) e o menu mostra só os módulos que casam.
- **Instalar:** se o navegador permitir, aparece o botão **Instalar** no rodapé do menu, para instalar o AduanExp no computador. Se não aparecer, é porque o navegador não oferece ou o sistema já está instalado.
- **Usuário e sair:** o rodapé mostra a **Empresa**, o seu nome e o CNPJ. O ícone de **Sair** (porta com seta) encerra a sessão e volta ao login.

`[print: menu lateral aberto]`

### O que existe em cada grupo

| Grupo | Itens |
|---|---|
| **Cadastros** | Fornecedores, Clientes, Clientes Locais, Produtos, Transportadoras, Motoristas, Veículos, Usuários |
| **Exportação** | Processos, NF-e Compra, Mapa de Entradas, Devolução, MIC, CRT, Factura Proforma, Fatura Agregada, Chaveamento, Auditoria Trib., DU-E |
| **Fiscal** | NF-e Exportação, Envio ao Contador, MDF-e |
| **Financeiro** | Painel, Contas a Pagar, Plano de Contas, Centro de Custo, Livro Caixa |
| **Relatórios** | Notas de Entrada, Notas Exportadas, Produtos Exportados, Histórico do Produto, Transportes Executados |
| **Utilitários** | E-mails, Configurações |

Cada um desses módulos tem o seu capítulo neste manual (veja o [índice](README.md)).

⚠️ **Atenção:** MIC, CRT, Fatura Agregada, Chaveamento e DU-E ficam em **Exportação**, não em Fiscal. Já o **MDF-e** fica em **Fiscal**, junto da NF-e.

## A IRIS (e o atalho Ctrl K)
Na parte de baixo do menu há o cartão da **IRIS**, com o selo **em breve** e o texto **Ctrl K abre a IRIS**. Clicar no cartão, ou apertar **Ctrl K** (no Mac, ⌘K) em qualquer tela, abre a janela da IRIS; apertar de novo, ou **Esc**, fecha.

⚠️ **Atenção — com franqueza:** a IRIS **ainda não responde**. A janela abre, mas o campo de texto vem **desabilitado** ("A IRIS ainda não está conectada…") e o aviso diz **Motor desconectado**. O atalho não funciona enquanto você está digitando dentro de um campo de texto — ele só fecha a IRIS se ela já estiver aberta.

## A barra de status (rodapé)
Uma barra fixa no rodapé da janela mostra, da esquerda para a direita:
- **CNPJ · empresa** — o CNPJ e o nome da empresa em que você entrou.
- **Estação** — o sistema do seu computador (Windows, macOS, Android, Linux ou Web).
- **Banco** — mostra **Cloud**.
- **Sobre** — abre a janela com informações da SoftHam, que desenvolve o sistema.
- A **data** por extenso e a **hora** (o relógio anda a cada segundo).
- **Tema** — alterna entre o visual claro e o escuro.
- **Atualizar versão** — **recarrega a página limpando o cache**. Use quando o sistema parecer desatualizado depois de uma correção ou de uma novidade que você ainda não vê.

## Convenções que valem em todo o manual
- **A janela do navegador não rola.** Quem rola é cada área interna (listas, painéis); o menu e a barra de status ficam parados.
- **Listas (grids):** em quase toda lista, clique no título da coluna para **ordenar** (clicar de novo inverte) e arraste a borda entre os títulos para **ajustar a largura**. Os ícones à direita de cada linha são as ações daquela linha.
- **Homologação × produção:** em homologação, a NF-e vai ao ambiente de teste da SEFAZ e não tem valor fiscal; em produção, a nota é real. Confira em qual ambiente a sua empresa está antes de transmitir (ver [NF-e 7501](05-nfe-7501.md)).

---

**Nível de evidência: `E2`** — escrito a partir do código-fonte (`LoginPage.tsx`, `HubBIPage.tsx`, `PainelAvisos.tsx`, `AvisoOea.tsx`, `BarraLateral.tsx`, `Sidebar.tsx`, `StatusBar.tsx`, `IrisModal.tsx`, `useIris.ts`), ainda não conferido ao vivo na tela.

➡️ Próximo: [Cadastros](02-cadastros.md)
