import { useEffect, useMemo, useRef, useState } from 'react';
import '@/shared/styles/identidade.css';
import { useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { useNetworkMap, HubPage } from './HubPage';
import { OeaModal, useAvisoOea } from '../components/AvisoOea';
import { PainelAvisos, montarAvisos, useAvisoCct } from '../components/PainelAvisos';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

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

const mono = 'var(--id-f-tecnica)';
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

// ── Texto vindo de XML/ERP: "&amp;amp;" aparecia na tela ("MOTTIN &amp;amp; PAVIN") ───────────
// O nome do fornecedor chega do XML da nota já com a entidade escapada (e às vezes DUAS vezes);
// o React escapa de novo ao desenhar. Decodifica até estabilizar — só para EXIBIR.
const limpa = (s: any): string => {
  let t = String(s ?? '');
  for (let i = 0; i < 3 && /&(amp|lt|gt|quot|#39);/.test(t); i++) {
    t = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  return t;
};

// ── Tokens que o painel usava do Hub antigo, traduzidos para a identidade ───────────────────
const HUB_ID_CSS = `
.id-hub{ --ae-cyan: var(--id-nevoa); --ae-emerald-l: var(--id-ok); --ae-orange: var(--id-aviso); --st-warn: var(--id-aviso);
  --ae-ring-track: rgba(255,255,255,0.12); --ae-glass-border: var(--id-borda); }
.id-hub *{ box-sizing: border-box; }
.id-hub .id-titulo-hero{ display: block; }
.id-hub .id-sup-papel{ --ae-ring-track: #dde5e5; }
.id-hub .id-sup-marca{ --ae-ring-track: rgba(255,255,255,0.28); }
.id-hub .hub-lin{ transition: background-color .2s; }
.id-hub .hub-lin:hover{ background: var(--ae-hover); }
.id-hub .hub-tit{ font: 700 16px/1.2 var(--id-f-titulo); color: var(--id-forte); letter-spacing: -0.005em; }
.id-hub .hub-sub{ font-size: 12.5px; color: var(--id-texto-3); margin-top: 3px; line-height: 1.4; }
.id-hub .hub-rot{ font: 600 12px var(--id-f-texto); letter-spacing: 0.06em; text-transform: uppercase; color: var(--id-texto-3); }
.id-hub .hub-corpo{ max-width: 1480px; margin: 0 auto; padding: 16px 28px 36px; display: grid; grid-template-columns: minmax(0, 1fr) clamp(250px, 21vw, 310px); gap: 16px; align-items: start; }
.id-hub .hub-col{ min-width: 0; display: flex; flex-direction: column; gap: 14px; container-type: inline-size; container-name: hubcol; }
.id-hub .hub-trilho{ position: sticky; top: 12px; display: flex; flex-direction: column; overflow: hidden; max-height: calc(100vh - 150px); min-height: 360px; }
.id-hub .hub-trilho__cab{ padding: 16px 16px 14px; border-bottom: 1px solid var(--id-borda); }
.id-hub .hub-trilho__nome{ font: 700 24px/1 var(--id-f-titulo); color: var(--id-forte); letter-spacing: -0.01em; }
.id-hub .hub-trilho__sub{ font-size: 12.5px; color: var(--id-texto-3); margin-top: 6px; line-height: 1.5; }
.id-hub .hub-trilho__lista{ display: grid; gap: 8px; align-content: start; padding: 12px; overflow: auto; min-height: 0; flex: 1; }
.id-hub .hub-aviso{ padding: 12px 13px; border: 1px solid var(--id-borda); border-radius: 12px; background: rgba(255,255,255,0.02); }
.id-hub .hub-aviso p{ margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--id-texto-2); }
.id-hub .hub-aviso p b{ color: var(--id-forte); }
.id-hub .hub-aviso__link{ margin-top: 8px; padding: 0; background: none; border: none; cursor: pointer; font: 600 12.5px var(--id-f-texto); color: var(--id-nevoa); }
.id-hub .hub-aviso__link:hover{ text-decoration: underline; }
.id-hub .hub-trilho__rodape{ padding: 11px 16px; border-top: 1px solid var(--id-borda); font-size: 12px; color: var(--id-texto-3); display: grid; gap: 2px; }
.id-hub .hub-trilho__rodape b{ font: 600 12px var(--id-f-tecnica); color: var(--id-texto-2); letter-spacing: 0.06em; }
.id-hub .hub-grade-kpi{ display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
@container hubcol (max-width: 980px){
  .id-hub .hub-grade-kpi{ grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .id-hub .hub-grade-kpi > :nth-child(-n+3){ grid-column: span 2; }
  .id-hub .hub-grade-kpi > :nth-child(n+4){ grid-column: span 3; }
}
@container hubcol (max-width: 760px){
  .id-hub .hub-grade-2, .id-hub .hub-grade-3, .id-hub .hub-grade-4{ grid-template-columns: minmax(0, 1fr); }
}
.id-hub .hub-grade-2{ display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 14px; align-items: stretch; }
.id-hub .hub-prazo{ flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 16px; }
.id-hub .hub-prazo__notas{ border-top: 1px solid var(--id-borda); padding-top: 12px; }
.id-hub .hub-grade-3{ display: grid; grid-template-columns: minmax(0, 8fr) minmax(0, 4fr); gap: 14px; }
.id-hub .hub-grade-4{ display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 14px; }
@media (max-width: 1000px){
  .id-hub .hub-corpo{ grid-template-columns: minmax(0, 1fr); }
  .id-hub .hub-trilho{ position: static; max-height: none; }
}
`;

// ── Peças visuais (escopo de MÓDULO — nunca componente dentro do render) ───────────────────
/** Variação contra o período de comparação. `menorMelhor` inverte a leitura (dias, retrabalho). O sinal
 *  vai em SETA + número (nunca só cor); a cor vem dos tokens da superfície onde o cartão está. */
function Delta({ atual, anterior, menorMelhor, sufixo = '%', absoluto }: { atual: number; anterior: number | null | undefined; menorMelhor?: boolean; sufixo?: string; absoluto?: boolean }) {
  if (anterior === null || anterior === undefined || (!absoluto && !anterior)) return <span style={{ color: 'var(--id-texto-3)' }}>sem base de comparação</span>;
  const v = absoluto ? atual - anterior : ((atual - anterior) / anterior) * 100;
  if (Math.abs(v) < 0.05) return <span style={{ color: 'var(--id-texto-3)', fontFamily: mono }}>= estável</span>;
  const melhorou = menorMelhor ? v < 0 : v > 0;
  return (
    <span style={{ color: melhorou ? 'var(--id-ok)' : 'var(--id-risco)', fontFamily: mono, fontWeight: 700 }}>
      {v > 0 ? '▲' : '▼'} {num(Math.abs(v), 1)}{sufixo}
    </span>
  );
}

function Kpi({ titulo, valor, sub, delta, dica, superficie }: { titulo: string; valor: React.ReactNode; sub?: React.ReactNode; delta?: React.ReactNode; dica?: string; superficie?: 'marca' | 'meiotom' }) {
  return (
    <div className={`id-cartao id-kpi ${superficie ? `id-sup-${superficie}` : ''}`} style={{ padding: '14px 18px 15px' }} title={dica}>
      <div className="hub-rot">{titulo}</div>
      <div className="id-kpi__v" style={{ fontSize: 30, marginTop: 8 }}>{valor}</div>
      {delta && <div style={{ fontSize: 12.5, marginTop: 5 }}>{delta}</div>}
      {sub && <div style={{ fontSize: 12.5, color: 'var(--id-texto-3)', marginTop: 3, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );
}

function Titulo({ t, sub, acao }: { t: string; sub?: string; acao?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
      <div style={{ minWidth: 0 }}>
        <div className="hub-tit">{t}</div>
        {sub && <div className="hub-sub">{sub}</div>}
      </div>
      {acao}
    </div>
  );
}

/** Tooltip flutuante simples (posição relativa ao contêiner do gráfico). */
function Dica({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, transform: 'translate(-50%, calc(-100% - 8px))', pointerEvents: 'none', zIndex: 5,
      background: 'var(--id-abismo)', border: '1px solid var(--id-borda)', borderRadius: 8, padding: '6px 10px', fontSize: 12.5, whiteSpace: 'nowrap', boxShadow: '0 8px 20px rgba(0,0,0,.45)' }}>
      {children}
    </div>
  );
}

/** Barras mensais (ano atual) + linha fina do mesmo mês no ano anterior — um eixo só. */
function GraficoMensal({ serie }: { serie: any[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 210, L = 50, R = 10, T = 12, B = 30;
  const max = Math.max(1, ...serie.map((m) => Math.max(Number(m.valor), Number(m.valor_ano_anterior))));
  const passo = (W - L - R) / Math.max(1, serie.length);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const temAnterior = serie.some((m) => Number(m.valor_ano_anterior) > 0);
  const eixo = [0, 0.5, 1].map((f) => max * f);
  const curto = (v: number) => (v >= 1e6 ? `${num(v / 1e6, 1)}M` : `${num(v / 1e3)}k`);
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', width: '100%', height: 'auto', fontFamily: mono }} onMouseLeave={() => setHover(null)}>
        {eixo.map((v, i) => <g key={i}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--id-fio)" strokeOpacity=".5" /><text x={L - 7} y={y(v) + 4} fontSize="12" textAnchor="end" fill="var(--id-texto-3)">{curto(v)}</text></g>)}
        {serie.map((m, i) => {
          const v = Number(m.valor), x = L + i * passo + passo * 0.22, w = passo * 0.56;
          return (
            <g key={m.mes} onMouseEnter={() => setHover(i)}>
              <rect x={L + i * passo} y={T} width={passo} height={H - T - B} fill="transparent" />
              {v > 0 && <rect x={x} y={y(v)} width={w} height={Math.max(2, H - B - y(v))} rx="4" fill={COR.exp} opacity={hover === null || hover === i ? 1 : 0.55} />}
              <text x={x + w / 2} y={H - 9} fontSize="12" textAnchor="middle" fill={hover === i ? 'var(--id-texto)' : 'var(--id-texto-3)'}>{mesCurto(m.mes)}</text>
            </g>
          );
        })}
        {temAnterior && (
          <polyline fill="none" stroke={COR.anterior} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
            points={serie.map((m, i) => `${L + i * passo + passo / 2},${y(Number(m.valor_ano_anterior))}`).join(' ')} />
        )}
        {hover !== null && <line x1={L + hover * passo + passo / 2} x2={L + hover * passo + passo / 2} y1={T} y2={H - B} stroke="var(--id-fio)" />}
      </svg>
      {hover !== null && serie[hover] && (
        <Dica x={`${((L + hover * passo + passo / 2) / W) * 100}%` as any} y={`${(y(Math.max(Number(serie[hover].valor), Number(serie[hover].valor_ano_anterior))) / H) * 100}%` as any}>
          <div style={{ fontWeight: 700, marginBottom: 2 }}>{mesCurto(serie[hover].mes)}/{String(serie[hover].mes).slice(0, 4)}</div>
          <div><span style={{ color: COR.exp }}>■</span> {brl(serie[hover].valor)}</div>
          {temAnterior && <div style={{ color: 'var(--id-texto-2)' }}><span style={{ color: COR.anterior }}>━</span> ano anterior {brl(serie[hover].valor_ano_anterior)}</div>}
        </Dica>
      )}
      <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: 'var(--id-texto-2)', marginTop: 6, flexWrap: 'wrap' }}>
        <span><span style={{ color: COR.exp }}>■</span> exportado no mês (NF-e autorizada)</span>
        {temAnterior ? <span><span style={{ color: COR.anterior }}>━</span> mesmo mês do ano anterior</span> : <span style={{ color: 'var(--id-texto-3)' }}>sem histórico do ano anterior no sistema</span>}
      </div>
    </div>
  );
}

/** Barras horizontais de participação (uma série, uma cor; "Demais" em cinza). */
function BarrasParticipacao({ itens, total }: { itens: { nome: string; valor: number; notas?: number; outros?: boolean }[]; total: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {itens.map((it) => {
        const pct = total > 0 ? (it.valor / total) * 100 : 0;
        const nome = limpa(it.nome);
        return (
          <div key={it.nome} title={`${nome}: ${brl(it.valor)}${it.notas ? ` · ${it.notas} NF-e` : ''}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 5 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: it.outros ? 'var(--id-texto-2)' : 'var(--id-texto)' }}>{nome}</span>
              <span style={{ fontFamily: mono, flex: 'none' }}><b>{num(pct, 1)}%</b> <span style={{ color: 'var(--id-texto-3)' }}>{compacto(it.valor)}</span></span>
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

// ── Página ────────────────────────────────────────────────────────────────────────────────
// Reavaliação do quadro (26/11/2026) — a identidade nova (a mesma da DU-E e de Processos) escolhe a
// superfície do cartão pelo SIGNIFICADO (ver identidade.css) e a posição pela PERGUNTA do operador:
//   1) "como foi o período?"            → hero + 5 indicadores (o de destaque, Exportado, em MARCA)
//   2) "o que está me custando prazo?"  → Prazo do fim específico em PAPEL (risco), largo, à esquerda;
//                                         à direita, empilhados: Ação agora (escuro) e Esteira (meio-tom)
//   3) "como anda o dinheiro?"          → tendência (largo) + para quem exportamos
//   4) "de onde vem e o que trava?"     → de quem compramos + Qualidade da emissão (MARCA quando limpa,
//                                         PAPEL quando há rejeição ou venda interna — marca nunca leva risco)
// Limites da casa: ≤ 2 papel, ≤ 2 marca, ≤ 1 meio-tom por tela; nunca duas iguais vizinhas.
export interface PainelBIViewProps {
  periodo: Periodo; setPeriodo: (p: Periodo) => void;
  op: any; bi: any; carregando: boolean; erro: string; onClassico: () => void;
  irPara: (rota: string) => void; mapa?: boolean;
}

export function PainelBIView({ periodo, setPeriodo, op, bi, carregando, erro, onClassico, irPara, mapa = true }: PainelBIViewProps) {
  const mapRef = useRef<HTMLCanvasElement>(null);
  useNetworkMap(mapRef);
  const per = PERIODOS.find((p) => p.id === periodo)!;
  const jan = useMemo(() => janelas(periodo), [periodo]);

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
  const motivos: any[] = bi?.motivos_rejeicao || [];
  // Marca nunca leva risco/atenção: limpa → marca; qualquer rejeição ou venda interna → papel.
  const emissaoLimpa = motivos.length === 0 && !(A && A.interno > 0);
  const oea = useAvisoOea();
  const cct = useAvisoCct();
  const avisos = useMemo(
    () => montarAvisos({ op, bi, irPara, oea: { visivel: !oea.oculto, abrir: oea.abrir }, cct: { visivel: !cct.oculto } }),
    [op, bi, irPara, oea.oculto, cct.oculto], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const leituraEm = useMemo(() => (bi?.gerado_em ? new Date(bi.gerado_em) : null), [bi?.gerado_em]);

  return (
    <div className="id-raiz id-hub" style={{ minHeight: '100%', flex: 'none', marginBottom: -38, paddingBottom: 38 }}>
      <style>{HUB_ID_CSS}</style>

      {/* ── HERO: título, período e o mapa de rotas (decisão do dono, 18/11 — fica) ── */}
      <header className="id-hero" style={{ padding: '20px 28px 22px' }}>
        {mapa && (
          <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', opacity: 0.8,
            WebkitMaskImage: 'linear-gradient(180deg,#000 0%,#000 70%,transparent 100%)', maskImage: 'linear-gradient(180deg,#000 0%,#000 70%,transparent 100%)' }}>
            <canvas ref={mapRef} style={{ display: 'block', width: '100%', height: '100%' }} />
          </div>
        )}
        <span className="id-mais" style={{ right: 46, top: 18 }} />
        <div style={{ maxWidth: 1480, margin: '0 auto', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo" style={{ letterSpacing: '.2em' }}>Painel · Inteligência da operação</div>
            <h1 className="id-titulo-hero" style={{ margin: '6px 0 4px' }}>Aduan<em style={{ fontStyle: 'normal', color: 'var(--id-ok)' }}>Exp</em></h1>
            <div style={{ fontSize: 12.5, color: 'var(--id-texto-2)' }}>
              {dBR(jan.de)} a {dBR(jan.ate)} · comparado ao {per.cmp} ({dBR(jan.cde)} a {dBR(jan.cate)})
              {bi?.gerado_em && <span style={{ fontFamily: mono, marginLeft: 8 }}>· atualizado {new Date(bi.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {PERIODOS.map((p) => (
              <button key={p.id} type="button" className="id-pil" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.rotulo}</button>
            ))}
            <button type="button" className="id-btn id-btn--fantasma id-btn--compacto" onClick={onClassico} title="Volta ao painel anterior (fica disponível até o novo ser aprovado)" style={{ marginLeft: 6 }}>Painel clássico</button>
          </div>
        </div>
      </header>

      <div className="hub-corpo">
      <main className="hub-col">
        {erro && <div className="id-cartao id-sup-papel" style={{ padding: 14, color: 'var(--id-risco)' }}>{erro}</div>}

        {/* ── 1. O PERÍODO: 5 indicadores (Exportado em MARCA = o destaque positivo) ── */}
        <section className="hub-grade-kpi" style={{ opacity: carregando ? 0.55 : 1, transition: 'opacity .2s' }}>
          <Kpi superficie="marca" titulo="Exportado" valor={A ? compacto(A.exportado.valor) : '—'} dica="Soma dos processos com NF-e de exportação AUTORIZADA no período (data da NF-e)."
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
        </section>

        {/* ── 2. O QUE CUSTA PRAZO (não depende do período) ──
           Arranjo APROVADO pelo dono em 26/11/2026 ("a melhor de todas"): Prazo do fim específico — o risco que tem
           dinheiro e lei — em PAPEL, largo, à esquerda; à direita, empilhados, Ação agora (escuro) e Esteira (meio-tom). */}
          <div className="hub-grade-2">
        <section className="id-cartao id-sup-papel" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column' }}>
            <Titulo t="Prazo do fim específico" sub={`saldo em estoque por faixa · pior caso ${prazo.dias_primario ?? 90} dias (primário/semi-elaborado)`}
              acao={<button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={() => irPara('/exportacao/mapa-entradas?foco=vencidas')}>Mapa de Entradas ›</button>} />
            {totFaixas <= 0 ? <div style={{ color: 'var(--id-texto-3)', fontSize: 13 }}>Nenhuma nota com saldo em aberto — nada correndo contra o prazo.</div> : (
              <div className="hub-prazo">
                {/* Barra segmentada: parte-de-todo com ≤ 4 faixas ordenadas, gap de 2px entre segmentos. */}
                <div>
                <div style={{ display: 'flex', gap: 2, height: 22, borderRadius: 8, overflow: 'hidden' }}>
                  {faixas.map((f) => { const v = Number(prazo?.[f.k]?.valor || 0); return v > 0 ? <div key={f.k} title={`${f.rot}: ${brl(v)}`} style={{ flex: v, background: f.cor }} /> : null; })}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 14 }}>
                  {faixas.map((f) => {
                    const v = Number(prazo?.[f.k]?.valor || 0);
                    return (
                      <div key={f.k}>
                        <div style={{ fontSize: 12.5, color: 'var(--id-texto-2)' }}><span style={{ color: f.cor }}>■</span> {f.rot}</div>
                        <div style={{ fontFamily: 'var(--id-f-titulo)', fontSize: 'clamp(18px, 1.7vw, 24px)', whiteSpace: 'nowrap', fontWeight: 700, marginTop: 2, color: (f.k === 'vencido' || f.k === 'critico') && v > 0 ? 'var(--id-risco)' : 'var(--id-forte)' }}>{compacto(v)}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--id-texto-3)' }}>{num(prazo?.[f.k]?.notas)} nota(s)</div>
                      </div>
                    );
                  })}
                </div>
                </div>
                <div className="hub-prazo__notas">
                  <div className="hub-rot" style={{ marginBottom: 6 }}>Notas que vencem primeiro</div>
                  {(prazo.proximas || []).slice(0, 5).map((n: any) => (
                    <div key={n.id} style={{ display: 'flex', gap: 10, fontSize: 13.5, padding: '6px 0', alignItems: 'baseline' }}>
                      <span style={{ fontFamily: mono, width: 84, flex: 'none', whiteSpace: 'nowrap', color: n.dias < 0 ? 'var(--id-risco)' : n.dias <= 30 ? 'var(--id-aviso)' : 'var(--id-texto)', fontWeight: 700 }}>{n.dias < 0 ? `${-n.dias}d atrás` : `em ${n.dias}d`}</span>
                      <span style={{ fontFamily: mono, width: 96, flex: 'none', whiteSpace: 'nowrap' }}>NF {n.numero}</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--id-texto-2)' }}>{limpa(n.fornecedor)}</span>
                      <span style={{ fontFamily: mono, flex: 'none', fontWeight: 600 }}>{compacto(n.valor)}</span>
                    </div>
                  ))}
                  <div style={{ fontSize: 12, color: 'var(--id-texto-3)', marginTop: 8 }}>Dias na hipótese de {prazo.dias_primario ?? 90}; manufaturado tem {prazo.dias_manufaturado ?? 180}. Quem classifica o produto é o contador.</div>
                </div>
              </div>
            )}
          </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <section className="id-cartao" style={{ padding: '16px 18px' }}>
              <Titulo t="Ação agora" sub="processos travados — sem NF-e ou com NF-e rejeitada"
                acao={travado
                  ? <span className="id-situ id-situ--aviso"><span className="id-ponto" />{num(acao.total)} {Number(acao.total) === 1 ? 'travado' : 'travados'}</span>
                  : <span className="id-situ id-situ--ok"><span className="id-ponto" />nada travado</span>} />
              {!travado ? <div style={{ color: 'var(--id-texto-3)', fontSize: 13 }}>Todo processo ativo tem NF-e viva.</div> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(acao.lista || []).map((t: any) => {
                    const rej = t.ult_status === 'REJEITADA';
                    return (
                      <button key={t.id} type="button" className="hub-lin" onClick={() => irPara('/exportacao/processos')} title={rej ? (t.motivo_rejeicao || 'NF-e rejeitada') : 'NF-e ainda não emitida'}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 10, border: '1px solid var(--id-borda)', cursor: 'pointer', background: 'transparent', color: 'var(--id-texto)', textAlign: 'left', font: 'inherit' }}>
                        <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 600 }}>#{t.numero}</span>
                        <span style={{ fontSize: 13, color: 'var(--id-texto-2)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{limpa(t.cliente)}</span>
                        <span className={`id-situ ${rej ? 'id-situ--risco' : 'id-situ--aviso'}`}><span className="id-ponto" />{rej ? 'Rejeitada' : 'Sem NF-e'}</span>
                      </button>
                    );
                  })}
                  {Number(acao.total) > (acao.lista || []).length && <span style={{ fontSize: 12.5, color: 'var(--id-texto-3)', paddingLeft: 10 }}>+ {num(Number(acao.total) - (acao.lista || []).length)} outro(s)</span>}
                </div>
              )}
            </section>

            <section className="id-cartao id-sup-meiotom" style={{ padding: '16px 18px', flex: 1 }}>
              <Titulo t="Esteira dos processos" sub="quantos processos ativos chegaram a cada etapa" />
              {Number(esteira.total || 0) === 0 ? <div style={{ color: 'var(--id-texto-3)', fontSize: 13 }}>Sem processos ativos.</div> : etapas.map((e, i) => {
                const v = Number(esteira[e.k] || 0), t = Math.max(1, Number(esteira.total || 0)), pc = (v / t) * 100;
                return (
                  <div key={e.k} style={{ marginBottom: 9 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                      <span>{e.rot}</span><span style={{ fontFamily: mono }}><b>{num(v)}</b> <span style={{ color: 'var(--id-texto-3)' }}>{num(pc)}%</span></span>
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
        </div>

        {/* ── 3. TENDÊNCIA E COMPOSIÇÃO ── */}
        <div className="hub-grade-3">
          <section className="id-cartao" style={{ padding: '18px 20px' }}>
            <Titulo t="Exportado por mês" sub="últimos 12 meses até o fim do período · R$ das NF-e autorizadas" />
            {bi?.serie_mensal ? <GraficoMensal serie={bi.serie_mensal} /> : <div style={{ color: 'var(--id-texto-3)' }}>Carregando…</div>}
          </section>
          <section className="id-cartao" style={{ padding: '18px 20px' }}>
            <Titulo t="Para quem exportamos" sub={`participação no exportado do período · ${compacto(totImp)}`} />
            {(bi?.importadores || []).length === 0 ? <div style={{ color: 'var(--id-texto-3)', fontSize: 13 }}>Sem exportação no período.</div>
              : <BarrasParticipacao itens={bi.importadores} total={totImp} />}
            {bi?.importadores?.[0] && totImp > 0 && bi.importadores[0].valor / totImp > 0.5 && (
              <div style={{ marginTop: 14 }}><span className="id-situ id-situ--aviso" style={{ height: 'auto', padding: '5px 11px', whiteSpace: 'normal' }}><span className="id-ponto" />Um importador concentra mais da metade do exportado — risco de dependência.</span></div>
            )}
          </section>
        </div>

        {/* ── 4. DE ONDE VEM E O QUE TRAVA ── */}
        <div className="hub-grade-4">
          <section className="id-cartao" style={{ padding: '18px 20px' }}>
            <Titulo t="De quem compramos" sub="notas de entrada emitidas no período · quanto de cada compra já foi exportado" />
            {(bi?.fornecedores || []).length === 0 ? <div style={{ color: 'var(--id-texto-3)', fontSize: 13 }}>Sem compras no período.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {bi.fornecedores.map((f: any) => {
                  const pc = f.comprado > 0 ? (f.exportado / f.comprado) * 100 : 0;
                  const nome = limpa(f.nome);
                  return (
                    <div key={f.nome} title={`${nome}: comprado ${brl(f.comprado)} · exportado ${brl(f.exportado)} · ${f.notas} nota(s)`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 5 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nome}</span>
                        <span style={{ fontFamily: mono, flex: 'none' }}>{compacto(f.comprado)} · <b style={{ color: pc >= 99.5 ? 'var(--id-ok)' : 'var(--id-texto)' }}>{num(pc)}% exportado</b></span>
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

          <section className={`id-cartao ${emissaoLimpa ? 'id-sup-marca' : 'id-sup-papel'}`} style={{ padding: '18px 20px' }}>
            <Titulo t="Qualidade da emissão" sub="rejeições da SEFAZ no período · o que mais trava o caminhão" />
            {motivos.length === 0 ? <div style={{ fontSize: 14, fontWeight: 600 }}>✓ Nenhuma rejeição no período.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {motivos.map((m: any, i: number) => (
                  <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 13, minWidth: 42, color: 'var(--id-risco)' }}>{m.cstat}</span>
                    <span style={{ flex: 1, fontSize: 12.5, color: 'var(--id-texto-2)', lineHeight: 1.4 }}>{m.motivo || '—'}</span>
                    <span style={{ fontFamily: mono, fontWeight: 700 }}>{m.n}×</span>
                  </div>
                ))}
              </div>
            )}
            {A && A.interno > 0 && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--id-borda)' }}>
                <span className="id-situ id-situ--aviso" style={{ height: 'auto', padding: '5px 11px', whiteSpace: 'normal' }}><span className="id-ponto" />{compacto(A.interno)} vendidos no mercado interno no período — cada real aqui é tributo do fornecedor a recolher.</span>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* ── TRILHO DA DIREITA: avisos do dia (molde do 4Graf) — OEA primeiro, depois o que a operação está dizendo ── */}
      <PainelAvisos avisos={avisos} carregando={carregando} erro={erro} leituraEm={leituraEm}
        onDispensar={(id) => { if (id === 'oea') oea.dispensar(); if (id === 'cct') cct.dispensar(); }} />
      </div>

      <OeaModal aberto={oea.aberto} aoFechar={oea.fechar} aoDispensar={oea.dispensar} />
    </div>
  );
}

/** Container: busca os dados e entrega à view (a view é pura — dá para renderizá-la com dados de teste). */
function PainelBI({ onClassico }: { onClassico: () => void }) {
  const nav = useNavigate();
  const [periodo, setPeriodo] = useState<Periodo>(() => { try { return (localStorage.getItem('aduanexp.hub.periodo') as Periodo) || 'mes'; } catch { return 'mes'; } });
  const [op, setOp] = useState<any>(null);      // operacional (não depende de período)
  const [bi, setBi] = useState<any>(null);      // números do período
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const jan = useMemo(() => janelas(periodo), [periodo]);

  const [recarga, setRecarga] = useState(0);
  useRecarregarAoVoltar(() => setRecarga((n) => n + 1));
  useEffect(() => { api.get('/processos/dashboard').then((r) => setOp(r.data.data)).catch(() => {}); }, [recarga]);
  useEffect(() => {
    try { localStorage.setItem('aduanexp.hub.periodo', periodo); } catch { /* */ }
    setCarregando(true); setErro('');
    api.get('/processos/dashboard-bi', { params: jan }).then((r) => setBi(r.data.data))
      .catch((e) => setErro(e?.response?.data?.message || 'Não foi possível carregar os indicadores.')).finally(() => setCarregando(false));
  }, [jan, periodo, recarga]);

  return <PainelBIView periodo={periodo} setPeriodo={setPeriodo} op={op} bi={bi} carregando={carregando} erro={erro} onClassico={onClassico} irPara={nav} />;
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
