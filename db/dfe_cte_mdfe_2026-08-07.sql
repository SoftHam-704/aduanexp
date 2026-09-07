-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- MÓDULO DFe — CT-e e MDF-e entram no catálogo (2026-08-07)
-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- 🔴 REVERSÃO DE DECISÃO. O catálogo foi semeado em 26/06/2026 com CINCO documentos e a nota:
--    "SEM CT-e e SEM MDF-e (transporte é Mercosul via MIC/CRT)" — decisão do dono na época.
--    Em 07/08/2026 a decisão mudou: a Rio Aquidaban pediu o módulo DFe e o dono aprovou.
--    O motivo técnico da mudança: MIC e CRT cobrem o trecho INTERNACIONAL; o percurso dentro do
--    Brasil (indústria → fronteira) é documento brasileiro, e sem CT-e/MDF-e ele fica descoberto.
--    Os dois são comercializados SEMPRE JUNTOS — no rodoviário o MDF-e manifesta a viagem e
--    referencia os CT-es (ou as NF-es) que estão no veículo.
--
-- ORDEM DE EXECUÇÃO:
--   1) BLOCO GLOBAL  → rodar UMA vez, no PRIMÁRIO, em `public` (catálogo compartilhado)
--   2) BLOCO TENANT  → rodar por tenant (`SET search_path TO "<tenant>", public;`)
--
-- Ambos idempotentes. Nada é habilitado: entram DESLIGADOS, e quem liga é a tela.
-- ═══════════════════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1) GLOBAL — catálogo em public (UMA vez para todo o cluster)
-- ─────────────────────────────────────────────────────────────────────────────
INSERT INTO public.tipos_documento_fiscal (codigo, sigla, nome, modelo) VALUES
    ('CTE',  'CT-e',  'Conhecimento de Transporte Eletrônico (modelo 57)',      '57'),
    ('MDFE', 'MDF-e', 'Manifesto Eletrônico de Documentos Fiscais (modelo 58)', '58')
ON CONFLICT (codigo) DO NOTHING;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2) POR TENANT — a linha do perfil e a numeração
-- ─────────────────────────────────────────────────────────────────────────────
-- Sem a linha em `documentos_emitente` o checkbox nem aparece na tela: a consulta da
-- Configuração parte de `documentos_emitente` e faz JOIN no catálogo. Entram `habilitado=false`
-- — ninguém emite documento novo por efeito colateral de migration.
INSERT INTO documentos_emitente (tipo_documento_codigo, habilitado)
SELECT t.codigo, false
  FROM public.tipos_documento_fiscal t
 WHERE t.codigo IN ('CTE', 'MDFE')
ON CONFLICT (tipo_documento_codigo) DO NOTHING;

-- Numeração própria por documento. CT-e e MDF-e são documentos SEFAZ e têm série + número
-- independentes entre si e de tudo o mais (a NF-e já tinha a sua). Série 1, número 1 — quem
-- vier do legado ajusta na aba de Transporte antes de emitir, como foi feito com MIC e CRT.
INSERT INTO numeracao_fiscal (tipo_documento_codigo, serie, proximo_numero)
VALUES ('CTE', 1, 1), ('MDFE', 1, 1)
ON CONFLICT (tipo_documento_codigo, serie) DO NOTHING;


-- Conferência
SELECT d.tipo_documento_codigo, t.sigla, t.modelo, d.habilitado,
       (SELECT proximo_numero FROM numeracao_fiscal n
         WHERE n.tipo_documento_codigo = d.tipo_documento_codigo AND n.serie = 1) AS proximo_numero
  FROM documentos_emitente d
  JOIN public.tipos_documento_fiscal t ON t.codigo = d.tipo_documento_codigo
 ORDER BY CASE d.tipo_documento_codigo
            WHEN 'NFE_EXPORT' THEN 1 WHEN 'MIC' THEN 2 WHEN 'CRT' THEN 3
            WHEN 'FATURA_AGREGADA' THEN 4 WHEN 'DUE' THEN 5
            WHEN 'CTE' THEN 6 WHEN 'MDFE' THEN 7 ELSE 9 END;
