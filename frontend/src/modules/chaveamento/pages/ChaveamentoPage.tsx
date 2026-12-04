import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FotoHero } from '@/shared/components/FotoHero';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// CHAVEAMENTO DE NOTAS — prova de fim específico para a SEFAZ.
// Reconstrução da tela do legado (shExport → Movimentação → Chaveamento Notas), com duas
// diferenças deliberadas, ambas pedidas pelo dono ao rever o legado em 01/08/2026:
//   • a seleção FILTRA (novo = só notas nunca chaveadas; editando = só as do lote);
//   • uma nota não entra em dois lotes (UNIQUE no banco) — no legado nada impedia.

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 8.8-8.8"/><path d="m17 6 3 3"/><path d="m14.5 8.5 3 3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  sum: '<path d="M18 7V4H6l6 8-6 8h12v-3"/>',
  down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const qtd4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
const Sec = ({ t }: { t: string }) => <div style={{ gridColumn: '1/-1', fontSize: 10.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.08em', color: G.accent, borderBottom: `1px solid ${G.border}`, paddingBottom: 5, marginTop: 6 }}>{t}</div>;

// Download autenticado. `window.open` numa rota da API abre aba nova SEM o cabeçalho
// Authorization (o JWT vive no axios, não no navegador) — a resposta era
// {"error":"UNAUTHORIZED","message":"Token não fornecido"}. Busca como blob pelo axios,
// que injeta o token, e dispara um <a download> para o arquivo chegar com nome próprio
// em vez de abrir numa aba. Mesmo padrão já usado no PDF/XML da NF-e.
async function baixarXlsx(id: string, numero: number): Promise<void> {
  try {
    const r = await api.get(`/chaveamento/${id}/xlsx`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data as Blob);
    const a = document.createElement('a');
    a.href = url; a.download = `CHAVEAMENTO-${numero}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    alert('Não foi possível baixar a planilha.');
  }
}

export function ChaveamentoPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);

  function load(silencioso?: unknown) { const quieto = silencioso === true; if (!quieto) setLoading(true); api.get('/chaveamento').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false)); }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  async function novo() {
    const prox = await api.get('/chaveamento/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setEditing({ numero: prox, _proc_ids: [] });
  }
  async function abrir(id: string) {
    const c = await api.get(`/chaveamento/${id}`).then((r) => r.data.data).catch(() => null);
    if (c) setEditing({ ...c, _proc_ids: c.processo_ids || [] });
  }
  async function excluir(id: string, numero: number) {
    if (!confirm(`Excluir o chaveamento ${numero}? As notas voltam a ficar disponíveis.`)) return;
    try { await api.delete(`/chaveamento/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }
  const baixar = (id: string, numero: number) => baixarXlsx(id, numero);

  if (editing) return <ChaveamentoForm editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 26/11/2026 — cabeçalho no padrão RepOne v2 (foto da rotina + degradê), fixo no topo; só o grid rola. */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="chaveamento.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Exportação · Fim específico
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Chaveamento de Notas</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Prova de fim específico · amarra item da NF-e de exportação ao item da nota de compra</p>
          </div>
          <button data-atalho="novo" onClick={novo} style={{ ...btnPri, flex: 'none', height: 40, background: G.mustard, color: '#1E2D3D', boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Novo Chaveamento</button>
        </div>
      </div>
      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(c: any) => c.id} fill actionsWidth={140}
            emptyText="Nenhum chaveamento. Clique em “Novo Chaveamento” para agrupar notas."
            columns={[
              { key: 'numero', label: 'Nº', width: 80, mono: true, align: 'right', sortValue: (c: any) => Number(c.numero), render: (c: any) => <span style={{ fontWeight: 700, color: G.text }}>{c.numero}</span> },
              { key: 'criado', label: 'Criado em', width: 120, sortValue: (c: any) => c.criado_iso },
              { key: 'processos', label: 'Notas', width: 80, align: 'right' },
              { key: 'notas', label: 'Números das notas', render: (c: any) => <span style={{ fontFamily: mono, fontSize: 11.5, color: G.muted }}>{c.notas || '—'}</span> },
            ]}
            actions={(c: any) => (
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                <button title="Baixar planilha" onClick={() => baixar(c.id, c.numero)} style={{ ...btnSec, padding: '5px 8px' }}><Ico d={I.down} size={14} /></button>
                <button title="Abrir" onClick={() => abrir(c.id)} style={{ ...btnSec, padding: '5px 8px' }}><Ico d={I.sum} size={14} /></button>
                <button title="Excluir" onClick={() => excluir(c.id, c.numero)} style={{ ...btnSec, padding: '5px 8px', color: G.red }}><Ico d={I.trash} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>
    </div>
  );
}

function ChaveamentoForm({ editing, onClose, onSaved }: { editing: any; onClose: () => void; onSaved: () => void }) {
  const [numero, setNumero] = useState<any>(editing.numero ?? '');
  const [obs, setObs] = useState<string>(editing.observacao || '');
  const [procs, setProcs] = useState<any[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set(editing._proc_ids || []));
  const [linhas, setLinhas] = useState<any[]>(editing.linhas || []);
  const [notas, setNotas] = useState<string>(editing.notas || '');
  const [saving, setSaving] = useState(false); const [err, setErr] = useState('');
  const isNew = !editing.id;

  useEffect(() => {
    api.get(`/chaveamento/processos-disponiveis${editing.id ? `?chaveamento_id=${editing.id}` : ''}`)
      .then((r) => setProcs(r.data.data || [])).catch(() => setProcs([]));
  }, [editing.id]);

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const totalSel = procs.filter((p) => sel.has(p.id)).reduce((a, p) => a + Number(p.total_nota || 0), 0);

  async function processar() {
    if (sel.size === 0) { setErr('Selecione as notas primeiro.'); return; }
    setErr('');
    const d = await api.post('/chaveamento/linhas', { processo_ids: [...sel] })
      .then((r) => r.data.data)
      .catch((e: any) => { setErr(e?.response?.data?.message || 'Falha ao processar.'); return null; });
    if (!d) return;
    setLinhas(d.linhas || []); setNotas(d.notas || '');
    if (!d.linhas?.length) setErr('Nenhum item chaveado nas notas selecionadas — confira o vínculo com as notas de entrada.');
  }

  async function salvar() {
    if (sel.size === 0) { setErr('Selecione ao menos uma nota.'); return; }
    setSaving(true); setErr('');
    try {
      await api.post('/chaveamento', { numero: Number(numero) || undefined, processo_ids: [...sel], observacao: obs || null });
      onSaved();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); } finally { setSaving(false); }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, padding: '16px 32px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Ico d={I.key} size={20} color={G.mustard} />
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>{isNew ? 'Novo Chaveamento' : `Chaveamento ${editing.numero}`}</h2>
            <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,.5)' }}>{sel.size} nota(s) · {linhas.length} linha(s) · {fmtBRL(totalSel)}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.x} size={14} /> Cancelar</button>
          {!isNew && <button onClick={() => baixarXlsx(editing.id, editing.numero)} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D' }}><Ico d={I.down} size={14} color="#1E2D3D" /> Baixar planilha</button>}
          {isNew && <button data-atalho="salvar" onClick={salvar} disabled={saving} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: saving ? .6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>}
        </div>
      </div>

      {err && <div style={{ background: 'rgba(242,96,107,.12)', borderBottom: `1px solid ${G.border}`, color: G.red, padding: '9px 32px', fontSize: 12.5 }}>⚠ {err}</div>}

      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 420px' }}>
        <div style={{ overflow: 'auto', padding: '18px 32px 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 14, maxWidth: 900 }}>
            <Sec t="Identificação" />
            <div><span style={lbl}>Número</span>
              <input value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} disabled={!isNew}
                style={{ ...inp, fontFamily: mono, textAlign: 'right', opacity: isNew ? 1 : .6 }} /></div>
            <div><span style={lbl}>Notas</span>
              <input value={notas} readOnly style={{ ...inp, fontFamily: mono, fontSize: 11.5, color: G.muted }} placeholder="clique em Processar" /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Observação</span>
              <input value={obs} onChange={(e) => setObs(e.target.value)} disabled={!isNew} style={{ ...inp, opacity: isNew ? 1 : .6 }} /></div>
            <Sec t="Chaveamento · item da exportação × item da nota de compra" />
          </div>

          <div style={{ marginTop: 12, border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5, fontFamily: mono, minWidth: 860 }}>
                <thead>
                  <tr style={{ background: G.panelSolid, color: G.muted }}>
                    {['NFE', 'NFE_CHAVE', 'SEQSAI', 'NOTA DE COMPRA', 'SEQENTR', 'QTD. TRIB.'].map((h) => (
                      <th key={h} style={{ textAlign: h === 'QTD. TRIB.' ? 'right' : 'left', padding: '7px 9px', borderBottom: `1px solid ${G.border}`, fontWeight: 600, whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {linhas.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 26, textAlign: 'center', color: G.muted, fontFamily: 'inherit' }}>
                      Selecione as notas à direita e clique em <strong>Processar</strong>.
                    </td></tr>
                  )}
                  {linhas.map((l: any, i: number) => (
                    <tr key={i} style={{ background: i % 2 ? 'transparent' : 'rgba(255,255,255,.02)' }}>
                      <td style={{ padding: '6px 9px', color: G.text }}>{l.nfe}</td>
                      <td style={{ padding: '6px 9px', color: G.muted }}>{l.nfe_chave}</td>
                      <td style={{ padding: '6px 9px', color: G.text }}>{l.seqsai}</td>
                      <td style={{ padding: '6px 9px', color: G.muted }}>{l.nota_compra}</td>
                      <td style={{ padding: '6px 9px', color: G.text }}>{l.seqentr}</td>
                      {/* A unidade acompanha o número só NA TELA — o .xlsx entregue à SEFAZ mantém
                          as 6 colunas do legado. Serve para o operador enxergar que a quantidade
                          está em uTrib (KG) e não na comercial (UN), que era o defeito de 05/08. */}
                      <td style={{ padding: '6px 9px', textAlign: 'right', color: G.text, whiteSpace: 'nowrap' }}>
                        {qtd4(l.qtd_trib)}{l.und_trib ? <span style={{ color: G.muted, marginLeft: 4 }}>{l.und_trib}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div style={{ borderLeft: `1px solid ${G.border}`, background: G.card, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: '14px 16px 8px', flex: 'none' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: G.text }}>NF-es autorizadas · selecione as notas</div>
            <div style={{ fontSize: 11, color: G.muted }}>{isNew ? 'Só notas que ainda não foram chaveadas.' : 'Notas deste chaveamento.'}</div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 10px 10px' }}>
            {procs.length === 0 && (
              <div style={{ padding: 20, fontSize: 12, color: G.muted, textAlign: 'center' }}>
                {isNew ? 'Nenhuma NF-e autorizada disponível — todas já foram chaveadas.' : 'Sem notas.'}
              </div>
            )}
            {procs.map((p) => (
              <label key={p.id} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', padding: '8px 8px', borderRadius: 8, cursor: isNew ? 'pointer' : 'default', background: sel.has(p.id) ? G.accentSoft : 'transparent', border: `1px solid ${sel.has(p.id) ? G.accentEdge : 'transparent'}`, marginBottom: 4 }}>
                <input type="checkbox" checked={sel.has(p.id)} disabled={!isNew} onChange={() => isNew && toggle(p.id)} style={{ marginTop: 2 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, color: G.text }}><strong>NF-e {p.numero}</strong> · <span style={{ color: G.muted }}>{p.data}</span></div>
                  <div style={{ fontSize: 10.5, fontFamily: mono, color: G.muted, wordBreak: 'break-all' }}>{p.chave_acesso}</div>
                  <div style={{ fontSize: 11, color: G.muted }}>{p.cliente_nome}</div>
                </div>
                <div style={{ fontSize: 12, color: G.text, whiteSpace: 'nowrap' }}>{fmtBRL(p.total_nota)}</div>
              </label>
            ))}
          </div>
          {isNew && (
            <div style={{ flex: 'none', padding: 12, borderTop: `1px solid ${G.border}` }}>
              <button onClick={processar} style={{ ...btnSec, width: '100%', justifyContent: 'center', color: G.accent, borderColor: G.accentEdge }}>
                <Ico d={I.sum} size={14} color={G.accent} /> Processar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
