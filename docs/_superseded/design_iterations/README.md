# AduanExp — Design System (direção visual)

> Identidade definida em 2026-06-26 a partir do logotipo da marca (`Logotipos/Aduanexp_fundo1.png`).
> Cores **fiéis ao logo** (amostragem real dos pixels). **Substitui** a antiga DS SoftHam areia/navy/mostarda.

## Mockups de referência (gerados com banana / Gemini — conceito visual, não código)
- `hub_v2_header-nav.png` — **layout oficial do Hub** (sem sidebar; navegação no header).
- `login.png` — **padrão da tela de login**.
- `hub_v1_sidebar.png` — 1ª versão (com sidebar) — **descartada** (decisão: sem sidebar).

## Decisões de layout
- **SEM sidebar.** Navegação fica no **header** (abas de rotina: Hub · Memorandos · Processos · NF-e · Transporte · Catálogo) + toggle de tema + botão de assistente (IRIS) + chip do usuário.
- **Tema escuro** denso (dark SaaS), estilo data-dense; cards com glow sutil nas bordas.
- Hub = KPIs no topo + **kanban do pipeline de exportação** (Memorando → Processo → NF-e Emitida → Autorizada → Embarque) + rail **RADAR** (sinais priorizados: saldo parado, pendência fiscal, prazo de embarque) + gráfico inferior.

## Paleta (fiel ao logo — usar EXATAMENTE)
| Papel | Hex |
|---|---|
| Fundo base (mais profundo) | `#031C33` |
| Fundo primário | `#042B4A` |
| Superfície / petróleo | `#0A3A52` · `#11464B` |
| Borda / divisória | `#17475D` |
| Aço (texto secundário / linhas) | `#305D78` · `#46617A` |
| **Esmeralda (marca / primary / sucesso / autorizado)** | `#177561` (deep) · `#19B682` (sólida) · `#3DD797` (brilho) |
| **Azul elétrico (secondary / info / "registrado")** | `#107DC2` · ciano `#41C0E1` |
| **Laranja (alerta / pendência / rejeição)** | `#E35A0A` |
| Texto sobre escuro | `#FFFFFF` · muted `#AEBFCE` · subtle `#6F879B` |
| Texto sobre claro | `#042B4A` |

Estados fiscais: **autorizado = esmeralda**, **registrado/processando = azul**, **rejeitado/pendência = laranja**.

## Tipografia
- **Corpo:** IBM Plex Sans (400/500/600/700).
- **Labels/códigos:** IBM Plex Mono (uppercase tracked p/ labels de seção; chave NF-e 44, NCM, CFOP, valores).
- **Base:** 11px (denso). Escala: 11 base · 13 · 15 · 18 · 22 · 28px (ajustar no tokenset).

## Próximo
Tokens (CSS variables + Tailwind theme) + componentes-base via ui-ux-pro-max — header-nav, KPI cards, kanban, RADAR rail, tabela densa, botões (primary esmeralda / secondary azul / ghost), inputs, badges de status fiscal.
