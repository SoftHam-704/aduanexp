# Fase 5 — Cadastros no modelo da lista, com placa em Veículos (11/12/2026)

Situação: **implementada; falta a verificação visual** e o OK do dono. Sem commit, push ou deploy (o plano pedia um
commit por etapa; a missão proibiu).

## Arquivos
- `frontend/src/shared/crud/CrudPage.tsx` — lista e janela de edição na identidade (`.id-raiz`). A tabela própria deu
  lugar ao `DataGrid` (prop `acoes`), que já faz ordenar, redimensionar e confirmar na linha. Sem `confirm()`.
- `frontend/src/modules/cadastros/veiculos/VeiculoModule.ts` — só a coluna "Placa" (`<Placa>`, só exibição).
- `frontend/src/shared/styles/identidade.css` — bloco `idc-` no fim; reaproveita as classes `idm-` da lista do MIC.

## Telas que usam o CrudPage (9)
Clientes (Exportação), Clientes Locais, Fornecedores, Motoristas, Produtos, Proprietários de veículo, Transportadoras,
Usuários e Veículos. A revisão de proprietários (`RevisaoProprietariosPage`) não usa o CrudPage e não mudou.

## Checado
- `npx tsc --noEmit` no frontend: sem erros. Backend não foi tocado.
- Vite em modo watch responde 200 para os três arquivos alterados.
- Busca no `CrudPage`: sem `confirm(`, IBM Plex, navy, mostarda ou gradiente esmeralda.
- Pelo código: mantidos `data-atalho` (novo, busca, fechar, salvar), filtro Todos/Ativo/Inativo,
  `useRecarregarAoVoltar` (que usa `useAbaAtiva`), campos, validações, `beforeSave`, máscaras e consultas CNPJ/CEP.
- Contraste calculado da borda de campo.

## Não checado
- Nada em navegador: aparência das 9 listas e 9 editores a 1203×729, container query, cliques, confirmação Sim/Não,
  atalhos de teclado, placas com dados reais, legibilidade dos cartões de silhueta.
- Nenhuma consulta ao banco.

## Decisões em lacunas
- **Borda de campo:** `--id-campo-borda` (#44595d) mede 2,55:1 contra o cartão e 2,20:1 contra o campo; o plano dizia
  ≥ 3:1. Os cadastros usam #5b787c (3,98:1 e 3,44:1). A variável compartilhada ficou como estava.
- **Pergunta da exclusão:** "Excluir?" (curta, cabe na coluna de 190 px; a linha identifica o registro). Antes a
  janelinha repetia o primeiro campo do cadastro (em Veículos, o tipo).
- Botões "Editar" e "Excluir" viraram ícones quadrados de 32 px, com dica e nome acessível, na mesma ordem.
- Linha selecionada ao clicar nela ou em "Editar" (modelo do MIC).
- A contagem de registros desceu da barra de busca para o rodapé da lista (modelo da amostra).
- Janela de edição abaixo de 620 px: seções em cima e um campo por linha.

## Riscos
- Falha ao excluir (ex.: registro em uso) continua sem aviso na tela, como antes. Fica para decisão.
- A lista agora é só escura: o botão de tema claro não a afeta (igual à lista do MIC; D-07 = c).
- No celular a coluna Ações deixa de ser fixa (regra `idm-`).
- Placa com formato ambíguo (uruguaia, argentina antiga) sai com o país do formato (limite já registrado na Fase 4).
- `--id-campo-borda` abaixo de 3:1 afeta outras telas que a usem; conferir em fase própria.
