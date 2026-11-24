-- ============================================================================
-- AduanExp — DU-E: chave de acesso do Portal Único por AMBIENTE (VALIDAÇÃO)
-- ----------------------------------------------------------------------------
-- Contexto: o Portal Único mantém cadastro de chaves de acesso SEPARADO por
-- ambiente — a chave de produção não existe na validação (PLAT-ER8007).
-- As colunas chave_* criadas em db/due_chave_acesso_2026-11-24.sql passam a ser
-- a chave de PRODUÇÃO (dado existente preservado — esta migration NÃO o toca).
-- Aqui entra o conjunto equivalente chave_val_* para o ambiente de VALIDAÇÃO.
--
-- PRÉ-REQUISITO: db/due_chave_acesso_2026-11-24.sql aplicado no tenant
--   (os COMMENTs da chave de produção referenciam as colunas chave_*).
--
-- SEGREDO: chave_val_secret_cifrado é gravado JÁ CIFRADO pela aplicação
--   (AES-256-GCM, "ivBase64:tagBase64:cipherBase64", mesmo padrão de
--   config_certificado.senha_cifrada). O banco NUNCA vê o Client-Secret em claro.
--   NUNCA logar nem retornar em API (nem cifrado).
--
-- Índices: nenhum. config_due é singleton (1 linha por tenant); colunas novas
--   não são FK nem filtro de busca.
--
-- Idempotente: ADD COLUMN IF NOT EXISTS + guard em pg_constraint p/ o CHECK;
--   COMMENT ON é reaplicável. Só ADD COLUMN NULL sem default → metadado, sem
--   rewrite. O CHECK valida a linha existente (colunas novas nulas → passa).
--
-- COMO RODAR POR TENANT (primário):
--   SET search_path TO "<tenant>", public;
--   \i db/due_chave_acesso_validacao_2026-11-24.sql
-- ============================================================================

ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_val_client_id      varchar(200);
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_val_secret_cifrado text;
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_val_cpf_titular    varchar(14);
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_val_expira_em      date;
ALTER TABLE config_due ADD COLUMN IF NOT EXISTS chave_val_atualizada_em  timestamptz;

-- CHECK de consistência: Client-Id e Client-Secret de validação andam em par.
-- Guard escopado à config_due do schema corrente (regclass resolve pelo search_path).
DO $chk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'config_due'::regclass
       AND conname  = 'chk_config_due_chave_val_par'
  ) THEN
    ALTER TABLE config_due
      ADD CONSTRAINT chk_config_due_chave_val_par
      CHECK ((chave_val_client_id IS NULL) = (chave_val_secret_cifrado IS NULL));
  END IF;
END $chk$;

-- ---- Chave de VALIDAÇÃO (novas) --------------------------------------------
COMMENT ON COLUMN config_due.chave_val_client_id IS
  'VALIDAÇÃO (homologação do Portal Único): Client-Id da chave de acesso (perfil IMPEXP). Cadastro de chaves é separado por ambiente. Não é segredo, mas a UI deve exibir apenas mascarado. Par obrigatório com chave_val_secret_cifrado (chk_config_due_chave_val_par).';
COMMENT ON COLUMN config_due.chave_val_secret_cifrado IS
  'VALIDAÇÃO: Client-Secret da chave de acesso, CIFRADO pela aplicação (AES-256-GCM, "ivBase64:tagBase64:cipherBase64"). NUNCA em claro, NUNCA logar, NUNCA retornar em API (nem cifrado).';
COMMENT ON COLUMN config_due.chave_val_cpf_titular IS
  'VALIDAÇÃO: CPF (só dígitos) do responsável legal pessoa física dono da chave de acesso de validação.';
COMMENT ON COLUMN config_due.chave_val_expira_em IS
  'VALIDAÇÃO: validade da chave de acesso, informada pelo usuário (definida pelo Portal Único na geração). Base para aviso de expiração.';
COMMENT ON COLUMN config_due.chave_val_atualizada_em IS
  'VALIDAÇÃO: momento da última gravação/troca da chave de acesso (Client-Id/Secret) pela aplicação.';

-- ---- Chave de PRODUÇÃO (colunas existentes — só o COMMENT muda) ------------
COMMENT ON COLUMN config_due.chave_client_id IS
  'PRODUÇÃO: Client-Id da chave de acesso do Portal Único (perfil IMPEXP). Cadastro de chaves é separado por ambiente (validação em chave_val_*). Não é segredo, mas a UI deve exibir apenas mascarado. Par obrigatório com chave_secret_cifrado (chk_config_due_chave_par).';
COMMENT ON COLUMN config_due.chave_secret_cifrado IS
  'PRODUÇÃO: Client-Secret da chave de acesso, CIFRADO pela aplicação (AES-256-GCM, "ivBase64:tagBase64:cipherBase64"). NUNCA em claro, NUNCA logar, NUNCA retornar em API (nem cifrado).';
COMMENT ON COLUMN config_due.chave_cpf_titular IS
  'PRODUÇÃO: CPF (só dígitos) do responsável legal pessoa física dono da chave de acesso de produção — a DU-E é registrada em nome dele.';
COMMENT ON COLUMN config_due.chave_expira_em IS
  'PRODUÇÃO: validade da chave de acesso, informada pelo usuário (definida pelo Portal Único na geração). Base para aviso de expiração.';
COMMENT ON COLUMN config_due.chave_atualizada_em IS
  'PRODUÇÃO: momento da última gravação/troca da chave de acesso (Client-Id/Secret) pela aplicação.';

-- ============================================================================
-- FIM. Validar: colunas em information_schema.columns e o CHECK em pg_constraint.
-- ============================================================================
