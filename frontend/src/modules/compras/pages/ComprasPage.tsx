import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import { FundoHero } from '@/shared/components/IdentidadeFundo';

// 11/12/2026 — identidade nova (`.id-raiz`), classes `idm-`/`idc-`/`ide-` de identidade.css.
const G = { text: 'var(--id-texto)', muted: 'var(--id-texto-3)', green: 'var(--id-ok)', red: 'var(--id-risco)', aviso: 'var(--id-aviso)' };
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', eye: '<path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  sync: '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
};
const onlyDigits = (s: string) => String(s || '').replace(/\D/g, '');
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const readFile = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsText(f, 'utf-8'); });
const TOKEN = () => localStorage.getItem('ae_token');

type Opt = { id: number; codigo?: string; descricao: string; tipo?: string };
const mono = 'var(--id-f-tecnica)';

function VerModal({ id, onClose }: { id: number; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [pe, setPe] = useState('0'); const [savingPe, setSavingPe] = useState(false);
  const [ca, setCa] = useState('0');   // custo adicional rateado entre os itens (03/09/2026)
  function carregar() { api.get(`/compras/notas/${id}`).then((r) => { setD(r.data.data); setPe(String(r.data.data.percentual_acrescimo ?? 0)); setCa(String(r.data.data.custo_adicional ?? 0)); }).catch(() => {}); }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, [id]);
  async function aplicarPe() { setSavingPe(true); try { await api.put(`/compras/notas/${id}/acrescimo`, { percentual: Number(pe) || 0, custo_adicional: Number(ca) || 0 }); carregar(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); } finally { setSavingPe(false); } }
  const totCusto = (d?.itens || []).reduce((s: number, i: any) => s + Number(i.valor_total || 0), 0);
  const totVenda = (d?.itens || []).reduce((s: number, i: any) => s + Number(i.valor_venda_total || 0), 0);
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div className="id-cartao ide-janela" style={{ padding: 24, width: 760, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 className="id-titulo" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: G.text }}>NF-e {d?.numero} · {d?.emitente_nome || d?.fornecedor_nome}</h3>
          <button data-atalho="fechar" className="id-icone" aria-label="Fechar" onClick={onClose} style={{ color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        {!d ? <div style={{ color: G.muted, padding: 20 }}>Carregando…</div> : (
          <>
            <div className="ide-quatro" style={{ fontSize: 12.5, marginBottom: 16 }}>
              <div><div className="idl-rotulo">Chave</div><div style={{ color: G.text, fontFamily: mono, fontSize: 12, wordBreak: 'break-all' }}>{d.chave}</div></div>
              <div><div className="idl-rotulo">Emissão</div><div style={{ color: G.text }}>{dBR(d.data_emissao)}</div></div>
              <div><div className="idl-rotulo">Valor total</div><div style={{ color: G.text, fontWeight: 700 }}>{fmtBRL(d.valor_total)}</div></div>
              <div><div className="idl-rotulo">Origem</div><div style={{ color: G.text }}>{d.origem}</div></div>
            </div>
            {/* ── COMPOSIÇÃO DO CUSTO (03/09/2026) ────────────────────────────────────────
                O operador rateava frete/IPI à mão antes de aplicar a margem, porque o sistema
                aplicava a margem sobre o valor do produto PURO. Agora o custo adicional é um
                campo: nasce com o que o XML trouxe e é editável — houve o caso do caminhão que
                quebrou no trajeto, e a manutenção não está em XML nenhum.
                A conta fica ABERTA na tela: quem confere precisa ver de onde saiu o preço. */}
            <div style={{ marginBottom: 12, padding: '12px 14px', border: '1px solid var(--id-borda)', borderRadius: 12, background: 'var(--id-cartao-2)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <div><div className="idl-rotulo">Custo adicional (frete, IPI, etc.)</div>
                  <input type="number" step="0.01" min="0" value={ca} onChange={(e) => setCa(e.target.value)}
                    className="idl-campo" style={{ width: 140 }} title="Rateado entre os itens proporcionalmente ao valor, antes de aplicar a margem" />
                </div>
                <div><div className="idl-rotulo">% acréscimo (margem export)</div>
                  <input type="number" step="0.01" min="0" value={pe} onChange={(e) => setPe(e.target.value)} className="idl-campo" style={{ width: 120 }} /></div>
                <button className="id-btn id-btn--marca" onClick={aplicarPe} disabled={savingPe}>{savingPe ? 'Aplicando…' : 'Aplicar'}</button>
                {/* Só aparece quando o valor FOI alterado: botão que não faz nada é ruído. */}
                {Number(ca) !== Number(d.custo_adicional_xml ?? 0) && (
                  <button onClick={() => setCa(String(d.custo_adicional_xml ?? 0))}
                    className="id-btn id-btn--sec"
                    title={`A nota trouxe ${fmtBRL(d.custo_adicional_xml)}`}>usar o valor da nota</button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 18, marginTop: 10, fontSize: 12, flexWrap: 'wrap', alignItems: 'baseline' }}>
                <span style={{ color: G.muted }}>Produtos <b style={{ color: G.text }}>{fmtBRL(d.valor_produtos)}</b></span>
                <span style={{ color: G.muted }}>+ adicional <b style={{ color: G.text }}>{fmtBRL(Number(ca) || 0)}</b></span>
                <span style={{ color: G.muted }}>= custo final <b style={{ color: G.text }}>{fmtBRL(Number(d.valor_produtos || 0) + (Number(ca) || 0))}</b></span>
                <span style={{ marginLeft: 'auto', color: G.green, fontWeight: 700 }}>Venda {fmtBRL(totVenda)}</span>
              </div>
              {Number(d.custo_adicional_xml) > 0 && Number(d.custo_adicional) !== Number(d.custo_adicional_xml) && (
                <div style={{ marginTop: 6, fontSize: 12, color: G.aviso }}>
                  A nota trouxe {fmtBRL(d.custo_adicional_xml)} de despesas; o custo em uso é {fmtBRL(d.custo_adicional)}.
                </div>
              )}
            </div>
            <div style={{ fontSize: 12, color: G.muted, marginBottom: 6 }}>Itens · custo, valor de venda e saldo em estoque (kg/un)</div>
            <DataGrid
              rows={d.itens || []} rowKey={(i: any) => i.id}
              columns={[
                { key: 'numero_item', label: '#', width: 48 },
                { key: 'descricao', label: 'Descrição', render: (i: any) => <span style={{ color: G.text }}>{i.descricao}</span> },
                { key: 'ncm', label: 'NCM', mono: true, render: (i: any) => i.ncm || '—' },
                { key: 'cfop', label: 'CFOP', render: (i: any) => i.cfop || '—' },
                { key: 'quantidade', label: 'Qtd', align: 'right', sortValue: (i: any) => Number(i.quantidade), render: (i: any) => Number(i.quantidade).toLocaleString('pt-BR') },
                { key: 'unidade', label: 'Un' },
                { key: 'marca', label: 'Marca', width: 130, sortValue: (i: any) => i.marca || '', render: (i: any) => (
                  <input defaultValue={i.marca || ''} maxLength={60} placeholder={i.marca_efetiva || '—'} title="Marca do produto — sai na Fatura Agregada. Em cinza: a marca vinda do cadastro do fornecedor (ou o nome dele). Digite para sobrepor só este item."
                    onBlur={(e) => { const v = e.target.value.trim(); if (v !== (i.marca || '')) api.put(`/compras/itens/${i.id}/marca`, { marca: v }).then(() => { i.marca = v; }).catch(() => {}); }}
                    className="idl-campo ide-mini" />) },
                { key: 'valor_total', label: 'Custo', align: 'right', sortValue: (i: any) => Number(i.valor_total), render: (i: any) => fmtBRL(i.valor_total) },
                { key: 'valor_venda_total', label: 'V. Venda', align: 'right', sortValue: (i: any) => Number(i.valor_venda_total), render: (i: any) => <span style={{ color: G.green, fontWeight: 700 }}>{fmtBRL(i.valor_venda_total)}</span> },
                { key: 'qtd_em_estoque', label: 'Estoque', align: 'right', sortValue: (i: any) => Number(i.qtd_em_estoque), render: (i: any) => (i.qtd_em_estoque != null ? <span style={{ color: G.text, fontWeight: 600 }}>{Number(i.qtd_em_estoque).toLocaleString('pt-BR')}</span> : '—') },
              ]}
            />
            <div style={{ marginTop: 14 }}><a href={`/api/compras/notas/${id}/xml`} onClick={(e) => { e.preventDefault(); fetch(`/api/compras/notas/${id}/xml`, { headers: { Authorization: `Bearer ${TOKEN()}` } }).then((r) => r.blob()).then((b) => { const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${d.chave}.xml`; a.click(); URL.revokeObjectURL(u); }); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: G.muted, textDecoration: 'none', cursor: 'pointer' }}><Ico d={I.dl} size={14} /> Baixar XML (snapshot)</a></div>
          </>
        )}
      </div>
    </div>
  );
}

export function ComprasPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [ver, setVer] = useState<number | null>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  // 03/09/2026: a margem nasce com o padrão da empresa (Configurações › Dados gerais) porque o
  // operador esquecia de informar — e nota com margem 0 vende pelo preço de custo.
  const [pctAcr, setPctAcr] = useState('');
  // Sem margem (> 0) o XML não entra: o valor de venda sairia igual ao de compra.
  const faltaMargem = () => { if (Number(pctAcr) > 0) return false; setMsg(''); setErr('Informe o % de acréscimo antes de importar o XML.'); return true; };
  const [custoAdic, setCustoAdic] = useState('');   // vazio = usa o que vier no XML
  const [planos, setPlanos] = useState<Opt[]>([]); const [centros, setCentros] = useState<Opt[]>([]);
  const [plano, setPlano] = useState(''); const [centro, setCentro] = useState('');
  const [busy, setBusy] = useState(''); const [chave, setChave] = useState(''); const [chaveOpen, setChaveOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // 10/09/2026: busca/filtro — a lista trazia TODAS as notas sem filtro; em anos de operação real
  // fica impossível achar uma nota específica. Texto (número/chave/fornecedor/produto) + período.
  const [q, setQ] = useState('');
  const [dataDe, setDataDe] = useState('');
  const [dataAte, setDataAte] = useState('');

  function load(silencioso?: unknown) {
    if (silencioso !== true) setLoading(true);
    api.get('/compras/notas', { params: { q: q || undefined, data_de: dataDe || undefined, data_ate: dataAte || undefined } })
      .then((r) => setRows(r.data.data || [])).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [q, dataDe, dataAte]);
  // Vindo do MDF-e (27/11): "?chave=" abre a importação pela chave JÁ PREENCHIDA — o operador confere e confirma aqui,
  // onde a conta a pagar é criada à vista dele. Nada é importado sozinho.
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('chave')?.replace(/\D/g, '') || '';
    if (c.length === 44) { setChave(c); setChaveOpen(true); }
  }, []);
  function loadRefs() {
    api.get('/financeiro/plano-contas').then((r) => setPlanos((r.data.data || []).filter((p: Opt) => p.tipo === 'D'))).catch(() => {});
    api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {});
  }
  useRecarregarAoVoltar(() => { load(true); loadRefs(); });
  useEffect(() => { loadRefs();
    // Margem padrão da empresa. Falha silenciosa de propósito: se a rota não responder, o campo
    // fica em 0 e o operador digita — não vale travar a importação por causa de uma sugestão.
    api.get('/config/emitente').then((r) => {
      const m = Number(r.data?.data?.emitente?.margem_padrao_percentual ?? 0);
      if (m > 0) setPctAcr(String(m));
    }).catch(() => {});
  }, []);

  async function onFile(f?: File) {
    if (!f) return;
    if (faltaMargem()) { if (fileRef.current) fileRef.current.value = ''; return; }
    setErr(''); setMsg(''); setImporting(true);
    try {
      const xml = await readFile(f);
      const { data } = await api.post('/compras/importar', { xml, origem: 'MANUAL', percentual_acrescimo: Number(pctAcr) || 0, custo_adicional: custoAdic === '' ? null : Number(custoAdic) || 0, id_plano_contas: plano || null, id_centro_custo: centro || null });
      setMsg(data.message || 'Importada.'); setTimeout(() => setMsg(''), 4000); load();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao importar.'); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  async function excluir(id: number) {
    try { await api.delete(`/compras/notas/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }
  async function sincronizar() {
    setErr(''); setMsg(''); setBusy('cnpj');
    try { const { data } = await api.post('/compras/distribuicao/sincronizar', {}); setMsg(data.message || 'Sincronizado.'); setTimeout(() => setMsg(''), 6000); load(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha na busca por CNPJ.'); }
    finally { setBusy(''); }
  }
  async function buscarChave() {
    if (onlyDigits(chave).length !== 44) { setErr('A chave precisa ter 44 dígitos.'); return; }
    if (faltaMargem()) return;
    setErr(''); setMsg(''); setBusy('chave');
    try { const { data } = await api.post('/compras/consulta-chave', { chave, percentual_acrescimo: Number(pctAcr) || 0, custo_adicional: custoAdic === '' ? null : Number(custoAdic) || 0, id_plano_contas: plano || null, id_centro_custo: centro || null }); setMsg(data.message || 'Importada.'); setTimeout(() => setMsg(''), 5000); setChave(''); setChaveOpen(false); load(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha na consulta por chave.'); }
    finally { setBusy(''); }
  }
  return (
    <div className="id-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
        <header className="id-hero idm-hero">
          <FundoHero />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Exportação</div>
              <h1>Compras — Entrada de NF-e</h1>
              <p>Importa a NF-e do fornecedor → estoque (e financeiro)</p>
            </div>
            <div className="idm-hero__botoes">
              <button className="id-btn id-btn--acao" data-atalho="novo" onClick={() => { if (!faltaMargem()) fileRef.current?.click(); }} disabled={importing}><Ico d={I.upload} size={16} /> {importing ? 'Importando…' : 'Importar XML'}</button>
            </div>
          </div>
        </header>

        {/* importar */}
        <div className="ide-faixa">
          <div className="id-cartao" style={{ padding: 16 }}>
            <div className="ide-campos">
              <input ref={fileRef} type="file" accept=".xml,text/xml,application/xml" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
              <div><div className="idl-rotulo">% acréscimo (margem) *</div><input type="number" step="0.01" min="0" value={pctAcr} onChange={(e) => setPctAcr(e.target.value)} className="idl-campo" style={{ width: 120 }} title="Vem de Configurações › Dados gerais. Aplicado sobre o custo → valor de venda dos itens" /></div>
              {/* Vazio = usa o frete/IPI que vier no XML. Preenchido = manda o valor real (o caso
                  do caminhão que quebrou no trajeto, despesa que não está em nota nenhuma). */}
              <div><div className="idl-rotulo">Custo adicional</div><input type="number" step="0.01" min="0" value={custoAdic} onChange={(e) => setCustoAdic(e.target.value)} placeholder="do XML" className="idl-campo" style={{ width: 120 }} title="Frete, IPI e outras despesas que compõem o custo. Vazio = usa o que vier no XML. Rateado entre os itens antes da margem." /></div>
              <div style={{ flex: '1 1 180px', maxWidth: 300 }}><div className="idl-rotulo">Plano de contas (a pagar)</div><select value={plano} onChange={(e) => setPlano(e.target.value)} className="idl-campo"><option value="">—</option>{planos.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.descricao}</option>)}</select></div>
              <div style={{ flex: '1 1 150px', maxWidth: 240 }}><div className="idl-rotulo">Centro de custo</div><select value={centro} onChange={(e) => setCentro(e.target.value)} className="idl-campo"><option value="">—</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.descricao}</option>)}</select></div>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="id-btn id-btn--sec" onClick={sincronizar} disabled={!!busy} title="Buscar NF-e emitidas contra o nosso CNPJ na SEFAZ (ACBr distribuição)"><Ico d={I.sync} size={15} /> {busy === 'cnpj' ? 'Buscando…' : 'Buscar XMLs (CNPJ)'}</button>
                <button className="id-btn id-btn--sec" onClick={() => setChaveOpen((o) => !o)} disabled={!!busy} title="Consultar uma NF-e pela chave de acesso"><Ico d={I.key} size={15} /> Por chave</button>
              </div>
            </div>
            {chaveOpen && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <input value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Chave de acesso da NF-e (44 dígitos)" maxLength={54} className="idl-campo" style={{ flex: '1 1 260px', width: 'auto', fontFamily: mono }} />
                <button className="id-btn id-btn--marca" onClick={buscarChave} disabled={busy === 'chave'}>{busy === 'chave' ? 'Buscando…' : 'Buscar e importar'}</button>
              </div>
            )}
            {msg && <div role="status" style={{ marginTop: 12 }}><span className="id-situ id-situ--ok" style={{ height: 'auto', minHeight: 24, padding: '3px 10px', whiteSpace: 'normal' }}>✓ {msg}</span></div>}
            {err && <div role="alert" style={{ marginTop: 12, color: G.red, fontSize: 13 }}>⚠ {err}</div>}
          </div>
        </div>

        {/* busca/filtro */}
        <div className="idc-barra" style={{ alignItems: 'flex-end' }}>
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
            <div className="idl-rotulo">Buscar</div>
            <span style={{ position: 'absolute', left: 11, bottom: 12, color: G.muted, display: 'flex' }}><Ico d={I.search} size={14} /></span>
            <input data-atalho="busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nº, chave, fornecedor ou produto…" className="idl-campo" style={{ paddingLeft: 32 }} />
          </div>
          <div><div className="idl-rotulo">De</div><input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} className="idl-campo" /></div>
          <div><div className="idl-rotulo">Até</div><input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} className="idl-campo" /></div>
          {(q || dataDe || dataAte) && (
            <button className="id-btn id-btn--fantasma" onClick={() => { setQ(''); setDataDe(''); setDataAte(''); }}><Ico d={I.x} size={13} /> Limpar</button>
          )}
        </div>

        {/* lista */}
        <div className="idm-corpo ide-corpo">
          <div className="id-cartao idm-quadro idc-quadro">
            <DataGrid
              rows={rows} loading={loading} rowKey={(n: any) => n.id} fill actionsWidth={190}
              emptyText={q || dataDe || dataAte ? 'Nenhuma nota encontrada com esse filtro.' : 'Nenhuma nota de entrada. Importe o primeiro XML acima.'}
              columns={[
                { key: 'data_emissao', label: 'Emissão', render: (n: any) => dBR(n.data_emissao) },
                { key: 'numero', label: 'NF-e', render: (n: any) => `${n.numero}${n.serie ? '/' + n.serie : ''}` },
                { key: 'fornecedor_nome', label: 'Fornecedor', sortValue: (n: any) => n.fornecedor_nome || n.emitente_nome, render: (n: any) => n.fornecedor_nome || n.emitente_nome || '—' },
                { key: 'valor_total', label: 'Valor', align: 'right', sortValue: (n: any) => Number(n.valor_total), render: (n: any) => fmtBRL(n.valor_total) },
                { key: 'itens', label: 'Itens', align: 'right' },
                { key: 'origem', label: 'Origem', render: (n: any) => <span className="id-situ id-situ--neutra">{n.origem}</span> },
                { key: 'conta_pagar_id', label: 'C.Pagar', render: (n: any) => (n.conta_pagar_id ? <span style={{ color: G.green }}>✓ #{n.conta_pagar_id}</span> : <span style={{ color: G.muted }}>—</span>) },
              ]}
              acoes={(n: any) => [
                { titulo: 'Ver', icone: <Ico d={I.eye} size={15} />, onClick: () => setVer(n.id) },
                { titulo: 'Excluir', tom: 'risco', icone: <Ico d={I.trash} size={14} />, confirmar: 'Excluir?', onClick: () => excluir(n.id) },
              ]}
            />
            <div className="idm-rodape">
              <span>{loading ? 'Buscando…' : <><b>{rows.length}</b> nota(s)</>}</span>
              <span>Clique no título para ordenar · arraste a borda para ajustar a largura</span>
            </div>
          </div>
        </div>
      </div>

      {ver != null && <VerModal id={ver} onClose={() => setVer(null)} />}
    </div>
  );
}
