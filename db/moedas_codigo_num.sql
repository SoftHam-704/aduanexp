-- AduanExp — código da moeda p/ o MIC/DTA: SIGLA (SÍMBOLO CÓDIGO).
-- IMPORTANTE: é o código da **Tabela de Moedas do Siscomex/RFB** (comércio exterior),
-- NÃO o ISO 4217. Ex.: Real = 790 (ISO seria 986). Tabela GLOBAL public.moedas
-- (manutenção central via seed/migration). Aditivo e idempotente (UPDATE por sigla).
ALTER TABLE public.moedas ADD COLUMN IF NOT EXISTS codigo_num varchar(4);
UPDATE public.moedas SET codigo_num = '790' WHERE codigo = 'BRL';
UPDATE public.moedas SET codigo_num = '220' WHERE codigo = 'USD';
UPDATE public.moedas SET codigo_num = '978' WHERE codigo = 'EUR';
UPDATE public.moedas SET codigo_num = '450' WHERE codigo = 'PYG';
