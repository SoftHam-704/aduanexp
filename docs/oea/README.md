# OEA — serviço de certificação para comerciais exportadoras

- `PROJETO_OEA.md` — plano do produto (fases 0–4), achados e decisões.
- `OEA_LEVANTAMENTO_ENTREGA_2026-11-19.md` — o que a Receita exige no nível Essencial, o que pedir a cada exportadora e o que entregamos.
- `modelos/` — fontes Markdown do kit de entrega (versão da Colorado, base para as demais):
  1. checklist de enquadramento · 2. pedido de documentos (carta) · 3. plano de gerenciamento de riscos aduaneiros (critério 22) · 4. autoavaliação anual · 5. roteiro da sessão do requerimento no Portal (passo a passo, decisão do requerimento antigo, quando NÃO enviar) · 6. autos de infração e processos fiscais — onde o contador consulta (e-CAC e CARF, empresa e administradores) + modelo de declaração.

Gerar os .docx: skill `docx-with-logo` (`make_docx.py --title ... --content modelos/<n>.md`); PDF da carta: LibreOffice headless.
Para outra empresa: trocar razão social, CNPJ, IE, endereço, responsável legal e o item do requerimento existente.
Os kits gerados (Word/PDF) ficam fora do git, em `Documents\OEA_<Empresa>\entrega\`.
