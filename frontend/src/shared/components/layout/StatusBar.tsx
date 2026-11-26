import { useEffect, useState } from 'react';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useSobreStore } from '@/shared/stores/useSobreStore';
import { toggleTheme, recargaForcada } from '@/shared/lib/acoes-app';

const fmtCnpj = (d?: string | null) => {
  const x = (d || '').replace(/\D/g, '');
  if (x.length === 14) return x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  return x || '—';
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function estacao(): string {
  const ua = navigator.userAgent;
  return /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'Web';
}

// Em escopo de módulo (identidade estável) — o relógio re-renderiza a cada 1s.
const ico = (path: string) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', color: 'var(--ae-text-subtle)' }} dangerouslySetInnerHTML={{ __html: path }} />
);
function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '0 13px', height: '100%', borderLeft: '1px solid var(--ae-hairline, rgba(174,191,206,.12))', whiteSpace: 'nowrap', ...style }}>{children}</div>;
}

function BotaoStatus({ titulo, onClick, children }: { titulo: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={titulo} aria-label={titulo}
      style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '0 13px', height: '100%', border: 'none', borderLeft: '1px solid var(--ae-hairline, rgba(174,191,206,.12))', background: 'transparent', cursor: 'pointer', color: 'inherit', font: 'inherit', whiteSpace: 'nowrap' }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--ae-accent-soft, rgba(25,182,130,.14))')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>
      {children}
    </button>
  );
}

/** Rodapé fixo estilo Delphi — info do sistema + botão "Sobre" (SoftHam). */
export function StatusBar() {
  const openSobre = useSobreStore((s) => s.setOpen);
  const user = useAuthStore((s) => s.user);
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);

  const dataExtenso = cap(now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const hora = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <footer style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 40, height: 30,
      display: 'flex', alignItems: 'center', fontSize: 12, color: 'var(--ae-text-muted)',
      background: '#06243C', borderTop: '1px solid var(--ae-border)',
    }}>
      <Panel style={{ borderLeft: 'none' }}>
        {ico('<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/>')}
        <span style={{ fontFamily: "'IBM Plex Mono',monospace" }}>{fmtCnpj(user?.cnpj)}</span>
        <span style={{ color: 'var(--ae-text-subtle)' }}>·</span>
        <span style={{ fontWeight: 600, color: 'var(--ae-text)' }}>{user?.empresa || '—'}</span>
      </Panel>
      <Panel>{ico('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>')} Estação: <span style={{ fontWeight: 600, color: 'var(--ae-text)' }}>{estacao()}</span></Panel>
      <Panel>{ico('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/>')} Banco: <span style={{ fontWeight: 600, color: 'var(--ae-info)' }}>Cloud</span></Panel>

      {/* Sobre a SoftHam — convida o clique */}
      <button onClick={() => openSobre(true)} title="Sobre a SoftHam — quem desenvolve o sistema"
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', height: '100%', border: 'none',
          borderLeft: '1px solid var(--ae-hairline, rgba(174,191,206,.12))', background: 'transparent', cursor: 'pointer', color: 'inherit' }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--ae-accent-soft, rgba(25,182,130,.14))')}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>
        <img src="/softham-logo.webp" alt="" width={18} height={18} style={{ borderRadius: '50%' }} />
        <span style={{ color: 'var(--ae-text-subtle)' }}>por</span>
        <span style={{ fontWeight: 700, color: 'var(--ae-text)' }}>SoftHam</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 600,
          padding: '2px 8px', borderRadius: 99, background: 'var(--ae-accent-soft, rgba(25,182,130,.16))', color: 'var(--ae-accent-bright)' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--ae-accent-bright)' }} /> Sobre
        </span>
      </button>

      <Panel style={{ marginLeft: 'auto' }}>{ico('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>')} {dataExtenso}</Panel>
      <Panel>{ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')} <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontWeight: 600, color: 'var(--ae-text)' }}>{hora}</span></Panel>

      {/* Ferramentas do app (antes ficavam no cabeçalho/menu): alternar tema e atualizar a versão. */}
      <BotaoStatus titulo="Alternar tema (claro/escuro)" onClick={toggleTheme}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
        Tema
      </BotaoStatus>
      <BotaoStatus titulo="Atualizar a versão — recarrega limpando o cache (use quando o sistema parecer desatualizado depois de uma correção)" onClick={recargaForcada}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3.5-7.1"/><path d="M21 3v6h-6"/></svg>
        Atualizar versão
      </BotaoStatus>
    </footer>
  );
}
