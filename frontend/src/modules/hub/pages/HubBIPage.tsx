import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { HUB_CSS, useNetworkMap, HubPage } from './HubPage';

// ═══════════════════════════════════════════════════════════════════════════════════════════
// PAINEL BI (18/11/2026) — revisão integral do Hub com a skill consultor-bi + dataviz.
// Relatório que fundamenta as escolhas: docs/BI_PAINEL_INICIAL_2026-11-18.md
//   · filtro de período DE VERDADE (refaz a consulta) e comparação JUSTA: mês até hoje × mesmo
//     trecho do mês anterior (o card antigo comparava mês parcial com mês cheio);
//   · topo = indicadores do período; meio = o que exige ação hoje (não depende de período);
//   · base = tendência e composição (onde o dinheiro está, quem compra, de quem compramos).
// O mapa animado continua no topo (decisão do dono, 18/11). O painel clássico segue acessível
// pela chave no canto até o dono aprovar este.
// Paleta: a mesma do Hub, validada pelo validate_palette.js da skill dataviz contra a superfície
// escura (#0A3A52) em 07/08/2026 — #1FAE84 · #DD6014 · #3E93D6 PASS. Status com ícone + texto.
// ═══════════════════════════════════════════════════════════════════════════════════════════

const mono = "'IBM Plex Mono',monospace";
const COR = { exp: '#3E93D6', ok: '#1FAE84', anterior: '#5C7D96', parcial: '#DD6014', bom: '#3DD797', ruim: '#F2606B', alerta: '#FFD200' };
const FAIXA = { vencido: '#C4353F', critico: '#E5484D', atencao: '#5C7D96', confortavel: '#1FAE84' };

const brl = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const compacto = (v: any) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} Mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return brl(n);
};
const num = (v: any, d = 0) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const MESN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const mesCurto = (ym: string) => MESN[(Number(String(ym).slice(5, 7)) || 1) - 1];
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

// ── Períodos e o período de comparação JUSTO de cada um ────────────────────────────────────
type Periodo = 'mes' | 'mes-passado' | '90d' | 'ano';
const PERIODOS: { id: Periodo; rotulo: string; cmp: string }[] = [
  { id: 'mes', rotulo: 'Este mês', cmp: 'mesmo trecho do mês anterior' },
  { id: 'mes-passado', rotulo: 'Mês passado', cmp: 'mês anterior a ele' },
  { id: '90d', rotulo: '90 dias', cmp: '90 dias anteriores' },
  { id: 'ano', rotulo: 'Este ano', cmp: 'mesmo trecho do ano passado' },
];
function janelas(id: Periodo) {
  const h = new Date(); const Y = h.getFullYear(), M = h.getMonth(), D = h.getDate();
  const ultimo = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  if (id === 'mes') return { de: iso(new Date(Y, M, 1)), ate: iso(h), cde: iso(new Date(Y, M - 1, 1)), cate: iso(new Date(Y, M - 1, Math.min(D, ultimo(Y, M - 1)))) };
  if (id === 'mes-passado') return { de: iso(new Date(Y, M - 1, 1)), ate: iso(new Date(Y, M, 0)), cde: iso(new Date(Y, M - 2, 1)), cate: iso(new Date(Y, M - 1, 0)) };
  if (id === '90d') { const a = new Date(h); a.setDate(D - 89); const ca = new Date(a); ca.setDate(a.getDate() - 1); const cd = new Date(ca); cd.setDate(ca.getDate() - 89); return { de: iso(a), ate: iso(h), cde: iso(cd), cate: iso(ca) }; }
  return { de: iso(new Date(Y, 0, 1)), ate: iso(h), cde: iso(new Date(Y - 1, 0, 1)), cate: iso(new Date(Y - 1, M, Math.min(D, ultimo(Y - 1, M)))) };
}

// ── Peças visuais (escopo de MÓDULO — nunca componente dentro do render) ───────────────────
const vidro: React.CSSProperties = {
  position: 'relative', overflow: 'hidden', borderRadius: 16, background: 'var(--ae-glass)',
  backdropFilter: 'blur(6px) saturate(1.1)', WebkitBackdropFilter: 'blur(6px) saturate(1.1)',
  border: '1px solid var(--ae-glass-border)', boxShadow: '0 14px 34px -22px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.07)',
};
const painel: React.CSSProperties = {
  borderRadius: 14, background: 'var(--ae-panel)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
  border: '1px solid var(--ae-border)', boxShadow: '0 10px 28px -20px rgba(0,0,0,0.6)', padding: '16px 18px', position: 'relative', zIndex: 1,
};
const rotulo: React.CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ae-muted)' };

/** Variação contra o período de comparação. `menorMelhor` inverte a leitura (dias, retrabalho). */
function Delta({ atual, anterior, menorMelhor, sufixo = '%', absoluto }: { atual: number; anterior: number | null | undefined; menorMelhor?: boolean; sufixo?: string; absoluto?: boolean }) {
  if (anterior === null || anterior === undefined || (!absoluto && !anterior)) return <span style={{ color: 'var(--ae-subtle)' }}>sem base de comparação</span>;
  const v = absoluto ? atual - anterior : ((atual - anterior) / anterior) * 100;
  if (Math.abs(v) < 0.05) return <span style={{ color: 'var(--ae-subtle)', fontFamily: mono }}>= estável</span>;
  const melhorou = menorMelhor ? v < 0 : v > 0;
  return (
    <span style={{ color: melhorou ? COR.bom : COR.ruim, fontFamily: mono, fontWeight: 700 }}>
      {v > 0 ? '▲' : '▼'} {num(Math.abs(v), 1)}{sufixo}
    </span>
  );
}

function Kpi({ titulo, valor, sub, delta, dica }: { titulo: string; valor: React.ReactNode; sub?: React.ReactNode; delta?: React.ReactNode; dica?: string }) {
  return (
    <div style={{ ...vidro, padding: '15px 17px', minWidth: 0 }} title={dica}>
      <div style={rotulo}>{titulo}</div>
      <div style={{ fontFamily: mono, fontSize: 27, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{valor}</div>
      {delta && <div style={{ fontSize: 10.5, marginTop: 4 }}>{delta}</div>}
      {sub && <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', marginTop: 3, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );
}

function Titulo({ t, sub, acao }: { t: string; sub?: string; acao?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.01em' }}>{t}</div>
        {sub && <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', marginTop: 2 }}>{sub}</div>}
      </div>
      {acao}
    </div>
  );
}

/** Tooltip flutuante simples (posição relativa ao contêiner do gráfico). */
function Dica({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, transform: 'translate(-50%, calc(-100% - 8px))', pointerEvents: 'none', zIndex: 5,
      background: 'rgba(3,28,51,0.96)', border: '1px solid var(--ae-glass-border)', borderRadius: 8, padding: '6px 9px', fontSize: 10.5, whiteSpace: 'nowrap', boxShadow: '0 8px 20px rgba(0,0,0,.45)' }}>
      {children}
    </div>
  );
}

/** Barras mensais (ano atual) + linha fina do mesmo mês no ano anterior — um eixo só. */
function GraficoMensal({ serie }: { serie: any[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 200, L = 46, R = 10, T = 12, B = 26;
  const max = Math.max(1, ...serie.map((m) => Math.max(Number(m.valor), Number(m.valor_ano_anterior))));
  const passo = (W - L - R) / Math.max(1, serie.length);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const temAnterior = serie.some((m) => Number(m.valor_ano_anterior) > 0);
  const eixo = [0, 0.5, 1].map((f) => max * f);
  const curto = (v: number) => (v >= 1e6 ? `${num(v / 1e6, 1)}M` : `${num(v / 1e3)}k`);
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', width: '100%', height: 'auto', fontFamily: mono }} onMouseLeave={() => setHover(null)}>
        {eixo.map((v, i) => <g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--ae-hairline)" /><text x={L - 6} y={y(v) + 3} fontSize="9" textAnchor="end" fill="var(--ae-subtle)">{curto(v)}</text></g>)}
        {serie.map((m, i) => {
          const v = Number(m.valor), x = L + i * passo + passo * 0.22, w = passo * 0.56;
          return (
            <g key={m.mes} onMouseEnter={() => setHover(i)}>
              <rect x={L + i * passo} y={T} width={passo} height={H - T - B} fill="transparent" />
              {v > 0 && <rect x={x} y={y(v)} width={w} height={Math.max(2, H - B - y(v))} rx="4" fill={COR.exp} opacity={hover === null || hover === i ? 1 : 0.55} />}
              <text x={x + w / 2} y={H - 9} fontSize="9" textAnchor="middle" fill={hover === i ? 'var(--ae-fg)' : 'var(--ae-subtle)'}>{mesCurto(m.mes)}</text>
            </g>
          );
        })}
        {temAnterior && (
          <polyline fill="none" stroke={COR.anterior} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
            points={serie.map((m, i) => `${L + i * passo + passo / 2},${y(Number(m.valor_ano_anterior))}`).join(' ')} />
        )}
        {hover !== null && <line x1={L + hover * passo + passo / 2} x2={L + hover * passo + passo / 2} y1={T} y2={H - B} stroke="var(--ae-glass-border)" />}
      </svg>
      {hover !== null && serie[hover] && (
        <Dica x={`${((L + hover * passo + passo / 2) / W) * 100}%` as any} y={`${(y(Math.max(Number(serie[hover].valor), Number(serie[hover].valor_ano_anterior))) / H) * 100}%` as any}>
          <div style={{ fontWeight: 700, marginBottom: 2 }}>{mesCurto(serie[hover].mes)}/{String(serie[hover].mes).slice(0, 4)}</div>
          <div><span style={{ color: COR.exp }}>■</span> {brl(serie[hover].valor)}</div>
          {temAnterior && <div style={{ color: 'var(--ae-muted)' }}><span style={{ color: COR.anterior }}>━</span> ano anterior {brl(serie[hover].valor_ano_anterior)}</div>}
        </Dica>
      )}
      <div style={{ display: 'flex', gap: 14, fontSize: 10.5, color: 'var(--ae-muted)', marginTop: 4 }}>
        <span><span style={{ color: COR.exp }}>■</span> exportado no mês (NF-e autorizada)</span>
        {temAnterior ? <span><span style={{ color: COR.anterior }}>━</span> mesmo mês do ano anterior</span> : <span style={{ color: 'var(--ae-subtle)' }}>sem histórico do ano anterior no sistema</span>}
      </div>
    </div>
  );
}

/** Barras horizontais de participação (uma série, uma cor; "Demais" em cinza). */
function BarrasParticipacao({ itens, total }: { itens: { nome: string; valor: number; notas?: number; outros?: boolean }[]; total: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {itens.map((it) => {
        const pct = total > 0 ? (it.valor / total) * 100 : 0;
        return (
          <div key={it.nome} title={`${it.nome}: ${brl(it.valor)}${it.notas ? ` · ${it.notas} NF-e` : ''}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, marginBottom: 4 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: it.outros ? 'var(--ae-muted)' : 'var(--ae-fg)' }}>{it.nome}</span>
              <span style={{ fontFamily: mono, flex: 'none' }}><b>{num(pct, 1)}%</b> <span style={{ color: 'var(--ae-subtle)' }}>{compacto(it.valor)}</span></span>
            </div>
            <div style={{ height: 7, borderRadius: 4, background: 'var(--ae-ring-track)' }}>
              <div style={{ width: `${Math.max(it.valor > 0 ? 1.5 : 0, pct)}%`, height: '100%', borderRadius: 4, background: it.outros ? COR.anterior : COR.exp }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Página ─────────────────────────────────────────────────────────────────────────────────
function PainelBI({ onClassico }: { onClassico: () => void }) {
  const nav = useNavigate();
  const mapRef = useRef<HTMLCanvasElement>(null);
  useNetworkMap(mapRef);
  const [periodo, setPeriodo] = useState<Periodo>(() => { try { return (localStorage.getItem('aduanexp.hub.periodo') as Periodo) || 'mes'; } catch { return 'mes'; } });
  const [op, setOp] = useState<any>(null);      // operacional (não depende de período)
  const [bi, setBi] = useState<any>(null);      // números do período
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const per = PERIODOS.find((p) => p.id === periodo)!;
  const jan = useMemo(() => janelas(periodo), [periodo]);

  useEffect(() => { api.get('/processos/dashboard').then((r) => setOp(r.data.data)).catch(() => {}); }, []);
  useEffect(() => {
    try { localStorage.setItem('aduanexp.hub.periodo', periodo); } catch { /* */ }
    setCarregando(true); setErro('');
    api.get('/processos/dashboard-bi', { params: jan }).then((r) => setBi(r.data.data))
      .catch((e) => setErro(e?.response?.data?.message || 'Não foi possível carregar os indicadores.')).finally(() => setCarregando(false));
  }, [jan, periodo]);

  const A = bi?.atual, C = bi?.comparacao;
  const acao = op?.acao_agora || {};
  const prazo = op?.prazo || {};
  const esteira = op?.esteira || {};
  const travado = Number(acao.total || 0) > 0;
  const totImp = (bi?.importadores || []).reduce((s: number, x: any) => s + Number(x.valor), 0);
  const faixas = [
    { k: 'vencido', rot: 'Vencido', cor: FAIXA.vencido }, { k: 'critico', rot: 'Até 30 dias', cor: FAIXA.critico },
    { k: 'atencao', rot: '31 a 60 dias', cor: FAIXA.atencao }, { k: 'confortavel', rot: 'Mais de 60', cor: FAIXA.confortavel },
  ];
  const totFaixas = faixas.reduce((s, f) => s + Number(prazo?.[f.k]?.valor || 0), 0);
  const retrab = A ? (A.retrabalho.autorizadas ? (A.retrabalho.com_rejeicao / A.retrabalho.autorizadas) * 100 : 0) : 0;
  const retrabAnt = C && C.retrabalho.autorizadas ? (C.retrabalho.com_rejeicao / C.retrabalho.autorizadas) * 100 : null;
  const etapas = [
    { k: 'total', rot: 'Processos ativos' }, { k: 'nfe_ok', rot: 'NF-e autorizada' }, { k: 'em_mic', rot: 'Em MIC' },
    { k: 'em_crt', rot: 'Em CRT' }, { k: 'com_fatura', rot: 'Com fatura' }, { k: 'chaveados', rot: 'Chaveados' },
  ];

  return (
    <div className="aehub" style={{ fontFamily: "'IBM Plex Sans',system-ui,sans-serif", fontSize: 11, lineHeight: 1.45, color: 'var(--ae-fg)' }}>
      <style>{HUB_CSS}</style>
      <main style={{ maxWidth: 1480, margin: '0 auto', padding: '18px 22px 34px' }}>
        {/* ── TOPO: mapa + título + período + indicadores do período ── */}
        <section style={{ position: 'relative', marginBottom: 16 }}>
          <div style={{ position: 'absolute', inset: '-14px -14px -22px -14px', zIndex: 0, overflow: 'hidden', pointerEvents: 'none',
            WebkitMaskImage: 'linear-gradient(180deg,#000 0%,#000 88%,transparent 100%)', maskImage: 'linear-gradient(180deg,#000 0%,#000 88%,transparent 100%)' }}>
            <canvas ref={mapRef} style={{ display: 'block', width: '100%', height: '100%' }} />
          </div>
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
              <div>
                <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--ae-cyan)', marginBottom: 6 }}>Painel · Inteligência da operação</div>
                <h1 style={{ margin: 0, fontSize: 32, fontWeight: 300, letterSpacing: '-0.02em', lineHeight: 1 }}><strong style={{ fontWeight: 700 }}>Aduan</strong><span style={{ color: 'var(--ae-emerald-l)' }}>Exp</span></h1>
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--ae-subtle)' }}>
                  {dBR(jan.de)} a {dBR(jan.ate)} · comparado ao {per.cmp} ({dBR(jan.cde)} a {dBR(jan.cate)})
                  {bi?.gerado_em && <span style={{ fontFamily: mono, marginLeft: 8 }}>· atualizado {new Date(bi.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {PERIODOS.map((p) => (
                  <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}
                    style={{ height: 30, padding: '0 12px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: periodo === p.id ? 700 : 500,
                      border: `1px solid ${periodo === p.id ? 'rgba(61,215,151,.55)' : 'var(--ae-glass-border)'}`,
                      background: periodo === p.id ? 'rgba(25,182,130,.16)' : 'rgba(3,28,51,.45)', color: 'var(--ae-fg)' }}>{p.rotulo}</button>
                ))}
                <button type="button" onClick={onClassico} title="Volta ao painel anterior (fica disponível até o novo ser aprovado)"
                  style={{ height: 30, padding: '0 10px', borderRadius: 8, cursor: 'pointer', fontSize: 11, border: '1px dashed var(--ae-glass-border)', background: 'transparent', color: 'var(--ae-muted)', marginLeft: 6 }}>Painel clássico</button>
              </div>
            </div>

            {erro && <div style={{ ...vidro, padding: 14, color: COR.ruim, marginBottom: 12 }}>{erro}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, opacity: carregando ? 0.55 : 1, transition: 'opacity .2s' }}>
              <Kpi titulo="Exportado" valor={A ? compacto(A.exportado.valor) : '—'} dica="Soma dos processos com NF-e de exportação AUTORIZADA no período (data da NF-e)."
                delta={A && <Delta atual={A.exportado.valor} anterior={C?.exportado.valor} />}
                sub={A && <>{num(A.exportado.notas)} NF-e · vs. {per.cmp}</>} />
              <Kpi titulo="Ticket médio" valor={A ? compacto(A.exportado.ticket) : '—'} dica="Exportado ÷ número de NF-e autorizadas no período."
                delta={A && <Delta atual={A.exportado.ticket} anterior={C?.exportado.ticket} />}
                sub={A && <>{num(A.exportado.importadores)} importador(es) atendido(s)</>} />
              <Kpi titulo="Comprado (indústrias)" valor={A ? compacto(A.comprado.valor) : '—'} dica="Valor das notas de entrada emitidas no período."
                delta={A && <Delta atual={A.comprado.valor} anterior={C?.comprado.valor} />}
                sub={A && <>{num(A.comprado.notas)} nota(s) de entrada</>} />
              <Kpi titulo="Dias até exportar" valor={A && A.lead_time.amostras ? `${num(A.lead_time.media, 1)} d` : '—'}
                dica="Dias entre a emissão da nota de compra e a NF-e de exportação, nos itens exportados no período. Menos é melhor: mercadoria parada consome o prazo do fim específico."
                delta={A && A.lead_time.amostras ? <Delta atual={A.lead_time.media} anterior={C && C.lead_time.amostras ? C.lead_time.media : null} menorMelhor /> : undefined}
                sub={A && (A.lead_time.amostras ? <>90% saem em até <b>{num(A.lead_time.p90)} dias</b></> : 'sem exportação no período')} />
              <Kpi titulo="Retrabalho na SEFAZ" valor={A ? `${num(retrab, 1)}%` : '—'}
                dica="NF-e autorizadas no período que tiveram ao menos uma rejeição antes. Cada rejeição é caminhão esperando."
                delta={A && <Delta atual={retrab} anterior={retrabAnt} menorMelhor sufixo=" p.p." absoluto />}
                sub={A && <>{num(A.retrabalho.com_rejeicao)} de {num(A.retrabalho.autorizadas)} NF-e{bi?.motivos_rejeicao?.[0] ? <> · mais comum: <b>{bi.motivos_rejeicao[0].cstat}</b></> : ''}</>} />
            </div>
          </div>
        </section>

        {/* ── O QUE EXIGE AÇÃO HOJE (não depende do período) ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.25fr) minmax(0,1fr)', gap: 14, marginBottom: 14 }}>
          <section style={painel}>
            <Titulo t="Ação agora" sub="processos travados — sem NF-e ou com NF-e rejeitada"
              acao={<span style={{ fontFamily: mono, fontSize: 18, fontWeight: 700, color: travado ? 'var(--ae-orange)' : COR.bom }}>{travado ? num(acao.total) : '✓ 0'}</span>} />
            {!travado ? <div style={{ color: 'var(--ae-subtle)', fontSize: 11.5 }}>Nada travado. Todo processo ativo tem NF-e viva.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {(acao.lista || []).map((t: any) => {
                  const rej = t.ult_status === 'REJEITADA';
                  return (
                    <button key={t.id} type="button" onClick={() => nav('/exportacao/processos')} title={rej ? (t.motivo_rejeicao || 'NF-e rejeitada') : 'NF-e ainda não emitida'}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 8, border: 'none', cursor: 'pointer', background: 'var(--ae-hover)', color: 'var(--ae-fg)', textAlign: 'left' }}>
                      <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 600 }}>#{t.numero}</span>
                      <span style={{ fontSize: 11, color: 'var(--ae-muted)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.cliente}</span>
                      <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, padding: '2px 6px', borderRadius: 99, color: rej ? COR.ruim : 'var(--st-warn)', background: rej ? 'rgba(242,96,107,.14)' : 'var(--st-warn-bg)' }}>{rej ? '▲ REJEITADA' : '■ SEM NF-e'}</span>
                    </button>
                  );
                })}
                {Number(acao.total) > (acao.lista || []).length && <span style={{ fontSize: 10.5, color: 'var(--ae-subtle)', paddingLeft: 8 }}>+ {num(Number(acao.total) - (acao.lista || []).length)} outro(s)</span>}
              </div>
            )}
          </section>

          <section style={painel}>
            <Titulo t="Prazo do fim específico" sub={`saldo em estoque por faixa · pior caso ${prazo.dias_primario ?? 90} dias (primário/semi-elaborado)`}
              acao={<button type="button" onClick={() => nav('/exportacao/mapa-entradas')} style={{ fontSize: 11, color: 'var(--ae-cyan)', background: 'none', border: 'none', cursor: 'pointer' }}>Mapa de Entradas ›</button>} />
            {totFaixas <= 0 ? <div style={{ color: 'var(--ae-subtle)', fontSize: 11.5 }}>Nenhuma nota com saldo em aberto — nada correndo contra o prazo.</div> : (
              <>
                {/* Barra segmentada: parte-de-todo com ≤ 4 faixas ordenadas, gap de 2px entre segmentos. */}
                <div style={{ display: 'flex', gap: 2, height: 14, borderRadius: 5, overflow: 'hidden' }}>
                  {faixas.map((f) => { const v = Number(prazo?.[f.k]?.valor || 0); return v > 0 ? <div key={f.k} title={`${f.rot}: ${brl(v)}`} style={{ flex: v, background: f.cor }} /> : null; })}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 8 }}>
                  {faixas.map((f) => (
                    <div key={f.k}>
                      <div style={{ fontSize: 10, color: 'var(--ae-muted)' }}><span style={{ color: f.cor }}>■</span> {f.rot}</div>
                      <div style={{ fontFamily: mono, fontSize: 12.5, fontWeight: 700, color: (f.k === 'vencido' || f.k === 'critico') && Number(prazo?.[f.k]?.valor) > 0 ? COR.ruim : 'var(--ae-fg)' }}>{compacto(prazo?.[f.k]?.valor)}</div>
                      <div style={{ fontSize: 9.5, color: 'var(--ae-subtle)' }}>{num(prazo?.[f.k]?.notas)} nota(s)</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 10, borderTop: '1px solid var(--ae-hairline)', paddingTop: 8 }}>
                  <div style={{ ...rotulo, fontSize: 9, marginBottom: 5 }}>Notas que vencem primeiro</div>
                  {(prazo.proximas || []).slice(0, 5).map((n: any) => (
                    <div key={n.id} style={{ display: 'flex', gap: 8, fontSize: 11, padding: '2px 0', alignItems: 'baseline' }}>
                      <span style={{ fontFamily: mono, width: 70, flex: 'none', whiteSpace: 'nowrap', color: n.dias < 0 ? COR.ruim : n.dias <= 30 ? '#E5484D' : 'var(--ae-fg)', fontWeight: 700 }}>{n.dias < 0 ? `${-n.dias}d atrás` : `${n.dias}d`}</span>
                      <span style={{ fontFamily: mono, width: 92, flex: 'none', whiteSpace: 'nowrap' }}>NF {n.numero}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--ae-muted)' }}>{n.fornecedor}</span>
                      <span style={{ fontFamily: mono, flex: 'none' }}>{compacto(n.valor)}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 9.5, color: 'var(--ae-subtle)', marginTop: 5 }}>Dias na hipótese de {prazo.dias_primario ?? 90}; manufaturado tem {prazo.dias_manufaturado ?? 180}. Quem classifica o produto é o contador.</div>
                </div>
              </>
            )}
          </section>

          <section style={painel}>
            <Titulo t="Esteira dos processos" sub="quantos processos ativos chegaram a cada etapa" />
            {Number(esteira.total || 0) === 0 ? <div style={{ color: 'var(--ae-subtle)', fontSize: 11.5 }}>Sem processos ativos.</div> : etapas.map((e, i) => {
              const v = Number(esteira[e.k] || 0), t = Math.max(1, Number(esteira.total || 0)), pc = (v / t) * 100;
              return (
                <div key={e.k} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                    <span>{e.rot}</span><span style={{ fontFamily: mono }}><b>{num(v)}</b> <span style={{ color: 'var(--ae-subtle)' }}>{num(pc)}%</span></span>
                  </div>
                  {/* Ordinal: uma cor, luminosidade decrescente ao longo das etapas. */}
                  <div style={{ height: 7, borderRadius: 4, background: 'var(--ae-ring-track)' }}>
                    <div style={{ width: `${Math.max(v > 0 ? 1.5 : 0, pc)}%`, height: '100%', borderRadius: 4, background: COR.ok, opacity: 1 - i * 0.13 }} />
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        {/* ── TENDÊNCIA E COMPOSIÇÃO ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)', gap: 14, marginBottom: 14 }}>
          <section style={painel}>
            <Titulo t="Exportado por mês" sub="últimos 12 meses até o fim do período · R$ das NF-e autorizadas" />
            {bi?.serie_mensal ? <GraficoMensal serie={bi.serie_mensal} /> : <div style={{ color: 'var(--ae-subtle)' }}>Carregando…</div>}
          </section>
          <section style={painel}>
            <Titulo t="Para quem exportamos" sub={`participação no exportado do período · ${compacto(totImp)}`} />
            {(bi?.importadores || []).length === 0 ? <div style={{ color: 'var(--ae-subtle)', fontSize: 11.5 }}>Sem exportação no período.</div>
              : <BarrasParticipacao itens={bi.importadores} total={totImp} />}
            {bi?.importadores?.[0] && totImp > 0 && bi.importadores[0].valor / totImp > 0.5 && (
              <div style={{ marginTop: 10, fontSize: 10.5, color: 'var(--st-warn)' }}>■ Um importador concentra mais da metade do exportado — risco de dependência.</div>
            )}
          </section>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)', gap: 14 }}>
          <section style={painel}>
            <Titulo t="De quem compramos" sub="notas de entrada emitidas no período · quanto de cada compra já foi exportado" />
            {(bi?.fornecedores || []).length === 0 ? <div style={{ color: 'var(--ae-subtle)', fontSize: 11.5 }}>Sem compras no período.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {bi.fornecedores.map((f: any) => {
                  const pc = f.comprado > 0 ? (f.exportado / f.comprado) * 100 : 0;
                  return (
                    <div key={f.nome} title={`${f.nome}: comprado ${brl(f.comprado)} · exportado ${brl(f.exportado)} · ${f.notas} nota(s)`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, marginBottom: 4 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.nome}</span>
                        <span style={{ fontFamily: mono, flex: 'none' }}>{compacto(f.comprado)} · <b style={{ color: pc >= 99.5 ? COR.bom : 'var(--ae-fg)' }}>{num(pc)}% exportado</b></span>
                      </div>
                      {/* Parte-de-todo: trilho = comprado, preenchimento = já exportado. */}
                      <div style={{ height: 7, borderRadius: 4, background: 'var(--ae-ring-track)' }}>
                        <div style={{ width: `${Math.min(100, pc)}%`, height: '100%', borderRadius: 4, background: COR.ok }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <section style={painel}>
            <Titulo t="Qualidade da emissão" sub="rejeições da SEFAZ no período · o que mais trava o caminhão" />
            {(bi?.motivos_rejeicao || []).length === 0 ? <div style={{ color: COR.bom, fontSize: 11.5 }}>✓ Nenhuma rejeição no período.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {bi.motivos_rejeicao.map((m: any, i: number) => (
                  <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 12, minWidth: 38, color: COR.ruim }}>{m.cstat}</span>
                    <span style={{ flex: 1, fontSize: 10.5, color: 'var(--ae-muted)', lineHeight: 1.4 }}>{m.motivo || '—'}</span>
                    <span style={{ fontFamily: mono, fontWeight: 700 }}>{m.n}×</span>
                  </div>
                ))}
              </div>
            )}
            {A && A.interno > 0 && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--ae-hairline)', fontSize: 10.5, color: 'var(--st-warn)' }}>
                ■ {compacto(A.interno)} vendidos no mercado interno no período — cada real aqui é tributo do fornecedor a recolher.
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

/** Raiz do Hub: painel BI por padrão, com o clássico acessível até o dono aprovar o novo. */
export function HubRoot() {
  const [classico, setClassico] = useState(() => { try { return localStorage.getItem('aduanexp.hub.classico') === '1'; } catch { return false; } });
  const trocar = (v: boolean) => { setClassico(v); try { localStorage.setItem('aduanexp.hub.classico', v ? '1' : '0'); } catch { /* */ } };
  if (!classico) return <PainelBI onClassico={() => trocar(true)} />;
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" onClick={() => trocar(false)}
        style={{ position: 'absolute', top: 14, right: 22, zIndex: 20, height: 30, padding: '0 12px', borderRadius: 8, cursor: 'pointer', fontSize: 12, fontWeight: 700,
          border: '1px solid rgba(61,215,151,.55)', background: 'rgba(25,182,130,.18)', color: '#fff' }}>Ver painel BI (novo)</button>
      <HubPage />
    </div>
  );
}
