-- =============================================================================
-- SEED DU-E + CCT (fase C) — tenant demoexport (EXPORTADORA ALVORADA DO SUL LTDA, empresa FICTÍCIA de demonstração)
-- Autorização do dono (04/12/2026): "a, pode simular tudo no demoexport". Só para gravar telas do vídeo de vendas.
-- Gerado em 2026-12-04 por gerador (scratchpad gen_due_cct.ts) com as funções do backend:
--   buildNfeExportPayload (NF-e 7501 nº 3) · montarXmlInput + buildDueXml (xml_enviado das DU-E, como o registrarDue)
--   montarManifestacao + buildCctManifestacaoXml (xml_enviado da manifestação do MIC BR999000001, como o manifestarUm).
--
-- NADA É TRANSMITIDO. Nenhuma chamada a Siscomex/Portal Único/ACBr/SEFAZ — só SQL, só no schema demoexport.
--   • DU-E 26BR9990000001 (CRT BR999000001) → AVERBADA_SEM_DIVERGENCIA, canal VERDE, linha do tempo 03/12.
--   • 2º embarque (processo 3, COMERCIAL ARASÁ): NF-e 7501 nº 3 AUTORIZADA simulada (homologação, SEM acbr_id),
--     fatura 02/2026, MIC BR999000003, CRT BR999000002, DU-E 26BR9990000002 → DESEMBARACADA ("aguardando averbação").
--   • CCT: MIC BR999000001 MANIFESTADA (validação, simulada); MIC BR999000002 sem pendência (tara do QAU1H09 +
--     chave TRANSPORT de validação da TRANSVALE); MIC BR999000003 "A manifestar".
--
-- ⚠ AMBIENTE DAS DU-E = 'producao' (decisão consciente, ver relatório): a lista/KPIs da DU-E só pintam teal e só
--   contam DU-E de produção ("teste não conta"). config_due.ambiente, config_due.registro_habilitado,
--   config_cct.ambiente e config_cct.manifestacao_habilitada NÃO são tocados (travas continuam desligadas).
--   Efeito colateral conhecido: o cron consultar-dues (09:30 UTC, só produção) vai TENTAR consultar a DU-E 2
--   (e a 1, a partir de 11/12) e para em "problema de credencial" ANTES de qualquer rede (o demoexport não tem
--   chave IMPEXP nem certificado) — só uma linha de falha no log. Para desfazer, ver o bloco REVERTER no fim.
-- CHAVE TRANSPORT da TRANSVALE: secret_cifrado NÃO decifrável de propósito ("Testar"/"Manifestar" falham no
--   decryptSecret, antes de autenticar) — a tela mostra "Configurada", mas nada consegue usá-la.
--
-- COMO RODAR (primário :12998, NUNCA na réplica):
--   SET search_path TO demoexport, public;  \i db/seed_due_cct_demoexport_2026-12-04.sql
-- Idempotente: ids fixos + ON CONFLICT DO NOTHING; UPDATEs com guarda de estado; contadores só avançam. Transação única.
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
  IF NOT EXISTS (SELECT 1 FROM demoexport.due WHERE id = '12e855a0-bba4-4d67-a891-27ca61d8e8d7') OR NOT EXISTS (SELECT 1 FROM demoexport.processos WHERE id = '35302967-60bf-4959-a1a1-087e5ed6e9ab') THEN
    RAISE EXCEPTION 'ABORTADO: rode antes as fases A e B (seed_tenant + seed_embarque do demoexport).';
  END IF;
END $guard$;

-- ═════════ CONFIGURAÇÃO — URF/recinto da DU-E (Ponta Porã, mesmos códigos de public.cct_rotas PP_PJC) e padrões do CCT. TRAVAS INTOCADAS ═════════
UPDATE demoexport.config_due
   SET urf_despacho = COALESCE(urf_despacho, '0147800'), recinto_despacho = COALESCE(recinto_despacho, '1941902'),
       urf_embarque = COALESCE(urf_embarque, '0147800'), recinto_embarque = COALESCE(recinto_embarque, '1941902'), atualizado_em = now()
 WHERE singleton AND (urf_despacho IS NULL OR recinto_despacho IS NULL OR urf_embarque IS NULL OR recinto_embarque IS NULL);
UPDATE demoexport.config_cct
   SET tipo_volume_padrao = COALESCE(tipo_volume_padrao, '99'), frete_forma_pagamento_padrao = COALESCE(frete_forma_pagamento_padrao, 'PREPAID'),
       consignado_a_ordem_padrao = COALESCE(consignado_a_ordem_padrao, false), atualizado_em = now()
 WHERE singleton AND (tipo_volume_padrao IS NULL OR frete_forma_pagamento_padrao IS NULL OR consignado_a_ordem_padrao IS NULL);

-- ═════════ PROCESSOS 1 e 2 — numero_nota (o que o emitirNfe grava; faltou na fase B) ═════════
UPDATE demoexport.processos SET numero_nota = 1 WHERE id = '24870079-1c1a-40ab-a95a-9e6c8270dd0b' AND numero_nota IS NULL;
UPDATE demoexport.processos SET numero_nota = 2 WHERE id = '7a52e68d-d20b-4769-ab5c-c126e9916980' AND numero_nota IS NULL;

-- ═════════ 2º EMBARQUE — processo 3 (COMERCIAL ARASÁ): transporte, volumes, fatura 02/2026 ═════════
UPDATE demoexport.processos
   SET transportadora_id = '8a965cf7-2815-4c50-a252-10a2bd059eb0', veiculo_id = 'd918b36c-fe81-4eb7-a31d-d62803261f26', aduana_despacho = 'PONTA PORÃ - MS', aduana_saida = 'PONTA PORÃ - MS',
       observacoes = NULL, atualizado_em = '2026-12-03 15:05:00-04'
 WHERE id = '35302967-60bf-4959-a1a1-087e5ed6e9ab' AND transportadora_id IS NULL;
INSERT INTO demoexport.processo_volumes (id, processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, criado_em)
  VALUES ('abf0d1cd-89d6-4576-aa1b-adfe1f704176', '35302967-60bf-4959-a1a1-087e5ed6e9ab', 12, 'PALETES', 'VALE DOURADO', '1/12', 11040, 11304, NULL, 950, '2026-12-03 15:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.faturas_agregadas (id, numero, data, moeda_id, valor_total, destinatario_id, volumes_total, quantidade_total, peso_bruto, peso_liquido, marcas, especies, observacoes, condicao_pagamento, criado_em, atualizado_em)
  VALUES ('fa7c04f5-8cf8-4d3f-a313-9f7f3dafc276', '02/2026', '2026-12-03', NULL, 33518.18, '0f2ceb36-ec53-4fa9-a668-69279533226e', 12, 350, 11304, 11040, 'VALE DOURADO', 'PALETES', 'MERCADERÍA DE ORIGEN BRASILEÑO.', '100% A 30 DÍAS', '2026-12-03 15:20:00-04', '2026-12-03 15:20:00-04')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.processos SET numero_fatura = '02/2026', fatura_agregada_id = 'fa7c04f5-8cf8-4d3f-a313-9f7f3dafc276' WHERE id = '35302967-60bf-4959-a1a1-087e5ed6e9ab' AND fatura_agregada_id IS NULL;

-- ═════════ NF-e 7501 nº 3 SIMULADA (AUTORIZADA, homologação, SEM acbr_id → nenhum endpoint chama a ACBr) ═════════
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('3ed6f27f-5b9b-4aab-ae7b-def8054cd5a3', '35302967-60bf-4959-a1a1-087e5ed6e9ab', NULL, 'EXPORTACAO', 'AUTORIZADA', NULL, '100', 'homologacao', NULL, NULL, '50261297200417000130550010000000031264819370', 3, 'Autorizado o uso da NF-e', '{"ambiente":"homologacao","infNFe":{"versao":"4.00","ide":{"cUF":50,"cNF":"26481937","natOp":"EXPORTACAO","mod":55,"serie":1,"nNF":3,"dhEmi":"2026-12-03T15:40:00-04:00","tpNF":1,"idDest":3,"cMunFG":"5006606","tpImp":1,"tpEmis":1,"cDV":0,"tpAmb":2,"finNFe":1,"indFinal":0,"indPres":9,"indIntermed":0,"procEmi":0,"verProc":"AduanExp 1.0","NFref":[{"refNFe":"42261178842608000150550010000539021903712640"}]},"emit":{"CNPJ":"97200417000130","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","xFant":"ALVORADA EXPORT","enderEmit":{"xLgr":"RUA DAS PALMEIRAS","nro":"1200","xBairro":"CENTRO","cMun":"5006606","xMun":"PONTA PORÃ","UF":"MS","CEP":"79900000","cPais":"1058","xPais":"BRASIL","fone":"6734000000"},"IE":"280000000","CRT":3},"dest":{"idEstrangeiro":"800984129","xNome":"COMERCIAL ARASÁ S.R.L.","indIEDest":9,"enderDest":{"xLgr":"CALLE MARISCAL LÓPEZ","nro":"870","xBairro":"JARDÍN AURORA","cMun":"9999999","xMun":"PEDRO JUAN CABALLERO","UF":"EX","cPais":"5860","xPais":"Paraguai"},"email":"importacion@arasa.demo"},"det":[{"nItem":1,"prod":{"cProd":"PA6060AC","cEAN":"SEM GTIN","xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","NCM":"69072100","CFOP":"7501","uCom":"CX","qCom":200,"vUnCom":81.0391,"vProd":16207.82,"cEANTrib":"SEM GTIN","uTrib":"M2","qTrib":288,"vUnTrib":56.277153,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"42261178842608000150550010000539021903712640","qExport":200}}]},"infAdProd":"Qtd. comercial: 200,0000 CX x 81,0391 | Qtd. tributavel: 288,0000 M2 x 56,277153","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}},{"nItem":2,"prod":{"cProd":"PP8080PL","cEAN":"SEM GTIN","xProd":"PORCELANATO 80X80 POLIDO BRANCO GELO","NCM":"69072100","CFOP":"7501","uCom":"CX","qCom":150,"vUnCom":115.4024,"vProd":17310.36,"cEANTrib":"SEM GTIN","uTrib":"M2","qTrib":192,"vUnTrib":90.158125,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"42261178842608000150550010000539021903712640","qExport":150}}]},"infAdProd":"Qtd. comercial: 150,0000 CX x 115,4024 | Qtd. tributavel: 192,0000 M2 x 90,158125","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}}],"total":{"ICMSTot":{"vBC":0,"vICMS":0,"vICMSDeson":0,"vFCP":0,"vBCST":0,"vST":0,"vFCPST":0,"vFCPSTRet":0,"vProd":33518.18,"vFrete":0,"vSeg":0,"vDesc":0,"vII":0,"vIPI":0,"vIPIDevol":0,"vPIS":0,"vCOFINS":0,"vOutro":0,"vNF":33518.18},"IBSCBSTot":{"vBCIBSCBS":0,"gIBS":{"vIBS":0,"vCredPres":0,"vCredPresCondSus":0,"gIBSUF":{"vDif":0,"vDevTrib":0,"vIBSUF":0},"gIBSMun":{"vDif":0,"vDevTrib":0,"vIBSMun":0}},"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0}}},"transp":{"modFrete":0,"transporta":{"CNPJ":"73025360000111","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","xEnder":"AVENIDA INTERNACIONAL, 2800","xMun":"PONTA PORÃ","UF":"MS"},"veicTransp":{"placa":"RVA4C17","UF":"MS"},"reboque":[{"placa":"RVB2F38","UF":"MS"}],"vol":[{"qVol":12,"esp":"PALETES","marca":"VALE DOURADO","nVol":"02/2026","pesoL":11040,"pesoB":11304}]},"pag":{"detPag":[{"indPag":0,"tPag":"90","vPag":0}]},"exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","xContato":"HAMILTON LUIZ R SILVA","email":"contato@softham.com.br","fone":"67996078885"}}}'::jsonb, '2026-12-03 15:42:00-04', '2026-12-03 15:42:09-04')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.processos SET numero_nota = 3 WHERE id = '35302967-60bf-4959-a1a1-087e5ed6e9ab' AND numero_nota IS NULL;

-- ═════════ MIC BR999000003 (caminhão 1, 2ª viagem) + veículos (cópia congelada) + motoristas ═════════
INSERT INTO demoexport.mic (id, numero, data, data_retorno, local_origem, local_destino, transportadora_id, cliente_id, moeda_id, cidade_destino_id, origem_mercadoria, valor, frete, seguro, tipo_volumes, qtd_volumes, marca_volumes, peso_bruto, peso_liquido, remetente, destinatario, consignatario, capacidade, doc_transporte, transito_aduaneiro, crt_numero, conhecimento, crt_id, fatura_comercial, registro_exportacao, alfandega_origem, alfandega_destino, rota_id, observacoes, tipo_volume_codigo, frete_usd, criado_em, atualizado_em)
  VALUES ('2e250ae9-f7a3-45e7-a445-68e70011d9aa', 'BR999000003', '2026-12-04', NULL, 'PONTA PORÃ - MS', 'Paraguai', '8a965cf7-2815-4c50-a252-10a2bd059eb0', '0f2ceb36-ec53-4fa9-a668-69279533226e', 3, 3, 'BRASILEIRA', 33518.18, 950, NULL, 'PALETES', 12, '12 PALETES CONFORME DESCRITO NAS NFS: 3, EM ANEXO.', 11304, 11040, 'EXPORTADORA ALVORADA DO SUL LTDA', 'COMERCIAL ARASÁ S.R.L.', 'COMERCIAL ARASÁ S.R.L.', NULL, NULL, false, 'BR999000002', 'BR999000002', NULL, '02/2026', NULL, 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY', NULL, 'NF Nº 3', '99', 175.93, '2026-12-04 07:05:00-04', '2026-12-04 07:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_nfes_saida (mic_id, nfe_saida_id)
  VALUES ('2e250ae9-f7a3-45e7-a445-68e70011d9aa', '3ed6f27f-5b9b-4aab-ae7b-def8054cd5a3')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano)
  VALUES ('7f99c084-d76d-404c-aaa6-71e3a1cff916', '2e250ae9-f7a3-45e7-a445-68e70011d9aa', 'cavalo', 'd918b36c-fe81-4eb7-a31d-d62803261f26', 'RVA4C17', 'VOLVO FH 540', '2021')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano, lacres)
  VALUES ('f5077a31-b6e3-40c4-afe2-2afc1c2c7542', '2e250ae9-f7a3-45e7-a445-68e70011d9aa', 'semi', '37459cbc-f55f-42e4-a622-a5a377000b7c', 'RVB2F38', 'RANDON SR SIDER 3E', '2020', ARRAY['AV4471231','AV4471232']::varchar[])
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('ad03047f-6a41-4421-a486-8d4afdf0236c', '2e250ae9-f7a3-45e7-a445-68e70011d9aa', 'titular', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', 'CPF')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('ea3528a8-f698-481e-a57d-271cd479bc35', '2e250ae9-f7a3-45e7-a445-68e70011d9aa', 'en_lastre', '4aa1f759-7a02-4527-a9cf-8c4153a86b3f', 'RICARDO BENÍTEZ OVIEDO', '4873215', 'CI')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.mic_veiculos mv
   SET renavam = v.renavam, chassi = v.chassi, capacidade = v.capacidade, proprietario_nome = v.proprietario_nome,
       proprietario_cpf_cnpj = v.proprietario_cpf_cnpj, proprietario_cidade = v.proprietario_cidade, proprietario_uf = v.proprietario_uf,
       proprietario_pais = v.proprietario_pais, dados_congelados_em = '2026-12-04 07:08:00-04'
  FROM demoexport.veiculos_com_dono v
 WHERE v.id = mv.veiculo_id AND mv.dados_congelados_em IS NULL AND mv.mic_id = '2e250ae9-f7a3-45e7-a445-68e70011d9aa';

-- ═════════ CRT BR999000002 (1 MIC) — vínculo = o mesmo UPDATE do createCrt ═════════
INSERT INTO demoexport.crt (id, numero, data, prazo_entrega, memorando_id, cliente_id, transportadora_id, local_emissao, local_responsabilidade, local_entrega, cidade_emissao_id, cidade_transportador_id, cidade_entrega_id, quantidade, peso_bruto, peso_liquido, peso_cubado, moeda_id, valor, valor_declarado, valor_frete, remetente, destinatario, consignatario, notificar, transportador, documentos_anexos, fatura_comercial, registro_exportacao, due, observacoes, frete_forma_pagamento, consignado_a_ordem, criado_em, atualizado_em)
  VALUES ('e1fd9835-e73e-4866-a80a-21239b3941a4', 'BR999000002', '2026-12-04', '2026-12-06', NULL, '0f2ceb36-ec53-4fa9-a668-69279533226e', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'PONTA PORÃ - MS / BRASIL', 'PONTA PORÃ - MS / BRASIL', 'PEDRO JUAN CABALLERO - PY / PARAGUAI', 1, 1, 3, '12 PALETES CONFORME DESCRITO NAS NFS: 3, EM ANEXO.', 11304, 11040, NULL, 3, 33518.18, 33518.18, 950, 'EXPORTADORA ALVORADA DO SUL LTDA
RUA DAS PALMEIRAS, 1200 CENTRO
Cep: 79900-000 PONTA PORÃ / MS
CNPJ/MF n°: 97.200.417/0001-30 Insc. Est: 280000000', 'COMERCIAL ARASÁ S.R.L.
CALLE MARISCAL LÓPEZ, 870 JARDÍN AURORA
PEDRO JUAN CABALLERO/PY', 'COMERCIAL ARASÁ S.R.L.
CALLE MARISCAL LÓPEZ, 870 JARDÍN AURORA
PEDRO JUAN CABALLERO/PY', 'COMERCIAL ARASÁ S.R.L.
CALLE MARISCAL LÓPEZ, 870 JARDÍN AURORA
PEDRO JUAN CABALLERO/PY', 'TRANSVALE FRONTEIRA LOGÍSTICA LTDA
AVENIDA INTERNACIONAL, 2800 JARDIM FRONTEIRA
PONTA PORÃ / MS — BRASIL
CNPJ: 73.025.360/0001-11', 'NFs de 3
FACTURA COMERCIAL Nº 02/2026', '02/2026', NULL, NULL, 'MERCADERÍA EN TRÁNSITO POR LA FRONTERA SECA PONTA PORÃ / PEDRO JUAN CABALLERO.', 'PREPAID', false, '2026-12-04 07:15:00-04', '2026-12-04 07:15:00-04')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.mic SET crt_id = 'e1fd9835-e73e-4866-a80a-21239b3941a4', conhecimento = 'BR999000002', crt_numero = 'BR999000002' WHERE id = '2e250ae9-f7a3-45e7-a445-68e70011d9aa' AND crt_id IS NULL;
UPDATE demoexport.processos SET crt = 'BR999000002', mic = 'BR999000003' WHERE id = '35302967-60bf-4959-a1a1-087e5ed6e9ab' AND crt IS NULL;

-- ═════════ DU-E do CRT BR999000002 — rascunho (mesma montagem do createDue); o "registro" vem no bloco seguinte ═════════
INSERT INTO demoexport.due (id, processo_id, nfe_saida_id, ambiente, status, numero, declarante_cnpj, moeda, crt_id, criado_em, atualizado_em)
  VALUES ('5859321d-c571-429f-ac68-3f4245618bcc', NULL, NULL, 'validacao', 'RASCUNHO', NULL, '97200417000130', 'USD', 'e1fd9835-e73e-4866-a80a-21239b3941a4', '2026-12-04 07:30:00-04', '2026-12-04 07:36:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_nfes (due_id, nfe_saida_id, processo_id, criado_em)
  VALUES ('5859321d-c571-429f-ac68-3f4245618bcc', '3ed6f27f-5b9b-4aab-ae7b-def8054cd5a3', '35302967-60bf-4959-a1a1-087e5ed6e9ab', '2026-12-04 07:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('aba30880-a207-4def-ad22-833079019071', '5859321d-c571-429f-ac68-3f4245618bcc', 1, 'e8e4edc9-8f88-489c-adc6-4f63a7b45ad3', 1, '69072100', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', 3001.45, 3001.45, 6624, 288, 'PY', NULL, '3ed6f27f-5b9b-4aab-ae7b-def8054cd5a3', ARRAY['80000']::varchar[], '2026-12-04 07:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('c08dfbd2-2c93-482d-a633-5dcfdc8960ad', '5859321d-c571-429f-ac68-3f4245618bcc', 2, '788b0918-a65d-4521-ab7a-074bffdfe396', 2, '69072100', 'PORCELANATO 80X80 POLIDO BRANCO GELO', 3205.62, 3205.62, 4416, 192, 'PY', NULL, '3ed6f27f-5b9b-4aab-ae7b-def8054cd5a3', ARRAY['80000']::varchar[], '2026-12-04 07:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, nota_entrada_id)
  VALUES ('c288a0a1-f635-4af0-a05a-27525cdf69bb', '5859321d-c571-429f-ac68-3f4245618bcc', NULL, 'REMESSA', '42261178842608000150550010000539021903712640', '78842608000150', '8d0e0840-b04f-467f-a67e-a27ef321d479')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('106bb9f8-2fd2-4a62-a3d6-495aebd52078', '5859321d-c571-429f-ac68-3f4245618bcc', 'aba30880-a207-4def-ad22-833079019071', 'REMESSA', '42261178842608000150550010000539021903712640', '78842608000150', 1, 288, '8d0e0840-b04f-467f-a67e-a27ef321d479')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('12f4f5ea-6bb2-4d93-a16d-814c8e5c967b', '5859321d-c571-429f-ac68-3f4245618bcc', 'c08dfbd2-2c93-482d-a633-5dcfdc8960ad', 'REMESSA', '42261178842608000150550010000539021903712640', '78842608000150', 2, 192, '8d0e0840-b04f-467f-a67e-a27ef321d479')
  ON CONFLICT DO NOTHING;

-- ═════════ CCT — tara do semirreboque QAU1H09 (pendência resolvida) + chave TRANSPORT de VALIDAÇÃO da TRANSVALE (não decifrável de propósito) ═════════
UPDATE demoexport.veiculos SET tara_kg = 7600, descricao = 'SEMIRREBOQUE GRANELEIRO 3 EIXOS'
 WHERE id = '167d65c1-d7c4-44ff-a515-6e47335a83ed' AND tara_kg IS NULL;
INSERT INTO demoexport.transportadora_chaves_portal (transportadora_id, ambiente, client_id, secret_cifrado, cpf_titular, expira_em, criado_em, atualizada_em)
  VALUES ('8a965cf7-2815-4c50-a252-10a2bd059eb0', 'validacao', 'DEMO-TRANSVALE-VAL-7F3A1C', 'SIMULACAO-DEMOEXPORT-SEM-SEGREDO', '61520843771', '2027-11-30', '2026-12-03 11:20:00-04', '2026-12-03 11:20:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ NUMERAÇÃO (só avança) ═════════
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 4), atualizado_em = now() WHERE tipo_documento_codigo = 'MIC' AND proximo_numero < 4;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 3), atualizado_em = now() WHERE tipo_documento_codigo = 'CRT' AND proximo_numero < 3;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 4), atualizado_em = now() WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero < 4;

-- ═════════ DU-E 26BR9990000001 — CRT BR999000001 → AVERBADA (xml_enviado = buildDueXml do rascunho, como o registrarDue) ═════════
UPDATE demoexport.due
   SET status = 'AVERBADA_SEM_DIVERGENCIA', numero = '26BR9990000001', ruc = '6BR972004172DEMO0000000000000000001', ambiente = 'producao', canal = 'VERDE',
       xml_enviado = COALESCE(xml_enviado, '<?xml version="1.0" encoding="UTF-8"?>
<Declaration xmlns:ds="urn:wco:datamodel:WCO:GoodsDeclaration_DS:1" xmlns="urn:wco:datamodel:WCO:GoodsDeclaration:1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:wco:datamodel:WCO:GoodsDeclaration:1 GoodsDeclaration_1p0_DUE.xsd ">
  <DeclarationNFe>
    <DeclarationOffice>
      <ID listID="token">0147800</ID>
      <Warehouse>
        <ID>1941902</ID>
        <TypeCode>281</TypeCode>
      </Warehouse>
    </DeclarationOffice>
    <AdditionalInformation>
      <StatementCode>1001</StatementCode>
      <StatementTypeCode>CUS</StatementTypeCode>
    </AdditionalInformation>
    <CurrencyExchange>
      <CurrencyTypeCode>USD</CurrencyTypeCode>
    </CurrencyExchange>
    <Declarant>
      <ID schemeID="token">97200417000130</ID>
    </Declarant>
    <ExitOffice>
      <ID>0147800</ID>
      <Warehouse>
        <ID>1941902</ID>
        <TypeCode>281</TypeCode>
      </Warehouse>
    </ExitOffice>
    <GoodsShipment>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">6036.24</CustomsValueAmount>
        <SequenceNumeric>0001</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>604.8000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>PORCELANATO 60X60 ACETINADO BEGE AREIA</Description>
          <ValueAmount schemeID="token">6036.24</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>1</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>1</SequenceNumeric>
              <InvoiceIdentificationID>42260778842608000150550010000482131318405724</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">604.8000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>13910.4000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">8181.60</CustomsValueAmount>
        <SequenceNumeric>0002</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>512.0000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>PORCELANATO 80X80 POLIDO BRANCO GELO</Description>
          <ValueAmount schemeID="token">8181.60</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>2</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>1</SequenceNumeric>
              <InvoiceIdentificationID>42260978842608000150550010000511771625190378</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">400.0000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>11776.0000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <Invoice>
        <ID schemeID="token">50261297200417000130550010000000011582046175</ID>
        <TypeCode>388</TypeCode>
        <ReferencedInvoice>
          <ID>42260778842608000150550010000482131318405724</ID>
          <TypeCode>REM</TypeCode>
          <Submitter>
            <ID schemeID="token">78842608000150</ID>
          </Submitter>
        </ReferencedInvoice>
        <ReferencedInvoice>
          <ID>42260978842608000150550010000511771625190378</ID>
          <TypeCode>REM</TypeCode>
          <Submitter>
            <ID schemeID="token">78842608000150</ID>
          </Submitter>
        </ReferencedInvoice>
      </Invoice>
      <TradeTerms>
        <ConditionCode>CPT</ConditionCode>
      </TradeTerms>
    </GoodsShipment>
    <GoodsShipment>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">4550.00</CustomsValueAmount>
        <SequenceNumeric>0003</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>14000.0000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>ARGAMASSA COLANTE AC-III CINZA 20KG</Description>
          <ValueAmount schemeID="token">4550.00</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>1</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>1</SequenceNumeric>
              <InvoiceIdentificationID>41261072425102000160550010000204181472058160</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">14000.0000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>14000.0000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">2736.00</CustomsValueAmount>
        <SequenceNumeric>0004</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>12000.0000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>ARGAMASSA COLANTE AC-II CINZA 20KG</Description>
          <ValueAmount schemeID="token">2736.00</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>2</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>1</SequenceNumeric>
              <InvoiceIdentificationID>41261172425102000160550010000216551159382046</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">12000.0000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>12000.0000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <Invoice>
        <ID schemeID="token">50261297200417000130550010000000021739150480</ID>
        <TypeCode>388</TypeCode>
        <ReferencedInvoice>
          <ID>41261072425102000160550010000204181472058160</ID>
          <TypeCode>REM</TypeCode>
          <Submitter>
            <ID schemeID="token">72425102000160</ID>
          </Submitter>
        </ReferencedInvoice>
        <ReferencedInvoice>
          <ID>41261172425102000160550010000216551159382046</ID>
          <TypeCode>REM</TypeCode>
          <Submitter>
            <ID schemeID="token">72425102000160</ID>
          </Submitter>
        </ReferencedInvoice>
      </Invoice>
      <TradeTerms>
        <ConditionCode>CPT</ConditionCode>
      </TradeTerms>
    </GoodsShipment>
  </DeclarationNFe>
</Declaration>'),
       json_retorno = COALESCE(json_retorno, '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","due":"26BR9990000001","ruc":"6BR972004172DEMO0000000000000000001","chaveDeAcesso":"26DEMO90000001","message":"Operação realizada com sucesso","date":"2026-12-03T11:15:22-03:00"}'::jsonb),
       json_consulta = '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","numero":"26BR9990000001","chaveDeAcesso":"26DEMO90000001","ruc":"6BR972004172DEMO0000000000000000001","situacao":"AVERBADA_SEM_DIVERGENCIA","canal":"VERDE","tipo":"NOTA_FISCAL_ELETRONICA","dataDeRegistro":"2026-12-03T11:15:22.000-0300","dataDoAcd":"2026-12-03T14:20:03.000-0300","dataDoDesembaraco":"2026-12-03T14:20:18.000-0300","dataDoCCE":"2026-12-03T16:40:27.000-0300","dataDaAverbacao":"2026-12-03T16:40:31.000-0300","bloqueio":false,"impedidoDeEmbarque":false,"exigenciaAtiva":false,"situacaoDoTratamentoAdministrativo":"DISPENSADO","situacoesDaCarga":[{"codigo":3,"descricao":"Carga Completamente Exportada","cargaOperada":true}],"eventosDoHistorico":[{"dataEHoraDoEvento":"2026-12-03T11:15:22.418-0300","evento":"Registro","responsavel":"OPERADOR DEMO","informacoesAdicionais":"Origem: serviço"},{"dataEHoraDoEvento":"2026-12-03T12:41:07.235-0300","evento":"Manifestação de dados de embarque - Veículo RVA4C17","responsavel":"OPERADOR DEMO"},{"dataEHoraDoEvento":"2026-12-03T14:20:03.561-0300","evento":"Apresentação para despacho","responsavel":"SISTEMA"},{"dataEHoraDoEvento":"2026-12-03T14:20:16.679-0300","evento":"Liberação sem conferência aduaneira","responsavel":"SISTEMA","informacoesAdicionais":"Canal Verde"},{"dataEHoraDoEvento":"2026-12-03T14:20:18.177-0300","evento":"Desembaraço","responsavel":"SISTEMA"},{"dataEHoraDoEvento":"2026-12-03T16:05:42.296-0300","evento":"Entrega de carga - URF 147800 | RA 1941902","responsavel":"OPERADOR DEMO"},{"dataEHoraDoEvento":"2026-12-03T16:18:09.280-0300","evento":"Entrega de carga - URF 147800 | RA 1941902","responsavel":"OPERADOR DEMO"},{"dataEHoraDoEvento":"2026-12-03T16:40:27.148-0300","evento":"Carga Completamente Exportada","responsavel":"SISTEMA","informacoesAdicionais":"Embarque da carga para o exterior: 03/12/2026"},{"dataEHoraDoEvento":"2026-12-03T16:40:31.054-0300","evento":"Averbação","responsavel":"SISTEMA"}],"itens":[{"ncm":{"codigo":"69072100","unidadeMedidaEstatistica":"METRO QUADRADO"},"quantidadeNaUnidadeEstatistica":604.8,"numero":1,"pesoLiquidoTotal":13910.4,"valorDaMercadoriaNaCondicaoDeVenda":6036.24,"valorDaMercadoriaNoLocalDeEmbarque":6036.24,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":1,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000011582046175","modelo":"55","serie":1,"numeroDoDocumento":1},"cfop":7501,"descricao":"PORCELANATO 60X60 ACETINADO BEGE AREIA","quantidadeEstatistica":604.8,"ncm":{"codigo":"69072100"}}},{"ncm":{"codigo":"69072100","unidadeMedidaEstatistica":"METRO QUADRADO"},"quantidadeNaUnidadeEstatistica":512,"numero":2,"pesoLiquidoTotal":11776,"valorDaMercadoriaNaCondicaoDeVenda":8181.6,"valorDaMercadoriaNoLocalDeEmbarque":8181.6,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":2,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000011582046175","modelo":"55","serie":1,"numeroDoDocumento":1},"cfop":7501,"descricao":"PORCELANATO 80X80 POLIDO BRANCO GELO","quantidadeEstatistica":512,"ncm":{"codigo":"69072100"}}},{"ncm":{"codigo":"32149000","unidadeMedidaEstatistica":"QUILOGRAMA LIQUIDO"},"quantidadeNaUnidadeEstatistica":14000,"numero":3,"pesoLiquidoTotal":14000,"valorDaMercadoriaNaCondicaoDeVenda":4550,"valorDaMercadoriaNoLocalDeEmbarque":4550,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":1,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000021739150480","modelo":"55","serie":1,"numeroDoDocumento":2},"cfop":7501,"descricao":"ARGAMASSA COLANTE AC-III CINZA 20KG","quantidadeEstatistica":14000,"ncm":{"codigo":"32149000"}}},{"ncm":{"codigo":"32149000","unidadeMedidaEstatistica":"QUILOGRAMA LIQUIDO"},"quantidadeNaUnidadeEstatistica":12000,"numero":4,"pesoLiquidoTotal":12000,"valorDaMercadoriaNaCondicaoDeVenda":2736,"valorDaMercadoriaNoLocalDeEmbarque":2736,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":2,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000021739150480","modelo":"55","serie":1,"numeroDoDocumento":2},"cfop":7501,"descricao":"ARGAMASSA COLANTE AC-II CINZA 20KG","quantidadeEstatistica":12000,"ncm":{"codigo":"32149000"}}}]}'::jsonb, motivo_rejeicao = NULL,
       data_registro = '2026-12-03T11:15:22-03:00', data_desembaraco = '2026-12-03T14:20:18-03:00', data_averbacao = '2026-12-03T16:40:31-03:00', atualizado_em = '2026-12-04 06:31:04-04'
 WHERE id = '12e855a0-bba4-4d67-a891-27ca61d8e8d7' AND status = 'RASCUNHO' AND numero IS NULL;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('e3316388-0534-4452-a6fc-2e013d7bd4f8', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Registro', NULL, NULL, 'Origem: serviço', 'OPERADOR DEMO', 'CONSULTA', '2026-12-03T11:15:22.418-03:00', '{"dataEHoraDoEvento":"2026-12-03T11:15:22.418-0300","evento":"Registro","responsavel":"OPERADOR DEMO","informacoesAdicionais":"Origem: serviço"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('33c52e1b-dab4-41ad-a6ad-e73914891189', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Manifestação de dados de embarque - Veículo RVA4C17', NULL, NULL, NULL, 'OPERADOR DEMO', 'CONSULTA', '2026-12-03T12:41:07.235-03:00', '{"dataEHoraDoEvento":"2026-12-03T12:41:07.235-0300","evento":"Manifestação de dados de embarque - Veículo RVA4C17","responsavel":"OPERADOR DEMO"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('980f8c28-b347-4bfd-a43d-53cfa475de70', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Apresentação para despacho', NULL, NULL, NULL, 'SISTEMA', 'CONSULTA', '2026-12-03T14:20:03.561-03:00', '{"dataEHoraDoEvento":"2026-12-03T14:20:03.561-0300","evento":"Apresentação para despacho","responsavel":"SISTEMA"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('ef32da96-1da6-4ef9-a545-48546cac3ca8', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Liberação sem conferência aduaneira', NULL, NULL, 'Canal Verde', 'SISTEMA', 'CONSULTA', '2026-12-03T14:20:16.679-03:00', '{"dataEHoraDoEvento":"2026-12-03T14:20:16.679-0300","evento":"Liberação sem conferência aduaneira","responsavel":"SISTEMA","informacoesAdicionais":"Canal Verde"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('f0b8a003-ab57-41db-a2b7-cfd71194bc3a', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Desembaraço', NULL, NULL, NULL, 'SISTEMA', 'CONSULTA', '2026-12-03T14:20:18.177-03:00', '{"dataEHoraDoEvento":"2026-12-03T14:20:18.177-0300","evento":"Desembaraço","responsavel":"SISTEMA"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('6494385d-525c-445c-a0cb-813160d0d9f0', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Entrega de carga - URF 147800 | RA 1941902', NULL, NULL, NULL, 'OPERADOR DEMO', 'CONSULTA', '2026-12-03T16:05:42.296-03:00', '{"dataEHoraDoEvento":"2026-12-03T16:05:42.296-0300","evento":"Entrega de carga - URF 147800 | RA 1941902","responsavel":"OPERADOR DEMO"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('31c9eec8-63bf-49c2-afbe-1140a797b8dd', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Entrega de carga - URF 147800 | RA 1941902', NULL, NULL, NULL, 'OPERADOR DEMO', 'CONSULTA', '2026-12-03T16:18:09.280-03:00', '{"dataEHoraDoEvento":"2026-12-03T16:18:09.280-0300","evento":"Entrega de carga - URF 147800 | RA 1941902","responsavel":"OPERADOR DEMO"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('3fee256b-8cda-4647-a771-51d4193a668b', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Carga Completamente Exportada', NULL, NULL, 'Embarque da carga para o exterior: 03/12/2026', 'SISTEMA', 'CONSULTA', '2026-12-03T16:40:27.148-03:00', '{"dataEHoraDoEvento":"2026-12-03T16:40:27.148-0300","evento":"Carga Completamente Exportada","responsavel":"SISTEMA","informacoesAdicionais":"Embarque da carga para o exterior: 03/12/2026"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('fe1b2139-6a77-4912-a360-b82e0c8efbde', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'Averbação', NULL, NULL, NULL, 'SISTEMA', 'CONSULTA', '2026-12-03T16:40:31.054-03:00', '{"dataEHoraDoEvento":"2026-12-03T16:40:31.054-0300","evento":"Averbação","responsavel":"SISTEMA"}'::jsonb, '2026-12-04 06:31:04-04')
  ON CONFLICT DO NOTHING;

-- ═════════ DU-E 26BR9990000002 — CRT BR999000002 → DESEMBARAÇADA (aguardando averbação) (xml_enviado = buildDueXml do rascunho, como o registrarDue) ═════════
UPDATE demoexport.due
   SET status = 'DESEMBARACADA', numero = '26BR9990000002', ruc = '6BR972004172DEMO0000000000000000002', ambiente = 'producao', canal = 'VERDE',
       xml_enviado = COALESCE(xml_enviado, '<?xml version="1.0" encoding="UTF-8"?>
<Declaration xmlns:ds="urn:wco:datamodel:WCO:GoodsDeclaration_DS:1" xmlns="urn:wco:datamodel:WCO:GoodsDeclaration:1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:wco:datamodel:WCO:GoodsDeclaration:1 GoodsDeclaration_1p0_DUE.xsd ">
  <DeclarationNFe>
    <DeclarationOffice>
      <ID listID="token">0147800</ID>
      <Warehouse>
        <ID>1941902</ID>
        <TypeCode>281</TypeCode>
      </Warehouse>
    </DeclarationOffice>
    <AdditionalInformation>
      <StatementCode>1001</StatementCode>
      <StatementTypeCode>CUS</StatementTypeCode>
    </AdditionalInformation>
    <CurrencyExchange>
      <CurrencyTypeCode>USD</CurrencyTypeCode>
    </CurrencyExchange>
    <Declarant>
      <ID schemeID="token">97200417000130</ID>
    </Declarant>
    <ExitOffice>
      <ID>0147800</ID>
      <Warehouse>
        <ID>1941902</ID>
        <TypeCode>281</TypeCode>
      </Warehouse>
    </ExitOffice>
    <GoodsShipment>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">3001.45</CustomsValueAmount>
        <SequenceNumeric>0001</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>288.0000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>PORCELANATO 60X60 ACETINADO BEGE AREIA</Description>
          <ValueAmount schemeID="token">3001.45</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>1</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>1</SequenceNumeric>
              <InvoiceIdentificationID>42261178842608000150550010000539021903712640</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">288.0000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>6624.0000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <GovernmentAgencyGoodsItem>
        <CustomsValueAmount languageID="">3205.62</CustomsValueAmount>
        <SequenceNumeric>0002</SequenceNumeric>
        <Destination>
          <CountryCode>PY</CountryCode>
          <GoodsMeasure>
            <TariffQuantity>192.0000</TariffQuantity>
          </GoodsMeasure>
        </Destination>
        <Commodity>
          <Description>PORCELANATO 80X80 POLIDO BRANCO GELO</Description>
          <ValueAmount schemeID="token">3205.62</ValueAmount>
          <InvoiceLine>
            <SequenceNumeric>2</SequenceNumeric>
            <ReferencedInvoiceLine>
              <SequenceNumeric>2</SequenceNumeric>
              <InvoiceIdentificationID>42261178842608000150550010000539021903712640</InvoiceIdentificationID>
              <GoodsMeasure>
                <TariffQuantity unitCode="">192.0000</TariffQuantity>
              </GoodsMeasure>
            </ReferencedInvoiceLine>
          </InvoiceLine>
        </Commodity>
        <GoodsMeasure>
          <NetNetWeightMeasure>4416.0000</NetNetWeightMeasure>
        </GoodsMeasure>
        <GovernmentProcedure>
          <CurrentCode>80000</CurrentCode>
        </GovernmentProcedure>
      </GovernmentAgencyGoodsItem>
      <Invoice>
        <ID schemeID="token">50261297200417000130550010000000031264819370</ID>
        <TypeCode>388</TypeCode>
        <ReferencedInvoice>
          <ID>42261178842608000150550010000539021903712640</ID>
          <TypeCode>REM</TypeCode>
          <Submitter>
            <ID schemeID="token">78842608000150</ID>
          </Submitter>
        </ReferencedInvoice>
      </Invoice>
      <TradeTerms>
        <ConditionCode>CPT</ConditionCode>
      </TradeTerms>
    </GoodsShipment>
  </DeclarationNFe>
</Declaration>'),
       json_retorno = COALESCE(json_retorno, '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","due":"26BR9990000002","ruc":"6BR972004172DEMO0000000000000000002","chaveDeAcesso":"26DEMO90000002","message":"Operação realizada com sucesso","date":"2026-12-04T08:48:10-03:00"}'::jsonb),
       json_consulta = '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","numero":"26BR9990000002","chaveDeAcesso":"26DEMO90000002","ruc":"6BR972004172DEMO0000000000000000002","situacao":"DESEMBARACADA","canal":"VERDE","tipo":"NOTA_FISCAL_ELETRONICA","dataDeRegistro":"2026-12-04T08:48:10.000-0300","dataDoAcd":"2026-12-04T09:52:44.000-0300","dataDoDesembaraco":"2026-12-04T09:58:30.000-0300","bloqueio":false,"impedidoDeEmbarque":false,"exigenciaAtiva":false,"situacaoDoTratamentoAdministrativo":"DISPENSADO","situacoesDaCarga":[{"codigo":1,"descricao":"Carga Apresentada para Despacho","cargaOperada":false}],"eventosDoHistorico":[{"dataEHoraDoEvento":"2026-12-04T08:48:10.512-0300","evento":"Registro","responsavel":"OPERADOR DEMO","informacoesAdicionais":"Origem: serviço"},{"dataEHoraDoEvento":"2026-12-04T09:52:44.090-0300","evento":"Apresentação para despacho","responsavel":"SISTEMA"},{"dataEHoraDoEvento":"2026-12-04T09:58:10.333-0300","evento":"Liberação sem conferência aduaneira","responsavel":"SISTEMA","informacoesAdicionais":"Canal Verde"},{"dataEHoraDoEvento":"2026-12-04T09:58:30.871-0300","evento":"Desembaraço","responsavel":"SISTEMA"}],"itens":[{"ncm":{"codigo":"69072100","unidadeMedidaEstatistica":"METRO QUADRADO"},"quantidadeNaUnidadeEstatistica":288,"numero":1,"pesoLiquidoTotal":6624,"valorDaMercadoriaNaCondicaoDeVenda":3001.45,"valorDaMercadoriaNoLocalDeEmbarque":3001.45,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":1,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000031264819370","modelo":"55","serie":1,"numeroDoDocumento":3},"cfop":7501,"descricao":"PORCELANATO 60X60 ACETINADO BEGE AREIA","quantidadeEstatistica":288,"ncm":{"codigo":"69072100"}}},{"ncm":{"codigo":"69072100","unidadeMedidaEstatistica":"METRO QUADRADO"},"quantidadeNaUnidadeEstatistica":192,"numero":2,"pesoLiquidoTotal":4416,"valorDaMercadoriaNaCondicaoDeVenda":3205.62,"valorDaMercadoriaNoLocalDeEmbarque":3205.62,"itemDaNotaFiscalDeExportacao":{"numeroDoItem":2,"notaFiscal":{"chaveDeAcesso":"50261297200417000130550010000000031264819370","modelo":"55","serie":1,"numeroDoDocumento":3},"cfop":7501,"descricao":"PORCELANATO 80X80 POLIDO BRANCO GELO","quantidadeEstatistica":192,"ncm":{"codigo":"69072100"}}}]}'::jsonb, motivo_rejeicao = NULL,
       data_registro = '2026-12-04T08:48:10-03:00', data_desembaraco = '2026-12-04T09:58:30-03:00', data_averbacao = NULL, atualizado_em = '2026-12-04 09:05:12-04'
 WHERE id = '5859321d-c571-429f-ac68-3f4245618bcc' AND status = 'RASCUNHO' AND numero IS NULL;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('0d9a6ffa-b96a-4014-a2a9-677b4c6b6157', '5859321d-c571-429f-ac68-3f4245618bcc', 'Registro', NULL, NULL, 'Origem: serviço', 'OPERADOR DEMO', 'CONSULTA', '2026-12-04T08:48:10.512-03:00', '{"dataEHoraDoEvento":"2026-12-04T08:48:10.512-0300","evento":"Registro","responsavel":"OPERADOR DEMO","informacoesAdicionais":"Origem: serviço"}'::jsonb, '2026-12-04 09:05:12-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('65ca6ea2-bc42-42b8-af51-599086e69e04', '5859321d-c571-429f-ac68-3f4245618bcc', 'Apresentação para despacho', NULL, NULL, NULL, 'SISTEMA', 'CONSULTA', '2026-12-04T09:52:44.090-03:00', '{"dataEHoraDoEvento":"2026-12-04T09:52:44.090-0300","evento":"Apresentação para despacho","responsavel":"SISTEMA"}'::jsonb, '2026-12-04 09:05:12-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('54d20364-d3f0-4945-aef0-bb95e9737295', '5859321d-c571-429f-ac68-3f4245618bcc', 'Liberação sem conferência aduaneira', NULL, NULL, 'Canal Verde', 'SISTEMA', 'CONSULTA', '2026-12-04T09:58:10.333-03:00', '{"dataEHoraDoEvento":"2026-12-04T09:58:10.333-0300","evento":"Liberação sem conferência aduaneira","responsavel":"SISTEMA","informacoesAdicionais":"Canal Verde"}'::jsonb, '2026-12-04 09:05:12-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_eventos (id, due_id, evento, motivo, detalhes, informacoes_adicionais, responsavel, origem, data_evento, payload, criado_em)
  VALUES ('34fbae6e-b6ed-49c7-a281-93ac2b02e1fb', '5859321d-c571-429f-ac68-3f4245618bcc', 'Desembaraço', NULL, NULL, NULL, 'SISTEMA', 'CONSULTA', '2026-12-04T09:58:30.871-03:00', '{"dataEHoraDoEvento":"2026-12-04T09:58:30.871-0300","evento":"Desembaraço","responsavel":"SISTEMA"}'::jsonb, '2026-12-04 09:05:12-04')
  ON CONFLICT DO NOTHING;

-- ═════════ Espelho do número da DU-E nos processos (espelharNumeroDue — só PRODUÇÃO, como o app) ═════════
UPDATE demoexport.processos p SET numero_due = d.numero, atualizado_em = now()
  FROM demoexport.due_nfes dn JOIN demoexport.due d ON d.id = dn.due_id
 WHERE dn.processo_id = p.id AND dn.viva AND d.ambiente = 'producao' AND d.numero IS NOT NULL
   AND d.id IN ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', '5859321d-c571-429f-ac68-3f4245618bcc') AND p.numero_due IS DISTINCT FROM d.numero;

-- ═════════ CCT — MIC BR999000001 MANIFESTADA (validação, simulada; xml_enviado = buildCctManifestacaoXml, como o manifestarUm) ═════════
INSERT INTO demoexport.mic_manifestacoes_cct (id, mic_id, transportadora_id, ambiente, status, cpf_responsavel, xml_enviado, http_status, resposta, numero_rut, situacao_portal, enviado_por, mensagens, json_consulta, consultado_em, enviado_em, manifestado_em, atualizado_em)
  VALUES ('2153d77d-0579-45f8-a491-63b2bccc27c1', 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'validacao', 'MANIFESTADA', '61520843771', '<?xml version="1.0" encoding="UTF-8"?><ManifestacoesExportacaoPreACDMicDTO xmlns="http://www.pucomex.serpro.gov.br/cct" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.pucomex.serpro.gov.br/cct ManifestacaoExportacaoPreACDMic.xsd"><manifestacao><identificacaoManifestacao>BR999000001</identificacaoManifestacao><infoGeral><cnpjManifestador>73025360000111</cnpjManifestador><paisDestino>PY</paisDestino><cidadeDestino>PEDRO JUAN CABALLERO</cidadeDestino><indTransitoAduaneiroInternacional>N</indTransitoAduaneiroInternacional><docTransporte><numero>BR999000001</numero><dataEmissao>2026-12-02</dataEmissao></docTransporte><localSaida><codigoURF>0147800</codigoURF><codigoRA>1941902</codigoRA></localSaida><observacoes>NF Nº 1</observacoes></infoGeral><veiculo><chassi>9BVRG40D0ME874512</chassi><anoFabricacao>2021</anoFabricacao><marca>VOLVO FH 540</marca><capacidadeTracao>60.0</capacidadeTracao><cavaloComReboque><cavalo><placa>RVA4C17</placa><tara>8950.000</tara></cavalo><reboques><reboque><placa>RVB2F38</placa><tara>7850.000</tara><lacres><lacre>AV4471203</lacre><lacre>AV4471204</lacre></lacres></reboque></reboques></cavaloComReboque><condutor><numeroCpf>41827395664</numeroCpf></condutor></veiculo><transportador><numeroApoliceSeguro>RCTRVI 0099812</numeroApoliceSeguro><dataVencimentoApolice>2027-06-30</dataVencimentoApolice><brasileiroRegular><licencaTNTI>4521/26</licencaTNTI></brasileiroRegular></transportador><conhecimentos><conhecimento><numero>BR999000001</numero><dataEmissao>2026-12-02</dataEmissao><frete><moeda>220</moeda><formaPagamento>1</formaPagamento><valor>222.22</valor></frete><carga><consignatario><indConsignadoAOrdem>N</indConsignadoAOrdem><pais>PY</pais><nome>DISTRIBUIDORA YVYRÁ PORÃ S.A.</nome><endereco>AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA, 1450</endereco></consignatario><remetente><numeroCnpj>97200417000130</numeroCnpj></remetente><destinatario><nome>DISTRIBUIDORA YVYRÁ PORÃ S.A.</nome><endereco>AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA, 1450</endereco></destinatario><codigoAduanaDestino>010</codigoAduanaDestino><nomeAduanaDestino>PEDRO JUAN CABALLERO</nomeAduanaDestino><paisOrigemMercadorias>BR</paisOrigemMercadorias><valorFOTMercadorias>76776.34</valorFOTMercadorias><moedaValorFOT>790</moedaValorFOT><codigoTiposVolumes>99</codigoTiposVolumes><qtdeVolumes>18</qtdeVolumes><pesoBruto>26082.400</pesoBruto><descricaoMercadorias>18 PALETES CONFORME DESCRITO NAS NFS: 1, EM ANEXO.</descricaoMercadorias><documentosAnexos>FATURA COMERCIAL: 01/2026</documentosAnexos><nfes><nfe><chaveAcesso>50261297200417000130550010000000011582046175</chaveAcesso></nfe></nfes></carga></conhecimento></conhecimentos><rota><tempoPercurso>24</tempoPercurso><descricaoRota>PONTA PORA-MS BRASIL A PEDRO JUAN CABALLERO AMAMBAY PARAGUAY.</descricaoRota><codigoCidadePartida>BRPPA</codigoCidadePartida><codigoCidadeSaida>BRPPA</codigoCidadeSaida><codigoCidadeEntrada>PYPJC</codigoCidadeEntrada><codigoAduanaEntrada>010</codigoAduanaEntrada><codigoLugarOperativoEntrada>ADM4686</codigoLugarOperativoEntrada><codigoCidadeDestino>PYPJC</codigoCidadeDestino><codigoAduanaDestino>010</codigoAduanaDestino><codigoLugarOperativoDestino>ADM4686</codigoLugarOperativoDestino></rota></manifestacao></ManifestacoesExportacaoPreACDMicDTO>', 200, '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","numeroRUT":"26BR99900001A","mensagem":"Manifestação dos dados de embarque registrada."}', '26BR99900001A', 'Manifestado para despacho', 'OPERADOR DEMO', NULL, '{"_simulacao":"SIMULAÇÃO demoexport (vídeo de vendas, 04/12/2026) — nada foi transmitido ao Portal Único","documentosTransporte":[{"numeroDocumentoTransporte":"BR999000001","situacaoAtual":"Manifestado para despacho","numeroRUT":"26BR99900001A"}],"mensagens":[]}'::jsonb, '2026-12-03 10:47:30-04', '2026-12-03 10:38:02-04', '2026-12-03 10:38:07-04', '2026-12-03 10:47:30-04')
  ON CONFLICT DO NOTHING;

-- ═════════ CONFERÊNCIA (aborta e desfaz tudo se o estado final não for o esperado) ═════════
DO $conf$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM demoexport.due WHERE (id = '12e855a0-bba4-4d67-a891-27ca61d8e8d7' AND numero = '26BR9990000001' AND status = 'AVERBADA_SEM_DIVERGENCIA' AND xml_enviado IS NOT NULL AND data_averbacao IS NOT NULL)
                                              OR (id = '5859321d-c571-429f-ac68-3f4245618bcc' AND numero = '26BR9990000002' AND status = 'DESEMBARACADA' AND xml_enviado IS NOT NULL);
  IF n <> 2 THEN RAISE EXCEPTION 'CONFERÊNCIA: DU-E não ficaram como esperado (%/2)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.due_eventos WHERE due_id IN ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', '5859321d-c571-429f-ac68-3f4245618bcc');
  IF n <> 13 THEN RAISE EXCEPTION 'CONFERÊNCIA: eventos da DU-E = % (esperado 13)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.mic_manifestacoes_cct WHERE mic_id = 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a' AND status = 'MANIFESTADA' AND viva;
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: manifestação do MIC BR999000001 = %', n; END IF;
  SELECT count(*) INTO n FROM demoexport.mic_manifestacoes_cct WHERE mic_id IN ('ba6b6212-23cd-4c6f-a604-47657d0f4171', '2e250ae9-f7a3-45e7-a445-68e70011d9aa');
  IF n <> 0 THEN RAISE EXCEPTION 'CONFERÊNCIA: MIC 2/3 não deveriam ter manifestação (%)', n; END IF;
  IF (SELECT registro_habilitado FROM demoexport.config_due WHERE singleton) OR (SELECT manifestacao_habilitada FROM demoexport.config_cct WHERE singleton)
     OR (SELECT ambiente FROM demoexport.config_due WHERE singleton) <> 'validacao' OR (SELECT ambiente FROM demoexport.config_cct WHERE singleton) <> 'validacao' THEN
    RAISE EXCEPTION 'CONFERÊNCIA: travas/ambientes de config_due/config_cct foram alterados — não deveriam';
  END IF;
  SELECT count(*) INTO n FROM demoexport.processos WHERE numero_due IS NOT NULL;
  RAISE NOTICE 'demoexport DU-E/CCT ok: 2 DU-E (averbada + desembaraçada), % eventos, MIC 1 manifestado, % processo(s) com nº de DU-E', 13, n;
END $conf$;

COMMIT;

-- ═════════ REVERTER só a parte "produção" das DU-E (NÃO roda junto; copie se o dono pedir) ═════════
-- BEGIN;
--   UPDATE demoexport.processos SET numero_due = NULL WHERE numero_due IN ('26BR9990000001', '26BR9990000002');
--   UPDATE demoexport.due SET ambiente = 'validacao' WHERE id IN ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', '5859321d-c571-429f-ac68-3f4245618bcc');   -- trigger propaga p/ due_nfes
-- COMMIT;

