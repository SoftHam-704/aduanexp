import { create } from 'zustand';

// Controla a página "Sobre" como OVERLAY dentro do app (esmaece o app atrás,
// não desmonta) — em vez de uma rota separada que apagava a tela principal.
interface SobreState {
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useSobreStore = create<SobreState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
