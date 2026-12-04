import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
  sync: '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};
const dt = (s?: string | null) => (s ? new Date(s).toLocaleString('pt-BR') : '—');
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };

function MsgModal({ uid, onClose }: { uid: string; onClose: () => void }) {
  const [m, setM] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api.get(`/email/inbox/${uid}`).then((r) => setM(r.data.data)).catch((e) => setErr(e?.response?.data?.message || 'Falha ao ler.')); }, [uid]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 22, width: 760, maxWidth: '100%', maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{m?.assunto || (err ? 'Erro' : 'Carregando…')}</h3>
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        {err && <div style={{ color: G.red, fontSize: 13, marginTop: 10 }}>{err}</div>}
        {m && <>
          <div style={{ fontSize: 12, color: G.muted, margin: '6px 0 4px' }}>De: <b style={{ color: G.text }}>{m.from}</b> · {dt(m.data)}</div>
          {!!(m.anexos || []).length && <div style={{ fontSize: 11.5, color: G.muted, marginBottom: 8 }}>📎 {m.anexos.map((a: any) => a.filename).join(', ')}</div>}
          <div style={{ marginTop: 8, padding: 14, background: '#fff', color: '#111', borderRadius: 8, overflow: 'auto', flex: 1 }}>
            {m.html ? <div dangerouslySetInnerHTML={{ __html: m.html }} /> : <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{m.texto || '(sem conteúdo)'}</pre>}
          </div>
        </>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Fechar</button></div>
      </div>
    </div>
  );
}

export function EmailsPage() {
  const [tab, setTab] = useState<'entrada' | 'saida'>('entrada');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) { setLoading(true); setErro(''); }
    const url = tab === 'entrada' ? '/email/inbox' : '/email/enviados';
    api.get(url).then((r) => setRows(r.data.data || [])).catch((e) => { if (quieto) return; setRows([]); setErro(e?.response?.data?.message || 'Falha ao carregar.'); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [tab]);
  useRecarregarAoVoltar(() => load(true));

  const Tab = ({ id, label, icon }: { id: 'entrada' | 'saida'; label: string; icon: string }) => (
    <button onClick={() => setTab(id)} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: tab === id ? 700 : 500, color: tab === id ? G.accent : G.muted, borderBottom: `2px solid ${tab === id ? 'var(--ae-accent)' : 'transparent'}`, marginBottom: -1 }}>
      <Ico d={icon} size={15} /> {label}
    </button>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '24px 32px 0', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ margin: '0 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Ico d={I.inbox} size={22} color={G.mustard} />
              <div>
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Central de E-mails</h1>
                <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Caixa de entrada (IMAP) e histórico de enviados</p>
              </div>
            </div>
            <button onClick={load} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.sync} size={15} /> Atualizar</button>
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 14, borderBottom: `1px solid rgba(255,255,255,.12)` }}>
            <Tab id="entrada" label="Entrada" icon={I.inbox} />
            <Tab id="saida" label="Saída" icon={I.send} />
          </div>
        </div>
      </div>

      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {erro ? (
            <div style={{ padding: 28, textAlign: 'center', color: G.muted }}>
              <div style={{ fontSize: 13, marginBottom: 10 }}>⚠ {erro}</div>
              {tab === 'entrada' && <div style={{ fontSize: 12, color: G.muted }}>Configure e ative o IMAP em <b style={{ color: G.text }}>Configurações → E-mail</b> (e teste a conexão).</div>}
            </div>
          ) : tab === 'entrada' ? (
            <DataGrid
              rows={rows} loading={loading} rowKey={(m: any) => m.uid} fill onRowClick={(m: any) => setOpen(String(m.uid))}
              emptyText="Caixa de entrada vazia."
              columns={[
                { key: 'lido', label: '', width: 36, sortable: false, render: (m: any) => <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: m.lido ? 'transparent' : G.mustard }} /> },
                { key: 'from', label: 'Remetente', width: 280, sortValue: (m: any) => m.from?.nome || m.from?.email, render: (m: any) => <span style={{ color: G.text, fontWeight: m.lido ? 400 : 700 }}>{m.from?.nome || m.from?.email || '—'}</span> },
                { key: 'assunto', label: 'Assunto', render: (m: any) => <span style={{ fontWeight: m.lido ? 400 : 700, color: m.lido ? G.muted : G.text }}>{m.assunto}</span> },
                { key: 'data', label: 'Data', width: 150, sortValue: (m: any) => m.data, render: (m: any) => dt(m.data) },
              ]}
            />
          ) : (
            <DataGrid
              rows={rows} loading={loading} rowKey={(e: any) => e.id} fill
              emptyText="Nenhum e-mail enviado ainda."
              columns={[
                { key: 'enviado_em', label: 'Enviado', width: 150, sortValue: (e: any) => e.criado_em, render: (e: any) => e.enviado_em },
                { key: 'destinatario', label: 'Destinatário', width: 280 },
                { key: 'assunto', label: 'Assunto', render: (e: any) => <span style={{ color: G.text }}>{e.assunto}</span> },
                { key: 'nfe_numero', label: 'NF-e', width: 80, align: 'right', mono: true, render: (e: any) => e.nfe_numero ?? '—' },
                { key: 'anexos', label: 'Anexos', width: 90, align: 'right', sortable: false, render: (e: any) => (e.anexos?.length ? `📎 ${e.anexos.length}` : '—') },
                { key: 'status', label: 'Status', width: 100, render: (e: any) => <span style={{ fontSize: 10.5, fontWeight: 700, padding: '3px 9px', borderRadius: 5, background: e.status === 'ENVIADO' ? 'rgba(61,215,151,.16)' : 'rgba(242,96,107,.16)', color: e.status === 'ENVIADO' ? G.green : G.red }} title={e.erro || ''}>{e.status === 'ENVIADO' ? 'Enviado' : 'Erro'}</span> },
              ]}
            />
          )}
        </div>
      </div>

      {open && <MsgModal uid={open} onClose={() => { setOpen(null); load(); }} />}
    </div>
  );
}
