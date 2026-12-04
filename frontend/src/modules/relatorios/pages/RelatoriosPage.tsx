import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/shared/lib/api';
import { exportarPdf } from '@/shared/lib/dom-pdf';

// ════════════════════════════════════════════════════════════════════════════════════════════
// RELATÓRIOS DE EXPORTAÇÃO — os cinco do legado Delphi (aba "Relatórios" do tbsExport).
//
// Fluxo pedido pelo dono (21/08/2026): filtra → **PREVIEW na tela** → confere → imprime.
// A conferência antes da impressão é o ponto: relatório errado impresso vira decisão errada,
// e quem confere é quem conhece o número, não o sistema.
//
// A folha é A4 de verdade (210mm), branca, com cabeçalho e totais — o que está na tela é o que
// sai no papel. Impressão e PDF saem do MESMO nó do DOM, então não existe divergência possível
// entre o que foi conferido e o que foi impresso.
// ════════════════════════════════════════════════════════════════════════════════════════════

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
  accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  pdf: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  lupa: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  xls: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m8 13 3 5M11 13l-3 5"/><path d="M14.5 13v5h2"/>',
};

const brl = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const int = (v: any) => Number(v || 0).toLocaleString('pt-BR');

type Col = { k: string; t: string; al?: 'left' | 'right' | 'center'; w?: string; f?: (v: any, r: any) => any };

/** Definição dos cinco relatórios: rota, filtro e colunas da folha. */
const RELATORIOS: {
  id: string; nome: string; desc: string; rota: string; filtro: 'periodo' | 'produto'; cols: Col[];
  totais: (t: any) => { rot: string; val: string; destaque?: boolean }[];
}[] = [
  {
    id: 'notas-entrada', nome: 'Notas de Entrada', rota: '/relatorios/notas-entrada', filtro: 'periodo',
    desc: 'O que a indústria nos vendeu no período',
    cols: [
      { k: 'numero', t: 'Nota', w: '9%', al: 'right' },
      { k: 'data', t: 'Data', w: '11%' },
      { k: 'fornecedor', t: 'Fornecedor', w: '34%' },
      { k: 'cnpj', t: 'CNPJ', w: '16%' },
      { k: 'chave', t: 'Chave', w: '18%', f: (v: any) => String(v || '').slice(25, 34) },
      { k: 'valor_total', t: 'Total', w: '12%', al: 'right', f: brl },
    ],
    totais: (t) => [
      { rot: 'Notas', val: int(t.notas) },
      { rot: 'Produtos', val: brl(t.valor_produtos) },
      { rot: 'Total', val: brl(t.valor_total), destaque: true },
    ],
  },
  {
    id: 'notas-exportadas', nome: 'Notas Exportadas', rota: '/relatorios/notas-exportadas', filtro: 'periodo',
    desc: 'NF-es de exportação autorizadas na SEFAZ',
    cols: [
      { k: 'nfe_numero', t: 'NF-e', w: '9%', al: 'right' },
      { k: 'processo', t: 'Processo', w: '9%', al: 'right' },
      { k: 'data', t: 'Data', w: '10%' },
      { k: 'cliente', t: 'Importador', w: '30%' },
      { k: 'notas_origem', t: 'Notas de origem', w: '16%' },
      { k: 'peso_liquido', t: 'Peso líq.', w: '12%', al: 'right', f: qtd },
      { k: 'total_nota', t: 'Valor', w: '14%', al: 'right', f: brl },
    ],
    totais: (t) => [
      { rot: 'Notas', val: int(t.notas) },
      { rot: 'Peso líquido', val: qtd(t.peso) + ' kg' },
      { rot: 'Valor exportado', val: brl(t.valor), destaque: true },
    ],
  },
  {
    id: 'produtos-exportados', nome: 'Produtos Exportados', rota: '/relatorios/produtos-exportados', filtro: 'periodo',
    desc: 'Item a item, com custo, venda e LUCRO',
    cols: [
      { k: 'nfe_numero', t: 'NF-e', w: '7%', al: 'right' },
      { k: 'data', t: 'Data', w: '9%' },
      { k: 'codigo_fabrica', t: 'Código', w: '10%' },
      { k: 'descricao', t: 'Produto', w: '26%' },
      { k: 'quantidade', t: 'Qtd', w: '9%', al: 'right', f: qtd },
      { k: 'custo_unitario', t: 'Custo un.', w: '10%', al: 'right', f: brl },
      { k: 'venda_unitario', t: 'Venda un.', w: '10%', al: 'right', f: brl },
      { k: 'venda_total', t: 'Venda', w: '10%', al: 'right', f: brl },
      { k: 'lucro', t: 'Lucro', w: '9%', al: 'right', f: brl },
    ],
    totais: (t) => [
      { rot: 'Itens', val: int(t.itens) },
      { rot: 'Custo', val: brl(t.custo_total) },
      { rot: 'Venda', val: brl(t.venda_total) },
      { rot: 'Lucro', val: brl(t.lucro), destaque: true },
      { rot: 'Margem', val: Number(t.margem_pct || 0).toFixed(2) + '%' },
    ],
  },
  {
    id: 'historico-produto', nome: 'Histórico do Produto', rota: '/relatorios/historico-produto', filtro: 'produto',
    desc: 'Extrato de um produto: entrou por qual nota, saiu por qual processo',
    cols: [
      { k: 'data', t: 'Data', w: '11%' },
      { k: 'tipo', t: 'Movimento', w: '14%' },
      { k: 'documento', t: 'Documento', w: '11%', al: 'right' },
      { k: 'codigo', t: 'Código', w: '12%' },
      { k: 'descricao', t: 'Produto', w: '26%' },
      { k: 'contraparte', t: 'Contraparte', w: '14%' },
      { k: 'movimento', t: 'Movto', w: '6%', al: 'right', f: qtd },
      { k: 'saldo', t: 'Saldo', w: '6%', al: 'right', f: qtd },
    ],
    totais: (t) => [
      { rot: 'Movimentos', val: int(t.movimentos) },
      { rot: 'Entradas', val: qtd(t.entradas) },
      { rot: 'Saídas', val: qtd(t.saidas) },
      { rot: 'Saldo', val: qtd(t.saldo), destaque: true },
    ],
  },
  {
    id: 'transportes', nome: 'Transportes Executados', rota: '/relatorios/transportes', filtro: 'periodo',
    desc: 'MICs do período, com veículo, motorista e frete',
    cols: [
      { k: 'numero', t: 'MIC', w: '12%' },
      { k: 'data', t: 'Data', w: '10%' },
      { k: 'transportadora', t: 'Transportadora', w: '22%' },
      { k: 'motorista', t: 'Motorista', w: '18%' },
      { k: 'placa_cavalo', t: 'Cavalo', w: '9%' },
      { k: 'placa_reboque', t: 'Reboque', w: '9%' },
      { k: 'notas', t: 'Notas', w: '6%', al: 'right' },
      { k: 'frete', t: 'Frete', w: '14%', al: 'right', f: brl },
    ],
    totais: (t) => [
      { rot: 'Viagens', val: int(t.viagens) },
      { rot: 'Valor da carga', val: brl(t.valor) },
      { rot: 'Frete', val: brl(t.frete), destaque: true },
    ],
  },
];

const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };

const hoje = () => new Date().toISOString().slice(0, 10);
const trintaDias = () => new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);

// ── Exportar para Excel (CSV) — 01/10/2026, pedido do dono ──────────────────────────────────
// João (Colorado) paga R$800 por frete mas lança R$600 no MIC — decisão operacional dele, o
// sistema não mexe nisso. O que falta é dar a ele um jeito de AJUSTAR o valor fora da tela: abre
// no Excel, corrige a coluna de frete na planilha, sem precisar que o AduanExp saiba por quê.
// CSV (não .xlsx binário) porque não precisa de lib nova: Excel BR abre `;`-separado nativamente,
// BOM UTF-8 preserva acento, e o número com vírgula decimal (sem separador de milhar) é
// reconhecido como NÚMERO editável — não cai em texto. Genérico: serve pros 5 relatórios, não só
// Transportes, reaproveitando as mesmas colunas (`rel.cols`) e dados (`dados.linhas`) da tela —
// o que se vê no preview é exatamente o que sai na planilha.
// Colunas que o backend popula com NUMERIC — o driver `pg` devolve NUMERIC como STRING, não
// number ("800.00", não 800), então `typeof v === 'number'` nunca pega o frete/valor/peso. O
// formatador da coluna (brl/qtd) é o sinal confiável de "isto é numérico" — não o `typeof` nem o
// alinhamento (`al:'right'` também é usado por Nº de NF-e/processo, que são identificadores).
function valorParaCsv(v: any, col: Col): string {
  if (v == null || v === '') return '';
  if (col.f === brl || col.f === qtd || col.f === int) {
    const n = Number(v);
    return Number.isFinite(n) ? String(n).replace('.', ',') : String(v);
  }
  return String(v);
}
function csvCell(v: string): string {
  // Excel BR: aspas quando o texto tem `;`, quebra de linha ou aspas — senão fica como está
  // (sem aspas em número, pra continuar editável).
  if (/[;"\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}
function exportarCsv(rel: typeof RELATORIOS[number], dados: any) {
  const linhas: string[] = [];
  linhas.push(rel.cols.map((c) => csvCell(c.t)).join(';'));
  for (const l of dados.linhas) {
    linhas.push(rel.cols.map((c) => csvCell(valorParaCsv(l[c.k], c))).join(';'));
  }
  const csv = '﻿' + linhas.join('\r\n'); // BOM: Excel reconhece UTF-8 com acento
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `${rel.id}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function RelatoriosPage() {
  // Cada item do menu Relatórios abre a tela JÁ no relatório escolhido (`/relatorios/:rel`).
  // Obrigar a escolher de novo depois de clicar no menu é pedir a mesma decisão duas vezes.
  const { rel } = useParams();
  const [sel, setSel] = useState(RELATORIOS.find((r) => r.id === rel) || RELATORIOS[0]);
  useEffect(() => {
    const r = RELATORIOS.find((x) => x.id === rel);
    if (r && r.id !== sel.id) { setSel(r); setDados(null); setErro(''); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel]);
  const [de, setDe] = useState(trintaDias());
  const [ate, setAte] = useState(hoje());
  const [termo, setTermo] = useState('');
  const [dados, setDados] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [emitente, setEmitente] = useState<any>({});
  const folha = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get('/config/emitente').then((r) => setEmitente(r.data.data?.emitente || r.data.data || {})).catch(() => {});
  }, []);

  // Trocar de relatório limpa o preview: manter a folha antiga na tela com outro título
  // selecionado é o tipo de coisa que faz alguém imprimir o relatório errado.
  const navigate = useNavigate();
  function escolher(r: typeof RELATORIOS[number]) {
    setSel(r); setDados(null); setErro('');
    navigate(`/relatorios/${r.id}`);   // URL reflete o que está na tela: F5 e link mantêm
  }

  async function gerar() {
    setCarregando(true); setErro(''); setDados(null);
    try {
      const params = sel.filtro === 'produto' ? { termo } : { de, ate };
      const r = await api.get(sel.rota, { params });
      setDados(r.data.data);
    } catch (e: any) { setErro(e?.response?.data?.message || 'Não foi possível gerar o relatório.'); }
    finally { setCarregando(false); }
  }

  function imprimir() {
    const html = folha.current?.outerHTML || '';
    const w = window.open('', '_blank', 'width=1000,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${sel.nome}</title>`
      + `<style>@page{size:A4 portrait;margin:10mm}`
      + `body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#fff}`
      + `table{border-collapse:collapse;width:100%}`
      + `thead{display:table-header-group}`   /* repete o cabeçalho em toda página */
      + `tr{break-inside:avoid}`
      + `</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  const podeGerar = sel.filtro === 'produto' ? termo.trim().length >= 2 : !!de && !!ate;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, padding: '20px 32px 16px', flex: 'none' }}>
        <div style={{ margin: '0 0', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Ico d={I.doc} size={22} color={G.mustard} />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Relatórios de Exportação</h1>
            <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>
              Gere, confira na tela e só então imprima
            </p>
          </div>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {/* ── Rail: escolha do relatório + filtro ─────────────────────────────── */}
        <div style={{ width: 320, flex: 'none', borderRight: `1px solid ${G.border}`, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'rgba(0,0,0,.12)' }}>
          <div style={{ padding: '14px 16px 8px', fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle }}>
            Relatório
          </div>
          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '0 10px' }}>
            {RELATORIOS.map((r) => (
              <button key={r.id} onClick={() => escolher(r)} style={{
                width: '100%', textAlign: 'left', padding: '10px 12px', marginBottom: 6, cursor: 'pointer',
                background: sel.id === r.id ? G.accentSoft : 'transparent',
                border: `1px solid ${sel.id === r.id ? G.accentEdge : 'transparent'}`,
                borderRadius: 9, color: G.text,
              }}>
                <div style={{ fontSize: 12.5, fontWeight: 700 }}>{r.nome}</div>
                <div style={{ fontSize: 10.5, color: G.muted, lineHeight: 1.35, marginTop: 2 }}>{r.desc}</div>
              </button>
            ))}
          </div>

          <div style={{ padding: 16, borderTop: `1px solid ${G.border}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sel.filtro === 'periodo' ? (
              <div style={{ display: 'flex', gap: 10 }}>
                <label style={{ ...lbl, flex: 1 }}>De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={inp} /></label>
                <label style={{ ...lbl, flex: 1 }}>Até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={inp} /></label>
              </div>
            ) : (
              <label style={lbl}>Produto (código ou descrição)
                <input data-atalho="busca" value={termo} onChange={(e) => setTermo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && podeGerar && gerar()}
                  placeholder="ex.: CIALLAR ou 63549" style={inp} />
              </label>
            )}
            <button onClick={gerar} disabled={!podeGerar || carregando}
              style={{ ...btnPri, justifyContent: 'center', opacity: podeGerar && !carregando ? 1 : .5 }}>
              <Ico d={I.lupa} size={14} color="#04231b" /> {carregando ? 'Gerando…' : 'Gerar preview'}
            </button>
          </div>
        </div>

        {/* ── Preview ─────────────────────────────────────────────────────────── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: '10px 20px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flex: 'none' }}>
            <span style={{ fontSize: 12.5, color: G.muted }}>
              {dados ? `${dados.linhas.length} linha(s) · confira antes de imprimir` : 'Escolha o relatório e gere o preview'}
            </span>
            <div style={{ display: 'flex', gap: 9 }}>
              <button onClick={() => dados && exportarCsv(sel, dados)} disabled={!dados}
                title="Baixa um .csv que abre no Excel — ajuste valores (ex.: frete) na planilha sem mexer no sistema"
                style={{ ...btnSec, opacity: dados ? 1 : .45 }}>
                <Ico d={I.xls} size={14} /> Exportar Excel
              </button>
              <button onClick={() => folha.current && exportarPdf(folha.current, `${sel.id}.pdf`)} disabled={!dados}
                style={{ ...btnSec, opacity: dados ? 1 : .45 }}>
                <Ico d={I.pdf} size={14} /> Exportar PDF
              </button>
              <button onClick={imprimir} disabled={!dados} style={{ ...btnPri, opacity: dados ? 1 : .45 }}>
                <Ico d={I.print} size={14} color="#04231b" /> Imprimir
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#4a4f57', padding: 20, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
            {erro && <div style={{ color: '#fff', padding: 30, maxWidth: 520, textAlign: 'center' }}>{erro}</div>}
            {!dados && !erro && (
              <div style={{ color: 'rgba(255,255,255,.55)', padding: 40, textAlign: 'center', fontSize: 13 }}>
                O preview aparece aqui.<br />Nada é impresso antes de você conferir.
              </div>
            )}
            {dados && <FolhaRelatorio refFolha={folha} rel={sel} dados={dados} emitente={emitente} />}
          </div>
        </div>
      </div>
    </div>
  );
}


export function FolhaRelatorio({ rel, dados, emitente, refFolha }:
  { rel: any; dados: any; emitente: any; refFolha?: React.Ref<HTMLDivElement> }) {
  const p = dados.periodo;
  return (
    <div ref={refFolha} style={{
      width: '210mm', minHeight: '297mm', background: '#fff', color: '#111', boxSizing: 'border-box',
      padding: '12mm 10mm', fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 9,
      boxShadow: '0 10px 40px -12px rgba(0,0,0,.7)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #06243C', paddingBottom: 8 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#06243C' }}>{emitente.razao_social || 'COLORADO EXPORTADORA'}</div>
          <div style={{ fontSize: 8.5, color: '#555' }}>
            {[emitente.cnpj && `CNPJ ${emitente.cnpj}`, emitente.inscricao_estadual && `IE ${emitente.inscricao_estadual}`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12.5, fontWeight: 800 }}>{dados.titulo}</div>
          <div style={{ fontSize: 8.5, color: '#555' }}>
            {p ? `Período: ${p.de.split('-').reverse().join('/')} a ${p.ate.split('-').reverse().join('/')}`
               : `Produto: ${dados.termo}`}
          </div>
          <div style={{ fontSize: 8, color: '#777' }}>Emitido em {new Date().toLocaleString('pt-BR')}</div>
        </div>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
        <thead>
          <tr>
            {rel.cols.map((c: Col) => (
              <th key={c.k} style={{
                width: c.w, textAlign: c.al || 'left', fontSize: 7.5, textTransform: 'uppercase',
                letterSpacing: '.04em', color: '#444', borderBottom: '1px solid #999',
                padding: '4px 3px', fontWeight: 700,
              }}>{c.t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dados.linhas.map((l: any, i: number) => (
            <tr key={i} style={{ background: i % 2 ? '#f6f8fa' : '#fff' }}>
              {rel.cols.map((c: Col) => (
                <td key={c.k} style={{
                  textAlign: c.al || 'left', padding: '3px', fontSize: 8.2,
                  borderBottom: '1px solid #e6e9ec', verticalAlign: 'top',
                  fontFamily: c.al === 'right' ? mono : undefined,
                  // Negativo em vermelho: num relatório de lucro, prejuízo tem que saltar.
                  color: c.k === 'lucro' && Number(l[c.k]) < 0 ? '#b00020' : undefined,
                  overflowWrap: 'anywhere',
                }}>{c.f ? c.f(l[c.k], l) : (l[c.k] ?? '—')}</td>
              ))}
            </tr>
          ))}
          {!dados.linhas.length && (
            <tr><td colSpan={rel.cols.length} style={{ padding: 20, textAlign: 'center', color: '#777', fontSize: 9 }}>
              Nenhum registro no período.
            </td></tr>
          )}
        </tbody>
      </table>

      <div style={{ marginTop: 12, borderTop: '2px solid #06243C', paddingTop: 8, display: 'flex', gap: 26, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {rel.totais(dados.totais).map((t: any, i: number) => (
          <div key={i} style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 7.5, textTransform: 'uppercase', letterSpacing: '.04em', color: '#666' }}>{t.rot}</div>
            <div style={{ fontSize: t.destaque ? 13 : 10.5, fontWeight: t.destaque ? 800 : 600, color: t.destaque ? '#06243C' : '#111', fontFamily: mono }}>{t.val}</div>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 10, fontSize: 7, color: '#888', display: 'flex', justifyContent: 'space-between' }}>
        <span>AduanExp · SoftHam Sistemas</span>
        <span>{dados.linhas.length} registro(s)</span>
      </div>
    </div>
  );
}
