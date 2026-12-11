import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { FotoHero } from '@/shared/components/FotoHero';
import '@/shared/styles/identidade.css';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 01/12/2026 — Painel Financeiro na IDENTIDADE da DU-E/Processos (`.id-raiz`, shared/styles/identidade.css),
// a pedido do dono ("quero no padrão DU-E"). Troca a PELE, não a planta: os mesmos números, o mesmo período,
// as mesmas roscas, vencimentos e ferramentas. Cor = sinal (teal ok · âmbar atenção · vermelho risco);
// mostarda sai da tela (fica só no logo). Superfícies por significado: papel = atenção/risco,
// marca = positivo, meio-tom = um por tela; nunca duas iguais vizinhas.
const G = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--id-texto)', muted: 'var(--id-texto-3)', track: 'rgba(180,200,200,.14)',
  ok: 'var(--id-ok)', aviso: 'var(--id-aviso)', risco: 'var(--id-risco)',
  teal: 'var(--id-teal-vivo)', nevoa: 'var(--id-nevoa)',
};
const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const tinta = (cor: string, pct = 16) => `color-mix(in srgb, ${cor} ${pct}%, transparent)`;

// ícones (SVG inline — sem dependência externa)
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  pagar: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="m8 12 4-4 4 4"/><path d="M12 16V8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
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

/** Cartão de número no molde da DU-E (id-kpi). `sup` = superfície por significado. */
function KpiCard({ label, value, sub, cor, sup, to, ordem }: { label: string; value: string; sub?: string; cor: string; sup: string; to: string; ordem: number }) {
  return (
    <Link to={to} className={`id-cartao id-kpi id-sobe ${sup}`} style={{ display: 'block', textDecoration: 'none', animationDelay: `${ordem * 40}ms` }}>
      <div className="id-kpi__r"><span className="id-ponto" style={{ color: cor, width: 8, height: 8 }} />{label}</div>
      <div className="id-kpi__v" title={value}>{value}</div>
      {sub && <div className="id-kpi__a" title={sub}>{sub}</div>}
    </Link>
  );
}

function Donut({ name, value, pct, color }: { name: string; value: number; pct: number; color: string }) {
  const size = 108, stroke = 12, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, pct)), dash = frac * circ;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9, padding: '10px 6px' }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        {/* stroke via style: atributo SVG não resolve var(--id-*) */}
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: G.track }} strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: color }} strokeWidth={stroke} strokeDasharray={`${dash} ${circ - dash}`} strokeLinecap="round" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span className="id-titulo" style={{ fontSize: 20, fontWeight: 700, color: G.text, lineHeight: 1 }}>{Math.round(frac * 100)}%</span>
          <span style={{ fontSize: 12, color: G.muted, textTransform: 'uppercase', marginTop: 3 }}>do período</span>
        </div>
      </div>
      <div style={{ textAlign: 'center', maxWidth: 158 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: G.text, lineHeight: 1.25, height: 30, overflow: 'hidden' }} title={name}>{name}</div>
        <div style={{ fontSize: 14, fontWeight: 700, color, marginTop: 3 }}>{fmtBRL(value)}</div>
      </div>
    </div>
  );
}

function VencItem({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 0', borderBottom: `1px solid ${G.border}` }}>
      <span style={{ fontSize: 13, color: G.text }}>{label}</span>
      <span style={{ fontSize: 13.5, fontWeight: 700, color }}>{fmtBRL(value)}</span>
    </div>
  );
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const FERRAMENTAS = [
  { label: 'Livro Caixa', desc: 'Conta corrente — caixa, bancos e lançamentos', to: '/financeiro/livro-caixa', icon: I.book, color: G.teal },
  { label: 'Plano de Contas', desc: 'Categorias de receita e despesa (3 níveis)', to: '/financeiro/plano-contas', icon: I.list, color: G.ok },
  { label: 'Centro de Custo', desc: 'Agrupadores para análise por área', to: '/financeiro/centro-custo', icon: I.layers, color: G.nevoa },
  { label: 'Fluxo de Caixa', desc: 'Entradas e saídas projetadas por período', to: '/financeiro/fluxo-caixa', icon: I.bars, color: G.ok },
  { label: 'DRE Gerencial', desc: 'Resultado — receitas, despesas e margem', to: '/financeiro/dre', icon: I.pie, color: G.teal },
];

export function FinanceiroHubPage() {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(anoAtual);
  const [meses, setMeses] = useState<number[]>([]);
  const [data, setData] = useState<DashData | null>(null);
  const [loading, setLoading] = useState(true);

  const [recarga, setRecarga] = useState(0);
  useRecarregarAoVoltar(() => setRecarga((n) => n + 1));
  useEffect(() => {
    setLoading(true);
    api.get('/financeiro/dashboard/summary', { params: { ano, meses: meses.join(',') } })
      .then((r) => r.data.success && setData(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }, [ano, meses, recarga]);

  const toggleMes = (m: number) => setMeses((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m].sort((a, b) => a - b)));

  const p = data?.pagar, est = data?.estoque, exp = data?.exportado;
  const vencido = Number(p?.vencido ?? 0);

  if (loading && !data) return <div className="id-raiz" style={{ display: 'grid', placeItems: 'center', height: '100%', minHeight: 320, color: 'var(--id-texto-3)' }}>Carregando dados financeiros…</div>;

  return (
    <div className="id-raiz" style={{ minHeight: '100%' }}>
      <div className="id-hero idh-topo" style={{ padding: '22px 32px 16px' }}>
        <FotoHero img="financeiro.webp" tom="abismo" />
        <div className="idh-linha" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo">Financeiro · Painel</div>
            <h1 className="id-titulo-hero">Financeiro <span>Central do módulo</span></h1>
            <div style={{ fontSize: 13, color: 'var(--id-texto-2)' }}>O que se deve às indústrias, o que está parado em mercadoria e o que já foi exportado.</div>
          </div>
          <div style={{ display: 'flex', gap: 10, flex: 'none' }}>
            <Link to="/financeiro/contas-receber" className="id-btn id-btn--sec" style={{ textDecoration: 'none' }}><Ico d={I.plus} size={15} /> Recebimento</Link>
            <Link to="/financeiro/contas-pagar" className="id-btn id-btn--acao" style={{ textDecoration: 'none' }}><Ico d={I.plus} size={15} /> Pagamento</Link>
          </div>
        </div>
        {/* Período em pílulas, no topo — como os filtros da DU-E. */}
        <div style={{ margin: '14px 0 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Período">
          {[anoAtual, anoAtual - 1, anoAtual - 2].map((a) => (
            <button key={a} className="id-pil" aria-pressed={ano === a} onClick={() => setAno(a)}>{a}</button>
          ))}
          <span aria-hidden style={{ width: 1, height: 20, background: 'var(--id-fio)', margin: '0 4px' }} />
          <button className="id-pil" aria-pressed={meses.length === 0} onClick={() => setMeses([])}>Ano todo</button>
          {MESES.map((m, i) => (
            <button key={m} className="id-pil" aria-pressed={meses.includes(i + 1)} onClick={() => toggleMes(i + 1)} style={{ padding: '0 11px' }}>{m}</button>
          ))}
          {loading && <span style={{ fontSize: 12.5, color: 'var(--id-texto-3)', marginLeft: 'auto' }}>atualizando…</span>}
        </div>
      </div>

      <div style={{ padding: '14px 32px 32px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Reenquadrado em 03/08/2026 — ver o comentário no financeiro.controller.ts.
            "A Receber" e "Inadimplência" saíram do painel (fluxo ainda não existe, eram
            zero estrutural) e "Saldo Previsto" saiu por ser a dívida com sinal trocado.
            O eixo aqui é: DEVO às indústrias × está PARADO × já SAIU. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
          <KpiCard ordem={0} sup="id-sup-papel" label="Vencido a pagar" value={fmtBRL(vencido)}
            sub={vencido > 0 ? 'Precisa de providência hoje' : 'Nada vencido'}
            cor={vencido > 0 ? 'var(--id-risco)' : 'var(--id-ok)'} to="/financeiro/contas-pagar" />
          <KpiCard ordem={1} sup="" label="Total a pagar" value={fmtBRL(Number(p?.total_aberto ?? 0))}
            sub={`Hoje: ${fmtBRL(Number(p?.hoje ?? 0))} · 7 dias: ${fmtBRL(Number(p?.prox_7_dias ?? 0))}`}
            cor="var(--id-aviso)" to="/financeiro/contas-pagar" />
          <KpiCard ordem={2} sup="id-sup-meiotom" label="Parado em mercadoria" value={fmtBRL(Number(est?.valor ?? 0))}
            sub={`${Number(est?.itens ?? 0)} item(ns) em ${Number(est?.notas ?? 0)} nota(s) — ainda não exportado`}
            cor="var(--id-aviso)" to="/exportacao/reconciliacao" />
          <KpiCard ordem={3} sup="id-sup-marca" label="Exportado no período" value={fmtBRL(Number(exp?.valor ?? 0))}
            sub={`${Number(exp?.notas ?? 0)} NF-e autorizada(s)`}
            cor="var(--id-ok)" to="/exportacao/processos" />
        </div>

        {/* Em aberto por Centro de Custo */}
        <div className="id-cartao" style={{ padding: '20px 24px' }}>
          <div style={{ marginBottom: 14 }}>
            <div className="id-titulo" style={{ fontSize: 17, fontWeight: 700, color: G.text }}>Em aberto por Centro de Custo</div>
            <div style={{ fontSize: 12.5, color: G.muted }}>Saldo a pagar/receber · {ano}{meses.length ? ` · ${meses.length} ${meses.length === 1 ? 'mês' : 'meses'}` : ' · ano todo'} · por vencimento</div>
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
                  {itens.map((i) => <Donut key={i.centro} name={i.centro} value={i.abs} pct={i.abs / somaAbs} color={i.net >= 0 ? G.ok : G.risco} />)}
                </div>
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 16, paddingTop: 14, borderTop: `1px solid ${G.border}`, fontSize: 12.5, color: G.muted }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><span className="id-ponto" style={{ color: G.risco }} /> Despesas em aberto: <strong style={{ color: G.risco }}>{fmtBRL(totDesp)}</strong></span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><span className="id-ponto" style={{ color: G.ok }} /> Receitas em aberto: <strong style={{ color: G.ok }}>{fmtBRL(totRec)}</strong></span>
                </div>
              </>
            );
          })()}
        </div>

        {/* Próximos vencimentos — atenção/risco → superfície PAPEL (a 2ª e última da tela) */}
        <div className="id-cartao id-sup-papel" style={{ padding: '20px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Ico d={I.pagar} size={17} color="var(--id-risco)" />
            <span className="id-titulo" style={{ fontSize: 17, fontWeight: 700, color: G.text }}>Próximos vencimentos · contas a pagar</span>
          </div>
          <div style={{ maxWidth: 620 }}>
            <VencItem label="Vencidas" value={vencido} color="var(--id-risco)" />
            <VencItem label="Vencem hoje" value={Number(p?.hoje ?? 0)} color="var(--id-aviso)" />
            <VencItem label="Próx. 7 dias" value={Number(p?.prox_7_dias ?? 0)} color={G.text} />
          </div>
          <Link to="/financeiro/contas-pagar" className="id-btn id-btn--sec id-btn--compacto" style={{ marginTop: 14, textDecoration: 'none' }}>Abrir Contas a Pagar <Ico d={I.chevron} size={13} /></Link>
        </div>

        {/* Ferramentas */}
        <div className="id-sobretitulo" style={{ marginTop: 6 }}>Ferramentas financeiras</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
          {FERRAMENTAS.map((f) => (
            <Link key={f.to} to={f.to} className="id-cartao" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', textDecoration: 'none', transition: 'transform .2s, border-color .2s' }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = f.color; e.currentTarget.style.transform = 'translateY(-2px)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = ''; e.currentTarget.style.transform = 'none'; }}>
              <span style={{ width: 44, height: 44, borderRadius: 12, background: tinta(f.color), display: 'grid', placeItems: 'center', flexShrink: 0 }}><Ico d={f.icon} size={21} color={f.color} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="id-titulo" style={{ fontSize: 15, fontWeight: 700, color: G.text }}>{f.label}</div>
                <div style={{ fontSize: 12.5, color: G.muted }}>{f.desc}</div>
              </div>
              <Ico d={I.chevron} size={18} color={G.muted} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
