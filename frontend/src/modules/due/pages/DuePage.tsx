import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DueDetail, Badge, statusMeta } from '../components/DueWizard';
import { DataGrid } from '@/shared/components/DataGrid';

// DU-E (Declaração Única de Exportação — Siscomex Portal Único). Fase F do blueprint
// (docs/DUE_BLUEPRINT.md §6). Espelha o visual/padrão de frontend/src/modules/mic e crt:
// mesmos tokens G/lbl/inp/btn*, estado lista×detalhe (editing/selectedId null=lista),
// modais e subcomponentes SEMPRE no escopo do módulo (nunca definidos dentro do render).

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B', orange: '#FF9F45',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  back: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M20.49 15a9 9 0 0 1-14.85 3.36L1 14"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const fmtDate = (v: any) => { if (!v) return '—'; const d = new Date(v); return isNaN(d.getTime()) ? String(v) : d.toLocaleString('pt-BR'); };
const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
const Sec = ({ t }: { t: string }) => <div style={{ gridColumn: '1/-1', fontSize: 10.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.08em', color: G.accent, borderBottom: `1px solid ${G.border}`, paddingBottom: 5, marginTop: 6 }}>{t}</div>;

// Input numérico com máscara pt-BR (acumula dígitos da direita; valor = number) — mesmo padrão do MIC/CRT.
function NumMask({ value, onChange, dec = 2, disabled }: { value: any; onChange: (n: number | '') => void; dec?: number; disabled?: boolean }) {
  const fmt = (n: any) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return (
    <input value={fmt(value)} inputMode="numeric" disabled={disabled}
      onChange={(e) => { const dig = e.target.value.replace(/\D/g, ''); onChange(dig === '' ? '' : Number(dig) / Math.pow(10, dec)); }}
      style={{ ...inp, fontFamily: mono, textAlign: 'right', opacity: disabled ? .7 : 1 }} />
  );
}


// Traz de volta o número da DU-E que o despachante (ou o exportador) registrou FORA do sistema.
// Só vai para o Hub e o MIC se for de PRODUÇÃO — o checkbox é explícito e desligado por padrão,
// mesma proteção do registro direto (número de treinamento não vale e faria o painel mentir).
function InformarRegistroModal({ alvo, onClose, onSaved }: { alvo: { id: string; processo: string }; onClose: () => void; onSaved: () => void }) {
  const [numero, setNumero] = useState('');
  const [data, setData] = useState('');
  const [producao, setProducao] = useState(false);
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function salvar() {
    setSv(true); setErr('');
    try { await api.post(`/due/${alvo.id}/informar-registro`, { numero, data_registro: data || undefined, producao }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro ao salvar.'); } finally { setSv(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 12, width: 480, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Informar DU-E registrada — {alvo.processo}</div>
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,.55)', marginTop: 4 }}>Use quando o despachante (ou você) registrou a DU-E direto no Portal Único. O número volta para o sistema.</div>
        </div>
        {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>⚠ {err}</div>}
        <label style={lbl}>Número da DU-E<input value={numero} onChange={(e) => setNumero(e.target.value.toUpperCase())} placeholder="26BR0014042272" maxLength={20} style={{ ...inp, fontFamily: mono }} autoFocus /></label>
        <label style={lbl}>Data do registro (opcional)<input type="date" value={data} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setData(e.target.value)} style={inp} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, color: G.text, cursor: 'pointer' }}>
          <input type="checkbox" checked={producao} onChange={(e) => setProducao(e.target.checked)} style={{ marginTop: 3 }} />
          <span>Registrada no Portal de <b>PRODUÇÃO</b> (não é treinamento/validação). Só assim o número vai para o Hub, o checklist e o campo 36 do MIC.</span>
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button onClick={onClose} style={btnSec}>Cancelar</button>
          <button onClick={salvar} disabled={sv || !numero.trim()} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: sv || !numero.trim() ? .5 : 1 }}>{sv ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}

export function DuePage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null); // null = lista
  const [showNovo, setShowNovo] = useState(false);
  const [informando, setInformando] = useState<{ id: string; processo: string } | null>(null);

  function load() { setLoading(true); api.get('/due').then((r) => setRows(r.data.data || [])).catch(() => setRows([])).finally(() => setLoading(false)); }
  useEffect(() => { load(); }, []);

  // Pacote de dados (planilha CSV na ordem das telas do Portal) p/ quem registra a DU-E.
  // Não transmite nada ao Siscomex.
  async function baixarPacote(id: string, nome: string) {
    try {
      const r = await api.get(`/due/${id}/pacote`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data as Blob);
      const a = document.createElement('a');
      a.href = url; a.download = `DUE_${nome}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao gerar o pacote.'); }
  }

  async function excluir(id: string, numero: string | null, processo: string) {
    if (!confirm(`Excluir a DU-E ${processo}${numero ? ` (nº ${numero})` : ' (rascunho)'}?`)) return;
    try { await api.delete(`/due/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao excluir.'); }
  }

  if (selectedId) return <DueDetail id={selectedId} onClose={() => { setSelectedId(null); load(); }} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '24px 32px 20px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)` }} />
        <div style={{ maxWidth: 1480, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.doc} size={22} color={G.mustard} />
            <div><h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Declaração Única de Exportação (DU-E)</h1>
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Registro direto no Portal Único Siscomex · 1 DU-E por CRT = N NF-e de exportação</p></div>
          </div>
          <button onClick={() => setShowNovo(true)} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D' }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova DU-E</button>
        </div>
      </div>
      <div style={{ maxWidth: 1480, margin: '16px auto 0', padding: '0 32px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(d: any) => d.id} fill onRowClick={(d: any) => setSelectedId(d.id)}
            emptyText="Nenhuma DU-E. Clique em “Nova DU-E” para criar um rascunho a partir de um CRT com NF-e 7501 autorizadas."
            columns={[
              { key: 'crt_numero', label: 'CRT', width: 130, mono: true, render: (d: any) => <span style={{ fontWeight: 700, color: G.text }}>{d.crt_numero || '—'}</span> },
              { key: 'qtd_nfes', label: 'NF-e', width: 70, mono: true, render: (d: any) => d.qtd_nfes },
              { key: 'processo', label: 'Processo(s)', width: 150, mono: true, render: (d: any) => d.processo || '—' },
              { key: 'cliente_nome', label: 'Cliente', render: (d: any) => d.cliente_nome || '—' },
              { key: 'numero', label: 'Nº DU-E', width: 150, mono: true, render: (d: any) => d.numero || '—' },
              { key: 'ruc', label: 'RUC', width: 190, mono: true, render: (d: any) => d.ruc || '—' },
              { key: 'ambiente', label: 'Ambiente', width: 100, render: (d: any) => d.ambiente === 'producao' ? 'Produção' : 'Validação' },
              { key: 'status', label: 'Status', width: 190, sortValue: (d: any) => d.status, render: (d: any) => <Badge status={d.status} /> },
              { key: 'data_registro', label: 'Data registro', width: 130, sortValue: (d: any) => d.criado_em_iso, render: (d: any) => d.data_registro || '—' },
            ]}
            actionsWidth={120}
            actions={(d: any) => (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                {!d.numero && ['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status) && (
                  <button onClick={(e) => { e.stopPropagation(); setInformando({ id: d.id, processo: d.crt_numero ? `CRT ${d.crt_numero}` : `processo ${d.processo}` }); }} title="Informar DU-E registrada (pelo despachante ou direto no Portal)" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.green, padding: 4 }}><Ico d={I.check} size={14} /></button>
                )}
                <button onClick={(e) => { e.stopPropagation(); baixarPacote(d.id, d.crt_numero ? `CRT_${d.crt_numero}` : `processo_${d.processo}`); }} title="Baixar pacote de dados (planilha para quem registra a DU-E)" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.mustard, padding: 4 }}><Ico d={I.download} size={14} /></button>
                <button onClick={(e) => { e.stopPropagation(); excluir(d.id, d.numero, d.crt_numero ? `do CRT ${d.crt_numero}` : `do processo ${d.processo}`); }} title="Excluir" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.red, padding: 4 }}><Ico d={I.trash} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>
      {/* onCreated → abre o rascunho (criação unitária). onLote → volta para a LISTA: depois de
          criar vários, o próximo passo é percorrer, não editar um deles. */}
      {informando && <InformarRegistroModal alvo={informando} onClose={() => setInformando(null)} onSaved={() => { setInformando(null); load(); }} />}
      {showNovo && <NovaDueModal onClose={() => setShowNovo(false)}
        onCreated={(id) => { setShowNovo(false); load(); setSelectedId(id); }}
        onLote={() => { setShowNovo(false); load(); }} />}
    </div>
  );
}

// ── Modal "Nova DU-E" — CRTs elegíveis (NF-e 7501 autorizadas sem DU-E viva, agrupadas por CRT) ──
// 1 DU-E = N NF-e do CRT (todas as elegíveis). NF-e sem CRT (ex.: fluvial) aparecem uma a uma.
const fmtValor = (v: any, moeda?: string | null) => {
  const n = Number(v) || 0;
  const m = String(moeda || '').trim().toUpperCase();
  try { return /^[A-Z]{3}$/.test(m) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: m }).format(n) : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  catch { return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
};

function NovaDueModal({ onClose, onCreated, onLote }: { onClose: () => void; onCreated: (id: string) => void; onLote: () => void }) {
  const [grupos, setGrupos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  // Seleção múltipla (06/08/2026): marcar vários CRTs e criar de uma vez (uma DU-E por CRT).
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [lote, setLote] = useState<{ feitos: number; total: number; erros: string[] } | null>(null);

  useEffect(() => { api.get('/due/crts-elegiveis').then((r) => setGrupos(r.data.data || [])).catch(() => setGrupos([])).finally(() => setLoading(false)); }, []);

  const livres = grupos.filter((g) => g.qtd_nfes > 0 && g.compativel);
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const marcarTodos = () => setSel((s) => (s.size === livres.length ? new Set() : new Set(livres.map((g) => g.key))));
  // Corpo do POST: CRT → todas as NF-e elegíveis dele; nota sem CRT → só ela.
  const corpo = (g: any) => (g.crt_id ? { crt_id: g.crt_id } : { nfe_saida_ids: g.nfes.map((n: any) => n.nfe_saida_id) });
  const rotulo = (g: any) => (g.crt_numero ? `CRT ${g.crt_numero}` : `NF-e ${g.nfes[0]?.nfe_numero ?? ''}`);

  // Cria em SÉRIE, não em paralelo: cada POST reserva as NF-e (índices únicos de due_nfes são a rede de
  // segurança). Em série o erro de um CRT não derruba os outros — cada falha é reportada com o CRT.
  async function criarLote() {
    const alvos = livres.filter((g) => sel.has(g.key));
    if (!alvos.length) return;
    setErr(''); setLote({ feitos: 0, total: alvos.length, erros: [] });
    const erros: string[] = [];
    const avisos: string[] = [];   // avisos do servidor (importadores diferentes, NF-e que ficou fora...) — NÃO descartar
    for (let i = 0; i < alvos.length; i++) {
      try { const r = await api.post('/due', corpo(alvos[i])); for (const a of (r.data?.avisos || [])) avisos.push(`${rotulo(alvos[i])}: ${a}`); }
      catch (e: any) { erros.push(`${rotulo(alvos[i])}: ${e?.response?.data?.message || 'falha'}`); }
      setLote({ feitos: i + 1, total: alvos.length, erros: [...erros] });
    }
    if (erros.length || avisos.length) setErr([...erros, ...avisos].join(' · '));
    // Volta para a LISTA (não abre um rascunho específico): em lote, o próximo passo é percorrer os rascunhos.
    setTimeout(() => onLote(), erros.length ? 1200 : avisos.length ? 6000 : 350);
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 12, width: 760, maxWidth: '100%', maxHeight: '82vh', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 'none' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>Nova DU-E — escolha o CRT</div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,.5)' }}>Uma DU-E leva todas as NF-e 7501 autorizadas do CRT. Quem já tem DU-E aparece marcado — clique para abrir.</div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#fff', padding: 4 }}><Ico d={I.x} size={17} /></button>
        </div>
        {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 20px', fontSize: 12.5, flex: 'none' }}>⚠ {err}</div>}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {loading && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 12.5 }}>Carregando…</div>}
          {!loading && grupos.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 12.5 }}>Nenhuma NF-e elegível — emita a NF-e 7501 de exportação primeiro.</div>}
          {grupos.map((g) => {
            // CRT que já tem DU-E viva não some da lista: aparece marcado e ABRE a que existe
            // (UAT 05/08/2026 — filtro invisível é pior que filtro ausente).
            const viva = g.dues_vivas?.[0];
            const soViva = g.qtd_nfes === 0 && !!viva;
            const bloqueado = g.qtd_nfes > 0 && !g.compativel;
            const marcado = sel.has(g.key);
            const podeMarcar = g.qtd_nfes > 0 && g.compativel;
            return (
              <div key={g.key}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '11px 20px', borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))`, background: marcado ? 'rgba(255,210,0,.07)' : 'transparent', opacity: bloqueado ? .6 : 1 }}>
                {podeMarcar
                  ? <input type="checkbox" checked={marcado} disabled={!!lote} onChange={() => toggle(g.key)} style={{ flex: 'none', cursor: 'pointer' }} />
                  : <span style={{ width: 14, flex: 'none' }} />}
                <button onClick={() => (soViva ? onCreated(viva.id) : podeMarcar ? toggle(g.key) : undefined)} disabled={!!lote || bloqueado}
                  title={soViva ? `Este CRT já tem uma DU-E (${viva.status}) — clique para abrir` : bloqueado ? g.motivo : 'Marcar para criar'}
                  style={{ display: 'flex', flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'space-between', gap: 10, border: 'none', background: 'transparent', cursor: lote ? 'wait' : bloqueado ? 'not-allowed' : 'pointer', textAlign: 'left', padding: 0 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#fff', fontFamily: mono }}>
                      {g.crt_numero ? `CRT ${g.crt_numero}` : `NF-e ${g.nfes[0]?.nfe_numero ?? ''} · sem CRT`}
                      {g.qtd_nfes > 0 && <span style={{ color: G.mustard, fontWeight: 700 }}> · {g.qtd_nfes} NF-e</span>}
                      {g.qtd_nfes > 0 && <span style={{ color: 'rgba(255,255,255,.45)', fontWeight: 400 }}> · {fmtValor(g.valor_total, g.moeda)}</span>}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,.45)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.qtd_nfes > 0
                        ? `Processo${g.processos.length === 1 ? '' : 's'} ${g.processos.join(', ')} · ${g.importadores.join(' / ') || 'sem importador'}${g.pais_nome ? ` · ${g.pais_nome}` : ''}`
                        : 'Todas as NF-e deste CRT já estão em DU-E'}
                    </div>
                    {bloqueado && <div style={{ fontSize: 10.5, color: G.red, marginTop: 2 }}>⚠ {g.motivo}</div>}
                    {g.qtd_nfes > 0 && viva && <div style={{ fontSize: 10.5, color: G.mustard, marginTop: 2 }}>Este CRT já tem outra DU-E ({String(viva.status).replace(/_/g, ' ')}) — esta leva só as NF-e restantes.</div>}
                  </div>
                  {soViva ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                        <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, padding: '3px 8px', borderRadius: 99, background: 'rgba(255,210,0,.16)', color: G.mustard, whiteSpace: 'nowrap' }}>
                          JÁ TEM · {String(viva.status || '').replace(/_/g, ' ')}{viva.qtd_nfes ? ` · ${viva.qtd_nfes} NF-e` : ''}
                        </span>
                        <span style={{ fontSize: 11, color: G.mustard, whiteSpace: 'nowrap' }}>abrir ›</span>
                      </span>
                    ) : podeMarcar ? <span style={{ fontSize: 10.5, color: 'rgba(255,255,255,.35)', whiteSpace: 'nowrap' }}>{marcado ? 'marcado' : 'marcar'}</span> : null}
                </button>
              </div>
            );
          })}
        </div>
        {/* Barra de ação do lote — fica FORA da área rolável, sempre visível. */}
        {livres.length > 0 && (
          <div style={{ padding: '10px 20px', borderTop: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flex: 'none' }}>
            <button onClick={marcarTodos} disabled={!!lote}
              style={{ background: 'none', border: `1px solid ${G.border}`, borderRadius: 7, color: '#fff', fontSize: 11.5, padding: '6px 11px', cursor: 'pointer' }}>
              {sel.size === livres.length ? 'Desmarcar todos' : `Marcar todos (${livres.length})`}
            </button>
            {lote ? (
              <span style={{ fontSize: 12, color: G.mustard, fontFamily: mono }}>
                Criando {lote.feitos}/{lote.total}…{lote.erros.length ? ` · ${lote.erros.length} com erro` : ''}
              </span>
            ) : (
              <button onClick={criarLote} disabled={!sel.size}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: sel.size ? G.mustard : 'transparent', color: sel.size ? '#1E2D3D' : 'rgba(255,255,255,.35)', border: sel.size ? 'none' : `1px solid ${G.border}`, borderRadius: 8, padding: '8px 16px', fontSize: 12.5, fontWeight: 700, cursor: sel.size ? 'pointer' : 'not-allowed' }}>
                <Ico d={I.plus} size={14} color={sel.size ? '#1E2D3D' : 'rgba(255,255,255,.35)'} />
                Criar {sel.size || ''} DU-E{sel.size === 1 ? '' : 's'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
