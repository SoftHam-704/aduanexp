/** Atalhos que ABREM uma rotina, de qualquer tela (Alt + letra). Fonte única: o teclado, o menu lateral e
 *  a lista do F1 leem daqui. Nunca criar atalho para emitir, transmitir, registrar, cancelar ou excluir. */
export const ROTINAS = [
  { tecla: 'H', to: '/', nome: 'Painel' },
  { tecla: 'P', to: '/exportacao/processos', nome: 'Processos' },
  { tecla: 'C', to: '/exportacao/nfe-compra', nome: 'NF-e Compra' },
  { tecla: 'N', to: '/fiscal/nfe', nome: 'NF-e Exportação' },
  { tecla: 'M', to: '/exportacao/mic', nome: 'MIC' },
  { tecla: 'R', to: '/exportacao/crt', nome: 'CRT' },
  { tecla: 'U', to: '/exportacao/due', nome: 'DU-E' },
  { tecla: 'A', to: '/financeiro/contas-pagar', nome: 'Contas a Pagar' },
] as const;

export const atalhoDaRota = (to: string) => { const r = ROTINAS.find((x) => x.to === to); return r ? `Alt+${r.tecla}` : undefined; };

export const NA_TELA = [
  ['F2', 'Novo (na NF-e Compra, importar XML)'],
  ['Shift + F2', 'Segundo "novo": Novo Memorando, Nova Conta do Livro Caixa'],
  ['F3', 'Ir para a busca'],
  ['Ctrl + S', 'Salvar o formulário aberto'],
  ['Esc', 'Fechar o formulário (pergunta se houver dado digitado)'],
  ['Alt + 1 … 8', 'Ir para a 1ª até a 8ª aba'],
  ['Alt + W', 'Fechar a aba da frente'],
  ['Ctrl + K', 'IRIS'],
  ['F1', 'Esta lista'],
] as const;
