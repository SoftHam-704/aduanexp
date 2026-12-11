/** Processo que outra tela pediu para abrir (ex.: "Abrir processo" no Painel).
 *  Não vai na URL de propósito: parâmetro novo faz a aba recomeçar, e o que estava
 *  aberto em Processos se perderia. */
let pedido: { id: string; em: number } | null = null;
/** Se a aba não abriu (limite de abas), o pedido vence: não pode pular sozinho mais tarde. */
const VALIDADE_MS = 30_000;

export const pedirProcesso = (id: string) => { pedido = { id, em: Date.now() }; };

/** Entrega o pedido uma única vez. */
export const pegarProcessoPedido = () => {
  const p = pedido; pedido = null;
  return p && Date.now() - p.em < VALIDADE_MS ? p.id : null;
};
