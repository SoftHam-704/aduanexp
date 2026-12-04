-- =============================================================================
-- SEED DO CLIPE "Nova DU-E → escolher o CRT → a DU-E vem montada" (fase D) — tenant demoexport
-- (EXPORTADORA ALVORADA DO SUL LTDA, empresa FICTÍCIA de demonstração).
-- Autorização do dono (04/12/2026): "a, pode simular tudo no demoexport". Só para gravar telas do vídeo de vendas.
-- Gerado em 2026-12-04 por gerador (scratchpad gen_clip.ts) com buildNfeExportPayload (NF-e 7501 nº 4) do backend.
--
-- NADA É TRANSMITIDO. Nenhuma chamada a Siscomex/Portal Único/ACBr/SEFAZ — só SQL, só no schema demoexport. Sem DDL.
--   • 3º embarque: processo 4 (DISTRIBUIDORA YVYRÁ PORÃ S.A., memorando 002/2026 — ARGAMASSAS SERRA AZUL),
--     2 itens (AC-III 350 SC + AC-II 150 SC = 10.000 kg), consumo item a item da remessa NF 21655 do produtor,
--     10 paletes, fatura 03/2026, NF-e 7501 nº 4 AUTORIZADA simulada (homologação, SEM acbr_id),
--     MIC BR999000004 (QAT7E52 + QAU1H09, titular RICARDO / en lastre CARLOS) e CRT BR999000003.
--   • SEM DU-E: o CRT BR999000003 aparece em "Nova DU-E" e no KPI "CRTs sem DU-E". A DU-E nasce PELO APP na gravação.
--   • CCT: MIC BR999000004 fica "A manifestar", sem pendência (nenhuma manifestação gravada).
--   • config_due / config_cct NÃO são tocados (travas e ambientes intocados) — a etapa 4 mostra "Registro travado".
--
-- COMO RODAR (primário :12998, NUNCA na réplica):
--   SET search_path TO demoexport, public;  \i db/seed_clip_due_demoexport_2026-12-04.sql
-- Idempotente: ids fixos + ON CONFLICT DO NOTHING; UPDATE com guarda de estado; contadores só avançam. Transação única.
-- =============================================================================
BEGIN;

DO $guard$
BEGIN
  IF pg_is_in_recovery() THEN RAISE EXCEPTION 'ABORTADO: conectado na RÉPLICA (read-only). Rode no primário.'; END IF;
  IF current_schema() IS DISTINCT FROM 'demoexport' THEN
    RAISE EXCEPTION 'ABORTADO: search_path não é demoexport (current_schema = %). Rode: SET search_path TO demoexport, public;', current_schema();
  END IF;
  IF (SELECT regexp_replace(cnpj, '\D', '', 'g') FROM demoexport.config_emitente WHERE singleton LIMIT 1) IS DISTINCT FROM '97200417000130' THEN
    RAISE EXCEPTION 'ABORTADO: config_emitente do schema demoexport não é a da empresa de demonstração.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM demoexport.crt WHERE id = 'e1fd9835-e73e-4866-a80a-21239b3941a4') OR NOT EXISTS (SELECT 1 FROM demoexport.memorandos WHERE id = 'bfe01265-9fc8-4aef-a631-246a68902705') THEN
    RAISE EXCEPTION 'ABORTADO: rode antes as fases A, B e C do demoexport (seed_tenant, seed_embarque, seed_due_cct).';
  END IF;
  IF EXISTS (SELECT 1 FROM demoexport.processos WHERE numero = 4 AND id <> '8d55f473-1881-4079-a2a5-d67e01b04061') OR EXISTS (SELECT 1 FROM demoexport.nfes_saida WHERE numero = 4 AND tipo = 'EXPORTACAO' AND id <> '4f78d774-7b4d-4760-ace6-317f76516e37')
     OR EXISTS (SELECT 1 FROM demoexport.mic WHERE numero = 'BR999000004' AND id <> '04abef83-0b3d-4e9b-a95b-6a1a465194c6') OR EXISTS (SELECT 1 FROM demoexport.crt WHERE numero = 'BR999000003' AND id <> 'c2eae792-4f88-4da0-aff9-0258c63c72c9') THEN
    RAISE EXCEPTION 'ABORTADO: processo 4 / NF-e 4 / MIC BR999000004 / CRT BR999000003 já existem com OUTRO id (criados pelo app?) — confira antes.';
  END IF;
END $guard$;

-- ═════════ FATURA AGREGADA 03/2026 (antes do processo: FK processos.fatura_agregada_id) ═════════
INSERT INTO demoexport.faturas_agregadas (id, numero, data, moeda_id, valor_total, destinatario_id, volumes_total, quantidade_total, peso_bruto, peso_liquido, marcas, especies, observacoes, condicao_pagamento, criado_em, atualizado_em)
  VALUES ('bcb802a4-4fd4-46c1-a332-0f2f656de12d', '03/2026', '2026-12-04', NULL, 16129.8, '2d7db12a-53d1-4639-a011-e80dcf571c20', 10, 500, 10220, 10000, 'SERRA AZUL', 'PALETES', 'MERCADERÍA DE ORIGEN BRASILEÑO.', '100% A 30 DÍAS', '2026-12-04 09:10:00-04', '2026-12-04 09:10:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ PROCESSO 4 (YVYRÁ PORÃ) + ITENS (vínculo do estoque, peso = qTrib em KG) + CONSUMO item a item da NF 21655 + VOLUMES ═════════
INSERT INTO demoexport.processos (id, memorando_id, numero, data, status, cliente_id, transportadora_id, moeda_id, incoterm_id, fatura_agregada_id, observacoes, total_produtos, total_nota, valor_desconto, corredor_codigo, modal, regime, tipo_exportacao, aduana_despacho, aduana_saida, pais_destino_id, numero_nota, veiculo_id, mic, crt, numero_fatura, percentual_desconto, outras_despesas, modalidade_frete, criado_em, atualizado_em)
  VALUES ('8d55f473-1881-4079-a2a5-d67e01b04061', 'bfe01265-9fc8-4aef-a631-246a68902705', 4, '2026-12-04', 'A', '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, 'bcb802a4-4fd4-46c1-a332-0f2f656de12d', NULL, 16129.8, 16129.8, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, 4, '7194b3a7-bdf5-4f24-a4fe-ab351bf70b2d', 'BR999000004', 'BR999000003', '03/2026', 0, 0, '0', '2026-12-04 08:30:00-04', '2026-12-04 10:52:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto)
  VALUES ('d1905565-f069-42ec-a590-72e5c18a16ab', '8d55f473-1881-4079-a2a5-d67e01b04061', 'fa923f54-581d-4f65-a86c-72cb021466df', 1, 1, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', 350, 'SC', 35.532, 12436.2, 'KG', 7000, 1.7766, 7000, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('5ffee77f-fc6e-42c7-a366-8da9e608e39f', 'EXPORT', '6e639671-1a2b-4c9e-a038-c2a48eb61c0f', 'd1905565-f069-42ec-a590-72e5c18a16ab', 350, '2026-12-04 08:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto)
  VALUES ('0c52d92a-dabf-47b7-a1b9-71f49fd6f6d5', '8d55f473-1881-4079-a2a5-d67e01b04061', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 2, 2, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', 150, 'SC', 24.624, 3693.6, 'KG', 3000, 1.2312, 3000, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('0c09fd8c-bcc0-419b-a2d2-4275173559d9', 'EXPORT', 'af04d392-1b34-4eea-af5e-9f9f67b4f928', '0c52d92a-dabf-47b7-a1b9-71f49fd6f6d5', 150, '2026-12-04 08:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processo_volumes (id, processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, criado_em)
  VALUES ('e05cc8ce-d54f-498e-a97e-2cc1465fa895', '8d55f473-1881-4079-a2a5-d67e01b04061', 10, 'PALETES', 'SERRA AZUL', '1/10', 10000, 10220, NULL, 950, '2026-12-04 09:05:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ NF-e 7501 nº 4 SIMULADA (AUTORIZADA, homologação, SEM acbr_id → nenhum endpoint chama a ACBr) ═════════
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('4f78d774-7b4d-4760-ace6-317f76516e37', '8d55f473-1881-4079-a2a5-d67e01b04061', NULL, 'EXPORTACAO', 'AUTORIZADA', NULL, '100', 'homologacao', NULL, NULL, '50261297200417000130550010000000041617304282', 4, 'Autorizado o uso da NF-e', '{"ambiente":"homologacao","infNFe":{"versao":"4.00","ide":{"cUF":50,"cNF":"61730428","natOp":"EXPORTACAO","mod":55,"serie":1,"nNF":4,"dhEmi":"2026-12-04T10:20:00-04:00","tpNF":1,"idDest":3,"cMunFG":"5006606","tpImp":1,"tpEmis":1,"cDV":2,"tpAmb":2,"finNFe":1,"indFinal":0,"indPres":9,"indIntermed":0,"procEmi":0,"verProc":"AduanExp 1.0","NFref":[{"refNFe":"41261172425102000160550010000216551159382046"}]},"emit":{"CNPJ":"97200417000130","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","xFant":"ALVORADA EXPORT","enderEmit":{"xLgr":"RUA DAS PALMEIRAS","nro":"1200","xBairro":"CENTRO","cMun":"5006606","xMun":"PONTA PORÃ","UF":"MS","CEP":"79900000","cPais":"1058","xPais":"BRASIL","fone":"6734000000"},"IE":"280000000","CRT":3},"dest":{"idEstrangeiro":"801239478","xNome":"DISTRIBUIDORA YVYRÁ PORÃ S.A.","indIEDest":9,"enderDest":{"xLgr":"AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA","nro":"1450","xBairro":"CENTRO","cMun":"9999999","xMun":"PEDRO JUAN CABALLERO","UF":"EX","cPais":"5860","xPais":"Paraguai"},"email":"compras@yvyrapora.demo"},"det":[{"nItem":1,"prod":{"cProd":"AC3-20","cEAN":"SEM GTIN","xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","NCM":"32149000","CFOP":"7501","uCom":"SC","qCom":350,"vUnCom":35.532,"vProd":12436.2,"cEANTrib":"SEM GTIN","uTrib":"KG","qTrib":7000,"vUnTrib":1.7766,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261172425102000160550010000216551159382046","qExport":350}}]},"infAdProd":"Qtd. comercial: 350,0000 SC x 35,532 | Qtd. tributavel: 7.000,0000 KG x 1,7766","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}},{"nItem":2,"prod":{"cProd":"AC2-20","cEAN":"SEM GTIN","xProd":"ARGAMASSA COLANTE AC-II CINZA 20KG","NCM":"32149000","CFOP":"7501","uCom":"SC","qCom":150,"vUnCom":24.624,"vProd":3693.6,"cEANTrib":"SEM GTIN","uTrib":"KG","qTrib":3000,"vUnTrib":1.2312,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261172425102000160550010000216551159382046","qExport":150}}]},"infAdProd":"Qtd. comercial: 150,0000 SC x 24,624 | Qtd. tributavel: 3.000,0000 KG x 1,2312","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}}],"total":{"ICMSTot":{"vBC":0,"vICMS":0,"vICMSDeson":0,"vFCP":0,"vBCST":0,"vST":0,"vFCPST":0,"vFCPSTRet":0,"vProd":16129.8,"vFrete":0,"vSeg":0,"vDesc":0,"vII":0,"vIPI":0,"vIPIDevol":0,"vPIS":0,"vCOFINS":0,"vOutro":0,"vNF":16129.8},"IBSCBSTot":{"vBCIBSCBS":0,"gIBS":{"vIBS":0,"vCredPres":0,"vCredPresCondSus":0,"gIBSUF":{"vDif":0,"vDevTrib":0,"vIBSUF":0},"gIBSMun":{"vDif":0,"vDevTrib":0,"vIBSMun":0}},"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0}}},"transp":{"modFrete":0,"transporta":{"CNPJ":"73025360000111","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","xEnder":"AVENIDA INTERNACIONAL, 2800","xMun":"PONTA PORÃ","UF":"MS"},"veicTransp":{"placa":"QAT7E52","UF":"MS"},"reboque":[{"placa":"QAU1H09","UF":"MS"}],"vol":[{"qVol":10,"esp":"PALETES","marca":"SERRA AZUL","nVol":"03/2026","pesoL":10000,"pesoB":10220}]},"pag":{"detPag":[{"indPag":0,"tPag":"90","vPag":0}]},"exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","xContato":"HAMILTON LUIZ R SILVA","email":"contato@softham.com.br","fone":"67996078885"}}}'::jsonb, '2026-12-04 10:22:00-04', '2026-12-04 10:22:07-04')
  ON CONFLICT DO NOTHING;

-- ═════════ CRT BR999000003 (1 MIC) — inserido antes do MIC para o vínculo nascer pronto (mesmo estado final do createCrt) ═════════
INSERT INTO demoexport.crt (id, numero, data, prazo_entrega, memorando_id, cliente_id, transportadora_id, local_emissao, local_responsabilidade, local_entrega, cidade_emissao_id, cidade_transportador_id, cidade_entrega_id, quantidade, peso_bruto, peso_liquido, peso_cubado, moeda_id, valor, valor_declarado, valor_frete, remetente, destinatario, consignatario, notificar, transportador, documentos_anexos, fatura_comercial, registro_exportacao, due, observacoes, frete_forma_pagamento, consignado_a_ordem, criado_em, atualizado_em)
  VALUES ('c2eae792-4f88-4da0-aff9-0258c63c72c9', 'BR999000003', '2026-12-04', '2026-12-06', NULL, '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'PONTA PORÃ - MS / BRASIL', 'PONTA PORÃ - MS / BRASIL', 'PEDRO JUAN CABALLERO - PY / PARAGUAI', 1, 1, 3, '10 PALETES CONFORME DESCRITO NAS NFS: 4, EM ANEXO.', 10220, 10000, NULL, 3, 16129.8, 16129.8, 950, 'EXPORTADORA ALVORADA DO SUL LTDA
RUA DAS PALMEIRAS, 1200 CENTRO
Cep: 79900-000 PONTA PORÃ / MS
CNPJ/MF n°: 97.200.417/0001-30 Insc. Est: 280000000', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.
AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA, 1450 CENTRO
PEDRO JUAN CABALLERO/PY', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.
AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA, 1450 CENTRO
PEDRO JUAN CABALLERO/PY', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.
AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA, 1450 CENTRO
PEDRO JUAN CABALLERO/PY', 'TRANSVALE FRONTEIRA LOGÍSTICA LTDA
AVENIDA INTERNACIONAL, 2800 JARDIM FRONTEIRA
PONTA PORÃ / MS — BRASIL
CNPJ: 73.025.360/0001-11', 'NFs de 4
FACTURA COMERCIAL Nº 03/2026', '03/2026', NULL, NULL, 'MERCADERÍA EN TRÁNSITO POR LA FRONTERA SECA PONTA PORÃ / PEDRO JUAN CABALLERO.', 'PREPAID', false, '2026-12-04 10:50:00-04', '2026-12-04 10:50:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ MIC BR999000004 (caminhão 2: QAT7E52 + QAU1H09) + veículos (cópia congelada) + motoristas ═════════
INSERT INTO demoexport.mic (id, numero, data, data_retorno, local_origem, local_destino, transportadora_id, cliente_id, moeda_id, cidade_destino_id, origem_mercadoria, valor, frete, seguro, tipo_volumes, qtd_volumes, marca_volumes, peso_bruto, peso_liquido, remetente, destinatario, consignatario, capacidade, doc_transporte, transito_aduaneiro, crt_numero, conhecimento, crt_id, fatura_comercial, registro_exportacao, alfandega_origem, alfandega_destino, rota_id, observacoes, tipo_volume_codigo, frete_usd, criado_em, atualizado_em)
  VALUES ('04abef83-0b3d-4e9b-a95b-6a1a465194c6', 'BR999000004', '2026-12-04', NULL, 'PONTA PORÃ - MS', 'Paraguai', '8a965cf7-2815-4c50-a252-10a2bd059eb0', '2d7db12a-53d1-4639-a011-e80dcf571c20', 3, 3, 'BRASILEIRA', 16129.8, 950, NULL, 'PALETES', 10, '10 PALETES CONFORME DESCRITO NAS NFS: 4, EM ANEXO.', 10220, 10000, 'EXPORTADORA ALVORADA DO SUL LTDA', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', NULL, NULL, false, 'BR999000003', 'BR999000003', 'c2eae792-4f88-4da0-aff9-0258c63c72c9', '03/2026', NULL, 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY', NULL, 'NF Nº 4', '99', 175.93, '2026-12-04 10:40:00-04', '2026-12-04 10:50:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_nfes_saida (mic_id, nfe_saida_id)
  VALUES ('04abef83-0b3d-4e9b-a95b-6a1a465194c6', '4f78d774-7b4d-4760-ace6-317f76516e37')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano)
  VALUES ('859e0149-d99b-4a5f-acb9-35c0601a2929', '04abef83-0b3d-4e9b-a95b-6a1a465194c6', 'cavalo', '7194b3a7-bdf5-4f24-a4fe-ab351bf70b2d', 'QAT7E52', 'SCANIA R 450', '2020')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano, lacres)
  VALUES ('069b12c1-ec9c-41a9-abe4-4151b3338b2b', '04abef83-0b3d-4e9b-a95b-6a1a465194c6', 'semi', '167d65c1-d7c4-44ff-a515-6e47335a83ed', 'QAU1H09', 'LIBRELATO SR GRANELEIRO 3E', '2019', ARRAY['AV4471240','AV4471241']::varchar[])
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('96a7a44a-2037-4ba9-ad0e-150b4a6e2c34', '04abef83-0b3d-4e9b-a95b-6a1a465194c6', 'titular', '4aa1f759-7a02-4527-a9cf-8c4153a86b3f', 'RICARDO BENÍTEZ OVIEDO', '4873215', 'CI')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('81a2c513-40ee-42a4-afd5-80592f9fecc1', '04abef83-0b3d-4e9b-a95b-6a1a465194c6', 'en_lastre', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', 'CPF')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.mic_veiculos mv
   SET renavam = v.renavam, chassi = v.chassi, capacidade = v.capacidade, proprietario_nome = v.proprietario_nome,
       proprietario_cpf_cnpj = v.proprietario_cpf_cnpj, proprietario_cidade = v.proprietario_cidade, proprietario_uf = v.proprietario_uf,
       proprietario_pais = v.proprietario_pais, dados_congelados_em = '2026-12-04 10:41:00-04'
  FROM demoexport.veiculos_com_dono v
 WHERE v.id = mv.veiculo_id AND mv.dados_congelados_em IS NULL AND mv.mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';

-- ═════════ NUMERAÇÃO (só avança) ═════════
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 5), atualizado_em = now() WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero < 5;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 5), atualizado_em = now() WHERE tipo_documento_codigo = 'MIC' AND proximo_numero < 5;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 4), atualizado_em = now() WHERE tipo_documento_codigo = 'CRT' AND proximo_numero < 4;

-- ═════════ CONFERÊNCIA (aborta e desfaz tudo se o estado final não for o esperado) ═════════
DO $conf$
DECLARE n int; d int;
BEGIN
  SELECT count(*) INTO n FROM demoexport.itens_processo ip JOIN demoexport.consumo_entrada ce ON ce.item_processo_id = ip.id AND ce.origem = 'EXPORT'
   WHERE ip.processo_id = '8d55f473-1881-4079-a2a5-d67e01b04061' AND ip.peso_liquido > 0 AND ip.quantidade = ce.quantidade;
  IF n <> 2 THEN RAISE EXCEPTION 'CONFERÊNCIA: itens/consumo do processo 4 = % (esperado 2)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.v_saldo_entrada WHERE qtd_em_estoque < 0;
  IF n <> 0 THEN RAISE EXCEPTION 'CONFERÊNCIA: % item(ns) de nota de entrada com saldo NEGATIVO', n; END IF;
  IF (SELECT sum(peso_liquido) FROM demoexport.itens_processo WHERE processo_id = '8d55f473-1881-4079-a2a5-d67e01b04061') IS DISTINCT FROM (SELECT sum(peso_liquido) FROM demoexport.processo_volumes WHERE processo_id = '8d55f473-1881-4079-a2a5-d67e01b04061') THEN
    RAISE EXCEPTION 'CONFERÊNCIA: peso dos itens do processo 4 não fecha com o dos volumes';
  END IF;
  SELECT count(*) INTO n FROM demoexport.nfes_saida WHERE id = '4f78d774-7b4d-4760-ace6-317f76516e37' AND status = 'AUTORIZADA' AND acbr_id IS NULL AND length(chave_acesso) = 44;
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: NF-e 4 não está AUTORIZADA/simulada'; END IF;
  SELECT count(*) INTO n FROM demoexport.mic m JOIN demoexport.mic_nfes_saida mn ON mn.mic_id = m.id
   WHERE m.id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6' AND m.crt_id = 'c2eae792-4f88-4da0-aff9-0258c63c72c9' AND mn.nfe_saida_id = '4f78d774-7b4d-4760-ace6-317f76516e37' AND m.ativo;
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: cadeia NF-e 4 → MIC BR999000004 → CRT BR999000003 incompleta'; END IF;
  SELECT count(*) INTO n FROM demoexport.mic_veiculos WHERE mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6' AND dados_congelados_em IS NOT NULL AND chassi IS NOT NULL;
  IF n <> 2 THEN RAISE EXCEPTION 'CONFERÊNCIA: veículos do MIC BR999000004 sem cópia congelada (%/2)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.mic_manifestacoes_cct WHERE mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';
  IF n <> 0 THEN RAISE EXCEPTION 'CONFERÊNCIA: o MIC BR999000004 não deveria ter manifestação de CCT (%)', n; END IF;
  IF (SELECT registro_habilitado FROM demoexport.config_due WHERE singleton) OR (SELECT manifestacao_habilitada FROM demoexport.config_cct WHERE singleton)
     OR (SELECT ambiente FROM demoexport.config_due WHERE singleton) <> 'validacao' OR (SELECT ambiente FROM demoexport.config_cct WHERE singleton) <> 'validacao' THEN
    RAISE EXCEPTION 'CONFERÊNCIA: travas/ambientes de config_due/config_cct foram alterados — não deveriam';
  END IF;
  -- DU-E: o seed NÃO cria. Se já houver (criada pelo app na gravação), só avisa — reexecutar continua seguro.
  SELECT count(*) INTO d FROM demoexport.due_nfes WHERE nfe_saida_id = '4f78d774-7b4d-4760-ace6-317f76516e37' AND viva;
  IF d > 0 THEN RAISE NOTICE 'Aviso: a NF-e 4 já está em % DU-E viva (criada pelo app) — o CRT BR999000003 não aparece mais como livre.', d; END IF;
  RAISE NOTICE 'demoexport clipe DU-E ok: processo 4 (2 itens, 10000 kg), NF-e 4 AUTORIZADA, MIC BR999000004 → CRT BR999000003, DU-E viva da NF-e 4: %', d;
END $conf$;

COMMIT;

-- ═════════ REVERTER (NÃO roda junto; copie só se o dono pedir). Exclua ANTES, pelo app, a DU-E criada no clipe (se houver). ═════════
-- BEGIN;
--   DELETE FROM demoexport.mic_motoristas  WHERE mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';
--   DELETE FROM demoexport.mic_veiculos    WHERE mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';
--   DELETE FROM demoexport.mic_nfes_saida  WHERE mic_id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';
--   DELETE FROM demoexport.mic             WHERE id = '04abef83-0b3d-4e9b-a95b-6a1a465194c6';
--   DELETE FROM demoexport.crt             WHERE id = 'c2eae792-4f88-4da0-aff9-0258c63c72c9';
--   DELETE FROM demoexport.nfes_saida      WHERE id = '4f78d774-7b4d-4760-ace6-317f76516e37';
--   DELETE FROM demoexport.processo_volumes WHERE id = 'e05cc8ce-d54f-498e-a97e-2cc1465fa895';
--   DELETE FROM demoexport.consumo_entrada WHERE id IN ('5ffee77f-fc6e-42c7-a366-8da9e608e39f', '0c09fd8c-bcc0-419b-a2d2-4275173559d9');
--   DELETE FROM demoexport.itens_processo  WHERE id IN ('d1905565-f069-42ec-a590-72e5c18a16ab', '0c52d92a-dabf-47b7-a1b9-71f49fd6f6d5');
--   DELETE FROM demoexport.processos       WHERE id = '8d55f473-1881-4079-a2a5-d67e01b04061';
--   DELETE FROM demoexport.faturas_agregadas WHERE id = 'bcb802a4-4fd4-46c1-a332-0f2f656de12d';
--   -- numeracao_fiscal NÃO volta (contador só avança; NF-e 5 / MIC 5 / CRT 4 seguem como próximos — inofensivo no demo).
-- COMMIT;

