# Benchmark — SimplesCTe (27/11/2026)

> Raspa **somente leitura** do SimplesCTe, feito com a conta de parceiro do dono (3 empresas: a exportadora,
> a transportadora do grupo e um terceiro). Nada foi criado, emitido, encerrado ou salvo lá.
> Objetivo: entender o *modus operandi* e trazer para o AduanExp o que for melhor — sem copiar o que contraria
> as regras da casa (nada vai à SEFAZ sem Conferência; nada inventado em documento fiscal).
> Dados de pessoas/empresas terceiras foram omitidos de propósito.

---

## 1. A descoberta que muda a leitura: o produto deles é o CIOT, não o MDF-e

- A exportadora **não emite CT-e** (lista vazia) — opera em *carga própria*, como o AduanExp.
- Mas contrata o frete de **caminhoneiros e pequenas transportadoras terceiras** (≈20 proprietários cadastrados,
  ≈17 CIOTs no último mês, R$ 3 mil nas pernas MS→MS e ≈R$ 9,4 mil nas SP→MS).
- A regra (do próprio FAQ deles): quem **contrata o autônomo diretamente — inclusive o embarcador — emite o CIOT**,
  antes do início da viagem, e **encerra o CIOT** quando a viagem termina. O CIOT vai no MDF-e.
- O SimplesCTe **gera o CIOT** via integradora de pagamento de frete (IPEF) **NDD/AuthPay** — a empresa só faz o
  cadastro uma vez. O CIOT tem ciclo próprio: Autorizado → Encerrado, com "Visualizar na ANTT".
- Quem opera tudo é **um funcionário da transportadora do grupo**, com acesso total à conta da exportadora.

**Consequência:** enquanto o AduanExp só *recebe* o número do CIOT (campo digitado), a Colorado não tem motivo
para tirar o MDF-e do SimplesCTe — o MDF-e lá é um subproduto do CIOT. Ver decisão D1 no fim.

Correção de premissa (memória `mdfe_transportadora_do_grupo`): a transportadora do grupo **não** é a dona
dos caminhões da exportação da Colorado. Ela faz **frete doméstico para terceiros** com caminhão próprio (CT-e +
MDF-e de prestador, seguro preenchido). Os caminhões da exportação são de **terceiros** (TAC/ETC pequenas).

---

## 2. Como eles fazem — padrões observados

### 2.1 MDF-e
| Ponto | Como é no SimplesCTe |
|---|---|
| Começo do fluxo | Pergunta **qual documento você tem**, não "tpEmit": *CT-e = "frete para terceiros"* / *NF-e = "mercadorias próprias"*. |
| Entrada dos documentos | 3 portas: **XML do computador**, **digitar chave(s)** (textarea, várias de uma vez, *"tem só a nota impressa? use um leitor de código de barras"*), **carregamento posterior** (MDF-e aberto antes da nota; inclusão depois por evento). |
| Formulário | **Um único modal**: percurso (origem = cidade da empresa, "Editar percurso"), veículo de tração + motoristas (com "+" para cadastrar ali), e **botões opcionais** "Informar CIOT" / "Informar Vale-Pedágio". Todo o resto vem do XML. |
| Validação | Inline, no campo ("Obrigatório" em vermelho), disparada ao tentar avançar. |
| Botão final | **"Salvar e emitir"** (sem tela de conferência). |
| Lista | Emissão · Nº · **Percurso (UF-UF)** · Placa · Valor · Peso · **Documentos ("5 NFes")** · Situação · **Seguro (escudo, tooltip "MDF-e com NF-e não exige seguro")** · Ações. Filtro: período, situação, placa. |
| Ações por linha | Variam pelo status. Autorizado: **"Concluir viagem (Encerrar MDFe)"** em verde, primeiro; imprimir, e-mail, baixar PDF/XML, **"baixar documentos da operação"**, trocar veículo, cancelar (vermelho), incluir motorista, consultar, **histórico de eventos**. Encerrado: só as de leitura. |
| **Ações em lote** | Clicar na linha *seleciona*. A barra mostra **só as ações válidas para todos os selecionados** (2 autorizados → "Viagem concluída (encerrar)" em lote; misturou um encerrado → sobra e-mail/XML/PDF). Por isso o encerramento acontece em lote, dias depois. |
| Histórico | Timeline com data, hora e **usuário** ("por Fulano") em cada evento. |
| Tela inicial | QR do app, 2 botões grandes (Novo CT-e / Novo MDF-e), totalizadores por período — destaque para **"MDF-e autorizados e NÃO encerrados"**. |

### 2.2 CIOT (detalhe)
- Mesma porta de entrada (CT-e ou NF-e); NF-e abre direto o upload do XML.
- Campos: responsável pela geração (cadastro com "+"), nº do CIOT com tooltip *"gerado pela IPEF credenciada na ANTT"*, coordenadas de origem/destino **opcionais** (toggle).
- **FAQ embutido no fluxo** ("Dúvidas sobre CIOT"): o que é, quem emite, quando, se encerra, lotação × fracionada, quem é o contratante.
- Vale-pedágio: **lista pronta das fornecedoras habilitadas** (não se digita CNPJ), responsável pelo pagamento, eixos, comprovante, valor.
- Configurações adicionais = **chaves que ligam/desligam campos opcionais** (impostos, TAC agregado, percurso, coordenadas do centro da cidade).

### 2.3 Cadastros
- **Proprietário de veículo é entidade própria** (20 proprietários × N veículos), ficha em 2 passos: dados básicos
  (indicador de IE com link *"não sabe a IE? consulte aqui"*, contato, dados bancários opcionais) → **dados da ANTT**
  (RNTRC + botão *"Não sei o RNTRC"*).
- Veículo: placa + UF; **cartões "Tração / Reboque-carreta"** com explicação; proprietário (select + editar + "+");
  rodado com **dica de eixos em cada opção** e link **"Não sei qual selecionar"** → **seletor visual com foto** de
  cada tipo; tara com tooltip **"PBT menos a capacidade — os dois estão no CRLV"** e eco "equivale a 19,5 t".
- Lista de veículos já nas categorias SEFAZ: tipo, rodado, carroceria (cavalo = "Não aplicável", reboque = "Granelera"), propriedade.
- "Novo veículo" começa **só pela placa** → "Próximo" (sugere consulta automática).

### 2.4 Configurações / conta
- MDF-e: observação padrão com **tag `*PLACA*`**; numeração (série + "último que você emitiu"); **importação de
  XMLs de MDF-e que cadastra veículos, motoristas e proprietários automaticamente**.
- **Meu contador**: CPF/CNPJ do contador vai no **autXML** de cada documento (ele baixa direto da SEFAZ) + integração com sistema contábil.
- Seguro de carga: **manual** (seguradora, apólice RCTR-C, **vencimento**) ou **automático** (averbadora por apólice).
- **Baixar XML do mês anterior** (um clique, para o contador).
- **Pessoas com acesso**: convite por e-mail, tipo de acesso, situação.
- Relatórios (CT-e, MDF-e, Cargas, CIOT): filtros + **checklist de colunas** + "Baixar em Excel"; o de MDF-e tem coluna **Usuário**.
- Ajuda **contextual em cada tela**: vídeos curtos, central de artigos, "passo a passo guiado".
- **"CT-e rápido"** (na transportadora): lista sozinha as NF-es da SEFAZ em que a empresa é transportadora, com
  status "Não emitido CT-e" — inclusive as NF-es de exportação que o AduanExp emitiu. Ticar → emitir.
- Painel de **parceiro** (contador/revenda): cartões de clientes ativos/bloqueados, "Acessar" entra na conta do cliente.

---

## 3. Comparação com o AduanExp

| Tema | AduanExp hoje | SimplesCTe | Veredito |
|---|---|---|---|
| Entrada de documentos | NF-es de exportação + notas de compra (distribuição) já aparecem para ticar | XML, chave(s), código de barras, carregamento posterior | **Nós já estamos à frente** na captura automática; falta a porta **"digitar/bipar chave"** para nota que não veio na distribuição. |
| Formulário | Wizard de 6 seções + **Conferência** antes de transmitir | Modal único + "Salvar e emitir" | **Manter a Conferência** (regra do dono). Copiar a ideia de **seções opcionais recolhidas** (CIOT, vale-pedágio, seguro só quando aplica). |
| Ações da lista | Ícones por linha, já variam por status | Menu por status + **lote por interseção** | **Falta lote** (encerrar várias de uma vez). |
| Histórico | `mdfe_eventos` sem usuário | Timeline com usuário | **Falta usuário** no evento. |
| Hub | — | Card "não encerradas" | **Falta** o alerta de MDF-e aberta. |
| Proprietário | Campos dentro do veículo (`proprietario_*`) | Entidade própria | Avaliar com o DBA (20 donos × N veículos = repetição hoje). |
| Ajuda no campo | Pouca | Tooltips "onde achar" (CRLV, ANTT, IPEF) + seletor visual | **Copiar** — barato e resolve exatamente as lacunas da 1ª MDF-e da Aquidaban (tara, RNTRC, tipo). |
| Contador | Não há autXML | autXML + XML do mês | **Falta** — vale para NF-e 7501 também. |
| Onboarding | Cadastro manual | Importa XMLs de MDF-e → cria veículos/donos/motoristas | **Copiar** — é a ponte de migração da Colorado. |
| CIOT | Só recebe o número | **Gera** via IPEF, encerra, consulta | Decisão estratégica (D1). |
| Relatórios | Grids com sort/resize | Checklist de colunas + Excel | Já temos gerador .xlsx próprio; padrão de "escolher colunas" é bom. |

---

## 4. Propostas, por prioridade

### P1 — rápidas (só front, ou front + coluna simples) — ✅ FEITAS em 27/11 (commits dd1f611, c0232e6, 981fec8, dc7941e)
1. **Lista de MDF-e com seleção e ações em lote por interseção** — "Concluir viagem (encerrar)" em lote; e-mail/PDF/XML em lote. Encerramento pré-preenche o município de descarga de cada uma.
2. **Linguagem**: "Concluir viagem (encerrar MDF-e)" no lugar de só "Encerrar"; na escolha do emitente, legenda *"mercadoria própria"* / *"frete para terceiros"* junto do termo fiscal.
3. **Card no Hub: "MDF-e autorizadas e não encerradas"** (com idade em dias) — esquecer de encerrar trava o próximo manifesto do mesmo veículo.
4. **Colunas na lista**: Percurso (UF→UF), "N NF-es", e indicador de Seguro com tooltip (*"carga própria com NF-e: seguro não é exigido"*).
5. **Tooltips "onde achar o dado"** no cadastro de veículo/proprietário: tara = PBT − capacidade (CRLV); RNTRC com link de consulta pública da ANTT; CIOT = gerado pela IPEF; eco "equivale a X t".
6. **Seletor visual de rodado** (ícones/fotos + nº de eixos) e cartões Tração × Reboque, substituindo o select de códigos.
7. **Porta "digitar ou bipar chave(s)"** no passo Documentos — textarea multi-chave, aceita leitor de código de barras do DANFE.

### P2 — médias (backend + DBA)
8. **Usuário em `mdfe_eventos`** (quem emitiu/encerrou/cancelou) + timeline no detalhe. (DBA: coluna + índice.)
9. **autXML do contador** em Configurações (CPF/CNPJ autorizado) aplicado à NF-e 7501, devolução e MDF-e; + "baixar XMLs do mês" em .zip.
10. **Importar XMLs de MDF-e** → cria/atualiza veículos (tara, rodado, carroceria, UF), proprietários (RNTRC, tpProp) e motoristas. É a migração da Colorado sem digitação (eles exportam os XMLs do SimplesCTe).
11. **Proprietário de veículo como cadastro próprio** (DBA decide: tabela `proprietarios_veiculo` + FK no veículo, migrando os `proprietario_*`).
12. **Observação padrão do MDF-e com tags** (`*PLACA*`, `*MOTORISTA*`) em `config_mdfe`.
13. **Relatório de MDF-e** com checklist de colunas (incl. usuário) + Excel.

### P3 — estratégicas (decisão do dono)
14. **CIOT gerado pelo AduanExp** via integração com uma IPEF (NDD/AuthPay ou outra) — exige contrato comercial com a IPEF. Sem isso, a Colorado continua no SimplesCTe para o MDF-e.
15. **Vale-pedágio** com lista das fornecedoras habilitadas.
16. **Painel de parceiro** (despachante/contador vendo vários clientes) — conversa com o plano dos despachantes (`docs/PLANO_DUE_E_DESPACHANTES.md`).

### Não copiar
- **"Salvar e emitir" sem conferência** — contraria a regra da casa.
- Botões travados de upsell no meio do fluxo.

---

## 5. Fatos de domínio levantados (para não perder)
- Colorado emite MDF-e na **série 2** no SimplesCTe; última autorizada = **207** (o campo "último emitido" da configuração deles mostrava 206). Alinhar **série e número** antes de a Colorado usar o MDF-e do AduanExp.
- A Colorado encerra MDF-e **em lote**, dias depois da viagem (ex.: autorizada dia 19, encerrada dia 25).
- MDF-e de carga própria com NF-e: o próprio SimplesCTe declara que **seguro não é exigido** — coerente com o nosso validador (seguro obrigatório só em tpEmit 1).
- CIOT: "carga lotação" = um contratante (mesmo com várias coletas); "fracionada" = mais de um contratante.

## 6. Decisões para o dono
- **D1** — CIOT: (a) integrar uma IPEF e gerar o CIOT no AduanExp; (b) manter o CIOT no SimplesCTe e o AduanExp só referencia o número; (c) não disputar o MDF-e da Colorado agora (foco Aquidaban/Cosmos).
- **D2** — Ordem de execução das P1 (sugestão: 1 → 3 → 5/6 → 7 → 2/4).
- **D3** — Proprietário como entidade própria (P2-11): mexe em cadastro usado por MIC/CRT; passa pelo DBA.
