# Projeto OEA — certificação Operador Econômico Autorizado para os clientes da SoftHam

> Rascunho de projeto · 11/11/2026 · origem: pedido de ajuda da Colorado (requerimento OEA nº 23006, parado
> "Em Preenchimento" desde 25/11/2025). Fontes no fim. Pontos marcados **[conferir]** não foram verificados no texto oficial.

## 1. O que descobrimos

**O questionário** (lido no Portal Único em 11/11/2026, perfil do Jonas Pinheiro, só leitura) — 77 itens:
10 de informações gerais, 59 critérios obrigatórios, 8 recomendáveis. **33 exigem procedimento ou política
formalizada por escrito.** Nenhum item estava respondido. Texto integral: `Documents\OEA_Colorado\questionario_oea_23006.md`.

**A regra mudou em 2026.** A IN RFB 2.318/2026 (DOU 27/03/2026) revogou a IN 2.154/2023 e dividiu a OEA-Conformidade
em três níveis: **Essencial, Qualificado e Referência**.

**OEA-C Essencial — feito para comercial exportadora** (art. 7º, § 3º: "destina-se exclusivamente a empresas
comerciais exportadoras" — DL 1.248/1972 ou constituídas na forma do Código Civil):
- **Dispensa o questionário e as evidências** no requerimento (IN art. 20, § 1º; Portaria COANA 187/2026, Anexo I, item 2.3:
  "ficam dispensadas as informações previstas nos itens 2.1 e 2.2" — *Perfil do OEA*).
- Ingresso verifica **só** o art. 14, I a III: **admissibilidade, histórico de cumprimento da legislação e viabilidade
  financeira** (art. 23, § 3º). **Sem visita de validação** (art. 23, § 8º).
- Não exige 60% de operações diretas (art. 7º, § 4º).
- **Manutenção:** continuar atendendo o art. 14 **e o critério de gerenciamento de riscos aduaneiros** (art. 16, VIII; art. 28, § 2º),
  **autoavaliação anual** (art. 19, p.ú., II), revalidação a cada 4 anos (art. 32, § 1º).
- Requerimentos de Essencial a partir de 15/04/2026 **[conferir data]**.

**Consequência para a Colorado:** o requerimento 23006 (criado em 2025, OEA-Conformidade "cheio") provavelmente não é o
caminho. Um **requerimento novo no nível Essencial** evita as 77 respostas e os 33 procedimentos. **[conferir no Portal
se a opção Essencial aparece ao criar um requerimento novo — decisão da Colorado com o contador/despachante]**

**API:** não encontramos API pública documentada para o Sistema OEA. A IN fala só em "Sistema OEA, disponível no Pucomex";
comunicações pelo DTE. O sistema web usa endpoints internos (`/oeac/api/qaa/...`) atrás do login com certificado — não
são contrato público e podem mudar sem aviso. O Portal Único tem APIs oficiais para outros módulos (DU-E, Catálogo de
Produtos, LPCO), não para o OEA. **Automação, portanto: dados nossos + navegador do usuário logado, nunca robô autônomo.**

## 2. O produto — "OEA" como módulo do AduanExp (e depois avulso)

Dois públicos, duas profundidades:

| Público | Nível | O que precisa | O que vendemos |
|---|---|---|---|
| Comerciais exportadoras (Colorado, Cosmos, Aquidaban, vizinhos da fronteira) | **Essencial** | admissibilidade + histórico + viabilidade; depois **gestão de riscos aduaneiros** contínua e autoavaliação anual | checklist de ingresso + **monitor de riscos** alimentado pelos dados do AduanExp + relatório anual |
| Importadores/exportadores diretos | Qualificado / Referência | as 77 perguntas, 33 procedimentos, evidências, visita | diagnóstico item a item + biblioteca de procedimentos + redação assistida + painel |

### Fases

**Fase 0 — Colorado piloto (1–2 semanas, manual assistido)**
1. Confirmar com a Colorado o nível Essencial e criar o requerimento novo (eles, no Portal).
2. Checklist do art. 14 I–III: CNPJ/tempo de atuação, CND/CPEND, DTE, ECD, sócios e administradores sem histórico
   impeditivo, viabilidade financeira (contador). **[conferir prazos exatos no art. 47 e na Portaria 187]**
3. Ponto de contato cadastrado (7.1). Protocolo.

**Fase 1 — Módulo OEA no AduanExp (MVP)**
- Banco de perguntas **versionado** em `public` (referência global, só leitura para o app): modalidade × nível × função
  × versão da norma. Carga inicial = os 77 itens extraídos.
- Diagnóstico por empresa: status por item (atende / não atende / n.a.), responsável, prazo, anexos, texto da resposta.
- Painel de prontidão por seção; exportação do texto pronto para colar no Portal.

**Fase 2 — Gerenciamento de riscos aduaneiros (o critério que o Essencial mantém para sempre)**
- Matriz de riscos alimentada pelo AduanExp: prazo do fim específico estourando (Mapa de Entradas), NF-e rejeitada /
  cancelada, divergência de NCM entre compra e exportação, nota de entrada sem saída, MIC/CRT inconsistentes,
  numeração fora de ordem.
- Registro de inconformidade → ação corretiva → verificação (22.1–22.3), trilha datada.
- **Relatório anual de autoavaliação** gerado pelo sistema.

**Fase 3 — Biblioteca de procedimentos (para Qualificado/Referência)**
- 33 modelos parametrizados pela operação da empresa (porte, cidade, tipo de operação), gerados em DOCX/PDF para
  aprovação e assinatura; lembrete de revisão anual de cada um.
- Redação assistida por IA do "descreva sucintamente como atende", a partir do procedimento aprovado e dos dados reais.

**Fase 4 — Assistente no navegador (sem API oficial)**
- Com o usuário **já logado** no Portal (certificado e captcha são dele), o assistente lê o questionário/situação e
  preenche campos de texto **com aprovação item a item**. Nunca guarda certificado nem senha; nunca envia sozinho.

## 3. Riscos e regras

- **Responsabilidade:** as respostas são declaração da empresa à Receita. Entregamos modelos e rascunhos; a empresa revisa e assina.
- **Norma muda:** banco de perguntas versionado; acompanhar DOU/Coana; cada resposta guarda a versão a que responde.
- **Portal sem API:** qualquer leitura/preenchimento automatizado é frágil e depende do usuário logado; tratar como acessório.
- **LGPD:** seção 0 e RH têm CPF de sócios e funcionários — dado pessoal no tenant, acesso restrito.
- **Certificados:** e-CPF do responsável legal é identidade de uma pessoa — nunca armazenar no sistema.

## 4. Decisões abertas (dono)
1. Colorado vai de **Essencial**? (com o contador/despachante)
2. Produto: **módulo do AduanExp** primeiro (dados e evidências já estão lá) ou produto avulso desde o início?
3. Começar pela **Fase 2 (riscos aduaneiros)** — que serve a todos os níveis e usa o que só nós temos — ou pela Fase 1?
4. Modelo comercial (implantação + mensalidade de monitoramento?).

## Fontes
- IN RFB nº 2.318/2026 — https://www.legisweb.com.br/legislacao/?id=493300
- Portaria COANA nº 187/2026 (Anexo I) — https://legismap.com.br/images/phocadownload/2026/anexo_port_coana_187-2026.pdf
- Receita Federal — Reestruturação do Programa OEA — https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/importacao-e-exportacao/oea/noticias/2026/Reestruturacao%20do%20Programa%20OEA
- Guia de implementação dos requisitos (RFB) — https://www.gov.br/receitafederal/pt-br/assuntos/aduana-e-comercio-exterior/importacao-e-exportacao/oea/biblioteca-do-oea/guia-para-implementacao-dos-requisitos-1/novo-guia-de-implementacao-todas-as-funcoes.pdf
