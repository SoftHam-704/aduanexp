-- =============================================================================
-- SEED DO EMBARQUE FICTÍCIO — tenant demoexport (EXPORTADORA ALVORADA DO SUL LTDA, empresa de demonstração)
-- Gerado em 2026-12-04 por gerador (scratchpad), a partir das funções puras do backend:
--   parseNFe (compras), parseNotaFiscalCompleta (devolução), buildNfeExportPayload (NF-e 7501),
--   buildMdfePayload + validarMdfe (MDF-e), ratearPorValor (custo adicional).
-- TODO dado é inventado. Nada foi nem será transmitido: NF-e/MDF-e/CC-e simulados SEM acbr_id/resposta
-- (os endpoints de XML/PDF/consulta devolvem 404/409 sem chamar a ACBr); DU-E em RASCUNHO sem número;
-- sem manifestação de CCT; config_email vazio (nada de SMTP).
-- COMO RODAR (primário, NUNCA na réplica):
--   SET search_path TO demoexport, public;  \i db/seed_embarque_demoexport_2026-12-04.sql
-- Idempotente: ids fixos + ON CONFLICT DO NOTHING; contadores só avançam (GREATEST). Transação única.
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
END $guard$;

-- ═════════ CADASTROS ═════════
INSERT INTO demoexport.fornecedores (id, cnpj, inscricao_estadual, nome, nome_fantasia, cidade_id, uf, email, telefone, tipo, endereco, bairro, cep, numero, marca_padrao, criado_em)
  VALUES ('f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', '78.842.608/0001-50', '258714360', 'CERÂMICA VALE DOURADO LTDA', 'VALE DOURADO', 4612, 'SC', 'faturamento@valedourado.demo', '(48) 3431-7700', 'J', 'RODOVIA SC-445, KM 12', 'DISTRITO INDUSTRIAL', '88813-500', 'S/N', 'VALE DOURADO', '2026-07-09 08:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fornecedores (id, cnpj, inscricao_estadual, nome, nome_fantasia, cidade_id, uf, email, telefone, tipo, endereco, bairro, cep, numero, marca_padrao, criado_em)
  VALUES ('711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', '72.425.102/0001-60', '9041823540', 'ARGAMASSAS SERRA AZUL LTDA', 'SERRA AZUL', 4069, 'PR', 'nfe@serraazul.demo', '(44) 3266-5100', 'J', 'RUA DAS INDÚSTRIAS', 'PARQUE INDUSTRIAL NORTE', '87065-300', '4500', 'SERRA AZUL', '2026-07-09 08:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.produtos (id, fornecedor_id, codigo_fabrica, nome, marca, ncm, unidade, peso_bruto, peso_liquido, unidade_tributavel, origem, descricao)
  VALUES ('021541cc-2ad9-41b9-a919-8dd983d5a5f0', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', 'VALE DOURADO', '69072100', 'CX', 33.47, 33.12, 'M2', '0', 'PORCELANATO 60X60 ACETINADO BEGE AREIA')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.produtos (id, fornecedor_id, codigo_fabrica, nome, marca, ncm, unidade, peso_bruto, peso_liquido, unidade_tributavel, origem, descricao)
  VALUES ('10b7d459-097d-47fc-a594-e813f1f28502', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', 'PP8080PL', 'PORCELANATO 80X80 POLIDO BRANCO GELO', 'VALE DOURADO', '69072100', 'CX', 29.79, 29.44, 'M2', '0', 'PORCELANATO 80X80 POLIDO BRANCO GELO')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.produtos (id, fornecedor_id, codigo_fabrica, nome, marca, ncm, unidade, peso_bruto, peso_liquido, unidade_tributavel, origem, descricao)
  VALUES ('fa923f54-581d-4f65-a86c-72cb021466df', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', 'SERRA AZUL', '32149000', 'SC', 20.08, 20, 'KG', '0', 'ARGAMASSA COLANTE AC-III CINZA 20KG')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.produtos (id, fornecedor_id, codigo_fabrica, nome, marca, ncm, unidade, peso_bruto, peso_liquido, unidade_tributavel, origem, descricao)
  VALUES ('b96d0bef-f353-4856-aba0-6c68a63375f7', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', 'SERRA AZUL', '32149000', 'SC', 20.08, 20, 'KG', '0', 'ARGAMASSA COLANTE AC-II CINZA 20KG')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.transportadoras (id, cnpj, inscricao_estadual, rntrc, nome, nome_fantasia, endereco, numero, bairro, cidade_id, uf, cep, contato, email, telefone, tipo_transporte, licenca_internacional, licenca_internacional_vencimento, apolice_seguro, apolice_vencimento)
  VALUES ('8a965cf7-2815-4c50-a252-10a2bd059eb0', '73.025.360/0001-11', '283619040', '04512873', 'TRANSVALE FRONTEIRA LOGÍSTICA LTDA', 'TRANSVALE', 'AVENIDA INTERNACIONAL', '2800', 'JARDIM FRONTEIRA', 1, 'MS', '79904-000', 'OPERAÇÕES', 'operacoes@transvale.demo', '(67) 3437-2280', 'REGULAR', '4521/26', '2028-03-31', 'RCTRVI 0099812', '2027-06-30')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proprietarios_veiculo (id, documento, nome, ie, rntrc, tp_prop, uf, cidade, pais_id, endereco)
  VALUES ('51472108-60f4-4b98-a230-f71eff693c5f', '73.025.360/0001-11', 'TRANSVALE FRONTEIRA LOGÍSTICA LTDA', '283619040', '04512873', 2, 'MS', 'PONTA PORÃ', 1, 'AVENIDA INTERNACIONAL, 2800')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.motoristas (id, nome, cpf, telefone, cnh, cnh_categoria, cnh_vencimento, documento_tipo)
  VALUES ('34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', '(67) 99841-2203', '04812736591', 'E', '2029-05-14', 'CPF')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.motoristas (id, nome, cpf, telefone, rg_cedula, documento_tipo, observacoes)
  VALUES ('4aa1f759-7a02-4527-a9cf-8c4153a86b3f', 'RICARDO BENÍTEZ OVIEDO', NULL, '+595 981 442 310', '4873215', 'CI', 'Motorista paraguaio — Cédula de Identidad (CI).')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.veiculos (id, placa, uf, proprio, transportadora_id, proprietario_id, proprietario_responsavel, tipo, marca, ano, renavam, tipo_carroceria, chassi, tara_kg, capacidade_kg, descricao)
  VALUES ('37459cbc-f55f-42e4-a622-a5a377000b7c', 'RVB2F38', 'MS', true, '8a965cf7-2815-4c50-a252-10a2bd059eb0', '51472108-60f4-4b98-a230-f71eff693c5f', 'OPERAÇÕES TRANSVALE', 'Semi-reboque', 'RANDON SR SIDER 3E', 2020, '01187465320', 'Sider', '9ADG1243LLM305871', 7850, 33000, 'SEMIRREBOQUE SIDER 3 EIXOS')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.veiculos (id, placa, uf, proprio, transportadora_id, proprietario_id, proprietario_responsavel, tipo, marca, ano, renavam, tipo_carroceria, chassi, tara_kg, capacidade_kg, descricao)
  VALUES ('167d65c1-d7c4-44ff-a515-6e47335a83ed', 'QAU1H09', 'MS', true, '8a965cf7-2815-4c50-a252-10a2bd059eb0', '51472108-60f4-4b98-a230-f71eff693c5f', 'OPERAÇÕES TRANSVALE', 'Semi-reboque', 'LIBRELATO SR GRANELEIRO 3E', 2019, '01143398210', 'Granelera', '93ZS3SRG0K8417362', NULL, 32000, 'SEMIRREBOQUE GRANELEIRO 3 EIXOS — TARA PENDENTE (CRLV em atualização)')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.veiculos (id, placa, uf, proprio, transportadora_id, proprietario_id, proprietario_responsavel, tipo, marca, ano, renavam, tipo_rodado, tipo_carroceria, capacidade, chassi, tara_kg, capacidade_tracao_t, motorista_id, semi_reboque_id, descricao)
  VALUES ('d918b36c-fe81-4eb7-a31d-d62803261f26', 'RVA4C17', 'MS', true, '8a965cf7-2815-4c50-a252-10a2bd059eb0', '51472108-60f4-4b98-a230-f71eff693c5f', 'OPERAÇÕES TRANSVALE', 'Cavalo', 'VOLVO FH 540', 2021, '01298374561', 'Cavalo mecânico', 'Não aplicável', 60, '9BVRG40D0ME874512', 8950, 60, '34828253-b7d9-4490-a19a-d1d140109c59', '37459cbc-f55f-42e4-a622-a5a377000b7c', 'CAVALO 6X4')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.veiculos (id, placa, uf, proprio, transportadora_id, proprietario_id, proprietario_responsavel, tipo, marca, ano, renavam, tipo_rodado, tipo_carroceria, capacidade, chassi, tara_kg, capacidade_tracao_t, motorista_id, semi_reboque_id, descricao)
  VALUES ('7194b3a7-bdf5-4f24-a4fe-ab351bf70b2d', 'QAT7E52', 'MS', true, '8a965cf7-2815-4c50-a252-10a2bd059eb0', '51472108-60f4-4b98-a230-f71eff693c5f', 'OPERAÇÕES TRANSVALE', 'Cavalo', 'SCANIA R 450', 2020, '01205539874', 'Cavalo mecânico', 'Não aplicável', 57, '9BSR6X400L3964218', 9100, 57, '4aa1f759-7a02-4527-a9cf-8c4153a86b3f', '167d65c1-d7c4-44ff-a515-6e47335a83ed', 'CAVALO 6X2')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.clientes (id, tipo, documento, razao_social, pais_id, moeda_padrao_id, incoterm_padrao_id, endereco, numero, bairro, cidade, uf, email)
  VALUES ('2d7db12a-53d1-4639-a011-e80dcf571c20', 'IMPORTADOR', '80123947-8', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', 586, 1, 7, 'AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA', '1450', 'CENTRO', 'PEDRO JUAN CABALLERO', 'PY', 'compras@yvyrapora.demo')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.clientes (id, tipo, documento, razao_social, pais_id, moeda_padrao_id, incoterm_padrao_id, endereco, numero, bairro, cidade, uf, email)
  VALUES ('0f2ceb36-ec53-4fa9-a668-69279533226e', 'IMPORTADOR', '80098412-9', 'COMERCIAL ARASÁ S.R.L.', 586, 1, 7, 'CALLE MARISCAL LÓPEZ', '870', 'JARDÍN AURORA', 'PEDRO JUAN CABALLERO', 'PY', 'importacion@arasa.demo')
  ON CONFLICT DO NOTHING;

-- ═════════ NOTAS DE ENTRADA (importação de XML) + CONTAS A PAGAR ═════════
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (1, 'NF 48213 · CERÂMICA VALE DOURADO LTDA', NULL, '48213', 43116, '2026-07-07', '2026-08-06', '2026-07-09 08:30:00-04', '2026-07-09 08:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('c9927725-84ca-46f9-a38d-0602513a8a10', '42260778842608000150550010000482131318405724', '48213', '1', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', '2026-07-07', 43116, 43116, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe42260778842608000150550010000482131318405724" versao="4.00"><ide><cUF>42</cUF><cNF>31840572</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>48213</nNF><dhEmi>2026-07-07T09:14:00-03:00</dhEmi><dhSaiEnt>2026-07-07T09:14:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4204608</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>4</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>78842608000150</CNPJ><xNome>CERÂMICA VALE DOURADO LTDA</xNome><xFant>VALE DOURADO</xFant><enderEmit><xLgr>RODOVIA SC-445, KM 12</xLgr><nro>S/N</nro><xBairro>DISTRITO INDUSTRIAL</xBairro><cMun>4204608</cMun><xMun>CRICIÚMA</xMun><UF>SC</UF><CEP>88813500</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4834317700</fone></enderEmit><IE>258714360</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>PA6060AC</cProd><cEAN>SEM GTIN</cEAN><xProd>PORCELANATO 60X60 ACETINADO BEGE AREIA</xProd><NCM>69072100</NCM><CFOP>6501</CFOP><uCom>CX</uCom><qCom>600.0000</qCom><vUnCom>71.8600000000</vUnCom><vProd>43116.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>M2</uTrib><qTrib>864.0000</qTrib><vUnTrib>49.9027780000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>43116.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>43116.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>13</qVol><esp>PALETES</esp><marca>VALE DOURADO</marca><pesoL>19872.000</pesoL><pesoB>20158.000</pesoB></vol></transp><cobr><fat><nFat>48213</nFat><vOrig>43116.00</vOrig><vDesc>0.00</vDesc><vLiq>43116.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-08-06</dVenc><vDup>21558.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-09-05</dVenc><vDup>21558.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>43116.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 8213.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>42260778842608000150550010000482131318405724</chNFe><dhRecbto>2026-07-07T09:15:00-03:00</dhRecbto><nProt>142260000048213</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '78.842.608/0001-50', 'CERÂMICA VALE DOURADO LTDA', '258714360', 1, 8, 0, 0, '2026-07-09 08:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('d8aa3d6e-bedf-4e77-a458-02bfc566db08', 'c9927725-84ca-46f9-a38d-0602513a8a10', '021541cc-2ad9-41b9-a919-8dd983d5a5f0', 1, 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', '69072100', '6501', 'CX', 600, 71.86, 43116, NULL, NULL, 'M2', 864, 'VALE DOURADO', 0, 46565.28, 77.6088)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (2, 'NF 51177 · CERÂMICA VALE DOURADO LTDA', NULL, '51177', 51135, '2026-09-20', '2026-10-20', '2026-09-22 09:10:00-04', '2026-09-22 09:10:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('57b1d413-ccdd-41bb-acc3-4480a7120d97', '42260978842608000150550010000511771625190378', '51177', '1', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', '2026-09-20', 51135, 51135, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe42260978842608000150550010000511771625190378" versao="4.00"><ide><cUF>42</cUF><cNF>62519037</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>51177</nNF><dhEmi>2026-09-20T10:02:00-03:00</dhEmi><dhSaiEnt>2026-09-20T10:02:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4204608</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>8</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>78842608000150</CNPJ><xNome>CERÂMICA VALE DOURADO LTDA</xNome><xFant>VALE DOURADO</xFant><enderEmit><xLgr>RODOVIA SC-445, KM 12</xLgr><nro>S/N</nro><xBairro>DISTRITO INDUSTRIAL</xBairro><cMun>4204608</cMun><xMun>CRICIÚMA</xMun><UF>SC</UF><CEP>88813500</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4834317700</fone></enderEmit><IE>258714360</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>PP8080PL</cProd><cEAN>SEM GTIN</cEAN><xProd>PORCELANATO 80X80 POLIDO BRANCO GELO</xProd><NCM>69072100</NCM><CFOP>6501</CFOP><uCom>CX</uCom><qCom>500.0000</qCom><vUnCom>102.2700000000</vUnCom><vProd>51135.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>CX</uTrib><qTrib>500.0000</qTrib><vUnTrib>102.2700000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>51135.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>51135.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>21</qVol><esp>PALETES</esp><marca>VALE DOURADO</marca><pesoL>14720.000</pesoL><pesoB>15182.000</pesoB></vol></transp><cobr><fat><nFat>51177</nFat><vOrig>51135.00</vOrig><vDesc>0.00</vDesc><vLiq>51135.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-10-20</dVenc><vDup>17045.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-11-19</dVenc><vDup>17045.00</vDup></dup><dup><nDup>003</nDup><dVenc>2026-12-19</dVenc><vDup>17045.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>51135.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 11177.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>42260978842608000150550010000511771625190378</chNFe><dhRecbto>2026-09-20T10:03:00-03:00</dhRecbto><nProt>142260000051177</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '78.842.608/0001-50', 'CERÂMICA VALE DOURADO LTDA', '258714360', 2, 8, 0, 0, '2026-09-22 09:10:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('50ff6e42-60f7-4c1e-a8b8-cc64a70f36d8', '57b1d413-ccdd-41bb-acc3-4480a7120d97', '10b7d459-097d-47fc-a594-e813f1f28502', 1, 'PP8080PL', 'PORCELANATO 80X80 POLIDO BRANCO GELO', '69072100', '6501', 'CX', 500, 102.27, 51135, NULL, NULL, 'CX', 500, 'VALE DOURADO', 0, 55225.8, 110.4516)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (3, 'NF 19876 · ARGAMASSAS SERRA AZUL LTDA', NULL, '19876', 11250, '2026-09-20', '2026-10-20', '2026-09-23 10:05:00-04', '2026-09-23 10:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('bfa99c4b-2f52-4ff2-a076-dde037b9fd2f', '41260972425102000160550010000198761508273190', '19876', '1', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', '2026-09-20', 11250, 11250, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe41260972425102000160550010000198761508273190" versao="4.00"><ide><cUF>41</cUF><cNF>50827319</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>19876</nNF><dhEmi>2026-09-20T15:40:00-03:00</dhEmi><dhSaiEnt>2026-09-20T15:40:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4115200</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>72425102000160</CNPJ><xNome>ARGAMASSAS SERRA AZUL LTDA</xNome><xFant>SERRA AZUL</xFant><enderEmit><xLgr>RUA DAS INDÚSTRIAS</xLgr><nro>4500</nro><xBairro>PARQUE INDUSTRIAL NORTE</xBairro><cMun>4115200</cMun><xMun>MARINGÁ</xMun><UF>PR</UF><CEP>87065300</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4432665100</fone></enderEmit><IE>9041823540</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>AC2-20</cProd><cEAN>SEM GTIN</cEAN><xProd>ARGAMASSA COLANTE AC-II CINZA 20KG</xProd><NCM>32149000</NCM><CFOP>6501</CFOP><uCom>SC</uCom><qCom>500.0000</qCom><vUnCom>22.5000000000</vUnCom><vProd>11250.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>KG</uTrib><qTrib>10000.0000</qTrib><vUnTrib>1.1250000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>11250.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>11250.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>10</qVol><esp>PALETES</esp><marca>SERRA AZUL</marca><pesoL>10000.000</pesoL><pesoB>10220.000</pesoB></vol></transp><cobr><fat><nFat>19876</nFat><vOrig>11250.00</vOrig><vDesc>0.00</vDesc><vLiq>11250.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-10-20</dVenc><vDup>3750.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-11-19</dVenc><vDup>3750.00</vDup></dup><dup><nDup>003</nDup><dVenc>2026-12-19</dVenc><vDup>3750.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>11250.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 4876.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>41260972425102000160550010000198761508273190</chNFe><dhRecbto>2026-09-20T15:41:00-03:00</dhRecbto><nProt>141260000019876</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '72.425.102/0001-60', 'ARGAMASSAS SERRA AZUL LTDA', '9041823540', 3, 8, 0, 0, '2026-09-23 10:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('2feee985-a3da-44a9-a03f-1693eeca7028', 'bfa99c4b-2f52-4ff2-a076-dde037b9fd2f', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 1, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', '6501', 'SC', 500, 22.5, 11250, NULL, NULL, 'KG', 10000, 'SERRA AZUL', 0, 12150, 24.3)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (4, 'NF 20418 · ARGAMASSAS SERRA AZUL LTDA', NULL, '20418', 29250, '2026-10-25', '2026-11-24', '2026-10-28 08:50:00-04', '2026-10-28 08:50:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('222bf58f-dd9b-47aa-abbb-838ed12480ff', '41261072425102000160550010000204181472058160', '20418', '1', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', '2026-10-25', 29250, 29250, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe41261072425102000160550010000204181472058160" versao="4.00"><ide><cUF>41</cUF><cNF>47205816</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>20418</nNF><dhEmi>2026-10-25T08:40:00-03:00</dhEmi><dhSaiEnt>2026-10-25T08:40:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4115200</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>72425102000160</CNPJ><xNome>ARGAMASSAS SERRA AZUL LTDA</xNome><xFant>SERRA AZUL</xFant><enderEmit><xLgr>RUA DAS INDÚSTRIAS</xLgr><nro>4500</nro><xBairro>PARQUE INDUSTRIAL NORTE</xBairro><cMun>4115200</cMun><xMun>MARINGÁ</xMun><UF>PR</UF><CEP>87065300</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4432665100</fone></enderEmit><IE>9041823540</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>AC3-20</cProd><cEAN>SEM GTIN</cEAN><xProd>ARGAMASSA COLANTE AC-III CINZA 20KG</xProd><NCM>32149000</NCM><CFOP>6501</CFOP><uCom>SC</uCom><qCom>900.0000</qCom><vUnCom>32.5000000000</vUnCom><vProd>29250.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>KG</uTrib><qTrib>18000.0000</qTrib><vUnTrib>1.6250000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>29250.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>29250.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>18</qVol><esp>PALETES</esp><marca>SERRA AZUL</marca><pesoL>18000.000</pesoL><pesoB>18396.000</pesoB></vol></transp><cobr><fat><nFat>20418</nFat><vOrig>29250.00</vOrig><vDesc>0.00</vDesc><vLiq>29250.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-11-24</dVenc><vDup>14625.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-12-24</dVenc><vDup>14625.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>29250.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 5418.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>41261072425102000160550010000204181472058160</chNFe><dhRecbto>2026-10-25T08:41:00-03:00</dhRecbto><nProt>141260000020418</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '72.425.102/0001-60', 'ARGAMASSAS SERRA AZUL LTDA', '9041823540', 4, 8, 0, 0, '2026-10-28 08:50:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('c06cd2d1-1e28-4ce3-aea0-dc101816aa18', '222bf58f-dd9b-47aa-abbb-838ed12480ff', 'fa923f54-581d-4f65-a86c-72cb021466df', 1, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', '6501', 'SC', 900, 32.5, 29250, NULL, NULL, 'KG', 18000, 'SERRA AZUL', 0, 31590, 35.1)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (5, 'NF 21655 · ARGAMASSAS SERRA AZUL LTDA', NULL, '21655', 31400, '2026-11-24', '2026-12-24', '2026-11-26 08:15:00-04', '2026-11-26 08:15:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('b3d6f43e-be20-42e5-aac5-d2c2603ba22b', '41261172425102000160550010000216551159382046', '21655', '1', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', '2026-11-24', 31400, 31400, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe41261172425102000160550010000216551159382046" versao="4.00"><ide><cUF>41</cUF><cNF>15938204</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>21655</nNF><dhEmi>2026-11-24T11:10:00-03:00</dhEmi><dhSaiEnt>2026-11-24T11:10:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4115200</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>6</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>72425102000160</CNPJ><xNome>ARGAMASSAS SERRA AZUL LTDA</xNome><xFant>SERRA AZUL</xFant><enderEmit><xLgr>RUA DAS INDÚSTRIAS</xLgr><nro>4500</nro><xBairro>PARQUE INDUSTRIAL NORTE</xBairro><cMun>4115200</cMun><xMun>MARINGÁ</xMun><UF>PR</UF><CEP>87065300</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4432665100</fone></enderEmit><IE>9041823540</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>AC2-20</cProd><cEAN>SEM GTIN</cEAN><xProd>ARGAMASSA COLANTE AC-II CINZA 20KG</xProd><NCM>32149000</NCM><CFOP>6501</CFOP><uCom>SC</uCom><qCom>800.0000</qCom><vUnCom>22.8000000000</vUnCom><vProd>18240.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>KG</uTrib><qTrib>16000.0000</qTrib><vUnTrib>1.1400000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><det nItem="2"><prod><cProd>AC3-20</cProd><cEAN>SEM GTIN</cEAN><xProd>ARGAMASSA COLANTE AC-III CINZA 20KG</xProd><NCM>32149000</NCM><CFOP>6501</CFOP><uCom>SC</uCom><qCom>400.0000</qCom><vUnCom>32.9000000000</vUnCom><vProd>13160.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>KG</uTrib><qTrib>8000.0000</qTrib><vUnTrib>1.6450000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>31400.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>31400.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>24</qVol><esp>PALETES</esp><marca>SERRA AZUL</marca><pesoL>24000.000</pesoL><pesoB>24528.000</pesoB></vol></transp><cobr><fat><nFat>21655</nFat><vOrig>31400.00</vOrig><vDesc>0.00</vDesc><vLiq>31400.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-12-24</dVenc><vDup>15700.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-01-23</dVenc><vDup>15700.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>31400.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 6655.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>41261172425102000160550010000216551159382046</chNFe><dhRecbto>2026-11-24T11:11:00-03:00</dhRecbto><nProt>141260000021655</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '72.425.102/0001-60', 'ARGAMASSAS SERRA AZUL LTDA', '9041823540', 5, 8, 0, 0, '2026-11-26 08:15:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('af04d392-1b34-4eea-af5e-9f9f67b4f928', 'b3d6f43e-be20-42e5-aac5-d2c2603ba22b', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 1, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', '6501', 'SC', 800, 22.8, 18240, NULL, NULL, 'KG', 16000, 'SERRA AZUL', 0, 19699.2, 24.624)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('6e639671-1a2b-4c9e-a038-c2a48eb61c0f', 'b3d6f43e-be20-42e5-aac5-d2c2603ba22b', 'fa923f54-581d-4f65-a86c-72cb021466df', 2, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', '6501', 'SC', 400, 32.9, 13160, NULL, NULL, 'KG', 8000, 'SERRA AZUL', 0, 14212.8, 35.532)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_contas_pagar (id, descricao, id_fornecedor, numero_documento, valor_total, data_emissao, data_vencimento, criado_em, atualizado_em)
  VALUES (6, 'NF 53902 · CERÂMICA VALE DOURADO LTDA', NULL, '53902', 52658, '2026-11-24', '2026-12-22', '2026-11-26 08:40:00-04', '2026-11-26 08:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada (id, chave, numero, serie, fornecedor_id, data_emissao, valor_total, valor_produtos, bc_icms, valor_icms, valor_ipi, modalidade_frete, natureza, xml_conteudo, origem, nsu, emitente_cnpj, emitente_nome, emitente_ie, conta_pagar_id, percentual_acrescimo, custo_adicional, custo_adicional_xml, criado_em)
  VALUES ('8d0e0840-b04f-467f-a67e-a27ef321d479', '42261178842608000150550010000539021903712640', '53902', '1', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', '2026-11-24', 52658, 50808, 0, 0, 0, '0', 'REMESSA COM FIM ESPECIFICO DE EXPORTACAO', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe42261178842608000150550010000539021903712640" versao="4.00"><ide><cUF>42</cUF><cNF>90371264</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>53902</nNF><dhEmi>2026-11-24T14:25:00-03:00</dhEmi><dhSaiEnt>2026-11-24T14:25:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4204608</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>78842608000150</CNPJ><xNome>CERÂMICA VALE DOURADO LTDA</xNome><xFant>VALE DOURADO</xFant><enderEmit><xLgr>RODOVIA SC-445, KM 12</xLgr><nro>S/N</nro><xBairro>DISTRITO INDUSTRIAL</xBairro><cMun>4204608</cMun><xMun>CRICIÚMA</xMun><UF>SC</UF><CEP>88813500</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4834317700</fone></enderEmit><IE>258714360</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>PA6060AC</cProd><cEAN>SEM GTIN</cEAN><xProd>PORCELANATO 60X60 ACETINADO BEGE AREIA</xProd><NCM>69072100</NCM><CFOP>6501</CFOP><uCom>CX</uCom><qCom>360.0000</qCom><vUnCom>72.4000000000</vUnCom><vProd>26064.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>M2</uTrib><qTrib>518.4000</qTrib><vUnTrib>50.2777780000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><det nItem="2"><prod><cProd>PP8080PL</cProd><cEAN>SEM GTIN</cEAN><xProd>PORCELANATO 80X80 POLIDO BRANCO GELO</xProd><NCM>69072100</NCM><CFOP>6501</CFOP><uCom>CX</uCom><qCom>240.0000</qCom><vUnCom>103.1000000000</vUnCom><vProd>24744.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>M2</uTrib><qTrib>307.2000</qTrib><vUnTrib>80.5468750000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>50808.00</vProd><vFrete>1850.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>52658.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>18</qVol><esp>PALETES</esp><marca>VALE DOURADO</marca><pesoL>18988.800</pesoL><pesoB>19384.800</pesoB></vol></transp><cobr><fat><nFat>53902</nFat><vOrig>52658.00</vOrig><vDesc>0.00</vDesc><vLiq>52658.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-12-22</dVenc><vDup>26329.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-01-21</dVenc><vDup>26329.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>52658.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 13902.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>42261178842608000150550010000539021903712640</chNFe><dhRecbto>2026-11-24T14:26:00-03:00</dhRecbto><nProt>142260000053902</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', 'MANUAL', NULL, '78.842.608/0001-50', 'CERÂMICA VALE DOURADO LTDA', '258714360', 6, 8, 1850, 1850, '2026-11-26 08:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('9743d837-e09a-4716-ad77-cf17a17aa158', '8d0e0840-b04f-467f-a67e-a27ef321d479', '021541cc-2ad9-41b9-a919-8dd983d5a5f0', 1, 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', '69072100', '6501', 'CX', 360, 72.4, 26064, NULL, NULL, 'M2', 518.4, 'VALE DOURADO', 949.03, 29174.07, 81.0391)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.notas_entrada_itens (id, nota_entrada_id, produto_id, numero_item, codigo_fornecedor, descricao, ncm, cfop, unidade, quantidade, valor_unitario, valor_total, valor_icms, valor_ipi, unidade_trib, quantidade_trib, marca, custo_rateado, valor_venda_total, valor_venda_unitario)
  VALUES ('6fcbc946-8319-4dcd-a0bc-dbce7fd201f0', '8d0e0840-b04f-467f-a67e-a27ef321d479', '10b7d459-097d-47fc-a594-e813f1f28502', 2, 'PP8080PL', 'PORCELANATO 80X80 POLIDO BRANCO GELO', '69072100', '6501', 'CX', 240, 103.1, 24744, NULL, NULL, 'M2', 307.2, 'VALE DOURADO', 900.97, 27696.57, 115.4024)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (1, 1, 1, 21558, '2026-08-06')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (2, 1, 2, 21558, '2026-09-05')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (3, 2, 1, 17045, '2026-10-20')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (4, 2, 2, 17045, '2026-11-19')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (5, 2, 3, 17045, '2026-12-19')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (6, 3, 1, 3750, '2026-10-20')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (7, 3, 2, 3750, '2026-11-19')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (8, 3, 3, 3750, '2026-12-19')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (9, 4, 1, 14625, '2026-11-24')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (10, 4, 2, 14625, '2026-12-24')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (11, 5, 1, 15700, '2026-12-24')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (12, 5, 2, 15700, '2027-01-23')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (13, 6, 1, 26329, '2026-12-22')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_parcelas_pagar (id, id_conta_pagar, numero_parcela, valor, data_vencimento)
  VALUES (14, 6, 2, 26329, '2027-01-21')
  ON CONFLICT DO NOTHING;

-- ═════════ LIVRO CAIXA + BAIXAS DE CONTAS A PAGAR ═════════
INSERT INTO demoexport.livro_caixa_contas (id, conta_nome, conta_tipo, saldo_inicial, data_saldo_inicial, criado_em)
  VALUES (1, 'CONTA MOVIMENTO — BANCO', 'banco', 350000, '2026-07-01', '2026-07-01 08:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (1, 1, 'BAIXA', '2026-08-06', 21558, 0, 0, 1, 1, NULL, '2026-08-06 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (2, 2, 'BAIXA', '2026-09-04', 21558, 0, 0, 1, 2, NULL, '2026-09-04 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (3, 3, 'BAIXA', '2026-10-20', 17045, 0, 0, 1, 3, NULL, '2026-10-20 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (4, 4, 'BAIXA', '2026-11-19', 17045, 0, 0, 1, 4, NULL, '2026-11-19 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (5, 6, 'BAIXA', '2026-10-20', 3750, 0, 0, 1, 5, NULL, '2026-10-20 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (6, 7, 'BAIXA', '2026-11-18', 3750, 0, 0, 1, 6, NULL, '2026-11-18 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.fin_baixas_pagar (id, id_parcela, tipo, data, valor_pago, juros, desconto, id_conta_caixa, id_lancamento_caixa, observacoes, created_at)
  VALUES (7, 9, 'BAIXA', '2026-11-24', 14625, 0, 0, 1, 7, NULL, '2026-11-24 10:00:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ MEMORANDOS + PROCESSOS + ITENS (vínculo do estoque) + CONSUMO ═════════
INSERT INTO demoexport.memorandos (id, numero, ano, referencia, data, fornecedor_id, status, criado_em)
  VALUES ('90fc5570-5204-4975-a470-d4fa00cd36d8', 1, 2026, '001/2026', '2026-11-25', 'f03c9cd8-ad02-4a45-a4b9-4d35bdea8f12', 'A', '2026-11-25 09:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.memorandos (id, numero, ano, referencia, data, fornecedor_id, status, criado_em)
  VALUES ('bfe01265-9fc8-4aef-a631-246a68902705', 2, 2026, '002/2026', '2026-11-25', '711c0a32-a5d1-4a9b-a123-8b800d9fcbd9', 'A', '2026-11-25 09:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processos (id, memorando_id, numero, data, status, cliente_id, transportadora_id, moeda_id, incoterm_id, fatura_agregada_id, observacoes, total_produtos, total_nota, valor_desconto, corredor_codigo, modal, regime, tipo_exportacao, aduana_despacho, aduana_saida, pais_destino_id, numero_nota, veiculo_id, mic, crt, numero_fatura, percentual_desconto, outras_despesas, modalidade_frete, criado_em, atualizado_em)
  VALUES ('24870079-1c1a-40ab-a95a-9e6c8270dd0b', '90fc5570-5204-4975-a470-d4fa00cd36d8', 1, '2026-11-26', 'A', '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, NULL, NULL, 76776.34, 76776.34, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, NULL, 'd918b36c-fe81-4eb7-a31d-d62803261f26', NULL, NULL, NULL, 0, 0, '0', '2026-11-26 10:30:00-04', '2026-11-26 10:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo)
  VALUES ('67e707da-bd47-4848-abe6-66321cce0aff', '24870079-1c1a-40ab-a95a-9e6c8270dd0b', '021541cc-2ad9-41b9-a919-8dd983d5a5f0', 1, 1, 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', '69072100', 420, 'CX', 77.6088, 32595.7, 'M2', 604.8, 53.895007, NULL, NULL, NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('e3977746-ad06-4864-a9be-80a7c03ccfb5', 'EXPORT', 'd8aa3d6e-bedf-4e77-a458-02bfc566db08', '67e707da-bd47-4848-abe6-66321cce0aff', 420, '2026-11-26 10:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo, trib_ajustada_em)
  VALUES ('834d744b-a5dc-45dd-acbb-97ce09fe0c15', '24870079-1c1a-40ab-a95a-9e6c8270dd0b', '10b7d459-097d-47fc-a594-e813f1f28502', 2, 1, 'PP8080PL', 'PORCELANATO 80X80 POLIDO BRANCO GELO', '69072100', 400, 'CX', 110.4516, 44180.64, 'M2', 512, 86.290312, NULL, NULL, 400, 'OPERADOR DEMO', 'XML do fabricante (NF 51177) trouxe a quantidade tributável em CX; a NCM 6907.21.00 usa M2 — 1,28 m² por caixa. [unidade tributável: CX→M2]', '2026-11-28 16:42:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('843a85da-1daa-46c7-a12f-a8d5aefee8b1', 'EXPORT', '50ff6e42-60f7-4c1e-a8b8-cc64a70f36d8', '834d744b-a5dc-45dd-acbb-97ce09fe0c15', 400, '2026-11-26 10:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processo_volumes (id, processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, criado_em)
  VALUES ('41395851-bf58-4584-accd-7e99f71e2774', '24870079-1c1a-40ab-a95a-9e6c8270dd0b', 18, 'PALETES', 'VALE DOURADO', '1/18', 25686.4, 26082.4, NULL, 1200, '2026-11-26 10:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processos (id, memorando_id, numero, data, status, cliente_id, transportadora_id, moeda_id, incoterm_id, fatura_agregada_id, observacoes, total_produtos, total_nota, valor_desconto, corredor_codigo, modal, regime, tipo_exportacao, aduana_despacho, aduana_saida, pais_destino_id, numero_nota, veiculo_id, mic, crt, numero_fatura, percentual_desconto, outras_despesas, modalidade_frete, criado_em, atualizado_em)
  VALUES ('7a52e68d-d20b-4769-ab5c-c126e9916980', 'bfe01265-9fc8-4aef-a631-246a68902705', 2, '2026-11-26', 'A', '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 1, 7, NULL, NULL, 39344.4, 39344.4, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', 'PONTA PORÃ - MS', 'PONTA PORÃ - MS', 586, NULL, '7194b3a7-bdf5-4f24-a4fe-ab351bf70b2d', NULL, NULL, NULL, 0, 0, '0', '2026-11-26 11:05:00-04', '2026-11-26 11:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo)
  VALUES ('7727411e-5d8f-41c6-a1a6-1a83ab3b63d5', '7a52e68d-d20b-4769-ab5c-c126e9916980', 'fa923f54-581d-4f65-a86c-72cb021466df', 1, 1, 'AC3-20', 'ARGAMASSA COLANTE AC-III CINZA 20KG', '32149000', 700, 'SC', 35.1, 24570, 'KG', 14000, 1.755, 14000, NULL, NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('f328c5b4-61f9-4938-ab25-a712fea66516', 'EXPORT', 'c06cd2d1-1e28-4ce3-aea0-dc101816aa18', '7727411e-5d8f-41c6-a1a6-1a83ab3b63d5', 700, '2026-11-26 11:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo)
  VALUES ('0acb9c5e-c5bc-4a46-ae33-f1c1dd235cb3', '7a52e68d-d20b-4769-ab5c-c126e9916980', 'b96d0bef-f353-4856-aba0-6c68a63375f7', 2, 1, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', 600, 'SC', 24.624, 14774.4, 'KG', 12000, 1.2312, 12000, NULL, NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('60c94ee1-6f89-4f8e-a612-bff93fff5a30', 'EXPORT', 'af04d392-1b34-4eea-af5e-9f9f67b4f928', '0acb9c5e-c5bc-4a46-ae33-f1c1dd235cb3', 600, '2026-11-26 11:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processo_volumes (id, processo_id, quantidade, especie, marca, numeracao, peso_liquido, peso_bruto, valor, frete, criado_em)
  VALUES ('7402766b-ad49-4474-ae14-5aabe82badd6', '7a52e68d-d20b-4769-ab5c-c126e9916980', 26, 'PALETES', 'SERRA AZUL', '1/26', 26000, 26572, NULL, 1200, '2026-11-26 11:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.processos (id, memorando_id, numero, data, status, cliente_id, transportadora_id, moeda_id, incoterm_id, fatura_agregada_id, observacoes, total_produtos, total_nota, valor_desconto, corredor_codigo, modal, regime, tipo_exportacao, aduana_despacho, aduana_saida, pais_destino_id, numero_nota, veiculo_id, mic, crt, numero_fatura, percentual_desconto, outras_despesas, modalidade_frete, criado_em, atualizado_em)
  VALUES ('35302967-60bf-4959-a1a1-087e5ed6e9ab', '90fc5570-5204-4975-a470-d4fa00cd36d8', 3, '2026-12-03', 'A', '0f2ceb36-ec53-4fa9-a668-69279533226e', NULL, 1, 7, NULL, 'Aguardando definição do caminhão e do importador confirmar a data de recebimento.', 33518.18, 33518.18, 0, 'PP_PJC', 'RODOVIARIO', 'DEFINITIVA', 'INDIRETA', NULL, NULL, 586, NULL, NULL, NULL, NULL, NULL, 0, 0, '0', '2026-12-03 14:20:00-04', '2026-12-03 14:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo)
  VALUES ('e8e4edc9-8f88-489c-adc6-4f63a7b45ad3', '35302967-60bf-4959-a1a1-087e5ed6e9ab', '021541cc-2ad9-41b9-a919-8dd983d5a5f0', 1, 1, 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', '69072100', 200, 'CX', 81.0391, 16207.82, 'M2', 288, 56.277153, NULL, NULL, NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('aa68fbd7-a763-4343-a989-a2d6ed3291a9', 'EXPORT', '9743d837-e09a-4716-ad77-cf17a17aa158', 'e8e4edc9-8f88-489c-adc6-4f63a7b45ad3', 200, '2026-12-03 14:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.itens_processo (id, processo_id, produto_id, sequencia, sequencia_xml, codigo_fabrica, descricao, ncm, quantidade, unidade, valor_unitario, valor_total, unidade_tributaria, quantidade_trib, preco_unitario_trib, peso_liquido, peso_bruto, quantidade_trib_original, trib_ajustada_por, trib_ajuste_motivo)
  VALUES ('788b0918-a65d-4521-ab7a-074bffdfe396', '35302967-60bf-4959-a1a1-087e5ed6e9ab', '10b7d459-097d-47fc-a594-e813f1f28502', 2, 2, 'PP8080PL', 'PORCELANATO 80X80 POLIDO BRANCO GELO', '69072100', 150, 'CX', 115.4024, 17310.36, 'M2', 192, 90.158125, NULL, NULL, NULL, NULL, NULL)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.consumo_entrada (id, origem, nota_entrada_item_id, item_processo_id, quantidade, criado_em)
  VALUES ('9ed815fa-9c7b-47d1-ac61-d890cdb4b1d4', 'EXPORT', '6fcbc946-8319-4dcd-a0bc-dbce7fd201f0', '788b0918-a65d-4521-ab7a-074bffdfe396', 150, '2026-12-03 14:20:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ FATURA AGREGADA 01/2026 ═════════
INSERT INTO demoexport.faturas_agregadas (id, numero, data, moeda_id, valor_total, destinatario_id, volumes_total, quantidade_total, peso_bruto, peso_liquido, marcas, especies, observacoes, condicao_pagamento, criado_em, atualizado_em)
  VALUES ('9195d974-64f7-4087-a8e8-25c81aa86ca1', '01/2026', '2026-11-27', NULL, 116120.74, '2d7db12a-53d1-4639-a011-e80dcf571c20', 44, 2120, 52654.4, 51686.4, 'SERRA AZUL/VALE DOURADO', 'PALETES', 'MERCADERÍA DE ORIGEN BRASILEÑO. EMBARQUE EN DOS CAMIONES.', '30% ANTICIPADO / 70% A 30 DÍAS', '2026-11-27 15:10:00-04', '2026-11-27 15:10:00-04')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.processos SET numero_fatura = '01/2026', fatura_agregada_id = '9195d974-64f7-4087-a8e8-25c81aa86ca1'
 WHERE id IN ('24870079-1c1a-40ab-a95a-9e6c8270dd0b', '7a52e68d-d20b-4769-ab5c-c126e9916980') AND fatura_agregada_id IS NULL;

-- ═════════ NF-e 7501 SIMULADAS (AUTORIZADA, homologação, SEM acbr_id → nenhum endpoint chama a ACBr) ═════════
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('cd1a99b8-cab1-4742-a29b-d86a8231ff6a', '24870079-1c1a-40ab-a95a-9e6c8270dd0b', NULL, 'EXPORTACAO', 'AUTORIZADA', NULL, '100', 'homologacao', NULL, NULL, '50261297200417000130550010000000011582046175', 1, 'Autorizado o uso da NF-e', '{"ambiente":"homologacao","infNFe":{"versao":"4.00","ide":{"cUF":50,"cNF":"58204617","natOp":"EXPORTACAO","mod":55,"serie":1,"nNF":1,"dhEmi":"2026-12-01T10:10:00-04:00","tpNF":1,"idDest":3,"cMunFG":"5006606","tpImp":1,"tpEmis":1,"cDV":0,"tpAmb":2,"finNFe":1,"indFinal":0,"indPres":9,"indIntermed":0,"procEmi":0,"verProc":"AduanExp 1.0","NFref":[{"refNFe":"42260778842608000150550010000482131318405724"},{"refNFe":"42260978842608000150550010000511771625190378"}]},"emit":{"CNPJ":"97200417000130","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","xFant":"ALVORADA EXPORT","enderEmit":{"xLgr":"RUA DAS PALMEIRAS","nro":"1200","xBairro":"CENTRO","cMun":"5006606","xMun":"PONTA PORÃ","UF":"MS","CEP":"79900000","cPais":"1058","xPais":"BRASIL","fone":"6734000000"},"IE":"280000000","CRT":3},"dest":{"idEstrangeiro":"801239478","xNome":"DISTRIBUIDORA YVYRÁ PORÃ S.A.","indIEDest":9,"enderDest":{"xLgr":"AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA","nro":"1450","xBairro":"CENTRO","cMun":"9999999","xMun":"PEDRO JUAN CABALLERO","UF":"EX","cPais":"5860","xPais":"Paraguai"},"email":"compras@yvyrapora.demo"},"det":[{"nItem":1,"prod":{"cProd":"PA6060AC","cEAN":"SEM GTIN","xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","NCM":"69072100","CFOP":"7501","uCom":"CX","qCom":420,"vUnCom":77.6088,"vProd":32595.7,"cEANTrib":"SEM GTIN","uTrib":"M2","qTrib":604.8,"vUnTrib":53.895007,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"42260778842608000150550010000482131318405724","qExport":420}}]},"infAdProd":"Qtd. comercial: 420,0000 CX x 77,6088 | Qtd. tributavel: 604,8000 M2 x 53,895007","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}},{"nItem":2,"prod":{"cProd":"PP8080PL","cEAN":"SEM GTIN","xProd":"PORCELANATO 80X80 POLIDO BRANCO GELO","NCM":"69072100","CFOP":"7501","uCom":"CX","qCom":400,"vUnCom":110.4516,"vProd":44180.64,"cEANTrib":"SEM GTIN","uTrib":"M2","qTrib":512,"vUnTrib":86.290312,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"42260978842608000150550010000511771625190378","qExport":400}}]},"infAdProd":"Qtd. comercial: 400,0000 CX x 110,4516 | Qtd. tributavel: 512,0000 M2 x 86,290312","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}}],"total":{"ICMSTot":{"vBC":0,"vICMS":0,"vICMSDeson":0,"vFCP":0,"vBCST":0,"vST":0,"vFCPST":0,"vFCPSTRet":0,"vProd":76776.34,"vFrete":0,"vSeg":0,"vDesc":0,"vII":0,"vIPI":0,"vIPIDevol":0,"vPIS":0,"vCOFINS":0,"vOutro":0,"vNF":76776.34},"IBSCBSTot":{"vBCIBSCBS":0,"gIBS":{"vIBS":0,"vCredPres":0,"vCredPresCondSus":0,"gIBSUF":{"vDif":0,"vDevTrib":0,"vIBSUF":0},"gIBSMun":{"vDif":0,"vDevTrib":0,"vIBSMun":0}},"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0}}},"transp":{"modFrete":0,"transporta":{"CNPJ":"73025360000111","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","xEnder":"AVENIDA INTERNACIONAL, 2800","xMun":"PONTA PORÃ","UF":"MS"},"veicTransp":{"placa":"RVA4C17","UF":"MS"},"reboque":[{"placa":"RVB2F38","UF":"MS"}],"vol":[{"qVol":18,"esp":"PALETES","marca":"VALE DOURADO","nVol":"01/2026","pesoL":25686.4,"pesoB":26082.4}]},"pag":{"detPag":[{"indPag":0,"tPag":"90","vPag":0}]},"exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","xContato":"HAMILTON LUIZ R SILVA","email":"contato@softham.com.br","fone":"67996078885"}}}'::jsonb, '2026-12-01 10:12:00-04', '2026-12-01 10:12:09-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.nfes_saida (id, processo_id, venda_local_id, tipo, status, acbr_id, acbr_status, acbr_environment, xml_url, pdf_url, chave_acesso, numero, motivo_rejeicao, payload, criado_em, atualizado_em)
  VALUES ('c5122568-2834-4afa-abf7-b5e15a118cb7', '7a52e68d-d20b-4769-ab5c-c126e9916980', NULL, 'EXPORTACAO', 'AUTORIZADA', NULL, '100', 'homologacao', NULL, NULL, '50261297200417000130550010000000021739150480', 2, 'Autorizado o uso da NF-e', '{"ambiente":"homologacao","infNFe":{"versao":"4.00","ide":{"cUF":50,"cNF":"73915048","natOp":"EXPORTACAO","mod":55,"serie":1,"nNF":2,"dhEmi":"2026-12-01T10:19:00-04:00","tpNF":1,"idDest":3,"cMunFG":"5006606","tpImp":1,"tpEmis":1,"cDV":0,"tpAmb":2,"finNFe":1,"indFinal":0,"indPres":9,"indIntermed":0,"procEmi":0,"verProc":"AduanExp 1.0","NFref":[{"refNFe":"41261072425102000160550010000204181472058160"},{"refNFe":"41261172425102000160550010000216551159382046"}]},"emit":{"CNPJ":"97200417000130","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","xFant":"ALVORADA EXPORT","enderEmit":{"xLgr":"RUA DAS PALMEIRAS","nro":"1200","xBairro":"CENTRO","cMun":"5006606","xMun":"PONTA PORÃ","UF":"MS","CEP":"79900000","cPais":"1058","xPais":"BRASIL","fone":"6734000000"},"IE":"280000000","CRT":3},"dest":{"idEstrangeiro":"801239478","xNome":"DISTRIBUIDORA YVYRÁ PORÃ S.A.","indIEDest":9,"enderDest":{"xLgr":"AVENIDA DR. JOSÉ GASPAR RODRÍGUEZ DE FRANCIA","nro":"1450","xBairro":"CENTRO","cMun":"9999999","xMun":"PEDRO JUAN CABALLERO","UF":"EX","cPais":"5860","xPais":"Paraguai"},"email":"compras@yvyrapora.demo"},"det":[{"nItem":1,"prod":{"cProd":"AC3-20","cEAN":"SEM GTIN","xProd":"NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL","NCM":"32149000","CFOP":"7501","uCom":"SC","qCom":700,"vUnCom":35.1,"vProd":24570,"cEANTrib":"SEM GTIN","uTrib":"KG","qTrib":14000,"vUnTrib":1.755,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261072425102000160550010000204181472058160","qExport":700}}]},"infAdProd":"Qtd. comercial: 700,0000 SC x 35,10 | Qtd. tributavel: 14.000,0000 KG x 1,755","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}},{"nItem":2,"prod":{"cProd":"AC2-20","cEAN":"SEM GTIN","xProd":"ARGAMASSA COLANTE AC-II CINZA 20KG","NCM":"32149000","CFOP":"7501","uCom":"SC","qCom":600,"vUnCom":24.624,"vProd":14774.4,"cEANTrib":"SEM GTIN","uTrib":"KG","qTrib":12000,"vUnTrib":1.2312,"indTot":1,"detExport":[{"exportInd":{"nRE":"000000000000","chNFe":"41261172425102000160550010000216551159382046","qExport":600}}]},"infAdProd":"Qtd. comercial: 600,0000 SC x 24,624 | Qtd. tributavel: 12.000,0000 KG x 1,2312","imposto":{"ICMS":{"ICMS40":{"orig":0,"CST":"41"}},"PIS":{"PISNT":{"CST":"07"}},"COFINS":{"COFINSNT":{"CST":"07"}},"IBSCBS":{"CST":"410","cClassTrib":"410004"}}}],"total":{"ICMSTot":{"vBC":0,"vICMS":0,"vICMSDeson":0,"vFCP":0,"vBCST":0,"vST":0,"vFCPST":0,"vFCPSTRet":0,"vProd":39344.4,"vFrete":0,"vSeg":0,"vDesc":0,"vII":0,"vIPI":0,"vIPIDevol":0,"vPIS":0,"vCOFINS":0,"vOutro":0,"vNF":39344.4},"IBSCBSTot":{"vBCIBSCBS":0,"gIBS":{"vIBS":0,"vCredPres":0,"vCredPresCondSus":0,"gIBSUF":{"vDif":0,"vDevTrib":0,"vIBSUF":0},"gIBSMun":{"vDif":0,"vDevTrib":0,"vIBSMun":0}},"gCBS":{"vCBS":0,"vDif":0,"vDevTrib":0,"vCredPres":0,"vCredPresCondSus":0}}},"transp":{"modFrete":0,"transporta":{"CNPJ":"73025360000111","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","xEnder":"AVENIDA INTERNACIONAL, 2800","xMun":"PONTA PORÃ","UF":"MS"},"veicTransp":{"placa":"QAT7E52","UF":"MS"},"reboque":[{"placa":"QAU1H09","UF":"MS"}],"vol":[{"qVol":26,"esp":"PALETES","marca":"SERRA AZUL","nVol":"01/2026","pesoL":26000,"pesoB":26572}]},"pag":{"detPag":[{"indPag":0,"tPag":"90","vPag":0}]},"exporta":{"UFSaidaPais":"MS","xLocExporta":"PONTA PORÃ - MS","xLocDespacho":"PONTA PORÃ - MS"},"infRespTec":{"CNPJ":"17504829000124","xContato":"HAMILTON LUIZ R SILVA","email":"contato@softham.com.br","fone":"67996078885"}}}'::jsonb, '2026-12-01 10:21:00-04', '2026-12-01 10:21:09-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.nfe_eventos (id, nfe_saida_id, tipo, acbr_evento_id, sequencia, texto, codigo_status, motivo_status, resposta, criado_em)
  VALUES ('2179747b-9041-4579-a442-4781bee3ba24', 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a', 'CCE', NULL, 1, 'Nos dados adicionais, onde se le PALETES, leia-se PALETES DE MADEIRA TRATADA (HT) CONFORME NIMF 15.', 135, 'Evento registrado e vinculado a NF-e', NULL, '2026-12-01 15:20:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ MIC (1 por caminhão) + VEÍCULOS (cópia congelada) + MOTORISTAS (titular / en lastre) ═════════
INSERT INTO demoexport.mic (id, numero, data, data_retorno, local_origem, local_destino, transportadora_id, cliente_id, moeda_id, cidade_destino_id, origem_mercadoria, valor, frete, seguro, tipo_volumes, qtd_volumes, marca_volumes, peso_bruto, peso_liquido, remetente, destinatario, consignatario, capacidade, doc_transporte, transito_aduaneiro, crt_numero, conhecimento, crt_id, fatura_comercial, registro_exportacao, alfandega_origem, alfandega_destino, rota_id, observacoes, tipo_volume_codigo, frete_usd, criado_em, atualizado_em)
  VALUES ('c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'BR999000001', '2026-12-02', NULL, 'PONTA PORÃ - MS', 'Paraguai', '8a965cf7-2815-4c50-a252-10a2bd059eb0', '2d7db12a-53d1-4639-a011-e80dcf571c20', 3, 3, 'BRASILEIRA', 76776.34, 1200, NULL, 'PALETES', 18, '18 PALETES CONFORME DESCRITO NAS NFS: 1, EM ANEXO.', 26082.4, 25686.4, 'EXPORTADORA ALVORADA DO SUL LTDA', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', NULL, NULL, false, 'BR999000001', 'BR999000001', NULL, '01/2026', NULL, 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY', NULL, 'NF Nº 1', '99', 222.22, '2026-12-02 08:30:00-04', '2026-12-02 08:30:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_nfes_saida (mic_id, nfe_saida_id)
  VALUES ('c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano)
  VALUES ('eb8653eb-2afd-4785-a6ca-9ba4969c0df9', 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'cavalo', 'd918b36c-fe81-4eb7-a31d-d62803261f26', 'RVA4C17', 'VOLVO FH 540', '2021')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano, lacres)
  VALUES ('3369c0d5-7212-48be-aa92-26ba18f0d32e', 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'semi', '37459cbc-f55f-42e4-a622-a5a377000b7c', 'RVB2F38', 'RANDON SR SIDER 3E', '2020', ARRAY['AV4471203','AV4471204']::varchar[])
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('f10717f0-4c6a-4a98-a7b3-42243f2e69a4', 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'titular', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', 'CPF')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('78151170-860b-4155-ab50-fb99a68f4c5e', 'c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'en_lastre', '4aa1f759-7a02-4527-a9cf-8c4153a86b3f', 'RICARDO BENÍTEZ OVIEDO', '4873215', 'CI')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic (id, numero, data, data_retorno, local_origem, local_destino, transportadora_id, cliente_id, moeda_id, cidade_destino_id, origem_mercadoria, valor, frete, seguro, tipo_volumes, qtd_volumes, marca_volumes, peso_bruto, peso_liquido, remetente, destinatario, consignatario, capacidade, doc_transporte, transito_aduaneiro, crt_numero, conhecimento, crt_id, fatura_comercial, registro_exportacao, alfandega_origem, alfandega_destino, rota_id, observacoes, tipo_volume_codigo, frete_usd, criado_em, atualizado_em)
  VALUES ('ba6b6212-23cd-4c6f-a604-47657d0f4171', 'BR999000002', '2026-12-02', NULL, 'PONTA PORÃ - MS', 'Paraguai', '8a965cf7-2815-4c50-a252-10a2bd059eb0', '2d7db12a-53d1-4639-a011-e80dcf571c20', 3, 3, 'BRASILEIRA', 39344.4, 1200, NULL, 'PALETES', 26, '26 PALETES CONFORME DESCRITO NAS NFS: 2, EM ANEXO.', 26572, 26000, 'EXPORTADORA ALVORADA DO SUL LTDA', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', 'DISTRIBUIDORA YVYRÁ PORÃ S.A.', NULL, NULL, false, 'BR999000001', 'BR999000001', NULL, '01/2026', NULL, 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO - PY', NULL, 'NF Nº 2', '99', 222.22, '2026-12-02 08:42:00-04', '2026-12-02 08:42:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_nfes_saida (mic_id, nfe_saida_id)
  VALUES ('ba6b6212-23cd-4c6f-a604-47657d0f4171', 'c5122568-2834-4afa-abf7-b5e15a118cb7')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano)
  VALUES ('1d53f59c-10c3-4fee-a214-7ef7bb82ac5c', 'ba6b6212-23cd-4c6f-a604-47657d0f4171', 'cavalo', '7194b3a7-bdf5-4f24-a4fe-ab351bf70b2d', 'QAT7E52', 'SCANIA R 450', '2020')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_veiculos (id, mic_id, papel, veiculo_id, placa, marca, ano, lacres)
  VALUES ('acd76562-61eb-4ede-ad40-5120049c5ca1', 'ba6b6212-23cd-4c6f-a604-47657d0f4171', 'semi', '167d65c1-d7c4-44ff-a515-6e47335a83ed', 'QAU1H09', 'LIBRELATO SR GRANELEIRO 3E', '2019', ARRAY['AV4471215']::varchar[])
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('d07997d0-a187-49ed-a0e6-31b560eab24a', 'ba6b6212-23cd-4c6f-a604-47657d0f4171', 'titular', '4aa1f759-7a02-4527-a9cf-8c4153a86b3f', 'RICARDO BENÍTEZ OVIEDO', '4873215', 'CI')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mic_motoristas (id, mic_id, papel, motorista_id, nome, documento, documento_tipo)
  VALUES ('0e98e353-44aa-4b78-a797-714a5345ee28', 'ba6b6212-23cd-4c6f-a604-47657d0f4171', 'en_lastre', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', 'CPF')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.mic_veiculos mv
   SET renavam = v.renavam, chassi = v.chassi, capacidade = v.capacidade, proprietario_nome = v.proprietario_nome,
       proprietario_cpf_cnpj = v.proprietario_cpf_cnpj, proprietario_cidade = v.proprietario_cidade, proprietario_uf = v.proprietario_uf,
       proprietario_pais = v.proprietario_pais, dados_congelados_em = '2026-12-02 08:45:00-04'
  FROM demoexport.veiculos_com_dono v
 WHERE v.id = mv.veiculo_id AND mv.dados_congelados_em IS NULL AND mv.mic_id IN ('c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'ba6b6212-23cd-4c6f-a604-47657d0f4171');

-- ═════════ CRT agrupando os 2 MICs (vínculo = o mesmo UPDATE do createCrt) ═════════
INSERT INTO demoexport.crt (id, numero, data, prazo_entrega, memorando_id, cliente_id, transportadora_id, local_emissao, local_responsabilidade, local_entrega, cidade_emissao_id, cidade_transportador_id, cidade_entrega_id, quantidade, peso_bruto, peso_liquido, peso_cubado, moeda_id, valor, valor_declarado, valor_frete, remetente, destinatario, consignatario, notificar, transportador, documentos_anexos, fatura_comercial, registro_exportacao, due, observacoes, frete_forma_pagamento, consignado_a_ordem, criado_em, atualizado_em)
  VALUES ('0de0fbb9-e9fe-4b6c-a28b-c7b3bbda87db', 'BR999000001', '2026-12-02', '2026-12-05', NULL, '2d7db12a-53d1-4639-a011-e80dcf571c20', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'PONTA PORÃ - MS / BRASIL', 'PONTA PORÃ - MS / BRASIL', 'PEDRO JUAN CABALLERO - PY / PARAGUAI', 1, 1, 3, '44 PALETES CONFORME DESCRITO NAS NFS: 1 A 2, EM ANEXO.', 52654.4, 51686.4, NULL, 3, 116120.74, 116120.74, 2400, 'EXPORTADORA ALVORADA DO SUL LTDA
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
CNPJ: 73.025.360/0001-11', 'NFs de 1 A 2
FACTURA COMERCIAL Nº 01/2026', '01/2026', NULL, NULL, 'MERCADERÍA EN TRÁNSITO POR LA FRONTERA SECA PONTA PORÃ / PEDRO JUAN CABALLERO.', 'PREPAID', false, '2026-12-02 09:05:00-04', '2026-12-02 09:05:00-04')
  ON CONFLICT DO NOTHING;
UPDATE demoexport.mic SET crt_id = '0de0fbb9-e9fe-4b6c-a28b-c7b3bbda87db', conhecimento = 'BR999000001', crt_numero = 'BR999000001'
 WHERE id IN ('c4767eae-ce30-4ff5-a68c-8f26547c1c9a', 'ba6b6212-23cd-4c6f-a604-47657d0f4171') AND crt_id IS NULL;
UPDATE demoexport.processos SET crt = 'BR999000001', mic = 'BR999000001' WHERE id = '24870079-1c1a-40ab-a95a-9e6c8270dd0b' AND crt IS NULL;
UPDATE demoexport.processos SET crt = 'BR999000001', mic = 'BR999000002' WHERE id = '7a52e68d-d20b-4769-ab5c-c126e9916980' AND crt IS NULL;

-- ═════════ MDF-e 1 (caminhão 1) — AUTORIZADO simulado, SEM resposta/xml da ACBr ═════════
INSERT INTO demoexport.mdfe (id, serie, numero, chave, ambiente, status, tipo_emitente, uf_inicio, uf_fim, municipio_carga_id, municipio_carga_nome, transportadora_id, veiculo_id, rntrc, produto_predominante, valor_carga, peso_carga, unidade_peso, protocolo, codigo_status, motivo_rejeicao, resposta, xml, encerrado_em, encerrado_municipio_id, observacoes, ativo, municipio_descarga_id, tipo_carga, ncm_predominante, cep_carrega, cep_descarrega, payload_enviado, data_emissao, data_inicio_viagem, criado_em, atualizado_em)
  VALUES ('c3a57d11-a03a-4d16-a568-39898d576be5', 1, 1, '50261297200417000130580010000000011406182739', 'homologacao', 'AUTORIZADO', 2, 'MS', 'MS', 1, 'PONTA PORÃ', '8a965cf7-2815-4c50-a252-10a2bd059eb0', 'd918b36c-fe81-4eb7-a31d-d62803261f26', NULL, 'PORCELANATO ESMALTADO', 76776.34, 26082.4, 1, '950260000183247', 100, 'Autorizado o uso do MDF-e', NULL, NULL, NULL, NULL, 'Carga própria — exportação indireta pela fronteira de Ponta Porã.', true, 1, '05', '69072100', '79904650', '79900000', '{"ambiente":"homologacao","infMDFe":{"versao":"3.00","ide":{"cUF":50,"tpAmb":2,"tpEmit":2,"mod":58,"serie":1,"nMDF":1,"cMDF":"40618273","modal":1,"dhEmi":"2026-12-02T09:29:00-04:00","tpEmis":1,"procEmi":"0","verProc":"AduanExp 1.0","UFIni":"MS","UFFim":"MS","dhIniViagem":"2026-12-02T09:58:00-04:00","infMunCarrega":[{"cMunCarrega":"5006606","xMunCarrega":"PONTA PORÃ"}]},"emit":{"CNPJ":"97200417000130","IE":"280000000","xNome":"EXPORTADORA ALVORADA DO SUL LTDA","xFant":"ALVORADA EXPORT","enderEmit":{"xLgr":"RUA DAS PALMEIRAS","nro":"1200","xBairro":"CENTRO","cMun":"5006606","xMun":"PONTA PORÃ","CEP":"79900000","UF":"MS","fone":"6734000000"}},"infModal":{"versaoModal":"3.00","rodo":{"veicTracao":{"placa":"RVA4C17","RENAVAM":"01298374561","tara":8950,"prop":{"CNPJ":"73025360000111","RNTRC":"04512873","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","UF":"MS","tpProp":2},"condutor":[{"xNome":"CARLOS ANTÔNIO MENDES","CPF":"41827395664"}],"tpRod":"03","tpCar":"00","UF":"MS"},"veicReboque":[{"placa":"RVB2F38","RENAVAM":"01187465320","tara":7850,"capKG":33000,"prop":{"CNPJ":"73025360000111","RNTRC":"04512873","xNome":"TRANSVALE FRONTEIRA LOGÍSTICA LTDA","IE":"283619040","UF":"MS","tpProp":2},"tpCar":"05","UF":"MS"}]}},"infDoc":{"infMunDescarga":[{"cMunDescarga":"5006606","xMunDescarga":"PONTA PORÃ","infNFe":[{"chNFe":"50261297200417000130550010000000011582046175"}]}]},"prodPred":{"tpCarga":"05","xProd":"PORCELANATO ESMALTADO","NCM":"69072100","infLotacao":{"infLocalCarrega":{"CEP":"79904650"},"infLocalDescarrega":{"CEP":"79900000"}}},"tot":{"qNFe":1,"vCarga":76776.34,"cUnid":"01","qCarga":26082.4},"infAdic":{"infCpl":"Carga própria — exportação indireta pela fronteira de Ponta Porã."},"infRespTec":{"CNPJ":"17504829000124","xContato":"HAMILTON LUIZ R SILVA","email":"contato@softham.com.br","fone":"67996078885"}}}'::jsonb, '2026-12-02 09:31:00-04', '2026-12-02 10:00:00-04', '2026-12-02 09:20:00-04', '2026-12-02 09:31:20-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mdfe_condutores (id, mdfe_id, motorista_id, nome, cpf, criado_em)
  VALUES ('a29b6125-b722-407d-a2ba-e25c99c1539e', 'c3a57d11-a03a-4d16-a568-39898d576be5', '34828253-b7d9-4490-a19a-d1d140109c59', 'CARLOS ANTÔNIO MENDES', '418.273.956-64', '2026-12-02 09:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mdfe_documentos (id, mdfe_id, tipo, chave, nfe_saida_id, valor, peso, municipio_descarga_id, municipio_descarga_nome, criado_em)
  VALUES ('b63cc957-b273-4ea1-a2a2-8f36bb32ab59', 'c3a57d11-a03a-4d16-a568-39898d576be5', 'NFE', '50261297200417000130550010000000011582046175', 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a', 76776.34, 26082.4, 1, 'PONTA PORÃ', '2026-12-02 09:20:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mdfe_reboques (id, mdfe_id, veiculo_id, ordem)
  VALUES ('4817ce1a-73a5-4a76-a371-2ee7857a7337', 'c3a57d11-a03a-4d16-a568-39898d576be5', '37459cbc-f55f-42e4-a622-a5a377000b7c', 1)
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.mdfe_eventos (id, mdfe_id, evento, sequencia, justificativa, protocolo, codigo_status, resposta, usuario_id, usuario_nome, data_evento, criado_em)
  VALUES ('d2b6762d-7f17-498c-a8a9-1792105b2945', 'c3a57d11-a03a-4d16-a568-39898d576be5', 'AUTORIZACAO', 1, NULL, '950260000183247', 100, NULL, NULL, 'OPERADOR DEMO', '2026-12-02 09:31:20-04', '2026-12-02 09:31:20-04')
  ON CONFLICT DO NOTHING;

-- ═════════ CHAVEAMENTO 1 ═════════
INSERT INTO demoexport.chaveamentos (id, numero, observacao, criado_em)
  VALUES ('31cf7be7-a0e7-4424-a6c1-9b110a311268', 1, 'Embarque CRT BR999000001 — Distribuidora Yvyrá Porã (2 carretas).', '2026-12-03 16:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.chaveamento_processos (chaveamento_id, processo_id)
  VALUES ('31cf7be7-a0e7-4424-a6c1-9b110a311268', '24870079-1c1a-40ab-a95a-9e6c8270dd0b')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.chaveamento_processos (chaveamento_id, processo_id)
  VALUES ('31cf7be7-a0e7-4424-a6c1-9b110a311268', '7a52e68d-d20b-4769-ab5c-c126e9916980')
  ON CONFLICT DO NOTHING;

-- ═════════ DU-E em RASCUNHO (validação), ligada ao CRT — SEM número (nenhum job a consulta) ═════════
INSERT INTO demoexport.due (id, processo_id, nfe_saida_id, ambiente, status, numero, declarante_cnpj, moeda, crt_id, criado_em, atualizado_em)
  VALUES ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', NULL, NULL, 'validacao', 'RASCUNHO', NULL, '97200417000130', 'USD', '0de0fbb9-e9fe-4b6c-a28b-c7b3bbda87db', '2026-12-03 09:40:00-04', '2026-12-03 10:05:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_nfes (due_id, nfe_saida_id, processo_id, criado_em)
  VALUES ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a', '24870079-1c1a-40ab-a95a-9e6c8270dd0b', '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_nfes (due_id, nfe_saida_id, processo_id, criado_em)
  VALUES ('12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'c5122568-2834-4afa-abf7-b5e15a118cb7', '7a52e68d-d20b-4769-ab5c-c126e9916980', '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('88fa47ea-a6ff-43be-a7cb-3caddaa6f765', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 1, '67e707da-bd47-4848-abe6-66321cce0aff', 1, '69072100', 'PORCELANATO 60X60 ACETINADO BEGE AREIA', 6036.24, 6036.24, 13910.4, 604.8, 'PY', NULL, 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a', ARRAY['80000']::varchar[], '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('191b06e0-8c6d-4ee0-ac89-ac3f934e20b5', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 2, '834d744b-a5dc-45dd-acbb-97ce09fe0c15', 2, '69072100', 'PORCELANATO 80X80 POLIDO BRANCO GELO', 8181.6, 8181.6, 11776, 512, 'PY', NULL, 'cd1a99b8-cab1-4742-a29b-d86a8231ff6a', ARRAY['80000']::varchar[], '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('0569ce8a-e16a-401a-a207-a65198c54be3', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 3, '7727411e-5d8f-41c6-a1a6-1a83ab3b63d5', 1, '32149000', 'ARGAMASSA COLANTE AC-III CINZA 20KG', 4550, 4550, 14000, 14000, 'PY', NULL, 'c5122568-2834-4afa-abf7-b5e15a118cb7', ARRAY['80000']::varchar[], '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_itens (id, due_id, sequencia, item_processo_id, invoice_line, ncm, descricao_complementar, valor_local_embarque, valor_condicao_venda, peso_liquido, quantidade_estatistica, pais_destino_iso, atributos, nfe_saida_id, enquadramentos, criado_em)
  VALUES ('b68b3a24-ddf6-4657-a175-663df7078768', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 4, '0acb9c5e-c5bc-4a46-ae33-f1c1dd235cb3', 2, '32149000', 'ARGAMASSA COLANTE AC-II CINZA 20KG', 2736, 2736, 12000, 12000, 'PY', NULL, 'c5122568-2834-4afa-abf7-b5e15a118cb7', ARRAY['80000']::varchar[], '2026-12-03 09:40:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, nota_entrada_id)
  VALUES ('00925b04-cf7f-437b-ac54-75d34d5c8005', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', NULL, 'REMESSA', '42260778842608000150550010000482131318405724', '78842608000150', 'c9927725-84ca-46f9-a38d-0602513a8a10')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('34b873fb-ca33-4c5c-add2-98454a31f484', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', '88fa47ea-a6ff-43be-a7cb-3caddaa6f765', 'REMESSA', '42260778842608000150550010000482131318405724', '78842608000150', 1, 604.8, 'c9927725-84ca-46f9-a38d-0602513a8a10')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, nota_entrada_id)
  VALUES ('f7232f50-168e-4b68-a743-45f5c56be8c5', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', NULL, 'REMESSA', '42260978842608000150550010000511771625190378', '78842608000150', '57b1d413-ccdd-41bb-acc3-4480a7120d97')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('f1a1c493-0338-432e-aab4-79395e2570f4', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', '191b06e0-8c6d-4ee0-ac89-ac3f934e20b5', 'REMESSA', '42260978842608000150550010000511771625190378', '78842608000150', 1, 400, '57b1d413-ccdd-41bb-acc3-4480a7120d97')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, nota_entrada_id)
  VALUES ('8bbdfd9c-1ff1-45e0-a7bd-016fb01a6dc4', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', NULL, 'REMESSA', '41261072425102000160550010000204181472058160', '72425102000160', '222bf58f-dd9b-47aa-abbb-838ed12480ff')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('95d0aa20-f164-4c1c-acde-79a8b93f360f', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', '0569ce8a-e16a-401a-a207-a65198c54be3', 'REMESSA', '41261072425102000160550010000204181472058160', '72425102000160', 1, 14000, '222bf58f-dd9b-47aa-abbb-838ed12480ff')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, nota_entrada_id)
  VALUES ('04a04902-b4ef-4278-a07d-50443679a87f', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', NULL, 'REMESSA', '41261172425102000160550010000216551159382046', '72425102000160', 'b3d6f43e-be20-42e5-aac5-d2c2603ba22b')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.due_notas_ref (id, due_id, due_item_id, tipo, chave, emitente_documento, item_nota, quantidade, nota_entrada_id)
  VALUES ('73559017-69dd-4036-ae4f-aeeb36cabd9e', '12e855a0-bba4-4d67-a891-27ca61d8e8d7', 'b68b3a24-ddf6-4657-a175-663df7078768', 'REMESSA', '41261172425102000160550010000216551159382046', '72425102000160', 1, 12000, 'b3d6f43e-be20-42e5-aac5-d2c2603ba22b')
  ON CONFLICT DO NOTHING;

-- ═════════ PROFORMA 001/2026 (serviço avulso, NCMs confirmadas) + memória de NCM ═════════
INSERT INTO demoexport.proformas (id, numero, ano, referencia, data, importador_id, importador_nome, importador_doc, importador_endereco, fabricante_nome, fabricante_doc, pedido_origem, incoterm_id, incoterm_sigla, forma_pagamento, moeda_id, moeda_simbolo, volumes_qtd, volumes_especie, peso_bruto, peso_liquido, transporte, porto_embarque, porto_destino, fronteira_cruze, pais_origem, pais_destino, valor_frete, valor_total, observacoes, status, ativo, criado_em, atualizado_em)
  VALUES ('6e395f4a-3281-4b8c-abb4-1a972c9823f2', 1, 2026, '001/2026', '2026-11-18', '0f2ceb36-ec53-4fa9-a668-69279533226e', 'COMERCIAL ARASÁ S.R.L.', '80098412-9', 'CALLE MARISCAL LÓPEZ, 870 — JARDÍN AURORA — PEDRO JUAN CABALLERO / PARAGUAY', 'CERÂMICA VALE DOURADO LTDA', '78.842.608/0001-50', 'PEDIDO 0457/2026', 7, 'CPT', '30% ANTICIPADO / 70% CONTRA ENTREGA', 1, 'US$', 34, 'PALETAS', 27324, 26576, 'RODOVIARIO', 'PONTA PORÃ - MS', 'PEDRO JUAN CABALLERO', 'PONTA PORÃ / PEDRO JUAN CABALLERO', 'BRASIL', 'PARAGUAY', 0, 34521.6, 'Precios en dólares estadounidenses. Validez de la oferta: 15 días.', 'EMITIDA', true, '2026-11-18 14:00:00-04', '2026-11-18 14:35:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_itens (id, proforma_id, sequencia, codigo, descricao, ncm, ncm_origem, ncm_confirmado, quantidade, valor_unitario, valor_total, criado_em)
  VALUES ('7fe90cc7-7a93-4089-a88f-67e3f4deaed5', '6e395f4a-3281-4b8c-abb4-1a972c9823f2', 1, 'PA6060AC', 'PORCELANATO 60X60 ACETINADO BEGE AREIA (CAJA 1,44 M2)', '69072100', 'DIGITADO', true, 1152, 10.25, 11808, '2026-11-18 14:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_ncm_memoria (id, fabricante_key, codigo_norm, ncm, descricao, usos, ultima_vez)
  VALUES ('73e08bf1-2fb7-4fe4-ae67-bf9ae76c5349', '78842608000150', 'PA6060AC', '69072100', 'PORCELANATO 60X60 ACETINADO BEGE AREIA (CAJA 1,44 M2)', 1, '2026-11-18 14:35:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_itens (id, proforma_id, sequencia, codigo, descricao, ncm, ncm_origem, ncm_confirmado, quantidade, valor_unitario, valor_total, criado_em)
  VALUES ('2217c460-ace3-4375-adc0-a5f68f974d00', '6e395f4a-3281-4b8c-abb4-1a972c9823f2', 2, 'PP8080PL', 'PORCELANATO 80X80 PULIDO BLANCO HIELO (CAJA 1,28 M2)', '69072100', 'HISTORICO', true, 768, 15.4, 11827.2, '2026-11-18 14:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_ncm_memoria (id, fabricante_key, codigo_norm, ncm, descricao, usos, ultima_vez)
  VALUES ('1d82e85a-fb33-45e5-ac0a-4c3fa6b387c5', '78842608000150', 'PP8080PL', '69072100', 'PORCELANATO 80X80 PULIDO BLANCO HIELO (CAJA 1,28 M2)', 1, '2026-11-18 14:35:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_itens (id, proforma_id, sequencia, codigo, descricao, ncm, ncm_origem, ncm_confirmado, quantidade, valor_unitario, valor_total, criado_em)
  VALUES ('8f6304d3-23a2-435b-a7a3-11917d16c481', '6e395f4a-3281-4b8c-abb4-1a972c9823f2', 3, 'PP60120PL', 'PORCELANATO 60X120 PULIDO GRIS NUBE (CAJA 1,44 M2)', '69072100', 'SUGERIDO_IA', true, 576, 18.9, 10886.4, '2026-11-18 14:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.proforma_ncm_memoria (id, fabricante_key, codigo_norm, ncm, descricao, usos, ultima_vez)
  VALUES ('9de25a83-fe62-4575-ac3c-e2b677cfc39a', '78842608000150', 'PP60120PL', '69072100', 'PORCELANATO 60X120 PULIDO GRIS NUBE (CAJA 1,44 M2)', 1, '2026-11-18 14:35:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ DEVOLUÇÃO em RASCUNHO (status ABERTA, nada emitido) — 50 sacos da NF 19876 ═════════
INSERT INTO demoexport.vendas_locais (id, cliente_id, data, percentual_acrescimo, subtotal, total, observacoes, status, finalidade, chave_referenciada, xml_origem, numero_nfe, modalidade_frete, qtd_volumes, especie_volumes, marca_volumes, peso_bruto, peso_liquido, transportadora_nome, transportadora_documento, transportadora_ie, transportadora_endereco, transportadora_municipio, transportadora_uf, veiculo_placa, veiculo_uf, veiculo_rntrc, destinatario_snapshot, criado_em, atualizado_em)
  VALUES ('aeee3e85-e682-43af-a0ff-178af1849661', NULL, '2026-12-02', 0, 1125, 1125, 'Devolução parcial: 50 sacos com embalagem rompida no recebimento (laudo de avaria anexo ao processo de compra).', 'ABERTA', 'DEVOLUCAO', '41260972425102000160550010000198761508273190', '<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe41260972425102000160550010000198761508273190" versao="4.00"><ide><cUF>41</cUF><cNF>50827319</cNF><natOp>REMESSA COM FIM ESPECIFICO DE EXPORTACAO</natOp><mod>55</mod><serie>1</serie><nNF>19876</nNF><dhEmi>2026-09-20T15:40:00-03:00</dhEmi><dhSaiEnt>2026-09-20T15:40:00-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>2</idDest><cMunFG>4115200</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>9</indPres><procEmi>0</procEmi><verProc>ERP 4.2.1</verProc></ide><emit><CNPJ>72425102000160</CNPJ><xNome>ARGAMASSAS SERRA AZUL LTDA</xNome><xFant>SERRA AZUL</xFant><enderEmit><xLgr>RUA DAS INDÚSTRIAS</xLgr><nro>4500</nro><xBairro>PARQUE INDUSTRIAL NORTE</xBairro><cMun>4115200</cMun><xMun>MARINGÁ</xMun><UF>PR</UF><CEP>87065300</CEP><cPais>1058</cPais><xPais>BRASIL</xPais><fone>4432665100</fone></enderEmit><IE>9041823540</IE><CRT>3</CRT></emit><dest><CNPJ>97200417000130</CNPJ><xNome>EXPORTADORA ALVORADA DO SUL LTDA</xNome><enderDest><xLgr>RUA DAS PALMEIRAS</xLgr><nro>1200</nro><xBairro>CENTRO</xBairro><cMun>5006606</cMun><xMun>PONTA PORA</xMun><UF>MS</UF><CEP>79900000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>280000000</IE><email>contato@alvoradaexport.com.br</email></dest><det nItem="1"><prod><cProd>AC2-20</cProd><cEAN>SEM GTIN</cEAN><xProd>ARGAMASSA COLANTE AC-II CINZA 20KG</xProd><NCM>32149000</NCM><CFOP>6501</CFOP><uCom>SC</uCom><qCom>500.0000</qCom><vUnCom>22.5000000000</vUnCom><vProd>11250.00</vProd><cEANTrib>SEM GTIN</cEANTrib><uTrib>KG</uTrib><qTrib>10000.0000</qTrib><vUnTrib>1.1250000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS40><orig>0</orig><CST>41</CST></ICMS40></ICMS><PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS></imposto></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>11250.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>11250.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><vol><qVol>10</qVol><esp>PALETES</esp><marca>SERRA AZUL</marca><pesoL>10000.000</pesoL><pesoB>10220.000</pesoB></vol></transp><cobr><fat><nFat>19876</nFat><vOrig>11250.00</vOrig><vDesc>0.00</vDesc><vLiq>11250.00</vLiq></fat><dup><nDup>001</nDup><dVenc>2026-10-20</dVenc><vDup>3750.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-11-19</dVenc><vDup>3750.00</vDup></dup><dup><nDup>003</nDup><dVenc>2026-12-19</dVenc><vDup>3750.00</vDup></dup></cobr><pag><detPag><indPag>1</indPag><tPag>15</tPag><vPag>11250.00</vPag></detPag></pag><infAdic><infCpl>MERCADORIA REMETIDA COM O FIM ESPECIFICO DE EXPORTACAO. NAO INCIDENCIA DO ICMS NOS TERMOS DA LEGISLACAO VIGENTE. PEDIDO 4876.</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>SVRS202609011200</verAplic><chNFe>41260972425102000160550010000198761508273190</chNFe><dhRecbto>2026-09-20T15:41:00-03:00</dhRecbto><nProt>141260000019876</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>', NULL, '1', 1, 'PALETE', 'SERRA AZUL', 1022, 1000, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '{"cnpj":"72425102000160","nome":"ARGAMASSAS SERRA AZUL LTDA","ie":"9041823540","uf":"PR","municipio":"MARINGÁ"}'::jsonb, '2026-12-02 14:10:00-04', '2026-12-02 14:10:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.vendas_locais_itens (id, venda_id, produto_id, codigo_fabrica, descricao, ncm, unidade, cfop, quantidade, valor_base, valor_unitario, valor_total, numero_item_origem)
  VALUES ('1234ad56-5673-4396-a881-b7f071ce79e6', 'aeee3e85-e682-43af-a0ff-178af1849661', NULL, 'AC2-20', 'ARGAMASSA COLANTE AC-II CINZA 20KG', '32149000', 'SC', '6503', 50, NULL, 22.5, 1125, 1)
  ON CONFLICT DO NOTHING;

-- ═════════ LIVRO CAIXA — lançamentos ═════════
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (1, 1, '2026-08-06', 'Pagto: NF 48213 · CERÂMICA VALE DOURADO LTDA • Doc 48213', 'D', 21558, NULL, NULL, '48213', 'CP', 1, '2026-08-06 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (2, 1, '2026-09-04', 'Pagto: NF 48213 · CERÂMICA VALE DOURADO LTDA • Doc 48213', 'D', 21558, NULL, NULL, '48213', 'CP', 2, '2026-09-04 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (3, 1, '2026-10-20', 'Pagto: NF 51177 · CERÂMICA VALE DOURADO LTDA • Doc 51177', 'D', 17045, NULL, NULL, '51177', 'CP', 3, '2026-10-20 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (4, 1, '2026-11-19', 'Pagto: NF 51177 · CERÂMICA VALE DOURADO LTDA • Doc 51177', 'D', 17045, NULL, NULL, '51177', 'CP', 4, '2026-11-19 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (5, 1, '2026-10-20', 'Pagto: NF 19876 · ARGAMASSAS SERRA AZUL LTDA • Doc 19876', 'D', 3750, NULL, NULL, '19876', 'CP', 6, '2026-10-20 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (6, 1, '2026-11-18', 'Pagto: NF 19876 · ARGAMASSAS SERRA AZUL LTDA • Doc 19876', 'D', 3750, NULL, NULL, '19876', 'CP', 7, '2026-11-18 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (7, 1, '2026-11-24', 'Pagto: NF 20418 · ARGAMASSAS SERRA AZUL LTDA • Doc 20418', 'D', 14625, NULL, NULL, '20418', 'CP', 9, '2026-11-24 10:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (8, 1, '2026-11-28', 'Recebimento antecipado 30% — Fatura 01/2026 — DISTRIBUIDORA YVYRÁ PORÃ S.A.', 'C', 34836.22, 3, 1, 'FAT 01/2026', 'MA', NULL, '2026-11-28 11:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (9, 1, '2026-11-30', 'Tarifas bancárias — novembro/2026', 'D', 86.4, 44, 3, NULL, 'MA', NULL, '2026-11-30 11:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (10, 1, '2026-12-02', 'Honorários de despacho aduaneiro — CRT BR999000001', 'D', 1650, 30, 7, 'RPA 118', 'MA', NULL, '2026-12-02 11:00:00-04')
  ON CONFLICT DO NOTHING;
INSERT INTO demoexport.livro_caixa_lancamentos (id, conta_id, data, historico, tipo, valor, id_plano_contas, id_centro_custo, documento, origem, id_parcela_origem, criado_em)
  VALUES (11, 1, '2026-12-03', 'Frete Ponta Porã → Pedro Juan Caballero (2 carretas) — TRANSVALE', 'D', 2400, 30, 7, 'FAT 7731', 'MA', NULL, '2026-12-03 11:00:00-04')
  ON CONFLICT DO NOTHING;

-- ═════════ RECOMPUTE parcelas/contas a partir do ledger (idempotente) ═════════
UPDATE demoexport.fin_parcelas_pagar pp SET valor_pago = b.pago, status = CASE WHEN b.pago >= pp.valor - 0.01 THEN 'PAGO' ELSE 'ABERTO' END,
       data_pagamento = CASE WHEN b.pago >= pp.valor - 0.01 THEN b.ult END
  FROM (SELECT id_parcela, SUM(CASE WHEN tipo='BAIXA' THEN valor_pago ELSE -valor_pago END) AS pago, MAX(CASE WHEN tipo='BAIXA' THEN data END) AS ult
          FROM demoexport.fin_baixas_pagar GROUP BY id_parcela) b
 WHERE b.id_parcela = pp.id AND pp.id_conta_pagar BETWEEN 1 AND 6;
UPDATE demoexport.fin_contas_pagar cp SET valor_pago = t.total_pago, status = CASE WHEN t.total = t.pagas THEN 'PAGO' ELSE 'ABERTO' END,
       data_pagamento = CASE WHEN t.total = t.pagas THEN t.ult END
  FROM (SELECT id_conta_pagar, COUNT(*) total, COUNT(*) FILTER (WHERE status='PAGO') pagas, COALESCE(SUM(valor_pago),0) total_pago, MAX(data_pagamento) ult
          FROM demoexport.fin_parcelas_pagar GROUP BY id_conta_pagar) t
 WHERE t.id_conta_pagar = cp.id AND cp.id BETWEEN 1 AND 6;

-- ═════════ NUMERAÇÃO (só avança) + SEQUÊNCIAS das tabelas com id inteiro ═════════
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 4), atualizado_em = now() WHERE tipo_documento_codigo = 'NFE_EXPORT' AND proximo_numero < 4;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 3), atualizado_em = now() WHERE tipo_documento_codigo = 'MIC' AND proximo_numero < 3;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 2), atualizado_em = now() WHERE tipo_documento_codigo = 'CRT' AND proximo_numero < 2;
UPDATE demoexport.numeracao_fiscal SET proximo_numero = GREATEST(proximo_numero, 2), atualizado_em = now() WHERE tipo_documento_codigo = 'MDFE' AND proximo_numero < 2;
SELECT setval('demoexport.fin_contas_pagar_id_seq',        GREATEST((SELECT MAX(id) FROM demoexport.fin_contas_pagar), 1));
SELECT setval('demoexport.fin_parcelas_pagar_id_seq',      GREATEST((SELECT MAX(id) FROM demoexport.fin_parcelas_pagar), 1));
SELECT setval('demoexport.fin_baixas_pagar_id_seq',        GREATEST((SELECT MAX(id) FROM demoexport.fin_baixas_pagar), 1));
SELECT setval('demoexport.livro_caixa_contas_id_seq',      GREATEST((SELECT MAX(id) FROM demoexport.livro_caixa_contas), 1));
SELECT setval('demoexport.livro_caixa_lancamentos_id_seq', GREATEST((SELECT MAX(id) FROM demoexport.livro_caixa_lancamentos), 1));

COMMIT;

