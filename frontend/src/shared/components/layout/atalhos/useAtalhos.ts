import { useEffect, useRef } from 'react';
import { ROTINAS } from './mapa';

/** A janela que está NA FRENTE: o maior z-index entre as caixas `position: fixed` visíveis que cobrem a
 *  tela. Sem janela aberta, vale a aba ativa. Um atalho nunca alcança o que está POR BAIXO de uma janela. */
function frente(): Element | null {
  let melhor: Element | null = null, nivel = -Infinity;
  document.querySelectorAll('body *').forEach((el) => {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' || s.visibility === 'hidden' || s.pointerEvents === 'none') return;
    const r = el.getBoundingClientRect();
    if (r.width < window.innerWidth / 2 || r.height < window.innerHeight / 2) return;
    const z = Number(s.zIndex) || 0;
    if (z >= nivel) { nivel = z; melhor = el; }   // empate: a que vem depois na página fica por cima
  });
  return melhor ?? document.querySelector('.tela:not(.tela--oculta)');
}

const visivel = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

/** Primeiro elemento marcado com `data-atalho`, visível e habilitado. As marcas são tentadas na ordem. */
function marcado(raiz: Element, ...marcas: string[]): HTMLButtonElement | null {
  for (const m of marcas) {
    const achado = [...raiz.querySelectorAll<HTMLButtonElement>(`[data-atalho="${m}"]`)].find((el) => !el.disabled && visivel(el));
    if (achado) return achado;
  }
  return null;
}

export interface Comandos {
  irPara: (to: string) => void;
  irParaAba: (indice: number) => void;
  fecharAba: () => void;
  ajuda: () => void;
  /** Há algo digitado e talvez não salvo neste pedaço da aba ativa? */
  digitado: (raiz: Element) => boolean;
}

export function useAtalhos(comandos: Comandos) {
  const c = useRef(comandos);
  c.current = comandos;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;   // alguém mais específico já tratou (lista suspensa, menu)
      const so = !e.ctrlKey && !e.metaKey && !e.shiftKey;
      // Alt + letra/número. Ctrl junto fica de fora: é o AltGr do teclado.
      if (e.altKey) {
        if (!so) return;
        const rotina = ROTINAS.find((r) => e.code === `Key${r.tecla}`);
        const aba = /^Digit([1-8])$/.exec(e.code);
        if (!rotina && !aba && e.code !== 'KeyW') return;
        e.preventDefault();
        if (e.repeat) return;
        if (rotina) c.current.irPara(rotina.to); else if (aba) c.current.irParaAba(Number(aba[1]) - 1); else c.current.fecharAba();
        return;
      }
      const salvar = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyS';
      const novo = e.key === 'F2' && !e.ctrlKey && !e.metaKey;
      const busca = e.key === 'F3' && so;
      const sair = e.key === 'Escape' && so;
      if (e.key === 'F1' && so) { e.preventDefault(); if (!e.repeat) c.current.ajuda(); return; }
      if (!salvar && !novo && !busca && !sair) return;
      if (!sair) e.preventDefault();   // Ctrl+S nunca abre o "salvar página" do navegador
      if (e.repeat) return;
      const raiz = frente();
      if (!raiz) return;
      if (novo) { marcado(raiz, ...(e.shiftKey ? ['novo2'] : ['novo', 'novo2']))?.click(); return; }
      if (busca) { const campo = marcado(raiz, 'busca') as unknown as HTMLInputElement | null; campo?.focus(); campo?.select(); return; }
      if (salvar) {
        const botao = marcado(raiz, 'salvar');
        if (!botao) return;
        (document.activeElement as HTMLElement | null)?.blur();   // campo que só confirma ao sair confirma antes
        setTimeout(() => botao.click(), 0);
        return;
      }
      const fechar = marcado(raiz, 'fechar');
      if (!fechar) return;
      e.preventDefault();
      // Esc é fácil de apertar sem querer: com dado digitado, pergunta.
      if (c.current.digitado(raiz) && !window.confirm('Há dados digitados neste formulário.\n\nFechar? O que não foi salvo se perde.')) return;
      fechar.click();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
}
