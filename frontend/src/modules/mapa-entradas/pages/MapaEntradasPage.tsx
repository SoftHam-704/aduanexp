import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FotoHero } from '@/shared/components/FotoHero';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// MAPA DE ENTRADAS × SAÍDAS (11/11/2026). Pergunta do operador: "como verifico as notas de entrada que já
// foram exportadas?". Modelo: Mapa de Pedidos do RepOne v2 — período (atalhos + De/Até), filtro opcional,
// uma frase de leitura, situação com contadores, clique na nota abre os itens ao lado, Excel do que está
// na tela. Valores da nota em R$ ponderados (o backend explica o porquê); quantidade só no detalhe.

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)', hairline: 'var(--ae-hairline, rgba(255,255,255,.06))',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', input: 'var(--ae-input-bg, rgba(2,15,28,.5))',
  mustard: '#FFD200', green: '#3DD797', red: '#F2606B', amber: '#F5B544', blue: '#6FB7FF',
  accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const inp: React.CSSProperties = { height: 32, padding: '0 9px', border: `1px solid ${G.border}`, borderRadius: 7, fontSize: 13, background: G.input, color: G.text, outline: 'none', colorScheme: 'dark' };
const rot: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 600 };
const chip = (on: boolean): React.CSSProperties => ({ height: 30, padding: '0 11px', borderRadius: 7, fontSize: 12.5, cursor: 'pointer', border: `1px solid ${on ? G.accentEdge : G.border}`, background: on ? G.accentSoft : 'transparent', color: G.text, fontWeight: on ? 700 : 500 });

const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const num = (v: any, d = 2) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: d });
const dBR = (iso?: string | null) => (iso ? iso.split('-').reverse().join('/') : '—');
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

type Periodo = 'este-mes' | 'mes-passado' | '90-dias' | 'este-ano' | 'tudo';
const PERIODOS: { id: Periodo; rotulo: string }[] = [
  { id: 'este-mes', rotulo: 'Este mês' }, { id: 'mes-passado', rotulo: 'Mês passado' },
  { id: '90-dias', rotulo: 'Últimos 90 dias' }, { id: 'este-ano', rotulo: 'Este ano' }, { id: 'tudo', rotulo: 'Todo o histórico' },
];
function intervalo(id: Periodo): { de: string; ate: string } {
  const h = new Date();
  if (id === 'este-mes') return { de: iso(new Date(h.getFullYear(), h.getMonth(), 1)), ate: iso(h) };
  if (id === 'mes-passado') return { de: iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), ate: iso(new Date(h.getFullYear(), h.getMonth(), 0)) };
  if (id === 'tudo') return { de: '2000-01-01', ate: iso(h) };
  if (id === '90-dias') { const d = new Date(h); d.setDate(d.getDate() - 89); return { de: iso(d), ate: iso(h) }; }
  return { de: iso(new Date(h.getFullYear(), 0, 1)), ate: iso(h) };
}

type Sit = 'EM_ESTOQUE' | 'PARCIAL' | 'EXPORTADA' | 'BAIXADA' | 'SEM_ITENS';
const SIT: Record<Sit, { rotulo: string; cor: string; dica: string }> = {
  EM_ESTOQUE: { rotulo: 'Em estoque', cor: G.blue, dica: 'Nada desta nota saiu ainda.' },
  PARCIAL: { rotulo: 'Parcial', cor: G.amber, dica: 'Parte já saiu (exportação ou venda interna) e parte continua em estoque.' },
  EXPORTADA: { rotulo: 'Exportada', cor: G.green, dica: 'Toda a nota saiu em NF-e de exportação.' },
  BAIXADA: { rotulo: 'Baixada', cor: G.mustard, dica: 'Zerou, com parte (ou tudo) vendida no mercado interno.' },
  SEM_ITENS: { rotulo: 'Sem itens', cor: G.muted, dica: 'Nota sem itens importados.' },
};
const FILTROS_SIT: ('TODAS' | Sit)[] = ['TODAS', 'EM_ESTOQUE', 'PARCIAL', 'EXPORTADA', 'BAIXADA'];
const LIMITES_DIAS = [60, 90, 180];

function Badge({ s }: { s: Sit }) {
  const c = SIT[s];
  return <span title={c.dica} style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 5, color: c.cor, border: `1px solid ${c.cor}55`, background: `${c.cor}14`, whiteSpace: 'nowrap' }}>{c.rotulo}</span>;
}

// Download autenticado (o JWT vive no axios): blob + <a download>, mesmo padrão do Chaveamento.
async function baixar(url: string, params: any, nome: string) {
  const r = await api.get(url, { params, responseType: 'blob' });
  const u = URL.createObjectURL(r.data as Blob);
  const a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60_000);
}

function ItensDaNota({ nota, onFechar }: { nota: any; onFechar: () => void }) {
  const [itens, setItens] = useState<any[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    setItens(null); setErro('');
    api.get(`/mapa-entradas/${nota.id}/itens`).then((r) => setItens(r.data.data || [])).catch(() => setErro('Não foi possível carregar os itens.'));
  }, [nota.id]);
  return (
    <aside style={{ width: 460, flex: 'none', borderLeft: `1px solid ${G.border}`, display: 'flex', flexDirection: 'column', minHeight: 0, background: G.card }}>
      <div style={{ padding: '12px 14px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>NF {nota.numero}{nota.serie ? `/${nota.serie}` : ''} · {dBR(nota.emissao)}</div>
          <div style={{ fontSize: 11.5, color: G.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nota.fornecedor}</div>
          <div style={{ fontSize: 10.5, color: G.muted, fontFamily: mono, marginTop: 2 }}>{nota.chave}</div>
        </div>
        <button onClick={onFechar} title="Fechar" style={{ background: 'none', border: 'none', color: G.muted, cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 14px 14px' }}>
        {erro && <div style={{ color: G.red, fontSize: 12.5 }}>{erro}</div>}
        {!itens && !erro && <div style={{ color: G.muted, fontSize: 12.5, padding: 12 }}>Carregando itens…</div>}
        {itens?.map((i) => {
          const pct = i.comprada > 0 ? (i.exportada / i.comprada) * 100 : 0;
          return (
            <div key={i.id} style={{ borderBottom: `1px solid ${G.hairline}`, padding: '9px 0' }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: G.text }}>{i.numero_item}. {i.descricao}</div>
              <div style={{ fontSize: 11, color: G.muted, marginTop: 2 }}>NCM {i.ncm || '—'} · custo {fmtBRL(i.custo)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 6, fontSize: 11.5, fontFamily: mono }}>
                <div><div style={rot}>Comprado</div>{num(i.comprada, 4)} {i.unidade}</div>
                <div><div style={rot}>Exportado</div><span style={{ color: G.green }}>{num(i.exportada, 4)}</span></div>
                <div><div style={rot}>Venda int.</div><span style={{ color: i.interna > 0 ? G.mustard : G.muted }}>{num(i.interna, 4)}</span></div>
                <div><div style={rot}>Saldo</div><span style={{ color: i.estoque > 0.0005 ? G.blue : G.muted, fontWeight: 700 }}>{num(i.estoque, 4)}</span></div>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,.08)', marginTop: 6, overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: G.green }} />
              </div>
              {i.destinos.length > 0 && (
                <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {i.destinos.map((d: any, k: number) => (
                    <div key={k} style={{ fontSize: 11, color: G.muted, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span>{d.origem === 'EXPORT' ? `NF-e ${d.nfe || '—'}${d.processo ? ` · proc. ${d.processo}` : ''}` : `Venda interna${d.nfe_venda_local ? ` · NF ${d.nfe_venda_local}` : ''}`} · {dBR(d.data)}</span>
                      <span style={{ fontFamily: mono, color: d.origem === 'EXPORT' ? G.green : G.mustard }}>{num(d.quantidade, 4)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {itens && itens.length === 0 && <div style={{ color: G.muted, fontSize: 12.5, padding: 12 }}>Esta nota não tem itens.</div>}
      </div>
    </aside>
  );
}

/**
 * `?foco=` — o painel inicial leva para cá pelo que acabou de AVISAR. Antes o link abria o período padrão
 * (últimos 90 dias), e nota vencida por prazo foi emitida há MAIS de 90 dias: ficava fora da tela. Agora:
 *   · vencidas → todo o histórico, só notas com saldo há mais de 90 dias (a hipótese do pior caso)
 *   · ate30    → todo o histórico, só saldo há mais de 60 dias (já vencidas + as que vencem em até 30 dias)
 */
const FOCOS: Record<string, { limite: number; texto: string }> = {
  vencidas: { limite: 90, texto: 'notas com saldo há mais de 90 dias (prazo do fim específico vencido, na hipótese de 90 dias)' },
  ate30: { limite: 60, texto: 'notas com saldo há mais de 60 dias (já vencidas ou que vencem em até 30 dias, na hipótese de 90 dias)' },
};

export function MapaEntradasPage() {
  const [params, setParams] = useSearchParams();
  const focoIni = FOCOS[params.get('foco') || ''] || null;
  const [foco, setFoco] = useState<{ limite: number; texto: string } | null>(focoIni);
  const [periodo, setPeriodo] = useState<Periodo | null>(focoIni ? 'tudo' : '90-dias');
  const [de, setDe] = useState(() => intervalo(focoIni ? 'tudo' : '90-dias').de);
  const [ate, setAte] = useState(() => intervalo(focoIni ? 'tudo' : '90-dias').ate);
  const [fornecedor, setFornecedor] = useState('');
  const [fornecedores, setFornecedores] = useState<any[]>([]);
  const [linhas, setLinhas] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [sit, setSit] = useState<'TODAS' | Sit>('TODAS');
  const [soAntigas, setSoAntigas] = useState(!!focoIni);
  const [limiteDias, setLimiteDias] = useState(focoIni?.limite ?? 90);
  const [termo, setTermo] = useState('');
  const [sel, setSel] = useState<any>(null);
  const [exportando, setExportando] = useState(false);

  const [recarga, setRecarga] = useState(0);
  useRecarregarAoVoltar(() => setRecarga((n) => n + 1));
  useEffect(() => { api.get('/cadastros/fornecedores').then((r) => setFornecedores(r.data.data || [])).catch(() => {}); }, [recarga]);
  const periodoValido = !!de && !!ate && de <= ate;
  useEffect(() => {
    if (!periodoValido) return;
    setLoading(true); setErro('');
    const t = setTimeout(() => {
      api.get('/mapa-entradas', { params: { de, ate, fornecedor_id: fornecedor || undefined } })
        .then((r) => { setLinhas(r.data.data || []); setMeta(r.data.meta); })
        .catch((e) => setErro(e?.response?.data?.message || 'Não foi possível montar o mapa.'))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [de, ate, fornecedor, periodoValido, recarga]);

  /** Sai do foco do painel e volta ao mapa normal (últimos 90 dias, sem filtro de saldo antigo). */
  function sairDoFoco() {
    setFoco(null); setSoAntigas(false); setLimiteDias(90);
    const i = intervalo('90-dias'); setPeriodo('90-dias'); setDe(i.de); setAte(i.ate);
    setParams({}, { replace: true });
  }
  function escolher(id: Periodo) { const i = intervalo(id); setPeriodo(id); setDe(i.de); setAte(i.ate); }

  const resumo = useMemo(() => {
    const r = { n: linhas.length, comprado: 0, exportado: 0, interno: 0, estoque: 0, por: {} as Record<string, number>, antigas: 0 };
    for (const l of linhas) {
      r.comprado += l.v_comprado; r.exportado += l.v_exportado; r.interno += l.v_interno; r.estoque += l.v_estoque;
      r.por[l.situacao] = (r.por[l.situacao] || 0) + 1;
      if (l.v_estoque > 0.005 && l.dias > limiteDias) r.antigas++;
    }
    return r;
  }, [linhas, limiteDias]);

  const lista = useMemo(() => {
    const t = termo.trim().toLowerCase();
    return linhas.filter((l) => (sit === 'TODAS' || l.situacao === sit)
      && (!soAntigas || (l.v_estoque > 0.005 && l.dias > limiteDias))
      && (!t || String(l.numero).includes(t) || String(l.chave || '').includes(t) || String(l.fornecedor || '').toLowerCase().includes(t) || String(l.saidas || '').includes(t)));
  }, [linhas, sit, soAntigas, limiteDias, termo]);

  const leitura = !resumo.n ? 'Nenhuma nota de entrada no período escolhido.'
    : `${resumo.n} nota${resumo.n > 1 ? 's' : ''} de entrada (${fmtBRL(resumo.comprado)} em custo de itens): `
      + `${fmtBRL(resumo.exportado)} já exportado (${resumo.comprado > 0 ? num((resumo.exportado / resumo.comprado) * 100, 1) : 0}%)`
      + (resumo.interno > 0.005 ? `, ${fmtBRL(resumo.interno)} vendido no mercado interno` : '')
      + ` e ${fmtBRL(resumo.estoque)} ainda em estoque.`
      + (resumo.antigas ? ` ${resumo.antigas} nota${resumo.antigas > 1 ? 's' : ''} com saldo há mais de ${limiteDias} dias.` : '');

  async function exportar() {
    setExportando(true);
    try { await baixar('/mapa-entradas/xlsx', { de, ate, fornecedor_id: fornecedor || undefined, situacao: sit === 'TODAS' ? undefined : sit }, `mapa-entradas_${de}_a_${ate}.xlsx`); }
    catch { alert('Não foi possível gerar a planilha.'); }
    finally { setExportando(false); }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 26/11/2026 — cabeçalho no padrão RepOne v2 (foto da rotina + degradê), fixo no topo; só o grid rola. */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="mapa-entradas.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Exportação · Estoque
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Mapa de Entradas × Saídas</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>O que entrou, o que já saiu em exportação ou venda interna e o que continua em estoque — nota a nota.</p>
          </div>

        </div>
      </div>

      {/* filtros */}
      <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 32px', borderBottom: `1px solid ${G.border}` }}>
        <span style={rot}>Período:</span>
        {PERIODOS.map((p) => <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => escolher(p.id)} style={chip(periodo === p.id)}>{p.rotulo}</button>)}
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={rot}>De</span>
          <input type="date" value={de} max={ate || undefined} onChange={(e) => { setDe(e.target.value); setPeriodo(null); }} style={{ ...inp, width: 138 }} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span style={rot}>Até</span>
          <input type="date" value={ate} min={de || undefined} onChange={(e) => { setAte(e.target.value); setPeriodo(null); }} style={{ ...inp, width: 138 }} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 5, marginLeft: 8 }}><span style={rot}>Fornecedor:</span>
          <select value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} style={{ ...inp, width: 260 }}>
            <option value="">Todos</option>
            {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select></label>
      </div>

      {!periodoValido ? (
        <div role="alert" style={{ flex: 1, display: 'grid', placeItems: 'center', color: G.muted, fontSize: 13.5 }}>Escolha as duas datas. A data inicial não pode ser depois da final.</div>
      ) : erro ? (
        <div role="alert" style={{ flex: 1, display: 'grid', placeItems: 'center', color: G.red, fontSize: 13.5 }}>{erro}</div>
      ) : (
        <>
          {foco && (
            <div role="status" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '8px 32px', background: 'rgba(245,158,10,.10)', borderBottom: `1px solid ${G.border}`, fontSize: 13, color: G.text, lineHeight: 1.45 }}>
              <span>Aberto pelo painel: mostrando <b>todo o histórico</b>, só {foco.texto}.</span>
              <button type="button" onClick={sairDoFoco} style={{ ...chip(false), marginLeft: 'auto' }}>Ver o mapa normal</button>
            </div>
          )}
          <div style={{ flex: 'none', padding: '9px 32px', background: 'rgba(25,182,130,.07)', borderBottom: `1px solid ${G.border}`, fontSize: 13.5, color: G.text, lineHeight: 1.45 }}>
            {loading ? 'Montando o mapa…' : leitura}
          </div>
          {meta?.truncado && (
            <div role="alert" style={{ flex: 'none', padding: '6px 32px', background: 'rgba(242,96,107,.12)', color: G.text, fontSize: 12.5 }}>
              O período tem mais de {meta.limite.toLocaleString('pt-BR')} notas e a tela traz só as primeiras. Escolha um fornecedor ou um período menor.
            </div>
          )}
          <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7, padding: '8px 32px', borderBottom: `1px solid ${G.border}` }}>
            {FILTROS_SIT.map((s) => (
              <button key={s} type="button" aria-pressed={sit === s} onClick={() => setSit(s)} style={chip(sit === s)}>
                {s === 'TODAS' ? 'Todas' : SIT[s].rotulo} <span style={{ opacity: .7, fontFamily: mono }}>{s === 'TODAS' ? resumo.n : resumo.por[s] || 0}</span>
              </button>
            ))}
            <label title="Prazo do fim específico: 90 dias para produto primário/semielaborado, 180 para manufaturado" style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 6, fontSize: 12.5, color: G.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={soAntigas} onChange={(e) => setSoAntigas(e.target.checked)} /> Só com saldo há mais de
            </label>
            <select value={limiteDias} onChange={(e) => setLimiteDias(Number(e.target.value))} style={{ ...inp, width: 92, height: 30 }}>
              {LIMITES_DIAS.map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
            <input data-atalho="busca" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="NF, chave, fornecedor ou NF-e de saída" style={{ ...inp, marginLeft: 'auto', width: 280 }} />
            <button type="button" onClick={exportar} disabled={exportando || !linhas.length} title="Leva para o Excel o mapa do período (com o filtro de situação)"
              style={{ ...chip(false), opacity: exportando || !linhas.length ? .5 : 1 }}>{exportando ? 'Gerando…' : '⬇ Excel'}</button>
          </div>

          <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', padding: '10px 32px 14px', opacity: loading ? .6 : 1 }}>
              <DataGrid
                fill rows={lista} loading={loading && !linhas.length} rowKey={(l: any) => l.id}
                onRowClick={(l: any) => setSel(sel?.id === l.id ? null : l)} selectedKey={sel?.id ?? null}
                emptyText={linhas.length ? 'Nenhuma nota com esse filtro.' : 'Nenhuma nota de entrada no período. Amplie o período ou tire o fornecedor.'}
                columns={[
                  { key: 'emissao', label: 'Emissão', width: 106, render: (l: any) => dBR(l.emissao) },
                  { key: 'numero', label: 'NF entrada', width: 112, sortValue: (l: any) => Number(l.numero), render: (l: any) => `${l.numero}${l.serie ? '/' + l.serie : ''}` },
                  { key: 'fornecedor', label: 'Fornecedor', render: (l: any) => l.fornecedor || '—' },
                  { key: 'v_comprado', label: 'Custo itens', align: 'right', width: 136, sortValue: (l: any) => l.v_comprado, render: (l: any) => fmtBRL(l.v_comprado) },
                  { key: 'v_exportado', label: 'Exportado', align: 'right', width: 136, sortValue: (l: any) => l.v_exportado, render: (l: any) => <span style={{ color: l.v_exportado > 0.005 ? G.green : G.muted }}>{fmtBRL(l.v_exportado)}</span> },
                  { key: 'v_interno', label: 'Venda int.', align: 'right', width: 116, sortValue: (l: any) => l.v_interno, render: (l: any) => <span style={{ color: l.v_interno > 0.005 ? G.mustard : G.muted }}>{fmtBRL(l.v_interno)}</span> },
                  { key: 'v_estoque', label: 'Saldo', align: 'right', width: 130, sortValue: (l: any) => l.v_estoque, render: (l: any) => <span style={{ color: l.v_estoque > 0.005 ? G.blue : G.muted, fontWeight: l.v_estoque > 0.005 ? 700 : 400 }}>{fmtBRL(l.v_estoque)}</span> },
                  { key: 'pct', label: '% exp.', align: 'right', width: 78, sortValue: (l: any) => (l.v_comprado > 0 ? l.v_exportado / l.v_comprado : 0), render: (l: any) => (l.v_comprado > 0 ? `${num((l.v_exportado / l.v_comprado) * 100, 0)}%` : '—') },
                  { key: 'situacao', label: 'Situação', width: 118, render: (l: any) => <Badge s={l.situacao} /> },
                  { key: 'dias', label: 'Dias', align: 'right', width: 64, sortValue: (l: any) => l.dias, render: (l: any) => <span style={{ color: l.v_estoque > 0.005 && l.dias > limiteDias ? G.red : G.muted, fontWeight: l.v_estoque > 0.005 && l.dias > limiteDias ? 700 : 400 }}>{l.dias}</span> },
                  { key: 'saidas', label: 'NF-e de saída', render: (l: any) => <span style={{ fontFamily: mono, fontSize: 11.5 }}>{l.saidas || '—'}</span> },
                ]}
                footer={(rs: any[]) => ({
                  fornecedor: `${rs.length} nota(s)`,
                  v_comprado: fmtBRL(rs.reduce((a, l) => a + l.v_comprado, 0)),
                  v_exportado: fmtBRL(rs.reduce((a, l) => a + l.v_exportado, 0)),
                  v_interno: fmtBRL(rs.reduce((a, l) => a + l.v_interno, 0)),
                  v_estoque: fmtBRL(rs.reduce((a, l) => a + l.v_estoque, 0)),
                })}
              />
            </div>
            {sel && <ItensDaNota nota={sel} onFechar={() => setSel(null)} />}
          </div>
        </>
      )}
    </div>
  );
}
