-- =============================================================================
-- AduanExp - Migration PROPOSTA da auditoria de indices e relacionamentos
-- 2026-11-11  -  DBA  -  *** NAO APLICADA ***  (o dono autoriza depois)
-- =============================================================================
-- Ordem obrigatoria: softhamdev (DEV) -> teste de fluxo -> aquidaban/colorado/cosmos.
-- Tenants reais = DADO REAL em producao. Nada abaixo e destrutivo, EXCETO os itens
-- marcados "[DECISAO DO DONO]" (ficam comentados).
--
-- COMO RODAR POR TENANT
--   A) Blocos 1 e 3 usam CONCURRENTLY -> exigem autocommit (fora de BEGIN).
--      NAO use scripts/run-migration.cjs para eles (ele embrulha em BEGIN).
--      Rode statement a statement, com:  SET search_path TO "<tenant>", public;
--      (as tabelas do AduanExp tem < 3 MB: o CONCURRENTLY dura milissegundos;
--       se preferir o runner, tire a palavra CONCURRENTLY - o lock SHARE de
--       um index build nessas tabelas e imperceptivel.)
--   B) Blocos 2, 4 e 5 sao DDL transacional; podem ir pelo runner (ensaio = rollback):
--        node scripts/run-migration.cjs db/auditoria_indices_fks_2026-11-11.sql softhamdev
--      Antes de cada ALTER TABLE: SET lock_timeout = '3s'  (ja esta no arquivo).
--   C) Conexao unica; o cluster e compartilhado (82/100 conexoes no momento da auditoria).
--
-- PRE-CHECAGEM (so SELECT) - rodar ANTES e anexar o resultado ao PR:
--   Bloco 0 abaixo.
-- =============================================================================

SET search_path TO "softhamdev", public;   -- <<< trocar pelo tenant

-- -----------------------------------------------------------------------------
-- BLOCO 0 - PRE-CHECAGENS (somente leitura). Esperado: tudo 0, exceto F-02 no colorado.
-- -----------------------------------------------------------------------------
-- 0.1 NF-e de exportacao viva com numero repetido (bloqueia o UNIQUE do bloco 1)
SELECT numero, count(*) FROM nfes_saida
 WHERE tipo = 'EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO') AND numero IS NOT NULL
 GROUP BY numero HAVING count(*) > 1;
-- 0.2 baixas sem parcela (bloqueia VALIDATE do bloco 2.1/2.2)  -> colorado = 39 linhas / R$ 258.806,09
SELECT count(*) AS baixas_orfas_pagar, COALESCE(sum(valor_pago),0) AS valor
  FROM fin_baixas_pagar b WHERE NOT EXISTS (SELECT 1 FROM fin_parcelas_pagar p WHERE p.id = b.id_parcela);
SELECT count(*) AS baixas_orfas_receber
  FROM fin_baixas_receber b WHERE NOT EXISTS (SELECT 1 FROM fin_parcelas_receber p WHERE p.id = b.id_parcela);
-- 0.3 referencias a usuarios / public sem pai (bloqueiam VALIDATE do bloco 2.3/2.4)
SELECT count(*) AS memo_func_orfao FROM memorandos m
 WHERE m.funcionario_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.id = m.funcionario_id);
SELECT (SELECT count(*) FROM processos x WHERE x.pais_destino_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.paises p WHERE p.id = x.pais_destino_id)) AS proc_pais,
       (SELECT count(*) FROM processos x WHERE x.incoterm_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.incoterms p WHERE p.id = x.incoterm_id)) AS proc_inco,
       (SELECT count(*) FROM clientes x WHERE x.pais_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.paises p WHERE p.id = x.pais_id)) AS cli_pais,
       (SELECT count(*) FROM clientes x WHERE x.moeda_padrao_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.moedas p WHERE p.id = x.moeda_padrao_id)) AS cli_moeda,
       (SELECT count(*) FROM clientes x WHERE x.incoterm_padrao_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.incoterms p WHERE p.id = x.incoterm_padrao_id)) AS cli_inco;

-- -----------------------------------------------------------------------------
-- BLOCO 1 - INDICES NOVOS  (CONCURRENTLY, autocommit)            [prioridade ALTA/MEDIA]
-- -----------------------------------------------------------------------------
-- 1.1 [A-04 residual / F-03] UNIQUE parcial: um numero de NF-e de exportacao viva so pode
--     existir uma vez no tenant. Hoje so ha UNIQUE por processo (idx_nfes_saida_processo_ativo)
--     e por processos.numero/numero_nota; dois PROCESSOS distintos podem gravar a mesma NF-e
--     numero N em nfes_saida e nada reclama (a SEFAZ e a unica barreira).
--     Rejeitada/cancelada FICAM FORA do indice: numero rejeitado e reemitido (13 REJEITADAS
--     com o mesmo numero no softhamdev; 7 no colorado) e e o fluxo correto.
--     Bonus: este mesmo indice atende  SELECT MAX(numero) FROM nfes_saida
--     WHERE tipo='EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO')  (processos.controller
--     proximoNumeroExport/numeroExportProjetado) como Index Only Scan, em vez de Seq Scan.
--     Escopo = tipo EXPORTACAO porque devolucao (tipo LOCAL) usa SERIE PROPRIA (memoria de 31/08):
--     numero repetido entre series e legitimo.
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS uq_nfes_saida_numero_export_vivo
  ON nfes_saida (numero)
  WHERE tipo = 'EXPORTACAO' AND status IN ('AUTORIZADA','PROCESSANDO') AND numero IS NOT NULL;
-- ATENCAO: se o CREATE falhar (23505) o Postgres deixa um indice INVALID; remover com
--   DROP INDEX CONCURRENTLY IF EXISTS uq_nfes_saida_numero_export_vivo;  e investigar 0.1.

-- 1.2 [F-04] memorandos.funcionario_id: coluna de relacionamento sem FK e SEM indice
--     (usada em listMemorandos: LEFT JOIN usuarios u ON u.id = m.funcionario_id).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_memorandos_funcionario_id
  ON memorandos (funcionario_id) WHERE funcionario_id IS NOT NULL;

-- 1.3 [F-05] indices de suporte das FKs para tabelas de referencia em public (regra: FK indexada).
--     processos.pais_destino_id e processos.incoterm_id JA tem indice (idx_processos_pais_destino_id,
--     idx_processos_incoterm_id). Faltam so os de clientes:
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_clientes_moeda_padrao_id
  ON clientes (moeda_padrao_id) WHERE moeda_padrao_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_clientes_incoterm_padrao_id
  ON clientes (incoterm_padrao_id) WHERE incoterm_padrao_id IS NOT NULL;
-- (clientes.pais_id ja tem idx_clientes_pais_id)

-- -----------------------------------------------------------------------------
-- BLOCO 2 - FKs NOVAS: NOT VALID agora, VALIDATE em passo separado
-- -----------------------------------------------------------------------------
-- NOT VALID: valida so linhas NOVAS (barato, nao varre). VALIDATE depois, so quando 0.x = 0.
-- DDL de FK pega ACCESS EXCLUSIVE rapido no filho e SHARE ROW EXCLUSIVE no pai: tabelas
-- minusculas, mas mantemos lock_timeout para nunca ficar na fila atras de uma transacao longa.
SET lock_timeout = '3s';

-- 2.1 [F-02 CRITICO] baixa de pagamento sem FK para a parcela. ON DELETE CASCADE = a intencao
--     escrita em financeiro.controller.ts (deleteContaPagar: "excluir apaga a baixa e o caixa
--     junto") que o banco nunca garantiu: o codigo apaga lancamentos e parcelas e DEIXA a baixa.
--     Colorado: 39 baixas orfas (R$ 258.806,09), a mais antiga de 03/08 e a mais nova de HOJE.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fin_baixas_pagar_parcela'
                   AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE fin_baixas_pagar ADD CONSTRAINT fk_fin_baixas_pagar_parcela
      FOREIGN KEY (id_parcela) REFERENCES fin_parcelas_pagar(id) ON DELETE CASCADE NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fin_baixas_receber_parcela'
                   AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE fin_baixas_receber ADD CONSTRAINT fk_fin_baixas_receber_parcela
      FOREIGN KEY (id_parcela) REFERENCES fin_parcelas_receber(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;
-- (indices de suporte ja existem: idx_fin_baixas_pagar_parcela / idx_fin_baixas_receber_parcela)

-- 2.2 [F-04] memorandos.funcionario_id -> usuarios. SET NULL: apagar usuario nao pode apagar memorando.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_memorandos_funcionario'
                   AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE memorandos ADD CONSTRAINT fk_memorandos_funcionario
      FOREIGN KEY (funcionario_id) REFERENCES usuarios(id) ON DELETE SET NULL NOT VALID;
  END IF;
END $$;

-- 2.3 [F-05] referencias a tabelas CENTRAIS em public (FK entre schemas e valida: mdfe e
--     proformas ja fazem isso). Sem ON DELETE (NO ACTION): public e manutencao central e
--     um pais/incoterm em uso NAO deve sumir. Nao afeta a regra "app so faz SELECT em public".
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_processos_pais_destino' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE processos ADD CONSTRAINT fk_processos_pais_destino FOREIGN KEY (pais_destino_id) REFERENCES public.paises(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_processos_incoterm' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE processos ADD CONSTRAINT fk_processos_incoterm FOREIGN KEY (incoterm_id) REFERENCES public.incoterms(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_clientes_pais' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE clientes ADD CONSTRAINT fk_clientes_pais FOREIGN KEY (pais_id) REFERENCES public.paises(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_clientes_moeda_padrao' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE clientes ADD CONSTRAINT fk_clientes_moeda_padrao FOREIGN KEY (moeda_padrao_id) REFERENCES public.moedas(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_clientes_incoterm_padrao' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE clientes ADD CONSTRAINT fk_clientes_incoterm_padrao FOREIGN KEY (incoterm_padrao_id) REFERENCES public.incoterms(id) NOT VALID;
  END IF;
END $$;

-- 2.4 VALIDATE (passo separado; SHARE UPDATE EXCLUSIVE, nao bloqueia escrita). Rodar so com 0.x = 0.
--     No COLORADO, 2.1 (pagar) so valida depois de decidir o destino das 39 baixas orfas (F-02).
-- ALTER TABLE fin_baixas_pagar   VALIDATE CONSTRAINT fk_fin_baixas_pagar_parcela;
-- ALTER TABLE fin_baixas_receber VALIDATE CONSTRAINT fk_fin_baixas_receber_parcela;
-- ALTER TABLE memorandos         VALIDATE CONSTRAINT fk_memorandos_funcionario;
-- ALTER TABLE processos          VALIDATE CONSTRAINT fk_processos_pais_destino;
-- ALTER TABLE processos          VALIDATE CONSTRAINT fk_processos_incoterm;
-- ALTER TABLE clientes           VALIDATE CONSTRAINT fk_clientes_pais;
-- ALTER TABLE clientes           VALIDATE CONSTRAINT fk_clientes_moeda_padrao;
-- ALTER TABLE clientes           VALIDATE CONSTRAINT fk_clientes_incoterm_padrao;

-- -----------------------------------------------------------------------------
-- BLOCO 3 - HIGIENE: FK DUPLICADA E INDICES REDUNDANTES (exatos / prefixo de UNIQUE)
-- -----------------------------------------------------------------------------
-- 3.1 [F-06] processos tem DUAS FKs identicas para fatura_agregada_id, com regras diferentes
--     (NO ACTION e SET NULL) nos 4 tenants. Efetivo = SET NULL; a NO ACTION so dobra o trabalho
--     dos triggers de RI em todo UPDATE de processos. Mantem a nomeada fk_processos_fatura_agregada.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_processos_fatura_agregada' AND connamespace = current_schema()::regnamespace)
 AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'processos_fatura_agregada_id_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE processos DROP CONSTRAINT processos_fatura_agregada_id_fkey;
  END IF;
END $$;

-- 3.2 [F-07] indices que sao copia exata ou prefixo de um UNIQUE que ja existe (CONCURRENTLY, autocommit).
--     Cada drop e coberto por outro indice que serve a mesma query E a mesma FK:
DROP INDEX CONCURRENTLY IF EXISTS idx_mic_nfes_saida_nfe_saida_id;        -- copia de idx_mic_nfes_saida_nfe (UNIQUE, nfe_saida_id)
DROP INDEX CONCURRENTLY IF EXISTS idx_vendas_locais_itens_processo_id;    -- copia de idx_vendas_locais_itens_venda (venda_id); nome enganoso
DROP INDEX CONCURRENTLY IF EXISTS idx_due_eventos_due_id;                 -- prefixo de unq_due_eventos (due_id, evento, data_evento)
DROP INDEX CONCURRENTLY IF EXISTS idx_due_itens_due_id;                   -- prefixo de unq_due_itens_seq (due_id, sequencia)
DROP INDEX CONCURRENTLY IF EXISTS idx_mdfe_doc_mdfe;                      -- prefixo de unq_mdfe_doc_chave (mdfe_id, chave)
DROP INDEX CONCURRENTLY IF EXISTS ix_nfe_eventos_nfe_saida;               -- prefixo de ix_nfe_eventos_nfe_tipo_data (nfe_saida_id, tipo, criado_em DESC)
-- 3.3 [F-08] indice parcial de um status que o codigo nao grava mais (PENDING_ACBR: 0 ocorrencias
--     em backend/src, 0 scans nos 4 tenants):
DROP INDEX CONCURRENTLY IF EXISTS idx_nfes_saida_status_pending;

-- -----------------------------------------------------------------------------
-- BLOCO 4 - PROTECAO DA EXCECAO FISCAL (opcional, recomendado)    [F-09]
-- -----------------------------------------------------------------------------
-- nfe_eventos (cancelamento, CC-e) e prova fiscal e hoje some em CASCADE se a linha de
-- nfes_saida for apagada. Os unicos DELETE de nfes_saida no codigo sao a "reserva" de numero
-- (devolucao-emissao.ts:58/264, processos.controller.ts:1978), que nao tem evento. Trocar por
-- NO ACTION faz o banco recusar apagar nota com historico. TESTAR no softhamdev (emitir,
-- reemitir apos rejeicao, devolucao) antes de propagar.
-- DO $$ BEGIN
--   IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'nfe_eventos_nfe_saida_id_fkey' AND connamespace = current_schema()::regnamespace) THEN
--     ALTER TABLE nfe_eventos DROP CONSTRAINT nfe_eventos_nfe_saida_id_fkey;
--     ALTER TABLE nfe_eventos ADD CONSTRAINT nfe_eventos_nfe_saida_id_fkey
--       FOREIGN KEY (nfe_saida_id) REFERENCES nfes_saida(id) ON DELETE NO ACTION NOT VALID;
--     -- ALTER TABLE nfe_eventos VALIDATE CONSTRAINT nfe_eventos_nfe_saida_id_fkey;
--   END IF;
-- END $$;

-- -----------------------------------------------------------------------------
-- BLOCO 5 - [DECISAO DO DONO] NAO EXECUTAR SEM CONFIRMACAO  (tudo comentado)
-- -----------------------------------------------------------------------------
-- 5.1 Baixas orfas do colorado (F-02). Opcoes: (a) manter e documentar; (b) mover para uma
--     tabela de arquivo e apagar; (c) recriar a parcela. NUNCA apagar sem o financeiro olhar:
--     sao R$ 258.806,09 de pagamentos registrados. Listagem para o financeiro:
-- SELECT b.id, b.id_parcela, b.data, b.valor_pago, b.created_at
--   FROM colorado.fin_baixas_pagar b
--  WHERE NOT EXISTS (SELECT 1 FROM colorado.fin_parcelas_pagar p WHERE p.id = b.id_parcela)
--  ORDER BY b.data;
--
-- 5.2 Indices "cheios" que duplicam um UNIQUE PARCIAL (WHERE col IS NOT NULL AND col<>''):
--     mic.idx_mic_numero, crt.idx_crt_numero, clientes.idx_clientes_documento,
--     fornecedores.idx_fornecedores_cnpj, motoristas.idx_motoristas_cpf,
--     transportadoras.idx_transportadoras_cnpj, veiculos.idx_veiculos_placa.
--     NAO sao copia exata: um JOIN por essas colunas (sem constante) nao consegue usar o indice
--     parcial. Economia: ~16-48 kB cada. Recomendacao: MANTER, a menos que se prove (grep) que
--     toda consulta passa constante.
--
-- 5.3 Colunas/tabelas sem uso comprovado (ver relatorio, F-10). Nada a executar agora.
--     Candidatas: processos.vendedor_id (0% preenchido em 328+140 linhas; so e lida como fallback),
--     processos.moeda_id (0%), mic.rota_id / mic.cidade_destino_id / mic.local_origem (0%, nunca
--     escritas pelo app), nfes_saida.pdf_url / xml_url (0 referencias no codigo), tabela despesas
--     (resto do RepOne, 0 linhas nos 4), livro_caixa_* (0 linhas nos 4 tenants), public.cotacoes,
--     cotacoes_log, portos, unidades_medida, empresas (0 referencias no backend).

-- =============================================================================
-- ROLLBACK (desfaz 1 a 4; nao ha nada destrutivo para desfazer)
-- =============================================================================
-- Indices novos (autocommit):
-- DROP INDEX CONCURRENTLY IF EXISTS uq_nfes_saida_numero_export_vivo;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_memorandos_funcionario_id;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_clientes_moeda_padrao_id;
-- DROP INDEX CONCURRENTLY IF EXISTS idx_clientes_incoterm_padrao_id;
-- FKs novas:
-- ALTER TABLE fin_baixas_pagar   DROP CONSTRAINT IF EXISTS fk_fin_baixas_pagar_parcela;
-- ALTER TABLE fin_baixas_receber DROP CONSTRAINT IF EXISTS fk_fin_baixas_receber_parcela;
-- ALTER TABLE memorandos         DROP CONSTRAINT IF EXISTS fk_memorandos_funcionario;
-- ALTER TABLE processos          DROP CONSTRAINT IF EXISTS fk_processos_pais_destino;
-- ALTER TABLE processos          DROP CONSTRAINT IF EXISTS fk_processos_incoterm;
-- ALTER TABLE clientes           DROP CONSTRAINT IF EXISTS fk_clientes_pais;
-- ALTER TABLE clientes           DROP CONSTRAINT IF EXISTS fk_clientes_moeda_padrao;
-- ALTER TABLE clientes           DROP CONSTRAINT IF EXISTS fk_clientes_incoterm_padrao;
-- FK duplicada removida em 3.1 (recria a original):
-- ALTER TABLE processos ADD CONSTRAINT processos_fatura_agregada_id_fkey FOREIGN KEY (fatura_agregada_id) REFERENCES faturas_agregadas(id);
-- Indices removidos em 3.2/3.3 (recriar):
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mic_nfes_saida_nfe_saida_id ON mic_nfes_saida (nfe_saida_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_vendas_locais_itens_processo_id ON vendas_locais_itens (venda_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_due_eventos_due_id ON due_eventos (due_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_due_itens_due_id ON due_itens (due_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mdfe_doc_mdfe ON mdfe_documentos (mdfe_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_nfe_eventos_nfe_saida ON nfe_eventos (nfe_saida_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_nfes_saida_status_pending ON nfes_saida (status) WHERE status = 'PENDING_ACBR';
-- Bloco 4 (se aplicado): recriar a FK com ON DELETE CASCADE.
--
-- VERIFICACAO POS-APLICACAO (so SELECT): FK sem indice deve continuar 0 e nenhum indice INVALID:
-- SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
