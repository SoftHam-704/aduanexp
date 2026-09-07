# ⚠️ Documentos PRÉ-RECONSTRUÇÃO — NÃO SEGUIR COMO PLANO

> Arquivados em 2026-06-26. Estes documentos são da **era anterior** do projeto (quando o plano era
> migrar o Firebird in-place com **Prisma ORM**). Eles **contradizem a direção atual** e ficam aqui
> apenas como **referência histórica** — não como instrução de implementação.

## Por que foram arquivados
A decisão do dono (2026-06-26) foi **reconstruir limpo** (banco/schema novo) seguindo o **padrão RepOne**:
- **Stack:** Express 4 + `pg` SQL cru **SEM ORM** + JWT + zod (frontend React 19 + Vite + zustand).
  → **Prisma NÃO é mais usado.**
- **Abordagem:** schema NOVO paralelo + ETL fidelidade-primeiro + cutover por tenant.
  → **NÃO** é migração in-place 1:1 tabela-a-tabela.

Ou seja: o que estes arquivos prescrevem (Prisma, migração direta) é **caminho abandonado**.

## A fonte de verdade atual está em:
- `../../README.md` e `../../CLAUDE.md` — visão geral e diretrizes.
- `../SCHEMA_PROPOSTA.md` — desenho do schema novo (DBA).
- `../../db/fase1_nucleo.sql` — DDL da Fase 1.
- `../PADRAO_REPONE.md` — stack/arquitetura alvo.
- `../LEGADO_CRT.md` / `../LEGADO_MIC.md` / `../LEGADO_FATURA_AGREGADA.md` — DDL Firebird capturado
  (o CONHECIMENTO de domínio que aproveitamos do legado).

## Arquivos aqui (referência histórica)
- `GUIA_MIGRACAO_FIREBIRD_POSTGRESQL.md` — plano de migração via Prisma (abandonado).
- `INSTRUCOES_MODULO_MANIFESTO_v2.md` — instruções do módulo manifesto na arquitetura antiga.
- `schema_v2_firebird.prisma` — schema Prisma derivado do Firebird (referência do legado, NÃO o alvo).
