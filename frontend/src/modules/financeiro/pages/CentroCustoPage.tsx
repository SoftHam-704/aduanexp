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
  alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  volta: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};

interface Centro { id: number; codigo: string | null; descricao: string; ativo: boolean; em_uso: number }

const inputStyle: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${ID.inputBorda}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const btnSecondary: React.CSSProperties = pilSec;
const btnPrimary: React.CSSProperties = pilAcao;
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
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          {error && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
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
            <button data-atalho="fechar" type="button" onClick={onClose} style={btnSecondary}>Cancelar</button>
            <button data-atalho="salvar" type="submit" disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>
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

  function load(silencioso?: unknown) {
    if (silencioso !== true) setLoading(true);
    // `todos=1`: a tela de manutenção precisa dos inativos para reativar.
    api.get('/financeiro/centro-custo', { params: { todos: 1 } })
      .then((r) => r.data.success && setItems(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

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
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <FinHero img="centro-custo.webp" sobretitulo="Financeiro · Cadastro" titulo="Centro de Custo" sub="Para quem foi o gasto"
        desc="Por indústria, operação ou área — é por ele que se separa quanto custou cada frente."
        acoes={<>
          <button onClick={() => setAjuda(true)} title="Ajuda" className="id-btn id-btn--sec" style={{ width: 36, padding: 0, justifyContent: 'center' }}><Ico d={I.help} size={17} /></button>
          <button data-atalho="novo" onClick={() => setModal({ open: true, item: null })} className="id-btn id-btn--acao"><Ico d={I.plus} size={15} /> Novo Centro</button>
        </>} />

      <div style={{ padding: '14px 32px 20px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <FinKpis kpis={[
          { r: 'Centros ativos', v: String(ativos), a: 'aparecem nos lançamentos', cor: 'var(--id-ok)', sup: 'id-sup-marca' },
          { r: 'Em uso em contas', v: String(emUso), a: 'com conta a pagar ligada', cor: 'var(--id-aviso)', sup: '' },
          { r: 'Total cadastrado', v: String(items.length), a: 'ativos e inativos', sup: 'id-sup-meiotom' },
        ]} />

        <div className="id-cartao" style={{ padding: '12px 16px', flex: 'none' }}>
          <input data-atalho="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por código ou descrição…"
            style={{ ...inputStyle, marginTop: 0 }} />
        </div>

        <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={filtrados} loading={loading} rowKey={(c: any) => c.id} fill actionsWidth={96}
            emptyText="Nenhum centro de custo. Clique em “Novo Centro” para começar."
            columns={[
              { key: 'codigo', label: 'Código', width: 140, mono: true, render: (c: any) => c.codigo || '—' },
              { key: 'descricao', label: 'Descrição', render: (c: any) => <span style={{ color: G.text, fontWeight: 600, opacity: c.ativo ? 1 : .55 }}>{c.descricao}</span> },
              { key: 'em_uso', label: 'Contas', width: 100, align: 'right', sortValue: (c: any) => c.em_uso, render: (c: any) => c.em_uso > 0 ? <span style={{ color: G.text }}>{c.em_uso}</span> : <span style={{ color: G.muted }}>—</span> },
              { key: 'ativo', label: 'Status', width: 110, sortValue: (c: any) => (c.ativo ? 1 : 0), render: (c: any) => <span className={`id-situ ${c.ativo ? 'id-situ--ok' : 'id-situ--neutra'}`}>{c.ativo ? 'Ativo' : 'Inativo'}</span> },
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
              <button data-atalho="fechar" onClick={() => setAjuda(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: G.muted, padding: 4 }}><Ico d={I.x} size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { color: G.mustard, title: 'Centro de Custo responde "para quem"', desc: 'A indústria, a operação ou a área que consumiu o gasto — ÓPERA, CIMENTÃO, Administrativo. É por ele que se descobre quanto custou cada frente.' },
                { color: G.green, title: 'Plano de Contas responde "o quê"', desc: 'A natureza do gasto: frete, imposto, folha, energia. Um mesmo frete pode ser da ÓPERA num mês e do CIMENTÃO no outro — a natureza não muda, o centro sim.' },
                { color: 'var(--id-teal-vivo)', title: 'Use os dois no mesmo lançamento', desc: 'Em Contas a Pagar, escolha a conta do plano E o centro. Sem os dois, o relatório mostra o total mas não consegue separar por frente.' },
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
