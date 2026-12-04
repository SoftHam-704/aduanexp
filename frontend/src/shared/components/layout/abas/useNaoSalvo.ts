import { useCallback, useEffect, useRef, type SyntheticEvent } from 'react';
import { aoGravar } from '@/shared/lib/mudancas';

/** Marca um formulário que NÃO é janela (editor dentro da própria tela): `<div data-form-aba>`. */
const EDITOR = '[data-form-aba]';

/** O "formulário" de um campo: o editor marcado com `data-form-aba` ou a janela (position: fixed) mais
 *  de fora que o contém. Campo solto na tela é filtro ou busca, e não conta. */
function formularioDe(campo: Element, tela: Element): Element | null {
  const editor = campo.closest(EDITOR);
  if (editor) return editor;
  let janela: Element | null = null;
  for (let el: Element | null = campo; el && el !== tela; el = el.parentElement) {
    if (getComputedStyle(el).position === 'fixed') janela = el;
  }
  return janela;
}

/** Sabe quais abas têm formulário aberto com algo digitado. Não exige nada das telas com janela:
 *  enquanto a janela existir na página, o que foi digitado nela conta como não salvo; fechou
 *  (salvando ou cancelando), deixa de contar. Editor dentro da tela é limpo quando uma gravação dá certo. */
export function useNaoSalvo(telaAtiva: string) {
  const mexidos = useRef(new Map<string, Set<Element>>());
  const ativa = useRef(telaAtiva);
  ativa.current = telaAtiva;

  useEffect(() => aoGravar(() => {
    mexidos.current.get(ativa.current)?.forEach((el) => { if (el.matches(EDITOR)) mexidos.current.get(ativa.current)!.delete(el); });
  }), []);

  const anotar = useCallback((id: string, e: SyntheticEvent) => {
    const form = formularioDe(e.target as Element, e.currentTarget);
    if (!form) return;
    const s = mexidos.current.get(id) ?? new Set<Element>();
    mexidos.current.set(id, s.add(form));
  }, []);
  // O React pode reaproveitar a caixa para outra coisa: só conta se ela AINDA é janela ou editor.
  // `dentroDe` limita a pergunta a um pedaço da aba (a janela da frente, no Esc).
  const temNaoSalvo = useCallback((id: string, dentroDe?: Element) => [...(mexidos.current.get(id) ?? [])]
    .some((el) => el.isConnected && (el.matches(EDITOR) || getComputedStyle(el).position === 'fixed')
      && (!dentroDe || el.contains(dentroDe) || dentroDe.contains(el))), []);
  const esquecer = useCallback((id: string) => { mexidos.current.delete(id); }, []);

  return { anotar, temNaoSalvo, esquecer };
}
