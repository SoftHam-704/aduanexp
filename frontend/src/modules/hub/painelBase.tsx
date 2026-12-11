import { useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// Formatação, períodos e busca de dados dos painéis iniciais (Painel BI e Painel novo): uma fonte só,
// para os dois mostrarem SEMPRE o mesmo número no mesmo período.

const mono = 'var(--id-f-tecnica)';

export const brl = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
export const compacto = (v: any) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} Mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return brl(n);
};
export const num = (v: any, d = 0) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
export const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const MESN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const mesCurto = (ym: string) => MESN[(Number(String(ym).slice(5, 7)) || 1) - 1];
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

// ── Períodos e o período de comparação JUSTO de cada um ────────────────────────────────────
export type Periodo = 'mes' | 'mes-passado' | '90d' | 'ano';
export const PERIODOS: { id: Periodo; rotulo: string; cmp: string }[] = [
  { id: 'mes', rotulo: 'Este mês', cmp: 'mesmo trecho do mês anterior' },
  { id: 'mes-passado', rotulo: 'Mês passado', cmp: 'mês anterior a ele' },
  { id: '90d', rotulo: '90 dias', cmp: '90 dias anteriores' },
  { id: 'ano', rotulo: 'Este ano', cmp: 'mesmo trecho do ano passado' },
];
export function janelas(id: Periodo) {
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
export const limpa = (s: any): string => {
  let t = String(s ?? '');
  for (let i = 0; i < 3 && /&(amp|lt|gt|quot|#39);/.test(t); i++) {
    t = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  }
  return t;
};

/** Variação contra o período de comparação. `menorMelhor` inverte a leitura (dias, retrabalho). O sinal
 *  vai em SETA + número (nunca só cor); a cor vem dos tokens da superfície onde o cartão está. */
export function Delta({ atual, anterior, menorMelhor, sufixo = '%', absoluto }: { atual: number; anterior: number | null | undefined; menorMelhor?: boolean; sufixo?: string; absoluto?: boolean }) {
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

/** Os dois endpoints do painel: o operacional (não depende de período) e o do período escolhido. */
export function usePainelDados() {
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

  return { periodo, setPeriodo, op, bi, carregando, erro };
}
