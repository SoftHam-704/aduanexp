# AduanExp como segundo carro-chefe da SoftHam

## Relatório estratégico e técnico

**Data da análise:** 2 de dezembro de 2026  
**Repositório analisado:** `SoftHam-704/aduanexp`  
**Escopo:** leitura estrutural, documental e arquitetural; nenhum arquivo do projeto foi alterado.

---

## 1. Conclusão principal

O AduanExp tem potencial para ser um segundo carro-chefe muito forte da SoftHam, mas por uma razão diferente do RepOne.

O RepOne está orientado a ajudar o representante a vender melhor, priorizar a carteira e reduzir o trabalho administrativo. O AduanExp está orientado a controlar uma operação de exportação em que documentos, saldos, prazos, autorizações, vínculos fiscais e transporte precisam permanecer coerentes.

Isso significa que o AduanExp não deve ser posicionado apenas como um ERP de exportação. A oportunidade mais valiosa é transformá-lo em uma **torre de controle da operação aduaneira**, capaz de responder continuamente:

- o que foi comprado;
- o que foi destinado à exportação;
- o que já saiu de fato;
- o que permanece em estoque;
- quais documentos estão prontos;
- qual etapa está travada;
- qual prazo ou benefício fiscal corre risco;
- qual ação precisa ser tomada agora;
- quais evidências sustentam cada conclusão.

O sistema já contém elementos importantes dessa visão. O Hub mostra “ação agora”, esteira de documentos, estoque com fim específico, situação dos XMLs de entrada, prazo e valor efetivamente exportado. A arquitetura também registra uma decisão correta: somente uma NF-e autorizada deve contar como exportação efetivamente realizada.

A maior oportunidade de diferenciação está em transformar esses painéis e regras em serviços proativos, auditáveis e orientados à prevenção de problemas.

---

## 2. O que foi encontrado no repositório

### 2.1 Reconstrução limpa, não remendo do legado

O AduanExp está sendo reconstruído a partir do conhecimento de domínio do MastersExport, abandonando a estrutura herdada de Firebird/Delphi. O repositório identifica problemas do legado como:

- vínculos por string onde deveriam existir FKs;
- mistura de PKs serial, integer e UUID;
- campos desnormalizados;
- entidades complexas comprimidas em textos;
- uso inadequado de `doublePrecision` para dinheiro e quantidades fiscais;
- ausência de integridade suficiente para a reconciliação de entradas e saídas.

A decisão de usar schema novo, em paralelo, com ETL faseado e cutover reversível é tecnicamente prudente. Em um sistema fiscal, refatorar o banco de produção in-place é mais perigoso do que reconstruir com uma fronteira clara e validação de paridade.

### 2.2 Stack alinhada ao padrão RepOne

O projeto segue o padrão definido para a SoftHam:

- backend Express, TypeScript, `pg` e SQL;
- autenticação JWT e validação com Zod;
- frontend React 19, Vite, Axios, Zustand e React Router;
- arquitetura modular por domínio;
- multi-tenant com schema por empresa;
- preservação dos snapshots fiscais autorizados.

Os módulos já organizados incluem processos, compras, fiscal, NF-e, DU-E, MIC, CRT, MDF-e, fatura, financeiro, livro caixa, devolução, proforma, e-mail e cadastros.

Essa separação é adequada para um produto que precisa evoluir por etapas sem misturar regras fiscais, documentos de transporte e rotinas administrativas em um único bloco.

### 2.3 Domínio central bem definido

O README do projeto descreve uma cadeia operacional coerente:

```text
Memorando
  └─ Processo de exportação
       ├─ Itens e vínculo com notas de entrada
       ├─ NF-e de exportação
       ├─ DU-E
       ├─ MIC / CRT / transporte
       └─ Fatura e demais documentos
```

A decisão mais importante é a reconciliação por quantidade:

```text
comprado = exportado + vendido internamente + em estoque
```

Esse modelo é muito mais forte do que controlar apenas valores ou chaves de nota. Ele permite responder, por item e por quantidade, quanto da mercadoria foi efetivamente destinado a cada caminho.

A tabela `consumo_entrada`, com quantidade e origem `EXPORT` ou `INTERNO`, é a peça que transforma o problema do saldo em uma relação verificável. Essa base pode sustentar o principal serviço de inteligência do AduanExp.

---

## 3. Por que o AduanExp pode ser um carro-chefe

### 3.1 Ele resolve um problema de alto custo e alta especialização

O cliente não compra apenas uma tela para emitir documentos. Ele compra segurança para operar uma cadeia que envolve:

- benefício fiscal de mercadoria com fim específico;
- notas de entrada e seus vínculos;
- estoque e destinação;
- NF-e de exportação;
- SEFAZ;
- DU-E e Siscomex;
- documentos de transporte internacional;
- prazos fiscais;
- faturas, pesos, volumes e valores;
- evidências para auditoria e fiscalização.

Esse conhecimento é difícil de reproduzir rapidamente com uma aplicação genérica gerada por IA. O diferencial está no domínio, nas regras, nos vínculos e na confiança operacional.

### 3.2 O custo de erro torna a confiabilidade um produto

No AduanExp, uma falha não é apenas uma experiência ruim de usuário. Ela pode causar:

- nota rejeitada;
- documento incompatível com a operação;
- perda de rastreabilidade;
- saldo incorreto;
- atraso de embarque;
- risco de benefício fiscal;
- retrabalho com despachante, contador ou transportadora.

Por isso, a promessa comercial mais forte não é “tem IA”. É:

> **O AduanExp mantém a operação de exportação coerente, documentada e sob controle antes que o problema apareça.**

### 3.3 O Hub já está próximo de uma torre de controle

O `HubPage` mostra decisões de produto importantes:

- “Ação agora” nomeia processos travados em vez de apenas contar registros;
- “Esteira” mostra a passagem por NF-e, MIC, CRT, fatura e chaveamento;
- “Estoque com fim específico” apresenta o saldo sob a régua de prazo;
- “Exportado” conta somente notas autorizadas;
- o painel declara quando não existe comparativo ou quando uma classificação ainda depende do contador;
- os indicadores informam a origem do número e evitam fabricar precisão.

Essa abordagem é muito superior a um dashboard cheio de números sem consequência operacional. O Hub já começa a responder a pergunta correta do gerente: **o que está travado e o que precisa de atenção agora?**

---

## 4. A grande oportunidade: de ERP fiscal para serviço de controle

O próximo passo do AduanExp não deve ser adicionar mais formulários. Deve ser fazer o sistema acompanhar a operação por conta própria e entregar exceções relevantes.

### 4.1 Serviço 1 — Reconciliação contínua do fim específico

Este deve ser o serviço central do AduanExp.

O sistema pode acompanhar cada item de entrada e informar:

- quantidade comprada;
- quantidade reservada para exportação;
- quantidade efetivamente exportada;
- quantidade vendida internamente;
- saldo ainda em estoque;
- processo ou documento que consome o item;
- divergência entre vínculo, emissão e autorização;
- proximidade do prazo aplicável.

A saída não deve ser apenas uma tela de saldo. Deve ser uma fila de exceções:

- entrada sem destinação;
- item reservado, mas sem NF-e autorizada;
- item exportado em quantidade incompatível;
- venda local que consome mais do que o saldo disponível;
- nota com saldo próximo do limite;
- documento cancelado que deixou vínculos vivos.

Esse serviço protege dinheiro, benefício fiscal e conformidade. É um núcleo de valor recorrente.

### 4.2 Serviço 2 — Checklist inteligente por corredor

A arquitetura “corredor-aware” é uma vantagem estratégica. O processo pode derivar seus documentos conforme:

- corredor logístico;
- modal;
- país;
- regime;
- aduana de despacho e saída;
- tipo de exportação.

O sistema deve transformar isso em um checklist vivo, que não apenas mostra documentos faltantes, mas explica:

- por que o documento é exigido;
- qual informação está faltando;
- qual etapa depende dele;
- quem precisa agir;
- qual o impacto do atraso;
- qual documento pode ser gerado automaticamente;
- qual documento exige intervenção externa.

Esse é um serviço de coordenação, não apenas uma lista de campos.

### 4.3 Serviço 3 — Detector de processo travado

O Hub já identifica processos sem NF-e ou com NF-e rejeitada. Esse mecanismo pode evoluir para uma rotina de supervisão:

- processo criado sem itens;
- item sem vínculo de entrada;
- saldo insuficiente;
- NF-e pendente;
- NF-e rejeitada;
- DU-E presa em rascunho;
- DU-E ligada a NF-e cancelada;
- MIC sem NF-e autorizada;
- CRT incompleto;
- fatura divergente;
- documento pronto, mas não enviado;
- processo sem avanço por determinado tempo.

A entrega deve ser uma ação clara, e não um erro técnico. O próprio documento de pendência da DU-E mostra essa necessidade: uma tela vazia ou uma mensagem como “duplo clique?” transfere a confusão para o operador. O sistema precisa explicar o estado e indicar o caminho de correção.

### 4.4 Serviço 4 — Preparação documental

Depois de consolidar regras e dados, o AduanExp pode preparar automaticamente:

- dados da NF-e;
- documentos de transporte;
- fatura agregada;
- packing list;
- e-mails com XML e PDF;
- informações para despacho;
- checklist de anexos.

A automação deve distinguir preparação de transmissão. A preparação pode ser automática; a transmissão fiscal ou o envio de documentos sensíveis deve respeitar aprovação, ambiente e autorização.

### 4.5 Serviço 5 — Supervisor de prazo

O Hub já trata o prazo como uma régua de negócio. Esse serviço pode evoluir para alertas graduais:

- prazo distante: apenas acompanhamento;
- faixa de atenção: sugerir destinação;
- faixa crítica: listar entradas, valores e ações necessárias;
- vencido: impedir falsa sensação de normalidade e encaminhar para responsável.

A classificação do produto e a hipótese de prazo precisam continuar explícitas. O sistema faz o que pode calcular; quando a conclusão depende de classificação contábil ou fiscal, ele encaminha ao humano em vez de fingir certeza.

---

## 5. A posição da IRIS no AduanExp

A IRIS está presente na interface por meio de um atalho global e modal acessível de qualquer tela. Isso é uma boa decisão de experiência, principalmente em um sistema documental complexo.

Entretanto, na leitura realizada, a IRIS do AduanExp ainda aparece mais como **assistente acessível** do que como **supervisora operacional executora**. Essa é a principal diferença em relação ao RepOne, cuja arquitetura já apresenta uma camada mais desenvolvida de ferramentas e roteamento de modelos.

A evolução recomendada é dar à IRIS três responsabilidades específicas:

1. **explicar o estado da operação**;
2. **localizar a próxima ação**;
3. **preparar ações seguras e encaminhar as sensíveis para aprovação**.

Ela não deve ser um chat genérico que tenta responder qualquer pergunta. Deve ser uma inteligência de processo, ancorada em estados, documentos, regras e evidências.

Uma pergunta como “o que está impedindo esta exportação?” deveria produzir:

- etapa atual;
- documento ausente ou inválido;
- dado que causou a trava;
- evidência usada;
- ação recomendada;
- responsável;
- impacto de não agir;
- botão para abrir ou preparar a correção.

---

## 6. Pontos fortes atuais

### Domínio

O conhecimento da cadeia de exportação está documentado com profundidade incomum, incluindo exceções, corredores, documentos e regras de negócio.

### Integridade de dados

A proposta de schema novo corrige problemas estruturais do legado e prioriza FKs reais, UUIDs, `NUMERIC`, timestamps com fuso e reconciliação por quantidade.

### Separação fiscal

O repositório preserva corretamente o snapshot legal da NF-e autorizada. Payload, chave de acesso e itens emitidos não devem ser “limpos” nem recalculados por JOIN.

### Multi-tenant

O schema-per-tenant protege o isolamento entre operações e reduz o risco de uma falha fiscal atravessar empresas.

### Experiência orientada a estado

O Hub já tenta mostrar ação, esteira, prazo, saldo e exportação efetiva, em vez de apresentar apenas menus e cadastros.

### Evidência operacional

O manual distingue E2, baseada no código, de E3, dirigida ao vivo. Essa disciplina é excelente para um sistema em que uma frase errada pode induzir um operador a uma ação fiscal incorreta.

---

## 7. Lacunas e riscos prioritários

### 7.1 DU-E ainda é uma fronteira sensível

O backend da DU-E existe, mas a documentação registra pendências de fluxo, rascunhos presos a NF-es canceladas, estados que confundem o usuário e integração com Siscomex que ainda precisa ser exercitada e observada no uso real.

A DU-E não deve ser tratada apenas como mais uma tela. Ela precisa de uma máquina de estados explícita, com transições permitidas, documentos vigentes, reprocessamento, cancelamento e reemissão claramente visíveis.

### 7.2 Infraestrutura fiscal compartilhada

A documentação registra saturação do Pgpool durante emissão fiscal. Mesmo que o motor do AduanExp preserve reservas, índices e identificadores contra órfãos, uma emissão fiscal não deveria depender de uma infraestrutura compartilhada que outro sistema possa saturar.

O isolamento de banco ou a reserva explícita de capacidade para as rotinas fiscais deve ser tratado como requisito de produto, não apenas como otimização de infraestrutura.

### 7.3 Diferença entre “preparado” e “autorizado”

O sistema já faz esse esforço no Hub, mas essa distinção precisa aparecer em todos os módulos:

- XML montado não é NF-e autorizada;
- mercadoria vinculada não é mercadoria exportada;
- DU-E criada não é DU-E averbada;
- documento gerado não é documento aceito;
- fatura preparada não é fatura conferida.

Essa semântica deve ser uniforme na base, na API, na interface, nas notificações e na IRIS.

### 7.4 Ações de alto impacto

Transmitir NF-e, registrar DU-E, excluir rascunho, cancelar documento, alterar vínculo de estoque e enviar documentação devem ter:

- confirmação explícita quando necessário;
- resumo do impacto;
- registro de quem aprovou;
- idempotência;
- possibilidade de diagnosticar o retorno externo;
- trilha completa para auditoria.

### 7.5 Operação ainda muito dependente de conhecimento humano

O sistema já ajuda a organizar documentos, mas parte do conhecimento ainda está na cabeça do operador, despachante ou contador. O próximo avanço é converter esse conhecimento em regras explícitas, com nível de certeza declarado.

A IA pode ajudar a encontrar inconsistências e explicar documentos, mas não deve inventar classificação fiscal, prazo ou obrigação.

---

## 8. Comparação estratégica entre os dois carros-chefe

| Dimensão | RepOne | AduanExp |
|---|---|---|
| Domínio | representação comercial e carteira | exportação aduaneira e logística documental |
| Usuário central | representante e equipe comercial | exportador, operador, despachante e gerente |
| Valor principal | descobrir e executar a próxima ação | manter a operação coerente e regular |
| Tipo de automação | priorização, recomendação, rotina e contato | reconciliação, checklist, documentos e conformidade |
| Risco dominante | perder venda ou relacionamento | rejeição, atraso, perda fiscal ou inconsistência documental |
| Melhor métrica | ação comercial realizada e venda protegida/gerada | saldo conciliado, processo sem trava e documento aceito |
| Papel da IA | assistente executora da carteira | supervisora explicável da operação |
| Regra de segurança | identidade, permissão e aprovação | estado fiscal, snapshot legal e rastreabilidade |

Os dois produtos podem compartilhar padrões técnicos, design, autenticação, observabilidade e princípios de IRIS. Porém, não devem compartilhar indiscriminadamente regras de domínio. O AduanExp exige uma postura mais conservadora: a automação deve ser medida pelo risco que evita e pela evidência que preserva.

---

## 9. Roadmap recomendado para o AduanExp

### Fase 1 — Tornar o estado operacional confiável

- fechar a máquina de estados de processo, NF-e, DU-E, MIC, CRT e fatura;
- separar estados vivos, pendentes, rejeitados, cancelados e concluídos;
- garantir que documentos cancelados não mantenham bloqueios silenciosos;
- registrar eventos externos e respostas brutas;
- padronizar mensagens orientadas à ação;
- concluir a reconciliação por quantidade com logs de divergência.

### Fase 2 — Entregar a torre de controle

- consolidar o Hub em filas acionáveis;
- criar “o que precisa de atenção hoje”;
- mostrar responsável e impacto;
- permitir abrir a correção diretamente a partir do alerta;
- enviar resumo diário ou periódico;
- medir tempo em cada etapa.

### Fase 3 — Automatizar preparação

- gerar checklist por corredor;
- preparar documentos e mensagens;
- validar campos antes de transmissão;
- detectar divergências entre processo, NF-e, estoque e transporte;
- permitir revisão humana com comparação clara.

### Fase 4 — IRIS supervisora

- responder perguntas baseadas em evidências;
- explicar por que uma etapa está travada;
- recomendar a próxima ação;
- preparar correções;
- executar apenas ações autorizadas e reversíveis;
- exigir confirmação para transmissões e mudanças de impacto fiscal.

### Fase 5 — Escala comercial

- usar o schema novo como template de tenant;
- criar onboarding guiado;
- oferecer operação assistida na implantação;
- estruturar suporte baseado em eventos e saúde da operação;
- medir redução de retrabalho e incidentes por empresa.

---

## 10. Modelo de posicionamento comercial

O AduanExp não deveria ser vendido principalmente como “software para emitir documentos de exportação”. Essa descrição reduz o valor ao preenchimento de formulários.

Uma formulação mais forte seria:

> **AduanExp é a torre de controle da exportação: acompanha saldo, documentos, prazos e etapas, identifica o que pode travar a operação e conduz o operador até a conclusão com evidência.**

A oferta pode ser organizada em camadas:

1. **Núcleo fiscal:** NF-e, processos, documentos e integrações.
2. **Controle de estoque com fim específico:** entrada, consumo, saldo e reconciliação.
3. **Torre de controle:** esteira, travas, prazos e ações.
4. **Operação assistida:** checklist, preparação e envio de documentos.
5. **Supervisão inteligente:** IRIS com explicação, priorização e aprovação.

A SoftHam passa a vender não somente licença ou acesso, mas tranquilidade operacional e redução de risco documentado.

---

## 11. Veredito

O AduanExp tem características para ser um dos principais produtos da SoftHam porque combina três ativos difíceis de copiar:

1. conhecimento real de um domínio fiscal complexo;
2. reconstrução técnica com preocupação explícita com integridade;
3. capacidade de transformar documentos e saldos em uma visão operacional.

O caminho para o próximo nível não é inserir IA em todos os módulos. É criar uma camada de supervisão confiável que faça o operador descobrir rapidamente:

- o que está errado;
- o que está incompleto;
- o que está próximo do risco;
- qual documento depende de outro;
- o que pode ser preparado automaticamente;
- o que exige decisão humana.

O RepOne deve substituir o trabalho que impede o representante de vender e representar. O AduanExp deve substituir a incerteza que impede o exportador de saber se sua operação está coerente, documentada e dentro do prazo.

A frase estratégica dos dois produtos poderia ser:

> **RepOne impulsiona a ação comercial. AduanExp protege e conduz a operação de exportação.**

Essa complementaridade torna os dois carros-chefe diferentes, mas coerentes dentro da SoftHam: ambos transformam conhecimento de domínio em serviço operacional confiável.

---

## Arquivos consultados no repositório

- `README.md`
- `docs/manual/README.md`
- `docs/manual/04-processos.md`
- `docs/ARQUITETURA_EXPORTACAO.md`
- `docs/SCHEMA_PROPOSTA.md`
- `docs/PENDENCIA-DUE-2026-08-05.md`
- `docs/DEPLOY_PRODUCAO.md`
- `backend/package.json`
- `frontend/package.json`
- `frontend/src/shared/components/iris/useIris.ts`
- `frontend/src/modules/hub/pages/HubPage.tsx`
- módulos organizados em `backend/src/modules/` e `frontend/src/modules/`.
