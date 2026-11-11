import { useAtualizacao } from '@/shared/hooks/useAtualizacao';

/** Faixa "Nova versão disponível" (canto inferior direito, acima da barra de status). */
export function AvisoNovaVersao() {
  const { nova, atualizar, depois } = useAtualizacao();
  if (!nova) return null;
  return (
    <div role="status" aria-live="polite" style={{ position: 'fixed', right: 16, bottom: 52, zIndex: 3000, maxWidth: 340, background: '#28374A', color: '#E8E1D4', border: '1px solid #FFD200', borderRadius: 12, padding: '12px 14px', boxShadow: '0 12px 32px rgba(0,0,0,.45)', fontSize: 13, lineHeight: 1.4 }}>
      <div style={{ fontWeight: 700, color: '#FFD200', marginBottom: 2 }}>Nova versão do AduanExp disponível</div>
      <div style={{ opacity: .9 }}>Salve o que estiver digitando: ao atualizar, a página é recarregada.</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" onClick={atualizar} style={{ flex: 1, padding: '8px 12px', border: 'none', borderRadius: 8, background: '#FFD200', color: '#1b2430', fontWeight: 700, cursor: 'pointer' }}>Atualizar agora</button>
        <button type="button" onClick={depois} style={{ padding: '8px 12px', border: '1px solid rgba(232,225,212,.35)', borderRadius: 8, background: 'transparent', color: '#E8E1D4', cursor: 'pointer' }}>Depois</button>
      </div>
    </div>
  );
}
