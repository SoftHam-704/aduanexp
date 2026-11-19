# Proposta comercial — OEA Essencial (R$ 2.500,00, valor único)

Gerar (skill `softham-flyer-pdf`, Chromium headless):

```bash
cd docs/oea/proposta
node gera.cjs                      # monta proposta.html a partir do template da skill
R="C:/Users/Systems/.claude/skills/softham-flyer-pdf/scripts/render-pdf.mjs"
node "$R" --html proposta.html --output Proposta_OEA_Essencial.pdf
node "$R" --html proposta.html --output Proposta_OEA_Essencial.png   # WhatsApp
```

- `foto-fronteira.jpg`: imagem gerada por IA (Gemini, 19/11/2026) — gestor de logística com caminhão em posto de fronteira; sem pessoa real, texto ou logo.
- `softham-logo-color.png`: cópia do logo da skill.
- `proposta.html` e os PDF/PNG gerados não são versionados.
