import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FotoHero } from '@/shared/components/FotoHero';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// Factura Proforma — serviço AVULSO. Não vira processo, não gera NF-e, não movimenta estoque.
// Item sem cadastro é o caso NORMAL: tudo aqui é texto. Ver docs/PROFORMA_ESTUDO.md §1b.

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
  accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))', cyan: '#5FD0E8',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  wand: '<path d="m12 3-1.9 5.8L4 10l6.1 1.2L12 17l1.9-5.8L20 10l-6.1-1.2z"/>',
};
const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
const fmt2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Origem do NCM: a cor diz o quanto se pode confiar sem olhar.
const ORIGEM: Record<string, { c: string; t: string }> = {
  MEMORIA:     { c: G.green,  t: 'memória' },
  HISTORICO:   { c: G.cyan,   t: 'histórico' },
  HISTORICO_D: { c: G.mustard, t: 'histórico (descrição)' },
  DIGITADO:    { c: G.green,  t: 'digitado' },
  SUGERIDO_IA: { c: G.red,    t: 'palpite — confirme' },
};

export function ProformaPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [printId, setPrintId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ t: 'ok' | 'erro'; x: string } | null>(null);

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    api.get('/proforma').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  async function novo() {
    const n = await api.get('/proforma/proximo-numero').then((r) => r.data.data).catch(() => ({ proximo: null }));
    setEditing({ _novo: true, ano: n.ano || new Date().getFullYear(), numero: n.proximo ? String(n.proximo).padStart(3, '0') : '',
      data: new Date().toISOString().slice(0, 10), transporte: 'RODOVIARIO', volumes_especie: 'CX',
      pais_origem: 'BRASIL', pais_destino: 'PARAGUAY', moeda_simbolo: 'R$', itens: [] });
  }
  async function editar(id: string) {
    const p = await api.get(`/proforma/${id}`).then((r) => r.data.data).catch(() => null);
    if (p) setEditing({ ...p, data: p.data ? String(p.data).slice(0, 10) : '' });
  }
  async function emitir(p: any) {
    setMsg(null);
    try { const r = await api.post(`/proforma/${p.id}/emitir`); setMsg({ t: 'ok', x: r.data.message }); }
    catch (e: any) {
      const d = e?.response?.data;
      setMsg({ t: 'erro', x: d?.message || 'Erro' });
    } finally { load(); }
  }
  async function excluir(p: any) {
    if (!confirm(`Excluir a proforma ${p.referencia}?`)) return;
    try { await api.delete(`/proforma/${p.id}`); load(); }
    catch (e: any) { setMsg({ t: 'erro', x: e?.response?.data?.message || 'Erro' }); }
  }

  if (editing) return <ProformaForm editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 26/11/2026 — cabeçalho no padrão RepOne v2 (foto da rotina + degradê), fixo no topo; só o grid rola. */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="proforma.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Exportação · Comercial
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Factura Proforma</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Proposta comercial avulsa · não gera NF-e nem movimenta estoque</p>
          </div>
          <button data-atalho="novo" onClick={novo} style={{ ...btnPri, flex: 'none', height: 40, background: G.mustard, color: '#1E2D3D', boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova Proforma</button>
        </div>
      </div>

      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {msg && (
          <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 12.5, lineHeight: 1.5, background: msg.t === 'ok' ? 'rgba(61,215,151,.12)' : 'rgba(242,96,107,.12)', color: msg.t === 'ok' ? G.green : G.red, border: `1px solid ${msg.t === 'ok' ? 'rgba(61,215,151,.3)' : 'rgba(242,96,107,.3)'}` }}>{msg.x}</div>
        )}
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(p: any) => p.id} fill actionsWidth={150}
            emptyText="Nenhuma proforma. Clique em “Nova Proforma”."
            columns={[
              { key: 'referencia', label: 'Nº', width: 100, mono: true, sortValue: (p: any) => Number(p.numero), render: (p: any) => <span style={{ fontWeight: 700, color: G.text }}>{p.referencia}</span> },
              { key: 'data_fmt', label: 'Data', width: 100, mono: true, sortValue: (p: any) => p.data_iso || '' },
              { key: 'importador_nome', label: 'Importador', render: (p: any) => p.importador_nome || '—' },
              { key: 'fabricante_nome', label: 'Fabricante / pedido', render: (p: any) => `${p.fabricante_nome || '—'}${p.pedido_origem ? ` · ${p.pedido_origem}` : ''}` },
              { key: 'itens', label: 'Itens', width: 70, align: 'right', mono: true },
              { key: 'pendentes_ncm', label: 'Sem NCM', width: 90, align: 'right', mono: true, render: (p: any) => (Number(p.pendentes_ncm) > 0
                  ? <span style={{ color: G.mustard, fontWeight: 700 }}>{p.pendentes_ncm}</span> : <span style={{ color: G.subtle }}>—</span>) },
              { key: 'valor_total', label: 'Total', width: 140, align: 'right', mono: true, sortValue: (p: any) => Number(p.valor_total), render: (p: any) => `R$ ${fmt2(p.valor_total)}` },
              { key: 'status', label: 'Situação', width: 100, render: (p: any) => {
                  const c = p.status === 'EMITIDA' ? G.green : p.status === 'CANCELADA' ? G.red : G.muted;
                  return <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: c }}>{p.status}</span>; } },
            ]}
            actions={(p: any) => (
              <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                {p.status === 'RASCUNHO' && <>
                  <button title="Editar" onClick={() => editar(p.id)} style={{ ...btnSec, padding: 6 }}><Ico d={I.edit} size={14} /></button>
                  <button title="Emitir" onClick={() => emitir(p)} style={{ ...btnSec, padding: 6, borderColor: G.accentEdge, color: G.accent }}><Ico d={I.check} size={14} /></button>
                  <button title="Excluir" onClick={() => excluir(p)} style={{ ...btnSec, padding: 6, color: G.red }}><Ico d={I.trash} size={14} /></button>
                </>}
                <button title="Imprimir" onClick={() => setPrintId(p.id)} style={{ ...btnSec, padding: 6 }}><Ico d={I.printer} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>

      {printId && <ProformaPrint id={printId} onClose={() => setPrintId(null)} />}
    </div>
  );
}

// ── Formulário ──────────────────────────────────────────────────────────────────────────────
function ProformaForm({ editing, onClose, onSaved }: { editing: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(editing);
  const [itens, setItens] = useState<any[]>(editing.itens || []);
  const [clientes, setClientes] = useState<any[]>([]);
  const [incoterms, setIncoterms] = useState<any[]>([]);
  const [colar, setColar] = useState('');
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  // Magic Load: `iaOn === null` = ainda não sei; `false` = servidor sem chave → esconde o botão.
  const [iaOn, setIaOn] = useState<boolean | null>(null);
  const [magic, setMagic] = useState(false);
  const [magicInfo, setMagicInfo] = useState('');
  const set = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));

  useEffect(() => {
    api.get('/cadastros/clientes').then((r) => setClientes(r.data.data || [])).catch(() => {});
    api.get('/ref/incoterms').then((r) => setIncoterms(r.data.data || [])).catch(() => {});
    api.get('/proforma/ia/status').then((r) => setIaOn(!!r.data.data?.disponivel)).catch(() => setIaOn(false));
  }, []);

  /**
   * Manda o arquivo (ou o texto colado) para a IA e ACRESCENTA os itens lidos.
   * Não substitui o que já está na lista — o operador pode carregar dois orçamentos na mesma
   * proforma, e apagar por engano o que ele já conferiu seria o pior desfecho possível.
   */
  async function enviarMagicLoad(arquivo: File | null) {
    setErr(''); setMagicInfo(''); setMagic(true);
    try {
      let r;
      if (arquivo) {
        const fd = new FormData(); fd.append('file', arquivo);
        // `Content-Type: undefined` de propósito: a instância do axios tem `application/json`
        // fixo, e escrever "multipart/form-data" na mão manda o cabeçalho SEM o boundary — o
        // multer não consegue separar as partes e o upload chega vazio. Deixando indefinido,
        // o browser monta o cabeçalho com o boundary correto.
        r = await api.post('/proforma/magic-load', fd, { headers: { 'Content-Type': undefined } as any });
      } else {
        r = await api.post('/proforma/magic-load', { texto: colar });
      }
      const d = r.data.data;
      const lidos = (d?.itens || []).map((i: any) => ({
        codigo: i.codigo || '', descricao: i.descricao || '', ncm: i.ncm || '',
        ncm_origem: i.ncm ? 'DIGITADO' : undefined, ncm_confirmado: !!i.ncm,
        quantidade: i.quantidade || 0, valor_unitario: i.valor_unitario || 0,
      }));
      setItens((a) => [...a, ...lidos]);
      if (!arquivo) setColar('');
      setMagicInfo(`${r.data.message} Lido por ${d.modo === 'visao' ? 'imagem (visão)' : `texto (${d.caracteres} caracteres)`}. `
        + 'Os itens foram ACRESCENTADOS à lista — confira quantidade e preço antes de salvar, e busque o NCM em seguida.');
    } catch (e: any) {
      setErr(e?.response?.data?.message || 'Falha na leitura. Você pode colar a lista manualmente.');
    } finally { setMagic(false); }
  }

  const total = itens.reduce((a, i) => a + (Number(i.quantidade) || 0) * (Number(i.valor_unitario) || 0), 0);
  const semNcm = itens.filter((i) => !i.ncm || !i.ncm_confirmado).length;

  function setItem(i: number, k: string, v: any) {
    setItens((arr) => arr.map((x, idx) => (idx === i ? { ...x, [k]: v, ...(k === 'ncm' ? { ncm_origem: 'DIGITADO', ncm_confirmado: !!v } : {}) } : x)));
  }
  function addItem() { setItens((a) => [...a, { codigo: '', descricao: '', ncm: '', quantidade: 0, valor_unitario: 0 }]); }

  /**
   * Colar a lista do orçamento. O PDF do fabricante não abriu por leitura direta (fonte com
   * subset), então o caminho que funciona hoje é o mesmo do RepOne: o operador copia e cola.
   * Aceita colunas separadas por TAB ou por 2+ espaços — que é como sai do PDF.
   */
  function importarColado() {
    const linhas = colar.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const novos: any[] = [];
    for (const l of linhas) {
      const p = l.split(/\t|\s{2,}/).map((x) => x.trim()).filter(Boolean);
      if (p.length < 3) continue;
      // Números brasileiros ("1.234,56") e americanos ("1,234.56") convivem nos orçamentos.
      const num = (s: string) => {
        let t = String(s).replace(/[^\d.,-]/g, '');
        if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
        else if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
        return Number(t) || 0;
      };
      // Layout do orçamento: código · descrição · … · quantidade · unitário · total.
      // Pega o unitário como o penúltimo número da linha e a quantidade como o primeiro inteiro.
      const nums = p.filter((x) => /^[\d.,]+$/.test(x));
      const qtd = nums.length >= 3 ? num(nums[nums.length - 3]) : num(nums[0] || '0');
      const vu = nums.length >= 2 ? num(nums[nums.length - 2]) : 0;
      novos.push({ codigo: p[0], descricao: p.slice(1, p.length - nums.length).join(' ') || p[1], ncm: '', quantidade: qtd, valor_unitario: vu });
    }
    if (!novos.length) { setErr('Não consegui separar as colunas. Cole com TAB ou com espaçamento entre as colunas.'); return; }
    setItens((a) => [...a, ...novos]); setColar(''); setErr('');
  }

  /** Roda a cascata no servidor e preenche só o que estiver vazio. */
  async function resolverNcm() {
    setErr('');
    if (!itens.length) { setErr('Adicione os itens primeiro.'); return; }
    const r = await api.post('/proforma/resolver-ncm', {
      fabricante_nome: f.fabricante_nome, fabricante_doc: f.fabricante_doc,
      itens: itens.map((i) => ({ codigo: i.codigo, descricao: i.descricao })),
    }).then((x) => x.data.data).catch(() => null);
    if (!r) { setErr('Falha ao consultar o NCM.'); return; }
    setItens((arr) => arr.map((it, i) => {
      if (it.ncm) return it;                       // não sobrescreve o que já tem
      const rr = r.resolvidos[i];
      if (rr?.ncm) return { ...it, ncm: rr.ncm, ncm_origem: rr.origem, ncm_confirmado: rr.confirmado, ncm_descricao: rr.ncm_descricao };
      // Palpite entra como SUGESTÃO visível, nunca como preenchido.
      return { ...it, _sugestao: rr?.sugestao || null };
    }));
  }

  function aplicarNcmATodos() {
    const v = prompt('NCM a aplicar em todos os itens que estão sem (8 dígitos):');
    if (!v) return;
    const ncm = v.replace(/\D/g, '').slice(0, 8);
    if (ncm.length !== 8) { setErr('O NCM deve ter 8 dígitos.'); return; }
    setItens((arr) => arr.map((i) => (i.ncm ? i : { ...i, ncm, ncm_origem: 'DIGITADO', ncm_confirmado: true })));
  }

  async function salvar() {
    setErr('');
    const n = Number(String(f.numero || '').replace(/\D/g, ''));
    if (!n || n > 999) { setErr('Informe o número da proforma (1 a 999).'); return; }
    if (!itens.length) { setErr('Adicione ao menos um item.'); return; }
    setSv(true);
    const payload = { ...f, numero: n, itens };
    try {
      if (editing._novo) await api.post('/proforma', payload);
      else await api.put(`/proforma/${editing.id}`, payload);
      onSaved();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); } finally { setSv(false); }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '20px 32px', flex: 'none' }}>
        <div style={{ margin: '0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#fff' }}>
            {editing._novo ? 'Nova Factura Proforma' : `Proforma ${f.referencia}`}
          </h1>
          <div style={{ display: 'flex', gap: 10 }}>
            <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}>Cancelar</button>
            <button data-atalho="salvar" onClick={salvar} disabled={sv} style={btnPri}><Ico d={I.check} size={15} color="#04231b" /> {sv ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 32px 32px' }}>
        <div style={{ margin: '0 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '9px 13px', borderRadius: 8, fontSize: 12.5 }}>{err}</div>}

          <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(12,1fr)', gap: 12 }}>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Nº da proforma</span>
              <div style={{ ...inp, display: 'flex', alignItems: 'center', padding: 0, overflow: 'hidden' }}>
                <input value={f.numero ?? ''} maxLength={3} inputMode="numeric" disabled={!editing._novo}
                  onChange={(e) => set('numero', e.target.value.replace(/\D/g, '').slice(0, 3))}
                  onBlur={(e) => { const v = e.target.value.replace(/\D/g, ''); set('numero', v ? String(Number(v)).padStart(3, '0') : ''); }}
                  style={{ width: '3.6em', border: 'none', outline: 'none', background: 'transparent', color: G.accent, fontFamily: mono, fontWeight: 700, fontSize: 13, padding: '8px 0 8px 10px', textAlign: 'right' }} />
                <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 13, color: G.subtle, paddingRight: 10 }}>/{f.ano}</span>
              </div>
            </div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Data</span><input type="date" value={f.data || ''} onChange={(e) => set('data', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Fabricante (origem do orçamento)</span><input value={f.fabricante_nome || ''} onChange={(e) => set('fabricante_nome', e.target.value)} placeholder="METALURGICA RAMASSOL LTDA" style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>CNPJ do fabricante</span><input value={f.fabricante_doc || ''} onChange={(e) => set('fabricante_doc', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Nº do pedido</span><input value={f.pedido_origem || ''} onChange={(e) => set('pedido_origem', e.target.value)} placeholder="554419" style={{ ...inp, fontFamily: mono }} /></div>

            <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Importador (do cadastro, opcional)</span>
              <select value={f.importador_id || ''} onChange={(e) => {
                const cli = clientes.find((c) => c.id === e.target.value);
                setF((o: any) => ({ ...o, importador_id: e.target.value || null,
                  importador_nome: cli ? cli.razao_social : o.importador_nome,
                  importador_doc: cli ? (cli.documento || cli.ruc || '') : o.importador_doc,
                  importador_endereco: cli ? [cli.endereco, cli.numero, cli.bairro, cli.cidade].filter(Boolean).join(', ') : o.importador_endereco }));
              }} style={inp}>
                <option value="">— digitar manualmente —</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.razao_social}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Importador — razão social</span><input value={f.importador_nome || ''} onChange={(e) => set('importador_nome', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>RUC / documento</span><input value={f.importador_doc || ''} onChange={(e) => set('importador_doc', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Incoterm</span>
              <select value={f.incoterm_id || ''} onChange={(e) => { const ic = incoterms.find((x) => String(x.value) === e.target.value); setF((o: any) => ({ ...o, incoterm_id: e.target.value ? Number(e.target.value) : null, incoterm_sigla: ic ? String(ic.label).split(' - ')[0] : o.incoterm_sigla })); }} style={inp}>
                <option value="">—</option>{incoterms.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: 'span 8' }}><span style={lbl}>Endereço do importador</span><input value={f.importador_endereco || ''} onChange={(e) => set('importador_endereco', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Forma de pagamento</span><input value={f.forma_pagamento || ''} onChange={(e) => set('forma_pagamento', e.target.value)} placeholder="A VISTA" style={inp} /></div>

            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Volumes</span><input type="number" step="any" value={f.volumes_qtd ?? ''} onChange={(e) => set('volumes_qtd', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div style={{ gridColumn: 'span 1' }}><span style={lbl}>Espécie</span><input value={f.volumes_especie || ''} onChange={(e) => set('volumes_especie', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Peso bruto (kg)</span><input type="number" step="any" value={f.peso_bruto ?? ''} onChange={(e) => set('peso_bruto', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Peso líquido (kg)</span><input type="number" step="any" value={f.peso_liquido ?? ''} onChange={(e) => set('peso_liquido', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Transporte</span><input value={f.transporte || ''} onChange={(e) => set('transporte', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Porto de embarque</span><input value={f.porto_embarque || ''} onChange={(e) => set('porto_embarque', e.target.value)} placeholder="PONTA PORÃ – MS – BRASIL" style={inp} /></div>
            <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Porto de destino</span><input value={f.porto_destino || ''} onChange={(e) => set('porto_destino', e.target.value)} placeholder="PEDRO JUAN CABALLERO – PY" style={inp} /></div>
            <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Fronteira de cruze</span><input value={f.fronteira_cruze || ''} onChange={(e) => set('fronteira_cruze', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>País de origem</span><input value={f.pais_origem || ''} onChange={(e) => set('pais_origem', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>País de destino</span><input value={f.pais_destino || ''} onChange={(e) => set('pais_destino', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Valor do frete</span><input type="number" step="any" value={f.valor_frete ?? ''} onChange={(e) => set('valor_frete', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
          </div>

          {/* ── Entrada dos itens: Magic Load (IA) ou colagem manual ────────────────────────
              A IA é o caminho principal porque o texto do PDF do fabricante sai SEM separador
              entre colunas e com os campos fora de ordem — nenhum parser dá conta (medido no
              orçamento da Ramassol). A colagem fica como alternativa para quem copia de Excel
              e como rede quando a IA não estiver configurada no servidor. */}
          <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>Carregar os itens do orçamento</div>
                <div style={{ fontSize: 11, color: G.subtle, marginTop: 2 }}>
                  Envie o <b>PDF do fabricante</b> e a IA extrai os itens — código, descrição, quantidade e preço.
                  {iaOn === false && <span style={{ color: G.mustard }}> · leitura por IA indisponível neste servidor; use a colagem abaixo</span>}
                </div>
              </div>
              <label style={{ ...btnSec, padding: '8px 14px', flex: 'none', borderColor: G.accentEdge, color: G.accent, cursor: iaOn === false || magic ? 'default' : 'pointer', opacity: iaOn === false || magic ? .5 : 1 }}>
                <Ico d={I.wand} size={14} /> {magic ? 'Lendo…' : 'Magic Load (IA)'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv" disabled={iaOn === false || magic}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) enviarMagicLoad(f); e.target.value = ''; }}
                  style={{ display: 'none' }} />
              </label>
            </div>

            {magicInfo && (
              <div style={{ marginTop: 10, padding: '9px 12px', borderRadius: 8, fontSize: 11.5, lineHeight: 1.5, background: G.accentSoft, border: `1px solid ${G.accentEdge}`, color: G.text }}>
                {magicInfo}
              </div>
            )}

            <div style={{ borderTop: `1px solid ${G.border}`, marginTop: 14, paddingTop: 12 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: G.muted }}>Ou cole a lista</div>
              <div style={{ fontSize: 10.5, color: G.subtle, marginTop: 2, marginBottom: 8 }}>
                Colunas separadas por TAB ou espaçamento — <b>código · descrição · quantidade · unitário · total</b>.
              </div>
              <textarea value={colar} onChange={(e) => setColar(e.target.value)} rows={3} placeholder={'1017808   PTA QUADR UNIC SOL LISO 83 R120 DIR   6   33,21   486,57   2.919,41'}
                style={{ ...inp, fontFamily: mono, fontSize: 11.5, resize: 'vertical' }} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                {iaOn !== false && (
                  <button onClick={() => enviarMagicLoad(null)} disabled={!colar.trim() || magic}
                    title="Manda o texto colado para a IA separar as colunas — útil quando a colagem sai embaralhada"
                    style={{ ...btnSec, borderColor: G.accentEdge, color: G.accent, opacity: colar.trim() && !magic ? 1 : .5 }}>
                    <Ico d={I.wand} size={13} /> Separar com IA
                  </button>
                )}
                <button onClick={importarColado} disabled={!colar.trim()} style={{ ...btnSec, opacity: colar.trim() ? 1 : .5 }}>Importar linhas</button>
              </div>
            </div>
          </div>

          {/* Itens */}
          <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>Itens · {itens.length}</div>
                <div style={{ fontSize: 11, color: semNcm ? G.mustard : G.subtle, marginTop: 2 }}>
                  {semNcm ? `⚠ ${semNcm} sem NCM confirmado — a proforma não pode ser emitida assim.` : 'Todos os itens com NCM confirmado.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={resolverNcm} disabled={!itens.length} style={{ ...btnSec, padding: '6px 12px', borderColor: G.accentEdge, color: G.accent, opacity: itens.length ? 1 : .5 }}><Ico d={I.wand} size={13} /> Buscar NCM</button>
                <button onClick={aplicarNcmATodos} disabled={!semNcm} style={{ ...btnSec, padding: '6px 12px', opacity: semNcm ? 1 : .5 }}>Aplicar NCM a todos</button>
                <button onClick={addItem} style={{ ...btnSec, padding: '6px 12px' }}><Ico d={I.plus} size={13} /> Item</button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 120px 90px 110px 110px 34px', gap: 8, padding: '0 4px 6px', fontSize: 9.5, fontFamily: mono, textTransform: 'uppercase', color: G.subtle }}>
              <span>Código</span><span>Descrição</span><span>NCM</span><span style={{ textAlign: 'right' }}>Qtd</span><span style={{ textAlign: 'right' }}>Unitário</span><span style={{ textAlign: 'right' }}>Total</span><span />
            </div>
            {itens.length === 0 && <div style={{ fontSize: 12, color: G.subtle, padding: '10px 4px' }}>Nenhum item. Cole a lista acima ou clique em “Item”.</div>}
            {itens.map((it, i) => {
              const o = it.ncm_origem ? ORIGEM[it.ncm_origem] : null;
              return (
                <div key={i} style={{ marginBottom: 6 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr 120px 90px 110px 110px 34px', gap: 8, alignItems: 'center' }}>
                    <input value={it.codigo || ''} onChange={(e) => setItem(i, 'codigo', e.target.value)} style={{ ...inp, padding: '6px 8px', fontFamily: mono, fontSize: 11.5 }} />
                    <input value={it.descricao || ''} onChange={(e) => setItem(i, 'descricao', e.target.value)} style={{ ...inp, padding: '6px 8px', fontSize: 11.5 }} />
                    <input value={it.ncm || ''} maxLength={8} onChange={(e) => setItem(i, 'ncm', e.target.value.replace(/\D/g, ''))} placeholder="00000000"
                      style={{ ...inp, padding: '6px 8px', fontFamily: mono, fontSize: 11.5, borderColor: it.ncm ? G.border : 'rgba(255,210,0,.5)' }} />
                    <input type="number" step="any" value={it.quantidade ?? ''} onChange={(e) => setItem(i, 'quantidade', e.target.value)} style={{ ...inp, padding: '6px 8px', textAlign: 'right', fontFamily: mono, fontSize: 11.5 }} />
                    <input type="number" step="any" value={it.valor_unitario ?? ''} onChange={(e) => setItem(i, 'valor_unitario', e.target.value)} style={{ ...inp, padding: '6px 8px', textAlign: 'right', fontFamily: mono, fontSize: 11.5 }} />
                    <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: G.text }}>{fmt2((Number(it.quantidade) || 0) * (Number(it.valor_unitario) || 0))}</span>
                    <button onClick={() => setItens((a) => a.filter((_, x) => x !== i))} style={{ ...btnSec, padding: 6, color: G.red }}><Ico d={I.trash} size={13} /></button>
                  </div>
                  {(o || it.ncm_descricao || it._sugestao) && (
                    <div style={{ fontSize: 10, color: G.subtle, padding: '3px 0 0 118px', lineHeight: 1.45 }}>
                      {o && <span style={{ color: o.c, fontWeight: 700 }}>{o.t}</span>}
                      {it.ncm_descricao && <span> · {it.ncm_descricao}</span>}
                      {it._sugestao && !it.ncm && (
                        <span style={{ color: G.red }}>
                          {' '}· palpite: {it._sugestao.ncm} — {it._sugestao.descricao} ({(it._sugestao.score * 100).toFixed(0)}%)
                          <button onClick={() => setItem(i, 'ncm', it._sugestao.ncm)} style={{ ...btnSec, padding: '1px 7px', fontSize: 10, marginLeft: 8, display: 'inline-flex' }}>usar</button>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, marginTop: 12, paddingTop: 12, borderTop: `1px solid ${G.border}` }}>
              <div style={{ textAlign: 'right' }}><span style={lbl}>Valor total</span>
                <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700, color: G.accent }}>R$ {fmt2(total)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Impressão — gabarito do documento real (docs/PROFORMA_ESTUDO.md §6) ─────────────────────
function ProformaPrint({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api.get(`/proforma/${id}/print-doc`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [id]);

  function imprimir() {
    const html = document.getElementById('pf-sheet')?.outerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1000'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Factura Proforma</title><style>
      @page{size:A4 portrait;margin:12mm}
      body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000;font-size:10pt}
      table{border-collapse:collapse;width:100%}
      td,th{border:1px solid #000;padding:3px 5px;font-size:8.5pt}
      .pf-titulo{font-size:15pt;font-weight:800;text-align:center;margin-bottom:2px}
      .pf-sub{text-align:center;font-size:8.5pt;margin-bottom:10px}
      .pf-nb{border:none!important}
    </style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 300);
  }

  const e = d?.emitente || {};
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>Factura Proforma{d ? ` · ${d.referencia}` : ''}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={imprimir} disabled={!d} style={btnPri}><Ico d={I.printer} size={14} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', background: '#666', padding: 16 }}>
        {!d && <div style={{ color: '#fff', textAlign: 'center', padding: 40 }}>Carregando…</div>}
        {d && (
          <div id="pf-sheet" style={{ background: '#fff', color: '#000', width: 780, margin: '0 auto', padding: 26, fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 11 }}>
            <div className="pf-titulo" style={{ fontSize: 16, fontWeight: 800, textAlign: 'center' }}>{e.razao_social || ''}</div>
            <div className="pf-sub" style={{ textAlign: 'center', fontSize: 9, marginBottom: 12 }}>
              {[e.endereco, e.numero].filter(Boolean).join(', ')} – {e.bairro || ''} – CEP: {e.cep || ''} – {e.cidade || ''}/{e.uf || ''} – BRASIL<br />
              Tel.: {e.telefone || '—'} · {e.email || ''}
            </div>

            <table>
              <tbody>
                <tr><td style={{ width: '55%' }}><b>Factura Proforma:</b> {d.referencia}</td><td><b>Data:</b> {d.data_fmt}</td></tr>
                <tr><td><b>Importador:</b> {d.importador_nome || '—'}</td><td><b>RUC:</b> {d.importador_doc || '—'}</td></tr>
                <tr><td colSpan={2}><b>Endereço:</b> {d.importador_endereco || '—'}</td></tr>
                <tr><td colSpan={2}><b>Incoterms:</b> {d.incoterm_sigla || '—'}</td></tr>
                <tr><td colSpan={2}><b>Forma de pagamento:</b> {d.forma_pagamento || '—'}</td></tr>
                <tr><td><b>Exportador:</b> {e.razao_social || ''}</td><td><b>CNPJ:</b> {e.cnpj || ''}</td></tr>
              </tbody>
            </table>

            <div style={{ fontWeight: 700, margin: '12px 0 5px' }}>Produtos:</div>
            <table>
              <thead>
                <tr style={{ background: '#eee' }}>
                  <th style={{ width: 80 }}>Cod</th><th>Produto</th><th style={{ width: 60 }}>Qtd</th>
                  <th style={{ width: 80 }}>V. Unit.</th><th style={{ width: 90 }}>V. Total</th>
                </tr>
              </thead>
              <tbody>
                {(d.itens || []).map((i: any) => (
                  <tr key={i.sequencia}>
                    <td style={{ fontFamily: 'monospace' }}>{i.codigo || ''}</td>
                    <td>{i.descricao}{i.ncm ? <span style={{ color: '#555' }}>  ncm: {i.ncm}</span> : ''}</td>
                    <td style={{ textAlign: 'right' }}>{Number(i.quantidade).toLocaleString('pt-BR')}</td>
                    <td style={{ textAlign: 'right' }}>{fmt2(i.valor_unitario)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt2(i.valor_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <table style={{ marginTop: 12 }}>
              <tbody>
                <tr>
                  <td><b>VALOR TOTAL FACTURA</b></td><td style={{ textAlign: 'right' }}>{d.moeda_simbolo || 'R$'} {fmt2(d.valor_total)}</td>
                  <td><b>INCOTERM:</b> {d.incoterm_sigla || '—'}</td>
                </tr>
                <tr>
                  <td><b>VOLUMES TOTAL</b></td><td style={{ textAlign: 'right' }}>{d.volumes_especie || ''} {Number(d.volumes_qtd || 0).toLocaleString('pt-BR')}</td>
                  <td><b>TRANSPORTE:</b> {d.transporte || '—'}</td>
                </tr>
                <tr>
                  <td><b>PESO BRUTO TOTAL</b></td><td style={{ textAlign: 'right' }}>KG {fmt2(d.peso_bruto)}</td>
                  <td><b>PORTO DE EMBARQUE:</b> {d.porto_embarque || '—'}</td>
                </tr>
                <tr>
                  <td><b>PESO LIQUIDO TOTAL</b></td><td style={{ textAlign: 'right' }}>KG {fmt2(d.peso_liquido)}</td>
                  <td><b>PORTO DE DESTINO:</b> {d.porto_destino || '—'}</td>
                </tr>
                <tr>
                  <td><b>PAIS DE ORIGEM</b></td><td style={{ textAlign: 'right' }}>{d.pais_origem || ''}</td>
                  <td><b>FRONTEIRA DE CRUZE:</b> {d.fronteira_cruze || '—'}</td>
                </tr>
                <tr>
                  <td><b>PAIS DE DESTINO</b></td><td style={{ textAlign: 'right' }}>{d.pais_destino || ''}</td>
                  <td><b>CONDIÇÕES DE PAGAMENTO:</b> {d.forma_pagamento || '—'}</td>
                </tr>
                <tr><td><b>VALOR POR EXTENSO:</b></td><td colSpan={2}>{d.valor_extenso}</td></tr>
              </tbody>
            </table>

            <div style={{ marginTop: 46, textAlign: 'center' }}>
              <div style={{ borderTop: '1px solid #000', width: 320, margin: '0 auto', paddingTop: 4, fontSize: 10 }}>
                <b>{e.razao_social || ''}</b><br />CNPJ: {e.cnpj || ''}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
