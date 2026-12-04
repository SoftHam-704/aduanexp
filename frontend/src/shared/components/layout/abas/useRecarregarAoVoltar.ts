import { useEffect, useRef } from 'react';
import { useAbaAtiva } from './abaAtiva';

/** O "OnChange" do PageControl: toda vez que a aba VOLTA para a frente, a tela busca os dados de novo
 *  (pedido do dono, 04/12/2026) — vale para o que ele gravou em outra aba e para o que outro usuário mexeu.
 *  `recarregar` tem de ser SILENCIOSO: sem apagar o grid, sem mudar filtro ou seleção, sem tocar no que
 *  está sendo digitado. */
export function useRecarregarAoVoltar(recarregar: () => void) {
  const ativa = useAbaAtiva();
  const fn = useRef(recarregar);
  fn.current = recarregar;
  const escondida = useRef(false);
  useEffect(() => {
    if (!ativa) { escondida.current = true; return; }
    if (!escondida.current) return;   // primeira abertura: a própria tela já carrega
    escondida.current = false;
    fn.current();
  }, [ativa]);
}
