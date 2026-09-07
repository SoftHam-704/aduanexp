# Legado — Tabela FATURASAGR (Fatura Comercial Agregada)

Estrutura Firebird original. **Referência do legado.** A Fatura Agregada **consolida vários
manifestos/vendas num único documento comercial** (fatura comercial agregada) com totais.
Vínculo legado: `manifestos.man_numfatagr` (= `FAT_NUMERO`) → **1 fatura agregada : N manifestos**.

## DDL legado (Firebird)
```sql
CREATE TABLE FATURASAGR (
    FAT_NUMERO        VARCHAR(30) NOT NULL,   -- número da fatura agregada (PK natural)
    FAT_DATA          DATE,
    FAT_QTDTOT        NUMERIC(10,3),          -- quantidade total (consolidada)
    FAT_PBRUTOTOT     NUMERIC(10,4),          -- peso bruto total
    FAT_PLIQUIDOTOT   NUMERIC(10,4),          -- peso líquido total
    FAT_VALORTOTAL    NUMERIC(10,2),          -- valor total
    FAT_MARCAS        VARCHAR(100),           -- marcas (texto consolidado)
    FAT_ESPECIES      VARCHAR(100),           -- espécies (texto consolidado)
    FAT_DESTINATARIO  INTEGER,                -- FK cliente/destinatário
    FAT_VOLUMES       INTEGER                 -- qtd total de volumes
);
```

## Leitura de domínio (para o schema limpo)
- **`faturas_agregadas`** como entidade própria (uuid PK no tenant), com `numero` (varchar) único.
- **Relação 1:N com manifesto** (a fatura agrupa N vendas) — no alvo, FK `fatura_agregada_id` no manifesto
  (substitui o `man_numfatagr` string), OU tabela de associação se um manifesto puder estar em >1 fatura
  (confirmar — provavelmente 1:N simples).
- **FK destinatário** → cliente exportação.
- **Totais (qtd, peso bruto/líq, valor, volumes) e marcas/espécies:** são CONSOLIDAÇÃO derivável dos
  manifestos/itens agrupados. Por ser **documento comercial (fatura)**, tratar como **snapshot materializado
  no momento da geração** (exceção documental) + **rotina de reconciliação** (regra do DBA p/ saldos
  materializados) — não recalcular silenciosamente depois de impressa. `numeric` sempre.
- Marcas/espécies hoje são texto consolidado (varchar 100) — manter como snapshot do impresso.
