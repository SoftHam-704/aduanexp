import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FotoHero } from '@/shared/components/FotoHero';
import { DanfeDevolucaoModal } from '../components/DanfeDevolucaoModal';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// ════════════════════════════════════════════════════════════════════════════════════════════
// DEVOLUÇÃO DE COMPRA — saída não-exportação (finNFe=4).
//
// Fluxo em três tempos, a pedido do operador (18/08/2026):
//   1. sobe o XML e escolhe os itens  → 2. SALVA RASCUNHO  → 3. confere no DANFE → emite
// O rascunho existe porque devolução costuma esperar acerto com o fornecedor; obrigar a emitir
// na mesma sessão empurrava o operador a decidir com pressa sobre documento fiscal.
//
// A tela existe para IMPEDIR o erro, não para denunciá-lo depois: mostra o CFOP que será usado,
// destaca o que tem ST, nunca deixa devolver acima do comprado, e o rodapé mostra EXATAMENTE a
// composição que vai na nota (mercadoria + ST + IPI devolvido).
// ════════════════════════════════════════════════════════════════════════════════════════════

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
  hairline: 'var(--ae-hairline, rgba(174,191,206,.08))',
};
const mono = "'IBM Plex Mono',monospace";
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  volta: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  alerta: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };

// ── LISTA ────────────────────────────────────────────────────────────────────────────────────
export function DevolucaoPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editando, setEditando] = useState<{ id?: string } | null>(null);
  const [danfeId, setDanfeId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    api.get('/devolucao').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  async function emitirDaLista(d: any) {
    if (!confirm(`Emitir a devolução para ${d.fornecedor_nome || 'o fornecedor'}?\n\nIsso transmite uma NF-e à SEFAZ — é fato fiscal.`)) return;
    setMsg('Transmitindo…');
    try {
      const r = await api.post(`/devolucao/${d.id}/emitir`, {});
      const v = r.data.data;
      setMsg(v.emitida ? `✓ Autorizada — NF-e ${v.numero}`
        : v.pronto ? `Rejeitada (cStat ${v.codigo}): ${v.motivo}`
        : `Faltando: ${(v.faltando || []).join(' · ')}`);
      load();
    } catch (e: any) { setMsg(e?.response?.data?.message || 'Erro ao emitir.'); }
  }
  async function excluir(d: any) {
    if (!confirm('Descartar este rascunho?')) return;
    try { await api.delete(`/devolucao/${d.id}`); load(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  if (editando) return <Editor id={editando.id} onClose={() => setEditando(null)} onSaved={() => { setEditando(null); load(); }} onDanfe={setDanfeId} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 26/11/2026 — cabeçalho no padrão RepOne v2 (foto da rotina + degradê), fixo no topo; só o grid rola. */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="devolucao.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Fiscal · Devolução
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Devolução de Compra</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>NF-e ao fornecedor · espelha os impostos da nota de origem</p>
          </div>
          <button data-atalho="novo" onClick={() => setEditando({})} style={{ ...btnPri, flex: 'none', height: 40, background: G.mustard, color: '#1E2D3D', boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova Devolução</button>
        </div>
      </div>

      {msg && (
        <div style={{ background: 'rgba(255,210,0,.12)', color: G.mustard, padding: '8px 32px', fontSize: 13, flex: 'none', display: 'flex', justifyContent: 'space-between' }}>
          <span>{msg}</span>
          <button onClick={() => setMsg('')} style={{ background: 'none', border: 'none', color: G.mustard, cursor: 'pointer' }}>✕</button>
        </div>
      )}

      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(d: any) => d.id} fill actionsWidth={190}
            emptyText="Nenhuma devolução. Clique em “Nova Devolução” e suba o XML da nota a devolver."
            columns={[
              { key: 'nfe_numero', label: 'Nº NF-e', width: 96, mono: true, render: (d: any) => d.nfe_numero
                ? <span style={{ fontWeight: 700, color: G.green }}>{d.nfe_numero}</span>
                : <span style={{ color: G.subtle }}>—</span> },
              { key: 'data', label: 'Data', width: 100, sortValue: (d: any) => d.data_iso },
              { key: 'fornecedor_nome', label: 'Fornecedor (destinatário)', render: (d: any) => d.fornecedor_nome || '—' },
              { key: 'chave_referenciada', label: 'Nota devolvida', width: 300, render: (d: any) => (
                <span style={{ fontFamily: mono, fontSize: 10, color: G.muted, wordBreak: 'break-all' }}>{d.chave_referenciada}</span>
              ) },
              { key: 'itens', label: 'Itens', width: 64, align: 'right' },
              { key: 'total', label: 'Total', width: 120, align: 'right', sortValue: (d: any) => Number(d.total), render: (d: any) => fmtBRL(d.total) },
              { key: 'nfe_status', label: 'Situação', width: 140, render: (d: any) => <Situacao s={d.nfe_status} /> },
            ]}
            actions={(d: any) => {
              const emitida = d.nfe_status === 'AUTORIZADA';
              return (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button onClick={() => setDanfeId(d.id)} title="Conferir DANFE" style={acao(G.accent)}><Ico d={I.olho} size={15} /></button>
                  {!emitida && <button onClick={() => setEditando({ id: d.id })} title="Editar rascunho" style={acao(G.muted)}><Ico d={I.edit} size={15} /></button>}
                  {!emitida && <button onClick={() => emitirDaLista(d)} title="Emitir NF-e" style={acao(G.green)}><Ico d={I.send} size={15} /></button>}
                  {!emitida && <button onClick={() => excluir(d)} title="Descartar rascunho" style={acao(G.red)}><Ico d={I.trash} size={14} /></button>}
                </div>
              );
            }}
          />
        </div>
      </div>

      {danfeId && <DanfeDevolucaoModal id={danfeId} onClose={() => setDanfeId(null)} />}
    </div>
  );
}

const acao = (cor: string): React.CSSProperties => ({ background: 'none', border: 'none', cursor: 'pointer', color: cor, padding: 4 });

function Situacao({ s }: { s?: string }) {
  const st = s || 'RASCUNHO';
  const cfg: Record<string, { c: string; b: string }> = {
    AUTORIZADA: { c: G.green, b: 'rgba(61,215,151,.14)' },
    REJEITADA: { c: G.red, b: 'rgba(242,96,107,.14)' },
    PROCESSANDO: { c: G.mustard, b: 'rgba(255,210,0,.14)' },
    RASCUNHO: { c: G.muted, b: 'rgba(174,191,206,.10)' },
  };
  const k = cfg[st] || cfg.RASCUNHO;
  return <span style={{ padding: '2px 9px', borderRadius: 99, background: k.b, color: k.c, fontSize: 10.5, fontWeight: 700, letterSpacing: '.03em' }}>{st}</span>;
}

// ── EDITOR (novo ou rascunho) ────────────────────────────────────────────────────────────────
function Editor({ id, onClose, onSaved, onDanfe }: { id?: string; onClose: () => void; onSaved: () => void; onDanfe: (id: string) => void }) {
  const [prev, setPrev] = useState<any>(null);
  const [xmlText, setXmlText] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [obs, setObs] = useState('');
  const [pct, setPct] = useState(100);
  // ── Transporte (21/08/2026) — a ASTRA devolveu a 1ª nota pedindo carta de correção por
  //    frete, peso bruto e volume. Não dá para deduzir da origem: voltam as caixas que o
  //    operador separou, não as 91 que vieram. Vem preenchido como SUGESTÃO e ele ajusta.
  //    modFrete '1' = por conta do DESTINATÁRIO, que é o normal na coleta reversa.
  const VAZIO_TR = {
    modFrete: '1', qVol: '', esp: '', marca: '', pesoB: '', pesoL: '',
    // Quem leva (31/08): sem isto a faixa TRANSPORTADOR do espelho saía em branco — e é esse
    // espelho que o João manda para o fornecedor conferir antes da coleta.
    transportadora_nome: '', transportadora_documento: '', transportadora_ie: '',
    transportadora_endereco: '', transportadora_municipio: '', transportadora_uf: '',
    veiculo_placa: '', veiculo_uf: '', veiculo_rntrc: '',
  };
  const [tr, setTr] = useState<any>(VAZIO_TR);
  const setT = (k: string, v: any) => setTr((o: any) => ({ ...o, [k]: v }));
  const [err, setErr] = useState(''); const [loading, setLoading] = useState(false);
  const [sv, setSv] = useState(false); const [emitindo, setEmitindo] = useState(false);
  const [salvoId, setSalvoId] = useState<string | null>(id || null);
  const [emitRes, setEmitRes] = useState<any>(null);

  // Rascunho reaberto: o XML já está no servidor, então só recarrega o preview a partir dele.
  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api.get(`/devolucao/${id}`)
      .then(async (r) => {
        const v = r.data.data;
        setObs(v.observacoes || '');
        // Reconstrói o preview do XML guardado para ter os impostos de novo na tela.
        // Mensagem específica em vez de "não foi possível": a primeira versão engolia o motivo
        // real (o backend não devolvia `xml_origem` e o preview respondia 400) e o operador via
        // um erro que não dizia nada. Erro genérico esconde bug — lição repetida em 17/08.
        if (!v.xml_origem) { setErr('Este rascunho está sem o XML da nota de origem — não dá para remontar os impostos. Crie a devolução novamente a partir do arquivo.'); return; }
        const pv = await api.post('/devolucao/preview', { xml: v.xml_origem })
          .then((x) => x.data.data)
          .catch((ex: any) => { setErr(ex?.response?.data?.message || 'Falha ao remontar a nota de origem.'); return null; });
        if (!pv) return;
        setPrev(pv); setXmlText(v.xml_origem);
        setTr({
          modFrete: v.modalidade_frete || '1', qVol: v.qtd_volumes ?? '',
          esp: v.especie_volumes || '', marca: v.marca_volumes || '',
          pesoB: v.peso_bruto ?? '', pesoL: v.peso_liquido ?? '',
          transportadora_nome: v.transportadora_nome || '',
          transportadora_documento: v.transportadora_documento || '',
          transportadora_ie: v.transportadora_ie || '',
          transportadora_endereco: v.transportadora_endereco || '',
          transportadora_municipio: v.transportadora_municipio || '',
          transportadora_uf: v.transportadora_uf || '',
          veiculo_placa: v.veiculo_placa || '', veiculo_uf: v.veiculo_uf || '',
          veiculo_rntrc: v.veiculo_rntrc || '',
        });
        const salvos = new Map((v.itens || []).map((i: any) => [Number(i.numero_item_origem), i]));
        setItems((pv.itens || []).map((it: any) => {
          const s: any = salvos.get(it.numero_item);
          return { ...it, sel: !!s, qtd: s ? Number(s.quantidade) : Number(it.quantidade), cfop_devolucao: s?.cfop || it.cfop_devolucao };
        }));
      })
      .catch(() => setErr('Rascunho não encontrado.'))
      .finally(() => setLoading(false));
  }, [id]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      const buf = rd.result as ArrayBuffer;
      let text = new TextDecoder('utf-8').decode(buf);
      if (/encoding=["'](iso-8859-1|latin1|windows-1252)["']/i.test(text.slice(0, 200))) {
        try { text = new TextDecoder('iso-8859-1').decode(buf); } catch { /* */ }
      }
      setXmlText(text); setLoading(true); setErr(''); setEmitRes(null); setSalvoId(null);
      try {
        const r = await api.post('/devolucao/preview', { xml: text });
        const pv = r.data.data;
        setPrev(pv);
        setItems((pv.itens || []).map((it: any) => ({ ...it, sel: true, qtd: Number(it.quantidade) })));
        setPct(100);
        // Espécie e marca vêm da origem (não mudam); quantidade e pesos ficam VAZIOS de
        // propósito — são o que o operador pesou e contou, não o que o fornecedor mandou.
        const vo = pv.volumes_origem || {};
        // A transportadora que TROUXE costuma ser a que volta buscar — vem preenchida para não
        // digitar CNPJ à mão (é onde nasce erro de digitação), e é editável.
        const to = pv.transportadora_origem || {};
        setTr({
          ...VAZIO_TR, esp: vo.esp || '', marca: vo.marca || '',
          transportadora_nome: to.nome || '', transportadora_documento: to.documento || '',
          transportadora_ie: to.ie || '', transportadora_endereco: to.endereco || '',
          transportadora_municipio: to.municipio || '', transportadora_uf: to.uf || '',
        });
      } catch (ex: any) { setErr(ex?.response?.data?.message || 'XML inválido.'); setPrev(null); setItems([]); }
      finally { setLoading(false); }
    };
    rd.readAsArrayBuffer(f);
  }

  const aplicarPct = (p: number) => {
    setPct(p);
    setItems((arr) => arr.map((it) => ({ ...it, qtd: Number((Number(it.quantidade) * p / 100).toFixed(4)) })));
  };

  // ── Composição EXATA da nota (18/08: o rodapé mostrava só mercadoria + ST e omitia o IPI
  //    devolvido — número plausível e errado. A SEFAZ valida vNF = vProd + vST + vIPIDevol (a ST vai nos campos de ST, não em vOutro).)
  const selecionados = items.filter((i) => i.sel && Number(i.qtd) > 0);
  const frac = (i: any) => (Number(i.quantidade) ? Number(i.qtd) / Number(i.quantidade) : 0);
  const vMerc = selecionados.reduce((a, i) => a + Number(i.valor_total || 0) * frac(i), 0);
  const vST = selecionados.reduce((a, i) => a + Number(i.vST || 0) * frac(i), 0);
  const vIPI = selecionados.reduce((a, i) => a + Number(i.vIPI || 0) * frac(i), 0);
  const vNF = vMerc + vST + vIPI;
  const totalOrigem = Number(prev?.totais?.vNF || 0);
  const devolveTudo = selecionados.length === items.length && items.every((i) => Number(i.qtd) === Number(i.quantidade));

  const semCfop = selecionados.filter((i) => !String(i.cfop_devolucao || '').trim());
  const podeSalvar = !!prev && selecionados.length > 0 && semCfop.length === 0;

  async function salvar(): Promise<string | null> {
    const sel = selecionados.map((i) => ({ numero_item: i.numero_item, quantidade: Number(i.qtd), cfop_manual: i.cfop_devolucao }));
    setSv(true); setErr('');
    try {
      // Editar rascunho = regravar: apaga o anterior e cria de novo. Devolução é documento
      // curto (uma nota de origem), então regravar é mais simples e seguro que diffar itens.
      if (salvoId) { try { await api.delete(`/devolucao/${salvoId}`); } catch { /* já emitida → o backend barra */ } }
      const c = await api.post('/devolucao', { xml: xmlText, itens: sel, observacoes: obs, transporte: tr });
      const novo = c.data.data.id;
      setSalvoId(novo);
      return novo;
    } catch (ex: any) { setErr(ex?.response?.data?.message || 'Erro ao salvar.'); return null; }
    finally { setSv(false); }
  }

  async function salvarESair() { const v = await salvar(); if (v) onSaved(); }

  async function conferir() {
    const v = salvoId || await salvar();
    if (v) onDanfe(v);
  }

  async function emitir() {
    const v = salvoId || await salvar();
    if (!v) return;
    if (!confirm('Transmitir esta devolução à SEFAZ?\n\nÉ fato fiscal — depois só se desfaz por cancelamento, que tem prazo.')) return;
    setEmitindo(true); setErr('');
    try {
      const e = await api.post(`/devolucao/${v}/emitir`, {});
      setEmitRes(e.data.data);
      if (e.data.data?.emitida) setTimeout(onSaved, 2000);
    } catch (ex: any) { setErr(ex?.response?.data?.message || 'Erro ao emitir.'); }
    finally { setEmitindo(false); }
  }

  const GC = '26px 34px 1fr 76px 78px 84px 96px 92px';
  const th: React.CSSProperties = { fontSize: 9, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, padding: '16px 32px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
          <Ico d={I.volta} size={20} color={G.mustard} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>
              {id ? 'Editar rascunho' : 'Nova Devolução'}
            </h1>
            {prev && (
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,.55)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                devolvendo a NF-e {prev.numero}/{prev.serie} de {prev.fornecedor?.nome}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 9, flex: 'none' }}>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.22)' }}>
            <Ico d={I.x} size={15} /> Fechar
          </button>
          <button onClick={conferir} disabled={!podeSalvar || sv} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.35)', opacity: podeSalvar ? 1 : .45 }}>
            <Ico d={I.olho} size={15} /> Conferir DANFE
          </button>
          <button data-atalho="salvar" onClick={salvarESair} disabled={!podeSalvar || sv} style={{ ...btnSec, background: 'rgba(255,255,255,.10)', color: '#fff', borderColor: 'rgba(255,255,255,.3)', opacity: podeSalvar ? 1 : .45 }}>
            <Ico d={I.save} size={15} /> {sv ? 'Salvando…' : 'Salvar rascunho'}
          </button>
          <button onClick={emitir} disabled={!podeSalvar || emitindo || emitRes?.emitida}
            style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: (podeSalvar && !emitindo) ? 1 : .45 }}>
            <Ico d={I.send} size={14} color="#1E2D3D" /> {emitindo ? 'Transmitindo…' : 'Emitir'}
          </button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 32px 40px' }}>
        <div style={{ maxWidth: 1320, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>

          {err && <Aviso tom="erro">{err}</Aviso>}

          {emitRes && (
            <div style={{
              background: emitRes.emitida ? 'rgba(61,215,151,.10)' : 'rgba(242,96,107,.10)',
              border: `1px solid ${emitRes.emitida ? G.green : G.red}`, borderRadius: 10, padding: '13px 16px', fontSize: 13,
            }}>
              <div style={{ fontWeight: 700, color: emitRes.emitida ? G.green : G.red, marginBottom: 4 }}>
                {emitRes.emitida ? `✓ Devolução AUTORIZADA — NF-e ${emitRes.numero}` : `Rejeitada (cStat ${emitRes.codigo})`}
              </div>
              <div style={{ color: G.text }}>{emitRes.motivo}</div>
              {emitRes.chave && <div style={{ fontFamily: mono, fontSize: 11, color: G.muted, marginTop: 5, wordBreak: 'break-all' }}>{emitRes.chave}</div>}
              {emitRes.orientacao && (
                <div style={{ marginTop: 9, paddingTop: 9, borderTop: `1px solid ${G.hairline}`, lineHeight: 1.55 }}>
                  <b>Como resolver:</b> {emitRes.orientacao}
                </div>
              )}
              {emitRes.faltando?.length > 0 && (
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>{emitRes.faltando.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>
              )}
            </div>
          )}

          {!id && (
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <label style={{ ...lbl, flex: '1 1 340px' }}>
                XML da nota a devolver (NF-e recebida do fornecedor)
                <input type="file" accept=".xml,application/xml,text/xml" onChange={onFile} style={{ ...inp, padding: 7 }} />
              </label>
              <label style={{ ...lbl, flex: '0 0 140px' }}>
                (%) a devolver
                <input type="number" step="any" value={pct} onChange={(e) => aplicarPct(Number(e.target.value))}
                  disabled={!items.length} style={{ ...inp, fontFamily: mono }} />
              </label>
            </div>
          )}

          {loading && <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Lendo o XML…</div>}

          {prev && (
            <>
              {!prev.destinatario_confere && (
                <Aviso tom="erro">
                  Esta NF-e foi destinada ao CNPJ {prev.destinatario_cnpj}, que não é o desta empresa.
                  Não se devolve mercadoria que não se comprou — confira o arquivo.
                </Aviso>
              )}
              {prev.ja_devolvida?.length > 0 && !id && (
                <Aviso tom="atencao">
                  Já existe devolução gravada para esta nota{prev.ja_devolvida[0].numero_nfe ? ` (NF-e ${prev.ja_devolvida[0].numero_nfe})` : ''}.
                  Emitir de novo criaria uma segunda devolução da mesma mercadoria.
                </Aviso>
              )}
              {prev.divergencias?.length > 0 && (
                <Aviso tom="erro">
                  A soma dos itens não bate com os totais do XML: {prev.divergencias.map((d: any) => `${d.campo} dif ${d.dif}`).join(' · ')}.
                  Emitir assim produziria devolução com imposto errado.
                </Aviso>
              )}
              {semCfop.length > 0 && (
                <Aviso tom="atencao">
                  {semCfop.length} item(ns) selecionado(s) sem CFOP de devolução. Preencha na coluna
                  <b> CFOP DEV.</b> — o sistema não escolhe por você quando não tem mapa para a origem.
                </Aviso>
              )}

              {/* ── Cabeçalho da nota de origem ─────────────────────────────────────── */}
              <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ padding: '10px 16px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ ...th, color: G.accent }}>Nota de origem</span>
                  <span style={{ fontSize: 11, color: G.subtle, fontFamily: mono }}>{prev.chave}</span>
                </div>
                <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap', padding: '13px 16px' }}>
                  <Campo t="Fornecedor" v={prev.fornecedor?.nome} sub={`${prev.fornecedor?.municipio || ''} · ${prev.fornecedor?.uf || ''}`} largo />
                  <Campo t="NF-e" v={`${prev.numero}/${prev.serie}`} sub={String(prev.dhEmi || '').slice(0, 10)} />
                  <Campo t="Operação" v={prev.interestadual ? 'Interestadual' : 'Interna'} sub={prev.natOp} />
                  <Campo t="Total" v={fmtBRL(prev.totais?.vNF)} />
                  <Campo t="ST retida" v={fmtBRL(prev.totais?.vST)} destaque={Number(prev.totais?.vST) > 0} />
                  <Campo t="IPI" v={fmtBRL(prev.totais?.vIPI)} />
                </div>
              </div>

              {/* ── Itens ───────────────────────────────────────────────────────────── */}
              <div style={{ border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', background: G.card }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderBottom: `1px solid ${G.border}` }}>
                  <span style={{ ...th, color: G.accent }}>Itens a devolver</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => setItems((a) => a.map((x) => ({ ...x, sel: true })))} style={{ ...btnSec, padding: '4px 10px', fontSize: 11 }}>Marcar todos</button>
                    <button onClick={() => setItems((a) => a.map((x) => ({ ...x, sel: false })))} style={{ ...btnSec, padding: '4px 10px', fontSize: 11 }}>Desmarcar</button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, padding: '8px 16px', borderBottom: `1px solid ${G.border}`, ...th }}>
                  <span>✓</span><span>Item</span><span>Descrição</span><span>CFOP orig.</span>
                  <span>CFOP dev.</span><span style={{ textAlign: 'right' }}>Comprado</span>
                  <span style={{ textAlign: 'right' }}>ST retida</span><span style={{ textAlign: 'right' }}>Devolver</span>
                </div>
                <div style={{ maxHeight: '44vh', overflowY: 'auto' }}>
                  {items.map((it, idx) => {
                    const semMapa = !String(it.cfop_devolucao || '').trim();
                    const comST = Number(it.vST) > 0;
                    return (
                      <div key={idx} style={{
                        display: 'grid', gridTemplateColumns: GC, gap: 8, alignItems: 'center',
                        padding: '7px 16px', borderBottom: `1px solid ${G.hairline}`,
                        background: it.sel ? (idx % 2 ? 'rgba(255,255,255,.015)' : 'transparent') : 'transparent',
                        opacity: it.sel ? 1 : .42,
                      }}>
                        <input type="checkbox" checked={it.sel} onChange={(e) => setItems((a) => a.map((x, i) => i === idx ? { ...x, sel: e.target.checked } : x))} />
                        <span style={{ fontFamily: mono, fontSize: 11, color: G.subtle }}>{it.numero_item}</span>
                        <span style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={`${it.codigo} · ${it.descricao} · NCM ${it.ncm}`}>
                          {it.descricao}
                          {comST && <span style={{ marginLeft: 7, padding: '1px 6px', borderRadius: 99, background: 'rgba(255,210,0,.14)', color: G.mustard, fontSize: 9, fontWeight: 700 }}>ST</span>}
                        </span>
                        <span style={{ fontFamily: mono, fontSize: 11, color: G.muted }}>{it.cfop_origem}</span>
                        {/* CFOP editável: a regra varia por UF e quem decide é o operador.
                            O sistema sugere pelo mapa, nunca impõe. */}
                        <input value={it.cfop_devolucao || ''} disabled={!it.sel}
                          onChange={(e) => setItems((a) => a.map((x, i) => i === idx ? { ...x, cfop_devolucao: e.target.value } : x))}
                          placeholder="?" title={semMapa ? 'Sem mapa para o CFOP de origem — informe manualmente' : undefined}
                          style={{ ...inp, padding: '4px 6px', fontFamily: mono, fontSize: 11, borderColor: (it.sel && semMapa) ? G.red : G.border }} />
                        <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 11, color: G.subtle }}>
                          {Number(it.quantidade).toLocaleString('pt-BR')} <span style={{ fontSize: 9 }}>{it.unidade}</span>
                        </span>
                        <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 10.5, color: comST ? G.mustard : G.subtle }}>
                          {comST ? fmtBRL(it.vST) : '—'}
                        </span>
                        <input type="number" step="any" value={it.qtd} disabled={!it.sel}
                          onChange={(e) => setItems((a) => a.map((x, i) => i === idx
                            ? { ...x, qtd: Math.max(0, Math.min(Number(e.target.value) || 0, Number(x.quantidade))) } : x))}
                          style={{ ...inp, padding: '4px 6px', textAlign: 'right', fontFamily: mono }} />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ── TRANSPORTE ────────────────────────────────────────────────────────
                  Bloco criado em 21/08 depois de a ASTRA devolver a 1ª nota pedindo carta de
                  correção por frete, peso bruto e volume. Antes a nota saía com modFrete fixo
                  em 0 (remetente) e sem grupo de volumes nenhum. */}
              <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ padding: '10px 16px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ ...th, color: G.accent }}>Transporte e volumes</span>
                  <span style={{ fontSize: 10.5, color: G.subtle }}>o que efetivamente volta — não é o que veio na nota de origem</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, padding: '13px 16px' }}>
                  <label style={lbl}>Frete por conta de
                    <select value={tr.modFrete} onChange={(e) => setT('modFrete', e.target.value)} style={inp}>
                      <option value="1">1 — Destinatário</option>
                      <option value="0">0 — Remetente (emitente)</option>
                      <option value="2">2 — Terceiros</option>
                      <option value="3">3 — Transporte próprio (rem.)</option>
                      <option value="4">4 — Transporte próprio (dest.)</option>
                      <option value="9">9 — Sem transporte</option>
                    </select>
                  </label>
                  <label style={lbl}>Qtd. de volumes (caixas)
                    <input type="number" value={tr.qVol} onChange={(e) => setT('qVol', e.target.value)}
                      placeholder="nº de caixas" style={{ ...inp, fontFamily: mono }} />
                  </label>
                  <label style={lbl}>Espécie
                    <input value={tr.esp} onChange={(e) => setT('esp', e.target.value)} placeholder="CAIXA PAPELAO" style={inp} />
                  </label>
                  <label style={lbl}>Marca
                    <input value={tr.marca} onChange={(e) => setT('marca', e.target.value)} style={inp} />
                  </label>
                  <label style={lbl}>Peso bruto (kg)
                    <input type="number" step="any" value={tr.pesoB} onChange={(e) => setT('pesoB', e.target.value)}
                      placeholder="soma das caixas" style={{ ...inp, fontFamily: mono }} />
                  </label>
                  <label style={lbl}>Peso líquido (kg)
                    <input type="number" step="any" value={tr.pesoL} onChange={(e) => setT('pesoL', e.target.value)}
                      style={{ ...inp, fontFamily: mono }} />
                  </label>
                </div>
                {(!tr.qVol || !tr.pesoB) && (
                  <div style={{ padding: '0 16px 12px', fontSize: 11.5, color: G.mustard }}>
                    ⚠ Sem quantidade de volumes e peso bruto a nota sai incompleta — foi exatamente
                    o que gerou o pedido de carta de correção da ASTRA.
                  </div>
                )}

                {/* ── QUEM LEVA (31/08) ───────────────────────────────────────────────
                    A faixa TRANSPORTADOR do espelho saía em branco, e é esse espelho que vai
                    para o fornecedor. Vem sugerido da nota de origem: na coleta reversa quase
                    sempre é a mesma transportadora que volta buscar. */}
                {tr.modFrete !== '9' && (
                  <>
                    <div style={{ padding: '4px 16px 0', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span style={{ ...th, color: G.accent }}>Transportadora e veículo</span>
                      <span style={{ fontSize: 10.5, color: G.subtle }}>sai na faixa TRANSPORTADOR do DANFE — sugerida a partir da nota de origem</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, padding: '10px 16px 14px' }}>
                      <label style={{ ...lbl, gridColumn: 'span 2' }}>Nome / razão social
                        <input value={tr.transportadora_nome} onChange={(e) => setT('transportadora_nome', e.target.value)}
                          maxLength={60} placeholder="quem vai buscar a mercadoria" style={inp} />
                      </label>
                      <label style={lbl}>CNPJ / CPF
                        <input value={tr.transportadora_documento} onChange={(e) => setT('transportadora_documento', e.target.value)}
                          style={{ ...inp, fontFamily: mono }} />
                      </label>
                      <label style={lbl}>Inscrição estadual
                        <input value={tr.transportadora_ie} onChange={(e) => setT('transportadora_ie', e.target.value)}
                          maxLength={14} style={{ ...inp, fontFamily: mono }} />
                      </label>
                      <label style={{ ...lbl, gridColumn: 'span 2' }}>Endereço
                        <input value={tr.transportadora_endereco} onChange={(e) => setT('transportadora_endereco', e.target.value)}
                          maxLength={60} style={inp} />
                      </label>
                      <label style={lbl}>Município
                        <input value={tr.transportadora_municipio} onChange={(e) => setT('transportadora_municipio', e.target.value)}
                          maxLength={60} style={inp} />
                      </label>
                      <label style={lbl}>UF
                        <input value={tr.transportadora_uf} onChange={(e) => setT('transportadora_uf', e.target.value.toUpperCase().slice(0, 2))}
                          maxLength={2} style={{ ...inp, fontFamily: mono, textTransform: 'uppercase' }} />
                      </label>
                      <label style={lbl}>Placa do veículo
                        <input value={tr.veiculo_placa} onChange={(e) => setT('veiculo_placa', e.target.value.toUpperCase())}
                          maxLength={8} placeholder="ABC1D23" style={{ ...inp, fontFamily: mono, textTransform: 'uppercase' }} />
                      </label>
                      <label style={lbl}>UF da placa
                        <input value={tr.veiculo_uf} onChange={(e) => setT('veiculo_uf', e.target.value.toUpperCase().slice(0, 2))}
                          maxLength={2} style={{ ...inp, fontFamily: mono, textTransform: 'uppercase' }} />
                      </label>
                      <label style={lbl}>Código ANTT (RNTRC)
                        <input value={tr.veiculo_rntrc} onChange={(e) => setT('veiculo_rntrc', e.target.value)}
                          maxLength={20} style={{ ...inp, fontFamily: mono }} />
                      </label>
                    </div>
                  </>
                )}
              </div>

              {/* 31/08: as observações iam para RESERVADO AO FISCO — caixa que o destinatário
                  não lê. Agora vão para INFORMAÇÕES COMPLEMENTARES, que é o campo do
                  fornecedor. A referência à nota de origem o sistema escreve sozinho. */}
              <label style={lbl}>Observações para o fornecedor (saem em INFORMAÇÕES COMPLEMENTARES do DANFE)
                <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2}
                  placeholder="ex.: mercadoria avariada no transporte · coleta agendada para 27/08"
                  style={{ ...inp, resize: 'vertical' }} />
              </label>

              {/* ── Composição da nota — exatamente o que a SEFAZ vai validar ────────── */}
              <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '14px 18px' }}>
                <div style={{ ...th, color: G.accent, marginBottom: 10 }}>Composição da NF-e de devolução</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-end' }}>
                  <Linha t="Mercadoria (vProd)" v={vMerc} />
                  <Op>+</Op>
                  <Linha t="ST retida (vST)" v={vST} cor={vST > 0 ? G.mustard : undefined} />
                  <Op>+</Op>
                  <Linha t="IPI devolvido" v={vIPI} cor={vIPI > 0 ? G.mustard : undefined} />
                  <Op>=</Op>
                  <div>
                    <div style={{ ...th, color: G.subtle }}>Total da nota (vNF)</div>
                    <div style={{ fontSize: 21, fontWeight: 800, color: G.green, fontFamily: mono }}>{fmtBRL(vNF)}</div>
                  </div>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 11.5, color: G.muted }}>{selecionados.length} de {items.length} itens</div>
                    {devolveTudo && Math.abs(vNF - totalOrigem) < 0.02 && (
                      <div style={{ fontSize: 11.5, color: G.green, fontWeight: 700 }}>✓ bate com o total da origem</div>
                    )}
                    {devolveTudo && Math.abs(vNF - totalOrigem) >= 0.02 && (
                      <div style={{ fontSize: 11.5, color: G.red, fontWeight: 700 }}>
                        ⚠ devolução total, mas difere da origem em {fmtBRL(vNF - totalOrigem)}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: G.subtle, lineHeight: 1.55, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${G.hairline}` }}>
                  O ICMS-ST retido é reproduzido nos campos de ST da nota (base, alíquota e valor), com o CST da
                  origem preservado — o total é o mesmo, muda só a classificação. O IPI devolvido vai no grupo
                  próprio e compõe o total (vNF = vProd + vST + IPI devolvido) — é a fórmula que a SEFAZ confere
                  (rejeição 610).
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Campo({ t, v, sub, destaque, largo }: { t: string; v: any; sub?: string; destaque?: boolean; largo?: boolean }) {
  return (
    <div style={{ minWidth: largo ? 240 : undefined }}>
      <div style={{ fontSize: 9.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle }}>{t}</div>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: destaque ? G.mustard : G.text }}>{v || '—'}</div>
      {sub && <div style={{ fontSize: 10.5, color: G.muted }}>{sub}</div>}
    </div>
  );
}
function Linha({ t, v, cor }: { t: string; v: number; cor?: string }) {
  return (
    <div>
      <div style={{ fontSize: 9.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle }}>{t}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: cor || G.text, fontFamily: mono }}>{fmtBRL(v)}</div>
    </div>
  );
}
const Op = ({ children }: { children: React.ReactNode }) => (
  <span style={{ fontSize: 17, color: G.subtle, paddingBottom: 3 }}>{children}</span>
);
function Aviso({ tom, children }: { tom: 'erro' | 'atencao'; children: React.ReactNode }) {
  const erro = tom === 'erro';
  return (
    <div style={{
      display: 'flex', gap: 10, alignItems: 'flex-start',
      background: erro ? 'rgba(242,96,107,.11)' : 'rgba(255,210,0,.10)',
      border: `1px solid ${erro ? 'rgba(242,96,107,.35)' : 'rgba(255,210,0,.3)'}`,
      color: erro ? G.red : G.mustard, padding: '10px 14px', borderRadius: 10, fontSize: 12.5, lineHeight: 1.5,
    }}>
      <Ico d={I.alerta} size={15} />
      <span style={{ color: G.text }}>{children}</span>
    </div>
  );
}
