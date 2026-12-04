import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Abas de telas abertas (PageControl), no modelo do TDI.pas do sistema Delphi e do RepOne:
// uma aba por tela, Painel fixo na frente, e as abas voltam depois do F5 (decisão do dono, 04/12/2026).

export const MAX_ABAS = 8;
export const PAINEL: Aba = { id: '/', url: '/', titulo: 'Painel' };

export type Aba = {
  id: string;      // a TELA (uma aba por tela)
  url: string;     // último endereço dela, com os parâmetros
  titulo: string;
};

type Estado = {
  dono: string;    // usuário + empresa donos destas abas — nunca reaproveitar entre logins
  abas: Aba[];
  reiniciar: (dono: string) => void;
  abrir: (aba: Aba) => void;                 // cria, ou atualiza o endereço da que já existe
  fechar: (id: string) => void;
  mover: (id: string, sobre: string) => void;
};

export const useAbasStore = create<Estado>()(
  persist(
    (set) => ({
      dono: '',
      abas: [PAINEL],
      reiniciar: (dono) => set({ dono, abas: [PAINEL] }),
      abrir: (nova) => set((s) => (s.abas.some((a) => a.id === nova.id)
        ? { abas: s.abas.map((a) => (a.id === nova.id ? { ...a, url: nova.url } : a)) }
        : { abas: [...s.abas, nova] })),
      fechar: (id) => set((s) => (id === PAINEL.id ? s : { abas: s.abas.filter((a) => a.id !== id) })),
      mover: (id, sobre) => set((s) => {
        const de = s.abas.findIndex((a) => a.id === id), para = s.abas.findIndex((a) => a.id === sobre);
        if (de < 1 || para < 1 || de === para) return s;   // o Painel não sai do lugar
        const abas = [...s.abas];
        const [a] = abas.splice(de, 1);
        abas.splice(para, 0, a);
        return { abas };
      }),
    }),
    { name: 'ae_abas' },
  ),
);
