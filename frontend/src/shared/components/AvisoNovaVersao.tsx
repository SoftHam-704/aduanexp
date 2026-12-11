import { useAtualizacao } from '@/shared/hooks/useAtualizacao';
import '@/shared/styles/identidade.css';

/** Faixa "Nova versão disponível" (canto inferior direito, acima da barra de status). */
export function AvisoNovaVersao() {
  const { nova, atualizar, depois } = useAtualizacao();
  if (!nova) return null;
  return (
    <div className="id-raiz" style={{ position: 'fixed', right: 16, bottom: 52, zIndex: 3000, maxWidth: 'min(340px, calc(100vw - 32px))', background: 'transparent' }}>
      <div role="status" aria-live="polite" className="id-cartao" style={{ borderColor: 'var(--id-teal-vivo)', padding: '12px 14px', boxShadow: '0 12px 32px rgba(0,0,0,.45)', fontSize: 13, lineHeight: 1.4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--id-forte)', marginBottom: 4 }}><span className="id-ponto" style={{ color: 'var(--id-ok)' }} />Nova versão do AduanExp disponível</div>
        <div style={{ color: 'var(--id-texto-2)' }}>Salve o que estiver digitando: ao atualizar, a página é recarregada.</div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" className="id-btn id-btn--acao" onClick={atualizar} style={{ flex: 1, justifyContent: 'center' }}>Atualizar agora</button>
          <button type="button" className="id-btn id-btn--sec" onClick={depois}>Depois</button>
        </div>
      </div>
    </div>
  );
}
