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
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};

interface PlanoItem { id: number; codigo: string; descricao: string; tipo: 'R' | 'D'; nivel: number; id_pai: number | null; ativo: boolean }

const inputStyle: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const btnSecondary: React.CSSProperties = { padding: '8px 16px', border: `1px solid ${G.border}`, background: 'transparent', borderRadius: 8, fontSize: 13, color: G.text, cursor: 'pointer' };
const btnPrimary: React.CSSProperties = { padding: '8px 16px', border: 'none', borderRadius: 8, fontSize: 13, color: '#04231b', cursor: 'pointer', fontWeight: 700, background: G.green };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 500 };

function PlanoModal({ initial, items, onClose, onSaved }: { initial: Partial<PlanoItem> | null; items: PlanoItem[]; onClose: () => void; onSaved: () => void }) {
  const editing = !!initial?.id;
  const [form, setForm] = useState({
    codigo: initial?.codigo ?? '', descricao: initial?.descricao ?? '', tipo: initial?.tipo ?? 'D',
    nivel: String(initial?.nivel ?? 1), id_pai: String(initial?.id_pai ?? ''), ativo: initial?.ativo ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.codigo || !form.descricao) { setError('Código e descrição são obrigatórios.'); return; }
    setSaving(true); setError('');
    try {
      const payload = { ...form, nivel: parseInt(form.nivel), id_pai: form.id_pai ? parseInt(form.id_pai) : null };
      if (editing) await api.put(`/financeiro/plano-contas/${initial!.id}`, payload);
      else await api.post('/financeiro/plano-contas', payload);
      onSaved();
    } catch (err: any) { setError(err?.response?.data?.message ?? 'Erro ao salvar'); }
    finally { setSaving(false); }
  }
  const pais = items.filter((i) => i.id !== initial?.id);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 26, width: 480, maxWidth: '100%', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{editing ? 'Editar' : 'Nova'} Conta</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
            <label style={lbl}>Código *<input value={form.codigo} onChange={(e) => set('codigo', e.target.value)} style={{ ...inputStyle, fontFamily: "'IBM Plex Mono',monospace" }} placeholder="1.1.01" required /></label>
            <label style={lbl}>Descrição *<input value={form.descricao} onChange={(e) => set('descricao', e.target.value)} style={inputStyle} required /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={lbl}>Tipo<select value={form.tipo} onChange={(e) => set('tipo', e.target.value)} style={inputStyle}><option value="R">Receita</option><option value="D">Despesa</option></select></label>
            <label style={lbl}>Nível<select value={form.nivel} onChange={(e) => set('nivel', e.target.value)} style={inputStyle}><option value="1">1 — Grupo</option><option value="2">2 — Subgrupo</option><option value="3">3 — Conta</option></select></label>
          </div>
          <label style={lbl}>Conta Pai (opcional)
            <select value={form.id_pai} onChange={(e) => set('id_pai', e.target.value)} style={inputStyle}>
              <option value="">— Nenhuma —</option>
              {pais.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.descricao}</option>)}
            </select>
          </label>
          {editing && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: G.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} /> Conta ativa
            </label>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={btnSecondary}>Cancelar</button>
            <button type="submit" disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const nivelPad = (item: PlanoItem) => (item.nivel > 1 ? '— '.repeat(item.nivel - 1) : '');

export function PlanoContasPage() {
  const [items, setItems] = useState<PlanoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterTipo, setFilterTipo] = useState<'' | 'R' | 'D'>('');
  const [modal, setModal] = useState<{ open: boolean; item: Partial<PlanoItem> | null }>({ open: false, item: null });
  const [helpOpen, setHelpOpen] = useState(false);

  function load() {
    setLoading(true);
    api.get('/financeiro/plano-contas').then((r) => r.data.success && setItems(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  async function handleDelete(id: number) {
    if (!confirm('Inativar esta conta?')) return;
    await api.delete(`/financeiro/plano-contas/${id}`); load();
  }

  const filtered = items.filter((item) => {
    const ms = !search || item.codigo.toLowerCase().includes(search.toLowerCase()) || item.descricao.toLowerCase().includes(search.toLowerCase());
    return ms && (!filterTipo || item.tipo === filterTipo);
  });
  const receitas = items.filter((i) => i.tipo === 'R').length;
  const despesas = items.filter((i) => i.tipo === 'D').length;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Hero */}
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '26px 32px 48px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ margin: '0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.book} size={22} color={G.mustard} />
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Plano de Contas</h1>
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Estrutura hierárquica de receitas e despesas</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setHelpOpen(true)} title="Ajuda" style={{ width: 34, height: 34, borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', background: 'transparent', display: 'grid', placeItems: 'center', cursor: 'pointer', color: 'rgba(255,255,255,.7)' }}><Ico d={I.help} size={17} /></button>
            <button onClick={() => setModal({ open: true, item: null })} style={{ ...btnPrimary, background: G.mustard, color: '#1E2D3D', display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova Conta</button>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ margin: '-26px 0 0', padding: '0 32px', position: 'relative', zIndex: 1, flex: 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
          {[{ label: 'Total de Contas', value: items.length, color: G.mustard }, { label: 'Contas de Receita', value: receitas, color: G.green }, { label: 'Contas de Despesa', value: despesas, color: G.red }].map(({ label, value, color }) => (
            <div key={label} style={{ background: G.card, border: `1px solid ${G.border}`, borderLeft: `4px solid ${color}`, borderRadius: 10, padding: '14px 18px' }}>
              <div style={{ fontSize: 12, color: G.muted, marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, color }}>{value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <div style={{ padding: '20px 32px 24px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 12, alignItems: 'center', flex: 'none' }}>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por código ou descrição…" style={{ flex: 1, padding: '8px 11px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' }} />
          <select value={filterTipo} onChange={(e) => setFilterTipo(e.target.value as '' | 'R' | 'D')} style={{ padding: '8px 11px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' }}>
            <option value="">Todos os tipos</option><option value="R">Receitas</option><option value="D">Despesas</option>
          </select>
        </div>

        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={filtered} loading={loading} rowKey={(i: any) => i.id} fill actionsWidth={96} emptyText="Nenhuma conta encontrada."
            columns={[
              { key: 'codigo', label: 'Código', mono: true },
              { key: 'descricao', label: 'Descrição', render: (i: any) => <span style={{ fontWeight: i.nivel === 1 ? 700 : 400 }}>{nivelPad(i)}{i.descricao}</span> },
              { key: 'tipo', label: 'Tipo', render: (i: any) => <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 5, background: i.tipo === 'R' ? 'rgba(61,215,151,.16)' : 'rgba(242,96,107,.16)', color: i.tipo === 'R' ? G.green : G.red }}>{i.tipo === 'R' ? 'Receita' : 'Despesa'}</span> },
              { key: 'nivel', label: 'Nível', align: 'right' },
              { key: 'ativo', label: 'Status', sortValue: (i: any) => (i.ativo ? 1 : 0), render: (i: any) => <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 5, background: i.ativo ? 'rgba(61,215,151,.16)' : 'rgba(174,191,206,.12)', color: i.ativo ? G.green : G.muted }}>{i.ativo ? 'Ativo' : 'Inativo'}</span> },
            ]}
            actions={(item: any) => (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => setModal({ open: true, item })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted, padding: 4 }} title="Editar"><Ico d={I.pencil} size={14} /></button>
                <button onClick={() => handleDelete(item.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.red, padding: 4 }} title="Inativar"><Ico d={I.trash} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>

      {modal.open && <PlanoModal initial={modal.item} items={items} onClose={() => setModal({ open: false, item: null })} onSaved={() => { setModal({ open: false, item: null }); load(); }} />}

      {helpOpen && (
        <div onClick={() => setHelpOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 64px rgba(0,0,0,.5)' }}>
            <div style={{ padding: '18px 22px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ width: 38, height: 38, borderRadius: 11, background: G.navy, display: 'grid', placeItems: 'center' }}><Ico d={I.help} size={19} color="#fff" /></span>
                <div><h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>Como usar o Plano de Contas</h2><p style={{ margin: 0, fontSize: 11, color: G.muted }}>Guia rápido</p></div>
              </div>
              <button onClick={() => setHelpOpen(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: G.muted, padding: 4 }}><Ico d={I.x} size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { color: G.green, title: 'Contas de Receita (R)', desc: 'Agrupe as entradas: vendas de exportação, serviços, etc. Use o código hierárquico (1.1, 1.2) para organizar grupos e subgrupos.' },
                { color: G.red, title: 'Contas de Despesa (D)', desc: 'Classifique gastos por natureza: frete, impostos, fornecedores, folha. Cada conta vinculada em Contas a Pagar aparece no DRE.' },
                { color: '#A78BFA', title: 'Hierarquia (3 níveis)', desc: 'Grupo → Subgrupo → Conta. As filhas herdam o tipo da pai; o DRE agrupa os totais por nível.' },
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
