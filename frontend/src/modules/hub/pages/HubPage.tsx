import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// ── tokens do Hub (port fiel do DS/AduanExp Hub.dc.html) ──
export const HUB_CSS = `
.aehub{
  --ae-bg-base:#031C33; --ae-bg:#042B4A; --ae-surface:#0A3A52; --ae-surface-2:#11464B;
  --ae-border:#17475D; --ae-steel:#305D78; --ae-steel-2:#46617A;
  --ae-emerald-d:#177561; --ae-emerald:#19B682; --ae-emerald-l:#3DD797;
  --ae-blue:#107DC2; --ae-cyan:#41C0E1; --ae-orange:#E35A0A;
  --ae-fg:#FFFFFF; --ae-muted:#AEBFCE; --ae-subtle:#6F879B;
  --ae-panel:rgba(7,40,66,0.62); --ae-glass:rgba(9,46,68,0.16);
  --ae-glass-border:rgba(126,206,216,0.20); --ae-hairline:rgba(174,191,206,0.08);
  --ae-hover:rgba(255,255,255,0.045); --ae-active-bg:rgba(25,182,130,0.14);
  --ae-ring-track:rgba(255,255,255,0.10); --ae-id:#5FD0E8;
  --st-ok:#3DD797; --st-ok-bg:rgba(25,182,130,0.14);
  --st-info:#52C7E6; --st-info-bg:rgba(16,125,194,0.18);
  --st-warn:#FF8A4D; --st-warn-bg:rgba(227,90,10,0.18);
}
.aehub *{ box-sizing:border-box; }
.aehub tbody tr:hover{ background:var(--ae-hover); }
`;
const mono = "'IBM Plex Mono',monospace";

type St = 'ok' | 'info' | 'warn';
const SC: Record<St, { col: string; bg: string; glow: string }> = {
  ok: { col: 'var(--st-ok)', bg: 'var(--st-ok-bg)', glow: 'rgba(25,182,130,0.18)' },
  info: { col: 'var(--st-info)', bg: 'var(--st-info-bg)', glow: 'rgba(16,125,194,0.18)' },
  warn: { col: 'var(--st-warn)', bg: 'var(--st-warn-bg)', glow: 'rgba(227,90,10,0.18)' },
};

// ── Paleta dos gráficos ────────────────────────────────────────────────────────────────────
// Escolhida pelo método do especialista de BI (`especialistas/bi/selecao-visual.md`) e VALIDADA
// pelo script da skill `dataviz` contra a superfície escura do Hub (#0A3A52), 2026-08-07:
//   #1FAE84 · #DD6014 · #3E93D6 → PASS nos seis checks (banda de luminosidade, croma,
//   separação CVD ΔE 11.4 deutan, piso de visão normal ΔE 26.9, contraste ≥ 3:1).
// Não trocar por gosto: cor de gráfico aqui é decisão auditável, não estética.
const CH = {
  ok: '#1FAE84',        // exportada 100%
  parcial: '#DD6014',   // exportada em parte — as "miudezas"
  sem: '#3E93D6',       // sem exportação
  // Faixas de prazo: escala DIVERGENTE (risco ← → folga) com luminosidade monótona. Cada faixa
  // é rotulada na tela, então a identidade nunca depende só da cor — é o que a regra exige
  // quando o contraste de um passo fica no limite.
  vencido: '#C4353F', critico: '#E5484D', atencao: '#5C7D96', confortavel: '#1FAE84',
};

const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const fmtCompacto = (v: any) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} Mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return fmtBRL(n);
};
const num = (v: any) => Number(v || 0).toLocaleString('pt-BR');
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const MESN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const mesLabel = (ym: string) => { const p = String(ym || '').split('-'); return MESN[(Number(p[1]) || 1) - 1] || ym; };
const kAxis = (v: number) => (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'M' : Math.round(v / 1e3) + 'k');

// ── Mapa de rede animado (port fiel do DS) — fundo do hero ──
export function useNetworkMap(ref: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const c = ref.current; if (!c) return;
    let raf = 0;
    const proj = (lon: number, lat: number, w: number, h: number): [number, number] => [((lon + 180) / 360) * w, ((78 - lat) / 134) * h];
    const themeColors = () => (document.documentElement.dataset.theme === 'light'
      ? { land: [40, 110, 150], emerald: [20, 120, 95], arc1: 'rgba(16,125,194,', arc2: 'rgba(23,117,97,', node: 'rgba(16,125,194,', pulse: 'rgba(20,120,95,', tealGlow: '90,160,200', emGlow: '60,170,130', baseA: 0.62 }
      : { land: [104, 176, 198], emerald: [61, 215, 151], arc1: 'rgba(65,192,225,', arc2: 'rgba(25,182,130,', node: 'rgba(61,215,151,', pulse: 'rgba(120,240,200,', tealGlow: '70,205,222', emGlow: '40,205,165', baseA: 0.82 });
    function setup() {
      const wrap = c!.parentElement; if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(320, rect.width), h = Math.max(180, rect.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c!.width = w * dpr; c!.height = h * dpr;
      const ctx = c!.getContext('2d'); if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const C: any = themeColors();
      const glow = 1;
      const base = document.createElement('canvas'); base.width = w * dpr; base.height = h * dpr;
      const b = base.getContext('2d'); if (!b) return; b.setTransform(dpr, 0, 0, dpr, 0, 0);
      const glow2 = (cx: number, cy: number, r: number, rgb: string, a: number) => {
        const g = b.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(' + rgb + ',' + (a * glow).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
        b.fillStyle = g; b.fillRect(cx - r, cy - r, r * 2, r * 2);
      };
      glow2(w * 0.80, h * 0.22, w * 0.30, C.tealGlow, 0.18); glow2(w * 0.85, h * 0.62, w * 0.22, C.tealGlow, 0.14);
      glow2(w * 0.58, h * 0.66, w * 0.22, C.emGlow, 0.11); glow2(w * 0.37, h * 0.74, w * 0.16, C.emGlow, 0.13);
      const E = [[-100, 46, 32, 17], [-78, 38, 18, 15], [-92, 20, 11, 11], [-120, 55, 16, 11], [-40, 71, 11, 8], [-62, -8, 15, 15], [-65, 4, 13, 8], [-66, -30, 8, 14], [-70, -45, 5, 9], [12, 52, 20, 11], [26, 58, 12, 9], [18, 4, 21, 22], [12, 24, 24, 11], [40, 8, 10, 12], [92, 52, 42, 20], [140, 62, 24, 14], [78, 24, 12, 12], [105, 16, 13, 9], [120, 38, 16, 12], [60, 40, 16, 12], [134, -25, 15, 10]];
      const inLand = (lon: number, lat: number) => { for (const e of E) { const dx = (lon - e[0]) / e[2], dy = (lat - e[1]) / e[3]; if (dx * dx + dy * dy <= 1) return true; } return false; };
      const step = 2.0;
      for (let lat = 78; lat >= -56; lat -= step) for (let lon = -180; lon <= 180; lon += step) {
        if (!inLand(lon, lat)) continue;
        const [x, y] = proj(lon, lat, w, h);
        const jx = (Math.random() - 0.5) * 1.6, jy = (Math.random() - 0.5) * 1.6;
        const ex = x / w, ey = y / h;
        let f = 0.66 + (ex * 0.32 + (1 - ey) * 0.12) * 0.5;
        if (ex < 0.34 && ey < 0.46) f *= 0.42;
        f *= glow;
        if (Math.random() < 0.10) continue;
        const accent = Math.random() < 0.09;
        const col = accent ? C.emerald : C.land;
        const a = (accent ? C.baseA + 0.12 : C.baseA) * Math.min(1.05, Math.max(0.12, f));
        b.beginPath(); b.arc(x + jx, y + jy, accent ? 1.35 : 1.05, 0, 6.2832);
        b.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')'; b.fill();
      }
      const hub: [number, number] = [-46.3, -23.9];
      const targets = [[121.5, 31.2], [4.5, 51.9], [10, 53.5], [103.8, 1.35], [-74, 40.7], [55.3, 25.2], [31, -29.9], [8, 5]];
      const [hx, hy] = proj(hub[0], hub[1], w, h);
      const arcs: any[] = [];
      for (const t of targets) {
        const [tx, ty] = proj(t[0], t[1], w, h);
        const mx = (hx + tx) / 2, my = (hy + ty) / 2;
        const dist = Math.hypot(tx - hx, ty - hy);
        arcs.push({ hx, hy, tx, ty, cx: mx, cy: my - Math.min(150, dist * 0.42) - 18 });
      }
      for (const a of arcs) {
        const grad = b.createLinearGradient(a.hx, a.hy, a.tx, a.ty);
        grad.addColorStop(0, C.arc2 + (0.5 * glow).toFixed(3) + ')'); grad.addColorStop(1, C.arc1 + (0.46 * glow).toFixed(3) + ')');
        b.beginPath(); b.moveTo(a.hx, a.hy); b.quadraticCurveTo(a.cx, a.cy, a.tx, a.ty); b.strokeStyle = grad; b.lineWidth = 1; b.stroke();
      }
      const nodes = [[hx, hy]].concat(arcs.map((a) => [a.tx, a.ty]));
      for (let i = 0; i < nodes.length; i++) {
        const nn = nodes[i], main = i === 0;
        b.beginPath(); b.arc(nn[0], nn[1], main ? 3.2 : 2.0, 0, 6.2832); b.fillStyle = C.node + (main ? 0.95 : 0.8) + ')'; b.fill();
        b.beginPath(); b.arc(nn[0], nn[1], main ? 7 : 5, 0, 6.2832); b.fillStyle = C.node + '0.12)'; b.fill();
      }
      cancelAnimationFrame(raf);
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const drawFrame = (ts: number) => {
        ctx.clearRect(0, 0, w, h); ctx.drawImage(base, 0, 0, w, h);
        if (!reduce) {
          const speed = 0.00013;
          for (let i = 0; i < arcs.length; i++) {
            const a = arcs[i];
            for (let p = 0; p < 2; p++) {
              const tt = ((ts * speed) + i * 0.17 + p * 0.5) % 1, u = 1 - tt;
              const px = u * u * a.hx + 2 * u * tt * a.cx + tt * tt * a.tx;
              const py = u * u * a.hy + 2 * u * tt * a.cy + tt * tt * a.ty;
              const al = Math.sin(tt * Math.PI);
              ctx.beginPath(); ctx.arc(px, py, 6, 0, 6.2832); ctx.fillStyle = C.pulse + (0.10 * al * glow).toFixed(3) + ')'; ctx.fill();
              ctx.beginPath(); ctx.arc(px, py, 1.7, 0, 6.2832); ctx.fillStyle = C.pulse + (0.95 * al).toFixed(3) + ')'; ctx.fill();
            }
          }
          raf = requestAnimationFrame(drawFrame);
        }
      };
      raf = requestAnimationFrame(drawFrame);
    }
    setup();
    const ro = new ResizeObserver(() => setup());
    if (c.parentElement) ro.observe(c.parentElement);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [ref]);
}

const kpiLabel: React.CSSProperties = { fontFamily: mono, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ae-muted)' };
const kpiVal: React.CSSProperties = { fontFamily: mono, fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em' };

// A esteira real do domínio: processo → NF-e 7501 → MIC → CRT → fatura → chaveamento.
// Escopo de MÓDULO de propósito (nada de definir dentro do render).
//
// As cores são um GRADIENTE emerald → mostarda ao longo das etapas, não 5 cores avulsas:
// dado do tipo funil se lê como progressão, e cor arbitrária por etapa faz o olho procurar
// significado onde não há. (Diretriz de dataviz para Funnel/Flow: gradiente do início ao fim
// + mostrar o percentual de conversão.)
const ETAPAS: { k: string; rot: string; cor: string }[] = [
  { k: 'nfe_ok', rot: 'NF-e', cor: '#19B682' },
  { k: 'em_mic', rot: 'MIC', cor: '#52BD62' },
  { k: 'em_crt', rot: 'CRT', cor: '#8CC441' },
  { k: 'com_fatura', rot: 'Fatura', cor: '#C5CB21' },
  { k: 'chaveados', rot: 'Chave', cor: '#FFD200' },
];
const card = (glowShadow: string): React.CSSProperties => ({
  position: 'relative', overflow: 'hidden', borderRadius: 18, background: 'var(--ae-glass)',
  backdropFilter: 'blur(5px) saturate(1.1)', WebkitBackdropFilter: 'blur(5px) saturate(1.1)',
  border: '1px solid var(--ae-glass-border)', boxShadow: `0 14px 34px -20px rgba(0,0,0,0.65), ${glowShadow}, inset 0 1px 0 rgba(255,255,255,0.07)`,
});
const panel: React.CSSProperties = {
  borderRadius: 14, background: 'var(--ae-panel)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
  border: '1px solid var(--ae-border)', boxShadow: '0 10px 28px -20px rgba(0,0,0,0.6)',
};

// ── Barra horizontal rotulada (componente de escopo de MÓDULO, nunca dentro do render) ──────
// Marca fina, ponta arredondada de 4px ancorada na linha de base, rótulo direto em tinta de
// texto (nunca na cor da série) e o valor exato ao lado — a cor reforça, não carrega sozinha.
function BarraRot({ rotulo, n, total, valor, cor, sub, alerta }: {
  rotulo: string; n: number; total: number; valor?: number; cor: string; sub?: string; alerta?: boolean;
}) {
  const pct = total > 0 ? (n / total) * 100 : 0;
  return (
    <div style={{ marginBottom: 14 }} title={`${rotulo}: ${n} de ${total}${valor !== undefined ? ` · ${fmtBRL(valor)}` : ''}`}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'var(--ae-fg)' }}>
          <span style={{ width: 9, height: 9, borderRadius: 3, background: cor, flex: 'none' }} />
          {rotulo}
          {alerta && <span style={{ fontSize: 9.5, fontFamily: mono, color: 'var(--st-warn)' }}>⚠</span>}
        </span>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <b style={{ fontFamily: mono, fontSize: 17, color: 'var(--ae-fg)', lineHeight: 1 }}>{n}</b>
          <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--ae-subtle)' }}>{total > 0 ? `${pct.toFixed(0)}%` : '—'}</span>
        </span>
      </div>
      <div style={{ height: 9, borderRadius: 4, background: 'var(--ae-ring-track)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.max(n > 0 ? 2 : 0, pct)}%`, height: '100%', borderRadius: 4, background: cor }} />
      </div>
      {(valor !== undefined || sub) && (
        <div style={{ marginTop: 4, fontFamily: mono, fontSize: 10, color: 'var(--ae-subtle)' }}>
          {valor !== undefined ? fmtBRL(valor) : ''}{valor !== undefined && sub ? ' · ' : ''}{sub || ''}
        </div>
      )}
    </div>
  );
}

// Cabeçalho de painel: título + a fonte do número (o corpus de BI exige declarar de onde vem).
function TituloPainel({ t, sub }: { t: string; sub: string }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.01em' }}>{t}</div>
      <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', marginTop: 2 }}>{sub}</div>
    </div>
  );
}

export function HubPage() {
  const [d, setD] = useState<any>(null);
  const nav = useNavigate();
  const mapRef = useRef<HTMLCanvasElement>(null);
  useNetworkMap(mapRef);
  const [recarga, setRecarga] = useState(0);
  useRecarregarAoVoltar(() => setRecarga((n) => n + 1));
  useEffect(() => { api.get('/processos/dashboard').then((r) => setD(r.data.data)).catch(() => {}); }, [recarga]);

  const k = d?.kpis || {};
  const recentes = d?.recentes || [];
  const porMes = d?.por_mes || [];
  const pctExportado = k.total ? Math.round((Number(k.exportados) / Number(k.total)) * 100) : 0;
  const maxMes = Math.max(1, ...porMes.map((m: any) => Number(m.valor)));

  // ── Dados dos gráficos (07/08/2026) ───────────────────────────────────────────────────────
  const sitXml = d?.situacao_xml || { notas: 0, exportada_100: 0, parcial: 0, sem_export: 0, valor_100: 0, valor_parcial: 0, valor_sem_export: 0, comprometidas: 0 };
  const pz = d?.prazo;
  const totPrazo = pz ? Number(pz.vencido.notas) + Number(pz.critico.notas) + Number(pz.atencao.notas) + Number(pz.confortavel.notas) : 0;
  // Esteira como sequência: a opacidade decresce com a etapa (uma cor só, luminosidade monótona).
  const es = d?.esteira || {};
  const esteiraFunil = [
    { rot: 'Processos ativos', n: Number(es.total || 0), op: 1 },
    { rot: 'Com NF-e autorizada', n: Number(es.nfe_ok || 0), op: 0.86 },
    { rot: 'Em MIC', n: Number(es.em_mic || 0), op: 0.72 },
    { rot: 'Em CRT', n: Number(es.em_crt || 0), op: 0.58 },
    { rot: 'Com fatura', n: Number(es.com_fatura || 0), op: 0.44 },
    { rot: 'Chaveados', n: Number(es.chaveados || 0), op: 0.32 },
  ];

  // Hero (2026-08-03): os quatro números que o gerente precisa de manhã.
  const esteira = d?.esteira || {};
  const acao = d?.acao_agora || {};
  const exportado = d?.exportado || {};
  const estoque = d?.estoque || {};
  const prazo = d?.prazo || {};
  const mes = d?.mes || {};

  // Variação vs. mês anterior — a referência que todo KPI precisa ter. Se o mês anterior não
  // tem valor, NÃO se inventa comparação: devolve null e o card declara a ausência. O corpus
  // de BI é explícito — "a regra pede referência, não pede que você fabrique uma".
  const varMes = (() => {
    const a = Number(mes?.atual?.valor || 0), b = Number(mes?.anterior?.valor || 0);
    if (!b) return null;
    return ((a - b) / b) * 100;
  })();

  // Faixa de prazo mais grave que tenha valor. Ordem = urgência jurídica, não estética.
  const prazoFoco = (() => {
    for (const k of ['vencido', 'critico', 'atencao'] as const) {
      if (Number(prazo?.[k]?.valor || 0) > 0) return { chave: k, ...prazo[k] };
    }
    return { chave: 'confortavel', ...(prazo?.confortavel || {}) };
  })();
  // Rótulos na HIPÓTESE MAIS RESTRITIVA (90 dias, produto primário/semi-elaborado). O sistema
  // não classifica manufaturado × primário, então nenhum rótulo AFIRMA prazo — todos declaram
  // a hipótese. E "confortável" não é verde: folga que depende de classificação desconhecida
  // não é boa notícia, é notícia incompleta. Verde aqui seria falsa segurança com valor fiscal.
  const PRAZO_UI: Record<string, { cor: string; bg: string; rotulo: string; icone: string }> = {
    vencido:     { cor: '#F2606B', bg: 'rgba(242,96,107,.16)', rotulo: 'venceria em 90 dias — já passou', icone: '▲' },
    critico:     { cor: '#F2606B', bg: 'rgba(242,96,107,.16)', rotulo: 'até 30 dias na hipótese de 90',   icone: '▲' },
    atencao:     { cor: '#FFD200', bg: 'rgba(255,210,0,.16)',  rotulo: 'até 60 dias na hipótese de 90',   icone: '■' },
    confortavel: { cor: '#41C0E1', bg: 'rgba(65,192,225,.14)', rotulo: 'acima de 60 dias na hipótese de 90', icone: '■' },
  };
  const pui = PRAZO_UI[prazoFoco.chave];
  const travado = Number(acao.total || 0) > 0;
  // sparkline real, normalizada 0..1 sobre a própria série (some quando há < 2 pontos)
  const spark: number[] = porMes.map((m: any) => Number(m.valor) / maxMes);

  return (
    <div className="aehub" style={{ fontFamily: "'IBM Plex Sans',system-ui,sans-serif", fontSize: 11, lineHeight: 1.45, color: 'var(--ae-fg)' }}>
      <style>{HUB_CSS}</style>
      <main style={{ maxWidth: 1480, margin: '0 auto', padding: '20px 22px 34px' }}>

        {/* HERO + KPIs (mapa atrás) */}
        <section style={{ position: 'relative', marginBottom: 18 }}>
          <div style={{
            position: 'absolute', inset: '-14px -14px -22px -14px', zIndex: 0, overflow: 'hidden', pointerEvents: 'none',
            WebkitMaskImage: 'linear-gradient(180deg,#000 0%,#000 90%,rgba(0,0,0,0.45) 97%,transparent 100%)',
            maskImage: 'linear-gradient(180deg,#000 0%,#000 90%,rgba(0,0,0,0.45) 97%,transparent 100%)',
          }}>
            <canvas ref={mapRef} style={{ display: 'block', width: '100%', height: '100%' }} />
          </div>

          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 20 }}>
              <div>
                <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--ae-cyan)', marginBottom: 8 }}>Hub · Visão Geral</div>
                <h1 style={{ margin: 0, fontSize: 34, fontWeight: 300, letterSpacing: '-0.02em', lineHeight: 1 }}>
                  <strong style={{ fontWeight: 700 }}>Aduan</strong><span style={{ color: 'var(--ae-emerald-l)' }}>Exp</span>
                </h1>
                {/* Timestamp sempre visível: decisão sobre dado velho é o erro mais barato de
                    evitar e o mais caro de descobrir (corpus de BI, U3 §7). */}
                <div style={{ marginTop: 9, fontSize: 11.5, color: 'var(--ae-subtle)' }}>
                  Plataforma de exportação aduaneira · Dados reais da operação
                  {d?.atualizado_em && (
                    <span style={{ fontFamily: mono, fontSize: 10.5, marginLeft: 8, opacity: .85 }}>
                      · atualizado {new Date(d.atualizado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </div>
              </div>
              {/* 🔴 REMOVIDO em 07/08/2026 — havia aqui um seletor "Hoje · Semana · Mês" com
                  "Mês" aceso. Os três botões NÃO tinham handler: clicar não filtrava nada, e o
                  painel sempre mostrou a operação inteira. Controle que não controla é pior que
                  controle nenhum — em demonstração para cliente, é a primeira coisa que a pessoa
                  clica. Quando o filtro de período existir de verdade, ele volta com onClick e
                  refazendo a consulta. */}
            </div>

            {/* ─── HERO KPIs — reenquadrados em 2026-08-03 ────────────────────────────
                O painel anterior ancorava tudo na DU-E (que não está em uso) e somava
                `total_nota` de processos NÃO emitidos chamando aquilo de "exportado".
                As sparklines também eram `points` fixos no código — desenho, não dado.
                Agora as 4 perguntas reais do gerente: o que TRAVA · onde está · o que está
                PARADO · o que de fato saiu. Todo número vem do banco. ───────────────── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1.7fr 1fr 1fr', gap: 14 }}>
              {/* Pesos desiguais de propósito: 4 cards iguais = nenhuma hierarquia, e o olho
                  não sabe onde pousar. A ordem é por URGÊNCIA DE DECISÃO — 'Ação agora' pesa
                  mais porque manda fazer algo; a 'Esteira' é larga porque funil de 5 etapas
                  em 1/4 de largura força rótulo ilegível. */}

              {/* 1 · AÇÃO AGORA — a peça central: não conta, NOMEIA.
                  Contar diz que há problema; nomear diz qual é e deixa clicar nele. */}
              <div style={{ ...card(travado ? '0 0 44px -26px rgba(227,90,10,0.55)' : '0 0 44px -26px rgba(25,182,130,0.55)'), padding: '18px 20px', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={kpiLabel}>Ação agora</span>
                  <span style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 8, color: travado ? 'var(--ae-orange)' : 'var(--ae-emerald-l)', background: travado ? 'rgba(227,90,10,0.16)' : 'rgba(25,182,130,0.14)' }}>
                    {travado
                      ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                      : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                  </span>
                </div>

                {!travado ? (
                  <>
                    <div style={{ ...kpiVal, fontSize: 40, marginTop: 10 }}>0</div>
                    <span style={{ fontSize: 11.5, color: 'var(--ae-subtle)', marginTop: 6 }}>
                      Nada travado. Todo processo tem NF-e viva.
                    </span>
                  </>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 8 }}>
                      <span style={{ ...kpiVal, fontSize: 34, color: 'var(--ae-orange)' }}>{num(acao.total)}</span>
                      <span style={{ fontSize: 11, color: 'var(--ae-subtle)' }}>processo(s) parado(s)</span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 10, flex: 1 }}>
                      {(acao.lista || []).map((t: any) => {
                        const rej = t.ult_status === 'REJEITADA';
                        return (
                          <div
                            key={t.id}
                            onClick={() => nav('/exportacao/processos')}
                            title={rej ? (t.motivo_rejeicao || 'NF-e rejeitada pela SEFAZ') : 'NF-e ainda não emitida'}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 8, cursor: 'pointer', background: 'var(--ae-hover)', transition: 'background .18s ease' }}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.09)'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--ae-hover)'; }}
                          >
                            <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 600, color: 'var(--ae-fg)', flexShrink: 0 }}>#{t.numero}</span>
                            <span style={{ fontSize: 11, color: 'var(--ae-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>{t.cliente}</span>
                            <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '0.04em', padding: '2px 6px', borderRadius: 999, flexShrink: 0, color: rej ? '#F2606B' : 'var(--st-warn)', background: rej ? 'rgba(242,96,107,0.14)' : 'var(--st-warn-bg)' }}>
                              {rej ? 'REJEITADA' : 'SEM NF-e'}
                            </span>
                          </div>
                        );
                      })}
                      {Number(acao.total) > (acao.lista || []).length && (
                        <span
                          onClick={() => nav('/exportacao/processos')}
                          style={{ fontSize: 10.5, color: 'var(--ae-subtle)', cursor: 'pointer', paddingLeft: 8, marginTop: 2 }}
                        >
                          + {num(Number(acao.total) - (acao.lista || []).length)} outro(s) — ver todos ›
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>


              {/* 2 · ESTEIRA — onde cada processo está (substitui o donut da DU-E) */}
              <div style={{ ...card('0 0 44px -26px rgba(16,125,194,0.5)'), padding: '16px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={kpiLabel}>Esteira</span>
                  <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--ae-subtle)' }}>{num(esteira.total)} processo(s)</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 12 }}>
                  {ETAPAS.map((et) => {
                    const v = Number(esteira[et.k] || 0);
                    const t = Math.max(1, Number(esteira.total || 0));
                    const pc = Math.round((v / t) * 100);
                    return (
                      <div key={et.k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ae-subtle)', width: 54, flexShrink: 0 }}>{et.rot}</span>
                        <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'var(--ae-ring-track)', overflow: 'hidden' }}>
                          <div style={{ width: pc + '%', height: '100%', borderRadius: 999, background: et.cor, transition: 'width .5s ease' }} />
                        </div>
                        <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 600, width: 18, textAlign: 'right', flexShrink: 0 }}>{v}</span>
                        <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--ae-subtle)', width: 34, textAlign: 'right', flexShrink: 0 }}>{pc}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3 · RELÓGIO DOS 180 DIAS — a régua do negócio.
                  Decisão do dono (05/08/2026): "não existe meta de exportação, o que existe são
                  PRAZOS". A nota do fabricante saiu com fim específico; estourado o prazo, a
                  desoneração cai e o imposto volta com acréscimos. Este card substitui o antigo
                  "Parado em estoque" — mesmo dinheiro, agora COM a régua que o torna acionável.
                  Estado vai em cor + ícone + texto (nunca só cor — daltonismo). */}
              <div style={{ ...card(`0 0 44px -26px ${pui.cor}6b`), padding: '16px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={kpiLabel}>Estoque com fim específico</span>
                  <span style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 8, color: pui.cor, background: pui.bg }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                  </span>
                </div>
                <div style={{ ...kpiVal, marginTop: 12, whiteSpace: 'nowrap', color: prazoFoco.chave === 'confortavel' ? undefined : pui.cor }}>
                  {fmtCompacto(prazoFoco.valor)}
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 6, padding: '2px 8px', borderRadius: 99, background: pui.bg, color: pui.cor, fontSize: 10.5, fontWeight: 700, fontFamily: mono }}>
                  <span>{pui.icone}</span> {pui.rotulo}
                </div>
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--ae-subtle)', lineHeight: 1.5 }}>
                  <b>{num(prazoFoco.notas)}</b> nota(s) de compra · total parado <b>{fmtCompacto(estoque.valor)}</b>
                  {/* Mostra a DATA DE ENTRADA (fato) e as DUAS hipóteses de prazo — nunca um
                      "faltam N dias" cravado. O prazo depende de classificação que o sistema
                      não tem e que é ato do contador. */}
                  {Array.isArray(prazo.proximas) && prazo.proximas.length > 0 && (
                    <><br />NF <b>{prazo.proximas[0].numero}</b>, emitida {dBR(prazo.proximas[0].data_emissao)} —
                      {' '}<b>{prazo.proximas[0].dias}d</b> se primário · <b>{prazo.proximas[0].dias_manufaturado}d</b> se manufaturado</>
                  )}
                </div>
                {prazo.classificacao_indisponivel && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--ae-hairline, rgba(174,191,206,.10))', fontSize: 10, color: 'var(--ae-subtle)', lineHeight: 1.45 }}>
                    ⚠ O prazo muda pela metade conforme o produto: <b>180 dias</b> se manufaturado,
                    {' '}<b>90</b> se primário/semi-elaborado — e o <b>ICMS conta da saída</b>, não da emissão.
                    O sistema não classifica o produto: <b>confirme com o contador</b>.
                  </div>
                )}
                {prazo.precisa_humano && (
                  <div style={{ marginTop: 7, fontSize: 10.5, color: '#F2606B', fontWeight: 700 }}>
                    ▲ Há nota no limite — trate com o despachante/contador, não pela tela.
                  </div>
                )}
              </div>

              {/* 4 · EXPORTADO — só o que tem NF-e AUTORIZADA */}
              <div style={{ ...card('0 0 44px -26px rgba(65,192,225,0.45)'), padding: '16px 18px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={kpiLabel}>Exportado</span>
                  <span style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 8, color: 'var(--ae-cyan)', background: 'rgba(65,192,225,0.16)' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M23 6l-9.5 9.5-5-5L1 18" /><path d="M17 6h6v6" /></svg>
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 9, marginTop: 12 }}>
                  <span style={{ ...kpiVal, whiteSpace: 'nowrap' }}>{fmtCompacto(exportado.valor)}</span>
                  <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, color: 'var(--ae-subtle)' }}>{num(exportado.notas)} NF-e</span>
                </div>
                {/* Referência obrigatória do KPI. Quando o mês anterior não tem valor, DECLARA a
                    ausência — nunca fabrica a variação para cumprir a regra. Estado em cor +
                    ícone + texto. */}
                <div style={{ fontSize: 10.5, marginTop: 5 }}>
                  {varMes === null ? (
                    <span style={{ color: 'var(--ae-subtle)' }}>sem comparativo — mês anterior sem exportação</span>
                  ) : (
                    <span style={{ color: varMes >= 0 ? '#3DD797' : '#F2606B', fontFamily: mono, fontWeight: 700 }}>
                      {varMes >= 0 ? '▲' : '▼'} {Math.abs(varMes).toFixed(1)}%{' '}
                      <span style={{ color: 'var(--ae-subtle)', fontWeight: 400 }}>vs. mês anterior</span>
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', marginTop: 3 }}>somente notas autorizadas</div>
                {spark.length > 1 && (
                  <svg viewBox="0 0 240 34" preserveAspectRatio="none" style={{ display: 'block', width: '100%', height: 30, marginTop: 6 }}>
                    <polyline points={spark.map((y, i) => (i / (spark.length - 1)) * 240 + ',' + (34 - y * 28)).join(' ')} fill="none" stroke="#41C0E1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
                  </svg>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ═══ GRÁFICOS ═══ A grade de tabelas saiu em 07/08/2026 a pedido do dono ("remova as
             matrizes, foque em 3 ou 4 gráficos"). Tabela é ótima para ler valor exato — e era
             exatamente isso que o Hub NÃO precisava: quem abre o painel de manhã quer ver a
             situação, não conferir linha a linha. O detalhe continua nas telas de cada módulo. */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: 14, alignItems: 'stretch', marginBottom: 14 }}>

          {/* 1 · O CONTROLE CENTRAL DO FIM ESPECÍFICO — cada XML de entrada, quanto já saiu.
                 É a pergunta que a fiscalização faz e que o exportador raramente sabe responder. */}
          <section style={{ ...panel, padding: '16px 18px', position: 'relative', zIndex: 1 }}>
            <TituloPainel t="XMLs de entrada · situação de exportação"
              sub={`${sitXml.notas} ${sitXml.notas === 1 ? 'nota de entrada importada' : 'notas de entrada importadas'} · classificação por nota`} />
            {sitXml.notas === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--ae-subtle)', padding: '18px 0' }}>
                Nenhuma nota de entrada importada ainda. O controle começa a valer quando o primeiro XML da indústria entrar.
              </div>
            ) : (
              <>
                <BarraRot rotulo="Exportada 100%" n={sitXml.exportada_100} total={sitXml.notas} valor={sitXml.valor_100} cor={CH.ok} sub="nada em aberto" />
                <BarraRot rotulo="Exportada em parte" n={sitXml.parcial} total={sitXml.notas} valor={sitXml.valor_parcial} cor={CH.parcial} sub="valor do que ainda falta sair" alerta={sitXml.parcial > 0} />
                <BarraRot rotulo="Sem exportação" n={sitXml.sem_export} total={sitXml.notas} valor={sitXml.valor_sem_export} cor={CH.sem} sub="comprada, ainda não usada" />
                {/* Ressalva obrigatória: `consumo_entrada` baixa no VÍNCULO, não na autorização.
                    Sem esta linha o painel chamaria de exportado o que só foi prometido. */}
                {sitXml.comprometidas > 0 && (
                  <div style={{ marginTop: 4, padding: '9px 11px', borderRadius: 8, background: 'var(--st-warn-bg)', border: '1px solid rgba(227,90,10,0.25)', fontSize: 11, color: 'var(--ae-muted)', lineHeight: 1.45 }}>
                    <b style={{ color: 'var(--st-warn)' }}>{sitXml.comprometidas}</b> {sitXml.comprometidas === 1 ? 'nota tem mercadoria prometida' : 'notas têm mercadoria prometida'} a processo <b>sem NF-e autorizada</b> — está reservada, mas ainda não saiu do país. Não entra em “exportada”.
                  </div>
                )}
              </>
            )}
          </section>

          {/* 2 · RELÓGIO DO FIM ESPECÍFICO — quanto tempo resta para o que ainda não saiu. */}
          <section style={{ ...panel, padding: '16px 18px', position: 'relative', zIndex: 1 }}>
            <TituloPainel t="Prazo do fim específico"
              sub={`${totPrazo} ${totPrazo === 1 ? 'nota com saldo em aberto' : 'notas com saldo em aberto'} · pior caso ${d?.prazo?.dias_primario ?? 90} dias`} />
            {totPrazo === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--ae-subtle)', padding: '18px 0' }}>Nenhuma nota com saldo em aberto — nada correndo contra o prazo.</div>
            ) : (
              <>
                <BarraRot rotulo="Prazo vencido" n={d.prazo.vencido.notas} total={totPrazo} valor={d.prazo.vencido.valor} cor={CH.vencido} alerta={d.prazo.vencido.notas > 0} />
                <BarraRot rotulo="Crítico · até 30 dias" n={d.prazo.critico.notas} total={totPrazo} valor={d.prazo.critico.valor} cor={CH.critico} alerta={d.prazo.critico.notas > 0} />
                <BarraRot rotulo="Atenção · 31 a 60 dias" n={d.prazo.atencao.notas} total={totPrazo} valor={d.prazo.atencao.valor} cor={CH.atencao} />
                <BarraRot rotulo="Confortável · mais de 60" n={d.prazo.confortavel.notas} total={totPrazo} valor={d.prazo.confortavel.valor} cor={CH.confortavel} />
                {/* Denominador declarado: sem isto, "8 notas" aqui ao lado de "14 notas" no
                    gráfico da esquerda faz quem olha desconfiar dos dois números. */}
                {Number(d?.prazo?.notas_sem_data || 0) > 0 && (
                  <div style={{ fontSize: 10.5, color: 'var(--st-warn)', lineHeight: 1.45, marginTop: 2, marginBottom: 6 }}>
                    ⚠ {d.prazo.notas_sem_data} {d.prazo.notas_sem_data === 1 ? 'nota com saldo ficou de fora' : 'notas com saldo ficaram de fora'} — sem data de emissão no XML, não há de onde contar o prazo.
                  </div>
                )}
                {d?.prazo?.classificacao_indisponivel && (
                  <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', lineHeight: 1.45, marginTop: 2 }}>
                    Faixas calculadas pelo <b>pior caso ({d.prazo.dias_primario} dias</b>, produto primário ou semi-elaborado). Manufaturado tem {d.prazo.dias_manufaturado} dias — o sistema não classifica o produto, quem classifica é o contador.
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* CONTENT GRID */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1.1fr 1fr', gap: 14, alignItems: 'start' }}>

          {/* 3 · ESTEIRA — onde cada processo está no caminho até o documento final. */}
          <section style={{ ...panel, padding: '16px 18px', position: 'relative', zIndex: 1 }}>
            <TituloPainel t="Esteira dos processos" sub={`${esteiraFunil[0]?.n ?? 0} processos ativos · quantos chegaram a cada etapa`} />
            {(esteiraFunil[0]?.n ?? 0) === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--ae-subtle)', padding: '18px 0' }}>Sem processos ativos.</div>
            ) : esteiraFunil.map((e) => (
              // Escala ORDINAL: uma cor só, luminosidade decrescente ao longo das etapas —
              // é o que a regra manda para sequência, e evita fingir que etapa é categoria.
              <BarraRot key={e.rot} rotulo={e.rot} n={e.n} total={esteiraFunil[0].n} cor={`rgba(31,174,132,${e.op})`} />
            ))}
          </section>

          {/* 4 · Exportado por mês */}
          <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section style={{ ...panel, padding: '16px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Exportado por mês</div>
                  <div style={{ fontSize: 10.5, color: 'var(--ae-subtle)', marginTop: 2 }}>Valor de exportação · R$</div>
                </div>
              </div>
              <svg viewBox="0 0 320 178" style={{ display: 'block', width: '100%', height: 'auto', marginTop: 12, fontFamily: mono }}>
                <g stroke="var(--ae-hairline)" strokeWidth="1">
                  <line x1="36" y1="10" x2="312" y2="10" /><line x1="36" y1="42.5" x2="312" y2="42.5" /><line x1="36" y1="75" x2="312" y2="75" /><line x1="36" y1="107.5" x2="312" y2="107.5" /><line x1="36" y1="140" x2="312" y2="140" />
                </g>
                <g fill="var(--ae-subtle)" fontSize="9" textAnchor="end">
                  {[0, 1, 2, 3, 4].map((i) => <text key={i} x="30" y={13 + i * 32.5}>{kAxis(maxMes * (1 - i * 0.25))}</text>)}
                </g>
                <defs><linearGradient id="bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#52C7E6" /><stop offset="1" stopColor="#107DC2" /></linearGradient></defs>
                {porMes.map((m: any, i: number) => { const h = Math.max(2, (Number(m.valor) / maxMes) * 128); const x = 44 + i * 44; return <rect key={i} x={x} y={140 - h} width="24" height={h} rx="4" fill="url(#bar)"><title>{mesLabel(m.mes)}: {fmtBRL(m.valor)} · {m.qtd} proc.</title></rect>; })}
                <g fill="var(--ae-muted)" fontSize="9" textAnchor="middle">
                  {porMes.map((m: any, i: number) => <text key={i} x={44 + i * 44 + 12} y="153">{mesLabel(m.mes)}</text>)}
                </g>
              </svg>
            </section>
          </div>

          {/* 5 · Últimas Atualizações — linha do tempo, não tabela: aqui interessa a ordem
                 dos acontecimentos, não comparar valores coluna a coluna. */}
          <section style={{ ...panel, padding: '16px 18px', position: 'relative', zIndex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 14 }}>Últimas Atualizações</div>
              <div>
                {recentes.length === 0 && <div style={{ fontSize: 11.5, color: 'var(--ae-subtle)' }}>Sem movimentações recentes.</div>}
                {recentes.slice(0, 5).map((r: any, i: number) => {
                  const st: St = (r.numero_due || r.chave_due) ? 'ok' : 'info';
                  return (
                    <div key={r.id || i} style={{ display: 'flex', gap: 12, paddingBottom: 15 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0 }}>
                        <span style={{ width: 9, height: 9, borderRadius: '50%', marginTop: 2, background: SC[st].col, boxShadow: '0 0 0 3px ' + SC[st].glow }} />
                        <span style={{ flex: 1, width: 1, marginTop: 3, background: 'var(--ae-hairline)' }} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, lineHeight: 1.4, color: 'var(--ae-fg)' }}>Processo Nº {r.numero} · {r.cliente_nome}</div>
                        <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--ae-subtle)', marginTop: 3 }}>{(r.numero_due || r.chave_due) ? 'Exportado' : 'Em andamento'} · {dBR(r.data)} · {fmtBRL(r.total_nota)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
          </section>
        </div>
      </main>
    </div>
  );
}
