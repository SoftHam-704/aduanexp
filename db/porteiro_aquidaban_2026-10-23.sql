-- =============================================================================
-- AduanExp — PORTEIRO: cadastro da Rio Aquidaban em salesmasters_master.empresas
--   PREPARADO pelo DBA em 2026-10-23 — NÃO EXECUTADO. Execução depende de OK do dono
--   (o salesmasters_master é o control-plane COMPARTILHADO da família SoftHam).
--
-- RODAR: conectado ao banco `salesmasters_master` (PRIMÁRIO :12998, user webadmin).
--
-- Padrão das linhas 26 (Colorado), 27 (Cosmos), 109 (SoftHam/softhamdev):
--   cnpj só dígitos · status ATIVO · bloqueio_ativo 'N' (o DEFAULT da coluna é 'S'!
--   omitir = empresa nasce BLOQUEADA) · ramoatv 'Aduaneiro' · db_nome mastersexport ·
--   db_schema aquidaban.
-- Credenciais (db_host/db_porta/db_nome/db_usuario/db_senha) e limites de sessão/usuário
--   copiados da linha 27 via INSERT ... SELECT — nenhuma senha em claro neste arquivo.
-- id: MAX(id)+1 explícito (decisão do dono 2026-10-23: "siga a sequência de IDs") —
--   a sequence empresas_id_seq está adiantada (161 vs MAX 129); usar o DEFAULT abriria buraco.
--   Tabela travada (SHARE ROW EXCLUSIVE) durante a transação para o MAX+1 não colidir.
--   A sequence NÃO é alterada (é do control-plane compartilhado; continua > MAX, sem colisão).
-- Idempotente: WHERE NOT EXISTS pelo CNPJ (só dígitos) + UNIQUE(cnpj) da tabela.
-- Campos comerciais (valor_mensalidade, data_vencimento, obs, subdominio) ficam NULL:
--   decisão do dono.
-- =============================================================================

BEGIN;

LOCK TABLE empresas IN SHARE ROW EXCLUSIVE MODE;

INSERT INTO empresas (
    id, cnpj, razao_social, nome_fantasia, email_contato, telefone,
    status, bloqueio_ativo, ramoatv,
    db_host, db_porta, db_nome, db_schema, db_usuario, db_senha,
    limite_usuarios, limite_sessoes, alerta_percentual)
SELECT (SELECT MAX(id) + 1 FROM empresas),
       '11807017000171',
       'RIO AQUIDABAN IMPORTADORA E EXPORTADORA LTDA',
       'RIO AQUIDABAN IMPORTADORA E EXPORTADORA',
       'ra.exportadora@hotmail.com',
       '(67) 3431-2311',
       'ATIVO', 'N', 'Aduaneiro',
       e.db_host, e.db_porta, e.db_nome, 'aquidaban', e.db_usuario, e.db_senha,
       e.limite_usuarios, e.limite_sessoes, e.alerta_percentual
  FROM empresas e
 WHERE e.id = 27                                   -- Cosmos (mesmo banco mastersexport)
   AND e.db_nome = 'mastersexport'                 -- trava: só copia se a 27 ainda for a Cosmos/mastersexport
   AND e.db_schema = 'cosmos'
   AND NOT EXISTS (SELECT 1 FROM empresas x
                    WHERE regexp_replace(x.cnpj,'[^0-9]','','g') = '11807017000171');

-- Conferência (sem segredo)
SELECT id, cnpj, razao_social, status, bloqueio_ativo, ramoatv,
       db_host, db_porta, db_nome, db_schema, db_usuario, (db_senha IS NOT NULL) AS tem_senha,
       limite_usuarios, limite_sessoes
  FROM empresas
 WHERE regexp_replace(cnpj,'[^0-9]','','g') = '11807017000171';

COMMIT;
