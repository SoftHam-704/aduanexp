import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { nomeProprio } from '@/shared/utils/nome';
import { Ic } from '@/modules/processos/andamento';
import { FaturaFreteModal } from '../components/FaturaFreteModal';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

const G = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
// 14/08/2026 — os fiscais da SEFAZ reclamaram da letra do formulário impresso. `fz()` é o knob
// ÚNICO das fontes do CRT: soma FZ a cada tamanho, então rótulo e valor sobem JUNTOS e a
// proporção do formulário oficial fica preservada. Vale só para a FOLHA IMPRESSA — as fontes da
// tela não passam por aqui de propósito. Se pedirem mais letra, mexer no FZ, nunca campo a campo.
// ⚠️ O CRT é o mais apertado dos quatro impressos: já ocupava ~94% da folha ANTES do aumento.
// Se a impressão passar para uma 2ª página, o contrapeso é o `CRT_H` (altura dos campos), não o FZ.
const FZ = 1;
const fz = (px: number) => px + FZ;
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
// 26/11/2026 — formulário do CRT na identidade nova (mesmo padrão do MIC e do modal de dados do Processo):
// rótulo legível (13 px; o piso da casa é 12), campo um degrau acima do cartão, números em fonte técnica.
// Só o FORMULÁRIO usa lbl/inp/Sec; a folha impressa tem estilos próprios e não muda.
const tec = 'var(--id-f-tecnica)';
const lbl: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--id-texto-2)', marginBottom: 6 };
const inp: React.CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 40, padding: '9px 12px', border: '1px solid var(--id-campo-borda)', borderRadius: 10, fontSize: 14, background: 'var(--id-campo)', color: 'var(--id-forte)', outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
/** Cartão de seção do formulário (identidade nova). Escopo de módulo — nunca dentro do render. */
function Sec({ n, t, children }: { n: string; t: string; children: React.ReactNode }) {
  return (
    <section className="id-cartao" style={{ padding: '18px 20px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 16 }}>
        <span style={{ font: '300 22px/1 var(--id-f-titulo)', color: 'var(--id-nevoa)' }}>{n}</span>
        <span style={{ font: '700 12.5px var(--id-f-texto)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--id-texto-2)' }}>{t}</span>
        <span style={{ flex: 1, height: 1, background: 'var(--id-borda)', alignSelf: 'center' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '14px 16px' }}>{children}</div>
    </section>
  );
}
function NumMask({ value, onChange, dec = 2 }: { value: any; onChange: (n: number | '') => void; dec?: number }) {
  const fmt = (n: any) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return <input value={fmt(value)} inputMode="numeric" onChange={(e) => { const dg = e.target.value.replace(/\D/g, ''); onChange(dg === '' ? '' : Number(dg) / Math.pow(10, dec)); }} style={{ ...inp, fontFamily: tec, textAlign: 'right' }} />;
}

// 28/11/2026 — "CRTs sugeridos": os MICs ainda sem CRT, já AGRUPADOS por importador + transportadora + dia
// (regra que reproduz 100% dos CRTs da Colorado). "Montar CRT" abre o formulário normal com os MICs marcados e
// a sugestão rodando sozinha — quem está na tela confere e salva. Nada é criado sem a conferência.
function CrtSugeridosModal({ grupos, carregando, onMontar, onClose }: { grupos: any[]; carregando: boolean; onMontar: (g: any) => void; onClose: () => void }) {
  return (
    <div className="id-raiz" style={{ position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="CRTs sugeridos" style={{ width: 680, maxWidth: '100%', maxHeight: '84vh', background: 'var(--id-cartao)', border: '1px solid var(--id-borda)', borderRadius: 14, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '18px 22px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flex: 'none' }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>CRTs sugeridos</div>
            <div style={{ fontSize: 12.5, color: 'var(--id-texto-3)', marginTop: 3 }}>MICs ainda sem CRT, agrupados por importador, transportadora e dia. “Montar CRT” abre o formulário já preenchido — você só confere e salva.</div>
          </div>
          <button data-atalho="fechar" onClick={onClose} aria-label="Fechar" className="id-icone" style={{ color: 'var(--id-texto-2)' }}><Ico d={I.x} size={16} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', borderTop: '1px solid var(--id-borda)' }}>
          {carregando && <div style={{ padding: 24, textAlign: 'center', color: 'var(--id-texto-3)', fontSize: 13 }}>Carregando…</div>}
          {!carregando && grupos.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--id-ok)', fontSize: 13 }}>✓ Nenhum MIC esperando CRT.</div>}
          {grupos.map((g) => (
            <div key={g.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 22px', borderBottom: '1px solid var(--id-borda)' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff', fontFamily: tec }}>
                  {g.mics.length} MIC{g.mics.length === 1 ? '' : 's'}
                  <span style={{ color: 'var(--id-texto-3)', fontWeight: 600 }}> · {g.notas} NF-e</span>
                  <span style={{ color: 'var(--id-texto-3)', fontWeight: 400 }}> · {fmtBRL(g.valor_total)} · {Number(g.peso_total).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--id-texto-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {g.data || 'sem data'} · {g.cliente || 'sem importador'} · {g.transportadora || 'sem transportadora'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--id-texto-3)', fontFamily: tec, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.mics.map((m: any) => m.numero).join(', ')}</div>
                {g.outros_dias && <div style={{ fontSize: 12, color: 'var(--id-aviso)' }}>Há MICs deste importador e transportadora em outro dia — se for a mesma carga, use “Novo CRT” para juntar.</div>}
              </div>
              <button onClick={() => onMontar(g)} className="id-btn id-btn--acao id-btn--compacto" style={{ flex: 'none' }}>Montar CRT</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CrtPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [printId, setPrintId] = useState<string | null>(null);
  const [freteId, setFreteId] = useState<string | null>(null);
  // 09/09/2026: seleção de linha — mesma lógica do MIC (ver MicPage.tsx): sobrevive ao clique em
  // Imprimir/Editar, só troca quando outra linha é clicada.
  const [selId, setSelId] = useState<string | null>(null);
  const [sug, setSug] = useState<any[]>([]); const [sugCarregando, setSugCarregando] = useState(true); const [sugAberto, setSugAberto] = useState(false);
  const [refs, setRefs] = useState<{ transportadoras: any[]; clientes: any[]; moedas: any[] }>({ transportadoras: [], clientes: [], moedas: [] });

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) { setLoading(true); setSugCarregando(true); }
    api.get('/crt').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
    api.get('/crt/sugeridos').then((r) => setSug(r.data.data || [])).catch(() => { if (!quieto) setSug([]); }).finally(() => setSugCarregando(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));
  useEffect(() => {
    if (!editing) return;
    Promise.all([
      api.get('/cadastros/transportadoras').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/clientes').then((r) => r.data.data || []).catch(() => []),
      api.get('/ref/moedas').then((r) => r.data.data || []).catch(() => []),
    ]).then(([transportadoras, clientes, moedas]) => setRefs({ transportadoras, clientes, moedas }));
  }, [editing]);

  async function novo() {
    const prox = await api.get('/crt/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setEditing({ numero: prox, data: new Date().toISOString().slice(0, 10), _mic_ids: [] });
  }
  async function montarSugerido(g: any) {
    const prox = await api.get('/crt/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setSugAberto(false);
    // _auto: o formulário roda o "Preencher dos MICs" sozinho; _voltar: depois de salvar/fechar, volta aos sugeridos.
    setEditing({ numero: prox, data: new Date().toISOString().slice(0, 10), _mic_ids: g.mics.map((m: any) => m.id), _auto: true, _voltar: true });
  }
  async function editar(id: string) {
    const c = await api.get(`/crt/${id}`).then((r) => r.data.data).catch(() => null);
    if (!c) return;
    setEditing({ ...c, data: c.data ? String(c.data).slice(0, 10) : '', prazo_entrega: c.prazo_entrega ? String(c.prazo_entrega).slice(0, 10) : '', _mic_ids: (c.mics || []).map((m: any) => m.id) });
  }
  async function excluir(id: string) {   // a confirmação é feita na própria linha do grid
    try { await api.delete(`/crt/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  if (editing) return <CrtForm editing={editing} refs={refs}
    onClose={() => { const v = editing._voltar; setEditing(null); if (v) setSugAberto(true); }}
    onSaved={() => { const v = editing._voltar; setEditing(null); load(); if (v) setSugAberto(true); }} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 11/12/2026 — lista na identidade, no modelo da lista do MIC. A janela de impressão fica FORA do
          `.id-raiz`: a pré-visualização e a folha não herdam nada daqui. */}
      <div className="id-raiz idc-raiz ide-raiz" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="idm-pg">
          <header className="idm-hero">
            <img src="/cadastros-hero/crt.webp" alt="" aria-hidden />
            <div className="idm-veu" aria-hidden />
            <div className="idm-hero__lin">
              <div style={{ minWidth: 0 }}>
                <div className="id-sobretitulo">Exportação · Transporte</div>
                <h1>Conhecimento Internacional de Transporte (CRT)</h1>
                <p>Agrupa vários MICs · ao finalizar, os MICs recebem o nº do CRT</p>
              </div>
              <div className="idm-hero__botoes">
                <button className="id-btn id-btn--sec" onClick={() => setSugAberto(true)} title="MICs ainda sem CRT, já agrupados por importador, transportadora e dia">
                  CRTs sugeridos{sug.length ? ` (${sug.length})` : ''}
                </button>
                <button className="id-btn id-btn--acao" data-atalho="novo" onClick={novo}><Ico d={I.plus} size={15} /> Novo CRT</button>
              </div>
            </div>
          </header>
          <div className="idm-corpo">
            <div className="id-cartao idm-quadro idf-pergunta">
              <DataGrid
                rows={rows} loading={loading} rowKey={(c: any) => c.id} fill actionsWidth={280}
                onRowClick={(c: any) => setSelId(c.id)} selectedKey={selId}
                emptyText="Nenhum CRT. Clique em “Novo CRT” para agrupar MICs."
                columns={[
                  // 09/09/2026: número truncava com "..." em CRTs de mais dígitos — noTruncate faz a
                  // célula nunca cortar o conteúdo, independente da largura da coluna.
                  { key: 'numero', label: 'Nº CRT', width: 150, mono: true, noTruncate: true, sortValue: (c: any) => c.numero,
                    render: (c: any) => <><span className="idt-c1" style={{ fontWeight: 700, color: 'var(--id-ok)' }}>{c.numero}</span><span className="idt-c2">{c.data || '—'}</span></> },
                  { key: 'cliente_nome', label: 'Cliente (importador)', sortValue: (c: any) => c.cliente_nome || '',
                    render: (c: any) => <><span className="idt-c1" style={{ fontWeight: 600, color: 'var(--id-forte)' }} title={c.cliente_nome}>{nomeProprio(c.cliente_nome) || '—'}</span><span className="idt-c2">{c.mics} {Number(c.mics) === 1 ? 'MIC vinculado' : 'MICs vinculados'}</span></> },
                  { key: 'transportadora_nome', label: 'Transportadora', render: (c: any) => nomeProprio(c.transportadora_nome) || '—' },
                  { key: 'local_entrega', label: 'Local de entrega', sortValue: (c: any) => c.local_entrega || '', render: (c: any) => nomeProprio(c.local_entrega) || '—' },
                  { key: 'peso_bruto', label: 'Peso bruto', width: 128, align: 'right', mono: true, sortValue: (c: any) => Number(c.peso_bruto) || 0,
                    render: (c: any) => Number(c.peso_bruto) ? `${Number(c.peso_bruto).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg` : '—' },
                  // Vínculo com a DU-E (como na lista de MIC): só informa, nunca trava.
                  { key: 'due', label: 'DU-E', width: 190, noTruncate: true, sortValue: (c: any) => `${Number(c.processos_com_due) || 0}/${Number(c.processos_total) || 0}`,
                    render: (c: any) => {
                      const t = Number(c.processos_total) || 0; const d = Number(c.processos_com_due) || 0; const n = Number(c.dues) || 0;
                      const [tom, ic, txt] = t === 0 ? ['x', null, 'Sem processo'] : d >= t ? ['ok', 'ok', 'DU-E vinculada'] : d > 0 ? ['aviso', 'relogio', `DU-E parcial ${d}/${t}`] : ['aviso', 'relogio', 'Pendente DU-E'];
                      return <><span className={`idt-c1 idt-t-${tom}`} style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>{ic && <Ic nome={ic as any} size={13} />}{txt}</span><span className="idt-c2">{n > 0 ? `${n} ${n === 1 ? 'DU-E' : 'DU-Es'} nos processos` : t > 0 ? 'aguardando registro' : '—'}</span></>;
                    } },
                  // Valor da mercadoria e, embaixo, o frete, na moeda do CRT (US$ ou R$).
                  { key: 'valor', label: 'Valor · frete', width: 168, align: 'right', mono: true, noTruncate: true, sortValue: (c: any) => Number(c.valor),
                    render: (c: any) => {
                      const sim = c.moeda === 'USD' ? 'US$' : c.moeda === 'BRL' || !c.moeda ? 'R$' : c.moeda;
                      const f = (v: any) => `${sim} ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      return <><span className="idt-c1" style={{ fontWeight: 700, color: 'var(--id-forte)' }}>{Number(c.valor) ? f(c.valor) : '—'}</span><span className="idt-c2">{Number(c.valor_frete) ? `Frete ${f(c.valor_frete)}` : 'sem frete'}</span></>;
                    } },
                ]}
                // 09/09/2026: cada ação também marca a própria linha como selecionada — ver
                // comentário equivalente em MicPage.tsx (imprimir/editar sem clicar na linha antes
                // deixava a lista sem seleção visível ao voltar).
                acoes={(c: any) => [
                  { titulo: 'Imprimir Carta de Porte', icone: <Ico d={I.printer} size={15} />, onClick: () => { setSelId(c.id); setPrintId(c.id); } },
                  { titulo: 'Imprimir Fatura de Frete', tom: 'ok' as const, icone: <Ico d={I.doc} size={15} />, onClick: () => { setSelId(c.id); setFreteId(c.id); } },
                  { titulo: 'Editar', icone: <Ico d={I.edit} size={15} />, onClick: () => { setSelId(c.id); editar(c.id); } },
                  { titulo: 'Excluir', tom: 'risco', icone: <Ico d={I.trash} size={15} />, confirmar: 'Excluir? Os MICs serão desvinculados.', onClick: () => excluir(c.id) },
                ]}
              />
              <div className="idm-rodape">
                <span><b>{rows.length}</b> {rows.length === 1 ? 'CRT' : 'CRTs'}</span>
                <span>Clique no título para ordenar · arraste a borda para ajustar a largura</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {printId && <CrtPrintModal id={printId} onClose={() => setPrintId(null)} />}
      {freteId && <FaturaFreteModal id={freteId} onClose={() => setFreteId(null)} />}
      {sugAberto && <CrtSugeridosModal grupos={sug} carregando={sugCarregando} onMontar={montarSugerido} onClose={() => setSugAberto(false)} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Cláusulas gerais (verso / página 2).
//
// Texto e formatação extraídos do relatório legado `Reports\CRT.fr3` (FastReport do Delphi) em
// 06/08/2026, memo a memo, com posição, negrito/itálico e alinhamento. É a folha que a Colorado
// e a Cosmos apresentam à aduana há anos.
//
// ⚠️ A GRAFIA DO LEGADO FOI PRESERVADA — "nese", "merecadoria", "insenção", "contribuitória",
// "quaiquer", "represalias" e companhia estão no original. Nossa versão anterior tinha o mesmo
// conteúdo com o português corrigido; corrigir aqui faria o verso deixar de bater com o
// documento que eles já entregaram centenas de vezes. Cláusula de contrato não se "melhora"
// por conta própria.
//
// Estrutura de cada item: número na calha da esquerda + blocos de texto. `i` = itálico
// (subitens a–f do 03), `b` = negrito centralizado (2ª parte do 04, só no PT), `gap` = o vão
// que o formulário deixa no 02 para o nome do transportador.
// ─────────────────────────────────────────────────────────────────────────────────────────────
type BlocoCl = { t?: string; i?: boolean; b?: boolean; gap?: boolean };
type ItemCl = { n: string; blocos: BlocoCl[] };

const ITENS_PT: ItemCl[] = [
  { n: '01', blocos: [{ t: 'A merecadoria ( ou os volumes declarados como continentes de mercadoria) descrita no anverso e aceito para transporte desde o seu recebimento no terminal ou sucursal de origem ou a partir do momento em que é recolhida no local predeterminado pelo embarcador até se caracterize o ato de entrega no destino ao consignatário ou ao destinatário indicado no despacho.' }] },
  { n: '02', blocos: [
    { t: 'Para fins das cláusulas de insenção e/ou limitação de responsabilidades adiantes contidas, o termo "Transportador" compreende os agentes, empregados ou preposto da' },
    { gap: true },
    { t: 'ou dos eventuais co-transportadores rodoviários, ferroviários, aeroviários ou marítimos. Se mediante prévio acordo o transporte contratado neste conhecimento for executado por dois ou mais transportadores consecutivos será considerado uma única operação para todos os fins e efeitos.' },
  ] },
  { n: '03', blocos: [
    { t: 'O transportador não será responsável por qualquer dano, perda ou prejuízo direta ou indiretamente imputável a ou resultante de:' },
    { i: true, t: 'a) Negligência ou falta acessória contribuitória por parte do embarcador, consignatário ou destinatário.' },
    { i: true, t: 'b) Apreensão ou retenção em decorrência de inobservância de leis, regulamentos, ordens ou requisitos fiscais, assim como medidas de ordem judicial ou requisitos fiscais, assim como medidas de ordem judicial ou sanitárias.' },
    { i: true, t: 'c) Risco de guerra, greves, motins, hostilidades, atos de represalias ou arresto.' },
    { i: true, t: 'd) Vícios inerentes a mercadorias, insuficiência ou impropriedade de embalagens ou acondicionamentos.' },
    { i: true, t: 'e) Fenômeno da natureza ou qualquer outras causas fortúitas ou de força maior.' },
    { i: true, t: 'f) Incêndio, raio e suas consequências que possam ocorrer em armazéns alfandegados ou não, próprios ou de terceiros onde estejam as mercadorias depositadas por mais de quinze dias por motivos de força maior e independente de sua vontade.' },
  ] },
  { n: '04', blocos: [
    { t: 'As indenizações ou ressarcimentos cabíveis estarão sempre limitados ao prejuízo real excedente ao valor fiscal da mercadoria.' },
    { b: true, t: 'Quaisquer direitos e reividicações contra o transportador deverão ser feitos dentro dos prazos estipulados pela legislação vigente e contratos a partir da data do evento que motiva a reclamação.' },
  ] },
  { n: '05', blocos: [{ t: 'O embarcador cumprirá todas as disposições alfandegárias ou não, de qualquer país de onde, para onde ou por onde a mercadoria deve ser transportada e que forem aplicáveis ao caso, inclusive relativa as embalagens, trânsito e entrega de mercadoria, além de fornecer todas as informações necessárias a boa orientação do transportador, juntando a este conhecimento toda a documentação hábil para todo o percurso contratado.' }] },
  { n: '06', blocos: [{ t: 'O transportador ficará autorizado (mas não estará obrigado) a adiantar as quantias necessárias ao pagamento de quaiquer direitos, multas, taxas ou emolumentos imprevistos e a fazer qualquer outro desembolso relacionado com a mercadoria, obrigando-se o embarcador consignatário ou destinatário ao pronto reembolso de tais adiantamentos.' }] },
  { n: '07', blocos: [{ t: 'O embarcador será sempre obrigado, juntamente com o consignatário, ou destinatário, perante o transportador quando ao pagamento do frete e reembolso de quaiquer despesas a este devidos, inclusive estadias quando existentes e não provocadas pelo transportador.' }] },
];

const ITENS_ES: ItemCl[] = [
  { n: '01', blocos: [{ t: 'La mercaderia (o volumenes declarados como conteniendo la mercaderia) descripta en el anverso, es aceptada para transporte desde su recepción en la terminal ou sucursal de origem, o a partir del momento en que es recogida en local predeterminado por el embarcador, hasta que se caracterize el acto de entrega en destino, al consignatario o al destinatario indicado en el despacho.' }] },
  { n: '02', blocos: [
    { t: 'Para afecto de las clausulas de execión y/o limitación de responsabilidad abajo citada, se considerará "Transportador" a los agentes, emploados o aponderados de' },
    { gap: true },
    { t: 'de los eventuales co-transportadores automotores, ferroviarios, aeroviarios e maritimos, Si previo acuerdo, el transporte contratado en este Conecimiento fuese ejecutado por dos o mas transportadores consecutivos sera considerado una operación para todos los fines y efectos.' },
  ] },
  { n: '03', blocos: [
    { t: 'El transportador no será responsable por cualquier daño, perdida o perjuicio directa ou indirectamente imputable a, o resultante de:' },
    { i: true, t: 'a) Negligência ou falta datos elementos aclaratorios, citados en la clausula n. 5 de estas condiciones generales, por parte del embarcador, consignatario o destinatario.' },
    { i: true, t: 'b)Aprehensión o confisco de la mercaderia, en virtud del no cumplimiento de leyes, reglamentos, ordenes y riquisitos fiscales, asi como medidas de orden judicial o sanitaria' },
    { i: true, t: 'c) Riegos de gerra, huegas, motines, hostilidades, actos de represalias o arresto.' },
    { i: true, t: 'd) Vicios inherentes a mercaderia, insuficiencia o improbidad de embalaje o acondicionamento.' },
    { i: true, t: 'e) Fenômeno da natureza ou qualquer outras causas fortúitas ou de força maior.' },
    { i: true, t: 'f) Incendio, rayo y sus consequencias que pueden ocurrir en almacenes proprios o de terceros, estén no bajo jurisdicción aduaneras donde se encuentren depositadas las mercaderias por mas de quince dias por razones de fuerza mayor y ajenas a su voluntad.' },
  ] },
  { n: '04', blocos: [{ t: 'Las indenizaciones y reembolso debidos estarán siempre limitados al prejuício real y nunca exederán al valor fiscal de marcaderia. Cualquier derecho o reivindicación contra el Transportador deberán hacerse efectivos dentro de los plazos estipulados por la legislación vingente contados a partir de loa fecha del evento que motivó el reclamo.' }] },
  { n: '05', blocos: [{ t: 'El embarcador complira todas las disposiciones Aduaneras o no, de cualquier país de donde, para donde o por donde la mercaderia deba ser transportada y que sean aplicables al caso incluso las relativas a embalaje, transito y entrega de mercaderias para la correcta orientación del transportador juntando a este conocimiento toda la documentación hábil, para todo el recorrido contratado.' }] },
  { n: '06', blocos: [{ t: 'O transportador queda autorizado (pero no obligado) a adelantar las sumas necesarias para el pago de cualquier derecho, multas, tasas o emolumentos imprevistos y hacer cualquier otro desembolso relacionado con la mercaderia quedando el Embarcador, Consignatario o Destinatario obligado al reembolso de la suma adelantada.' }] },
  { n: '07', blocos: [{ t: 'El Embarcador sera siempre co-responsable, juntamente com el Consignatario o Destinatário, ante el Transportador cuando el pago de flete y reembolso de cualquier gasto a este debitos, incluso estadias cuando existentes y no provocados por el transportador.' }] },
];

const VERSO_PT = {
  titulo: 'CLÁUSULAS GERAIS',
  intro: 'A operação de transporte rodoviário representada nese conhecimento será regida pelas seguintes condições, cujas cláusulas terão validade efetiva até o ponto em que não colidam com as leis, regulamentos ou convenções existentes ou que venham a existir a respeito.',
  itens: ITENS_PT,
};
const VERSO_ES = {
  titulo: 'CLÁUSULAS GENERALES',
  intro: 'La operación de transporte automotor de cargas representadoas por este Conecimiento, sera regisda por las siguintes condiciones generales, cuyas clausulas tendran valor efectivo hasta el punto en que no se opongan a las leyes, reglamentos y convenciones existentes o que venga a existir al repecto.',
  itens: ITENS_ES,
};


// ── Impressão da CARTA DE PORTE (CRT) — formulário oficial Mercosul, campos 1-26 + verso ──
function CrtPrintModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { api.get(`/crt/${id}/print-doc`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [id]);
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    // ⚠️ Altura fixa foi TENTADA e REVERTIDA em 06/08/2026 — ver o comentário longo em
    // MicPage.imprimir(). No MIC ela deformou o formulário e cortou a lateral; aqui o CRT nunca
    // chegou a ser impresso (a tabela `crt` estava vazia), então nem se sabe se o sintoma é o
    // mesmo. Não repetir a correção às cegas nos dois documentos.
    // Margens iguais às do MIC, comprovadas na impressora do dono em 06/08/2026: com 7mm
    // uniforme a borda esquerda e o topo eram comidos pela área não-imprimível do equipamento.
    // Ordem: topo · direita · base · esquerda.
    // ⚠️ Continua SEM altura fixa e SEM flex — ver o comentário em MicPage.imprimir(): a
    // tentativa de forçar 283mm deformou o formulário. Se o CRT sair curto, o caminho é o
    // mesmo do MIC (altura mínima de linha), mas só depois de ver o resultado impresso.
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Carta de Porte ${d?.numero || ''}</title><style>@page{size:A4 portrait;margin:13mm 7mm 7mm 20mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:${fz(9.5)}px} table{border-collapse:collapse}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }
  const bd = '1px solid #333';
  // ── PREENCHIMENTO DA FOLHA (06/08/2026) ──────────────────────────────────────
  // O CRT saía em ~2/3 da página A4. Aqui NÃO serve a técnica do MIC (altura mínima de <tr>):
  // este formulário é montado com DIVS (`Fld`), cada uma com `minHeight` fixo em px.
  // Escalar todas por um fator único preserva a proporção entre os campos — o formulário
  // cresce igual, sem nenhum bloco ficar desproporcional em relação ao modelo oficial.
  // CRT_H é o único parâmetro a ajustar: subir se sobrar espaço, baixar se passar para uma
  // 2ª página. Conservador de propósito — estourar é pior que sobrar.
  const CRT_H = 1.45;
  const H = (px: number) => Math.round(px * CRT_H);
  // Fontes aumentadas em 06/08/2026, mesmo tratamento aprovado no MIC ("está realmente muito
  // pequena"): label 6→8, valor 8.5→11.5, destaque 14→16. O CRT é conferido a olho pela aduana
  // paraguaia — legibilidade vale mais que densidade.
  const Fld = ({ n, label, children, style, big }: { n: string; label: string; children?: any; style?: React.CSSProperties; big?: boolean }) => (
    <div style={{ border: bd, padding: '3px 5px', boxSizing: 'border-box', overflow: 'hidden', ...style }}>
      <div style={{ fontSize: fz(8), color: '#333', lineHeight: 1.12 }}>{n ? `${n} ` : ''}{label}</div>
      <div style={{ whiteSpace: 'pre-line', fontSize: big ? fz(16) : fz(11.5), fontWeight: big ? 800 : 700, textAlign: big ? 'center' : 'left', marginTop: 1.5, fontFamily: big ? mono : undefined }}>{children}</div>
    </div>
  );
  const col: React.CSSProperties = { display: 'flex', flexDirection: 'column' };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>Carta de Porte (CRT){d ? ` · ${d.numero}` : ''}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={imprimir} disabled={!d} style={{ ...btnPri }}><Ico d={I.printer} size={14} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {!d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet} style={{ background: '#fff', width: 800, color: '#111', fontFamily: 'Arial,Helvetica,sans-serif', fontSize: fz(8) }}>
            {/* ===== Página 1 ===== */}
            <div style={{ padding: '14px 16px' }}>
              {/* Cabeçalho */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
                <div style={{ border: '2px solid #111', padding: '6px 10px', fontWeight: 800, fontSize: fz(22), letterSpacing: '.04em' }}>CRT</div>
                <div style={{ flex: '0 0 200px', textAlign: 'center', fontWeight: 700, fontSize: fz(12) }}>
                  Conhecimento de Transporte Internacional por Rodovia<br /><span style={{ fontWeight: 600, fontSize: fz(10.5) }}>Carta de Porte Internacional por Carretera</span>
                </div>
                <div style={{ flex: 1, fontSize: fz(5.6), color: '#333', lineHeight: 1.25, textAlign: 'justify' }}>
                  O Transporte realizado ao amparo deste Conhecimento de Transporte Internacional está sujeito às disposições do Convênio sobre o Contrato de Transporte e a Responsabilidade Civil do Transportador no Transporte Terrestre Internacional de Mercadorias, as quais anulam toda estipulação contrária às mesmas em prejuízo do remetente ou do consignatário.<br />
                  El transporte realizado bajo esta Carta de Porte Internacional está sujeto a las disposiciones del Convenio sobre el Contrato del Transporte y la responsabilidad Civil del Portador en el Transporte Terrestre Internacional de Mercaderías, las cuales anulan toda estipulación que se aparte de éstas en perjuicio del remitente o del consignatario.
                </div>
              </div>
              {/* Identificação — duas colunas */}
              <div style={{ display: 'flex' }}>
                <div style={{ ...col, flex: '1 1 55%' }}>
                  <Fld n="1" label="Nome e endereço do remetente / Nombre y domicilio del remitente" style={{ minHeight: H(64) }}>{d.remetente}</Fld>
                  <Fld n="4" label="Nome e endereço do destinatário / Nombre y domicilio del destinatario" style={{ minHeight: H(56) }}>{d.destinatario}</Fld>
                  <Fld n="6" label="Nome e endereço do consignatário / Nombre y domicilio del consignatario" style={{ minHeight: H(56) }}>{d.consignatario}</Fld>
                  <Fld n="9" label="Notificar a / Notificar a" style={{ minHeight: H(56) }}>{d.notificar}</Fld>
                </div>
                <div style={{ ...col, flex: '1 1 45%' }}>
                  <Fld n="2" label="Número / Numero" big style={{ minHeight: H(30) }}>{d.numero}</Fld>
                  <Fld n="3" label="Nome e endereço do transportador / Nombre y domicilio del transportador" style={{ minHeight: H(64) }}>{d.transportador}</Fld>
                  <Fld n="5" label="Localidade, país e data de emissão / Lugar, país y fecha de emisión" style={{ minHeight: H(26) }}><span>{d.local_emissao}{d.data_emissao ? `   ${d.data_emissao}` : ''}</span></Fld>
                  <Fld n="7" label="Localidade, país e data em que o transportador se responsabiliza pela mercadoria" style={{ minHeight: H(30) }}><span>{d.local_responsabilidade}{d.data_responsabilidade ? `   ${d.data_responsabilidade}` : ''}</span></Fld>
                  <Fld n="8" label="Localidade, país e prazo de entrega / Lugar, país y plazo de entrega" style={{ minHeight: H(26) }}><span>{d.local_entrega}{d.data_entrega ? `   ${d.data_entrega}` : ''}</span></Fld>
                  <Fld n="10" label="Transportadores sucessivos / Porteadores sucesivos" style={{ minHeight: H(24) }}>{''}</Fld>
                </div>
              </div>
              {/* Linha 11 + 12-16 */}
              <div style={{ display: 'flex' }}>
                <Fld n="11" label="Quantidade e categoria de volumes, marcas e número, tipo de mercadorias, containers, peças" style={{ flex: '1 1 55%', minHeight: H(110) }}>{d.quantidade}</Fld>
                <div style={{ ...col, flex: '1 1 45%' }}>
                  <Fld n="12" label="Peso bruto em Kg / Peso bruto en Kg" style={{ minHeight: H(22), textAlign: 'right' }}><div style={{ textAlign: 'right' }}>{q4(d.peso_bruto)}</div></Fld>
                  <Fld n="13" label="Peso líquido em Kg / Volumen neto en Kg" style={{ minHeight: H(22) }}><div style={{ textAlign: 'right' }}>{q4(d.peso_liquido)}</div></Fld>
                  <Fld n="14" label="Peso bruto m. cub / Volumen en m. cub" style={{ minHeight: H(22) }}><div style={{ textAlign: 'right' }}>{d.peso_cubado ? q4(d.peso_cubado) : ''}</div></Fld>
                  <Fld n="15" label="Valor / Valor" style={{ minHeight: H(22) }}><div style={{ textAlign: 'right', fontWeight: 700 }}>{m2(d.valor)}</div></Fld>
                  <Fld n="16" label="Moeda / Moneda" style={{ minHeight: H(20) }}><div style={{ fontWeight: 700 }}>{d.moeda}</div></Fld>
                </div>
              </div>
              {/* Linha 17 (gastos a pagar) + 18/19 */}
              <div style={{ display: 'flex' }}>
                <div style={{ flex: '1 1 55%', border: bd, padding: '2px 4px', boxSizing: 'border-box' }}>
                  {/* O rótulo "17 Gastos a pagar" é a PRIMEIRA COLUNA da tabela, não um título
                      acima dela — e sob ele vai o TRECHO cobrado, em três linhas (origem / A /
                      destino), como no CRT da Cosmos. Estava faltando (dono, 06/08/2026). */}
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fz(8) }}>
                    <thead><tr>
                      <th style={{ border: bd, padding: 1, width: '26%', textAlign: 'left', fontWeight: 400, color: '#333' }}>17 Gastos a pagar<br />&nbsp;&nbsp;&nbsp;Gastos a pagar</th>
                      <th style={{ border: bd, padding: 1 }}>Valor remetente<br />Monto remitente</th><th style={{ border: bd, padding: 1, width: 44 }}>Moeda<br />Moneda</th>
                      <th style={{ border: bd, padding: 1 }}>Valor destinatário<br />Monto destinatario</th><th style={{ border: bd, padding: 1, width: 44 }}>Moeda<br />Moneda</th>
                    </tr></thead>
                    <tbody><tr style={{ height: H(52) }}>
                      <td style={{ border: bd, padding: '4px 2px', textAlign: 'center', fontSize: fz(8.5), fontWeight: 700, lineHeight: 1.25 }}>
                        {d.gastos_origem}{d.gastos_origem && d.gastos_destino ? <><br />A<br /></> : null}{d.gastos_destino}
                      </td>
                      <td style={{ border: bd, padding: 2, textAlign: 'right', fontSize: fz(10.5) }}></td>
                      <td style={{ border: bd, padding: 1, textAlign: 'center', fontSize: fz(8.5) }}></td>
                      <td style={{ border: bd, padding: 1, textAlign: 'right', fontSize: fz(8.5), fontWeight: 700 }}>{d.valor_frete ? m2(d.valor_frete) : ''}</td>
                      <td style={{ border: bd, padding: 1, textAlign: 'center', fontSize: fz(8.5), fontWeight: 700 }}>{d.valor_frete ? d.moeda : ''}</td>
                    </tr></tbody>
                  </table>
                </div>
                <div style={{ ...col, flex: '1 1 45%' }}>
                  <Fld n="18" label="Declaração do valor das mercadorias / Declaración del valor de las mercaderías" style={{ minHeight: H(24) }}><div style={{ textAlign: 'right', fontWeight: 700 }}>{m2(d.valor_declarado)}</div></Fld>
                  <Fld n="19" label="Documentos anexos / Documentos anexos" style={{ minHeight: H(56) }}>{d.documentos_anexos}</Fld>
                </div>
              </div>
              {/* 20/21 + 22 */}
              <div style={{ display: 'flex' }}>
                <div style={{ ...col, flex: '1 1 55%' }}>
                  <Fld n="20" label="Valor do frete externo / Monto del flete externo" style={{ minHeight: H(32) }}>{''}</Fld>
                  <Fld n="21" label="Valor de reembolso contra entrega / Monto reembolso contra entrega" style={{ minHeight: H(32) }}>{''}</Fld>
                </div>
                <Fld n="22" label="Instruções sobre a formalidade de alfândega / Instrucciones sobre formalidades de aduana" style={{ flex: '1 1 45%', minHeight: H(64) }}>{''}</Fld>
              </div>
              {/* 23/24 */}
              <div style={{ display: 'flex' }}>
                <Fld n="23" label="Nome e assinatura do remetente ou seu representante / Nombre y firma del remitente o su representante" style={{ flex: '1 1 55%', minHeight: H(60) }}>{''}</Fld>
                <Fld n="24" label="Declaração e observação / Declaraciones y observaciones" style={{ flex: '1 1 45%', minHeight: H(60) }}>{d.observacoes}</Fld>
              </div>
              {/* 25/26 */}
              <div style={{ display: 'flex' }}>
                {/* 🔴 07/08/2026 — data e nome do transportador (campo 25) desciam apenas com
                    `marginTop`, então paravam no meio do quadro e sobrava espaço EMBAIXO deles.
                    Pedido do João: colar na linha de baixo, para o espaço livre ficar ACIMA e a
                    assinatura à mão caber ali. Vira ancoragem absoluta no fundo do quadro —
                    `marginTop` depende da altura do texto acima, `bottom` não. */}
                <div style={{ flex: '1 1 55%', border: bd, padding: '2px 4px', boxSizing: 'border-box', minHeight: H(70), position: 'relative' }}>
                  <div style={{ fontSize: fz(5.4), color: '#333', lineHeight: 1.2 }}>
                    As mercadorias consignadas neste Conhecimento de Transporte foram recebidas pelo transportador aparentemente em bom estado sob as condições gerais que figuram no verso.<br />
                    Las mercaderías consignadas en esta Carta de Porte fueron recibidas por el porteador aparentemente en buen estado bajo las condiciones generales que figuran al dorso.
                  </div>
                  <div style={{ fontSize: fz(6), color: '#444', marginTop: 4 }}>25 Nome, assinatura e carimbo do transportador ou seu representante / Nombre, firma y sello del porteador o su representante</div>
                  <div style={{ position: 'absolute', left: 6, right: 6, bottom: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontWeight: 700, fontSize: fz(8.5) }}>
                    <span>{d.data_curta}</span><span>{d.transportadora_nome}</span>
                  </div>
                </div>
                <Fld n="26" label="Nome e assinatura do destinatário ou seu representante / Nombre y firma del destinatario o su representante" style={{ flex: '1 1 45%', minHeight: H(70) }}>{''}</Fld>
              </div>
            </div>
            {/* ===== Página 2 — Cláusulas (verso) =====
                Layout copiado do relatório legado: TÍTULO em cima (vinha depois da introdução no
                nosso), introdução justificada, e cada item com o número numa calha à esquerda —
                o texto alinha em bloco, não corre por baixo do "01)". */}
            <div style={{ padding: '14px 16px', pageBreakBefore: 'always', breakBefore: 'page' }}>
              <div style={{ display: 'flex', gap: 18 }}>
                {[VERSO_PT, VERSO_ES].map((cl, i) => (
                  <div key={i} style={{ flex: 1, fontSize: fz(6.8), lineHeight: 1.32 }}>
                    <div style={{ textAlign: 'center', fontWeight: 800, fontSize: fz(9.5), marginBottom: 6 }}>{cl.titulo}</div>
                    <div style={{ textAlign: 'justify', marginBottom: 7 }}>{cl.intro}</div>
                    {cl.itens.map((it) => (
                      <div key={it.n} style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
                        <div style={{ width: 15, flex: 'none' }}>{it.n})</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          {it.blocos.map((b, k) => (
                            b.gap
                              // Vão do formulário oficial: é onde a aduana escreve/carimba o nome
                              // do transportador dentro da cláusula 02.
                              ? <div key={k} style={{ height: 13 }} />
                              : (
                                <div key={k} style={{
                                  textAlign: b.b ? 'center' : 'justify',
                                  fontWeight: b.b ? 700 : 400,
                                  fontStyle: b.i ? 'italic' : 'normal',
                                  marginTop: k ? 3 : 0,
                                }}>{b.t}</div>
                              )
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CrtForm({ editing, refs, onClose, onSaved }: { editing: any; refs: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(editing);
  const [mics, setMics] = useState<any[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set(editing._mic_ids || []));
  const [saving, setSaving] = useState(false); const [err, setErr] = useState('');
  const isNew = !editing.id;
  const set = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));

  useEffect(() => {
    api.get(`/crt/mics-disponiveis${editing.id ? `?crt_id=${editing.id}` : ''}`)
      .then((r) => setMics(r.data.data || [])).catch(() => setMics([]));
  }, [editing.id]);
  const podeSel = (m: any) => !m.crt_id || (editing.id && m.crt_id === editing.id);
  const toggle = (id: string) => setSel((s) => { const ns = new Set(s); ns.has(id) ? ns.delete(id) : ns.add(id); return ns; });
  const totalSel = mics.filter((m) => sel.has(m.id)).reduce((a, m) => a + Number(m.valor || 0), 0);

  async function preencher() {
    if (sel.size === 0) { setErr('Selecione os MICs primeiro.'); return; }
    // UAT 2026-08-01: (1) o banner do erro anterior sobrevivia a um processamento bem
    // sucedido — a tela mostrava aviso vermelho com todos os campos corretos embaixo;
    // (2) `.catch(() => null)` engolia a falha e o botão virava um clique sem resposta.
    setErr('');
    const s = await api.post('/crt/sugestao', { mic_ids: [...sel] })
      .then((r) => r.data.data)
      .catch((e: any) => { setErr(e?.response?.data?.message || 'Falha ao processar.'); return null; });
    if (!s) return;
    setF((o: any) => ({
      ...o,
      transportadora_id: o.transportadora_id || s.transportadora_id, cliente_id: o.cliente_id || s.cliente_id, moeda_id: o.moeda_id || s.moeda_id,
      peso_bruto: s.peso_bruto ?? o.peso_bruto, peso_liquido: s.peso_liquido ?? o.peso_liquido, valor: s.valor ?? o.valor, valor_declarado: s.valor_declarado ?? o.valor_declarado, valor_frete: s.valor_frete ?? o.valor_frete,
      local_emissao: o.local_emissao || s.local_emissao, local_responsabilidade: o.local_responsabilidade || s.local_responsabilidade, local_entrega: o.local_entrega || s.local_entrega,
      quantidade: o.quantidade || s.quantidade, documentos_anexos: o.documentos_anexos || s.documentos_anexos,
      registro_exportacao: o.registro_exportacao || s.registro_exportacao, due: o.due || s.due, fatura_comercial: o.fatura_comercial || s.fatura_comercial,
      remetente: o.remetente || s.remetente, destinatario: o.destinatario || s.destinatario, consignatario: o.consignatario || s.consignatario, notificar: o.notificar || s.notificar,
    }));
  }
  // "Montar CRT" a partir dos sugeridos: os MICs já vêm marcados e o Preencher roda sozinho (uma vez).
  const autoFeito = useRef(false);
  useEffect(() => { if (editing._auto && !autoFeito.current) { autoFeito.current = true; preencher(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function salvar() {
    if (!String(f.numero || '').trim()) { setErr('Informe o número do CRT (use “Preencher dos MICs”).'); return; }
    if (sel.size === 0) { setErr('Selecione ao menos um MIC.'); return; }
    setSaving(true); setErr('');
    const payload = { ...f, mic_ids: [...sel] };
    try { if (isNew) await api.post('/crt', payload); else await api.put(`/crt/${editing.id}`, payload); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); } finally { setSaving(false); }
  }

  // Blocos de texto que saem impressos (partes, documentos): fonte técnica, como na folha.
  const ta: React.CSSProperties = { ...inp, resize: 'vertical', fontSize: 13, lineHeight: 1.45, fontFamily: tec };
  return (
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="id-hero" style={{ padding: '16px 28px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div className="id-sobretitulo" style={{ letterSpacing: '.16em' }}>Conhecimento de Transporte Rodoviário</div>
          <h1 style={{ margin: '2px 0 0', font: '700 24px var(--id-f-titulo)', color: '#fff', letterSpacing: '-.01em', whiteSpace: 'nowrap' }}>
            {isNew ? 'Novo CRT' : <>CRT <span style={{ fontFamily: tec, fontWeight: 600 }}>{f.numero}</span></>}
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="id-situ id-situ--neutra">{sel.size} {sel.size === 1 ? 'MIC' : 'MICs'}</span>
          <span className="id-situ id-situ--neutra" style={{ fontFamily: tec }}>{fmtBRL(totalSel)}</span>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button data-atalho="salvar" onClick={salvar} disabled={saving} className="id-btn id-btn--acao" style={{ opacity: saving ? .6 : 1 }}>{saving ? 'Salvando…' : 'Finalizar CRT'}</button>
        </div>
      </div>
      {err && <div role="alert" style={{ background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: 'var(--id-risco)', padding: '9px 28px', fontSize: 13.5, flex: 'none' }}>⚠ {err}</div>}

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '18px 22px 24px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Sec n="01" t="Identificação">
            <div><span style={lbl}>Número <span style={{ fontWeight: 400, color: 'var(--id-texto-3)' }}>(cód. AANT · seq. própria)</span></span><input value={f.numero ?? ''} onChange={(e) => set('numero', e.target.value)} style={{ ...inp, fontFamily: tec }} placeholder="ex.: BR6300000001" /></div>
            <div><span style={lbl}>Data emissão</span><input type="date" value={f.data ?? ''} onChange={(e) => set('data', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>Prazo de entrega</span><input type="date" value={f.prazo_entrega ?? ''} onChange={(e) => set('prazo_entrega', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>Moeda</span><select value={f.moeda_id ?? ''} onChange={(e) => set('moeda_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.moedas.map((m: any) => <option key={m.id ?? m.value} value={m.id ?? m.value}>{m.codigo || m.label || m.nome}</option>)}</select></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Cliente (importador)</span><select value={f.cliente_id ?? ''} onChange={(e) => set('cliente_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.clientes.map((c: any) => <option key={c.id} value={c.id}>{c.razao_social || c.nome}</option>)}</select></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Transportadora</span><select value={f.transportadora_id ?? ''} onChange={(e) => set('transportadora_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.transportadoras.map((t: any) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></div>
            {/* 04/12/2026: o quadro do formulário oficial aceita 40 caracteres (varchar(40)) — antes estourava ao salvar. */}
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Local de emissão</span><input maxLength={40} title="Até 40 caracteres (quadro do CRT)" value={f.local_emissao ?? ''} onChange={(e) => set('local_emissao', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Local de responsabilidade</span><input maxLength={40} title="Até 40 caracteres (quadro do CRT)" value={f.local_responsabilidade ?? ''} onChange={(e) => set('local_responsabilidade', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Local/país de entrega</span><input maxLength={40} title="Até 40 caracteres (quadro do CRT)" value={f.local_entrega ?? ''} onChange={(e) => set('local_entrega', e.target.value)} style={inp} /></div>
          </Sec>

          <Sec n="02" t="Carga · pesos e valores">
            <div><span style={lbl}>Peso bruto (kg)</span><NumMask value={f.peso_bruto} dec={4} onChange={(v) => set('peso_bruto', v)} /></div>
            <div><span style={lbl}>Peso líquido (kg)</span><NumMask value={f.peso_liquido} dec={4} onChange={(v) => set('peso_liquido', v)} /></div>
            <div><span style={lbl}>Peso cubado (m³)</span><NumMask value={f.peso_cubado} dec={3} onChange={(v) => set('peso_cubado', v)} /></div>
            <div><span style={lbl}>Valor</span><NumMask value={f.valor} dec={2} onChange={(v) => set('valor', v)} /></div>
            <div><span style={lbl}>Valor do frete</span><NumMask value={f.valor_frete} dec={2} onChange={(v) => set('valor_frete', v)} /></div>
            <div><span style={lbl}>Valor declarado</span><NumMask value={f.valor_declarado} dec={2} onChange={(v) => set('valor_declarado', v)} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>NF / DU-E / Fatura</span><textarea value={f.documentos_anexos ?? ''} onChange={(e) => set('documentos_anexos', e.target.value)} rows={3} style={ta} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Tipo de volumes / descrição <span style={{ fontWeight: 400, color: 'var(--id-texto-3)' }}>(campo 11)</span></span><textarea value={f.quantidade ?? ''} onChange={(e) => set('quantidade', e.target.value)} rows={2} style={ta} /></div>
          </Sec>

          <Sec n="03" t="Partes (blocos impressos)">
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Remetente (exportadora)</span><textarea value={f.remetente ?? ''} onChange={(e) => set('remetente', e.target.value)} rows={4} style={ta} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Destinatário (importador)</span><textarea value={f.destinatario ?? ''} onChange={(e) => set('destinatario', e.target.value)} rows={4} style={ta} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Consignatário</span><textarea value={f.consignatario ?? ''} onChange={(e) => set('consignatario', e.target.value)} rows={4} style={ta} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Notificar a</span><textarea value={f.notificar ?? ''} onChange={(e) => set('notificar', e.target.value)} rows={4} style={ta} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Observações</span><textarea value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} rows={2} style={ta} /></div>
          </Sec>
        </div>

        {/* Trilho dos MICs disponíveis (não exportados) */}
        <div style={{ width: 380, flex: 'none', borderLeft: '1px solid var(--id-borda)', display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--id-abismo-2)' }}>
          <div style={{ padding: '16px 18px 12px' }}>
            <div style={{ font: '600 16px var(--id-f-titulo)', color: '#fff' }}>MICs deste CRT</div>
            <div style={{ fontSize: 13, color: 'var(--id-texto-3)', marginTop: 2 }}>Só MICs ainda não exportados (sem CRT).</div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {mics.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--id-texto-3)', fontSize: 13 }}>Nenhum MIC disponível.</div>}
            {mics.map((m) => {
              const ok = podeSel(m); const checked = sel.has(m.id);
              return (
                <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: `1px solid ${checked ? 'color-mix(in srgb, var(--id-teal-vivo) 55%, transparent)' : 'var(--id-borda)'}`, cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : .45, background: checked ? 'color-mix(in srgb, var(--id-teal-vivo) 12%, transparent)' : 'var(--id-cartao)' }}>
                  <input type="checkbox" disabled={!ok} checked={checked} onChange={() => toggle(m.id)} style={{ width: 16, height: 16, accentColor: 'var(--id-teal-vivo)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#fff', fontFamily: tec }}>MIC {m.numero}</span>
                      <span style={{ fontSize: 13, color: 'var(--id-texto-2)', fontFamily: tec }}>{fmtBRL(m.valor)}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--id-texto-3)' }}>{m.data} · {m.notas} {Number(m.notas) === 1 ? 'nota' : 'notas'}{m.crt_id ? ' · neste CRT' : ''}</div>
                  </div>
                </label>
              );
            })}
          </div>
          <div style={{ padding: '12px 18px 16px', borderTop: '1px solid var(--id-borda)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 13, color: 'var(--id-texto-3)' }}>{sel.size} selecionado(s)</span>
              <b style={{ font: '700 18px var(--id-f-titulo)', color: '#fff' }}>{fmtBRL(totalSel)}</b>
            </div>
            <button onClick={preencher} disabled={sel.size === 0} className="id-btn id-btn--sec" style={{ justifyContent: 'center', opacity: sel.size === 0 ? .5 : 1 }} title="Traz número, pesos, valores, documentos e partes dos MICs marcados">
              <Ico d={I.truck} size={15} /> Preencher dos MICs
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
