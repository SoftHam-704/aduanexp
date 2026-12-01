import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { FotoHero } from '@/shared/components/FotoHero';

// paleta no tema escuro do AduanExp (estrutura fiel ao Hub Financeiro do RepOne)
const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)',
  track: 'rgba(174,191,206,.14)', mustard: '#FFD200',
  green: '#3DD797', red: '#F2606B', navy: '#0B2E49',
};
const mono = "'IBM Plex Mono',monospace";
const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);

// ícones (SVG inline — sem dependência externa)
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  receber: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="m8 12 4 4 4-4"/><path d="M12 8v8"/>',
  pagar: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="m8 12 4-4 4 4"/><path d="M12 16V8"/>',
  trend: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  wallet: '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  pie: '<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
  bars: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5z"/><path d="m3 12 9 5 9-5"/>',
};

interface DashData {
  receber: { vencido: number; hoje: number; prox_7_dias: number; total_aberto: number };
  pagar: { vencido: number; hoje: number; prox_7_dias: number; total_aberto: number };
  estoque: { valor: number; itens: number; notas: number };
  exportado: { valor: number; notas: number };
  por_centro: { centro: string; receitas: number; despesas: number }[];
}

function KpiCard({ label, value, sub, color, icon, to }: { label: string; value: string; sub?: string; color: string; icon: string; to: string }) {
  return (
    <Link to={to} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: G.card, border: `1px solid ${G.border}`, borderLeft: `4px solid ${color}`, borderRadius: 12, padding: '18px 20px', textDecoration: 'none', boxShadow: '0 2px 10px rgba(0,0,0,.25)' }}
      onMouseEnter={(e) => (e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,.4)')}
      onMouseLeave={(e) => (e.currentTarget.style.boxShadow = '0 2px 10px rgba(0,0,0,.25)')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, color: G.muted, fontWeight: 500 }}>{label}</span>
        <span style={{ width: 32, height: 32, borderRadius: 8, background: color + '24', display: 'grid', placeItems: 'center' }}><Ico d={icon} color={color} /></span>
      </div>
      <div style={{ fontSize: 22, fontWeight: 700, color: G.text }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: G.muted }}>{sub}</div>}
    </Link>
  );
}

function Donut({ name, value, pct, color }: { name: string; value: number; pct: number; color: string }) {
  const size = 108, stroke = 12, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, pct)), dash = frac * circ;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9, padding: '10px 6px' }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={G.track} strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={`${dash} ${circ - dash}`} strokeLinecap="round" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 19, fontWeight: 800, color: G.text, lineHeight: 1 }}>{Math.round(frac * 100)}%</span>
          <span style={{ fontSize: 9, color: G.muted, textTransform: 'uppercase', letterSpacing: '.04em', marginTop: 2 }}>do período</span>
        </div>
      </div>
      <div style={{ textAlign: 'center', maxWidth: 158 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: G.text, lineHeight: 1.25, height: 28, overflow: 'hidden' }} title={name}>{name}</div>
        <div style={{ fontSize: 14, fontWeight: 800, color, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(value)}</div>
      </div>
    </div>
  );
}

function VencItem({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: `1px solid ${G.border}` }}>
      <span style={{ fontSize: 13, color: G.text }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(value)}</span>
    </div>
  );
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const FERRAMENTAS = [
  { label: 'Livro Caixa', desc: 'Conta corrente — caixa, bancos e lançamentos', to: '/financeiro/livro-caixa', icon: I.book, color: G.mustard },
  { label: 'Plano de Contas', desc: 'Categorias de receita e despesa (3 níveis)', to: '/financeiro/plano-contas', icon: I.list, color: G.green },
  { label: 'Centro de Custo', desc: 'Agrupadores para análise por área', to: '/financeiro/centro-custo', icon: I.layers, color: G.navy },
  { label: 'Fluxo de Caixa', desc: 'Entradas e saídas projetadas por período', to: '/financeiro/fluxo-caixa', icon: I.bars, color: G.green },
  { label: 'DRE Gerencial', desc: 'Resultado — receitas, despesas e margem', to: '/financeiro/dre', icon: I.pie, color: G.mustard },
];

export function FinanceiroHubPage() {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [meses, setMeses] = useState<number[]>([]);
  const [data, setData] = useState<DashData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get('/financeiro/dashboard/summary', { params: { ano, meses: meses.join(',') } })
      .then((r) => r.data.success && setData(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }, [ano, meses]);

  const toggleMes = (m: number) => setMeses((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m].sort((a, b) => a - b)));
  const mesBtn = (active: boolean): React.CSSProperties => ({ padding: '5px 9px', borderRadius: 7, border: `1px solid ${active ? G.green : G.border}`, background: active ? G.green : 'transparent', color: active ? '#04231b' : G.muted, fontSize: 12, fontWeight: 600, cursor: 'pointer' });
  const btnAct: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, textDecoration: 'none', color: '#fff' };

  const p = data?.pagar, est = data?.estoque, exp = data?.exportado;

  if (loading && !data) return <div style={{ display: 'grid', placeItems: 'center', height: 320, color: G.muted }}>Carregando dados financeiros…</div>;

  return (
    <div style={{ minHeight: '100%' }}>
      {/* 01/12/2026 — cabeçalho no padrão das telas de exportação (foto da rotina + degradê, FotoHero). */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="financeiro.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Financeiro · Painel
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Financeiro</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Central do módulo — tudo a partir daqui</p>
          </div>
          <div style={{ display: 'flex', gap: 10, flex: 'none' }}>
            <Link to="/financeiro/contas-receber" style={{ ...btnAct, height: 40, boxSizing: 'border-box', background: G.green, color: '#04231b', fontWeight: 700 }}><Ico d={I.plus} size={14} color="#04231b" /> Recebimento</Link>
            <Link to="/financeiro/contas-pagar" style={{ ...btnAct, height: 40, boxSizing: 'border-box', background: G.red, fontWeight: 700, boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}><Ico d={I.plus} size={14} /> Pagamento</Link>
          </div>
        </div>
      </div>

      {/* KPIs logo abaixo do cabeçalho (antes flutuavam sobre ele) */}
      <div style={{ margin: '16px 0 0', padding: '0 28px', position: 'relative' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }}>
          {/* Reenquadrado em 03/08/2026 — ver o comentário no financeiro.controller.ts.
              "A Receber" e "Inadimplência" saíram do painel (fluxo ainda não existe, eram
              zero estrutural) e "Saldo Previsto" saiu por ser a dívida com sinal trocado.
              O eixo aqui é: DEVO às indústrias × está PARADO × já SAIU. */}
          <KpiCard label="Vencido a pagar" value={fmtBRL(Number(p?.vencido ?? 0))}
            sub={Number(p?.vencido ?? 0) > 0 ? 'Precisa de providência hoje' : 'Nada vencido'}
            color={Number(p?.vencido ?? 0) > 0 ? G.red : G.green} icon={I.alert} to="/financeiro/contas-pagar" />
          <KpiCard label="Total a pagar" value={fmtBRL(Number(p?.total_aberto ?? 0))}
            sub={`Hoje: ${fmtBRL(Number(p?.hoje ?? 0))} · 7 dias: ${fmtBRL(Number(p?.prox_7_dias ?? 0))}`}
            color={G.red} icon={I.pagar} to="/financeiro/contas-pagar" />
          <KpiCard label="Parado em mercadoria" value={fmtBRL(Number(est?.valor ?? 0))}
            sub={`${Number(est?.itens ?? 0)} item(ns) em ${Number(est?.notas ?? 0)} nota(s) — ainda não exportado`}
            color={G.mustard} icon={I.layers} to="/exportacao/reconciliacao" />
          <KpiCard label="Exportado no período" value={fmtBRL(Number(exp?.valor ?? 0))}
            sub={`${Number(exp?.notas ?? 0)} NF-e autorizada(s)`}
            color={G.green} icon={I.trend} to="/exportacao/processos" />
        </div>
      </div>

      <div style={{ margin: '0 0', padding: '16px 28px 32px' }}>
        {/* Período */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 18, background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '12px 16px' }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: G.muted, textTransform: 'uppercase', letterSpacing: '.05em' }}>Período</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => (
              <button key={a} onClick={() => setAno(a)} style={{ padding: '6px 12px', borderRadius: 8, border: `1px solid ${ano === a ? G.green : G.border}`, background: ano === a ? G.green : 'transparent', color: ano === a ? '#04231b' : G.text, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{a}</button>
            ))}
          </div>
          <div style={{ width: 1, height: 22, background: G.border }} />
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button onClick={() => setMeses([])} style={mesBtn(meses.length === 0)}>Todos</button>
            {MESES.map((m, i) => <button key={m} onClick={() => toggleMes(i + 1)} style={mesBtn(meses.includes(i + 1))}>{m}</button>)}
          </div>
          {loading && <span style={{ fontSize: 11, color: G.muted, marginLeft: 'auto' }}>atualizando…</span>}
        </div>

        {/* Em aberto por Centro de Custo */}
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 24, marginBottom: 20 }}>
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: G.text }}>Em aberto por Centro de Custo</div>
            <div style={{ fontSize: 12, color: G.muted }}>Saldo a pagar/receber · {ano}{meses.length ? ` · ${meses.length} ${meses.length === 1 ? 'mês' : 'meses'}` : ' · ano todo'} · por vencimento</div>
          </div>
          {(() => {
            const lista = data?.por_centro ?? [];
            if (!lista.length) return <div style={{ padding: 40, textAlign: 'center', color: G.muted, fontSize: 13 }}>Sem lançamentos em aberto no período selecionado.</div>;
            const itens = lista.map((c) => { const rec = Number(c.receitas), desp = Number(c.despesas), net = rec - desp; return { centro: c.centro, rec, desp, net, abs: Math.abs(net) }; });
            const somaAbs = itens.reduce((s, i) => s + i.abs, 0) || 1;
            const totDesp = itens.reduce((s, i) => s + i.desp, 0), totRec = itens.reduce((s, i) => s + i.rec, 0);
            return (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(172px, 1fr))', gap: 6, maxHeight: 400, overflowY: 'auto' }}>
                  {itens.map((i) => <Donut key={i.centro} name={i.centro} value={i.abs} pct={i.abs / somaAbs} color={i.net >= 0 ? G.green : G.red} />)}
                </div>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 18, paddingTop: 14, borderTop: `1px solid ${G.border}`, fontSize: 12, color: G.muted }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: G.red }} /> Despesas em aberto: <strong style={{ color: G.red }}>{fmtBRL(totDesp)}</strong></span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: G.green }} /> Receitas em aberto: <strong style={{ color: G.green }}>{fmtBRL(totRec)}</strong></span>
                </div>
              </>
            );
          })()}
        </div>

        {/* Próximos vencimentos */}
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 22, marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: G.text, marginBottom: 16 }}>Próximos vencimentos · contas a pagar</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}><Ico d={I.pagar} size={15} color={G.red} /><span style={{ fontSize: 13, fontWeight: 700, color: G.text }}>A Pagar</span></div>
              <VencItem label="Vencidas" value={Number(p?.vencido ?? 0)} color={G.red} />
              <VencItem label="Vencem hoje" value={Number(p?.hoje ?? 0)} color={G.mustard} />
              <VencItem label="Próx. 7 dias" value={Number(p?.prox_7_dias ?? 0)} color={G.text} />
              <Link to="/financeiro/contas-pagar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 10, fontSize: 12, color: G.muted, fontWeight: 600, textDecoration: 'none' }}>Abrir Contas a Pagar <Ico d={I.chevron} size={13} /></Link>
            </div>
          </div>
        </div>

        {/* Ferramentas */}
        <div style={{ fontSize: 13, fontWeight: 700, color: G.text, marginBottom: 12 }}>Ferramentas financeiras</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 14 }}>
          {FERRAMENTAS.map((f) => (
            <Link key={f.to} to={f.to} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '18px 20px', background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, textDecoration: 'none' }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = f.color; e.currentTarget.style.transform = 'translateY(-2px)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = G.border; e.currentTarget.style.transform = 'none'; }}>
              <span style={{ width: 46, height: 46, borderRadius: 12, background: f.color + '24', display: 'grid', placeItems: 'center', flexShrink: 0 }}><Ico d={f.icon} size={22} color={f.color} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: G.text }}>{f.label}</div>
                <div style={{ fontSize: 12, color: G.muted }}>{f.desc}</div>
              </div>
              <Ico d={I.chevron} size={18} color={G.muted} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
