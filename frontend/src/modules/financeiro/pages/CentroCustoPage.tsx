// Centro de Custo — manutenção.
//
// O CRUD já existia no servidor desde a cópia do RepOne, mas nunca teve tela: os centros só
// apareciam como combo em Contas a Pagar, e não havia como criar, corrigir ou reativar nenhum.
//
// No legado (Firebird, tabela CONTAS) o plano de contas e o centro de custo são a MESMA árvore:
// as folhas analíticas carregam `CON_EMPRESA`, e é por elas que a Colorado separa ÓPERA de
// CIMENTÃO. Aqui os dois são tabelas distintas — o Plano de Contas classifica a NATUREZA do
// gasto (frete, imposto, folha) e o Centro de Custo diz PARA QUEM ele foi. Um lançamento usa os
// dois, e é isso que permite responder "quanto custou a operação da ÓPERA" sem misturar naturezas.

import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', panelSolid: 'var(--ae-panel-solid, #06243c)',
  mustard: '#FFD200', green: '#3DD797', red: '#F2606B', navy: '#0B2E49',
};
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;

const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  volta: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};

interface Centro { id: number; codigo: string | null; descricao: string; ativo: boolean; em_uso: number }

const inputStyle: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const btnSecondary: React.CSSProperties = { padding: '8px 16px', border: `1px solid ${G.border}`, background: 'transparent', borderRadius: 8, fontSize: 13, color: G.text, cursor: 'pointer' };
const btnPrimary: React.CSSProperties = { padding: '8px 16px', border: 'none', borderRadius: 8, fontSize: 13, color: '#1E2D3D', cursor: 'pointer', fontWeight: 700, background: G.mustard };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 500 };

function CentroModal({ initial, onClose, onSaved }: { initial: Partial<Centro> | null; onClose: () => void; onSaved: () => void }) {
  const editando = !!initial?.id;
  const [form, setForm] = useState({
    codigo: initial?.codigo ?? '', descricao: initial?.descricao ?? '', ativo: initial?.ativo ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.descricao.trim()) { setError('A descrição é obrigatória.'); return; }
    setSaving(true); setError('');
    try {
      const corpo = { codigo: form.codigo.trim().toUpperCase() || null, descricao: form.descricao.trim(), ativo: form.ativo };
      if (editando) await api.put(`/financeiro/centro-custo/${initial!.id}`, corpo);
      else await api.post('/financeiro/centro-custo', corpo);
      onSaved();
    } catch (err: any) { setError(err?.response?.data?.message ?? 'Erro ao salvar.'); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 26, width: 480, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{editando ? 'Editar Centro de Custo' : 'Novo Centro de Custo'}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          {error && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
          <label style={lbl}>Código
            <input value={form.codigo} onChange={(e) => set('codigo', e.target.value)} style={{ ...inputStyle, fontFamily: "'IBM Plex Mono',monospace", textTransform: 'uppercase' }} placeholder="ex.: OPERA" maxLength={20} />
          </label>
          <label style={lbl}>Descrição *
            <input value={form.descricao} onChange={(e) => set('descricao', e.target.value)} style={inputStyle} placeholder="ex.: ÓPERA" maxLength={100} required />
          </label>
          {editando && (
            <label style={{ ...lbl, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} />
              Ativo (some dos combos de lançamento quando desmarcado)
            </label>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" onClick={onClose} style={btnSecondary}>Cancelar</button>
            <button type="submit" disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CentroCustoPage() {
  const [items, setItems] = useState<Centro[]>([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [modal, setModal] = useState<{ open: boolean; item: Partial<Centro> | null }>({ open: false, item: null });
  const [ajuda, setAjuda] = useState(false);

  function load() {
    setLoading(true);
    // `todos=1`: a tela de manutenção precisa dos inativos para reativar.
    api.get('/financeiro/centro-custo', { params: { todos: 1 } })
      .then((r) => r.data.success && setItems(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  async function inativar(c: Centro) {
    const aviso = c.em_uso > 0
      ? `"${c.descricao}" está em ${c.em_uso} conta(s) a pagar. Inativar não apaga esses lançamentos — o centro só deixa de aparecer para novos. Continuar?`
      : `Inativar "${c.descricao}"?`;
    if (!confirm(aviso)) return;
    try { await api.delete(`/financeiro/centro-custo/${c.id}`); load(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro ao inativar.'); }
  }
  async function reativar(c: Centro) {
    try { await api.put(`/financeiro/centro-custo/${c.id}`, { codigo: c.codigo, descricao: c.descricao, ativo: true }); load(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro ao reativar.'); }
  }

  const filtrados = items.filter((c) => {
    const t = busca.trim().toLowerCase();
    return !t || (c.codigo || '').toLowerCase().includes(t) || c.descricao.toLowerCase().includes(t);
  });
  const ativos = items.filter((c) => c.ativo).length;
  const emUso = items.filter((c) => c.em_uso > 0).length;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '26px 32px 48px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ margin: '0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.alvo} size={22} color={G.mustard} />
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Centro de Custo</h1>
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Para onde o gasto foi — por indústria, operação ou área</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setAjuda(true)} title="Ajuda" style={{ width: 34, height: 34, borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', background: 'transparent', display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'rgba(255,255,255,.7)' }}><Ico d={I.help} size={17} /></button>
            <button onClick={() => setModal({ open: true, item: null })} style={{ ...btnPrimary, display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Novo Centro</button>
          </div>
        </div>
      </div>

      <div style={{ margin: '-26px 0 0', padding: '0 32px', position: 'relative', zIndex: 1, flex: 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
          {[{ label: 'Centros ativos', value: ativos, color: G.green },
            { label: 'Em uso em contas', value: emUso, color: G.mustard },
            { label: 'Total cadastrado', value: items.length, color: G.muted }].map(({ label, value, color }) => (
            <div key={label} style={{ background: G.card, border: `1px solid ${G.border}`, borderLeft: `4px solid ${color}`, borderRadius: 10, padding: '14px 18px' }}>
              <div style={{ fontSize: 12, color: G.muted, marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ padding: '20px 32px 24px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, padding: '12px 16px', marginBottom: 14, flex: 'none' }}>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por código ou descrição…"
            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 11px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' }} />
        </div>

        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={filtrados} loading={loading} rowKey={(c: any) => c.id} fill actionsWidth={96}
            emptyText="Nenhum centro de custo. Clique em “Novo Centro” para começar."
            columns={[
              { key: 'codigo', label: 'Código', width: 140, mono: true, render: (c: any) => c.codigo || '—' },
              { key: 'descricao', label: 'Descrição', render: (c: any) => <span style={{ color: G.text, fontWeight: 600, opacity: c.ativo ? 1 : .55 }}>{c.descricao}</span> },
              { key: 'em_uso', label: 'Contas', width: 100, align: 'right', sortValue: (c: any) => c.em_uso, render: (c: any) => c.em_uso > 0 ? <span style={{ color: G.text }}>{c.em_uso}</span> : <span style={{ color: G.muted }}>—</span> },
              { key: 'ativo', label: 'Status', width: 110, sortValue: (c: any) => (c.ativo ? 1 : 0), render: (c: any) => <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 5, background: c.ativo ? 'rgba(61,215,151,.16)' : 'rgba(174,191,206,.12)', color: c.ativo ? G.green : G.muted }}>{c.ativo ? 'Ativo' : 'Inativo'}</span> },
            ]}
            actions={(c: any) => (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => setModal({ open: true, item: c })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted, padding: 4 }} title="Editar"><Ico d={I.pencil} size={14} /></button>
                {c.ativo
                  ? <button onClick={() => inativar(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.red, padding: 4 }} title="Inativar"><Ico d={I.trash} size={14} /></button>
                  : <button onClick={() => reativar(c)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.green, padding: 4 }} title="Reativar"><Ico d={I.volta} size={14} /></button>}
              </div>
            )}
          />
        </div>
      </div>

      {modal.open && <CentroModal initial={modal.item} onClose={() => setModal({ open: false, item: null })} onSaved={() => { setModal({ open: false, item: null }); load(); }} />}

      {ajuda && (
        <div onClick={() => setAjuda(false)} style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 64px rgba(0,0,0,.5)' }}>
            <div style={{ padding: '18px 22px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ width: 38, height: 38, borderRadius: 11, background: G.navy, display: 'grid', placeItems: 'center' }}><Ico d={I.help} size={19} color="#fff" /></span>
                <div><h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>Centro de Custo × Plano de Contas</h2><p style={{ margin: 0, fontSize: 11, color: G.muted }}>Guia rápido</p></div>
              </div>
              <button onClick={() => setAjuda(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: G.muted, padding: 4 }}><Ico d={I.x} size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { color: G.mustard, title: 'Centro de Custo responde "para quem"', desc: 'A indústria, a operação ou a área que consumiu o gasto — ÓPERA, CIMENTÃO, Administrativo. É por ele que se descobre quanto custou cada frente.' },
                { color: G.green, title: 'Plano de Contas responde "o quê"', desc: 'A natureza do gasto: frete, imposto, folha, energia. Um mesmo frete pode ser da ÓPERA num mês e do CIMENTÃO no outro — a natureza não muda, o centro sim.' },
                { color: '#A78BFA', title: 'Use os dois no mesmo lançamento', desc: 'Em Contas a Pagar, escolha a conta do plano E o centro. Sem os dois, o relatório mostra o total mas não consegue separar por frente.' },
                { color: G.red, title: 'Inativar não apaga histórico', desc: 'O centro some dos combos de novos lançamentos, mas as contas que já o usam continuam intactas. Dá para reativar depois.' },
              ].map(({ color, title, desc }) => (
                <div key={title} style={{ display: 'flex', gap: 14, padding: '14px 16px', borderRadius: 10, background: G.input, border: `1px solid ${G.border}` }}>
                  <span style={{ width: 10, borderRadius: 5, background: color, flexShrink: 0 }} />
                  <div><p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 700, color: G.text }}>{title}</p><p style={{ margin: 0, fontSize: 12, color: G.muted, lineHeight: 1.6 }}>{desc}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
