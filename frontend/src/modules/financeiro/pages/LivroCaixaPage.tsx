import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FinHero, FinKpis, ID, tintaDe, pilAcao, pilSec } from '../components/FinVisual';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 01/12/2026 — identidade da DU-E (`.id-raiz`): tokens no lugar das cores fixas; mostarda sai.
const G = {
  card: ID.card, border: ID.border, text: ID.text, muted: ID.muted,
  input: ID.input, panelSolid: ID.panelSolid,
  mustard: ID.aviso, green: ID.ok, red: ID.risco, navy: ID.petroleo, accentSoft: 'var(--ae-accent-soft)',
};
// stroke via style: atributo SVG não resolve var(--id-*)
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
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

const inp: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${ID.inputBorda}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 500 };
const btnSec: React.CSSProperties = pilSec;
const btnPri: React.CSSProperties = pilAcao;

type Conta = { id: number; conta_nome: string; conta_tipo: string; saldo_inicial: number; data_saldo_inicial: string; saldo_atual: number };
type Opt = { id: number; codigo?: string; descricao: string; tipo?: string };
const TIPOS = [{ v: 'caixa', l: 'Caixa' }, { v: 'banco', l: 'Banco' }, { v: 'pix', l: 'PIX' }];

function Modal({ title, onClose, children, width = 460 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 24, width, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{title}</h3>
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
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
        {err && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <label style={lbl}>Nome *<input value={f.conta_nome} onChange={(e) => setF({ ...f, conta_nome: e.target.value })} style={inp} required /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={lbl}>Tipo<select value={f.conta_tipo} onChange={(e) => setF({ ...f, conta_tipo: e.target.value })} style={inp}>{TIPOS.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select></label>
          <label style={lbl}>Saldo inicial<input type="number" step="0.01" value={f.saldo_inicial} onChange={(e) => setF({ ...f, saldo_inicial: e.target.value })} style={inp} /></label>
        </div>
        <label style={lbl}>Data do saldo inicial<input type="date" value={f.data_saldo_inicial} onChange={(e) => setF({ ...f, data_saldo_inicial: e.target.value })} style={inp} /></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button data-atalho="salvar" type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Salvar'}</button></div>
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
        {err && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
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
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button data-atalho="salvar" type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Salvar'}</button></div>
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
        {err && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <label style={lbl}>De<select value={f.conta_origem} onChange={(e) => setF({ ...f, conta_origem: e.target.value })} style={inp} required><option value="">—</option>{contas.map((c) => <option key={c.id} value={c.id}>{c.conta_nome}</option>)}</select></label>
        <label style={lbl}>Para<select value={f.conta_destino} onChange={(e) => setF({ ...f, conta_destino: e.target.value })} style={inp} required><option value="">—</option>{contas.map((c) => <option key={c.id} value={c.id}>{c.conta_nome}</option>)}</select></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={lbl}>Valor *<input type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} style={inp} required /></label>
          <label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} style={inp} /></label>
        </div>
        <label style={lbl}>Histórico<input value={f.historico} onChange={(e) => setF({ ...f, historico: e.target.value })} style={inp} placeholder="Transferência entre contas" /></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Transferir'}</button></div>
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
  function loadExtrato(silencioso?: unknown) { if (sel == null) return; api.get('/livro-caixa/lancamentos', { params: { conta_id: sel, de, ate } }).then((r) => setExtrato(r.data.data)).catch(() => { if (silencioso !== true) setExtrato(null); }); }
  function loadRefs() { api.get('/financeiro/plano-contas').then((r) => setPlanos(r.data.data || [])).catch(() => {}); api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {}); }
  useRecarregarAoVoltar(() => { loadContas(); loadExtrato(true); loadRefs(); });
  useEffect(() => { loadContas(); loadRefs(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { loadExtrato(); /* eslint-disable-next-line */ }, [sel, de, ate]);

  async function delLanc(id: number, origem: string) {
    if (origem !== 'MA' && origem !== 'TR') { alert('Lançamento de baixa: estorne pela conta a pagar/receber.'); return; }
    if (!confirm('Excluir este lançamento?')) return;
    try { await api.delete(`/livro-caixa/lancamentos/${id}`); loadExtrato(); loadContas(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }
  const reload = () => { loadContas(); loadExtrato(); setM(''); };
  const contaSel = contas.find((c) => c.id === sel);

  return (
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <FinHero img="livro-caixa.webp" sobretitulo="Financeiro · Caixa e bancos" titulo="Livro Caixa" sub="Conta corrente"
        desc="Contas, lançamentos e transferências — o saldo de cada conta, dia a dia."
        acoes={<>
          <button onClick={() => setM('transf')} className="id-btn id-btn--sec"><Ico d={I.swap} size={15} /> Transferência</button>
          <button data-atalho="novo2" onClick={() => setM('conta')} className="id-btn id-btn--acao"><Ico d={I.plus} size={15} /> Nova Conta</button>
        </>}>
        {/* Contas em pílulas (como os filtros da DU-E): a marcada abre o extrato. Saldo negativo = ponto vermelho. */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Conta">
          {contas.map((c) => (
            <button key={c.id} className="id-pil" aria-pressed={sel === c.id} onClick={() => setSel(c.id)} title={c.conta_tipo}>
              <span className="id-ponto" style={{ color: c.saldo_atual >= 0 ? 'var(--id-ok)' : 'var(--id-risco)' }} />
              {c.conta_nome} <span className="id-n">{fmtBRL(c.saldo_atual)}</span>
            </button>
          ))}
          {contas.length === 0 && <span style={{ fontSize: 13, color: 'var(--id-texto-2)' }}>Nenhuma conta. Crie a primeira em “Nova Conta”.</span>}
        </div>
      </FinHero>

      {/* extrato */}
      {contaSel && (
        <div style={{ padding: '14px 32px 20px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="id-cartao" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 16px', flex: 'none' }}>
            <span className="id-titulo" style={{ fontSize: 17, fontWeight: 700, color: G.text }}>{contaSel.conta_nome}</span>
            <span className={`id-situ id-situ--neutra`} style={{ textTransform: 'capitalize' }}>{contaSel.conta_tipo}</span>
            <span style={lbl}>de</span><input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={{ ...inp, marginTop: 0, width: 'auto' }} />
            <span style={lbl}>até</span><input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={{ ...inp, marginTop: 0, width: 'auto' }} />
            <button data-atalho="novo" onClick={() => setM('lanc')} className="id-btn id-btn--acao" style={{ marginLeft: 'auto' }}><Ico d={I.plus} size={14} /> Novo Lançamento</button>
          </div>

          {extrato && (
            <FinKpis kpis={[
              { r: 'Saldo anterior', v: fmtBRL(extrato.saldo_anterior), a: 'antes do período', sup: '' },
              { r: 'Entradas', v: fmtBRL(extrato.total_entradas), a: 'no período', cor: 'var(--id-ok)', sup: 'id-sup-marca' },
              { r: 'Saídas', v: fmtBRL(extrato.total_saidas), a: 'no período', cor: 'var(--id-risco)', sup: '' },
              { r: 'Saldo final', v: fmtBRL(extrato.saldo_final), a: extrato.saldo_final >= 0 ? 'fim do período' : 'saldo negativo — confira',
                cor: extrato.saldo_final >= 0 ? 'var(--id-ok)' : 'var(--id-risco)', sup: extrato.saldo_final >= 0 ? 'id-sup-meiotom' : 'id-sup-papel' },
            ]} />
          )}

          <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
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
