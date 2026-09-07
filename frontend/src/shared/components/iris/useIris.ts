import { create } from 'zustand';
import { useEffect } from 'react';

// ════════════════════════════════════════════════════════════════════════════════════════════
// Estado da IRIS + o atalho global Ctrl+K.
//
// Store (zustand, o padrão da casa) em vez de estado local no header: a IRIS precisa abrir de
// QUALQUER tela, inclusive de dentro de um modal de documento. Se o estado morasse no cabeçalho,
// só o cabeçalho conseguiria abri-la — e o atalho de teclado passaria a depender de onde o
// usuário está, que é justamente o que um atalho global não pode fazer.
// ════════════════════════════════════════════════════════════════════════════════════════════

interface IrisState {
  aberta: boolean;
  abrir: () => void;
  fechar: () => void;
  alternar: () => void;
}

export const useIris = create<IrisState>((set) => ({
  aberta: false,
  abrir: () => set({ aberta: true }),
  fechar: () => set({ aberta: false }),
  alternar: () => set((s) => ({ aberta: !s.aberta })),
}));

/**
 * Liga o Ctrl+K (e ⌘K no Mac). Chamado UMA vez, no shell da aplicação.
 *
 * `preventDefault` é necessário: no Chrome, Ctrl+K leva o foco para a barra de endereços e a
 * IRIS abriria atrás de um navegador esperando busca.
 *
 * Não dispara enquanto o usuário digita em campo de texto — só quando o atalho já está aberto,
 * para o Ctrl+K continuar fechando. Roubar a tecla de dentro de um formulário fiscal é o tipo
 * de atalho que o operador aprende a odiar.
 */
export function useAtalhoIris(): void {
  const alternar = useIris((s) => s.alternar);
  const aberta = useIris((s) => s.aberta);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const k = e.key?.toLowerCase();
      if (k !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;

      const alvo = e.target as HTMLElement | null;
      const digitando = !!alvo && (
        alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT'
        || alvo.isContentEditable
      );
      if (digitando && !aberta) return;

      e.preventDefault();
      alternar();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [alternar, aberta]);
}
