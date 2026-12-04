import { ROTINAS, NA_TELA } from './mapa';
import './atalhos.css';

/** Lista de atalhos (F1). */
export function AjudaAtalhos({ aoFechar }: { aoFechar: () => void }) {
  const linha = (t: string, d: string) => <div key={t} className="atl__linha"><kbd>{t}</kbd><span>{d}</span></div>;
  return (
    <div className="id-raiz atl" role="dialog" aria-modal="true" aria-label="Atalhos de teclado" onClick={aoFechar}>
      <div className="atl__caixa" onClick={(e) => e.stopPropagation()}>
        <div className="atl__cab"><b>Atalhos de teclado</b><button type="button" data-atalho="fechar" className="atl__x" onClick={aoFechar}>Fechar</button></div>
        <div className="atl__colunas">
          <section><h3>Abrir rotina</h3>{ROTINAS.map((r) => linha(`Alt + ${r.tecla}`, r.nome))}</section>
          <section><h3>Na tela aberta</h3>{NA_TELA.map(([t, d]) => linha(t, d))}</section>
        </div>
        <p>Emitir, transmitir, registrar, cancelar e excluir não têm atalho. Em notebook, F1 a F3 podem pedir a tecla Fn.</p>
      </div>
    </div>
  );
}
