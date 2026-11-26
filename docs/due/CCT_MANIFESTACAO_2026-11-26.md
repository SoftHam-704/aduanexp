# CCT — Manifestação de Dados de Embarque (visita ao Portal, 26/11/2026)

> Item **3.6** do `docs/PLANO_DUE_E_DESPACHANTES.md`. Visita **só de leitura** ao Portal Único com o
> e-CPF do representante da Colorado Transportes (perfil **TRANSPORTADOR**). Nada foi preenchido nem gravado.
> Prints em `docs/due/cct-manifestacao-2026-11-26/`.

## Como se entra

- Portal Único → Cadeia Logística → **Transportador** → certificado.
- O **e-CNPJ** da transportadora é recusado (`PLAT-ER2023`, "não possui habilitação para atuar no perfil
  selecionado" [TRANSPORT]). Entra o **e-CPF do representante** cadastrado (na Colorado Transportes, o Cristian).
- Chrome guarda o certificado escolhido até fechar → trocar de certificado = `chrome://restart`.
- Menu: **Exportação → Carga e Trânsito → Manifestação dos Dados de Embarque** → *Manifestar* /
  *Consultar e Atualizar* / *Imprimir Documento de Transporte*.

## O formulário "Manifestar Dados de Embarque" (3 etapas)

1. **Dados Gerais:** CNPJ/CPF do manifestador (vem do login), **Tipo doc. transporte** (`DTAI`, `MIC/DTA`,
   `OUTROS`, `TIF/DTA` — rodoviário Paraguai = **MIC/DTA**), "O transportador é o exportador?" (Sim/Não),
   observações (= campo 40 do MIC).
2. **Cargas** (não aberto — exigiria preencher a etapa 1).
3. **Resumo.**

## Uma manifestação real (fatura 86/2026, caminhão 1 de 2) — o que o Portal guarda

Consulta por DU-E devolveu **duas** manifestações (uma por caminhão/MIC: BR630004126 e BR630004127).

| Aba | Campos |
|---|---|
| Cabeçalho | via RODOVIÁRIA · veículo (cavalo / reboque) · **documento de transporte = nº do MIC** · emissão · manifestador · data/hora |
| Dados Gerais | tipo MIC/DTA · transportador é exportador? Não · carga para despacho? Sim · trânsito aduaneiro internacional? Não · país/cidade de destino final · **RUT** (nº gerado pelo sistema, ex. `26BR955569E`) · **forma de registro "Por Tela"** (⇒ existe outra forma — arquivo/API) · responsável (CPF) · observações (campo 40) · **local de partida** e **de transposição de fronteira**: unidade RFB `147800 ALF Ponta Porã`, recinto `1941902 Ponto de Fronteira Alfandegado`, coordenadas |
| Transportador e Veículo | transportador · nacionalidade · tipo de transporte (Regular) · **licença TNTI + vencimento** · **chassi**, ano, marca, capacidade de tração (t) · transportador é proprietário? · condutor (nome, **tipo e nº de documento — RG**) · tipo de veículo ("Cavalo com Um Reboque") · tabela placa / **tara (kg)** / lacres por unidade |
| Conhecimento | lista de conhecimentos (**CRT**) com emissão, consignatário, país, **DU-E**. Detalhe do conhecimento: consignado à ordem, frete (valor, moeda, Collect/Prepaid), remetente, destinatário + endereço, aduana de destino, país de origem, **valor FOT** e moeda, moeda do seguro, tipo de volume (nome + código, ex. BULTOS/99), qtd. volumes, peso bruto, descrição, documentos anexos (DU-E + fatura), DU-E + **MRUC**, e **as NF-e manifestadas para despacho** (nº, modelo, série, emitente, chave, data/hora da inclusão) |
| Dados da Rota de Trânsito | prazo (24 h) · descrição da rota · cidade/aduana/recinto de partida e de saída (Brasil) · cidade/aduana/recinto de entrada e de destino (Paraguai: `PYPJC`, aduana `010`, recinto `ADM4686 DEPOSITO 001 PJC`) |
| Histórico de Situações | **Manifestado para despacho** (09:26, CPF do transportador) → **Manifestado** (13:42, outro CPF) → **Concluído** (14:31, outro CPF) |

**Ponto-chave:** o conhecimento do caminhão 1 traz **a parte da carga deste caminhão** (1.381 volumes,
32.358,044 kg, FOT 32.934,65, 7 NF-e) — **idêntico ao MIC BR630004126 do AduanExp**. A manifestação é,
na prática, **o MIC transcrito no Portal**.

## Comparação com o que o AduanExp já tem (Colorado, só leitura)

| Dado do CCT | No AduanExp | Situação |
|---|---|---|
| Nº do MIC, data, CRT, DU-E, fatura | `mic.numero`, `crt_numero`, `registro_exportacao`, `fatura_comercial` | ✅ batem |
| Volumes, peso bruto, valor FOT, NF-e do caminhão | `mic.qtd_volumes`, `peso_bruto`, `valor`, notas do MIC | ✅ batem (1381 / 32.358,044 / 32.934,65) |
| Placas, marca, ano, capacidade | `veiculos` | ✅ |
| Remetente, destinatário, endereço | CRT | ✅ |
| Aduanas e recintos | `mic.alfandega_*` (texto) | 🔶 temos o nome, falta o **código** (147800 / 1941902 / 010 / ADM4686) — fixo por corredor |
| Condutor | `motoristas` (`rg_cedula`) | 🔶 conferir se o RG está preenchido |
| **Chassi** | — | ❌ não existe em `veiculos` |
| **Licença TNTI + vencimento** | — (`transportadoras.rntrc` é outra coisa) | ❌ |
| **Tara em kg por unidade** | `veiculos.tara` = 17,00 (t?) nos dois | ⚠️ CCT diz 7.900 kg (cavalo) / 7.040 kg (reboque) — **dado divergente** |
| Frete | `mic.frete` 500,00 | ⚠️ CCT: **167,00 USD, Collect** — moeda/valor diferentes |
| Tipo de volume com código (BULTOS / 99) | texto livre | 🔶 precisa de tabela |
| RUT, MRUC | — | gerados pelo Portal (só guardar o retorno) |

## A API (pesquisada em 26/11 — sem chamar o Portal)

Especificação oficial `cct-ext.json` ("CCT Exportação" 2.0.0, cópia em `docs/due/cct-ext.json`) + XSD e
exemplos oficiais em `docs/due/oficial-2026-11/cct/`.

- **O endpoint do nosso caso:** `POST /cct/api/ext/carga/manifestacao-dados-embarque-pre-acd` —
  "Manifestar Dados de Embarque para Exportação de um **MIC/DTA Pré-ACD**". Corpo **XML**
  (`ManifestacoesExportacaoPreACDMicDTO`, XSD `manifesto/ManifestacaoExportacaoPreACDMic.xsd`). É exatamente
  o caso real: MIC/DTA, "carga a ser enviada para despacho = Sim", situação **"Manifestado para despacho"**.
- O outro, `POST /ext/carga/manifestacao-dados-embarque`, é para documento **sem MIC** e carga **não**
  enviada a despacho (`TipoDocumentoTransporteSemMIC`, `indCargaEnviadaDespacho = Não`) — não é o nosso.
- Lote: `manifestacao` é lista (vários caminhões num envio), cada um com `identificacaoManifestacao` própria.
- Ambientes: `val.portalunico.siscomex.gov.br` (validação) e `portalunico.siscomex.gov.br` (produção) — os
  mesmos do cliente da DU-E (`siscomex.client`).

**Estrutura do XML pré-ACD (campo → de onde sai no AduanExp):**

| Bloco | Campos | Origem no AduanExp |
|---|---|---|
| `infoGeral` | CNPJ/CPF do manifestador, país e cidade de destino, trânsito aduaneiro internacional (S/N), `docTransporte` (nº + data do **MIC**), `localSaida` (**URF + RA**), observações (campo 40) | MIC + corredor |
| `veiculo` | **chassi**, ano, marca, capacidade de tração (t); `truck` **ou** `cavaloComReboque` (placa + **tara em kg** + até 4 lacres; até 3 reboques); `condutor` (CPF **ou** nome + documento + tipo); `proprietario` (só se não for o transportador) | `veiculos`, `motoristas` |
| `transportador` | apólice de seguro + vencimento (opcionais); `brasileiroRegular` → **licença TNTI** (ou próprio/ocasional/estrangeiro) | `transportadoras` (falta TNTI) |
| `conhecimentos` **ou** `carga` | por conhecimento: nº do **CRT**, data, frete (**sempre em dólar**, forma de pagamento, valor) e a carga | CRT / MIC |
| `carga` | consignatário (à ordem? país, nome, endereço, id fiscal), remetente (CNPJ), destinatário (nome + endereço), aduana de destino, país de origem, **valor FOT + moeda**, seguro, **código do tipo de volume**, qtd. volumes, peso bruto (kg), descrição (≤1000), documentos anexos (≤400), **`nfes` = chaves das NF-e (até 100)** | MIC + NF-e 7501 autorizadas |
| `rota` | tempo de percurso (h), descrição, cidade de partida/saída/entrada/destino (código **UN/LOCODE** 5 letras: `BRPPA`, `PYPJC`), **aduana e lugar operativo** de entrada e de destino, rotas de passagem | fixo por corredor (`rota_id` do MIC) |

**Credencial:** a API aceita a **chave de acesso** do Portal (mesmo mecanismo da DU-E). O representante
(Cristian) gera no Portal → ícone de usuário → Chaves de acesso → Incluir → tipo **Pessoa Jurídica**
(Colorado Transportes) ou Física, **perfil TRANSPORT**, validade. Não precisa entregar o certificado.
O AduanExp já guarda chave PF criptografada para a DU-E — o mesmo cofre serve, com outro perfil.

## O que ainda falta saber

1. A etapa **Cargas** do formulário (como se incluem conhecimento, NF-e e DU-E) — ver com o Cristian, ao vivo.
2. Quem é o 2º CPF ("Manifestado") e o 3º ("Concluído") — provavelmente despachante e fiscal na fronteira.
3. ✅ **Chave TRANSPORT provada (26/11, ~17h25):** chave de acesso **Pessoa Física** do representante, perfil
   só `TRANSPORT`, validade 1 ano (até 26/11/2027), gerada na sessão dele. `POST /portal/api/autenticar/chave-acesso`
   com `Role-Type: TRANSPORT` → **200**; `GET /cct/api/ext/documento-transporte/mic` (BR630004126) → **200**,
   "Concluído". Chave PF escolhida porque a PJ esbarraria na falta de habilitação do CNPJ no perfil. O par está
   fora do git (`portal.txt` no `.gitignore`); vai para um campo criptografado próprio quando a tela existir —
   **nunca** no campo da DU-E (substituiria a chave do exportador).
4. ~~Existe API?~~ **Sim** — ver seção "A API" acima. Falta confirmar na prática: a chave de acesso PJ com
   perfil TRANSPORT autentica (o e-CNPJ foi recusado no login de tela; a chave é outro caminho) e se
   `cnpjManifestador` aceita o CNPJ da transportadora quando quem autentica é o representante.
4. Por que a tara e o frete divergem do cadastro do AduanExp.
