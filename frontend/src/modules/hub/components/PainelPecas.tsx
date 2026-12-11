import { useState } from 'react';
import { brl, compacto, limpa, mesCurto, num } from '../painelBase';

// Peças visuais do painel inicial novo (escopo de MÓDULO — nunca componente dentro do render).
// As classes `idp-*` estão em identidade.css.

/** Brilho que acompanha o ponteiro SOBRE o cartão (só no hover; nada se mexe sozinho). */
const brilho = (e: React.PointerEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`);
};

/** Superfície de vidro; `i` é a ordem da entrada única em cascata. */
export function Vidro({ i, className = '', style, children }: { i: number; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return <article className={`idp-vidro ${className}`} style={{ '--i': i, ...style } as React.CSSProperties} onPointerMove={brilho}>{children}</article>;
}

export function Selo({ tom, ponto = true, children }: { tom: 'ok' | 'aviso' | 'risco' | 'neutra'; ponto?: boolean; children: React.ReactNode }) {
  return <span className={`id-situ id-situ--${tom}`}>{ponto && <span className="id-ponto" />}{children}</span>;
}

export function Trilha({ pct, altura }: { pct: number; altura?: number }) {
  return <div className="idp-trilha" style={altura ? { height: altura } : undefined}><i style={{ width: `${Math.max(pct > 0 ? 1.5 : 0, Math.min(100, pct))}%` }} /></div>;
}

/** Curva dos 12 meses (R$ das NF-e autorizadas), a partir do zero; tracejado = mesmo mês do ano anterior. */
export function CurvaMensal({ serie }: { serie: any[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = 120;
  const temAnterior = serie.some((m) => Number(m.valor_ano_anterior) > 0);
  const max = Math.max(1, ...serie.map((m) => Math.max(Number(m.valor), Number(m.valor_ano_anterior))));
  const passo = W / Math.max(1, serie.length);
  const pontos = (campo: string) => serie.map((m, i) => [(i + 0.5) * passo, H - 4 - (Number(m[campo]) / max) * (H - 14)]);
  // tangente horizontal em cada ponto: a curva não passa acima nem abaixo dos valores reais
  const caminho = (p: number[][]) => p.reduce((d, b, i) => {
    if (!i) return `M${b[0]},${b[1]}`;
    const a = p[i - 1], m = (a[0] + b[0]) / 2;
    return `${d} C${m},${a[1]} ${m},${b[1]} ${b[0]},${b[1]}`;
  }, '');
  const sel = serie[hover ?? serie.length - 1];
  if (!sel) return null;
  const atual = pontos('valor');
  const d = caminho(atual);
  return (
    <div className="idp-divisa idp-curva">
      <div className="idp-lin" style={{ flexWrap: 'wrap' }}>
        <span>Exportado por mês · 12 meses{temAnterior ? ' · tracejado = ano anterior' : ' · sem histórico do ano anterior'}</span>
        <span className="idp-num" style={{ letterSpacing: 0 }}>
          {mesCurto(sel.mes)}/{String(sel.mes).slice(0, 4)} · {brl(sel.valor)}
          {temAnterior && <span style={{ color: 'var(--id-texto-3)' }}> · antes {compacto(sel.valor_ano_anterior)}</span>}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onMouseLeave={() => setHover(null)} role="img" aria-label="Exportado por mês nos últimos 12 meses">
        <defs><linearGradient id="idp-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2ed4be" stopOpacity=".34" /><stop offset="1" stopColor="#2ed4be" stopOpacity="0" /></linearGradient></defs>
        <path d={`${d} L${atual[atual.length - 1][0]},${H} L${atual[0][0]},${H}Z`} fill="url(#idp-area)" />
        {temAnterior && <path d={caminho(pontos('valor_ano_anterior'))} fill="none" stroke="#5C7D96" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        <path d={d} fill="none" stroke="#2ed4be" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {hover !== null && atual[hover] && <line x1={atual[hover][0]} x2={atual[hover][0]} y1="0" y2={H} stroke="var(--id-fio)" vectorEffect="non-scaling-stroke" />}
        {serie.map((m, i) => <rect key={m.mes} x={i * passo} y="0" width={passo} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      </svg>
      <div className="idp-meses">{serie.map((m) => <span key={m.mes} style={m === sel ? { color: '#fff' } : undefined}>{mesCurto(m.mes)}</span>)}</div>
    </div>
  );
}

/** Mostrador em arco (220°): % de 0 a 100; sem base (`null`) mostra traço. */
export function Mostrador({ pct }: { pct: number | null }) {
  const arco = 'M21 96 A54 54 0 1 1 111 96';
  const rotulo = pct === null ? '' : num(Math.floor(pct)); // 99,8% não pode virar "100%" havendo rejeição
  return (
    <svg width="132" height="116" viewBox="0 0 132 116" style={{ flex: 'none' }} role="img" aria-label={pct === null ? 'Sem emissão no período' : `${rotulo}% das NF-e autorizadas de primeira`}>
      <defs><linearGradient id="idp-arco" x1="0" x2="1"><stop offset="0" stopColor="#017d97" /><stop offset="1" stopColor="#2ed4be" /></linearGradient></defs>
      <path d={arco} fill="none" stroke="#1b2a2e" strokeWidth="9" strokeLinecap="round" />
      {!!pct && <path d={arco} fill="none" stroke="url(#idp-arco)" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${pct} 100`} />}
      <text x="66" y="70" textAnchor="middle" fill="#fff" style={{ font: '700 30px var(--id-f-tecnica)' }}>{pct === null ? '—' : `${rotulo}%`}</text>
      <text x="66" y="90" textAnchor="middle" fill="#8fa9a9" style={{ font: '600 12px var(--id-f-texto)' }}>de primeira</text>
    </svg>
  );
}

const CORES_ROSCA = ['#f93f4e', '#f59e0a', '#68acbf', '#8fa9a9'];

/** Texto do motivo para a tela: sem a chave entre colchetes, e falha de comunicação em português. */
function resumirMotivos(motivos: any[]) {
  const por = new Map<string, { cstat: string; texto: string; n: number }>();
  for (const m of motivos) {
    const bruto = limpa(m.motivo) || '';
    const semResposta = /ESoap|WinHttp|timed out/i.test(bruto);
    const texto = semResposta ? 'SEFAZ não respondeu (tempo esgotado)'
      : bruto.replace(/\s*\[[^\]]*\]/g, '').replace(/^Rejei(c|ç)(a|ã)o:\s*/i, '') || '—';
    const cstat = semResposta ? '' : String(m.cstat ?? '');
    const item = por.get(cstat + texto) || { cstat, texto, n: 0 };
    item.n += Number(m.n);
    por.set(cstat + texto, item);
  }
  return [...por.values()].sort((a, b) => b.n - a.n);
}

/** Rosca dos motivos de rejeição (os que o servidor devolve: os 4 mais frequentes), com o texto ao lado. */
export function Rosca({ motivos: brutos }: { motivos: any[] }) {
  const motivos = resumirMotivos(brutos);
  const total = motivos.reduce((s, m) => s + Number(m.n), 0);
  let acumulado = 0;
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: 14 }}>
      <svg width="104" height="104" viewBox="0 0 42 42" style={{ flex: 'none' }} aria-hidden="true">
        <g transform="rotate(-90 21 21)" fill="none" strokeWidth="6">
          {motivos.map((m, i) => {
            const pc = total ? (Number(m.n) / total) * 100 : 0;
            const ini = acumulado; acumulado += pc;
            return <circle key={i} cx="21" cy="21" r="15.9" stroke={CORES_ROSCA[i % 4]} pathLength="100" strokeDasharray={`${Math.max(0.5, pc - (motivos.length > 1 ? 1.5 : 0))} 100`} strokeDashoffset={-ini} />;
          })}
        </g>
        <text x="21" y="24" textAnchor="middle" fill="#fff" style={{ font: '700 9px var(--id-f-tecnica)' }}>{total}</text>
      </svg>
      <div style={{ fontSize: 12.5, color: 'var(--id-texto-2)', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
        {motivos.map((m, i) => (
          <div key={i} style={{ lineHeight: 1.4 }}><b className="idp-num" style={{ color: CORES_ROSCA[i % 4] }}>{m.cstat}</b> {m.texto} · {num(m.n)}×</div>
        ))}
      </div>
    </div>
  );
}
