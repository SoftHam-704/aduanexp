# WAR-GAME — Padrão visual do SoftHam Frotas 360 no AduanExp inteiro — war-game-v1

> Metade 1 (só planejamento), formato COMPLETO, 11/12/2026. **Nada foi executado.** Nenhum arquivo fora
> desta pasta foi alterado, nenhum pacote instalado, nenhum build, nenhum acesso ao banco.
>
> O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para.
> Cada fase traz a linha **"D-* exigidos"**: sem esses D-* aprovados no `ledger.md`, a fase não começa.
>
> **Não execute ainda. Primeiro simule como este projeto pode falhar.**

Referências fixadas (o Frotas 360 continua mudando; o plano vale para ESTA foto):
- Frotas 360: `S:\18-Sistemas\01-SoftHam Frotas 360`, HEAD `8f4c94d` (11/12/2026); `apps/web/src/components/ControlTower.tsx` último commit `96949e7` (09/12/2026).
- AduanExp: branch `tenant-aquidaban`, HEAD `41415c7` (08/12/2026).

---

## 0. Resumo executivo

**Pedido do dono.** Levar ao AduanExp inteiro o padrão visual do Frotas 360, "inclusive o painel, a fonte adotada, as
cores". Recados posteriores: "o do Frotas 360 ficou magnífico, uma obra-prima" e "a aba de transportadoras, que é a
que nos interessa, ficou muito elegante, principalmente o painel inicial".

**Os 5 achados que mudam o plano**

1. **As cores já são quase as mesmas.** O Frotas e a identidade nova do AduanExp (`identidade.css`) nasceram da mesma
   imagem de referência: cartão `#0C1114` × `#0c1214`, petróleo `#033744` × `#033745`, ciano `#047C94` × `#017d97`,
   âmbar idêntico (`#F59E0B` × `#f59e0a`). Trocar cor e fonte NÃO entrega o "obra-prima". O efeito vem da
   **composição**: fundo obsidiana quase preto com brilhos de petróleo, grade de pontos, superfícies de vidro,
   "bento" assimétrico com um número gigante em fonte de dados, mostrador em arco, curva suave, painel mestre-detalhe,
   entrada em cascata e brilho no passar do mouse (mapa completo na seção 6).
2. **"O painel" que o dono elogiou é a Torre de Controle 360°** (`apps/web/src/components/ControlTower.tsx`), tela
   inicial do perfil `FROTA` (transportadora) — confirmado em `apps/web/src/App.tsx:168-177`
   (`resolveHomeViewFromState`: `GARAGEM_RENAVE` → Painel da Garagem; qualquer outro → `control-tower`). A versão do
   protótipo (`design-system/src/components/ControlTower.tsx`) tem o mesmo leiaute; a diferença é que a do app lê a
   API real em vez dos dados de exemplo. No AduanExp, o equivalente é o **Painel BI** (`HubBIPage.tsx`, já na
   identidade nova, sem formulário impresso, endpoints prontos). **Por isso a primeira amostra é o painel.**
3. **O Frotas quebra três regras da casa, e o porte precisa corrigir isso, não copiar:**
   - **Letra pequena.** A Torre usa `text-[11px]` 30 vezes e `text-[10px]` 8 vezes; a casa tem piso de 12px.
   - **Rolagem.** A página rola na janela: `min-h-screen` + `<main>` sem `overflow`, em `App.tsx:943,1058`. No
     AduanExp, só regiões internas rolam.
   - **Movimento e fontes.** Coisas se mexem sozinhas: órbita em loop infinito em `PetrolAtmosphere.tsx`, holofote
     seguindo o cursor, relógio correndo. E as fontes vêm de fora em tempo de execução: Satoshi da Fontshare,
     JetBrains e Plus Jakarta do Google (`apps/web/index.html`).
4. **O próprio AduanExp ainda busca fonte no Google em tempo de execução:** `frontend/index.html` (IBM Plex Sans e
   Mono, Sora, Syne, JetBrains, Inter) e `DS/tokens/fonts.css` (`@import` do Google). Há 32 usos de "IBM Plex" em 26
   arquivos (grade padrão, `CrudPage`, barra de status) que dependem disso. Isso fere a restrição "fontes hospedadas
   no pacote" e precisa de fase própria.
5. **Placas.**
   - **Cadastro.** O cadastro tem UF e não tem país (`db/cadastros/veiculos_schema.sql:10-11`); o `GET /mic` não
     devolve placa (`mic.controller.ts:19-31`).
   - **Os 696 da cosmos.** Os "696 fora do formato" têm explicação provável no código:
     `mdfe-import.controller.ts:9` registra que "a Cosmos tem 733 de 737 placas COM hífen". A contagem de 11/12
     provavelmente não tirou o hífen antes de classificar. Ainda é hipótese, a confirmar com SELECT normalizado
     (B-02).
   - **Três desenhos no Frotas.** O Frotas tem três desenhos de placa divergentes: `crud/MercosulPlate.tsx`,
     `ui/Primitives.tsx:112` e `garage/GarageUiPrimitives.tsx:29`. Os três têm "BRASIL" fixo e uma "bandeira" que é
     um retângulo verde (`w-1.5 h-1 bg-[#10B981]`). **Não portar nenhum dos três.**

**Também pesa no plano**

- **Telas já aprovadas.** Várias telas já foram aprovadas pelo dono nesta identidade: DU-E, Processos, Painel BI e
  Financeiro ("ficou perfeito"). Mudar a pele delas exige "perguntar antes" (D-08).
- **Mesma família de casca.** Barra lateral, abas e barra de status do Frotas descendem do RepOne, como as do
  AduanExp (`RepOneSidebar.tsx`, `RepOneStatusBar.tsx`, `WorkspaceTabsBar.tsx`). A casca muda pouco.
- **Base técnica diferente.** O Frotas é Tailwind 4 + `motion` + `lucide-react`; o AduanExp não tem nenhum dos três.
  A recomendação é portar o efeito em CSS puro, dentro de `identidade.css`, sem instalar nada (D-09).

**Recomendação.** Fases curtas, uma amostra aprovada antes de cada mudança grande:
1. Linha de base e travas (capturas e gabaritos dos impressos).
2. **Amostra HTML do painel.**
3. Fundação de tokens e efeitos.
4. Painel no app, com chave de volta.
5. Grade padrão + placa + lista do MIC (amostra de 11/12 já aprovada).
6. Cadastros, incluindo caminhões.
7. Lotes de telas.
8. Remover as fontes do Google.
9. Limpeza.

**Formulários impressos não mudam em nenhuma fase.**

---

## 1. Contexto (verificado no código)

**AduanExp.** ERP de exportação multi-tenant. Tenants reais em produção: `colorado`, `cosmos` e `aquidaban`.
`softhamdev` é descartável, `demoexport` é demo (manter como está).

Frontend: React 19 + Vite 5 + TS, estilos inline com tokens. Dependências de estilo: só `@fontsource-variable/inter`
e `@fontsource-variable/jetbrains-mono` (`frontend/package.json`). Não há Tailwind, `motion` nem `lucide`.

**Duas camadas de tema convivem**
- **DS antigo, navy** (`DS/tokens/*.css`, importado em `main.tsx` via alias `@ds`):
  - tokens `--ae-*` em `:root` e `[data-theme="light"]`;
  - fonte IBM Plex vinda do Google;
  - esmeralda `#19B682`, azul `#107DC2`.
- **Identidade nova** (`frontend/src/shared/styles/identidade.css`, 318 linhas):
  - tudo sob `.id-raiz`, sem nada em `:root`;
  - paleta `--id-*`, que **redefine os `--ae-*`** dentro dela (componentes compartilhados herdam);
  - Satoshi auto-hospedada como `"AE Titulo"` (`public/fonts/satoshi/Satoshi-Variable.woff2` + licença ITF FFL),
    Inter e JetBrains Mono via fontsource;
  - superfícies por significado: `id-sup-papel`, `id-sup-marca`, `id-sup-meiotom`;
  - só escura (`color-scheme: dark`).

**Tema claro.**
- O botão de tema existe: `shared/lib/acoes-app.ts:3-6`, acionado pela `StatusBar.tsx`. Ele alterna
  `html[data-theme]`.
- Só afeta as telas que NÃO estão em `.id-raiz`. As telas da identidade nova ignoram o tema claro.
- O painel clássico (`HubPage.tsx:70`) lê o tema para as cores do mapa.

**Casca**
- Barra lateral (`BarraLateral.tsx` + `sidebar/Sidebar.tsx` + `sidebar.css`) já na identidade.
- Abas PageControl (`layout/abas/Abas.tsx`): só a faixa das abas fica em `.id-raiz` (`display: contents`).
- Cada tela é um `.tela` com `overflow-y: auto` (`abas.css`), ou seja, rolagem INTERNA.
- Atalhos (`layout/atalhos/`) dependem de atributos `data-atalho="novo|salvar|fechar|busca"` nos botões.
- A "não salvo" depende de `onInputCapture` na `.tela`.

**Grades**
- `shared/components/DataGrid.tsx` (178 linhas): ordena, redimensiona, ações fixas à direita e totais (`footer`).
  Tem pontos de troca por variável (`--ae-grid-tech`, `--ae-grid-th-*`).
- `shared/crud/CrudPage.tsx` (461 linhas) tem **grade própria**, não usa o `DataGrid`, e serve os 9 cadastros.
  Usa `confirm()` nativo para excluir (`:134`), cabeçalho navy `#06243C` (`:300`), botão mostarda `#FFD200` (`:310`),
  gradiente esmeralda→azul (`:180`) e `'IBM Plex Mono'` (`:7`).

**Impressos.** Todos abrem em janela própria (`window.open('')` + `innerHTML` + CSS próprio) e/ou viram PDF por
`shared/lib/dom-pdf.ts`, que **lê a fonte calculada da folha** (`fonteDe`, `dom-pdf.ts:41-52`). Consequência: se uma
folha não declarar a própria fonte, uma mudança de fonte no corpo do app muda o PDF.
- **Declaram `Arial` explícito:** Fatura (2 folhas), CRT, `RelatorioContasModal` e `DocsProcessoModal`.
- **Não verificado:** MIC/DTA, Enlastre, DANFE, DANFE de devolução, Proforma, Relatórios, MDF-e, Carta/Memorando/
  Espelho (dentro de `ProcessosHubPage`) (B-05).

**Frotas 360**
- **Protótipo** (`design-system/`, Google AI Studio): Tailwind 4, `motion`, `lucide-react`, `@google/genai`.
- **App** (`apps/web/`): mesma base, sobre os pacotes do monorepo.
- **Tokens:** `design-system/src/design-system/tokens.ts`; CSS em `design-system/src/index.css` e
  `apps/web/src/index.css` (535 linhas, divergiu).
- **Claro e escuro:** escuro é o padrão (`<html class="dark">`).
- **Fonte:** Satoshi 500/700 no corpo todo (`html { font-family: 'Satoshi', 'Plus Jakarta Sans', … }`) e JetBrains Mono
  nos dados (`.font-data`).

**Amostra aprovada em 11/12** (`docs/amostras/mic-amostra.html`, 473 linhas, fontes embutidas em base64)
- Lista do MIC em `.id-raiz` com foto no cabeçalho sob véu petróleo.
- Coluna "Veículo" com placa(s) empilhada(s) em tamanho `p` (78px).
- Coluna "Ações" de 250px, fixa à direita, com botões quadrados de 32px. Na exclusão: "Excluir este MIC? Sim / Não"
  na própria linha.
- Rodapé de totais ("6 MICs · 13 notas · R$ …") e botão primário branco (`id-btn--acao`).
- Legenda "Modelos de placa": BR/PY × Mercosul/antiga.
- Formulário em seções numeradas, com trilho "A carga deste caminhão" à direita.
- Na placa, a faixa troca a UF por um `<span>` vazio. A "bandeira" é feita com gradiente CSS.
- A regra de placa antiga da amostra (`length === 6`) **não** serve para produção (ver D-10/D-11).

## 2. Objetivo

O AduanExp inteiro com o efeito visual da Torre de Controle do Frotas 360 (painel, cabeçalhos com atmosfera,
superfícies, hierarquia tipográfica, movimento contido, componentes de grade e placa), com estas garantias:
- nenhum formulário impresso muda de aparência;
- nenhuma regra da casa é quebrada (piso de 12px, sem rolagem de janela, todo grid ordena e redimensiona, só avisos,
  fontes no pacote);
- abas e atalhos de 04/12 continuam funcionando;
- cada passo é reversível.

## 3. Público

- **Quem aprova:** o dono (Hamilton) e o João (operação; aprovou a amostra do MIC).
- **Quem usa:** os operadores dos tenants reais (Colorado, Cosmos, Aquidaban), inclusive em PC modesto (memória:
  operador da Cosmos).
- **Quem faz:** o executor barato frio, fase a fase, e o `revisor` nas fases que tocam impresso ou servidor.

## 4. Stack (o que NÃO muda)

- React 19 + Vite 5 + TS, estilos inline + `identidade.css`, axios, zustand e react-router 7.
- **Não instalar Tailwind, `motion` nem `lucide-react`** (D-09). Efeitos em CSS (transições, `@keyframes` de
  entrada única). Gráficos em SVG à mão, como o `GraficoMensal` do `HubBIPage` já faz.
- Backend Node/Express/pg cru. A única mudança prevista é de LEITURA (placas no `GET /mic`, Fase 4). Sem DDL, salvo
  se D-10 = (b), e aí via `dba`, `softhamdev` primeiro.

## 5. Restrições

**O que não muda nem quebra**
- **Impressos intocáveis:** MIC/DTA, Enlastre, CRT, DANFE, DANFE de devolução, Fatura/Pack List/Remision, Proforma,
  Carta/Memorando/Espelho/NCM, Relatórios, Relatório de contas, DAMDFE.
- **Sem rolagem de janela:** só regiões internas rolam.
- **Grades:** todo grid ordena e redimensiona.
- **Componentes:** nunca definir componente dentro do render.

**Como trabalhar**
- Não remover nem redesenhar o que o dono gosta sem perguntar.
- Passos pequenos, amostra antes de mudança grande.
- Commit, push e deploy só com OK. Antes de publicar, a regra combinada: conferir se houve NF-e mexida nos últimos 5
  min; se houve, parar e perguntar.

**Regras da casa**
- DU-E, MIC e CRT só alertam, nunca travam.
- Fontes no próprio pacote; o arquivo da Satoshi não pode ser alterado.
- Dados nas amostras: fictícios (sem nome de tenant, sem MIC/DU-E/NF-e real, sem peso ou valor real).

**Banco e acesso**
- Banco: só leitura (SELECT em transação READ ONLY, sem imprimir dados pessoais) e via `dba`.
- Não abrir `.env` nem arquivos de segredo, em nenhum dos dois projetos.

---

## 6. O que faz o Frotas 360 parecer "obra-prima" — dissecação, origem e custo de porte

Custo: **P** = até meio dia, **M** = 1–2 dias, **G** = 3+ dias (estimativa de executor + revisão; não é promessa).

| # | Ingrediente do efeito | Onde está no Frotas | O que é, de fato | Porte no AduanExp | Custo |
|---|---|---|---|---|---|
| E1 | **Canvas obsidiana com brilhos** | `index.css` `.softham-ambient-canvas` (`.dark`: fundo `#010101` + 3 `radial-gradient` petróleo/ciano, `background-attachment: fixed`) | Fundo quase preto com 2–3 "nuvens" de petróleo nos cantos; dá profundidade sem desenho | Nova classe `id-atmosfera` em `identidade.css`, aplicada à `.tela`. Sem `fixed` (a `.tela` rola por dentro). Fundo `#010101` ou o abismo atual (D-03) | P |
| E2 | **Grade de pontos** | `.softham-dot-matrix` (pontos de 1px a 11% a cada 18px) | Textura técnica discreta | O AduanExp já tem `.id-pontos` e `.id-meiatinta`; criar a variante "pontos no cartão inteiro" a 11% | P |
| E3 | **Vidro** | `.glass-surface` (`.dark`: degradê `rgba(16,24,29,.82)→rgba(12,17,20,.76)` + `backdrop-filter: blur(20px) saturate(145%)` + borda `rgba(156,185,193,.18)` + brilho interno de 1px) | Cartão translúcido sobre o canvas com brilhos | `id-vidro`. Risco de desempenho em PC modesto (R-10): versão sem `blur` quando o fundo é liso, já que o efeito vem do brilho interno + borda | M |
| E4 | **Linha de brilho no topo do cartão** | `.glass-kpi-sheen::before` (fio ciano de 1px, opacidade .45 → .95 no hover) | Detalhe de acabamento que "acende" ao passar o mouse | `id-brilho` (CSS puro) | P |
| E5 | **Bento assimétrico acima da dobra** | `ControlTower.tsx:567-839`, grade 12 colunas: cartão-âncora 7/12 + tríade 5/12 | Uma coisa grande e importante + três menores; o olho sabe por onde começar | Leiaute do novo painel (seção 7), em CSS grid; conferir a 1203×729 | M |
| E6 | **Número gigante em fonte de dados** | `:608` `font-data text-[40px] font-bold tracking-[-0.03em]` + delta verde ao lado | O valor É o título | `id-numero-heroi`: JetBrains Mono 40px tabular + delta | P |
| E7 | **Barra de composição honesta** | `:621-656` (2 segmentos animados de 0→100%, legenda com valores) | Mostra de que é feito o número | Barra de faixas de prazo (mesma base de valor; ver 7.B) | P |
| E8 | **Curva suave interativa** | `DashboardVisuals.tsx:188` `ExecutiveSplineChart` (SVG + `motion`) | Tendência com dica ao passar o mouse | O AduanExp já tem `GraficoMensal` (SVG). Trocar o traço por curva cúbica e área com degradê; sem `motion` | M |
| E9 | **Mostrador em arco (220°)** | `DashboardVisuals.tsx:8` `CockpitArcGauge` | Um índice 0–100 legível de longe | SVG próprio, com um indicador REAL (D-16) | M |
| E10 | **Mestre-detalhe ("cockpit tático")** | `:841-1185` fila + `TacticalDossierPanel.tsx` | Lista à esquerda, dossiê do item à direita: decide sem trocar de tela | "Ação agora" + dossiê do processo (seção 7.D). Lista e dossiê rolam por dentro | G |
| E11 | **Hierarquia tipográfica curta** | Título da página 28px bold tracking −0.025em; h2 16px; rótulos 12px; dados em mono | Poucos tamanhos, bem separados | Escala da casa com piso de 12px (D-06): 30/28 · 16 · 13 · 12 | P |
| E12 | **Entrada em cascata** | `motion.article initial={{opacity:0,y:10}}` com `delay` .06 / .12… e `ease [0.16,1,0.3,1]` | A tela "monta" em 0,3 s | CSS `@keyframes` de entrada ÚNICA com atraso por bloco e `prefers-reduced-motion`. Atenção: o DS avisa que entrada por opacidade pode "grudar" em 0 (`DS/readme.md`). Usar `animation-fill-mode: both` + teste | P |
| E13 | **Atmosfera petróleo em SVG** | `ui/PetrolAtmosphere.tsx` (variantes `hero`/`card`/`orbit`; elipses tracejadas pulsando em loop de 7 s) + `ReticleMark` | O "desenho" do cartão-âncora | SVG ESTÁTICO (sem loop, D-04), como o `.id-mais`/`.id-fios` atual | M |
| E14 | **Holofote seguindo o cursor** | `:576-597` (`radial-gradient` na posição do mouse) | Efeito "vivo" | **Não portar** por padrão (D-04): é movimento contínuo e custa render | — |
| E15 | **Faixa de período compacta** | `:450-517` (30d/90d/2026 em pílulas mono com sublinhado animado) | Controle global à direita do título | O AduanExp já tem o seletor de período, só muda a pele | P |
| E16 | **Aviso de ação ao vivo** | `:519-563` (faixa de vidro com borda ciano, fechável) | Uma coisa a fazer agora, no topo | O aviso mais grave do `PainelAvisos` vira faixa (dados já existem) | P |
| E17 | **Botões de ação quadrados + confirmação na linha** | `crud/CrudTwoTabShell.tsx:612-700` (32px, `hover:bg-[#047C94]`; "Sim" vermelho + "×") | Ação visível, exclusão sem janela do navegador | Já aprovado na amostra do MIC; vira recurso do `DataGrid` (Fase 4) | M |

**O que NÃO produz o efeito** (e portanto não justifica custo): a paleta em si (já igual, ver seção 9), Tailwind,
`motion`, o `lucide` (o AduanExp já desenha ícones com os mesmos traços em SVG inline) e a paginação da grade do
Frotas.

---

## 7. O painel — a Torre de Controle bloco a bloco → o painel do AduanExp

**"O painel" em cada sistema**
- **Frotas 360:** Torre de Controle 360° (`ControlTower.tsx`, 1.661 linhas no app), casa do perfil FROTA. O "Painel da
  Garagem" (`garage/GaragePanelView.tsx`, `GarageHero.tsx`) é do perfil GARAGEM_RENAVE e fica como referência
  secundária.
- **AduanExp:** rota `/` → `HubRoot` (`HubBIPage.tsx:523`):
  - padrão = **Painel BI** (`PainelBI`/`PainelBIView`, 535 linhas, `.id-raiz`, aprovado em 18/11);
  - chave para o **painel clássico** (`HubPage.tsx`, navy, `localStorage 'aduanexp.hub.classico'`).
  - Há também o **Painel Financeiro** (`FinanceiroHubPage.tsx`), aprovado em 01/12, que **não** é o painel inicial.

**De onde vêm os dados** (nada inventado):
- `GET /processos/dashboard`: `esteira`, `acao_agora` (sem_nfe, rejeitadas, lista), `exportado`, `prazo` (faixas
  vencido / ≤30 / 31–60 / >60, com valor), `kpis`, `recentes`.
- `GET /processos/dashboard-bi?de&ate&cde&cate`, por janela atual e de comparação:
  - `exportado` (valor, notas, importadores, ticket), `comprado`;
  - `lead_time` (média, p90, amostras), `retrabalho` (autorizadas, com_rejeicao);
  - `interno` (valor) e `mensal`.
  - Fora das janelas: `motivos_rejeicao`, `importadores`, fornecedores com % exportado.
- Avisos (`PainelAvisos.tsx`): OEA, CCT, prazo vencido e prazo ≤30 dias.

| Bloco da Torre (Frotas) | Origem | Vira no AduanExp | Dado (existe?) | Observação |
|---|---|---|---|---|
| **A. Faixa de comando**: título 28px + período + empresa · CNPJ · convênio · "N veículos monitorados" + seletor 30d/90d/ano | `ControlTower.tsx:421-517` | Título "Painel" + período (já existe) + empresa · CNPJ (store de auth, já mostrado na StatusBar) + "N processos ativos" | Sim: `esteira.total`, `user.empresa`, `user.cnpj` | O mapa de rotas animado do topo fica ou sai (D-05) |
| **A2. Aviso de ação ao vivo** (faixa fechável) | `:519-563` | O aviso mais grave do trilho (`montarAvisos`): vencido > ≤30 dias > CCT/OEA | Sim | Só aviso, sem bloqueio. Fechar = some na sessão |
| **B. Cartão-âncora**: "Economia Real Auditada" 40px + delta + barra de composição + curva mensal | `:574-665` | **"Exportado no período"** em 40px mono + delta justo (já calculado) + **barra do saldo em estoque por faixa de prazo** + **curva dos 12 meses** | Sim: `bi.atual.exportado.valor`, comparação, `op.prazo.*.valor`, `bi.mensal` | **NÃO** compor "exportado × vendido no interno": `interno` é valorado a CUSTO (`quantidade × nei.valor_unitario`, `processos.controller.ts:2868-2870`) e `exportado` a VALOR DE VENDA (`total_nota`). Misturar bases seria barra desonesta (R-15) |
| **C1. Mostrador "Índice de Saúde da Frota 0–100"** + 3 pilares | `:669-707` | Mostrador **"Emissão sem rejeição"** = 100 − retrabalho%; pilares = % da esteira (NF-e autorizada, em MIC, em CRT, com fatura, chaveados ÷ ativos) | Sim: `retrabalho`, `esteira` | Índice composto "de saúde" **não existe** e não se inventa (D-16) |
| **C2. "Risco NIC Monitorado (R$)"** | `:711-761` | **"Saldo em risco de prazo"** = vencido + até 30 dias (R$) | Sim: `op.prazo` | Superfície PAPEL (risco), regra da casa |
| **C3. "Prazos Críticos 72h"** com seletor de 3 faixas | `:763-836` | **"Prazo do fim específico"** com seletor Vencido / ≤30 / 31–60 que filtra a lista do bloco D | Sim: `op.prazo` | Prazo do fim específico = 90 d primário/semi, 180 manufaturado (memória); mostrar a hipótese como hoje |
| **D. Cockpit mestre-detalhe**: fila 72h + dossiê com relógio regressivo | `:841-1185` + `TacticalDossierPanel.tsx` | **"Ação agora"**: processos travados (sem NF-e / NF-e rejeitada) à esquerda; à direita, dossiê do processo (checklist NF-e → DU-E → MIC → CRT → fatura → chaveamento, dias até o prazo, botão "Abrir processo") | Lista: sim (`acao_agora.lista`). Checklist: existe no back (`processos.controller.ts:~660-690`), mas precisa confirmar se há rota leve para o painel (B-07) | Sem relógio correndo em segundos (D-04); "dias restantes" estático |
| **E1. "Pressão por filial"** (barras clicáveis que filtram a Torre) | `:1187-1266` | **"Para quem exportamos"** (participação; já existe `BarrasParticipacao`) | Sim: `bi.importadores` | Filtro global por clique fica FORA da v1 (custo G) |
| **E2. Rosca "órgão autuador"** | `OrganDonutChart` (`DashboardVisuals.tsx:506`) | Rosca **"Motivos de rejeição da SEFAZ"** no período | Sim: `bi.motivos_rejeicao` | Rosca vazia (sem rejeição) = estado "emissão limpa" em MARCA |
| **F. "Compliance Documental"** (CRLV-e, CNH, procuração A1, com prazos) | `:1277-1415` | **Trilho de avisos** atual (OEA, CCT, prazos) na pele nova | Sim (avisos). Vencimento do certificado A1 / OEA como indicador: **não verificado** (B-08) | Não criar indicador de documento sem fonte |
| **G. Ranking de custo** (motoristas × placas, abas) | `:1418-1661` | Ranking em abas **"De quem compramos"** (com % já exportado) × **"Para quem exportamos"** | Sim: `bi` (fornecedores, importadores) | Ranking por placa/transportadora exigiria consulta nova → fora da v1 (ledger B-09) |

**Por que o painel é a primeira amostra (inventário confirma):**
1. É a primeira tela de todos os usuários.
2. Já está em `.id-raiz`.
3. Não tem formulário impresso.
4. Usa só dois endpoints que já existem.
5. Concentra os ingredientes E1–E16.
6. Tem chave de volta pronta (`localStorage`).

Riscos próprios do painel: é uma tela aprovada em 18/11 (D-08) e tem o mapa animado decidido pelo dono (D-05).

---

## 8. Inventário de TODAS as telas

Legenda: **ID** = já em `.id-raiz` (identidade nova); **NAVY** = tema antigo (DS + cores fixas); **MISTA** = parte
em cada. "Cores fixas" = contagem de `#06243C/#062238/#19B682/#107DC2/#FFD200/#042B4A/#031C33/IBM Plex` no
arquivo, em 11/12. Risco = custo do erro (impresso, fiscal, uso diário, tamanho).

| # | Rota / tela | Arquivo(s) principal(is) | Linhas | Hoje | Cores fixas | Impresso na tela? | Risco | Lote |
|---|---|---|---|---|---|---|---|---|
| 1 | `/` Painel BI | `hub/pages/HubBIPage.tsx` (+ `PainelAvisos` 171, `AvisoOea` 120) | 535 | ID (aprovado 18/11) | 1 | não | Médio | **F1/F3** |
| 1b | `/` Painel clássico (chave) | `hub/pages/HubPage.tsx` | 642 | NAVY | 10 | não | Baixo | F8 (remover? D-15) |
| 2 | Cadastros ×9: fornecedores, clientes, clientes locais, produtos, transportadoras, motoristas, **veículos**, proprietários, usuários | `shared/crud/CrudPage.tsx` + `*Module.ts` (40–110 cada) | 461 | NAVY (foto + mostarda + gradiente esmeralda) | 9 | não | Médio (1 arquivo, 9 telas) | **F5** |
| 3 | `/cadastros/proprietarios/revisao` | `RevisaoProprietariosPage.tsx` | 248 | NAVY | 3 | não | Baixo | F6-A |
| 4 | `/utilitarios/config` | `config/pages/ConfiguracoesPage.tsx` | 860 | NAVY | 4 | não | **Alto** (ACBr, certificado, numeração fiscal) | F6-D |
| 5 | `/financeiro` Painel Financeiro | `FinanceiroHubPage.tsx` + `FinVisual.tsx` | 228 | ID (aprovado "perfeito") | 0 | não | Médio (aprovado) | F6-E (D-08) |
| 6 | Plano de contas · Centro de custo · Contas a pagar (+ Baixa em lote) · Livro caixa | `financeiro/pages/*` | 203/208/501(+210)/218 | ID | 0–2 | Relatório de contas (folha Arial) | Médio (dinheiro) | F6-E |
| 7 | `/exportacao/nfe-compra` | `compras/pages/ComprasPage.tsx` | 280 | NAVY | 5 | não | Médio | F6-B |
| 8 | `/exportacao/processos` | `ProcessosHubPage.tsx` (+ `DanfeModal` 486, `DocsProcessoModal` 161) | 2317 | ID (com 28 cores navy residuais) | 28 | **sim** (Carta/Memorando/NCM/Espelho, DANFE) | **Alto** (coração + impressos dentro) | F6-E (D-08) |
| 9 | `/fiscal/mdfe` | `mdfe/pages/MdfePage.tsx` | 1324 | NAVY | 9 | **sim** (DAMDFE) | **Alto** (fiscal) | F6-D |
| 10 | `/fiscal/nfe` | `fiscal/pages/FiscalNfePage.tsx` | 432 | NAVY | 4 | não | Alto (fiscal) | F6-D |
| 11 | `/fiscal/envio-contador` | `EnvioContadorPage.tsx` | 245 | NAVY | 5 | não | Baixo | F6-B |
| 12 | `/utilitarios/emails` | `email/pages/EmailsPage.tsx` | 132 | NAVY | 4 | não | Baixo | F6-A |
| 13 | `/exportacao/mic` | `mic/pages/MicPage.tsx` | 976 | MISTA (lista NAVY com mostarda; formulário ID) | 4 | **sim** (MIC/DTA, Enlastre, Enlastre em branco) | Alto (impresso + uso diário) | **F4** (amostra aprovada) |
| 14 | `/exportacao/crt` | `crt/pages/CrtPage.tsx` | 626 | MISTA (lista NAVY; formulário ID) | 4 | **sim** (CRT, folha Arial) | Alto | F6-C |
| 15 | `/exportacao/due` | `DuePage.tsx` + `DueWizard.tsx` 1169 + `dueVisual.tsx` | 433 | ID (origem da identidade) | 0 | não | Médio (aprovada) | F6-E (D-08) |
| 16 | `/exportacao/cct` | `cct/pages/CctPage.tsx` | 494 | NAVY | 4 | não | Médio | F6-C |
| 17 | `/exportacao/proforma` | `ProformaPage.tsx` | 564 | NAVY | 3 | **sim** | Alto (impresso) | F6-C |
| 18 | `/exportacao/fatura-agregada` | `FaturaPage.tsx` | 490 | NAVY | 9 | **sim** (Fatura comercial, Pack List, Remision; Arial) | Alto | F6-C |
| 19 | `/exportacao/chaveamento` · `/auditoria-trib` | `ChaveamentoPage.tsx` · `AuditoriaTribPage.tsx` | 265 · 145 | NAVY | 4 · 4 | não | Médio | F6-B |
| 20 | `/exportacao/mapa-entradas` | `MapaEntradasPage.tsx` | 311 | NAVY | 3 | não | Médio | F6-B |
| 21 | `/exportacao/devolucao` | `DevolucaoPage.tsx` (+ `DanfeDevolucaoModal` 163) | 671 | NAVY | 3 | **sim** | Alto (fiscal) | F6-D |
| 22 | `/relatorios`, `/relatorios/:rel` (gerência) | `RelatoriosPage.tsx` | 419 | NAVY | 7 | **sim** | Médio | F6-B (tela) / folha intocada |
| 23 | `/login` | `auth/pages/LoginPage.tsx` | 129 | NAVY (vidro antigo, fora da casca) | 1 | não | Médio (primeira impressão) | F6-A |
| 24 | Casca: barra lateral, abas, ajuda de atalhos | `BarraLateral` 174, `Sidebar` 357, `sidebar.css` 264, `Abas` 133, `abas.css`, `AjudaAtalhos` | — | ID | 0 | não | Médio (abas/atalhos de 04/12) | F2 (só tokens) |
| 25 | Casca: barra de status | `layout/StatusBar.tsx` | 90 | NAVY (`#06243C`, IBM Plex) | 2 | não | Baixo | F6-A |
| 26 | IRIS (modal e botão) | `iris/IrisModal.tsx` 242, `IrisButton.tsx` 129 | — | não verificado | — | não | Baixo | F6-A |
| 27 | Sobre (modal) | `sobre/SobrePage.tsx` 309 + `sobre.css` 866 | — | Próprio (Brutalist Noir, skill `softham-page-sobre`) | 0 | não | Baixo | **Não muda** (só fontes no pacote, F7) |
| 28 | Rotas sem tela ("Módulo em construção") | `App.tsx` `ModulePlaceholder` | — | NAVY (tokens) | 0 | não | Baixo | F6-A |

**Totais (11/12)**
- 33 chamadas `confirm(` em `.tsx`.
- 32 usos de "IBM Plex" em 26 arquivos.
- 32 arquivos citam mostarda/`#FFD200`.
- 25 fotos em `public/cadastros-hero/`.

---

## 9. Mapa de tokens Frotas → AduanExp

Regra: **o AduanExp mantém os nomes `--id-*`** (os componentes e as telas aprovadas dependem deles). O Frotas entra
como VALORES e como tokens novos só onde não há equivalente.

| Frotas (CSS var / hex) | Papel no Frotas | AduanExp hoje | Proposta |
|---|---|---|---|
| `--brand-obsidian-frame` `#010101` | Fundo profundo (escuro) | `--id-abismo` `#041113` | D-03 (a): passar a `#010101` só no canvas `id-atmosfera`; `--id-abismo` continua para o resto até a amostra provar |
| `--brand-obsidian-surface` `#0C1114` | Cartão / barra lateral | `--id-cartao` `#0c1214` | Já equivalente (diferença invisível); manter |
| `--bg-surface-elevated` `#11191E` | Superfície elevada | `--id-cartao-2` `#0f1a1d` | Manter |
| `--bg-surface-hover` `#152128` | Hover | `--ae-hover` `rgba(36,140,163,.06)` / `--id-campo` `#142226` | Manter |
| `--brand-deep-petrol` `#033744` | Primária escura | `--id-petroleo` `#033745` | Igual; manter |
| `--brand-petrol-mid` `#184C59` | Base de degradê | `--id-petroleo-2` `#194955` | Igual; manter |
| `--brand-cyan-teal` `#047C94` | Acento, CTA, foco | `--id-teal-marca` `#017d97` | Manter (contraste do branco já medido ≥ 4,5:1 sobre `#017d97`, `identidade.css:205`) |
| `--brand-luminous-cyan` `#68ACBF` | Hover, brilho de foco, métricas | não há (`--id-teal-vivo` `#248ca3` é outro tom) | **Novo** `--id-ciano-luz: #68ACBF` (fio de brilho E4, foco) |
| `--mist-teal` `#74A7AA` | Topo de degradê, ícone secundário | `--id-nevoa` `#5b969c` | Manter `--id-nevoa`; o degradê "tile" usa `#74A7AA` literal dentro de `id-sup-tile` se aprovado |
| `--mist-slate` `#78959D` | Texto terciário | `--id-texto-3` `#8fa9a9` | Manter (o AduanExp é mais claro = mais legível) |
| `--mist-soft-ice` `#9CB9C1` | Texto secundário; borda a 18% | `--id-texto-2` `#b4c8c8`; `--id-borda` `#2a3a3c` (sólida) | Novo `--id-borda-vidro: rgba(156,185,193,.18)` só para `id-vidro` |
| `--brand-pure-white` `#FDFEFF` | Texto principal | `--id-texto` `#eaf3f3` / `--id-forte` `#fff` | Manter |
| `--status-regular` `#10B981` (escuro) | OK | `--id-ok` `#2ed4be` (teal) | **Manter teal**: no AduanExp, teal = ok/averbada é regra aprovada (`identidade.css:22`); verde do Frotas colidiria com o esmeralda do navy antigo |
| `--status-warning` `#F59E0B` | Atenção | `--id-aviso` `#f59e0a` | Igual |
| `--status-critical` `#EF4444` | Crítico | `--id-risco` `#f93f4e` | Manter |
| `--status-*-bg` / `-border` (12% / 28%) | Fundo e borda do selo | `color-mix(... 12%)` / `40%` em `.id-situ--*` | Manter |
| `--gradient-hero` `135deg #0C1114→#033744→#047C94` | Cartão de destaque | `id-sup-marca` `160deg #033745→#017d97`; `.id-hero` radial | Novo `id-sup-heroi` com o degradê do Frotas para o cartão-âncora (E5); `id-sup-marca` fica |
| `--gradient-tile` `180deg #74A7AA→#184C59` | Superfície atmosférica | não há | Opcional (`id-sup-tile`), só se a amostra usar |
| Satoshi 500/700 (corpo e títulos) | Fonte principal | `"AE Titulo"` (Satoshi variável 300–900) só em títulos; Inter no texto | D-02 |
| JetBrains Mono + `tabular-nums` (`.font-data`) | Números, placas, CNPJ, R$ | `--id-f-tecnica` (JetBrains Mono Variable) em dado técnico; números em Inter tabular | D-02 (a) leva TODOS os números para JetBrains, como o Frotas |
| `rounded-2xl` (16px) cartões; `rounded-xl` 12; `rounded-lg` 8 (botões de ação) | Raios | `--id-raio` 14px; pílula 999 | Manter 14; botão de ação quadrado 9px (já na amostra) |
| `.glass-surface`, `.glass-kpi-sheen`, `.softham-dot-matrix`, `.softham-ambient-canvas` | Efeitos | — | Novos: `id-vidro`, `id-brilho`, `id-pontos-cartao`, `id-atmosfera` |

---

## 10. Adotar × NÃO adotar

**Adotar**

| O quê | De onde | Motivo |
|---|---|---|
| Composição do painel (bento, número-herói, mostrador, curva, mestre-detalhe, ranking em abas) | `ControlTower.tsx`, `DashboardVisuals.tsx`, `TacticalDossierPanel.tsx` | É o que o dono elogiou |
| Canvas obsidiana com brilhos, grade de pontos, vidro, fio de brilho | `index.css` | São o "acabamento" do efeito |
| Hierarquia tipográfica curta e números em JetBrains Mono | `index.css` `.font-data`, Torre | Clareza; dado técnico já é mono no AduanExp |
| Coluna "Ações" com botões quadrados + confirmação na linha | `CrudTwoTabShell.tsx:612-700` | Já aprovado na amostra do MIC; acaba com a janela `confirm()` do navegador |
| Entrada única suave dos blocos | Torre (`motion`) | Sensação de qualidade, sem movimento contínuo |

**NÃO adotar**

| O quê | De onde | Motivo |
|---|---|---|
| Tamanhos 10–11px | Torre (38 ocorrências), `CrudTwoTabShell` | Piso de 12px da casa; operadores e fiscais já reclamaram de letra pequena |
| Rolagem da janela (`min-h-screen`, `main` sem `overflow`) | `apps/web/src/App.tsx:943,1058` | Regra da casa: só regiões internas rolam |
| Fontes da Fontshare e do Google em tempo de execução | `apps/web/index.html`, `design-system/index.html` | Restrição: fontes no pacote (o AduanExp já hospeda a Satoshi oficial) |
| Tailwind 4, `motion`, `lucide-react` | `package.json` do Frotas | Troca de base sem ganho visual; o efeito sai em CSS (D-09) |
| Órbita pulsando em loop, holofote no cursor, relógio regressivo em segundos | `PetrolAtmosphere.tsx`, `ControlTower.tsx:576-597`, `elapsedSeconds` | "Nada se move sozinho" (regra herdada do BI do RepOne); custo em PC modesto; a exceção aprovada é o mapa (D-04/D-05) |
| Os 3 componentes de placa | `crud/MercosulPlate.tsx`, `ui/Primitives.tsx:112`, `garage/GarageUiPrimitives.tsx:29` | Divergentes entre si; "BRASIL" fixo; bandeira falsa; faixa em 5,5–8px |
| Paginação da grade | `CrudTwoTabShell.tsx:232-242` | O AduanExp rola por dentro, com cabeçalho e totais fixos; paginar esconde o total de "rolar e ver" |
| Cadastro em 2 abas (Listagem/Cadastro) | `CrudTwoTabShell` | É mudança de PLANTA, não de pele; os cadastros do AduanExp usam janela de edição com seções e atalhos (D-12) |
| Verde `#10B981` como "ok" | tokens do Frotas | No AduanExp, ok = teal (aprovado); verde reabriria o esmeralda do tema antigo |
| Tema claro do Frotas, agora | `index.css` `:root` | Dobra o custo de verificação de cada tela; D-07 adia |
| Conteúdo do Frotas (NIC, SNE, CRLV-e, RENAVE, WhatsApp) | Torre / Garagem | Domínio de outro produto; só a FORMA é portada |

---

## 11. Caminho crítico

**F0** (linha de base e gabaritos dos impressos) → **F1** (amostra do painel aprovada) → **F2** (fundação de tokens e
efeitos, sem mudar tela nenhuma) → **F3** (painel no app, com chave de volta).

Sem F0 não há como provar que impresso não mudou. Sem F1 não há direção aprovada. Depois disso: F4 (grade + placa +
MIC) → F5 (cadastros) → F6 (lotes) → F7 (fontes do Google) → F8 (limpeza).

## 12. Como voltar atrás (vale para todas as fases)

1. **Por commit.** Cada fase é 1 commit (ou uma série curta) no branch de trabalho (B-10). Voltar = `git revert` do
   commit da fase. Nunca `reset` em branch publicado.
2. **Por escopo.** A identidade só vale dentro de `.id-raiz` e das classes novas `id-*`. Uma tela volta ao visual
   anterior tirando a classe do invólucro: uma linha.
3. **Por chave, no painel.** O novo painel entra atrás de uma chave em `localStorage`, no mesmo padrão do
   `aduanexp.hub.classico` (`HubBIPage.tsx:524`): o Painel BI atual continua acessível até o dono aprovar o novo em
   uso real.
4. **Por publicação.** O procedimento de voltar ao build anterior no servidor NÃO está documentado neste plano (o
   ecossistema do PM2 "diverge", memória de 06/12) → B-11. Até ser respondido, rollback = publicar de novo o commit
   anterior pelo procedimento normal, com OK.
5. **Banco.** O plano não escreve no banco. Se D-10 = (b), o DDL é do `dba`, idempotente, com DOWN escrito, testado
   em `softhamdev` primeiro.

---

## 13. Fases

> Orçamento: tokens = teto do executor na fase; chamadas = chamadas de ferramenta; tempo = relógio; tentativas =
> quantas vezes a mesma correção pode ser refeita. **Estourou qualquer um: aborta e volta ao humano.**
> Toda fase termina com: relatório em `outputs/fases/F<n>.md` · `ledger.md` atualizado · `README.md` atualizado ·
> PARADA.

### Fase 0 — Linha de base, gabaritos dos impressos e verificações sem mudança
- **D-\* exigidos:** nenhum (fase só de leitura e captura). B-05, B-02 e B-04 são respondidos aqui.
- **Objetivo:** congelar "como está hoje" para provar depois que nada indevido mudou.
- **O que será feito:**
  1. **Capturas das telas.** Subir o app LOCAL apontado para `softhamdev`/`demoexport` (nunca tenant real) e capturar
     as 28 telas do inventário a **1203×729 CSS** (tela do dono, zoom 110%), mais 1366×768. Salvar em
     `outputs/fases/F0/capturas/`.
  2. **Impressos.** Gerar a prévia de impressão de cada um (MIC/DTA, Enlastre, Enlastre em branco, CRT, DANFE, DANFE
     de devolução, Fatura, Pack List, Remision, Proforma, Carta, Memorando, NCM, Espelho, Relatórios, Relatório de
     contas, DAMDFE). Guardar o HTML da folha (o `innerHTML` que vai para a janela) e o PDF do `dom-pdf`. São os
     **gabaritos**.
  3. **Fontes das folhas.** Para cada folha, registrar se declara `font-family` e `color` explícitos na raiz (B-05).
  4. **Placas.** Pedir ao `dba` um SELECT em transação READ ONLY, por tenant, que conta veículos por formato da placa
     NORMALIZADA (`upper(regexp_replace(placa,'[^A-Za-z0-9]','','g'))`) × UF. Sem imprimir placas, nomes nem
     documentos (B-02, B-04).
  5. **Telas sem dado.** Listar as telas sem `.id-raiz` que leem `data-theme` (tema claro).
- **O que NÃO será feito:** nenhuma alteração em `frontend/`, `backend/`, `DS/` ou `db/`; nenhum acesso a tenant
  real pela interface.
- **Suposição otimista:** todas as folhas declaram fonte própria; as 696 placas são hífen.
- **Suposição pessimista:** alguma folha herda a fonte do corpo (o PDF mudaria com D-02); há placas de outros
  países ou lixo de importação.
- **Ação:** subir o app, navegar, capturar, salvar HTML/PDF, pedir o SELECT ao `dba`.
- **Reação:**
  - o app local não sobe ou não há dados de exemplo para gerar todos os impressos;
  - o `dba` não tem como rodar READ ONLY.
- **Contra-ação:**
  - Impresso sem dado em `demoexport`: registrar como "gabarito faltante" no ledger. Não inventar dados em tenant
    real.
  - SELECT impossível: seguir com a hipótese do hífen marcada como hipótese.
- **Modos de falha:** captura em tamanho errado; gabarito gerado com zoom do navegador diferente; vazamento de dado
  real em captura.
- **Como detectar:** conferir `window.innerWidth`/`devicePixelRatio` registrados em cada captura; revisar as capturas
  antes de salvar.
- **Como recuperar:** recapturar; apagar captura com dado real.
- **Critérios de saída:**
  - 28 capturas a 1203×729;
  - um gabarito por impresso possível (lista dos faltantes justificada);
  - tabela "folha → declara fonte? declara cor?";
  - contagem de formatos por tenant (sem dado pessoal);
  - `ledger.md` com B-02, B-04 e B-05 respondidos.
- **Critérios de aborto:** precisar de credencial ou de tenant real para capturar; qualquer escrita no banco pedida;
  orçamento estourado.
- **Orçamento:** tokens 150 mil · chamadas 120 · tempo 3 h · tentativas 2 por captura.
- **Despacho:**
  ```yaml
  o_que: captura de linha de base + gabaritos dos impressos + contagem de placas (via dba)
  pior_passo: gerar todos os impressos com dado fictício sem tocar tenant real
  modelo: sonnet
  esforco: medium
  risco: gabarito incompleto deixa um impresso sem prova de "não mudou"
  ```

### Fase 1 — Amostra HTML do painel (a "Torre de Controle do AduanExp") para aprovação
- **D-\* exigidos:** D-01, D-02, D-03, D-04, D-05, D-06, D-16 (a amostra pode mostrar as variantes A/B de D-02,
  D-03 e D-05 lado a lado, com um seletor na própria página, para o dono e o João escolherem olhando).
- **Objetivo:** o dono e o João aprovarem a direção visual do painel antes de qualquer código no app.
- **O que será feito:** um arquivo `docs/amostras/painel-amostra.html` no mesmo molde da `mic-amostra.html`:
  - autocontido, fontes do PACOTE embutidas em base64 (Satoshi oficial sem alteração, Inter, JetBrains);
  - `.id-raiz` + as classes novas propostas (seção 9);
  - **dados fictícios** (sem nome de tenant, sem número real);
  - blocos A, A2, B, C1–C3, D, E1, E2, F e G da seção 7 (blocos E1 e G podem ficar sem interação na amostra);
  - medida em 1203×729, com o que cabe acima da dobra marcado; rolagem só dentro da área do painel;
  - entrada única suave e brilho no hover; nada em loop (exceto o mapa, se D-05 = a);
  - variantes no seletor: fonte (Satoshi no texto × Inter no texto), fundo (`#010101` × `#041113`), topo (mapa ×
    atmosfera estática).
- **O que NÃO será feito:** nenhuma mudança em `frontend/`; nenhum indicador sem fonte de dados; nenhum tamanho
  abaixo de 12px (exceto o ornamento da placa, se aparecer, conforme D-11).
- **Suposição otimista:** o dono aprova na primeira rodada.
- **Suposição pessimista:**
  - O dono pede "igual ao Frotas", com letra pequena e movimento contínuo.
  - O João acha o painel denso demais em 1203×729.
  - O bento não cabe acima da dobra.
- **Ação:** escrever o HTML, abrir nos dois tamanhos, capturar e enviar ao coordenador.
- **Reação:** pedidos de ajuste conflitantes entre o dono e o João.
- **Contra-ação:**
  - Ajuste conflitante: registrar os dois pedidos no ledger e perguntar ao dono qual prevalece. Não decidir.
  - Pedido de letra < 12px: lembrar a regra e pedir decisão escrita (D-06).
- **Modos de falha:** a amostra vira projeto (loop de ajustes); entra dado real; fonte puxada da internet por engano.
- **Como detectar:**
  - abrir a amostra com a rede desligada: as fontes precisam continuar iguais;
  - buscar no arquivo por `googleapis`, `fontshare` e `http`.
- **Como recuperar:** cada rodada vira `painel-amostra-vN.html`, sem sobrescrever a anterior.
- **Critérios de saída:**
  - aprovação escrita do dono, com as variantes escolhidas, registrada no ledger;
  - leitura do João registrada.
- **Critérios de aborto:** 3 rodadas sem convergir → voltar ao estrategista; pedido que exija dado inexistente →
  ledger.
- **Orçamento:** tokens 200 mil · chamadas 60 · tempo 1 dia útil de trabalho · tentativas 3 rodadas de ajuste.
- **Despacho:**
  ```yaml
  o_que: amostra HTML estática do painel com variantes A/B
  pior_passo: caber em 1203x729 sem letra < 12px e sem inventar indicador
  modelo: opus
  esforco: high
  risco: direção visual errada contamina todas as fases seguintes
  ```

### Fase 2 — Fundação: tokens e efeitos novos em `identidade.css` (sem mudar nenhuma tela)
- **D-\* exigidos:** F1 aprovada; D-02, D-03, D-04, D-09.
- **Objetivo:** criar as peças (classes e tokens) que as fases seguintes usarão, sem que nenhuma tela mude de
  aparência.
- **O que será feito:**
  - Em `frontend/src/shared/styles/identidade.css`, ACRESCENTAR:
    - os tokens `--id-ciano-luz` e `--id-borda-vidro`;
    - as classes `id-atmosfera`, `id-pontos-cartao`, `id-vidro`, `id-brilho`, `id-sup-heroi`, `id-numero-heroi` e
      `id-entra` (entrada única com atraso por `--i`, `prefers-reduced-motion`).
  - Se D-02 = (a): declarar uma segunda `@font-face` (ex.: `"AE Texto"`) apontando para o MESMO arquivo da Satoshi,
    sem alterá-lo, e a variável `--id-f-numero` para a JetBrains. Nada é ligado ao corpo ainda.
- **O que NÃO será feito:**
  - nenhuma regra solta fora de `.id-raiz`;
  - nenhuma mudança no `--ae-*` de `:root`;
  - nenhuma tela passa a usar as classes;
  - nenhum pacote instalado.
- **Suposição otimista:** só adição; diferença visual zero.
- **Suposição pessimista:** uma regra nova colide por especificidade com classe existente (ex.: `.id-raiz .id-pontos`
  já existe) e muda o Painel BI ou a DU-E.
- **Ação:** acrescentar no fim do arquivo, com prefixos novos; rodar `npm run typecheck` e o build local.
- **Reação:** o build passa, mas a captura de alguma tela da F0 difere.
- **Contra-ação:** comparar captura a captura com a F0; diferença em tela não alvo = desfazer a regra culpada.
- **Modos de falha:** nome de classe repetido; `@font-face` com outro `font-family` quebrando o "AE Titulo".
- **Como detectar:** recapturar as 28 telas e comparar com a F0 (diferença de pixels > 0 em tela não alvo = falha).
- **Como recuperar:** reverter o commit da fase.
- **Critérios de saída:** build e typecheck verdes; as 28 capturas idênticas às da F0; `revisor` leu o diff.
- **Critérios de aborto:** qualquer tela muda e a causa não fica clara em 2 tentativas.
- **Orçamento:** tokens 80 mil · chamadas 40 · tempo 3 h · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: acrescentar tokens e classes em identidade.css
  pior_passo: colisão de especificidade com classes existentes
  modelo: sonnet
  esforco: medium
  risco: mudar sem querer uma tela aprovada
  ```

### Fase 3 — Painel novo no app, atrás de chave
- **D-\* exigidos:** F1 aprovada; D-05, D-08, D-15, D-16.
- **Objetivo:** o painel aprovado na amostra rodando no app com os dados reais dos endpoints existentes; o Painel BI
  atual continua a um clique.
- **O que será feito:**
  - Novo componente de painel em `frontend/src/modules/hub/`. As peças visuais vão em arquivo próprio, no escopo do
    módulo, nunca dentro do render.
  - Usa `GET /processos/dashboard` e `GET /processos/dashboard-bi` como hoje.
  - `HubRoot` ganha a chave: "novo painel" × "Painel BI" × "clássico".
  - Rolagem só dentro de `.tela`; lista e dossiê do bloco D rolam por dentro.
- **O que NÃO será feito:**
  - nenhuma mudança no backend;
  - remover o Painel BI ou o clássico;
  - filtro global por clique (E1);
  - publicar sem OK.
- **Suposição otimista:** todos os blocos têm dado; o painel abre em menos de 1 s como hoje.
- **Suposição pessimista:**
  - O dossiê do bloco D precisa de dado que o `dashboard` não devolve (checklist por processo).
  - O PC modesto engasga com vidro + canvas do mapa.
- **Ação:** montar os blocos A→G na ordem da seção 7, um commit por grupo de blocos.
- **Reação:** falta dado para o dossiê (B-07); queda de desempenho.
- **Contra-ação:**
  - Sem dado: o dossiê da v1 mostra só o que a lista já traz (número, motivo, dias) e um botão "Abrir processo".
    A rota nova vira pedido ao humano (ledger).
  - Lentidão: desligar o `backdrop-filter` (`id-vidro` sem blur) e medir de novo.
- **Modos de falha:**
  - componente definido dentro do render;
  - atalho do painel quebrado;
  - entrada por opacidade "grudada" em 0;
  - número em fonte proporcional desalinhado.
- **Como detectar:**
  - captura a 1203×729 comparada com a amostra aprovada;
  - Performance do DevTools: tempo de primeira pintura;
  - teste manual: Alt+1 (painel) e troca de abas.
- **Como recuperar:** a chave volta ao Painel BI; revert do commit.
- **Critérios de saída:**
  - captura do app ≈ amostra aprovada, sem diferença de estrutura;
  - números conferidos contra o Painel BI atual no MESMO período (os valores devem ser idênticos);
  - abas e atalhos funcionando;
  - `revisor` aprovou;
  - **OK do dono para publicar** (publicação é passo separado, com a checagem de movimento de NF-e).
- **Critérios de aborto:**
  - qualquer número diferente do Painel BI no mesmo período;
  - precisar mexer no backend;
  - 2 tentativas sem caber em 1203×729.
- **Orçamento:** tokens 300 mil · chamadas 150 · tempo 2 dias · tentativas 2 por bloco.
- **Despacho:**
  ```yaml
  o_que: implementar o painel aprovado, atrás de chave
  pior_passo: bloco D (mestre-detalhe) com rolagem interna e sem dado extra
  modelo: sonnet
  esforco: high
  risco: primeira tela de todos os usuários; número errado no painel mina a confiança
  ```

### Fase 4 — Grade padrão (Ações + confirmação na linha), componente de placa e lista do MIC
- **D-\* exigidos:** D-10, D-11, D-13. A amostra do MIC de 11/12 já está aprovada.
- **Objetivo:** levar a lista do MIC ao visual aprovado e transformar Ações, confirmação e placa em peças
  reutilizáveis.
- **O que será feito:**
  1. **`DataGrid`.** Ganha (opcional, sem mudar quem não usa):
     - prop `acoes` em botões quadrados de 32px;
     - confirmação de exclusão na linha ("Excluir este X? Sim / Não");
     - realce da linha selecionada (já existe).
  2. **Placa.** Novo componente único `Placa` em `shared/components/`:
     - formatos BR Mercosul, PY Mercosul, BR antiga e PY antiga;
     - classificação pelo valor NORMALIZADO (sem hífen e sem espaço) e país conforme D-10;
     - placa desconhecida → caixa neutra com o texto como está.
  3. **Backend, só leitura.** `listMic` devolve as placas do cavalo/caminhão e do(s) reboque(s) a partir de
     `mic_veiculos` (o retrato gravado no MIC) e a UF do cadastro. O `dba` confere índice e plano.
  4. **`MicPage` (lista).**
     - Entra em `.id-raiz`: foto sob véu petróleo, coluna Veículo, Ações, rodapé de totais, botão primário branco.
     - Saem a mostarda e o navy.
     - Ficam: `data-atalho="novo"`, impressão e Portal.
- **O que NÃO será feito:**
  - mexer no `MicPrintModal` nem em nenhuma folha;
  - mudar o formulário do MIC (já está na identidade);
  - DDL (se D-10 = b, vira fase separada do `dba`).
- **Suposição otimista:** a consulta das placas usa índice existente; a lista abre como hoje.
- **Suposição pessimista:**
  - `mic_veiculos.mic_id` sem índice deixa a lista lenta na cosmos;
  - placas fora dos 4 formatos aparecem;
  - a confirmação na linha conflita com o clique de seleção da linha.
- **Ação:** grade → placa → endpoint → tela, um commit cada.
- **Reação:** o `revisor` aponta subconsulta N+1; o João estranha a placa de um veículo paraguaio sem país.
- **Contra-ação:**
  - Consulta: reescrever com agregação única, revisada pelo `dba`.
  - País: aplicar a regra de D-10 e mostrar a placa neutra quando ambígua (sem travar nada).
- **Modos de falha:**
  - quebrar outros grids que usam `actions`;
  - `stopPropagation` perdido (o clique em ação seleciona e dispara outra coisa);
  - impressão disparada da linha errada.
- **Como detectar:**
  - captura × `mic-amostra.html`;
  - teste manual de ordenar, redimensionar, imprimir, enlastre, portal, editar e excluir/cancelar;
  - comparar os gabaritos de impressão do MIC da F0 (devem ser idênticos).
- **Como recuperar:** revert por commit; o `DataGrid` antigo continua sendo o padrão para quem não passa a prop nova.
- **Critérios de saída:**
  - a lista do MIC igual à amostra aprovada;
  - os 3 gabaritos do MIC idênticos aos da F0;
  - os outros grids sem mudança (capturas da F0);
  - `revisor` + `dba` aprovaram;
  - OK do dono e do João.
- **Critérios de aborto:** qualquer folha do MIC diferente da F0; consulta acima de 300 ms na cosmos em
  `softhamdev`/cópia; 2 tentativas.
- **Orçamento:** tokens 250 mil · chamadas 120 · tempo 2 dias · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: DataGrid com ações/confirmação, componente Placa, placas no GET /mic, lista do MIC
  pior_passo: mexer no DataGrid compartilhado sem alterar as 20+ telas que o usam
  modelo: sonnet
  esforco: high
  risco: grid quebrado em telas fiscais; impressão do MIC alterada
  ```

### Fase 5 — Cadastros (os 9) com o modelo da lista, incluindo caminhões
- **D-\* exigidos:** D-08, D-10, D-11, D-12, D-13.
- **Objetivo:** `CrudPage` na identidade e com o modelo da amostra; na lista de Veículos, coluna com a placa
  desenhada.
- **O que será feito:**
  - `CrudPage` entra em `.id-raiz`, no lugar de:
    - navy `#06243C`, mostarda e gradiente esmeralda;
    - `'IBM Plex Mono'` → `--id-f-tecnica`;
    - `confirm()` → confirmação na linha.
  - Botões de Ação quadrados. A janela de edição continua janela (D-12 = a) e só troca a pele.
  - `VeiculoModule.columns`: a coluna "Placa" renderiza `<Placa>` (dado intocado, só exibição).
- **O que NÃO será feito:**
  - mudar campos, validações, `beforeSave`, máscaras, CNPJ/CEP;
  - mudar o que se grava;
  - normalizar placas no banco.
- **Suposição otimista:** um arquivo muda 9 telas de uma vez, sem efeito colateral.
- **Suposição pessimista:** o editor em seções (wizard) perde contraste nos campos; os cartões de silhueta (tipo de
  veículo) ficam ilegíveis; os atalhos `salvar`/`fechar`/`novo`/`busca` param.
- **Ação:** pele da lista → pele do editor → placa em Veículos; um commit cada.
- **Reação:** o operador estranha o botão que mudou de cor ou de lugar.
- **Contra-ação:** manter a POSIÇÃO de todos os botões; só a pele muda.
- **Modos de falha:** campo de formulário sem borda visível (contraste < 3:1); a confirmação na linha some ao
  recarregar (`useRecarregarAoVoltar`).
- **Como detectar:**
  - capturas das 9 listas e dos 9 editores a 1203×729;
  - teste de atalhos (Ctrl+atalhos da casa);
  - medição de contraste dos campos (`--id-campo-borda` já foi medido ≥ 3:1).
- **Como recuperar:** revert do commit; o `CrudPage` é um arquivo só.
- **Critérios de saída:** 9 telas na identidade; atalhos ok; nenhum `confirm()` restante no `CrudPage`; OK do dono.
- **Critérios de aborto:** precisar mudar um `*Module.ts` além de `columns` de Veículos; 2 tentativas.
- **Orçamento:** tokens 200 mil · chamadas 100 · tempo 1,5 dia · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: CrudPage na identidade + placa na lista de veículos
  pior_passo: o editor em seções sem perder legibilidade nem atalhos
  modelo: sonnet
  esforco: medium
  risco: 9 cadastros mudam juntos; erro aparece em todos
  ```

### Fase 6 — Lotes de telas (A → E), um lote por vez, cada um com captura aprovada
- **D-\* exigidos:** D-08 (lote E), D-13. Cada lote precisa de OK do dono para o lote anterior.
- **Objetivo:** passar as telas restantes para a identidade com os ingredientes aprovados, sem mexer em planta nem
  em impresso.
- **Lotes** (do menor risco ao maior; números do inventário):
  - **A — baixo risco:** Revisão de proprietários (3), E-mails (12), Login (23), Barra de status (25), IRIS (26),
    rotas sem tela (28).
  - **B — exportação sem impresso:** Compras (7), Envio ao contador (11), Chaveamento e Auditoria tributária (19),
    Mapa de entradas (20), Relatórios — só a TELA (22).
  - **C — exportação com impresso:**
    - CRT (14): lista; o formulário já está na identidade.
    - CCT (16).
    - Proforma (17) e Fatura (18): só a TELA; as folhas ficam intocadas.
  - **D — fiscal:** NF-e (10), MDF-e (9), Devolução (21), Configurações (4).
  - **E — telas já aprovadas, só pele** (D-08): Processos (8, incluindo as 28 cores navy residuais), DU-E (15),
    Painel Financeiro + 4 telas do Financeiro (5, 6).
- **O que NÃO será feito:** tocar em qualquer folha de impressão (o `ref={sheet}`/`ref={folha}` e o HTML da
  `window.open`); mudar fluxos; criar bloqueio; mexer no backend.
- **Suposição otimista:** cada lote leva meio dia a 1 dia e passa de primeira.
- **Suposição pessimista:**
  - Telas grandes (MDF-e com 1.324 linhas, Processos com 2.317) têm cores fixas espalhadas.
  - A folha de impressão herda estilo do container ao mudar o invólucro.
- **Ação:** por tela:
  1. envolver em `.id-raiz`;
  2. trocar as cores fixas por tokens;
  3. botões para `id-btn`;
  4. `confirm()` → confirmação na linha (se D-13 = a);
  5. capturar.
- **Reação:** gabarito de impresso diferente da F0.
- **Contra-ação:** parar o lote; isolar a folha (declarar `font-family`/`color` próprios na raiz da folha é
  correção de pele, não de leiaute, e precisa do OK do dono antes, porque toca impresso); senão, reverter.
- **Modos de falha:** atalho perdido; modal sem contraste; tela fiscal com aviso de rejeição ilegível sobre fundo
  novo.
- **Como detectar:**
  - captura antes/depois por tela;
  - comparação dos gabaritos de impresso a cada lote C/D/E;
  - `revisor` nos lotes C, D e E.
- **Como recuperar:** revert por tela (um commit por tela nos lotes C, D e E).
- **Critérios de saída (por lote):**
  - capturas aprovadas pelo dono;
  - gabaritos idênticos à F0;
  - nenhum `#06243C`/`#FFD200`/IBM Plex nas telas do lote;
  - abas e atalhos ok.
- **Critérios de aborto:** qualquer gabarito diferente; mudança de fluxo necessária; 2 tentativas na mesma tela.
- **Orçamento por lote:** A 100 mil/50/0,5 dia · B 150 mil/80/1 dia · C 200 mil/100/1,5 dia · D 250 mil/120/2
  dias · E 250 mil/120/2 dias; tentativas 2 por tela.
- **Despacho:**
  ```yaml
  o_que: migração de pele por lote
  pior_passo: lotes C/D/E — tela com impresso dentro ou fiscal
  modelo: sonnet (A/B) | sonnet + revisor opus (C/D/E)
  esforco: medium (A/B) | high (C/D/E)
  risco: impresso alterado; tela fiscal ilegível
  ```

### Fase 7 — Fontes 100% no pacote (fim do Google em tempo de execução)
- **D-\* exigidos:** D-14.
- **Objetivo:** cumprir a restrição "fontes no próprio pacote" em todo o app.
- **O que será feito:**
  - tirar os 2 `<link>` do Google de `frontend/index.html` e o `@import` de `DS/tokens/fonts.css`;
  - trocar os 32 usos de `'IBM Plex Mono'`/`'IBM Plex Sans'` por `var(--id-f-tecnica)` / `var(--id-f-texto)` (ou
    fallback de sistema);
  - para a página Sobre (Syne, Sora, JetBrains, Inter): hospedar os arquivos no pacote, com licença, SEM mudar a
    aparência (D-14 decide como).
- **O que NÃO será feito:** mudar a aparência da Sobre; tocar nas folhas que usam Arial/Times (fontes do sistema).
- **Suposição otimista:** depois das F4–F6, quase não restam usos de IBM Plex.
- **Suposição pessimista:** alguma folha de impressão usa IBM Plex (a fonte mudaria no PDF).
- **Ação:** buscar `googleapis|gstatic|fontshare|IBM Plex` e trocar um a um.
- **Reação:** o gabarito de alguma folha muda.
- **Contra-ação:** parar e perguntar ao dono (é impresso).
- **Modos de falha:** a Sobre muda de cara; o `dom-pdf` passa a escolher outra fonte (Courier × Helvetica).
- **Como detectar:**
  - abrir o app com a rede para fora bloqueada: nenhuma requisição de fonte externa no painel Network;
  - gabaritos.
- **Como recuperar:** revert.
- **Critérios de saída:** zero requisição externa de fonte; gabaritos idênticos; Sobre idêntica à captura da F0.
- **Critérios de aborto:** precisar instalar pacote sem OK (D-14); gabarito diferente.
- **Orçamento:** tokens 80 mil · chamadas 50 · tempo 0,5 dia · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: remover fontes externas e hospedar as que faltam
  pior_passo: Sobre e folhas que dependam de IBM Plex
  modelo: sonnet
  esforco: medium
  risco: mudar a cara da Sobre ou de um PDF
  ```

### Fase 8 — Limpeza e documentação
- **D-\* exigidos:** D-07, D-15.
- **Objetivo:** não deixar dois sistemas de tema vivos sem necessidade.
- **O que será feito:**
  - atualizar `DS/readme.md` (hoje descreve IBM Plex/esmeralda, desatualizado);
  - remover o painel clássico SE D-15 mandar;
  - decidir o destino do botão de tema conforme D-07;
  - listar as cores fixas residuais (meta: zero fora de folha de impressão);
  - registrar no `README.md` desta pasta.
- **O que NÃO será feito:**
  - apagar os tokens do DS antigo enquanto algum consumidor existir;
  - mexer em vídeos e materiais já aprovados (memória: vídeos prontos ficam como estão).
- **Suposição otimista:** nada mais lê o DS antigo.
- **Suposição pessimista:** o login, a Sobre ou um modal ainda dependem do `--ae-*` de `:root`.
- **Ação:** buscar consumidores, remover só o que tiver zero consumidor.
- **Reação:** tela antiga sem cor.
- **Contra-ação:** revert e manter o token.
- **Modos de falha:** apagar token usado por CSS dinâmico (string em `.tsx`).
- **Como detectar:** busca textual + capturas das 28 telas.
- **Como recuperar:** revert.
- **Critérios de saída:** capturas finais aprovadas; `DS/readme.md` coerente.
- **Critérios de aborto:** qualquer tela muda sem querer.
- **Orçamento:** tokens 80 mil · chamadas 50 · tempo 0,5 dia · tentativas 2.
- **Despacho:**
  ```yaml
  o_que: limpeza de tokens e documentação
  pior_passo: detectar consumidor dinâmico de token antigo
  modelo: haiku (busca) + sonnet (edição)
  esforco: low/medium
  risco: tela antiga perde cor
  ```

---

## 14. Tabela mestra de riscos

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-01 | Folha de impressão muda de fonte/cor ao trocar o invólucro ou a fonte do corpo (`dom-pdf` lê a fonte calculada) | Média | **Alto** (fiscais já reclamaram) | Comparar com os gabaritos da F0 | Revert; declarar fonte própria na folha só com OK | Qualquer diferença | Dono |
| R-02 | Letra abaixo de 12px copiada do Frotas | Alta (se copiar classes) | Alto | Buscar `font-size` < 12 nos diffs | Subir para 12 | Ao achar | Dono (D-06) |
| R-03 | Rolagem de janela reintroduzida (painel alto demais) | Média | Médio | `document.scrollingElement.scrollHeight > innerHeight` a 1203×729 | Rolagem interna na `.tela`/bloco | Ao achar | Executor |
| R-04 | Atalhos de 04/12 quebrados (`data-atalho` perdido em botão refeito) | Média | Alto (uso diário) | Teste de atalhos por tela; buscar `data-atalho` antes/depois | Repor o atributo | Ao achar | Executor |
| R-05 | Abas: tela escondida perde a rolagem ou o "não salvo" | Baixa | Alto | Trocar de aba com formulário digitado | Revert | Ao achar | Executor |
| R-06 | Componente definido dentro do render (perde foco/estado) | Média | Médio | Revisão de código; digitar em campo e ver se perde o foco | Mover para o escopo do módulo | Ao achar | Revisor |
| R-07 | Número do novo painel diferente do Painel BI | Baixa | **Alto** | Conferir lado a lado no mesmo período | Corrigir a leitura (não o backend) | Qualquer diferença | Executor → dono |
| R-08 | Indicador inventado ("índice de saúde") sem fórmula | Média | Alto (confiança) | Cada número da amostra tem origem na seção 7 | Retirar o bloco | Ao achar | Dono (D-16) |
| R-09 | Barra de composição mistura custo (interno) com venda (exportado) | Média | Alto | Conferir as bases na seção 7, bloco B | Usar faixas de prazo (mesma base) | Ao achar | Executor |
| R-10 | Vidro (`backdrop-filter`) + canvas do mapa deixam o PC modesto lento | Média | Médio | DevTools Performance; relato da Cosmos | `id-vidro` sem blur | > 1 s para pintar | Executor |
| R-11 | Entrada por opacidade "gruda" em 0 (aviso do `DS/readme.md`) | Baixa | Médio | Abrir/fechar abas várias vezes; trocar de aba durante a entrada | `animation-fill-mode` + reduced-motion; tirar a entrada | Ao achar | Executor |
| R-12 | Mudança no `DataGrid` altera grids de telas fiscais | Média | Alto | Capturas da F0 de todas as telas com `DataGrid` | Prop nova opcional; revert | Qualquer diferença fora do alvo | Revisor |
| R-13 | Placa classificada errada (hífen, espaço, lixo; país errado) | Alta (cosmos) | Médio (só exibição) | Contagem da F0 por formato normalizado | Caixa neutra para desconhecido | Ao achar formato não previsto | Dono/João (D-10) |
| R-14 | Placa mostrada não é a gravada no MIC (lê o cadastro em vez do retrato `mic_veiculos`) | Média | Alto (documento) | Revisão da consulta | Ler `mic_veiculos` | Ao achar | Revisor + DBA |
| R-15 | Consulta das placas lenta na cosmos (FK sem índice, N+1) | Média | Médio | EXPLAIN pelo `dba` | Índice via `dba` (migration à parte) | > 300 ms | DBA |
| R-16 | Tela aprovada (DU-E/Processos/Financeiro/Painel BI) muda sem o dono pedir | Alta (se D-08 não for respeitado) | Alto (confiança) | Fase E só com D-08 | Revert | Antes de começar | Dono (D-08) |
| R-17 | Fonte da Satoshi alterada (licença proíbe) ou puxada da Fontshare | Baixa | Alto (licença) | Hash do woff2 antes/depois; Network | Restaurar o arquivo oficial | Ao achar | Executor |
| R-18 | Fontes do Google continuam em tempo de execução | Certa hoje | Médio | Network sem internet | F7 | — | Dono (D-14) |
| R-19 | Tema claro some ou quebra sem decisão | Média | Baixo–Médio | Alternar o tema em cada lote | Manter o botão até D-07 | Ao achar | Dono (D-07) |
| R-20 | Publicação em horário de operação com NF-e em curso | Média | Alto | Checar movimento de NF-e nos últimos 5 min | Não publicar; perguntar | Sempre antes de publicar | Dono |
| R-21 | Branch errado (o atual é `tenant-aquidaban`) ou mistura com trabalho de outra frente | Média | Médio | `git status`/`git branch` no início de cada fase | Branch próprio | Ao achar | Dono (B-10) |
| R-22 | Rollback de deploy indefinido (PM2/ecosystem diverge) | Média | Alto | B-11 sem resposta | Republicar o commit anterior pelo procedimento normal | Antes da 1ª publicação | Dono |
| R-23 | Loop de ajustes da amostra (a amostra vira projeto) | Média | Médio (custo) | Contador de rodadas | Parar na 3ª rodada | 3 rodadas | Dono |
| R-24 | Frotas 360 muda depois desta foto e o dono passa a comparar com a versão nova | Média | Médio | Comparar o HEAD do Frotas com `8f4c94d` | Replanejar só o delta | Ao notar | Dono |
| R-25 | Dado real em amostra, captura ou vídeo | Baixa | Alto (sigilo) | Revisão antes de salvar | Apagar e refazer | Ao achar | Executor |
| R-26 | Contraste insuficiente em campo, aviso fiscal ou selo sobre o vidro | Média | Alto | Medir contraste (≥ 4,5:1 texto; ≥ 3:1 componente) | Ajustar token na superfície | Ao achar | Executor |
| R-27 | Confirmação na linha conflita com o clique de seleção ou some ao recarregar | Média | Médio | Teste manual | `stopPropagation`; estado por id | Ao achar | Executor |
| R-28 | Manual, corpus da IRIS e vídeos mostram telas antigas | Certa | Baixo | — | Atualizar o manual depois (vídeos aprovados ficam) | — | Dono (B-12) |
| R-29 | Executor instala Tailwind/`motion` "para copiar mais fácil" | Média | Alto (base) | `package.json` no diff | Revert | Ao achar | Dono (D-09) |
| R-30 | Bloqueio criado por engano (ex.: placa "inválida" impede salvar) | Baixa | Alto | Revisão: nenhuma validação nova | Retirar | Ao achar | Dono (regra: só avisos) |

## 15. Unknown unknowns

- **Known knowns:**
  - Paletas praticamente iguais.
  - A Torre é o painel do perfil FROTA.
  - O AduanExp tem os dados de todos os blocos, menos indicadores de documentos e o checklist leve.
  - As folhas abrem em janela própria; o `dom-pdf` lê a fonte calculada.
  - A cosmos tem placas com hífen (registro de 27/11).
  - O `GET /mic` não devolve placa.
  - O botão de tema só vale fora de `.id-raiz`.
- **Known unknowns** (ledger):
  - se todas as folhas declaram fonte (B-05);
  - a distribuição real dos formatos de placa (B-02/B-04);
  - se a Satoshi tem algarismos tabulares (B-01);
  - o desempenho no PC modesto (B-06);
  - a rota leve para o dossiê (B-07);
  - a fonte de vencimento de certificado/OEA (B-08);
  - o branch e o rollback de deploy (B-10/B-11).
- **Unknown knowns** (o dono sabe e não disse):
  - o que exatamente no "painel da transportadora" encanta: o número gigante? o vidro? o mestre-detalhe? A amostra
    A/B existe para descobrir;
  - se ele quer o tema claro do Frotas;
  - se a placa deve trazer UF/cidade na faixa (como na placa real antiga);
  - se a mostarda ainda tem lugar (decidido em 25/11 que sai das telas novas e fica no logo).
- **Unknown unknowns** (perguntas que talvez ninguém tenha feito):
  - Operador com zoom diferente de 110% ou monitor 1366×768: o bento pode quebrar em 2 colunas.
  - Impressora de cada tenant: o mesmo PDF pode sair diferente se a folha herdar fonte.
  - O vídeo e o manual da IRIS citam cores e posições ("clique no botão amarelo"?): mudar a cor do botão invalida
    instruções do manual.
  - Leitores de tela e daltonismo: o sinal por cor sobre vidro precisa de texto (a regra da casa já exige selo com
    texto).
  - Cache do PWA (`sw.js`) segurando CSS antigo depois da publicação: existe a "recarga forçada", mas o operador
    precisa saber.
  - Fotos de cabeçalho (`cadastros-hero/*.webp`) foram geradas em estilo navy: sob véu petróleo podem ficar "sujas"
    (a amostra do MIC aplicou `saturate(.35)`).

## 16. Diferenças de ferramentas (armadilhas de porte)

- **Tailwind → CSS.** Classes como `text-[11px]`, `rounded-2xl`, `bg-[#047C94]/30` e `dark:` não existem no
  AduanExp. Traduzir para tokens; nunca colar a classe.
- **`motion/react` → CSS.** `initial/animate/transition` com `delay` vira `@keyframes` + `animation-delay:
  calc(var(--i) * 60ms)`. `layoutId` (sublinhado que desliza) vira uma transição de `transform` simples ou some.
- **`lucide-react` → SVG inline.** O AduanExp já usa traços no estilo Lucide (`MicPage` `I.*`, `Svg` da barra
  lateral). Copiar o `d` do ícone, não o pacote.
- **`var()` em atributo SVG não funciona** (`stroke={cor}`) → usar `style={{ stroke }}` (lição do Financeiro,
  memória).
- **`${hex}22` quebra com tokens** → usar `color-mix()` ou o `tintaDe` do `FinVisual`.
- **`background-attachment: fixed`** dentro de região que rola por dentro não se comporta igual. Usar o fundo na
  `.tela`.
- **`backdrop-filter`** precisa de algo atrás para "vidrar". Sobre fundo liso não dá efeito, só custo.
- **Fontes:** a Fontshare entrega Satoshi 500/700 estáticas; o AduanExp tem a VARIÁVEL 300–900 oficial. O peso 700
  do Frotas = `font-weight: 700` na variável (conferir na amostra).

## 17. Critérios globais

- **Saída:**
  - as 28 telas do inventário na identidade aprovada (ou excluídas por decisão);
  - todos os gabaritos de impresso idênticos à F0;
  - zero fonte externa;
  - zero `confirm()` nativo (se D-13 = a);
  - abas e atalhos ok;
  - capturas finais aprovadas pelo dono.
- **Aborto global (volta ao estrategista):**
  - um impresso mudou e não se explica;
  - o dono rejeita a direção depois da F3;
  - surge necessidade de DDL não prevista;
  - duas fases seguidas estouram o orçamento.

## 18. Instruções pro executor (frio, sem contexto anterior)

1. Leia ESTE arquivo inteiro, depois `ledger.md`. Não replaneje.
2. Execute só a fase autorizada no ledger (todos os D-\* dela aprovados).
3. Antes de mexer: `git branch --show-current` e `git status`; confirme o branch combinado (B-10).
4. Nunca altere folha de impressão, `.env`, banco, `package.json`. Nunca publique.
5. Depois de cada mudança: capture a tela a 1203×729 e compare com a F0. Se tocou em tela com impresso, compare os
   gabaritos.
6. Travou? Consulte a tabela de riscos (seção 14) e o ledger ANTES de improvisar.
7. No fim: relatório em `outputs/fases/F<n>.md`, ledger e README atualizados, e PARE.

## 19. Comandos

- **Iniciar:** "Leia o `docs/war-game/design-system-frotas/WAR-GAME.md` completo. Não replaneje. Execute somente a
  Fase 0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao
  final e entregue relatório curto."
- **Próxima fase:** "Execute somente a próxima fase aprovada no ledger. Não pule critérios de saída. Não altere
  decisões sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte WAR-GAME.md, tabela de riscos e ledger.md. Explique qual risco
  ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar / abortar / voltar ao
  estrategista."
- **Auditoria (revisor):** "Audite o plano atual. Não reescreva tudo. Procure riscos faltantes, fases fracas,
  critérios ruins e pontos de loop. Atenção especial a impressos, DataGrid compartilhado e números do painel.
  Proponha ajustes pontuais."
- **Rollback de fase:** "Reverta somente o(s) commit(s) da Fase N com `git revert`, recapture as telas afetadas,
  compare com a F0 e registre no ledger. Não publique."

## 20. Próxima ação recomendada (HUMANA, antes de executar)

1. O dono lê as decisões D-01 a D-16 no `ledger.md` (linguagem simples, cada uma com recomendação) e aprova por
   escrito. O mínimo para começar a F0 é nenhuma; para a F1 são D-01, D-02, D-03, D-04, D-05, D-06 e D-16.
2. Responder B-10 (em que branch trabalhar) e B-11 (como se volta uma publicação).
3. O `revisor` audita este plano (toca impressos e tela inicial de produção).
4. Liberar a **Fase 0** e, em seguida, a **Fase 1 (amostra do painel)**.
