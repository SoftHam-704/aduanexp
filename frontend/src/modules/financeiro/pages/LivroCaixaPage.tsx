import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', panelSolid: 'var(--ae-panel-solid, #06243c)',
  mustard: '#FFD200', green: '#3DD797', red: '#F2606B', navy: '#0B2E49', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
};
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  swap: '<path d="M7 10l-3 3 3 3"/><path d="M4 13h12"/><path d="M17 14l3-3-3-3"/><path d="M20 11H8"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const mesIni = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const hojeISO = () => new Date().toISOString().slice(0, 10);

const inp: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 500 };
const btnSec: React.CSSProperties = { padding: '8px 14px', border: `1px solid ${G.border}`, background: 'transparent', borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer' };
const btnPri: React.CSSProperties = { padding: '8px 16px', border: 'none', borderRadius: 8, fontSize: 13, color: '#04231b', cursor: 'pointer', fontWeight: 700, background: G.green };

type Conta = { id: number; conta_nome: string; conta_tipo: string; saldo_inicial: number; data_saldo_inicial: string; saldo_atual: number };
type Opt = { id: number; codigo?: string; descricao: string; tipo?: string };
const TIPOS = [{ v: 'caixa', l: 'Caixa' }, { v: 'banco', l: 'Banco' }, { v: 'pix', l: 'PIX' }];

function Modal({ title, onClose, children, width = 460 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 24, width, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{title}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ContaModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ conta_nome: '', conta_tipo: 'caixa', saldo_inicial: '0', data_saldo_inicial: hojeISO() });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!f.conta_nome.trim()) { setErr('Nome obrigatório.'); return; }
    setSv(true); setErr('');
    try { await api.post('/livro-caixa/contas', { ...f, saldo_inicial: Number(f.saldo_inicial) }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title="Nova Conta de Caixa" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <label style={lbl}>Nome *<input value={f.conta_nome} onChange={(e) => setF({ ...f, conta_nome: e.target.value })} style={inp} required /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={lbl}>Tipo<select value={f.conta_tipo} onChange={(e) => setF({ ...f, conta_tipo: e.target.value })} style={inp}>{TIPOS.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></label>
          <label style={lbl}>Saldo inicial<input type="number" step="0.01" value={f.saldo_inicial} onChange={(e) => setF({ ...f, saldo_inicial: e.target.value })} style={inp} /></label>
        </div>
        <label style={lbl}>Data do saldo inicial<input type="date" value={f.data_saldo_inicial} onChange={(e) => setF({ ...f, data_saldo_inicial: e.target.value })} style={inp} /></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button type="button" onClick={onClose} style={btnSec}>Cancelar</button><button type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </Modal>
  );
}

function LancModal({ contaId, planos, centros, onClose, onSaved }: { contaId: number; planos: Opt[]; centros: Opt[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ data: hojeISO(), historico: '', tipo: 'D', valor: '', documento: '', id_plano_contas: '', id_centro_custo: '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!f.historico.trim() || !f.valor) { setErr('Histórico e valor obrigatórios.'); return; }
    setSv(true); setErr('');
    try { await api.post('/livro-caixa/lancamentos', { conta_id: contaId, ...f, valor: Number(f.valor), id_plano_contas: f.id_plano_contas || null, id_centro_custo: f.id_centro_custo || null }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title="Novo Lançamento" onClose={onClose} width={520}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          <label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} style={inp} /></label>
          <label style={lbl}>Tipo<select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} style={inp}><option value="C">Entrada</option><option value="D">Saída</option></select></label>
          <label style={lbl}>Valor *<input type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} style={inp} required /></label>
        </div>
        <label style={lbl}>Histórico *<input value={f.historico} onChange={(e) => setF({ ...f, historico: e.target.value })} style={inp} required /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={lbl}>Documento<input value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} style={inp} /></label>
          <label style={lbl}>Centro de custo<select value={f.id_centro_custo} onChange={(e) => setF({ ...f, id_centro_custo: e.target.value })} style={inp}><option value="">—</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.descricao}</option>)}</select></label>
        </div>
        <label style={lbl}>Plano de contas<select value={f.id_plano_contas} onChange={(e) => setF({ ...f, id_plano_contas: e.target.value })} style={inp}><option value="">—</option>{planos.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.descricao}</option>)}</select></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button type="button" onClick={onClose} style={btnSec}>Cancelar</button><button type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </Modal>
  );
}

function TransfModal({ contas, onClose, onSaved }: { contas: Conta[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ conta_origem: '', conta_destino: '', valor: '', data: hojeISO(), historico: '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSv(true); setErr('');
    try { await api.post('/livro-caixa/transferencia', { ...f, conta_origem: Number(f.conta_origem), conta_destino: Number(f.conta_destino), valor: Number(f.valor) }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title="Transferência entre Contas" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <label style={lbl}>De<select value={f.conta_origem} onChange={(e) => setF({ ...f, conta_origem: e.target.value })} style={inp} required><option value="">—</option>{contas.map((c) => <option key={c.id} value={c.id}>{c.conta_nome}</option>)}</select></label>
        <label style={lbl}>Para<select value={f.conta_destino} onChange={(e) => setF({ ...f, conta_destino: e.target.value })} style={inp} required><option value="">—</option>{contas.map((c) => <option key={c.id} value={c.id}>{c.conta_nome}</option>)}</select></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={lbl}>Valor *<input type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} style={inp} required /></label>
          <label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} style={inp} /></label>
        </div>
        <label style={lbl}>Histórico<input value={f.historico} onChange={(e) => setF({ ...f, historico: e.target.value })} style={inp} placeholder="Transferência entre contas" /></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button type="button" onClick={onClose} style={btnSec}>Cancelar</button><button type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Transferir'}</button></div>
      </form>
    </Modal>
  );
}

export function LivroCaixaPage() {
  const [contas, setContas] = useState<Conta[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [de, setDe] = useState(mesIni()); const [ate, setAte] = useState(hojeISO());
  const [extrato, setExtrato] = useState<any>(null);
  const [planos, setPlanos] = useState<Opt[]>([]); const [centros, setCentros] = useState<Opt[]>([]);
  const [m, setM] = useState<'' | 'conta' | 'lanc' | 'transf'>('');

  function loadContas() { api.get('/livro-caixa/contas').then((r) => { setContas(r.data.data || []); if (sel == null && r.data.data?.[0]) setSel(r.data.data[0].id); }).catch(() => {}); }
  function loadExtrato() { if (sel == null) return; api.get('/livro-caixa/lancamentos', { params: { conta_id: sel, de, ate } }).then((r) => setExtrato(r.data.data)).catch(() => setExtrato(null)); }
  useEffect(() => { loadContas(); api.get('/financeiro/plano-contas').then((r) => setPlanos(r.data.data || [])).catch(() => {}); api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {}); /* eslint-disable-next-line */ }, []);
  useEffect(() => { loadExtrato(); /* eslint-disable-next-line */ }, [sel, de, ate]);

  async function delLanc(id: number, origem: string) {
    if (origem !== 'MA' && origem !== 'TR') { alert('Lançamento de baixa: estorne pela conta a pagar/receber.'); return; }
    if (!confirm('Excluir este lançamento?')) return;
    try { await api.delete(`/livro-caixa/lancamentos/${id}`); loadExtrato(); loadContas(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }
  const reload = () => { loadContas(); loadExtrato(); setM(''); };
  const contaSel = contas.find((c) => c.id === sel);
  const kpi = (label: string, val: number, color: string) => (
    <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, padding: '12px 16px', flex: 1, minWidth: 150 }}>
      <div style={{ fontSize: 11, color: G.muted }}>{label}</div><div style={{ fontSize: 18, fontWeight: 700, color }}>{fmtBRL(val)}</div>
    </div>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '26px 32px 48px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ margin: '0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.wallet} size={22} color={G.mustard} />
            <div><h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Livro Caixa</h1><p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Contas, lançamentos e transferências</p></div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setM('transf')} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.2)', display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.swap} size={15} color="#fff" /> Transferência</button>
            <button onClick={() => setM('conta')} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova Conta</button>
          </div>
        </div>
      </div>

      {/* contas */}
      <div style={{ margin: '-26px 0 0', padding: '0 32px', position: 'relative', zIndex: 1, flex: 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
          {contas.map((c) => (
            <button key={c.id} onClick={() => setSel(c.id)} style={{ textAlign: 'left', cursor: 'pointer', background: G.card, border: `1px solid ${sel === c.id ? G.green : G.border}`, borderLeft: `4px solid ${sel === c.id ? G.green : G.border}`, borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 12, color: G.muted, textTransform: 'capitalize' }}>{c.conta_tipo}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>{c.conta_nome}</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: c.saldo_atual >= 0 ? G.green : G.red, marginTop: 4 }}>{fmtBRL(c.saldo_atual)}</div>
            </button>
          ))}
          {contas.length === 0 && <div style={{ color: G.muted, fontSize: 13, padding: 12 }}>Nenhuma conta. Crie a primeira em "Nova Conta".</div>}
        </div>
      </div>

      {/* extrato */}
      {contaSel && (
        <div style={{ padding: '20px 32px 24px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14, flex: 'none' }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: G.text }}>{contaSel.conta_nome}</span>
            <span style={lbl}>de</span><input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={{ ...inp, marginTop: 0, width: 'auto' }} />
            <span style={lbl}>até</span><input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={{ ...inp, marginTop: 0, width: 'auto' }} />
            <button onClick={() => setM('lanc')} style={{ ...btnPri, marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.plus} size={14} color="#04231b" /> Novo Lançamento</button>
          </div>

          {extrato && (
            <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap', flex: 'none' }}>
              {kpi('Saldo anterior', extrato.saldo_anterior, G.text)}
              {kpi('Entradas', extrato.total_entradas, G.green)}
              {kpi('Saídas', extrato.total_saidas, G.red)}
              {kpi('Saldo final', extrato.saldo_final, extrato.saldo_final >= 0 ? G.green : G.red)}
            </div>
          )}

          <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <DataGrid
              rows={extrato?.lancamentos || []} rowKey={(l: any) => l.id} fill actionsWidth={56} emptyText="Sem lançamentos no período."
              columns={[
                { key: 'data', label: 'Data', render: (l: any) => dBR(l.data) },
                { key: 'historico', label: 'Histórico', render: (l: any) => <>{l.historico}{l.origem !== 'MA' && <span style={{ fontSize: 9.5, marginLeft: 6, padding: '1px 5px', borderRadius: 4, background: G.accentSoft, color: G.muted }}>{l.origem}</span>}</> },
                { key: 'documento', label: 'Doc', mono: true, render: (l: any) => l.documento || '—' },
                { key: 'entrada', label: 'Entrada', align: 'right', sortable: false, render: (l: any) => <span style={{ color: G.green }}>{l.tipo === 'C' ? fmtBRL(l.valor) : ''}</span> },
                { key: 'saida', label: 'Saída', align: 'right', sortable: false, render: (l: any) => <span style={{ color: G.red }}>{l.tipo === 'D' ? fmtBRL(l.valor) : ''}</span> },
                { key: 'saldo', label: 'Saldo', align: 'right', sortable: false, render: (l: any) => <span style={{ color: G.text, fontWeight: 600 }}>{fmtBRL(l.saldo)}</span> },
              ]}
              actions={(l: any) => <button onClick={() => delLanc(l.id, l.origem)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted, padding: 3 }} title="Excluir"><Ico d={I.trash} size={13} /></button>}
            />
          </div>
        </div>
      )}

      {m === 'conta' && <ContaModal onClose={() => setM('')} onSaved={reload} />}
      {m === 'lanc' && sel != null && <LancModal contaId={sel} planos={planos} centros={centros} onClose={() => setM('')} onSaved={reload} />}
      {m === 'transf' && <TransfModal contas={contas} onClose={() => setM('')} onSaved={reload} />}
    </div>
  );
}
