# AduanExp Design System

Design system for **AduanExp** — a multi-tenant web ERP for **customs export operations** (exportacao aduaneira), used by internal operators. It manages Declaracoes Unicas de Exportacao (DU-E), exporters, goods, destinations, freight and fiscal status. All copy is **Brazilian Portuguese (pt-BR)**.

The defining visual signature is a **fine dot-matrix world map** (points + delicate arcs) that glows **behind frosted-glass cards** — a premium global-trade / tech feel on a deep navy-petroleum canvas. Dark theme is primary; a light theme is fully supported via [data-theme="light"].

## Sources
Derived from the working AduanExp screens built in this project (Hub dashboard, Login, and the Processos grid + CRUD), plus the brand logo supplied by the user (assets/aduanexp-icon.png, assets/aduanexp-lockup.png). Exact palette and typography were specified in the product brief.

## Products / surfaces
- **Hub** — executive dashboard: glass KPI cards over the network map, dense process table, freight chart, activity timeline.
- **Login** — authentication, network map framing a frosted-glass form.
- **Processos** — single screen, two tabs: **Listagem** (sortable + resizable grid) and **Edicao/Cadastro** (sectioned CRUD form).
- Planned: Memorandos, NF-e, Transporte, Catalogo.

---

## Content fundamentals
- **Language:** pt-BR. Numbers in Brazilian format — period for thousands, comma for decimals (R$ 4.820.000,00; taxa 5,42). Currency always prefixed with "R$ ".
- **Voice:** executive, factual, non-conversational. No first person, no marketing tone, no exclamation, no questions, **no emoji**.
- **Casing:**
  - Page titles: Title Case — "Processos de Exportacao".
  - Overlines / kickers: ALL CAPS, mono, ~0.16em tracking — "HUB . VISAO GERAL".
  - Field & KPI labels: mono UPPERCASE, ~0.06em — "CNPJ DO EXPORTADOR", "VALOR FOB".
  - Buttons: Title Case — "Novo Processo", "Salvar Processo", "Autenticar Acesso".
- **Domain copy:** real export data only — exporters (Cargill, Vale, JBS), goods (soja em grao, minerio de ferro, cafe verde), destinations (Xangai . CHN, Rotterdam . NLD), DU-E IDs (25BR130301). Never lorem, and never show raw hex codes or meaningless labels in the UI.
- **Fiscal status vocabulary:** Liberado / Autorizado (success), Processando / Aguardando (info), Pendente / Rejeitado (alert).

## Visual foundations
- **Color:** deep navy-petroleum surfaces (#031C33 to #042B4A), teal card surfaces (#0A3A52). Brand **emerald** (#19B682, bright #3DD797) is primary/success; **electric blue to cyan** (#107DC2 / #41C0E1) is secondary/info; **orange** (#E35A0A) is alert/pendencia. Text white to #AEBFCE muted to #6F879B subtle.
- **Type:** IBM Plex Sans (UI/body) + IBM Plex Mono (labels, codes, numerals). Dense **11px base**; KPI numerals large + mono tabular.
- **Spacing:** 4px grid. Card padding 16-24, dense rows 11-12.
- **Radii:** soft — inputs/buttons 9-12, cards 14-18, pills 999.
- **Backgrounds:** the dot-matrix network map (fine points + a few delicate arcs from a Brazil hub), concentrated where it matters and **faded before dense content** — never a full-bleed busy map behind tables. No photography.
- **Glass (signature):** translucent teal cards with backdrop-filter blur(16px), a thin --ae-glass-border, soft glow — never a hard neon outline. The map glow bleeds through the glass to tint cards.
- **Motion:** fast and quiet (140-200ms, cubic-bezier(0.4,0,0.2,1)). Hover brightens; primary press scale(0.99). Arcs animate with slow travelling pulses (respect prefers-reduced-motion). **Avoid CSS entrance/opacity keyframes on streamed cards** — they can stick at opacity 0.
- **Elevation:** card 0 10px 28px -20px rgba(0,0,0,.6); glass adds an inner top highlight + emerald glow; float for menus/tooltips.
- **Borders:** hairlines rgba(174,191,206,.08) between rows; --ae-border for card edges; the accent line (emerald to blue) tops form cards.

## Iconography
**Lucide** line icons (1.7-1.8px stroke, rounded caps) — matches the system weight. Used inline as SVG at 13-17px. No icon font, **no emoji**, no unicode glyphs as icons (the only exceptions are compact sort arrows and the R$ prefix). Brand mark: assets/aduanexp-icon.png (the A + swoosh) and the full lockup assets/aduanexp-lockup.png (dark-on-light — use the icon, not the lockup, on dark surfaces).

## Index
- styles.css — global entrypoint (import this).
- tokens/ — colors, typography, spacing, radii, shadows, effects, fonts.
- guidelines/foundations/ — specimen cards (Design System tab).
- components/ — React primitives: forms/ (Button, IconButton, Input, Select), data-display/ (StatusPill, Card, Tabs, Badge), feedback/ (Toast).
- assets/ — logo icon + lockup.
- SKILL.md — downloadable Agent Skill manifest.
