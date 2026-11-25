# Referência: a identidade visual do BI do RepOne V2

> Documento de referência para o Hamilton montar a identidade própria da rotina DU-E (Aduanexp).
> Gerado em 2026-11-25 **lendo o código** do RepOne V2 (`E:\Sistemas_ia\RepOne v2\frontend\src`). Nenhum valor foi inventado: o que vem de cálculo (hex a partir de oklch) está marcado como **aprox.**
> Caminhos abreviados: `painel/` = `components/mdi/bi/painel/`, `canvas/` = `components/mdi/bi/painel/canvas/`, `bi/` = `components/mdi/bi/`. Todos relativos a `frontend/src`.
> Sem dados de cliente neste documento.

---

## 1. Resumo

1. **Conceito:** o BI é um painel **escuro de titânio** (chassi azul-grafite quase neutro, hue ~254) dentro de uma janela MDI. A "lente clara" do protótipo **não foi adotada**: ela só existe como tema **Projetor** (alto contraste, fundo branco) ligável por interruptor.
2. **Sinais, não decoração:** teal = ok/ativo/série principal, âmbar = atenção, vermelho = risco. O acento nunca vira moldura de tudo; brilhos e halos ficam **desligados por padrão** (`data-efeitos="on"` liga).
3. **Uma família no BI:** Inter para tudo (títulos, texto e **todos os números**, tabulares); JetBrains Mono só em dado técnico (código de produto). Instrument Serif saiu do painel do BI (decisão D-BI-01, 18/11/2026), mas ainda aparece nos títulos de algumas janelas MDI do BI (Briefing/Evolução, via utilitário `text-display`).
4. **Cartões por superfície de sinal:** o fundo de cada cartão (escura / papel / marca / meio-tom) é escolhido pelo **sinal** do dado (risco → papel, positivo → marca, narrativa → meio-tom, gráfico/tabela → sempre escura), com limites por aba. Tokens `--bi-*` são trocados só dentro do cartão.
5. **Denso e silencioso:** piso 1366x768, texto >= 12px (a maior parte em 13px), sem barra de rolagem vertical visível, grade de 12 colunas com gap de 10px, animação curta com `cubic-bezier(.2,.8,.2,1)` e `prefers-reduced-motion` respeitado.

---

## 2. Tipografia

### 2.1 Famílias e papéis

| Família | Papel no BI | Pacote (npm) | Onde é carregada |
|---|---|---|---|
| **Inter Variable** | Texto de tudo + **todos os números** (valores de KPI, eixos, tabelas, tooltips). É também o título no painel do BI (D-BI-01). | `@fontsource-variable/inter` (`package.json:16`) | `styles.css:52` |
| **JetBrains Mono Variable** | Só **dado técnico** (código de produto/SKU), classe `.bi-tech`. | `@fontsource-variable/jetbrains-mono` (`package.json:17`) | `styles.css:53` |
| **Instrument Serif** (400 e 400 italic; latin e latin-ext) | Palavras de títulos no restante do app e em algumas janelas do BI (`text-display`). **Não** é usada nos cartões do painel do BI. Só existe peso 400 (a fonte não tem negrito). | `@fontsource/instrument-serif` (`package.json:19`) | `styles.css:54-57` |
| **"IRIS Numeros"** (sintética) | A **mesma Inter**, restrita por `unicode-range` a dígitos e pontuação numérica (`0-9 + , . % − º °`), posta na frente da serifa na pilha `--font-display`. Faz "R$ 6,4 Mi" sair com os números em Inter e as palavras em serifa. `size-adjust: 94%`. | reaproveita o arquivo da Inter | `styles.css:74-86` |
| Plus Jakarta Sans | **Aposentada** no BI (era a "fonte B" do repone-bi, aprovada em 28/10). Ainda consta no `package.json:18`, mas o CSS do BI declara que ela saiu (`bi-painel.css:13`). | — | — |

Não há Satoshi no BI. (Satoshi aparece só no tema próprio do Financeiro, `components/mdi/fin/fin-raiz.css`, fora do escopo deste documento.)

### 2.2 Pilhas (tokens)

- `styles.css:91` `--font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;`
- `styles.css:92` `--font-mono: "JetBrains Mono Variable", ui-monospace, monospace;`
- `styles.css:93` `--font-display: "IRIS Numeros", "Instrument Serif", ui-serif, Georgia, serif;`
- `bi-painel.css:91-98` dentro de `.bi-raiz`: `--bi-font-sans` = `--font-sans`; `--bi-font-tech` = `--font-mono`; **`--bi-font-display` = `--bi-font-sans`** (Inter); **`--bi-font-mono` = `--bi-font-sans`** (o nome "mono" é herança: números do BI são Inter tabular).
- `canvas/tokens.ts:45-50` exporta `MONO`, `SANS`, `TECH`, `DISPLAY` apontando para essas variáveis.

### 2.3 Carregamento (sem Google em tempo de execução)

Tudo via **fontsource** (`@import` em `styles.css:52-57`): o navegador baixa do **próprio servidor**; as variáveis trazem subconjuntos com `unicode-range`, então só o que a tela usa é baixado (`styles.css:47-51`). Guarda-corpo oficial do tema: "fontes dentro do pacote, nunca do Google a cada abertura" (CLAUDE.md, seção Regras visuais).

### 2.4 Pesos

- Títulos de cartão: `fontWeight: 400` (`canvas/components/Cartao.tsx:114,123`; a serifa só tem 400 e a regra foi mantida em Inter).
- KPI (número grande): 400 (`canvas/widgets/WidgetView.tsx:379`).
- Variação (+x,x%): `font-bold` (700) (`WidgetView.tsx:395`).
- Rótulo de KPI em caixa-alta: `font-semibold` (600) (`WidgetView.tsx:369`).
- Item ativo da barra lateral: 600; inativo 500 (`canvas/components/BarraLateral.tsx` dentro do item, ~linha 306).
- Botão de ação do prompt: `font-bold` (`BarraPergunta.tsx:206`).

### 2.5 Escala de tamanhos realmente usada

Base: `html, body { font-size: 13.5px }` (`styles.css:458-460`). A escala `text-xs`/`text-sm` do Tailwind foi redefinida para respeitar o piso: `--text-xs: 0.8889rem` (= 12px) e `--text-sm: 0.9259rem` (= 12,5px) (`styles.css:102-103`).

| Uso | Tamanho | Origem |
|---|---|---|
| Título que conclui / título de cartão | **18px**, `leading-snug` | `Cartao.tsx:113,122` |
| Subtítulo do cartão | 13px, `opacity .8` | `Cartao.tsx:130` |
| Número do KPI | `calc(clamp(22px, 2.8vw, 32px) * fator)`; fator 1 / .94 / .85 / .76 conforme o nº de caracteres (<=9, <=11, <=13, mais) | `WidgetView.tsx:233-238` |
| Número do KPI compacto (célula da fila de indicadores) | `calc(clamp(26px, 2.5vw, 32px) * fator)` | `WidgetView.tsx:306` |
| Rótulo do KPI | 13px, caixa-alta, `tracking-[0.06em]` (KPI cheio) / `tracking-[0.02em]` (compacto) | `WidgetView.tsx:369, 292` |
| Variação (seta + %) | 13,5px bold | `WidgetView.tsx:395` |
| Texto de apoio do KPI | 13px (`TAMANHO_APOIO`) | `WidgetView.tsx:241` |
| Eixos, legendas, tooltip | 13px | `WidgetView.tsx:149, 170, 214` |
| Tabela: cabeçalho e células | 12,5px | `WidgetView.tsx:1265, 1225, 1300` |
| Selo de métrica, chip "Conferir" | **12px** (o piso) | `SeloDeMetrica.tsx:272`, `Cartao.tsx:145` |
| Rodapé "Fonte", selo de aplicação do filtro | 13px | `canvas/components/blocos.tsx:94`, `Cartao.tsx:175` |
| Item da barra lateral | 13px | `BarraLateral.tsx` (item) |
| Marca "RepOne BI" na barra | 20px | `BarraLateral.tsx:232-234` |
| Campo do prompt | 16px; botão 14px | `BarraPergunta.tsx:200,206` |
| Balão de dica (Dica) | 12,5px | `bi/Dica.tsx:14` |
| Janela Briefing: saudação / manchete / títulos de bloco | 38px / 28px / 19-20px (serifa) | `bi/BiVisaoGeralWindow.tsx:194, 238, 329, 376` |
| Janela Briefing: sobretítulo | 12px, caixa-alta, `tracking-[0.32em]` | `BiVisaoGeralWindow.tsx:191` |

**Regra:** nada abaixo de 12px (CLAUDE.md, seção Regras visuais; teste de conformidade em `tema/conferir.mjs`, citado em `styles.css:99-101`).

### 2.6 Números tabulares e rótulos

- `.bi-raiz { font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased }` (`bi-painel.css:176-179`).
- `.num` e `.bi-tech`: mesma coisa + família (`bi-painel.css:316-330`).
- Global: `table, [role=table|grid|row|gridcell], .tnum { font-variant-numeric: tabular-nums }` (`styles.css:472-478`). `body { font-feature-settings: "calt", "kern" }` (`styles.css:467`; comentário: não usar `ss01/cv11`, que trocariam dígitos e "a" na Inter).
- Letter-spacing: título display `-0.005em` (`bi-painel.css:324`, `WidgetView.tsx:370`); utilitário `text-display` `-0.01em` (`styles.css:683-687`); rótulos de KPI `0.06em` / `0.02em`; sobretítulos da janela Briefing `0.16em` a `0.32em` (`BiVisaoGeralWindow.tsx:191,207,232,520`).
- Sinal de menos tipográfico: U+2212, não hífen (`canvas/formato.ts:100-102`).

---

## 3. Cores

> Duas camadas: (A) tokens **globais do tema "base IRIS"** em `styles.css`; (B) tokens `--bi-*` em `bi-painel.css`, que **apontam** para os globais. Os hex abaixo marcados "aprox." foram **calculados** a partir do oklch (conversão oklch para sRGB); o valor de verdade é o oklch.

### 3.1 Globais usados pelo BI (`styles.css:230-253`, `:256-353`)

| Token | Valor (como no código) | Hex aprox. | Modo | Papel |
|---|---|---|---|---|
| `--chassis-bg` | `oklch(0.175 0.012 254)` | `#0d1116` | escuro | fundo do chassi (base do painel) |
| `--chassis-surface` | `oklch(0.225 0.016 254)` | `#171c23` | escuro | superfície (cartão) |
| `--chassis-border` | `oklch(0.3 0.022 258)` | `#272e39` | escuro | borda/linha |
| `--chassis-text` | `oklch(0.97 0.006 248)` | `#f2f6f9` | escuro | texto principal |
| `--chassis-muted` | `oklch(0.72 0.03 257)` | `#99a6b8` | escuro | texto fraco / rótulo |
| `--optic-canvas` | `oklch(0.945 0.009 255)` | `#e9edf3` | claro (Projetor) | fundo da lente |
| `--optic-glass` | `oklch(1 0 0 / 0.78)` | branco 78% | claro | vidro |
| `--optic-pure` | `oklch(1 0 0)` | `#ffffff` | claro | cartão |
| `--optic-sidebar` | `oklch(0.925 0.013 255)` | `#e1e7ef` | claro | moldura/barra |
| `--optic-border` | `oklch(0.869 0.02 252)` | `#cbd5e1` | claro | borda |
| `--optic-border-subtle` | `oklch(0.913 0.015 252)` | `#dbe3ec` | claro | borda suave |
| `--optic-text` | `oklch(0.155 0.02 265)` | `#080c15` | claro | texto |
| `--optic-secondary` | `oklch(0.372 0.039 257)` | `#334155` | claro | texto secundário |
| `--optic-muted` | `oklch(0.47 0.036 257)` | `#4e5c6f` | claro | texto fraco (>= 4,5:1) |
| `--teal-glow` | `oklch(0.785 0.133 181)` | `#2ed4be` | escuro | **sinal ok/ativo**, série principal |
| `--teal-deep` | `oklch(0.6 0.102 185)` | `#149488` | ambos | teal de apoio |
| `--teal-ink` | `oklch(0.43 0.085 187)` | `#005e58` | claro | teal como TEXTO sobre fundo claro |
| `--amber-glow` | `oklch(0.769 0.165 70)` | `#f59e0a` | escuro | **sinal atenção** |
| `--amber-deep` | `oklch(0.666 0.157 58)` | `#d9770a` | ambos | âmbar de apoio |
| `--amber-ink` | `oklch(0.48 0.12 55)` | `#8f4700` | claro | âmbar como TEXTO sobre claro |
| `--iris` | `oklch(0.76 0.115 181)` | `#49c9b5` | escuro | acento do app (ok/ativo/IRIS) |
| `--risk` | `oklch(0.65 0.22 22)` | `#f93f4e` | ambos | **sinal risco** |
| `--sh-red` | `oklch(0.58 0.22 27)` | `#df2225` | — | vermelho institucional SoftHam (marca, não erro) |
| `--background` / `--foreground` | `oklch(0.165 0.01 254)` / `oklch(0.95 0.005 260)` | `#0b0f13` / `#eceff2` | escuro | fundo/texto do app |
| `--ease-iris` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | — | — | curva oficial (`styles.css:105`) |

Observações do próprio código: `chassis-muted` e `optic-muted` do protótipo davam ~4:1 e foram **reforçados** para AA 4,5:1; teal/âmbar como texto sobre claro usam `*-ink` (os `*-deep` dão ~3:1 sobre branco) (`styles.css:226-229`).

### 3.2 Tokens `--bi-*` (`bi-painel.css:38-98`, dentro de `.bi-raiz`)

| Token | Valor | Modo | Papel |
|---|---|---|---|
| `--bi-radius` | `0.875rem` | — | raio base (ver 4.3) |
| `--bi-canvas` | `color-mix(in oklab, var(--chassis-bg) 88%, black)` | escuro | fundo do canvas (mais fundo que a moldura) |
| `--bi-frame` | `var(--chassis-bg)` | escuro | moldura/área do conteúdo |
| `--bi-panel` | `color-mix(in oklab, var(--chassis-surface) 62%, var(--chassis-bg))` | escuro | barra lateral, header, linha zebrada |
| `--bi-card` | `var(--chassis-surface)` | escuro | cartão base |
| `--bi-card-active` | `color-mix(in oklab, var(--chassis-surface) 80%, var(--chassis-border))` | escuro | hover, tooltip, ativo |
| `--bi-background` | `color-mix(in oklab, var(--chassis-bg) 94%, black)` | escuro | fundo (janelas Briefing etc.) |
| `--bi-foreground` / `--bi-card-foreground` / `--bi-popover-foreground` | `var(--chassis-text)` | escuro | texto principal |
| `--bi-popover` | `var(--chassis-surface)` | escuro | popover |
| `--bi-primary` | `var(--iris)` | escuro | acento (botão, foco, indicador) |
| `--bi-primary-foreground` | `var(--chassis-bg)` | escuro | texto sobre o acento |
| `--bi-muted-foreground` | `color-mix(in oklab, var(--chassis-text) 62%, var(--chassis-muted))` | escuro | texto secundário |
| `--bi-soft-foreground` | `var(--chassis-muted)` | escuro | rótulo, eixo, legenda |
| `--bi-secondary`, `--bi-accent` | `var(--bi-card-active)` | escuro | superfícies de apoio |
| `--bi-muted`, `--bi-border`, `--bi-input`, `--bi-line` | `var(--chassis-border)` | escuro | bordas e linhas |
| `--bi-border-hover` | `color-mix(in oklab, var(--chassis-border) 62%, var(--chassis-muted))` | escuro | borda no hover |
| `--bi-ring` | `var(--teal-glow)` | escuro | anel de foco |
| `--bi-destructive` / `--bi-danger` | `var(--risk)` | escuro | risco/queda |
| `--bi-destructive-foreground` | `var(--chassis-bg)` | escuro | texto sobre vermelho (o branco dava 3,6:1) |
| `--bi-cyan` | `var(--teal-glow)` | escuro | **série PRINCIPAL** (nome herdado do motor) |
| `--bi-teal` | `var(--teal-deep)` | escuro | série de apoio |
| `--bi-ok` | `var(--teal-glow)` | escuro | alta/ok |
| `--bi-amber` | `var(--amber-glow)` | escuro | aviso |
| `--bi-orange` | `var(--amber-deep)` | escuro | aviso (tom 2) |
| `--bi-violet` | `oklch(0.7217 0.1767 305.5)` (aprox. `#c084fc`) | escuro | série categórica |
| `--bi-sky` | `oklch(0.7535 0.139 232.66)` (aprox. `#38bdf8`) | escuro | série categórica; **meta** |
| `--bi-steel` | `oklch(0.5544 0.0407 257.42)` (aprox. `#64748b`) | escuro | série comparativa (ano anterior) |
| `--bi-glass` | `oklch(1 0 0 / 0.03)` | escuro | véu discreto |
| `--bi-petrol` | `var(--bi-card-active)` | escuro | herança |
| `--bi-analysis` | `color-mix(in oklab, var(--teal-glow) 10%, transparent)` | escuro | fundo de análise |
| `--bi-glow` / `--bi-glow-foco` | `none` / `0 0 0 0 transparent` | escuro | **brilho desligado** por padrão |
| `--bi-card-shadow` | `0 8px 24px -6px rgb(0 0 0 / 0.55)` | escuro | sombra de cartão |
| `--bi-ease` | `var(--ease-iris, cubic-bezier(0.2, 0.8, 0.2, 1))` | — | curva |

Com `<html data-efeitos="on">`: `--bi-glow: 0 0 20px -4px color-mix(in oklab, var(--teal-glow) 30%, transparent)` e `--bi-glow-foco: 0 0 22px color-mix(... 30% ...)` (`bi-painel.css:183-186`).

### 3.3 Superfícies por sinal (`bi-painel.css:123-174`, aplicação em `:342-441`)

| Superfície | Fundo | Topo/fim | Texto | Rótulo | Borda | ok / aviso / risco |
|---|---|---|---|---|---|---|
| **escura** (base; gráfico/tabela) | `#0c1214` | topo `color-mix(in srgb, #248ca3 10%, #0c1214)` (degradê 180deg, 0% a 62%) | `#eaf3f3` (2º: `#b4c8c8`) | `#8fa9a9` | `#2a3a3c` | `--bi-ok` / `--bi-amber` / `--bi-danger` |
| **papel** (risco/atenção) | `#f8f8f8` | topo `#eef2f2` | `#07242c` | `#485858` | `#d3dcdc` | `--teal-ink` / `--amber-ink` / `#b3261e` |
| **marca** (positivo/neutro) | `#033745` | fim `#017d97` (degradê 160deg; o ponto MAIS CLARO é onde se mede o contraste) | `#ffffff` | `#ffffff` | `#017d97` | tudo branco (a seta diz a direção) |
| **meio-tom** (narrativa) | `#0c1214` liso | — | `#eaf3f3` (2º `#b4c8c8`) | `#8fa9a9` | `#2a3a3c` | como a escura; pontos de `#eaf3f3` a `#248ca3` só no canto superior direito (45% x 70%), grade 12px, opacity .55, máscara 225deg |
| **hero** (cabeçalho de aba) | `color-mix(in srgb, #5b969c 30%, #033745)` > `#194955` > `#041113` | — | — | — | — | — |

Regras da distribuição (`canvas/superficies.ts:3-16, 21-25, 77-98`): risco/atenção = papel ou escura; positivo/neutro = marca ou escura; narrativa = meio-tom; **gráfico/tabela = escura sempre**; limite por aba: **2 papel, 2 marca, 1 meio-tom**; nunca duas superfícies de destaque iguais vizinhas; **marca nunca recebe risco/atenção** (vermelho e âmbar não têm contraste sobre teal). O que não cabe cai na escura. Contraste texto/sinal >= 4,5:1 em cada superfície (teste `src/arquitetura/biSuperficies.test.ts`, citado em `bi-painel.css:126`). Dentro de `[data-superficie="papel"]` os tons de série são trocados (steel, teal, violeta `#6d28d9`, céu `#0369a1`) para não vazar o cinza-azulado do tema escuro (`bi-painel.css:378-384`); em `marca` todos viram branco (`:406-411`).

### 3.4 Tema Projetor (alto contraste, claro) (`bi-painel.css:190-275`)

`.bi-raiz[data-tema="projetor"]`: fundo/cartão = `--optic-*`; acento = `--teal-ink`; âmbar = `--amber-ink`; bordas `#64748b`; vermelho `#8f1212`; violeta `#6d28d9`; céu `#0369a1`; steel `#64748b`; sombra `0 1px 2px rgb(11 18 32 / 0.2)`. As 4 superfícies **colapsam** no cartão claro (D-BI-03: o projetor não entra no mosaico). O tema é escolhido por interruptor, salvo em `localStorage` (`repone:bi:tema`), e se o sistema pede `prefers-contrast: more`, começa no projetor (`canvas/tema.ts:3-5, 25-34`). O atributo vai só nos `.bi-raiz`; nunca toca o `<html>` do app.

### 3.5 Cores semânticas de dado (`canvas/tokens.ts`)

Regra de cor "não negociável" (`tokens.ts:7-12`): **queda = vermelho** (`--bi-danger`), **alta = teal/ok** (`--bi-ok`), **aviso = âmbar** (só aviso, nunca variação), **acento (teal) = série principal e destaque, nunca significa queda**.

- `TONE` (`tokens.ts:62-71`): cyan/teal = série principal; amber; ok; violet; orange; danger; muted = steel.
- `COR_DA_FAIXA` (`tokens.ts:76-81`): verde = ok, âmbar = amber, vermelho = danger, neutro = muted-foreground.
- `corVariacao` (`tokens.ts:84-87`): 0/nulo = texto; negativo = vermelho; positivo = ok.
- Bolinha de tom da descoberta (`Cartao.tsx:18-22`): alerta = vermelho, info = céu, celebra = ok. Âmbar é reservado a aviso.

### 3.6 Paleta das séries (`WidgetView.tsx`)

- **1-2 séries:** o tom do motor manda (principal = `--bi-cyan`/teal; comparativa = `--bi-steel`; **meta = céu `--bi-sky`, tracejada**) (`WidgetView.tsx:62-74`).
- **3 ou mais séries (categorias):** paleta `CORES_ROSCA` (`WidgetView.tsx:908-918`), na ordem: teal, teal a 65%, céu, céu a 60%, violeta, violeta a 60%, steel, steel a 70%, `--bi-soft-foreground`. **Âmbar, verde e vermelho ficam fora** (reservados ao que significam).
- Barras com sinal (`signed`): negativo `--bi-danger`, positivo `--bi-ok` (`WidgetView.tsx:~805`). Barra neutra ("sem carteira") = texto a 38%/22% (`~:822`). Linha de referência de eixo: âmbar tracejada `4 4` (`:576`).

### 3.7 Regras de uso

- **Sinal != decoração.** Teal/âmbar/vermelho entram **por elemento** (ponto, número, seta, borda de alerta), nunca como moldura de painel (`styles.css` utilitário `chassis`, CLAUDE.md "Regras visuais").
- A cor **nunca é o único código**: selo tem ícone + texto, ponto de faixa tem nome para leitor de tela, legenda tem amostra + nome (`WidgetView.tsx:166-198`, `PontoDaFaixa`).
- Fundo de selo/aviso = cor a **12%** sobre a superfície (`tokens.ts:53-56`, `mix`/`tinta`).
- Texto sobre acento teal = cor do chassi (escuro); sobre vermelho = idem (`bi-painel.css:54, 65`).

---

## 4. Painéis e cartões

### 4.1 Anatomia do cartão (`canvas/components/Cartao.tsx`)

`<section>` com `data-superficie` > `<header>` > corpo > (avisos de conferência) > (selo de aplicação do filtro) > rodapé "Fonte".

1. **Cabeçalho** (`Cartao.tsx:99-157`): `flex items-start gap-2 px-3.5 pt-2 pb-1.5`. Esquerda: bolinha de tom (8px, opcional), **título que conclui** (18px, uma linha, reticências, o descritivo vai no tooltip) e **subtítulo** (13px). Direita, nesta ordem: controles extras (ex.: seletor Gráfico | Tabela), **Selo de métrica**, chip **"Conferir"** (só com falha), **ⓘ** e menu de ações (⋯).
2. **Título curto que conclui** (D-BI): o título diz o que aconteceu, o nome descritivo desce para subtítulo. Com falta de espaço o cabeçalho se acomoda sozinho: selo vira ícone, depois o seletor, por fim o título pode ocupar 2 linhas (`acomodarCabecalho.ts`).
3. **Selo de métrica "Valores · Quantidade · Pedidos"** (`SeloDeMetrica.tsx`): aparece **só quando o cartão NÃO segue a chave "Métricas" do topo** (ex.: um cartão que conta clientes). É informação, não alerta: borda de 1px na cor da borda do cartão, texto de rótulo, 12px, altura 20px (`h-5`), `rounded`, `px-1.5`, ícone `Info` 12px; texto tipo "Em valores / Em peças / Em pedidos" (`metricaDosCartoes.tsx:30`; rótulos em `rotinas/tipos.ts:43-47`). Em cartão estreito vira só o ícone; o texto completo fica no `title`/aria.
4. **Chave "Métricas"** (seletor do topo, `ChaveDeMetrica.tsx:47-73`): grupo `h-7`, borda 1px, `p-px`, botões `h-[26px] rounded-[5px] px-2` 13px, ícone 13px (some abaixo de 1399px de contêiner). O nome na tela é **"Métricas"** (lei do Hamilton, 19/11/2026); nunca "chave".
5. **ⓘ com dicionário** (`InfoCartao.tsx`): botão redondo 22x22px (`rounded-full border`); abre popover `w-[420px]` (com dicionário) ou `w-[360px]`, `max-h-[min(520px, ...)]`, 13px, fundo `--bi-card-active`, borda `--bi-line`, título 14px semibold. Conteúdo: o que o cartão mostra, uma linha por coluna (`<dt>` branco semibold / `<dd>` explicação), regras com valores reais, aviso âmbar a 10%/33% de borda (`:134-135`). Rótulos de seção 12px, caixa-alta, semibold, `tracking-wide` (`:71`). O texto vem de `glossario/dicionario.json`.
6. **Corpo** (`Cartao.tsx:159`): `min-h-0 flex-1 px-2.5 pb-2.5`.
7. **Selo de aplicação do filtro** (`:171-180`): 13px, `textoFraco`, uma linha com reticências ("o que o cartão fez com o filtro global").
8. **Rodapé "Fonte"** (`blocos.tsx:89-115`): `border-t px-3.5 py-0.5` 13px; botão `h-6` com chevron; **recolhido** por padrão; a linha técnica só abre sob demanda. Marcado `data-exclude-from-export`.

### 4.2 Cartão KPI (`canvas/components/CelulaKpi.tsx`)

`rounded-xl border px-3.5 py-2.5`; número grande (Inter 400, 22-32px responsivo) + variação com seta (`ArrowUp/ArrowDown/Minus`, 14px) + **ponto da faixa** (verde/âmbar/vermelho/neutro) + texto de apoio 13px. Ações (⋯ e ⓘ) no canto sup. direito (`absolute top-1.5 right-1.5`, versão `discreto`). Todo o texto explicativo (base, período, "contra R$ ...", faixa, fonte) vai para o ⓘ: o cartão "não carrega legenda cortada" (`CelulaKpi.tsx:15-18`). Selo de métrica em linha própria abaixo (`:69-73`). Hover: sobe 2px (`hover:-translate-y-0.5`, 200ms, curva da casa; desligado com `motion-reduce`) (`:39`).

### 4.3 Raios, bordas, sombras, espaçamentos

- **Raios:** `--bi-radius: 0.875rem` (`bi-painel.css:39`) alimenta `--radius`; no Tailwind `rounded-xl = radius + 4px` (`styles.css:110`). Cartão e KPI: `rounded-xl`. Janela Briefing: `rounded-2xl`. Prompt: `rounded-2xl` (altura 48px). Selo/chip: `rounded` (4px). Botão de item da barra: `rounded-lg`. Barras de gráfico: raio 3px na ponta (`WidgetView.tsx:~813`).
- **Bordas:** 1px sólida em `--bi-line` (= chassis-border no escuro; `#64748b` no projetor). Hover do `.glass-card`: `--bi-border-hover` (`bi-painel.css:296-303`). Cartão de destaque com tom: borda na cor do tom a 40% (`Cartao.tsx:96`). Nomes `.glass-card/.glass-panel` são herança, mas as superfícies são **sólidas**: sem blur, sem translucidez no painel.
- **Sombras:** `--bi-card-shadow` (0 8px 24px -6px, 55% preto); tooltip de gráfico `shadow-xl`; popovers `shadow-2xl`; brilhos só com efeitos ligados.
- **Espaçamento:** gap de **10px** entre cartões (`CanvasApp.tsx:78-83`); padding do cabeçalho `px-3.5 pt-2 pb-1.5`; corpo `px-2.5 pb-2.5`; área rolável do canvas `px-3.5 py-2` (`CanvasApp.tsx:782`).

### 4.4 Layout (grade, barra lateral, prompt)

- **Shell** (`CanvasApp.tsx:666-725`): coluna: cabeçalho do painel + linha (barra lateral | conteúdo). Fundo `--bi-canvas`; moldura `--bi-frame`.
- **Cabeçalho do painel:** `h-[49px]` (o mesmo header unificado do app), `px-3.5`, fundo `--bi-panel`, borda inferior (`CanvasApp.tsx:673-674`). À direita: chave "Métricas", filtros, "Dados até <data>" (13px, data em tabular).
- **Barra lateral** (`BarraLateral.tsx:107-109, 205-236`): **200px** aberta / **64px** trilho (recolhível). Topo `h-[52px]` com avatar 32px (anel de 2px + 3,5px em teal) e marca "RepOne BI" 20px (o "BI" em teal). Itens `h-9 rounded-lg px-2`, ícone Lucide 18px; **item ativo:** fundo `--bi-card`, anel interno 1px `--bi-line`, **traço de 3px** à esquerda em teal, texto branco 600. Aba desligada: opacidade .7 + cadeado. Rodapé fixo `border-t p-2` com avisos, "Montar gráfico" e "Meus gráficos". Navegação por setas/Home/End (roving tabindex).
- **Grade de cartões:** `display:grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap:10px; align-content:start`; cada cartão faz `grid-column: span N` (`Cartao.tsx:94`). KPIs em 4 x span 3; gráficos em 6+6 ou 7+5. Abaixo de ~1150px de **largura do contêiner** (a janela, não o viewport) a resposta empilha (`CanvasApp.tsx:87-90`).
- **Prompt (barra inferior):** campo único `h-12 rounded-2xl border px-3.5`, ícone `Sparkles` 18px teal, input 16px, botão "Perguntar" `h-8 rounded-xl` com fundo teal e texto escuro (`BarraPergunta.tsx:154-210`). Foco: borda teal + anel `0 0 0 3px` (teal a 28%); o brilho só com efeitos ligados. Sugestões em popover acima do campo (`rounded-xl p-1.5`, itens `h-8` 14px).
- **Janelas MDI do BI (Briefing/Evolução):** conteúdo centralizado `max-w-[1180px]`, gap 14px (`gap-3.5`), KPIs em `repeat(auto-fit, minmax(220px, 1fr))` (`BiVisaoGeralWindow.tsx:187, 254, 480`).

### 4.5 Estados (`canvas/components/estados.tsx`)

- **Carregando:** esqueleto com **as mesmas posições e alturas** da tela final (nada salta): blocos `animate-pulse rounded-xl border`, `aria-busy`; aba = 4 x (span 3, 124px) + 2 x (span 6, 250px) (`:45-53`); resposta = 7+5 (340px) + 6+6 (250px).
- **Vazio:** ícone `Inbox` 22px num quadrado de 48px (`rounded-2xl`, fundo `cardAtivo`), título 16px bold "<rotina> ainda não tem dados", motivo 13,5px, botão "Limpar filtros" (se houver filtro), e nota em Inter "as outras abas continuam funcionando" (`:175-208`).
- **Erro:** cartão `max-w-[520px]`, borda vermelha a 40%, ícone `CircleAlert` 20px vermelho, título 15px bold "Não foi possível carregar a resposta", **"Nenhum número foi exibido para não mostrar dado incompleto"** e botão "Tentar de novo" `h-8` (`:58-90`). Princípio: na dúvida, o painel **recusa** em vez de mostrar número incompleto.
- **Recusa honesta:** cartão com o motivo + "O que o BI responde:" + até 4 atalhos em pílula `h-8 rounded-full` (`:98-171`).
- **Dado desatualizado:** o conteúdo da aba anterior fica a 50% de opacidade, com transição de 200ms, enquanto carrega (`CanvasApp.tsx:807-808`).

### 4.6 Densidade e rolagem

- Piso **1366x768**: área útil = 768 - 49 (header) - 30 (taskbar) = **689px**; a ALTURA é a restrição (CLAUDE.md). Cada aba foi desenhada como "painel de uma tela" (a dobra mede `100cqh` do canvas: `containerType: "size"`, `CanvasApp.tsx:782-786`).
- **Sem barra de rolagem vertical visível** (Hamilton, 2026-07-04): rolagem funciona, trilho some (`styles.css:406-453` global; `bi-painel.css:282-288` dentro do BI: `scrollbar-width: none` + `::-webkit-scrollbar { display: none }`). Dentro do BI nem a horizontal aparece; no app global a **horizontal fica visível e fina** (8px, cor "hair"), porque sem ela a coluna fora da largura "não existe" para o usuário (`styles.css:410-446`).

### 4.7 Animação

- **Curva oficial:** `cubic-bezier(.2,.8,.2,1)` (`--ease-iris`, `styles.css:105`; `--bi-ease`, `bi-painel.css:89`).
- **Entrada:** `@keyframes bi-rise` (de `opacity 0; translateY(8px)` para o repouso), **320ms** (`bi-painel.css:16-25, 331-333`). Pulso de "carregando": `bi-blink` 1,2s infinito (`:26-35, 334-336`).
- **Microinterações:** 200ms (hover do KPI, item da barra, opacidade da aba, foco do prompt). Gráficos: `animationDuration={450}` no Recharts. Regra da casa: micro <= 350ms, entrada de página <= 600ms, só `transform`/`opacity`.
- **`prefers-reduced-motion: reduce`:** todo `animation-duration`/`transition-duration` dentro de `.bi-raiz` vai a **1ms** (`bi-painel.css:443-451`); classes Tailwind `motion-reduce:*` nos pontos individuais.
- **Efeitos decorativos** (raios, órbitas, feixe, tilt 3D, brilho do mouse na janela Briefing): desligados por padrão, só com `<html data-efeitos="on">` (`styles.css:1046-1057`; `BiVisaoGeralWindow.tsx:~462-484` desliga o seguimento do mouse quando `reduced`).
- **Foco visível:** `:focus-visible { outline: 2px solid var(--bi-ring); outline-offset: 2px; border-radius: 6px }` (`bi-painel.css:289-293`).

---

## 5. Gráficos (Recharts; `canvas/widgets/WidgetView.tsx`)

### 5.1 Tipos usados (`WidgetView.tsx:1992-2030`)

KPI, KPIs, **linha/área** (ComposedChart, `:533-616`), **barra** vertical/horizontal/empilhada (ComposedChart, `:758-898`), **rosca** (PieChart, `:929-976`), **Pareto** (curva ABC), **tabela**, **dispersão**, **heatmap** (grade CSS), **movimento** (ranking de variação), **cascata/ponte**, **gauges**, **radar**, lista, decisão, regra, resumo, "clientes sem comprar".

### 5.2 Eixos, grade, rótulos

- Eixo (`:148-153`): tick 13px, cor `textoFraco`; `axisLine` e `tickLine` **desligados**. Eixo numérico em `MONO` (= Inter tabular); eixo de categoria em `SANS`.
- Grade (`CartesianGrid`): só linhas **horizontais** (vertical nas barras horizontais), cor `--bi-line`, sem tracejado (`:545, 764`).
- Rótulos de categoria truncados a 16 caracteres + "..." (nome inteiro no tooltip/`<title>`); angulados -28 graus só quando longos (`:~776-788`, `rotuloDeEixo` `:77-80`). Largura do eixo Y: 66px (numérico), 140-184px (categoria horizontal).
- Linha: ponto r=2,5 branco com contorno na cor da série; **ponto ativo r=4,5**; traço principal 2,4px, secundárias 1,8px; **meta tracejada `5 4`** e linear (`:583-614`). Área: degradê vertical da cor da série de 30% a 2% de opacidade (`:536-545`).
- Barras: `maxBarSize` 26 (vertical) / 18 (horizontal); `barGap` 2 (`:~762, 818`). Rosca: `innerRadius 60%`, `outerRadius 98%`, `paddingAngle 1,4`, sem contorno; total no centro, 13px (`:935-938`).
- Interatividade (filtro por clique): item selecionado ganha cor de acento e contorno branco 1,5px; os demais esmaecem (`OPACIDADE_ESMAECIDO`); Ctrl/Cmd+clique soma à seleção (`FiltroInterativo.tsx`).

### 5.3 Legenda e tooltip

- **Legenda** (`:166-198`): uma linha **acima** do gráfico, 13px, só com 2+ séries; amostra (traço de 20px ou quadrado de 10px) + nome. A cor não é o único código.
- **Tooltip** (`:204-224`, componente `Caixa`): `rounded-lg border px-3 py-2 shadow-xl`, fundo `--bi-card-active`, borda `--bi-line`; título 13px semibold; linhas 13px com quadradinho de cor 8px, rótulo em `textoFraco`, valor à direita em semibold tabular. Em barra de total: linha extra "% do total".

### 5.4 Formatação de números (`canvas/formato.ts`, pt-BR via `Intl.NumberFormat`)

| Função | Resultado | Exemplo (forma) |
|---|---|---|
| `brl` | `R$ ` + inteiro com milhar | `R$ 1.234` |
| `brlCurto` | >= 1 mi: `R$ 1,2 mi`; >= 1 mil: `R$ 12 mil` | `R$ 6,4 mi` |
| `num` | inteiro com milhar | `1.234` |
| `pct(v, casas=1)` | `12,3%` | |
| `variacao(v)` | com sinal tipográfico e `%` | `+12,3%` / `−4,1%` (U+2212) |
| `idx` | índice base 100, 1 casa | `98,4` |
| `eixo` / `eixoDe` | `1,2 mi` / `12 mil`; em `pct` acrescenta `%` | |

Peças/quantidades usam `num` (inteiro). Os formatos dos widgets são declarados (`fmt: "brl" | "pct" | "idx" | "num"`) e o formatador só formata: **nenhum cálculo de negócio na tela** (cabeçalho de `formato.ts`; as 3 métricas são calculadas no servidor).

---

## 6. Trechos prontos

### 6.1 Tokens (CSS copiável; versão enxuta, escopada em `.app-raiz`)

> Adaptação fiel dos tokens do RepOne, com os valores reais em oklch. Troque o prefixo `--bi-` pelo do produto. Hex "aprox." só como conferência.

```css
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

.app-raiz {
  /* --- globais do tema base IRIS (styles.css:230-253) --- */
  --chassis-bg: oklch(0.175 0.012 254);        /* ~#0d1116 */
  --chassis-surface: oklch(0.225 0.016 254);   /* ~#171c23 */
  --chassis-border: oklch(0.3 0.022 258);      /* ~#272e39 */
  --chassis-text: oklch(0.97 0.006 248);       /* ~#f2f6f9 */
  --chassis-muted: oklch(0.72 0.03 257);       /* ~#99a6b8 */
  --teal-glow: oklch(0.785 0.133 181);         /* ~#2ed4be  ok/ativo */
  --teal-deep: oklch(0.6 0.102 185);           /* ~#149488 */
  --teal-ink: oklch(0.43 0.085 187);           /* ~#005e58  teal como texto em fundo claro */
  --amber-glow: oklch(0.769 0.165 70);         /* ~#f59e0a  atencao */
  --amber-deep: oklch(0.666 0.157 58);         /* ~#d9770a */
  --amber-ink: oklch(0.48 0.12 55);            /* ~#8f4700 */
  --risk: oklch(0.65 0.22 22);                 /* ~#f93f4e  risco */
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);

  /* --- tokens do painel (bi-painel.css:38-98) --- */
  --radius: 0.875rem;
  --canvas: color-mix(in oklab, var(--chassis-bg) 88%, black);
  --frame: var(--chassis-bg);
  --panel: color-mix(in oklab, var(--chassis-surface) 62%, var(--chassis-bg));
  --card: var(--chassis-surface);
  --card-active: color-mix(in oklab, var(--chassis-surface) 80%, var(--chassis-border));
  --border: var(--chassis-border);
  --border-hover: color-mix(in oklab, var(--chassis-border) 62%, var(--chassis-muted));
  --fg: var(--chassis-text);
  --fg-muted: color-mix(in oklab, var(--chassis-text) 62%, var(--chassis-muted));
  --fg-soft: var(--chassis-muted);
  --primary: var(--teal-glow);
  --primary-fg: var(--chassis-bg);
  --ok: var(--teal-glow);
  --amber: var(--amber-glow);
  --danger: var(--risk);
  --ring: var(--teal-glow);
  --serie-principal: var(--teal-glow);
  --serie-apoio: var(--teal-deep);
  --serie-comparativa: oklch(0.5544 0.0407 257.42);  /* ~#64748b */
  --serie-meta: oklch(0.7535 0.139 232.66);          /* ~#38bdf8, tracejada */
  --serie-violeta: oklch(0.7217 0.1767 305.5);       /* ~#c084fc */
  --card-shadow: 0 8px 24px -6px rgb(0 0 0 / 0.55);
  --glow: none;                                       /* brilho desligado por padrao */

  /* --- superficies por sinal (bi-painel.css:128-174) --- */
  --sup-escura-fundo: #0c1214;  --sup-escura-topo: color-mix(in srgb, #248ca3 10%, #0c1214);
  --sup-escura-texto: #eaf3f3;  --sup-escura-rotulo: #8fa9a9; --sup-escura-borda: #2a3a3c;
  --sup-papel-fundo: #f8f8f8;   --sup-papel-topo: #eef2f2;
  --sup-papel-texto: #07242c;   --sup-papel-rotulo: #485858;  --sup-papel-borda: #d3dcdc;
  --sup-papel-risco: #b3261e;
  --sup-marca-fundo: #033745;   --sup-marca-topo: #017d97;    /* texto/sinais em #fff */

  /* --- tipografia --- */
  --font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
  --font-tech: "JetBrains Mono Variable", ui-monospace, monospace;
  font-family: var(--font-sans);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  color: var(--fg);
}

/* tema claro de alto contraste (equivalente ao "Projetor") */
.app-raiz[data-tema="claro"] {
  color-scheme: light;
  --canvas: oklch(0.945 0.009 255); --frame: oklch(0.925 0.013 255);
  --panel: #fff; --card: #fff; --card-active: oklch(0.945 0.009 255);
  --fg: oklch(0.155 0.02 265); --fg-muted: oklch(0.372 0.039 257); --fg-soft: oklch(0.47 0.036 257);
  --border: #64748b; --primary: var(--teal-ink); --ok: var(--teal-ink);
  --amber: var(--amber-ink); --danger: #8f1212; --card-shadow: 0 1px 2px rgb(11 18 32 / .2);
}

@media (prefers-reduced-motion: reduce) {
  .app-raiz *, .app-raiz *::before, .app-raiz *::after {
    animation-duration: 1ms !important; transition-duration: 1ms !important; animation-delay: 0ms !important;
  }
}
.app-raiz :focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: 6px; }
.app-raiz * { scrollbar-width: none; }
.app-raiz *::-webkit-scrollbar { display: none; }
```

Fontes (npm, sem Google em runtime):

```css
@import "@fontsource-variable/inter/index.css";
@import "@fontsource-variable/jetbrains-mono/index.css";
/* opcional, so se o produto usar serifa nas palavras dos titulos: */
@import "@fontsource/instrument-serif/latin-400.css";
@import "@fontsource/instrument-serif/latin-ext-400.css";
```

### 6.2 Esqueleto de um cartão de painel (HTML + CSS, fiel a `Cartao.tsx`)

```html
<section class="cartao" data-superficie="escura">
  <header class="cartao__cab">
    <div class="cartao__titulos">
      <h3 class="cartao__titulo">Importações caíram 12% no mês</h3>      <!-- título que CONCLUI -->
      <p class="cartao__sub">Processos por mês</p>                       <!-- descritivo vira subtítulo -->
    </div>
    <span class="selo" role="note" tabindex="0" title="Em quantidade: motivo...">
      <svg class="ico" width="12" height="12" aria-hidden="true"><!-- ícone Info --></svg>Em quantidade
    </span>
    <button class="info" aria-label="Explicação">i</button>               <!-- ⓘ 22x22 com dicionário -->
    <button class="menu" aria-label="Ações">⋯</button>
  </header>

  <div class="cartao__corpo"><!-- gráfico / KPI / tabela --></div>

  <p class="cartao__selo-filtro">Filtrado por: Porto de Santos</p>        <!-- opcional -->
  <footer class="cartao__fonte"><button>Fonte</button></footer>           <!-- recolhido por padrão -->
</section>
```

```css
.cartao {
  display: flex; flex-direction: column; min-width: 0; min-height: 0;
  background: var(--sup-bg, var(--card));          /* degradê da superfície, ou o cartão base */
  border: 1px solid var(--border);
  border-radius: calc(var(--radius) + 4px);        /* rounded-xl */
  transition: border-color .2s var(--ease);
  animation: rise 320ms var(--ease) both;
}
.cartao:hover { border-color: var(--border-hover); }
.cartao__cab { display: flex; align-items: flex-start; gap: 8px; padding: 8px 14px 6px; }
.cartao__titulos { flex: 1; min-width: 0; }
.cartao__titulo { margin: 0; font: 400 18px/1.25 var(--font-sans); color: var(--fg);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cartao__sub { margin: 2px 0 0; font-size: 13px; opacity: .8; color: var(--fg-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.selo { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 6px;
  font-size: 12px; line-height: 20px; white-space: nowrap; cursor: help;
  border: 1px solid var(--border); border-radius: 4px; color: var(--fg-soft); }
.cartao__corpo { flex: 1; min-height: 0; padding: 0 10px 10px; }
.cartao__selo-filtro { margin: 0; padding: 2px 14px 0; font-size: 13px; color: var(--fg-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cartao__fonte { border-top: 1px solid var(--border); padding: 2px 14px; font-size: 13px; color: var(--fg-soft); }

/* sinal -> superficie (so troca tokens dentro do cartao) */
.cartao[data-superficie="escura"] {
  --card: var(--sup-escura-fundo); --fg: var(--sup-escura-texto);
  --fg-soft: var(--sup-escura-rotulo); --border: var(--sup-escura-borda);
  --sup-bg: linear-gradient(180deg, var(--sup-escura-topo) 0%, var(--sup-escura-fundo) 62%);
}
.cartao[data-superficie="papel"] {
  --card: var(--sup-papel-fundo); --fg: var(--sup-papel-texto);
  --fg-soft: var(--sup-papel-rotulo); --border: var(--sup-papel-borda);
  --danger: var(--sup-papel-risco); --ok: var(--teal-ink); --amber: var(--amber-ink);
  --sup-bg: linear-gradient(180deg, var(--sup-papel-topo) 0%, var(--sup-papel-fundo) 62%);
  color-scheme: light;
}
.grade { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 10px; align-content: start; }
```

KPI (valor + variação), fiel a `WidgetView.tsx:353-412`:

```css
.kpi__rotulo { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--fg-soft); }
.kpi__valor  { font: 400 clamp(22px, 2.8vw, 32px)/1.05 var(--font-sans); letter-spacing: -.005em; color: var(--fg); }
.kpi__delta  { font-size: 13.5px; font-weight: 700; }           /* cor: var(--ok) se >0, var(--danger) se <0, var(--fg-muted) se 0 */
.kpi__apoio  { font-size: 13px; color: var(--fg-soft); }
```

Gráfico (parâmetros de Recharts a repetir): `CartesianGrid stroke=var(--border) vertical={false}`; `XAxis/YAxis tick={{fill:'var(--fg-soft)', fontSize:13}} axisLine={false} tickLine={false}`; linha principal `strokeWidth 2.4`, `dot r=2.5 (fill branco, stroke da série)`, `animationDuration 450`; barras `maxBarSize 26`, raio `[3,3,0,0]`; meta `strokeDasharray "5 4"` em `--serie-meta`.

---

## 7. O que NÃO copiar, e o que adaptar para a DU-E

### 7.1 Específico do RepOne (não levar)

- **A IRIS** como persona: avatar, barra "Pergunte à IRIS", `Sparkles` como marca, "A IRIS leu", manchete narrada, descobertas/relacionados, planejador de gráfico por LLM (Jev), "Peça em português". Detectores e textos dela falam de churn, penetração e régua 90/180 dias.
- **Vocabulário do domínio de vendas:** "VENDAS, nunca comissão" (lei de linguagem do RepOne); Valores/Peças/Pedidos, "Carteira", "Clientes ativos/inativos", "Curva ABC", "Penetração", "Mapas", "Estatísticos". As três métricas são do raciocínio do representante comercial; o Aduanexp tem outras (processos, DU-E, valor aduaneiro, peso, prazo).
- **Marca e ícones por categoria:** avatar da IRIS, `--sh-red` (anel institucional SoftHam), "RepOne BI", `bg-sh-red` do ponto da marca na janela Briefing.
- **Menus e shell MDI:** Ctrl+M (mega menu), taskbar de 30px, janelas MDI; o atalho Ctrl+K é reservado da IRIS na frota (não usar para outra coisa).
- **Mosaico de superfícies com limites** (2 papel / 2 marca / 1 meio-tom): é regra de composição do RepOne; só vale se a DU-E tiver sinais por cartão.
- **Tema Projetor** amarrado a `localStorage` `repone:bi:tema` e à chave de cache de consulta.
- **Nada de texto de tela** citando pessoas, V1, tenant, SQL, "Jev" (teste do RepOne varre isso).
- O Briefing usa `bg-[url('/bi-bg.webp')]` e brilho seguindo o mouse: efeitos próprios, desligados por padrão.

### 7.2 O que adaptar (sugestões, não é decisão)

> Tudo abaixo é **sugestão** minha, não está no código do RepOne.

1. **Manter o esqueleto, trocar a semântica de sinal.** Na DU-E, sugiro: teal = processo conforme/averbado, âmbar = pendência/exigência/prazo próximo, vermelho = rejeição/erro/prazo vencido. A regra "acento nunca significa erro" continua valendo.
2. **Reaproveitar a anatomia do cartão:** título que conclui + subtítulo + selo + ⓘ + corpo + "Fonte" recolhida. Para a DU-E, o "Fonte" pode apontar a origem (Siscomex/Portal Único, NF-e vinculada), e o ⓘ explicar a regra do campo.
3. **Dicionário no ⓘ** para termos aduaneiros (RUC, averbação, canal, exportação indireta, fim específico): é o ganho de UX mais barato do padrão.
4. **Selo de métrica -> selo de contexto** (ex.: "Em USD / Em R$ / Em kg"): o mecanismo é o mesmo (informar quando o cartão não segue o seletor global).
5. **Diferenciar de leve do RepOne, se a DU-E precisar de identidade própria:** manter a estrutura (Inter, grade 12, 10px, 13px, raios, curva) e mudar **só o acento** (hoje teal ~hue 181) e/ou a temperatura do chassi (hue ~254). Mudar o acento exige revalidar contraste >= 4,5:1 nas superfícies (papel e marca). O Aduanexp já tem pasta de DS própria; conferir se há conflito com tokens existentes antes de importar.
6. **Estados honestos:** copiar o princípio "recusar em vez de mostrar dado incompleto" (erro/vazio/recusa) e o esqueleto sem salto, que serve bem a telas de status de DU-E.
7. **Números:** reaproveitar `formato.ts` (pt-BR, U+2212, mi/mil). Para a DU-E, acrescentar formatos de peso (kg/t) e moeda estrangeira (USD/EUR) e NCM/CNPJ/RUC com máscara em fonte técnica (JetBrains Mono) como o RepOne faz com código de produto.
8. **Piso e rolagem:** adotar 1366x768 e "sem rolagem vertical visível" só se o público da DU-E usa essas telas; senão, relaxar (decisão de produto, não de código).
9. **Efeitos:** manter desligados por padrão e `prefers-reduced-motion` respeitado; é barato e evita a cara de "SaaS genérico".

### 7.3 Divergências internas que merecem decisão antes de copiar

- **Serifa:** o painel do BI é todo Inter (D-BI-01, `bi-painel.css:93-95`), mas as janelas MDI do BI (`BiVisaoGeralWindow.tsx`, `EvolucaoVendasWindow.tsx`) ainda usam `text-display` (Instrument Serif nas palavras, números em Inter pela fonte "IRIS Numeros"). Escolher uma das duas linhas para a DU-E.
- **Comentários desatualizados:** `Cartao.tsx:14` e `tokens.ts:49` ainda mencionam "serifa nos títulos"; o valor efetivo vem de `--bi-font-display` = Inter. O **código manda**.
- **Nomes herdados:** `--bi-cyan` é teal; `terracotta*` em `tokens.ts` é o acento teal; `MONO` é Inter tabular. Não replicar esses nomes.

---

## Resumo final

- A identidade do BI = chassi escuro de titânio (`#0d1116`/`#171c23`, aprox.), sinais teal/âmbar/vermelho, Inter tabular em tudo (JetBrains Mono só em código), cartões de 18px de título e 13px de apoio, grade de 12 colunas com gap 10px.
- Cartões ganham fundo por sinal (escura/papel/marca/meio-tom) trocando só os tokens `--bi-*` dentro do cartão; gráficos sempre em superfície escura.
- Anatomia do cartão: título que conclui, subtítulo, selo de métrica (só quando foge da chave), ⓘ com dicionário, corpo, "Fonte" recolhida; estados honestos (esqueleto sem salto, recusa em vez de dado incompleto).
- Piso 1366x768, texto >= 12px, sem rolagem vertical visível, curva `cubic-bezier(.2,.8,.2,1)`, 200-450ms, `prefers-reduced-motion` a 1ms, efeitos decorativos desligados.
- Levar a estrutura e tokens (seção 6); não levar a IRIS, o vocabulário de vendas, a marca SoftHam nem o mosaico com limites.
- Arquivo: `E:\Sistemas_ia\Aduanexp\DS\REFERENCIA-IDENTIDADE-BI-REPONE.md`
