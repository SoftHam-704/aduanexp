-- =============================================================================
-- AduanExp — PORTEIRO: empresa de DEMONSTRAÇÃO em salesmasters_master.empresas
--   EXPORTADORA ALVORADA DO SUL LTDA (ALVORADA EXPORT) — CNPJ 97.200.417/0001-30 (FICTÍCIO)
--   db_schema = demoexport. Só para o vídeo de venda (telas reais, dados fictícios).
-- Gerado por DBA em 2026-12-04. Autorização do dono nesta data: "pode fazer o 1 e o 2".
--
-- RODAR: conectado ao banco `salesmasters_master` (PRIMÁRIO :12998, user webadmin).
--   O salesmasters_master é o control-plane COMPARTILHADO da família SoftHam:
--   este script só faz INSERT de UMA linha. Nenhum UPDATE/DELETE, nenhum setval
--   (a sequence só anda pelo próprio nextval).
--   APLICADO em 2026-12-04: id 133. Depois: last_value 133, CACHE 1 → próximo = 134 = MAX+1.
--   ⚠️ Ler `SELECT last_value FROM empresas_id_seq` logo após um nextval pode mostrar
--   +32 (pré-gravação de 32 valores no WAL — log_cnt), e NÃO quer dizer sequence adiantada.
--   Confira com `SELECT last_value, is_called, log_cnt`.
--
-- Padrão das linhas 26/27/109/130 (Aduaneiro): cnpj só dígitos · status ATIVO ·
--   bloqueio_ativo 'N' (o DEFAULT da coluna é 'S' — omitir = empresa nasce BLOQUEADA) ·
--   ramoatv 'Aduaneiro' · db_nome mastersexport.
-- Credenciais (db_host/db_porta/db_nome/db_usuario/db_senha) e limites copiados da linha
--   109 ("SoftHam Sistemas / AduanExp", db_schema softhamdev) via INSERT ... SELECT —
--   nenhuma senha em claro neste arquivo. Trava: só copia se a 109 ainda for softhamdev.
--
-- id: "siga a sequência de IDs" (decisão do dono, 2026-10-23). Em 2026-12-04 a
--   empresas_id_seq está ALINHADA com MAX(id) (132/132), então o próximo nextval = MAX+1.
--   Usa-se o nextval (e não MAX+1 escrito à mão) para a sequence NÃO ficar atrás do MAX —
--   senão o próximo INSERT de qualquer produto SoftHam por DEFAULT colidiria na PK.
--   Se a sequence estiver desalinhada (adiantada ou atrasada), o script ABORTA sem gravar
--   (decisão volta para o dono; nada de improviso no control-plane).
--   Tabela travada (SHARE ROW EXCLUSIVE) durante a transação.
-- Idempotente: se o CNPJ já existir, não faz nada (+ UNIQUE(cnpj) da tabela).
-- Campos comerciais (valor_mensalidade, data_vencimento, obs, subdominio) ficam NULL.
-- =============================================================================

BEGIN;

LOCK TABLE empresas IN SHARE ROW EXCLUSIVE MODE;

DO $porteiro$
DECLARE
  v_max   integer;
  v_last  bigint;
  v_called boolean;
  v_next  bigint;
  v_id    integer;
BEGIN
  IF pg_is_in_recovery() THEN
    RAISE EXCEPTION 'conectado na REPLICA (read-only) -- rode no primario';
  END IF;
  IF current_database() <> 'salesmasters_master' THEN
    RAISE EXCEPTION 'banco errado (%): rode conectado ao salesmasters_master', current_database();
  END IF;

  IF EXISTS (SELECT 1 FROM empresas WHERE regexp_replace(cnpj,'[^0-9]','','g') = '97200417000130') THEN
    RAISE NOTICE 'CNPJ 97200417000130 ja cadastrado -- nada a fazer';
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM empresas
                  WHERE id = 109 AND db_nome = 'mastersexport' AND db_schema = 'softhamdev') THEN
    RAISE EXCEPTION 'linha-modelo 109 (softhamdev/mastersexport) nao confere -- PARE';
  END IF;

  SELECT MAX(id) INTO v_max FROM empresas;
  SELECT last_value, is_called INTO v_last, v_called FROM empresas_id_seq;
  v_next := CASE WHEN v_called THEN v_last + 1 ELSE v_last END;
  IF v_next <> v_max + 1 THEN
    RAISE EXCEPTION 'empresas_id_seq desalinhada (proximo nextval=%, MAX(id)+1=%) -- PARE e consulte o dono',
                    v_next, v_max + 1;
  END IF;
  v_id := nextval('empresas_id_seq');

  INSERT INTO empresas (
      id, cnpj, razao_social, nome_fantasia, email_contato, telefone,
      status, bloqueio_ativo, ramoatv,
      db_host, db_porta, db_nome, db_schema, db_usuario, db_senha,
      limite_usuarios, limite_sessoes, alerta_percentual)
  SELECT v_id,
         '97200417000130',
         'EXPORTADORA ALVORADA DO SUL LTDA',
         'ALVORADA EXPORT',
         'contato@alvoradaexport.com.br',     -- fictício
         '(67) 3400-0000',                    -- fictício
         'ATIVO', 'N', 'Aduaneiro',
         e.db_host, e.db_porta, e.db_nome, 'demoexport', e.db_usuario, e.db_senha,
         e.limite_usuarios, e.limite_sessoes, e.alerta_percentual
    FROM empresas e
   WHERE e.id = 109;

  RAISE NOTICE 'empresa de demonstracao cadastrada com id %', v_id;
END $porteiro$;

-- Conferência (sem segredo)
SELECT id, cnpj, razao_social, nome_fantasia, status, bloqueio_ativo, ramoatv,
       db_porta, db_nome, db_schema, db_usuario, (db_senha IS NOT NULL) AS tem_senha,
       limite_usuarios, limite_sessoes
  FROM empresas
 WHERE regexp_replace(cnpj,'[^0-9]','','g') = '97200417000130';

COMMIT;
