import { createContext, useContext } from 'react';

/** Com abas, várias telas ficam montadas ao mesmo tempo. Quem escuta teclado em `window` precisa
 *  perguntar se a SUA aba está na frente — senão o Esc de uma tela fecha o formulário de outra. */
export const AbaAtivaContext = createContext(true);
export const useAbaAtiva = () => useContext(AbaAtivaContext);
