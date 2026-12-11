-- =============================================================================
-- SEED "NOVA CARA" para o VÍDEO — tenant demoexport (EXPORTADORA ALVORADA DO SUL LTDA, FICTÍCIA).
-- Autorização do dono (11/12/2026): "faça tudo e conferimos no final". SÓ ACRÉSCIMO: nenhuma linha
-- existente é alterada ou apagada, nenhum DDL, nenhuma tabela fora do schema demoexport, e NENHUM
-- contador (numeracao_fiscal) é tocado. NADA é transmitido (nenhuma chamada a SEFAZ/ACBr/Portal Único/Siscomex).
--
-- O QUE ENTRA (tudo identificável: todo id começa por 7e10de00-0000-4000-8000-...):
--   memorando 003/2026 (Serra Azul) agrupando 3 processos:
--   • Processo 5 (A) "em andamento": 1 item AC-II 300 SC (6.000 kg) vinculado à nota 19876 (82 dias). SEM NF-e,
--       SEM volumes. Consumo EXPORT sem NF-e autorizada NÃO tira o saldo "parado" (saldo-efetivo.ts).
--   • Processo 6 (B): 1 item AC-III 150 SC (3.000 kg) da nota 20418 (47 dias); NF-e nº 6 REJEITADA (cStat 629,
--       valor do produto ≠ qtd × valor unitário), sem chave, sem acbr_id. Também não tira o saldo parado.
--   • Processo 7 (C): 2 itens (AC-II 50 SC + AC-III 50 SC = 2.000 kg) da nota 21655 (17 dias); NF-e nº 7 AUTORIZADA
--       simulada (homologação, sem acbr_id); MIC BR999000009 (cavalo RVA4C17 + reboque NOVO RWC5H27 + semi RVB2F38,
--       titular CARLOS ANTÔNIO MENDES) SEM DU-E e SEM CRT -> "Pendente DU-E" e "Livre para CRT".
--   • 1 veículo novo (tipo Reboque, placa fictícia RWC5H27, mesma transportadora/proprietário dos demais).
--
-- DECISÕES (ver relatório): MIC = BR999000009 (e não 05) porque o contador do MIC segue em 5 e não pode ser mexido —
--   assim o "Novo MIC" do app (BR999000005) nunca colide. NF-e 5 fica livre para o processo A; B=6 e C=7 seguem
--   "nº da NF-e = nº do processo", como os demais. Sem marcador de texto visível (apareceria nas telas do vídeo):
--   a marca é o PREFIXO DO ID.
--
-- COMO RODAR (primário :12998, NUNCA na réplica):
--   SET search_path TO demoexport, public;  \i db/seed_video_nova_cara_demoexport_2026-12-11.sql
-- Idempotente: ids fixos + ON CONFLICT DO NOTHING. Transação única; a conferência aborta e desfaz se algo não bater.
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
  IF NOT EXISTS (SELECT 1 FROM demoexport.notas_entrada WHERE id IN ('bfa99c4b-2f52-4ff2-a076-dde037b9fd2f','222bf58f-dd9b-47aa-abbb-838ed12480ff','b3d6f43e-be20-42e5-aac5-d2c2603ba22b')) THEN
    RAISE EXCEPTION 'ABORTADO: notas de entrada 19876/20418/21655 não existem — rode antes os seeds anteriores do demoexport.';
  END IF;
  -- números que o seed ocupa não podem pertencer a OUTRO registro (criado pelo app?)
  IF EXISTS (SELECT 1 FROM demoexport.memorandos WHERE numero = 3 AND ano = 2026 AND id <> '7e10de00-0000-4000-8000-000000000001')
     OR EXISTS (SELECT 1 FROM demoexport.processos WHERE numero IN (5,6,7) AND id NOT IN ('7e10de00-0000-4000-8000-000000000011','7e10de00-0000-4000-8000-000000000012','7e10de00-0000-4000-8000-000000000013'))
     OR EXISTS (SELECT 1 FROM demoexport.processos WHERE numero_nota = 7 AND id <> '7e10de00-0000-4000-8000-000000000013')
     OR EXISTS (SELECT 1 FROM demoexport.nfes_saida WHERE numero IN (6,7) AND tipo='EXPORTACAO' AND id NOT IN ('7e10de00-0000-4000-8000-000000000051','7e10de00-0000-4000-8000-000000000052'))
     OR EXISTS (SELECT 1 FROM demoexport.mic WHERE numero = 'BR999000009' AND id <> '7e10de00-0000-4000-8000-000000000061')
     OR EXISTS (SELECT 1 FROM demoexport.veiculos WHERE upper(regexp_replace(placa,'[^A-Za-z0-9]','','g')) = 'RWC5H27' AND id <> '7e10de00-0000-4000-8000-000000000081') THEN
    RAISE EXCEPTION 'ABORTADO: memorando 3/2026, processos 5-7, NF-e 6/7, MIC BR999000009 ou placa RWC5H27 já existem com OUTRO id — confira antes.';
  END IF;
END $guard$;

-- ═════════ 5) REBOQUE NOVO (cadastro de veículos; mesma transportadora/proprietário dos demais) ═════════
INSERT INTO demoexport.veiculos (id, tipo, placa, uf, proprio, transportadora_id, marca, ano, renavam, tipo_carroceria, descricao, proprietario_pais, proprietario_responsavel, ativo, chassi, tara_kg, capacidade_kg, proprietario_id, criado_em)
  VALUES ('7e10de00-0000-4000-8000-000000000081', 'Reboque', 'RWC5H27', 'MS', true, '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'GUERRA AG GRANELEIRO 2E', 2021, '01276540983', 'Granelera', 'REBOQUE GRANELEIRO 2 EIXOS', 'BRASIL', 'OPERAÇÕES TRANSVALE', true, '9AA2G3452MM618274', 6400, 26000, '51472108-60f4-4b98-a230-f71eff693c5f', '2026-12-10 08:00:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ 1) MEMORANDO 003/2026 (Serra Azul — fornecedor da memorando 002) ═════════
INSERT INTO demoexport.memorandos (id, numero, ano, referencia, data, fornecedor_id, status, ativo, criado_em)
  VALUES ('7e10de00-0000-4000-8000-000000000001', 3, 2026, '003/2026', '2026-12-09', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', 'A', true, '2026-12-09 08:30:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ PROCESSOS A (5, andamento) · B (6, NF-e rejeitada) · C (7, NF-e autorizada + MIC) ═════════
INSERT INTO demoexport.processos (id, memorando_id, numero, data, status, cliente_id, transportadora_id, moeda_id, incoterm_id, total_produtos, total_nota, valor_desconto, corredor_codigo, modal, regime, tipo_exportacao, aduana_despacho, aduana_saida, pais_destino_id, numero_nota, veiculo_id, mic, crt, percentual_desconto, outras_despesas, modalidade_frete, criado_em, atualizado_em)
  VALUES
  ('7e10de00-0000-4000-8000-000000000011', '7e10de00-0000-4000-8000-000000000001', 5, '2026-12-09', 'A', '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, 7387.2, 7387.2, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, NULL, NULL, NULL, NULL, 0, 0, '0', '2026-12-09 09:00:00-04', '2026-12-09 09:20:00-04'),
  ('7e10de00-0000-4000-8000-000000000012', '7e10de00-0000-4000-8000-000000000001', 6, '2026-12-10', 'A', '0f2ceb36-ec53-4fa9-a668-69279533226e', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, 5329.8, 5329.8, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, NULL, 'd918b36c-fe81-4eb7-a31d-d62803261f26', NULL, NULL, 0, 0, '0', '2026-12-10 13:40:00-04', '2026-12-10 15:12:00-04'),
  ('7e10de00-0000-4000-8000-000000000013', '7e10de00-0000-4000-8000-000000000001', 7, '2026-12-11', 'A', '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, 3007.8, 3007.8, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, 7, 'd918b36c-fe81-4eb7-a31d-d62803261f26', 'BR999000009', NULL, 0, 0, '0', '2026-12-11 08:30:00-04', '2026-12-11 09:50:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ ITENS + CONSUMO (EXPORT) — peso = qTrib em KG (20 kg por saco) ═════════
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido)
  VALUES
  ('7e10de00-0000-4000-8000-000000000021', '7e10de00-0000-4000-8000-000000000011', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 1, 1, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', 300, 'SC', 24.624, 7387.2, 'KG', 6000, 1.2312, 6000),
  ('7e10de00-0000-4000-8000-000000000022', '7e10de00-0000-4000-8000-000000000012', 'fa923f54-581d-4f65-a86c-72cb021466df', 1, 1, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', 150, 'SC', 35.532, 5329.8, 'KG', 3000, 1.7766, 3000),
  ('7e10de00-0000-4000-8000-000000000023', '7e10de00-0000-4000-8000-000000000013', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 1, 1, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', 50, 'SC', 24.624, 1231.2, 'KG', 1000, 1.2312, 1000),
  ('7e10de00-0000-4000-8000-000000000024', '7e10de00-0000-4000-8000-000000000013', 'fa923f54-581d-4f65-a86c-72cb021466df', 2, 2, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', 50, 'SC', 35.532, 1776.6, 'KG', 1000, 1.7766, 1000)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES
  ('7e10de00-0000-4000-8000-000000000031', 'EXPORT', '2feee985-a3da-44a9-a03f-1693eeca7028', '7e10de00-0000-4000-8000-000000000021', 300, '2026-12-09 09:15:00-04'),   -- nota 19876 (82 dias)
  ('7e10de00-0000-4000-8000-000000000032', 'EXPORT', 'c06cd2d1-1e28-4ce3-aea0-dc101816aa18', '7e10de00-0000-4000-8000-000000000022', 150, '2026-12-10 13:50:00-04'),   -- nota 20418 (47 dias)
  ('7e10de00-0000-4000-8000-000000000033', 'EXPORT', 'af04d392-1b34-4eea-af5e-9f9f67b4f928', '7e10de00-0000-4000-8000-000000000023', 50,  '2026-12-11 08:40:00-04'),   -- nota 21655 item 1 (17 dias)
  ('7e10de00-0000-4000-8000-000000000034', 'EXPORT', '6e639671-1a2b-4c9e-a038-c2a48eb61c0f', '7e10de00-0000-4000-8000-000000000024', 50,  '2026-12-11 08:40:00-04')    -- nota 21655 item 2
  ON CONFLICT DO NOTHING;

-- ═════════ VOLUMES (B e C; A ainda não chegou nessa etapa) ═════════
INSERT INTO demoexport.processo_volumes (id, processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, criado_em)
  VALUES
  ('7e10de00-0000-4000-8000-000000000041', '7e10de00-0000-4000-8000-000000000012', 6, 'PALETES', 'SERRA AZUL', '1/6', 3000, 3132, NULL, 700, '2026-12-10 14:20:00-04'),
  ('7e10de00-0000-4000-8000-000000000042', '7e10de00-0000-4000-8000-000000000013', 4, 'PALETES', 'SERRA AZUL', '1/4', 2000, 2088, NULL, 700, '2026-12-11 08:55:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ NF-e B nº 6 REJEITADA (sem chave, sem acbr_id) e C nº 7 AUTORIZADA SIMULADA (sem acbr_id) ═════════
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('7e10de00-0000-4000-8000-000000000051', '7e10de00-0000-4000-8000-000000000012', NULL, 'EXPORTACAO', 'REJEITADA', NULL, '629', 'homologacao', NULL, NULL, NULL, 6,
          'Rejeição 629: Valor do Produto difere do produto Valor Unitário de Comercialização e Quantidade Comercial (item 1: informado 5.392,80; calculado 5.329,80)',
          $json${"infNFe":{"det":[{"prod":{"NCM":"32149000","CFOP":"7501","cEAN":"SEM GTIN","qCom":150,"uCom":"SC","cProd":"AC3-20","qTrib":3000,"uTrib":"KG","vProd":5392.8,"xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","indTot":1,"vUnCom":35.532,"vUnTrib":1.7766,"cEANTrib":"SEM GTIN","detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261072425102000160550010000204181472058160","qExport":150}}]},"nItem":1,"imposto":{"PIS":{"PISNT":{"CST":"07"}},"ICMS":{"ICMS40":{"CST":"41","orig":0}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}},"infAdProd":"Qtd. comercial: 150,0000 SC x 35,532 | Qtd. tributavel: 3.000,0000 KG x 1,7766"}],"ide":{"cDV":0,"cNF":"38520617","cUF":50,"mod":55,"nNF":6,"tpNF":1,"NFref":[{"refNFe":"41261072425102000160550010000204181472058160"}],"dhEmi":"2026-12-10T15:10:00-04:00","natOp":"EXPORTACAO","serie":1,"tpAmb":2,"tpImp":1,"cMunFG":"5006606","finNFe":1,"idDest":3,"tpEmis":1,"indPres":9,"procEmi":0,"verProc":"AduanExp 1.0","indFinal":0,"indIntermed":0},"pag":{"detPag":[{"tPag":"90","vPag":0,"indPag":0}]},"dest":{"email":"importacion@arasa.demo","xNome":"COMERCIAL ARASÁ S.R.L.","enderDest":{"UF":"EX","nro":"870","cMun":"9999999","xLgr":"CALLE MARISCAL LÓPEZ","xMun":"PEDRO JUAN CABALLERO","cPais":"5860","xPais":"Paraguai","xBairro":"JARDÍN AURORA"},"indIEDest":9,"idEstrangeiro":"800984129"},"emit":{"IE":"280000000","CRT":3,"CNPJ":"97200417000130","xFant":"ALVORADA EXPORT","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","enderEmit":{"UF":"MS","CEP":"79900000","nro":"1200","cMun":"5006606","fone":"6734000000","xLgr":"RUA DAS PALMEIRAS","xMun":"PONTA PORÃ","cPais":"1058","xPais":"BRASIL","xBairro":"CENTRO"}},"total":{"ICMSTot":{"vBC":0,"vII":0,"vNF":5392.8,"vST":0,"vFCP":0,"vIPI":0,"vPIS":0,"vSeg":0,"vBCST":0,"vDesc":0,"vICMS":0,"vProd":5392.8,"vFCPST":0,"vFrete":0,"vOutro":0,"vCOFINS":0,"vFCPSTRet":0,"vIPIDevol":0,"vICMSDeson":0},"IBSCBSTot":{"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0},"gIBS":{"vIBS":0,"gIBSUF":{"vDif":0,"vIBSUF":0,"vDevTrib":0},"gIBSMun":{"vDif":0,"vIBSMun":0,"vDevTrib":0},"vCredPres":0,"vCredPresCondSus":0},"vBCIBSCBS":0}},"transp":{"vol":[{"qVol":6,"esp":"PALETES","marca":"SERRA AZUL","nVol":"05/2026","pesoL":3000,"pesoB":3132}],"reboque":[{"placa":"RVB2F38","UF":"MS"}],"modFrete":0,"transporta":{"IE":"283619040","UF":"MS","CNPJ":"73025360000111","xMun":"PONTA PORÃ","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","xEnder":"AVENIDA INTERNACIONAL, 2800"},"veicTransp":{"placa":"RVA4C17","UF":"MS"}},"versao":"4.00","exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","fone":"67996078885","email":"contato@softham.com.br","xContato":"HAMILTON LUIZ R SILVA"}},"ambiente":"homologacao"}$json$::jsonb, '2026-12-10 15:10:00-04', '2026-12-10 15:10:06-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('7e10de00-0000-4000-8000-000000000052', '7e10de00-0000-4000-8000-000000000013', NULL, 'EXPORTACAO', 'AUTORIZADA', NULL, '100', 'homologacao', NULL, NULL, '50261297200417000130550010000000071291740532', 7,
          'Autorizado o uso da NF-e',
          $json${"infNFe":{"det":[{"prod":{"NCM":"32149000","CFOP":"7501","cEAN":"SEM GTIN","qCom":50,"uCom":"SC","cProd":"AC2-20","qTrib":1000,"uTrib":"KG","vProd":1231.2,"xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","indTot":1,"vUnCom":24.624,"vUnTrib":1.2312,"cEANTrib":"SEM GTIN","detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261172425102000160550010000216551159382046","qExport":50}}]},"nItem":1,"imposto":{"PIS":{"PISNT":{"CST":"07"}},"ICMS":{"ICMS40":{"CST":"41","orig":0}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}},"infAdProd":"Qtd. comercial: 50,0000 SC x 24,624 | Qtd. tributavel: 1.000,0000 KG x 1,2312"},{"prod":{"NCM":"32149000","CFOP":"7501","cEAN":"SEM GTIN","qCom":50,"uCom":"SC","cProd":"AC3-20","qTrib":1000,"uTrib":"KG","vProd":1776.6,"xProd":"ARGAMASSA COLANTE AC-III CINZA 20KG","indTot":1,"vUnCom":35.532,"vUnTrib":1.7766,"cEANTrib":"SEM GTIN","detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261172425102000160550010000216551159382046","qExport":50}}]},"nItem":2,"imposto":{"PIS":{"PISNT":{"CST":"07"}},"ICMS":{"ICMS40":{"CST":"41","orig":0}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}},"infAdProd":"Qtd. comercial: 50,0000 SC x 35,532 | Qtd. tributavel: 1.000,0000 KG x 1,7766"}],"ide":{"cDV":2,"cNF":"29174053","cUF":50,"mod":55,"nNF":7,"tpNF":1,"NFref":[{"refNFe":"41261172425102000160550010000216551159382046"}],"dhEmi":"2026-12-11T09:20:00-04:00","natOp":"EXPORTACAO","serie":1,"tpAmb":2,"tpImp":1,"cMunFG":"5006606","finNFe":1,"idDest":3,"tpEmis":1,"indPres":9,"procEmi":0,"verProc":"AduanExp 1.0","indFinal":0,"indIntermed":0},"pag":{"detPag":[{"tPag":"90","vPag":0,"indPag":0}]},"dest":{"email":"compras@yvyrapora.demo","xNome":"DISTRIBUIDORA YVYRÁ PORÃ S.A.","enderDest":{"UF":"EX","nro":"1450","cMun":"9999999","xLgr":"AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA","xMun":"PEDRO JUAN CABALLERO","cPais":"5860","xPais":"Paraguai","xBairro":"CENTRO"},"indIEDest":9,"idEstrangeiro":"801239478"},"emit":{"IE":"280000000","CRT":3,"CNPJ":"97200417000130","xFant":"ALVORADA EXPORT","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","enderEmit":{"UF":"MS","CEP":"79900000","nro":"1200","cMun":"5006606","fone":"6734000000","xLgr":"RUA DAS PALMEIRAS","xMun":"PONTA PORÃ","cPais":"1058","xPais":"BRASIL","xBairro":"CENTRO"}},"total":{"ICMSTot":{"vBC":0,"vII":0,"vNF":3007.8,"vST":0,"vFCP":0,"vIPI":0,"vPIS":0,"vSeg":0,"vBCST":0,"vDesc":0,"vICMS":0,"vProd":3007.8,"vFCPST":0,"vFrete":0,"vOutro":0,"vCOFINS":0,"vFCPSTRet":0,"vIPIDevol":0,"vICMSDeson":0},"IBSCBSTot":{"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0},"gIBS":{"vIBS":0,"gIBSUF":{"vDif":0,"vIBSUF":0,"vDevTrib":0},"gIBSMun":{"vDif":0,"vIBSMun":0,"vDevTrib":0},"vCredPres":0,"vCredPresCondSus":0},"vBCIBSCBS":0}},"transp":{"vol":[{"qVol":4,"esp":"PALETES","marca":"SERRA AZUL","nVol":"06/2026","pesoL":2000,"pesoB":2088}],"reboque":[{"placa":"RWC5H27","UF":"MS"},{"placa":"RVB2F38","UF":"MS"}],"modFrete":0,"transporta":{"IE":"283619040","UF":"MS","CNPJ":"73025360000111","xMun":"PONTA PORÃ","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","xEnder":"AVENIDA INTERNACIONAL, 2800"},"veicTransp":{"placa":"RVA4C17","UF":"MS"}},"versao":"4.00","exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","fone":"67996078885","email":"contato@softham.com.br","xContato":"HAMILTON LUIZ R SILVA"}},"ambiente":"homologacao"}$json$::jsonb, '2026-12-11 09:22:00-04', '2026-12-11 09:22:07-04')
  ON CONFLICT DO NOTHING;

-- ═════════ MIC BR999000009 (C): cavalo RVA4C17 + reboque NOVO RWC5H27 + semi RVB2F38; SEM CRT, SEM DU-E ═════════
INSERT INTO demoexport.mic (id, numero, data, data_retorno, local_origem, local_destino, transportadora_id, cliente_id, moeda_id, cidade_destino_id, origem_mercadoria, valor, frete, seguro, tipo_volumes, qtd_volumes, marca_volumes, peso_bruto, peso_liquido, remetente, destinatario, consignatario, capacidade, doc_transporte, transito_aduaneiro, crt_numero, conhecimento, crt_id, fatura_comercial, registro_exportacao, alfandega_origem, alfandega_destino, rota_id, observacoes, tipo_volume_codigo, frete_usd, criado_em, atualizado_em)
  VALUES ('7e10de00-0000-4000-8000-000000000061', 'BR999000009', '2026-12-11', NULL, 'PONTA PORÃ - MS', 'Paraguai', '8a965cf7-2815-4c50-a252-10a2bd059eb0', '2d7db12a-53d1-4639-a011-e80dcf571c20', 3, 3, 'BRASILEIRA', 3007.8, 700, NULL, 'PALETES', 4, '4 PALETES CONFORME DESCRITO NAS NFS: 7, EM ANEXO.', 2088, 2000, 'EXPORTADORA ALVORADA DO SUL LTDA', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', NULL, NULL, false, NULL, NULL, NULL, NULL, NULL, 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY', NULL, 'NF Nº 7', '99', 129.63, '2026-12-11 09:40:00-04', '2026-12-11 09:50:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_nfes_saida (mic_id, nfe_saida_id)
  VALUES ('7e10de00-0000-4000-8000-000000000061', '7e10de00-0000-4000-8000-000000000052')
  ON CONFLICT DO NOTHING;
-- veículos do MIC: cópia congelada (renavam/chassi/proprietário) lida da própria view veiculos_com_dono, como o app faz
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano, lacres, renavam, chassi, capacidade, proprietario_nome, proprietario_cpf_cnpj, proprietario_cidade, proprietario_uf, proprietario_pais, dados_congelados_em)
  SELECT x.id, '7e10de00-0000-4000-8000-000000000061', x.papel, v.id, v.placa, v.marca, v.ano::text, x.lacres, v.renavam, v.chassi, v.capacidade, v.proprietario_nome, v.proprietario_cpf_cnpj, v.proprietario_cidade, v.proprietario_uf, v.proprietario_pais, '2026-12-11 09:41:00-04'
    FROM (VALUES ('7e10de00-0000-4000-8000-000000000071'::uuid, 'cavalo',  'd918b36c-fe81-4eb7-a31d-d62803261f26'::uuid, NULL::varchar[]),
                 ('7e10de00-0000-4000-8000-000000000072'::uuid, 'reboque', '7e10de00-0000-4000-8000-000000000081'::uuid,                         ARRAY['AV4471321']::varchar[]),
                 ('7e10de00-0000-4000-8000-000000000073'::uuid,'semi',    '37459cbc-f55f-42e4-a622-a5a377000b7c'::uuid, ARRAY['AV4471322','AV4471323']::varchar[])) AS x(id, papel, veiculo_id, lacres)
    JOIN demoexport.veiculos_com_dono v ON v.id = x.veiculo_id
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('7e10de00-0000-4000-8000-000000000074', '7e10de00-0000-4000-8000-000000000061', 'titular', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', 'CPF')
  ON CONFLICT DO NOTHING;

-- ═════════ CONFERÊNCIA (aborta e desfaz tudo se o estado final não for o esperado) ═════════
DO $conf$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM demoexport.processos WHERE memorando_id = '7e10de00-0000-4000-8000-000000000001';
  IF n <> 3 THEN RAISE EXCEPTION 'CONFERÊNCIA: processos do memorando novo = % (esperado 3)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.itens_processo ip JOIN demoexport.consumo_entrada ce ON ce.item_processo_id = ip.id AND ce.origem='EXPORT' AND ce.quantidade = ip.quantidade
   WHERE ip.processo_id IN ('7e10de00-0000-4000-8000-000000000011','7e10de00-0000-4000-8000-000000000012','7e10de00-0000-4000-8000-000000000013');
  IF n <> 4 THEN RAISE EXCEPTION 'CONFERÊNCIA: itens/consumo novos = % (esperado 4)', n; END IF;
  SELECT count(*) INTO n FROM demoexport.v_saldo_entrada WHERE qtd_em_estoque < 0;
  IF n <> 0 THEN RAISE EXCEPTION 'CONFERÊNCIA: % item(ns) com saldo NEGATIVO', n; END IF;
  SELECT count(*) INTO n FROM demoexport.nfes_saida WHERE id = '7e10de00-0000-4000-8000-000000000051' AND status='REJEITADA' AND motivo_rejeicao IS NOT NULL AND acbr_id IS NULL;
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: NF-e B não está REJEITADA'; END IF;
  SELECT count(*) INTO n FROM demoexport.nfes_saida WHERE id = '7e10de00-0000-4000-8000-000000000052' AND status='AUTORIZADA' AND acbr_id IS NULL AND length(chave_acesso)=44;
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: NF-e C não está AUTORIZADA/simulada'; END IF;
  SELECT count(*) INTO n FROM demoexport.mic m JOIN demoexport.mic_nfes_saida mn ON mn.mic_id=m.id
   WHERE m.id='7e10de00-0000-4000-8000-000000000061' AND mn.nfe_saida_id='7e10de00-0000-4000-8000-000000000052' AND m.crt_id IS NULL AND m.ativo
     AND NOT EXISTS (SELECT 1 FROM demoexport.due_nfes d WHERE d.nfe_saida_id='7e10de00-0000-4000-8000-000000000052');
  IF n <> 1 THEN RAISE EXCEPTION 'CONFERÊNCIA: MIC C deveria estar sem CRT e sem DU-E'; END IF;
  SELECT count(*) INTO n FROM demoexport.mic_veiculos WHERE mic_id='7e10de00-0000-4000-8000-000000000061' AND dados_congelados_em IS NOT NULL AND chassi IS NOT NULL;
  IF n <> 3 THEN RAISE EXCEPTION 'CONFERÊNCIA: veículos do MIC C = %/3 congelados', n; END IF;
  RAISE NOTICE 'demoexport nova-cara ok: memorando 003/2026, processos 5/6/7, NF-e 6 REJEITADA, NF-e 7 AUTORIZADA, MIC BR999000009 sem CRT/DU-E';
END $conf$;

COMMIT;

-- ═════════ REVERTER (NÃO roda junto; copie só se o dono pedir). Tudo é identificável pelo prefixo de id 7e10de00-. ═════════
-- Nenhum contador foi alterado, então nada a desfazer em numeracao_fiscal. Se o app criou DU-E/CRT sobre estes registros, exclua-os ANTES pelo app.
-- BEGIN;
--   DELETE FROM demoexport.mic_motoristas   WHERE id = '7e10de00-0000-4000-8000-000000000074';
--   DELETE FROM demoexport.mic_veiculos     WHERE id IN ('7e10de00-0000-4000-8000-000000000071','7e10de00-0000-4000-8000-000000000072','7e10de00-0000-4000-8000-000000000073');
--   DELETE FROM demoexport.mic_nfes_saida   WHERE mic_id = '7e10de00-0000-4000-8000-000000000061';
--   DELETE FROM demoexport.mic              WHERE id = '7e10de00-0000-4000-8000-000000000061';
--   DELETE FROM demoexport.nfes_saida       WHERE id IN ('7e10de00-0000-4000-8000-000000000051','7e10de00-0000-4000-8000-000000000052');
--   DELETE FROM demoexport.processo_volumes WHERE id IN ('7e10de00-0000-4000-8000-000000000041','7e10de00-0000-4000-8000-000000000042');
--   DELETE FROM demoexport.consumo_entrada  WHERE id IN ('7e10de00-0000-4000-8000-000000000031','7e10de00-0000-4000-8000-000000000032','7e10de00-0000-4000-8000-000000000033','7e10de00-0000-4000-8000-000000000034');
--   DELETE FROM demoexport.itens_processo   WHERE id IN ('7e10de00-0000-4000-8000-000000000021','7e10de00-0000-4000-8000-000000000022','7e10de00-0000-4000-8000-000000000023','7e10de00-0000-4000-8000-000000000024');
--   DELETE FROM demoexport.processos        WHERE id IN ('7e10de00-0000-4000-8000-000000000011','7e10de00-0000-4000-8000-000000000012','7e10de00-0000-4000-8000-000000000013');
--   DELETE FROM demoexport.memorandos       WHERE id = '7e10de00-0000-4000-8000-000000000001';
--   DELETE FROM demoexport.veiculos         WHERE id = '7e10de00-0000-4000-8000-000000000081';
-- COMMIT;
