-- ============================================================================
-- public.cct_rotas — descrição da rota PP_PJC conferida com a manifestação REAL (26/11/2026)
-- ============================================================================
-- A seed de db/cct_manifestacao_public.sql deixou a descrição provisória. A manifestação real da
-- Colorado Transportes (MIC BR630004126, 24/11/2026, aba "Dados da Rota de Trânsito" no Portal)
-- confirmou TODOS os códigos da seed (0147800/1941902, BRPPA, PYPJC, 010/ADM4686, 24 h) e usou
-- esta descrição. Idempotente: só troca se ainda estiver com o texto provisório.
UPDATE public.cct_rotas
   SET descricao = 'PONTA PORA-MS BRASIL A PEDRO JUAN CABALLERO AMAMBAY PARAGUAY.', atualizado_em = now()
 WHERE corredor_codigo = 'PP_PJC'
   AND descricao = 'PONTA PORA/MS (BRASIL) - PEDRO JUAN CABALLERO (PARAGUAI), FRONTEIRA SECA';
