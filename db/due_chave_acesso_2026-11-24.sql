-- ============================================================================
-- AduanExp — DU-E: autenticação por CHAVE DE ACESSO do Portal Único (tenant)
-- ----------------------------------------------------------------------------
-- Contexto: a DU-E passa a autenticar no Portal Único Siscomex com a "chave de
-- acesso" (Client-Id + Client-Secret, perfil IMPEXP) gerada pelo RESPONSÁVEL
-- LEGAL pessoa física — em vez do mTLS com e-CNPJ (config_certificado).
-- A credencial mora no singleton config_due (DDL original: db/due_fase3_tenant.sql §5).
--
-- SEGREDO: chave_secret_cifrado é gravado JÁ CIFRADO pela aplicação
--   (AES-256-GCM, texto "ivBase64:tagBase64:cipherBase64", mesmo padrão de
--   config_certificado.senha_cifrada). O banco NUNCA vê o Client-Secret em claro.
--   NUNCA logar nem retornar em API (nem cifrado). Não usar SELECT * em config_due
--   em caminho que serialize a linha para resposta/log.
--
-- Índices: nenhum. config_due é singleton (1 linha por tenant) e as colunas novas
--   não são FK nem filtro de busca.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS + guard em pg_constraint p/ o CHECK.
--   Só ADD COLUMN NULL sem default → metadado apenas, sem rewrite da tabela.
--
-- COMO RODAR POR TENANT (primário):
--   SET search_path TO "<tenant>", public;
--   \i db/due_chave_acesso_2026-11-24.sql
-- ============================================================================

ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_client_id      varchar(200);
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_secret_cifrado text;
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_cpf_titular    varchar(14);
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_expira_em      date;
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_atualizada_em  timestamptz;

-- CHECK de consistência: Client-Id e Client-Secret andam em par (ambos nulos ou ambos preenchidos).
-- Guard escopado à config_due do schema corrente (regclass resolve pelo search_path).
DO $chk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'config_due'::regclass
       AND conname  = 'chk_config_due_chave_par'
  ) THEN
    ALTER TABLE config_due
      ADD CONSTRAINT chk_config_due_chave_par
      CHECK ((chave_client_id IS NULL) = (chave_secret_cifrado IS NULL));
  END IF;
END $chk$;

COMMENT ON COLUMN config_due.chave_client_id IS
  'Client-Id da chave de acesso do Portal Único (perfil IMPEXP). Não é segredo, mas a UI deve exibir apenas mascarado. Par obrigatório com chave_secret_cifrado (chk_config_due_chave_par).';
COMMENT ON COLUMN config_due.chave_secret_cifrado IS
  'Client-Secret da chave de acesso, CIFRADO pela aplicação (AES-256-GCM, "ivBase64:tagBase64:cipherBase64"). NUNCA em claro, NUNCA logar, NUNCA retornar em API (nem cifrado).';
COMMENT ON COLUMN config_due.chave_cpf_titular IS
  'CPF (só dígitos) do responsável legal pessoa física dono da chave de acesso — a DU-E é registrada em nome dele.';
COMMENT ON COLUMN config_due.chave_expira_em IS
  'Validade da chave de acesso, informada pelo usuário (definida pelo Portal Único na geração). Base para aviso de expiração.';
COMMENT ON COLUMN config_due.chave_atualizada_em IS
  'Momento da última gravação/troca da chave de acesso (Client-Id/Secret) pela aplicação.';

-- ============================================================================
-- FIM. Validar: colunas em information_schema.columns e o CHECK em pg_constraint.
-- ============================================================================
