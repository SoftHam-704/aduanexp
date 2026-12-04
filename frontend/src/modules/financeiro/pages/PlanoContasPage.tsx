import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FinHero, FinKpis, ID, tintaDe, pilAcao, pilSec } from '../components/FinVisual';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 01/12/2026 — identidade da DU-E (`.id-raiz`): tokens no lugar das cores fixas; mostarda sai.
const G = {
  card: ID.card, border: ID.border, text: ID.text, muted: ID.muted,
  input: ID.input, panelSolid: ID.panelSolid,
  mustard: ID.aviso, green: ID.ok, red: ID.risco, navy: ID.petroleo,
};

// stroke via style: atributo SVG não resolve var(--id-*)
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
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

const inputStyle: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${ID.inputBorda}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const btnSecondary: React.CSSProperties = pilSec;
const btnPrimary: React.CSSProperties = pilAcao;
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
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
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
            <button data-atalho="fechar" type="button" onClick={onClose} style={btnSecondary}>Cancelar</button>
            <button data-atalho="salvar" type="submit" disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>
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

  function load(silencioso?: unknown) {
    if (silencioso !== true) setLoading(true);
    api.get('/financeiro/plano-contas').then((r) => r.data.success && setItems(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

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
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <FinHero img="plano-contas.webp" sobretitulo="Financeiro · Cadastro" titulo="Plano de Contas" sub="Receitas e despesas"
        desc="A natureza de cada lançamento, em grupo → subgrupo → conta."
        acoes={<>
          <button onClick={() => setHelpOpen(true)} title="Ajuda" className="id-btn id-btn--sec" style={{ width: 36, padding: 0, justifyContent: 'center' }}><Ico d={I.help} size={17} /></button>
          <button data-atalho="novo" onClick={() => setModal({ open: true, item: null })} className="id-btn id-btn--acao"><Ico d={I.plus} size={15} /> Nova Conta</button>
        </>}>
        {/* Tipo em pílulas, como os filtros da DU-E */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Filtrar por tipo">
          {([['', 'Todas', items.length, ''], ['R', 'Receitas', receitas, 'var(--id-ok)'], ['D', 'Despesas', despesas, 'var(--id-risco)']] as const).map(([k, t, n, cor]) => (
            <button key={k || 'todas'} className="id-pil" aria-pressed={filterTipo === k} onClick={() => setFilterTipo(k)}>
              {cor && <span className="id-ponto" style={{ color: cor }} />}{t} <span className="id-n">{n}</span>
            </button>
          ))}
        </div>
      </FinHero>

      <div style={{ padding: '14px 32px 20px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <FinKpis kpis={[
          { r: 'Total de contas', v: String(items.length), a: 'nos 3 níveis', sup: 'id-sup-meiotom' },
          { r: 'Contas de receita', v: String(receitas), a: 'entradas', cor: 'var(--id-ok)', sup: 'id-sup-marca' },
          { r: 'Contas de despesa', v: String(despesas), a: 'saídas', cor: 'var(--id-risco)', sup: '' },
        ]} />

        <div className="id-cartao" style={{ padding: '12px 16px', flex: 'none' }}>
          <input data-atalho="busca" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por código ou descrição…" style={{ ...inputStyle, marginTop: 0 }} />
        </div>

        <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={filtered} loading={loading} rowKey={(i: any) => i.id} fill actionsWidth={96} emptyText="Nenhuma conta encontrada."
            columns={[
              { key: 'codigo', label: 'Código', mono: true },
              { key: 'descricao', label: 'Descrição', render: (i: any) => <span style={{ fontWeight: i.nivel === 1 ? 700 : 400 }}>{nivelPad(i)}{i.descricao}</span> },
              { key: 'tipo', label: 'Tipo', render: (i: any) => <span className={`id-situ ${i.tipo === 'R' ? 'id-situ--ok' : 'id-situ--risco'}`}>{i.tipo === 'R' ? 'Receita' : 'Despesa'}</span> },
              { key: 'nivel', label: 'Nível', align: 'right' },
              { key: 'ativo', label: 'Status', sortValue: (i: any) => (i.ativo ? 1 : 0), render: (i: any) => <span className={`id-situ ${i.ativo ? 'id-situ--ok' : 'id-situ--neutra'}`}>{i.ativo ? 'Ativo' : 'Inativo'}</span> },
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
              <button data-atalho="fechar" onClick={() => setHelpOpen(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: G.muted, padding: 4 }}><Ico d={I.x} size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { color: G.green, title: 'Contas de Receita (R)', desc: 'Agrupe as entradas: vendas de exportação, serviços, etc. Use o código hierárquico (1.1, 1.2) para organizar grupos e subgrupos.' },
                { color: G.red, title: 'Contas de Despesa (D)', desc: 'Classifique gastos por natureza: frete, impostos, fornecedores, folha. Cada conta vinculada em Contas a Pagar aparece no DRE.' },
                { color: 'var(--id-teal-vivo)', title: 'Hierarquia (3 níveis)', desc: 'Grupo → Subgrupo → Conta. As filhas herdam o tipo da pai; o DRE agrupa os totais por nível.' },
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
