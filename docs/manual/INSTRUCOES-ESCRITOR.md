# Instruções para o Escritor — Manual do Usuário do AduanExp

> **Para quem escreve/atualiza `docs/manual/*.md`.** Não é o manual em si (esse é o `README.md` + os
> capítulos `01`–`NN`). É o **método** — como escrever para que cada frase seja verdadeira e sirva a
> dois patrimônios. Modelo de referência maduro: **`E:\Sistemas_ia\QuickCash\docs\manual-usuario.md`**
> (o Escritor do QuickCash consolidou esse padrão — leia-o antes de escrever aqui).

## Propósito duplo (por que caprichar)
Cada capítulo alimenta **dois** produtos, não é "só documentação":
1. **Roteiros de vídeo-aula** da SoftHam (o guardião do `softham-videos` transforma cada passo em vídeo).
2. **A IRIS** — a assistente **lê este manual** para responder o usuário. Frase errada aqui vira resposta
   errada dela e claim de vídeo publicado. (Alimentação da IRIS: ver [[iris_global_contexto]].)

## Regra de ouro (inegociável): só entra o que é VERDADE NA TELA
- Rótulos reais, campos que **existem no código**, e as pegadinhas ditas na cara.
- **Na dúvida entre parecer completo e ser honesto → honesto.** Não prometa tela/campo/botão que não
  existe. Se um recurso está previsto mas não no ar, diga "ainda não" em vez de descrever no futuro.
- Cada afirmação = propaganda da SoftHam sob checagem. Trate como claim que alguém vai conferir ao vivo.

## Fidelidade de rótulo (DIFERENTE do QuickCash!)
- No QuickCash a interface é **sem acento** ("Transacoes"). **No AduanExp os rótulos TÊM acento**
  ("Número", "Trânsito aduaneiro", "Não", "Transportadora"). Ao **citar um botão/campo**, reproduza o
  texto **EXATO da tela do AduanExp** (com acento, com a grafia real). O texto explicativo em volta é
  português correto normal.
- Confirme o rótulo no código-fonte (o `.tsx` do módulo), não de memória. Menu, rota e o **hero**
  (título grande + subtítulo) da página são parte do "Como acessar".

## Níveis de evidência (marque em cada capítulo, no rodapé)
- **`E2`** = confirmado no **código-fonte** (componentes React, schemas zod, controllers, rótulos
  literais) — ainda não dirigido na tela ao vivo.
- **`E3`** = **dirigido na tela ao vivo** (Playwright ou manual) no tenant demo e confirmado (o saldo
  mexeu, a NF-e transmitiu em homologação, o status pintou).
- Escreva primeiro em `E2` (barato, do código) e **promova a `E3`** dirigindo o **tenant demo
  `softhamdev`** módulo a módulo. Nunca marque `E3` sem ter visto acontecer.

## Template por módulo (a espinha de cada capítulo)
Use estas seções, nesta ordem (é o formato do QuickCash, que funciona):
1. **Para que serve** — em 1–2 frases, a dor que resolve (linguagem do operador de comex, sem juridiquês).
2. **Objetivo** — o resultado concreto do módulo.
3. **Como acessar** — menu (rótulo real + ícone), **rota** (`/...`), e o **hero** (título/subtítulo reais).
4. **Como preencher / passo a passo** — a sequência exata de cliques do caminho-feliz; campos pelo
   rótulo exato; o que é obrigatório.
5. **A regra que faz o resultado acontecer** — a mecânica por trás (a regra de negócio/fiscal que o
   usuário precisa entender: p.ex. "só NF-e AUTORIZADA conta como prova", "saldo de entrada = comprado −
   exportado − vendido interno").
6. **Armadilhas** — onde as pessoas erram, ditas na cara (⚠️).
7. **Nível de evidência** — `E2` ou `E3`.

## Convenções do app (documente UMA vez, valem em todo o manual)
Espelhe a seção "Convenções que valem em todo o app" do QuickCash, mas com a realidade do AduanExp:
- **Dinheiro/quantidade:** o `pg` devolve NUMERIC como **string**; na tela os valores aparecem
  formatados mas o domínio é numérico. Descreva máscaras reais (moeda, CNPJ, peso).
- **Grids:** todo grid tem **ordenação (clique no cabeçalho) + largura ajustável (arraste)** — é o
  `DataGrid` compartilhado ([[feedback_grids_sort_resize]]).
- **Layout:** a **janela não rola**; o scroll é interno (grids/painéis), header fixo
  ([[feedback_layout_sem_scroll_janela]]). Diga isso uma vez, não repita por tela.
- **Homologação:** o AduanExp **nunca emite NF-e em produção** — só homologação ([[regra_nunca_producao]]).
  Deixe isso explícito onde tocar fiscal (NF-e 7501, DU-E). O nº da NF-e = nº do processo.
- **Modais, botões (Salvar/Registrar), avisos (toast/alert):** descreva o padrão real observado no código.

## "Realidade dos seletores" (se for gerar `actions.json` p/ os vídeos)
Se o guardião do `softham-videos` for dirigir a tela por automação, inclua uma seção como a do QuickCash
dizendo **como localizar cada campo** (por `name`, por rótulo, por ordem) e se há `data-testid`. Sem isso,
a automação chuta o seletor.

## Estado atual e o que falta (01/08/2026)
- **11 capítulos** + `README.md`. O `11-chaveamento.md` nasceu no go-live.
- **Marcação de evidência aplicada** em `04`, `05`, `06`, `07`, `08` e `11` — todos `E3`, dirigidos ao vivo
  no `softhamdev` em 01/08/2026 (3 NF-es autorizadas, 2 MICs, 1 CRT, 1 fatura, 1 chaveamento).
  **Falta retrofitar** `01`, `02`, `03`, `09` e `10` (seguem `E2`, sem marca).
- **Falta também** converter esses cinco para os nomes de seção do template ("Para que serve / Objetivo /
  Como acessar / …"); os atualizados já usam. Os antigos ainda dizem "O que é / Como chegar".
- ⚠️ **Lição do go-live:** o capítulo `05` afirmava que o status **701** era *"o limite esperado em
  homologação"*. Era **falso** — campo obrigatório ausente, corrigido no dia. Uma frase inventada com ar
  de fato sobreviveu **um mês** no manual. Se não viu acontecer, escreva que não viu.
- **Falta o capítulo da DU-E** (Declaração Única de Exportação) — entrou no ar depois. Escreva-o
  observando: hoje o **registro fica travado por dupla chave** (`config_due.registro_habilitado` +
  a env `DUE_REGISTRO_HABILITADO`), a tela mostra o motivo da trava no tooltip, e a transmissão real
  exige NF-e de **produção** (a DU-E pode ir a validação, a NF-e não pode ser de homologação). Documente
  a aba **DU-E em Configurações** (só admin/master edita) e o fluxo de resolução do estado **EM_DUVIDA**.
  Domínio técnico da DU-E: [[due_blueprint_fase3]] e a skill `due-routines`.

## Nota de fechamento (repita o espírito em cada capítulo)
> Este manual **alimenta a IRIS** e vira **vídeo publicado**. Mantê-lo verdadeiro é manter a IRIS
> verdadeira. **Se a tela mudar, atualize o manual no mesmo dia.** Ver [[manual_usuario]].
