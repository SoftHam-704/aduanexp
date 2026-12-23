import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { nomeProprio } from '@/shared/utils/nome';
import { Ic } from '@/modules/processos/andamento';
import { Placa } from '@/shared/components/Placa';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import '@/shared/styles/identidade.css';

const G = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
// 14/08/2026 — os fiscais da SEFAZ reclamaram da letra do formulário impresso. `fz()` é o knob
// ÚNICO das fontes do MIC: soma FZ a cada tamanho, então rótulo e valor sobem JUNTOS e a
// proporção do formulário oficial fica preservada. Vale só para a FOLHA IMPRESSA — as fontes da
// tela (grid, formulário de edição) não passam por aqui de propósito. Se pedirem mais letra,
// mexer no FZ, nunca campo a campo.
const FZ = 1;
const fz = (px: number) => px + FZ;
// 19/11/2026 — `veiculos.marca` passou de 40 para 80 caracteres, e o campo 12 do MIC empilha
// marca + renavam do cavalo, do reboque e do semi numa célula de ~1/4 da folha. Sem teto, a
// célula crescia até ~12 linhas e empurrava o formulário para uma 2ª página. Contar caracteres
// (como `fontMarcas` faz no campo 38) erra aqui: a quebra é por PALAVRA, e o erro ia para os
// dois lados — cortava texto ou encolhia à toa. Então MEDE de verdade: um <div> invisível com
// a mesma fonte e a largura da célula NA IMPRESSÃO, e devolve o maior tamanho que cabe.
let medidorTexto: HTMLDivElement | null = null;
function maiorFonteQueCabe(texto: string, larguraPx: number, alturaMaxPx: number, maiorPx: number, menorPx: number): number {
  if (!texto || typeof document === 'undefined') return maiorPx;
  if (!medidorTexto) {
    medidorTexto = document.createElement('div');
    Object.assign(medidorTexto.style, { position: 'absolute', visibility: 'hidden', left: '-9999px', top: '0', fontFamily: 'Arial,Helvetica,sans-serif', fontWeight: '700', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: '1.2' });
    document.body.appendChild(medidorTexto);
  }
  medidorTexto.style.width = `${larguraPx}px`;
  medidorTexto.textContent = texto;
  for (let f = maiorPx; f > menorPx; f -= 0.5) {
    medidorTexto.style.fontSize = `${f}px`;
    if (medidorTexto.scrollHeight <= alturaMaxPx) return f;
  }
  return menorPx;
}
// Campo 12/19 — largura útil na impressão: 692px de folha ÷ 4 colunas − 10px de padding.
// Teto de 84px = ~6 linhas na fonte cheia: é o que a Aquidaban já imprime hoje (3 veículos com
// marca de ~30 letras) sem estourar a folha. Abaixo disso a fonte NÃO muda (os fiscais já
// reclamaram de letra pequena); acima, encolhe até 7,5px; e o `maxHeight` é a rede de segurança.
const MARCA_NUM_W = 163;
const MARCA_NUM_MAXH = 84;
const fontMarcaNum = (texto?: string) => maiorFonteQueCabe(texto || '', MARCA_NUM_W, MARCA_NUM_MAXH, fz(10.5), fz(6.5));
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  enlastre: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v3"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  portal: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
// 26/11/2026 — formulário do MIC na identidade nova (mesmo padrão do modal de dados do Processo): rótulo legível
// (13 px, não 10 px mono — piso da casa é 12), campo um degrau acima do cartão, números em fonte técnica.
// Só o FORMULÁRIO usa lbl/inp/Sec; a folha impressa tem estilos próprios e não muda.
const tec = 'var(--id-f-tecnica)';
const lbl: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--id-texto-2)', marginBottom: 6 };
const inp: React.CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', minHeight: 40, padding: '9px 12px', border: '1px solid var(--id-campo-borda)', borderRadius: 10, fontSize: 14, background: 'var(--id-campo)', color: 'var(--id-forte)', outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
// Input numérico com máscara pt-BR (acumula dígitos da direita; valor = number).
function NumMask({ value, onChange, dec = 2, style }: { value: any; onChange: (n: number | '') => void; dec?: number; style?: React.CSSProperties }) {
  const fmt = (n: any) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return (
    <input value={fmt(value)} inputMode="numeric" placeholder={dec === 4 ? '0,0000' : '0,00'}
      onChange={(e) => { const dig = e.target.value.replace(/\D/g, ''); onChange(dig === '' ? '' : Number(dig) / Math.pow(10, dec)); }}
      style={{ ...inp, fontFamily: tec, textAlign: 'right', ...(style || {}) }} />
  );
}
const PAPEIS = [['cavalo', 'Cavalo'], ['reboque', 'Reboque'], ['semi', 'Semi-reboque'], ['substituto', 'Caminhão substituto']] as const;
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

// 26/11/2026 (plano DU-E, 3.4): situação do MIC no Portal Único (CCT) + divergências com o nosso MIC.
// Só leitura — consulta na hora, nada é gravado. Escopo de módulo (regra da casa: nunca componente no render).
function MicPortalModal({ mic, onClose }: { mic: { id: string; numero: string }; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get(`/mic/${mic.id}/portal`).then((r) => setD(r.data.data)).catch((e) => setErr(e?.response?.data?.message || 'Não foi possível consultar o Portal.'));
  }, [mic.id]);
  const linha = (rot: string, val: any) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: `1px solid ${G.border}`, fontSize: 13 }}>
      <span style={{ color: G.muted }}>{rot}</span><span style={{ color: G.text, fontFamily: mono, textAlign: 'right' }}>{val || '—'}</span>
    </div>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Situação do MIC ${mic.numero} no Portal`} style={{ width: 520, maxWidth: '100%', background: G.panelSolid || '#0b2a30', border: `1px solid ${G.border}`, borderRadius: 14, padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>MIC {mic.numero} no Portal Único</div>
            <div style={{ fontSize: 12.5, color: G.muted, marginTop: 3 }}>Consulta feita agora no CCT da Receita — nada é alterado.</div>
          </div>
          <button data-atalho="fechar" onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: G.muted, cursor: 'pointer', padding: 4 }}><Ico d={I.x} size={16} /></button>
        </div>
        {!d && !err && <div style={{ fontSize: 13, color: G.muted, padding: '12px 0' }}>Consultando o Portal…</div>}
        {err && <div style={{ fontSize: 13, color: G.red, lineHeight: 1.5 }}>⚠ {err}</div>}
        {d && !d.encontrado && (
          <div style={{ fontSize: 13, color: G.mustard, lineHeight: 1.6 }}>
            O Portal não encontrou este MIC (número + data de emissão). Se o transportador ainda não registrou, é normal; se já registrou, confira o número e a data.
            {(d.mensagens || []).map((m: string) => <div key={m} style={{ color: G.muted, fontSize: 12.5 }}>{m}</div>)}
          </div>
        )}
        {d && d.encontrado && (<>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12.5, color: G.muted }}>Situação no Portal</span>
            <span style={{ fontSize: 15, fontWeight: 700, color: G.green }}>{d.situacao}</span>
          </div>
          <div>
            {linha('RUT', d.rut)}
            {linha('Emissão (Portal)', d.dataEmissao ? String(d.dataEmissao).split('-').reverse().join('/') : null)}
            {linha('Transportador (CNPJ)', d.transportadorCnpj)}
            {linha('Condutor', d.condutor)}
            {linha('Cavalo', d.cavalo)}
            {linha('Reboque / semi', (d.reboques || []).join(', '))}
          </div>
          {d.divergencias.length === 0 ? (
            <div style={{ fontSize: 13, color: G.green, lineHeight: 1.5 }}>
              ✓ {(d.nao_comparados || []).length ? 'O que deu para comparar confere com este MIC.' : 'Placas, condutor e transportador conferem com este MIC.'}
              {(d.nao_comparados || []).length > 0 && <div style={{ color: G.mustard, fontSize: 12.5 }}>Não comparado (falta neste MIC ou no Portal): {d.nao_comparados.join(', ')}.</div>}
            </div>
          ) : (
            <div style={{ border: `1px solid ${G.mustard}`, borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: G.mustard, marginBottom: 6 }}>⚠ O Portal tem dados diferentes deste MIC</div>
              {d.divergencias.map((x: any) => (
                <div key={x.campo} style={{ fontSize: 13, color: G.text, lineHeight: 1.6 }}>
                  <b>{x.campo}:</b> aqui <span style={{ fontFamily: mono }}>{x.aqui}</span> · no Portal <span style={{ fontFamily: mono }}>{x.portal}</span>
                </div>
              ))}
              <div style={{ fontSize: 12.5, color: G.muted, marginTop: 6 }}>Quem registra o MIC no Portal é o transportador. Confira com ele qual está certo.</div>
            </div>
          )}
        </>)}
      </div>
    </div>
  );
}

// 28/11/2026 — "MICs sugeridos": as NF-e autorizadas ainda sem MIC, já AGRUPADAS por caminhão (veículo do
// processo). "Montar MIC" abre o formulário normal com as notas marcadas e tudo preenchido pela sugestão —
// quem está na tela só confere e salva. Nada é criado sem a conferência.
function MicSugeridosModal({ grupos, carregando, onMontar, onClose }: { grupos: any[]; carregando: boolean; onMontar: (g: any) => void; onClose: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="MICs sugeridos" style={{ width: 640, maxWidth: '100%', maxHeight: '84vh', background: G.panelSolid || '#0b2a30', border: `1px solid ${G.border}`, borderRadius: 14, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '18px 22px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flex: 'none' }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>MICs sugeridos</div>
            <div style={{ fontSize: 12.5, color: G.muted, marginTop: 3 }}>NF-es autorizadas ainda sem MIC, agrupadas pelo caminhão do processo. “Montar MIC” abre o formulário já preenchido — você só confere e salva.</div>
          </div>
          <button data-atalho="fechar" onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: G.muted, cursor: 'pointer', padding: 4 }}><Ico d={I.x} size={16} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', borderTop: `1px solid ${G.border}` }}>
          {carregando && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 13 }}>Carregando…</div>}
          {!carregando && grupos.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.green, fontSize: 13 }}>✓ Nenhuma NF-e autorizada esperando MIC.</div>}
          {grupos.map((g) => (
            <div key={g.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 22px', borderBottom: `1px solid ${G.border}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff', fontFamily: mono }}>
                  {g.veiculo_id ? `Cavalo ${g.placa || '—'}` : 'Sem veículo no processo'}
                  <span style={{ color: G.muted, fontWeight: 600 }}> · {g.nfes.length} NF-e</span>
                  <span style={{ color: G.muted, fontWeight: 400 }}> · {fmtBRL(g.valor_total)}</span>
                </div>
                <div style={{ fontSize: 12, color: G.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {g.motorista ? `${g.motorista} · ` : ''}NF-e {g.nfes.map((n: any) => n.nfe_numero).join(', ')}
                </div>
                {!g.veiculo_id && <div style={{ fontSize: 12, color: G.mustard }}>Escolha o caminhão no formulário.</div>}
              </div>
              <button onClick={() => onMontar(g)} style={{ ...btnPri, flex: 'none', height: 34, background: G.mustard, color: '#1E2D3D' }}>Montar MIC</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MicPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null); // null = lista; {} = novo; {id..} = editar
  const [printDoc, setPrintDoc] = useState<{ id?: string; modo?: string } | null>(null);
  const [noPortal, setNoPortal] = useState<{ id: string; numero: string } | null>(null);
  // 09/09/2026: seleção de linha — o operador clica no MIC pra se orientar na lista, e a
  // marcação precisa SOBREVIVER ao clique em Imprimir/Editar (senão ele perde a posição ao
  // voltar do modal). Guardado fora do DataGrid, só troca quando outra linha é clicada.
  const [selId, setSelId] = useState<string | null>(null);
  const [placaQ, setPlacaQ] = useState(''); // consulta de MIC por placa (pedido do Amarildo, 11/12/2026)
  const [sug, setSug] = useState<any[]>([]); const [sugCarregando, setSugCarregando] = useState(true); const [sugAberto, setSugAberto] = useState(false);
  const [refs, setRefs] = useState<{ transportadoras: any[]; clientes: any[]; veiculos: any[]; motoristas: any[]; moedas: any[] }>({ transportadoras: [], clientes: [], veiculos: [], motoristas: [], moedas: [] });

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) { setLoading(true); setSugCarregando(true); }
    api.get('/mic').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
    api.get('/mic/sugeridos').then((r) => setSug(r.data.data || [])).catch(() => { if (!quieto) setSug([]); }).finally(() => setSugCarregando(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));
  useEffect(() => {
    if (!editing) return;
    Promise.all([
      api.get('/cadastros/transportadoras').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/clientes').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/veiculos').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/motoristas').then((r) => r.data.data || []).catch(() => []),
      api.get('/ref/moedas').then((r) => r.data.data || []).catch(() => []),
    ]).then(([transportadoras, clientes, veiculos, motoristas, moedas]) => setRefs({ transportadoras, clientes, veiculos, motoristas, moedas }));
  }, [editing]);

  async function novo() {
    const prox = await api.get('/mic/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setEditing({ numero: prox, data: new Date().toISOString().slice(0, 10), transito_aduaneiro: false, _nfe_ids: [], _veiculos: {}, _motoristas: {} });
  }
  async function montarSugerido(g: any) {
    const prox = await api.get('/mic/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setSugAberto(false);
    // _auto: o formulário roda o "Preencher" sozinho; _voltar: depois de salvar/fechar, volta à lista de sugeridos.
    setEditing({ numero: prox, data: new Date().toISOString().slice(0, 10), transito_aduaneiro: false,
      _nfe_ids: g.nfes.map((n: any) => n.nfe_saida_id), _veiculos: {}, _motoristas: {}, _auto: true, _voltar: true });
  }
  async function editar(id: string) {
    const m = await api.get(`/mic/${id}`).then((r) => r.data.data).catch(() => null);
    if (!m) return;
    const vmap: any = {}; (m.veiculos || []).forEach((v: any) => { vmap[v.papel] = v; });
    const mmap: any = {}; (m.motoristas || []).forEach((mo: any) => { mmap[mo.papel] = mo; });
    setEditing({ ...m, data: m.data ? String(m.data).slice(0, 10) : '', data_retorno: m.data_retorno ? String(m.data_retorno).slice(0, 10) : '', _nfe_ids: (m.nfes || []).map((n: any) => n.nfe_saida_id), _veiculos: vmap, _motoristas: mmap });
  }
  async function excluir(id: string) {   // a confirmação é feita na própria linha do grid
    try { await api.delete(`/mic/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  if (editing) return <MicForm editing={editing} refs={refs}
    onClose={() => { const v = editing._voltar; setEditing(null); if (v) setSugAberto(true); }}
    onSaved={() => { const v = editing._voltar; setEditing(null); load(); if (v) setSugAberto(true); }} />;

  // Placa ou campo 12 (marca e número = chassi, senão renavam) de qualquer veículo do MIC.
  // Compara sem hífen, espaço ou caixa: "bwd-0574" acha BWD0574.
  const soPlaca = (t: unknown) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const alvo = soPlaca(placaQ);
  const visiveis = alvo ? rows.filter((m) => (m.veiculos || []).some((v: any) =>
    [v.placa, `${v.marca || ''} ${v.chassi || v.renavam || ''}`, v.chassi, v.renavam].some((t) => soPlaca(t).includes(alvo)))) : rows;
  const totNotas = visiveis.reduce((t, m) => t + (Number(m.notas) || 0), 0);
  const totValor = visiveis.reduce((t, m) => t + (Number(m.valor) || 0), 0);
  const placasDe = (m: any): any[] => (m.veiculos || []).filter((v: any) => v.papel !== 'substituto');

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 11/12/2026 — lista na identidade nova (amostra aprovada docs/amostras/mic-amostra.html). As janelas ficam
          FORA do `.id-raiz`: a pré-visualização e a folha impressa não herdam nada daqui. */}
      <div className="id-raiz idc-raiz" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="idm-pg">
          <header className="idm-hero">
            <img src="/cadastros-hero/mic.webp" alt="" aria-hidden />
            <div className="idm-veu" aria-hidden />
            <div className="idm-hero__lin">
              <div style={{ minWidth: 0 }}>
                <div className="id-sobretitulo">Exportação · Transporte</div>
                <h1>Manifesto Internacional de Cargas (MIC)</h1>
                <p>Cada MIC = um caminhão · agrupa NF-es de exportação autorizadas</p>
              </div>
              <div className="idm-hero__botoes">
                <button className="id-btn id-btn--sec" onClick={() => setSugAberto(true)} title="NF-es autorizadas ainda sem MIC, já agrupadas por caminhão">
                  MICs sugeridos{sug.length ? ` (${sug.length})` : ''}
                </button>
                <button className="id-btn id-btn--acao" data-atalho="novo" onClick={novo}><Ico d={I.plus} size={15} /> Novo MIC</button>
              </div>
            </div>
          </header>
          <div className="idc-barra">
            <input className="idl-campo" data-atalho="busca" value={placaQ} onChange={(e) => setPlacaQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape' && placaQ) { e.stopPropagation(); setPlacaQ(''); } }}
              placeholder="Placa, marca ou nº do chassi…" aria-label="Buscar MIC por placa, marca ou chassi" style={{ width: 320, maxWidth: '100%' }} />
            {alvo && <button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={() => setPlacaQ('')}>Limpar</button>}
          </div>
          <div className="idm-corpo">
            <div className="id-cartao idm-quadro">
              <DataGrid
                rows={visiveis} loading={loading} rowKey={(m: any) => m.id} fill
                onRowClick={(m: any) => setSelId(m.id)} selectedKey={selId}
                emptyText={alvo ? `Nenhum MIC com “${placaQ.trim()}” na placa, marca ou chassi.` : 'Nenhum MIC. Clique em “Novo MIC” para montar o caminhão.'}
                columns={[
                  // 09/09/2026: número truncava com "..." em MICs de mais dígitos — noTruncate faz a
                  // célula nunca cortar o conteúdo, independente da largura da coluna.
                  { key: 'numero', label: 'Nº MIC', width: 150, mono: true, noTruncate: true, sortValue: (m: any) => m.numero,
                    render: (m: any) => <><span className="idt-c1" style={{ fontWeight: 700, color: 'var(--id-ok)' }}>{m.numero}</span><span className="idt-c2">{m.data || '—'}</span></> },
                  // 11/12/2026 (amostra do protótipo): placa do cavalo + nome do motorista em cima, reboque e semi embaixo.
                  { key: 'veiculo', label: 'Veículo · motorista', width: 346, sortValue: (m: any) => placasDe(m)[0]?.placa || '',
                    render: (m: any) => {
                      const pl = placasDe(m); if (!pl.length) return '—';
                      const resto = pl.slice(1).map((v: any) => `${v.papel === 'semi' ? 'Semi' : 'Reb.'} ${v.placa}`).join(' · ');
                      return (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0, maxWidth: '100%' }}>
                          <Placa placa={pl[0].placa} uf={pl[0].uf} tamanho="p" />
                          <span style={{ minWidth: 0 }}>
                            <span className="idt-c1" style={{ fontWeight: 600, color: 'var(--id-forte)' }} title={m.motorista_nome || ''}>{nomeProprio(m.motorista_nome) || 'sem motorista'}</span>
                            <span className="idt-c2" title={resto}>{resto || 'sem reboque'}</span>
                          </span>
                        </span>
                      );
                    } },
                  { key: 'cliente_nome', label: 'Importador', sortValue: (m: any) => m.cliente_nome || '',
                    render: (m: any) => <><span className="idt-c1" style={{ fontWeight: 600, color: 'var(--id-forte)' }} title={m.cliente_nome}>{nomeProprio(m.cliente_nome) || '—'}</span><span className="idt-c2">{m.notas} {Number(m.notas) === 1 ? 'NF-e' : 'NF-es'}</span></> },
                  { key: 'peso_bruto', label: 'Peso bruto', width: 128, align: 'right', mono: true, sortValue: (m: any) => Number(m.peso_bruto) || 0,
                    render: (m: any) => Number(m.peso_bruto) ? `${Number(m.peso_bruto).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg` : '—' },
                  { key: 'valor', label: 'Valor', width: 140, align: 'right', mono: true, sortValue: (m: any) => Number(m.valor), render: (m: any) => fmtBRL(m.valor) },
                  // DU-E e CRT (amostra do protótipo, trocando o CCT pela DU-E): só informa, nunca trava.
                  { key: 'crt_numero', label: 'DU-E · CRT', width: 176, noTruncate: true, sortValue: (m: any) => `${Number(m.processos_com_due) || 0}/${Number(m.processos_total) || 0}`,
                    render: (m: any) => {
                      const t = Number(m.processos_total) || 0; const d = Number(m.processos_com_due) || 0;
                      const [tom, ic, txt] = t === 0 ? ['neutra', null, 'Sem processo'] : d >= t ? ['ok', 'ok', 'DU-E registrada'] : d > 0 ? ['aviso', 'relogio', `DU-E parcial ${d}/${t}`] : ['aviso', 'relogio', 'Pendente DU-E'];
                      return <><span className={`idt-c1 idt-t-${tom === 'neutra' ? 'x' : tom}`} style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>{ic && <Ic nome={ic as any} size={13} />}{txt}</span><span className="idt-c2"><span title={m.crt_numero || ''}>{m.crt_numero ? 'Vinculado a CRT' : 'Livre para CRT'}</span></span></>;
                    } },
                ]}
                actionsWidth={250}
                // 09/09/2026: o clique em ação não chega à linha, então cada ação TAMBÉM marca a própria linha
                // (setSelId) e o operador volta vendo destacado onde estava.
                acoes={(m: any) => [
                  { titulo: 'Imprimir MIC/DTA', icone: <Ico d={I.printer} size={15} />, onClick: () => { setSelId(m.id); setPrintDoc({ id: m.id }); } },
                  { titulo: 'Imprimir Enlastre — cópia da ida para a aduana paraguaia (nº PY)', tom: 'aviso', icone: <Ico d={I.enlastre} size={15} />, onClick: () => { setSelId(m.id); setPrintDoc({ id: m.id, modo: 'enlastre' }); } },
                  { titulo: 'Enlastre em branco — retorno do veículo vazio (sem nº)', icone: <Ico d={I.doc} size={15} />, onClick: () => { setSelId(m.id); setPrintDoc({ id: m.id, modo: 'enlastre-branco' }); } },
                  { titulo: 'Situação no Portal Único (consulta o CCT da Receita)', tom: 'ok', icone: <Ico d={I.portal} size={15} />, onClick: () => { setSelId(m.id); setNoPortal({ id: m.id, numero: m.numero }); } },
                  { titulo: 'Editar', icone: <Ico d={I.edit} size={15} />, onClick: () => { setSelId(m.id); editar(m.id); } },
                  { titulo: 'Excluir', tom: 'risco', icone: <Ico d={I.trash} size={15} />, confirmar: 'Excluir este MIC?', onClick: () => excluir(m.id) },
                ]}
              />
              <div className="idm-rodape">
                <span><b>{visiveis.length}</b>{alvo ? ` de ${rows.length}` : ''} {visiveis.length === 1 ? 'MIC' : 'MICs'} · <b>{totNotas}</b> {totNotas === 1 ? 'nota' : 'notas'} · <b>{fmtBRL(totValor)}</b></span>
                <span>Clique no título para ordenar · arraste a borda para ajustar a largura</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {printDoc && <MicPrintModal doc={printDoc} onClose={() => setPrintDoc(null)} />}
      {noPortal && <MicPortalModal mic={noPortal} onClose={() => setNoPortal(null)} />}
      {sugAberto && <MicSugeridosModal grupos={sug} carregando={sugCarregando} onMontar={montarSugerido} onClose={() => setSugAberto(false)} />}
    </div>
  );
}

function MicForm({ editing, refs, onClose, onSaved }: { editing: any; refs: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(editing);
  const [nfes, setNfes] = useState<any[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set(editing._nfe_ids || []));
  const [veic, setVeic] = useState<any>(editing._veiculos || {});
  const [moto, setMoto] = useState<any>(editing._motoristas || {});
  const [saving, setSaving] = useState(false); const [err, setErr] = useState('');
  // UAT 2026-08-01: avisos não-bloqueantes vindos da sugestão (excesso de peso da carga).
  const [avisos, setAvisos] = useState<string[]>([]);
  const isNew = !editing.id;
  const set = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));

  // Passa o mic_id na edição: o servidor devolve só as notas DESTE MIC (em MIC novo, só as livres).
  useEffect(() => {
    api.get(`/mic/nfes-disponiveis${editing.id ? `?mic_id=${editing.id}` : ''}`)
      .then((r) => setNfes(r.data.data || [])).catch(() => setNfes([]));
  }, [editing.id]);

  // disponível p/ seleção = sem MIC, ou já é deste MIC (edição)
  const podeSelecionar = (n: any) => !n.mic_id || (editing.id && n.mic_id === editing.id);
  const toggle = (id: string) => setSel((s) => { const ns = new Set(s); ns.has(id) ? ns.delete(id) : ns.add(id); return ns; });
  const totalSel = nfes.filter((n) => sel.has(n.nfe_saida_id)).reduce((a, n) => a + Number(n.valor || 0), 0);

  const setVe = (papel: string, k: string, v: any) => setVeic((o: any) => ({ ...o, [papel]: { ...(o[papel] || {}), papel, [k]: v } }));
  const onVeiculo = (papel: string, veiculo_id: string) => {
    const vv = refs.veiculos.find((x: any) => x.id === veiculo_id);
    setVeic((o: any) => ({ ...o, [papel]: { papel, veiculo_id: veiculo_id || null, placa: vv?.placa || '', marca: vv?.marca || '', ano: vv?.ano ? String(vv.ano) : '' } }));
  };
  // Remove o veículo do papel inteiro (03/09/2026): o botão "Preencher" monta Reboque/Semi a
  // partir do que está VINCULADO no cadastro do cavalo — um cavalo pode arrastar bitrem
  // (reboque + semi), composição que não entra no Paraguai. O select já tinha a opção "—",
  // mas escolhê-la dentro de uma lista de 700+ placas é fácil de não achar; um botão dedicado
  // deixa "tirar este veículo do MIC" um clique só, sem procurar a opção vazia no meio da lista.
  const removerVeiculo = (papel: string) => setVeic((o: any) => { const n = { ...o }; delete n[papel]; return n; });
  const setMo = (papel: string, motorista_id: string) => {
    const mm = refs.motoristas.find((x: any) => x.id === motorista_id);
    setMoto((o: any) => ({ ...o, [papel]: { papel, motorista_id: motorista_id || null, nome: mm?.nome || '', documento: mm?.cpf || '' } }));
  };

  async function preencher() {
    if (sel.size === 0) { setErr('Selecione as notas primeiro.'); return; }
    // UAT 2026-08-01: (1) o banner do erro anterior sobrevivia a um processamento bem
    // sucedido — a tela mostrava aviso vermelho com todos os campos corretos embaixo;
    // (2) `.catch(() => null)` engolia a falha e o botão virava um clique sem resposta.
    setErr('');
    const s = await api.post('/mic/sugestao', { nfe_ids: [...sel] })
      .then((r) => r.data.data)
      .catch((e: any) => { setErr(e?.response?.data?.message || 'Falha ao processar.'); return null; });
    if (!s) return;
    // UAT 2026-08-01: avisos do backend (hoje: excesso de peso da carga). MIC = 1 caminhão,
    // então é AQUI que o limite da aduana importa. Avisa e deixa seguir — quem pesou decide.
    setAvisos(Array.isArray(s.avisos) ? s.avisos : []);
    setF((o: any) => ({
      ...o,
      remetente: o.remetente || s.remetente,
      cliente_id: o.cliente_id || s.cliente_id,
      transportadora_id: o.transportadora_id || s.transportadora_id,
      moeda_id: o.moeda_id || s.moeda_id,
      valor: s.valor ?? o.valor,
      // frete (03/09/2026): o backend já soma processo_volumes.frete há um dia, mas o merge
      // aqui nunca lia `s.frete` — o campo "Valor frete" do MIC ficava sempre vazio mesmo com
      // o valor calculado do lado do servidor.
      frete: o.frete || s.frete,
      peso_bruto: s.peso_bruto ?? o.peso_bruto,
      peso_liquido: s.peso_liquido ?? o.peso_liquido,
      qtd_volumes: s.qtd_volumes ?? o.qtd_volumes,
      tipo_volumes: o.tipo_volumes || s.tipo_volumes,
      origem_mercadoria: o.origem_mercadoria || s.origem_mercadoria,
      alfandega_origem: o.alfandega_origem || s.alfandega_origem,
      alfandega_destino: o.alfandega_destino || s.alfandega_destino,
      registro_exportacao: o.registro_exportacao || s.registro_exportacao,
      // fatura_comercial (03/09/2026): mesmo bug — o backend manda, o merge não lia.
      fatura_comercial: o.fatura_comercial || s.fatura_comercial,
      local_destino: o.local_destino || s.local_destino,
      marca_volumes: o.marca_volumes || s.marca_volumes,
      observacoes: o.observacoes || s.documentos_anexos,
    }));
    if (Array.isArray(s.veiculos) && s.veiculos.length) {
      setVeic((o: any) => { const nx = { ...o }; s.veiculos.forEach((v: any) => { nx[v.papel] = { ...v }; }); return nx; });
    }
    if (Array.isArray(s.motoristas) && s.motoristas.length) {
      setMoto((o: any) => { const nx = { ...o }; s.motoristas.forEach((m: any) => { nx[m.papel] = { ...m }; }); return nx; });
    }
  }
  // "Montar MIC" a partir dos sugeridos: as notas já vêm marcadas e o Preencher roda sozinho (uma vez).
  const autoFeito = useRef(false);
  useEffect(() => { if (editing._auto && !autoFeito.current) { autoFeito.current = true; preencher(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function salvar() {
    if (!String(f.numero || '').trim()) { setErr('Informe o número do MIC.'); return; }
    if (sel.size === 0) { setErr('Selecione ao menos uma NF-e autorizada (a carga do caminhão).'); return; }
    setSaving(true); setErr('');
    const payload = {
      ...f,
      nfe_ids: [...sel],
      veiculos: PAPEIS.map(([p]) => veic[p]).filter((v) => v && (v.veiculo_id || v.placa)),
      motoristas: ['titular', 'en_lastre'].map((p) => moto[p]).filter((m) => m && (m.motorista_id || m.nome)),
    };
    try {
      if (isNew) await api.post('/mic', payload); else await api.put(`/mic/${editing.id}`, payload);
      onSaved();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); } finally { setSaving(false); }
  }

  return (
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* Faixa do topo (identidade): o que é, quanto leva, e as duas ações. */}
      <div className="id-hero" style={{ padding: '16px 28px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div className="id-sobretitulo" style={{ letterSpacing: '.16em' }}>Manifesto Internacional de Cargas</div>
          <h1 style={{ margin: '2px 0 0', font: '700 24px var(--id-f-titulo)', color: '#fff', letterSpacing: '-.01em', whiteSpace: 'nowrap' }}>
            {isNew ? 'Novo MIC' : <>MIC <span style={{ fontFamily: tec, fontWeight: 600 }}>{f.numero}</span></>}
          </h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="id-situ id-situ--neutra">{sel.size} {sel.size === 1 ? 'nota' : 'notas'}</span>
          <span className="id-situ id-situ--neutra" style={{ fontFamily: tec }}>{fmtBRL(totalSel)}</span>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button data-atalho="salvar" onClick={salvar} disabled={saving} className="id-btn id-btn--acao" style={{ opacity: saving ? .6 : 1 }}>{saving ? 'Salvando…' : 'Salvar MIC'}</button>
        </div>
      </div>

      {err && <div role="alert" style={{ background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: 'var(--id-risco)', padding: '9px 28px', fontSize: 13.5, flex: 'none' }}>⚠ {err}</div>}
      {avisos.map((a, i) => (
        <div key={i} style={{ background: 'color-mix(in srgb, var(--id-aviso) 14%, transparent)', color: 'var(--id-aviso)', padding: '9px 28px', fontSize: 13.5, flex: 'none' }}>⚠ {a}</div>
      ))}

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {/* Formulário — cartões por seção; rola por dentro */}
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '18px 22px 24px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Sec n="01" t="Identificação">
            <div><span style={lbl}>Número</span><input value={f.numero ?? ''} onChange={(e) => set('numero', e.target.value)} style={{ ...inp, fontFamily: tec }} /></div>
            <div><span style={lbl}>Data</span><input type="date" value={f.data ?? ''} onChange={(e) => set('data', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>Moeda</span><select value={f.moeda_id ?? ''} onChange={(e) => set('moeda_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.moedas.map((m: any) => <option key={m.id ?? m.value} value={m.id ?? m.value}>{m.codigo || m.label || m.nome}</option>)}</select></div>
            <div><span style={lbl}>Trânsito aduaneiro</span><select value={f.transito_aduaneiro ? '1' : '0'} onChange={(e) => set('transito_aduaneiro', e.target.value === '1')} style={inp}><option value="0">Não</option><option value="1">Sim</option></select></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Cliente (importador)</span><select value={f.cliente_id ?? ''} onChange={(e) => set('cliente_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.clientes.map((c: any) => <option key={c.id} value={c.id}>{c.razao_social || c.nome}</option>)}</select></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Transportadora</span><select value={f.transportadora_id ?? ''} onChange={(e) => set('transportadora_id', e.target.value || null)} style={inp}><option value="">—</option>{refs.transportadoras.map((t: any) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Remetente</span><input value={f.remetente ?? ''} onChange={(e) => set('remetente', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>Data de retorno</span><input type="date" value={f.data_retorno ?? ''} onChange={(e) => set('data_retorno', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>CRT / Conhecimento</span><input value={f.crt_numero ?? ''} onChange={(e) => set('crt_numero', e.target.value)} style={{ ...inp, fontFamily: tec }} placeholder="após emitir" /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Alfândega origem</span><input value={f.alfandega_origem ?? ''} onChange={(e) => set('alfandega_origem', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Alfândega destino</span><input value={f.alfandega_destino ?? ''} onChange={(e) => set('alfandega_destino', e.target.value)} style={inp} /></div>
          </Sec>

          <Sec n="02" t="Veículos">
            {PAPEIS.map(([p, label]) => (
              <div key={p} style={{ gridColumn: 'span 2', border: '1px solid var(--id-borda)', borderRadius: 12, padding: 12, background: 'var(--id-cartao-2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ ...lbl, marginBottom: 0 }}>{label}</span>
                  {/* Só aparece quando há algo a remover — Reboque/Semi/Substituto costumam
                      vir vazios, e um botão sem função ali seria ruído. */}
                  {(veic[p]?.veiculo_id || veic[p]?.placa) && (
                    <button type="button" onClick={() => removerVeiculo(p)}
                      title={`Tirar este ${label.toLowerCase()} do MIC — ex.: bitrem que não entra no Paraguai`}
                      className="id-btn" style={{ height: 28, padding: '0 12px', fontSize: 12.5, borderColor: 'color-mix(in srgb, var(--id-risco) 55%, transparent)', color: 'var(--id-risco)', background: 'transparent' }}>
                      Remover
                    </button>
                  )}
                </div>
                <select value={veic[p]?.veiculo_id ?? ''} onChange={(e) => onVeiculo(p, e.target.value)} style={inp}><option value="">—</option>{refs.veiculos.map((v: any) => <option key={v.id} value={v.id}>{v.placa}{v.uf ? `/${v.uf}` : ''}{v.tipo ? ` · ${v.tipo}` : ''}</option>)}</select>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input value={veic[p]?.placa ?? ''} onChange={(e) => setVe(p, 'placa', e.target.value)} placeholder="Placa" aria-label={`Placa — ${label}`} style={{ ...inp, fontFamily: tec }} />
                  <input value={veic[p]?.ano ?? ''} onChange={(e) => setVe(p, 'ano', e.target.value)} placeholder="Ano" aria-label={`Ano — ${label}`} style={{ ...inp, width: 90, flex: 'none', fontFamily: tec }} />
                </div>
              </div>
            ))}
          </Sec>

          <Sec n="03" t="Motoristas">
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Motorista titular</span>
              <select value={moto.titular?.motorista_id ?? ''} onChange={(e) => setMo('titular', e.target.value)} style={inp}><option value="">—</option>{refs.motoristas.map((m: any) => <option key={m.id} value={m.id}>{m.nome}{m.cpf ? ` · ${m.cpf}` : ''}</option>)}</select>
            </div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Motorista en lastre (de volta)</span>
              <select value={moto.en_lastre?.motorista_id ?? ''} onChange={(e) => setMo('en_lastre', e.target.value)} style={inp}><option value="">—</option>{refs.motoristas.map((m: any) => <option key={m.id} value={m.id}>{m.nome}{m.cpf ? ` · ${m.cpf}` : ''}</option>)}</select>
            </div>
          </Sec>

          <Sec n="04" t="Carga · valores e volumes">
            <div><span style={lbl}>Valor FOT</span><NumMask value={f.valor} dec={2} onChange={(v) => set('valor', v)} /></div>
            <div><span style={lbl}>Valor frete</span><NumMask value={f.frete} dec={2} onChange={(v) => set('frete', v)} /></div>
            <div><span style={lbl}>Seguro</span><NumMask value={f.seguro} dec={2} onChange={(v) => set('seguro', v)} /></div>
            <div><span style={lbl}>Capacidade</span><input value={f.capacidade ?? ''} onChange={(e) => set('capacidade', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>Qtd volumes</span><input type="number" value={f.qtd_volumes ?? ''} onChange={(e) => set('qtd_volumes', e.target.value)} style={{ ...inp, fontFamily: tec }} /></div>
            <div><span style={lbl}>Peso bruto</span><NumMask value={f.peso_bruto} dec={4} onChange={(v) => set('peso_bruto', v)} /></div>
            <div><span style={lbl}>Peso líquido</span><NumMask value={f.peso_liquido} dec={4} onChange={(v) => set('peso_liquido', v)} /></div>
            <div><span style={lbl}>Origem mercadoria</span><input value={f.origem_mercadoria ?? ''} onChange={(e) => set('origem_mercadoria', e.target.value)} style={inp} placeholder="BRASILEIRA" /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Tipo de volumes</span><input value={f.tipo_volumes ?? ''} onChange={(e) => set('tipo_volumes', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Marca e números dos volumes</span><input value={f.marca_volumes ?? ''} onChange={(e) => set('marca_volumes', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Fatura comercial</span><input value={f.fatura_comercial ?? ''} onChange={(e) => set('fatura_comercial', e.target.value)} style={inp} /></div>
            {/* Rótulo trocado em 06/08/2026: dizia "Registro de Exportação" e por isso ninguém
                preenchia — este é o número que sai como "DUE:" no campo 36 do MIC. Enquanto a
                DU-E não é registrada pelo nosso módulo, é aqui que ela entra à mão. */}
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>DU-E nº <span style={{ fontWeight: 400, color: 'var(--id-texto-3)' }}>(sai no campo 36 do MIC)</span></span><input value={f.registro_exportacao ?? ''} onChange={(e) => set('registro_exportacao', e.target.value)} placeholder="26BR00139184-0" style={{ ...inp, fontFamily: tec }} /></div>
          </Sec>

          <Sec n="05" t="Destino e observações">
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Local de destino (entrega)</span><input value={f.local_destino ?? ''} onChange={(e) => set('local_destino', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Documento de transporte</span><input value={f.doc_transporte ?? ''} onChange={(e) => set('doc_transporte', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Observações / documentos anexos</span><textarea value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} rows={2} style={{ ...inp, resize: 'vertical' }} /></div>
          </Sec>
        </div>

        {/* Trilho das NF-es autorizadas (a carga do caminhão) */}
        <div style={{ width: 400, flex: 'none', borderLeft: '1px solid var(--id-borda)', display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--id-abismo-2)' }}>
          <div style={{ padding: '16px 18px 12px' }}>
            <div style={{ font: '600 16px var(--id-f-titulo)', color: '#fff' }}>A carga deste caminhão</div>
            <div style={{ fontSize: 13, color: 'var(--id-texto-3)', marginTop: 2 }}>Marque as NF-es autorizadas que vão neste MIC.</div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {nfes.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--id-texto-3)', fontSize: 13 }}>Nenhuma NF-e autorizada disponível.</div>}
            {nfes.map((n) => {
              const ok = podeSelecionar(n); const checked = sel.has(n.nfe_saida_id);
              return (
                <label key={n.nfe_saida_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: `1px solid ${checked ? 'color-mix(in srgb, var(--id-teal-vivo) 55%, transparent)' : 'var(--id-borda)'}`, cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : .45, background: checked ? 'color-mix(in srgb, var(--id-teal-vivo) 12%, transparent)' : 'var(--id-cartao)' }}>
                  <input type="checkbox" disabled={n.devolvida ? !checked : !ok} checked={checked} onChange={() => toggle(n.nfe_saida_id)} style={{ width: 16, height: 16, accentColor: 'var(--id-teal-vivo)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#fff', fontFamily: tec }}>NF-e {n.numero}</span>
                      <span style={{ fontSize: 13, color: 'var(--id-texto-2)', fontFamily: tec }}>{fmtBRL(n.valor)}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--id-texto-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={`${n.transportadora_nome || 'sem transportador'}${n.mic_numero ? ` · já no MIC ${n.mic_numero}` : ''}`}>
                      {n.data} · {n.transportadora_nome || 'sem transportador'}{n.mic_numero ? ` · já no MIC ${n.mic_numero}` : ''}
                    </div>
                    {n.devolvida && <div role="alert" style={{ fontSize: 12.5, color: 'var(--id-aviso)', fontWeight: 600 }}>⚠ NF-e devolvida: desmarque e marque a nova</div>}
                  </div>
                </label>
              );
            })}
          </div>
          <div style={{ padding: '12px 18px 16px', borderTop: '1px solid var(--id-borda)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 13, color: 'var(--id-texto-3)' }}>{sel.size} selecionada(s)</span>
              <b style={{ font: '700 18px var(--id-f-titulo)', color: '#fff' }}>{fmtBRL(totalSel)}</b>
            </div>
            <button onClick={preencher} disabled={sel.size === 0} className="id-btn id-btn--sec" style={{ justifyContent: 'center', opacity: sel.size === 0 ? .5 : 1 }} title="Traz pesos, volumes, valores, veículos e motorista das notas marcadas">
              <Ico d={I.truck} size={15} /> Preencher dados das notas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Impressão oficial MIC/DTA (Mercosul) — tabela bordas 1px, campos 1–41 + pág. 2 padrão ──
function MicPrintModal({ doc, onClose }: { doc: { id?: string; modo?: string }; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const q = (doc.modo === 'enlastre' || doc.modo === 'enlastre-branco') ? `?modo=${doc.modo}` : '';
    api.get(`/mic/${doc.id}/print-doc${q}`).then((r) => setD(r.data.data)).catch(() => setD(null));
  }, [doc]);
  const tituloModo = doc.modo === 'enlastre' ? ' — ENLASTRE (ADUANA PY)' : (doc.modo === 'enlastre-branco' ? ' — ENLASTRE RETORNO (VAZIO)' : '');
  const m2 = (v: any) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const q4 = (v: any) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }));
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    // ⚠️ NÃO usar flex/height fixo aqui. Tentativa de 06/08/2026 (revertida no mesmo dia):
    // `.mic-sheet{height:283mm;display:flex}` + `.mic-sheet>table{flex:1}` PIOROU — a folha tem
    // VÁRIAS tabelas empilhadas, e mandar cada uma esticar por igual deformou o formulário e
    // abriu faixa branca no topo. Junto, `width:100%` sobre um conteúdo de 770px com colunas
    // fixas estourou a área imprimível e o `overflow:hidden` cortou a lateral esquerda.
    //
    // O MIC ainda sai em ~meia folha. A causa é que o formulário é proporcionalmente mais LARGO
    // que baixo: escalar para caber na largura não preenche a altura, e escalar para a altura
    // estouraria a largura. Encher a página exige aumentar a ALTURA DAS CÉLULAS campo a campo,
    // como no formulário oficial — trabalho de layout, não de CSS de impressão.
    // COMO A FOLHA É PREENCHIDA (2ª tentativa, 06/08/2026):
    // não por escala nem por flex — por ALTURA MÍNIMA DE LINHA, que é como o formulário oficial
    // do Mercosul se comporta: as células são altas porque existem para ser preenchidas à mão.
    // `height` em <tr> é tratado como MÍNIMO pelo navegador: linha com conteúdo maior cresce,
    // linha curta ganha o espaço. Não deforma proporção nem estoura a largura.
    // `vertical-align:top` ancora o texto no alto e deixa a folga embaixo, como no original.
    //
    // MIC_ROW_H é o parâmetro a ajustar se a impressão sair curta ou longa. Cálculo: página 1
    // tem 13 linhas; a versão anterior ocupava ~50% de 283mm (~41px/linha). 58px leva a ~76%
    // da folha. Deliberadamente CONSERVADOR — estourar joga o formulário para uma 2ª página,
    // que é pior que sobrar espaço. Subir de 8 em 8 até a folha fechar.
    const MIC_ROW_H = 58;
    // Margem ESQUERDA maior: com 7mm uniforme a impressora comia a borda do formulário
    // (o "C" de COLORADO, o "RU" de RUA). Impressora jato/laser tem área não-imprimível
    // própria, que costuma ser maior à esquerda por causa da tração do papel — não adianta
    // pedir 7mm se o equipamento não alcança. 14mm à esquerda dá a folga sem descentralizar
    // o formulário de forma perceptível.  Ordem: topo · direita · base · esquerda.
    const CSS_PRINT = `
      @page{size:A4 portrait;margin:13mm 7mm 7mm 20mm}
      body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#000}
      .pg{page-break-after:always}
      table{border-collapse:collapse;width:100%}
      td,th{border:1px solid #000;vertical-align:top}
      /* box-sizing na folha: o VERSO (certificação aduaneira) tem padding de 24px no container.
         Sem border-box, esse padding SOMA à largura de 100% e estoura ~48px para fora da área
         imprimível — a margem direita "comia" o conteúdo só no verso, porque a frente não tem
         padding. Diagnóstico de 06/08/2026. */
      .mic-sheet{width:100%!important;box-sizing:border-box}
      .mic-sheet *{box-sizing:border-box}
      .mic-sheet tr{height:${MIC_ROW_H}px}
      /* A altura mínima de linha existe para a FRENTE preencher a folha. No verso as células já
         têm altura própria (os quadros que a aduana carimba), e a regra só atrapalharia. */
      .mic-verso tr{height:auto}
      /* LINHAS DUPLICADAS (06/08/2026) — duas causas, ambas de border-collapse não atravessar
         fronteira de tabela:
         1) TABELAS EMPILHADAS na folha: a borda de baixo de uma soma com a de cima da outra.
         2) TABELAS ANINHADAS dentro de célula (as duas metades da banda de veículos, campos
            9-15 e 16-22): a tabela interna desenha a borda dela E a célula pai desenha a sua,
            imprimindo 2px onde o formulário oficial tem 1. Era a linha que o operador marcou.
         A correção é a mesma nos dois casos: puxar 1px para que as bordas coincidam. No caso
         aninhado, compensa-se a largura para não estourar a célula. */
      .mic-sheet table + table{margin-top:-1px}
      .mic-sheet td > table{margin:-1px;width:calc(100% + 2px)}
    `;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>MIC/DTA</title><style>${CSS_PRINT}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  // ── estilos base (bordas explícitas inline p/ tela + colapso real na tabela) ──
  const td: React.CSSProperties = { border: '1px solid #000', padding: '3px 5px', boxSizing: 'border-box', verticalAlign: 'top', overflow: 'hidden', wordBreak: 'break-word' };
  // Fontes aumentadas em 06/08/2026 (o operador: "está realmente muito pequena"). Antes eram
  // 6,5 / 9 / 7,5 — dimensionadas para caber em meia folha. Com a folha inteira preenchida
  // (altura mínima de linha) sobrou espaço, e o documento é conferido a olho pela aduana:
  // legibilidade vale mais que densidade. Proporção entre label e valor mantida.
  const labS: React.CSSProperties = { fontSize: fz(8), color: '#333', lineHeight: 1.12, display: 'block', marginBottom: 1.5 };
  const valS: React.CSSProperties = { fontSize: fz(11.5), fontWeight: 700, color: '#000', whiteSpace: 'pre-wrap', lineHeight: 1.2 };
  // Fonte do campo 38 (Marcas e números dos volumes) — encolhe em degraus conforme o texto
  // cresce, para nunca estourar a altura da linha e empurrar o rodapé para uma 2ª página.
  //
  // 🔴 14/09/2026 — 1ª tentativa (calibrada p/ SHEET_W=770px, a largura NA TELA) não bastou: o
  // MIC BR630004061 (Colorado) continuou saindo com o rodapé faltando/em 2ª página. Causa: o CSS
  // de impressão tem `.mic-sheet{width:100%!important}`, que ESPREME a folha inteira (desenhada
  // para 770px) na área imprimível real do A4 — 210mm menos 20mm+7mm de margem ≈ 692px, ~10%
  // mais estreita. Um texto calibrado para caber em 770px quebra em MAIS linhas nos 692px reais
  // — a estimativa por comprimento de caractere estava certa para a largura errada.
  // Correção: limiares recalibrados para a largura de IMPRESSÃO (692px, não 770px) — ~10% mais
  // conservador — MAIS uma rede de segurança garantida (maxHeight+overflow:hidden no uso do
  // Cell): se mesmo assim o texto for longo demais, corta as últimas palavras em vez de estourar
  // a página inteira e perder o rodapé/assinatura. Cortar 2 palavras é recuperável a olho; perder
  // a página de assinatura, não.
  const fontMarcas = (texto?: string): number => {
    const len = (texto || '').length;
    if (len <= 60) return 10;
    if (len <= 85) return 9;
    if (len <= 115) return 8;
    return 7;
  };

  // Célula de campo: número em negrito + label bilíngue + valor.
  const Cell = ({ n, l, children, cs, rs, h, vs, tds }: any) => (
    <td colSpan={cs} rowSpan={rs} style={{ ...td, ...(h ? { height: h } : {}), ...(tds || {}) }}>
      <span style={labS}>{n ? <b style={{ fontSize: fz(9) }}>{n}</b> : null}{n ? ' ' : ''}{l}</span>
      {children != null && children !== '' && <div style={{ ...valS, ...(vs || {}) }}>{children}</div>}
    </td>
  );
  const Chk = ({ on, t }: { on?: boolean; t: string }) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginRight: 10, fontSize: fz(8) }}>
      {/* A caixinha acompanha a fonte: com o "X" maior dentro de um quadro de 9px a marca
          encostava na borda. `fz(9)` mantém a folga que o formulário oficial tem. */}
      <span style={{ width: fz(9), height: fz(9), border: '1px solid #000', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: fz(8), fontWeight: 700, lineHeight: 1 }}>{on ? 'X' : ''}</span>{t}
    </span>
  );

  const o = d?.caminhao_original || {}; const s = d?.caminhao_substituto || {}; const mo = d?.motorista || {};
  const certText = 'Certifico que foram verificadas as informações constantes neste Manifesto Internacional de Carga Rodoviária / Declaração de Trânsito Aduaneiro e na documentação anexa, assim como a integridade dos elementos de segurança da unidade de transporte, na saída deste país, e foi concluída a operação de trânsito no território nacional.';
  const declText = 'Declaramos que as informações prestadas neste documento são a expressão da verdade, que os dados referentes às mercadorias foram transcritos conforme a declaração do remetente, e que esta operação obedece ao Convênio sobre transporte Internacional Terrestre dos Países do Cone Sul.';

  // Sub-grade de um caminhão (original/substituto). Usa uma tabela própria de 2 colunas iguais.
  const VehicleHalf = ({ title, dd, ns }: { title: string; dd: any; ns: string[] }) => (
    <table style={{ borderCollapse: 'collapse', width: '100%', height: '100%' }}>
      <colgroup><col style={{ width: '50%' }} /><col style={{ width: '50%' }} /></colgroup>
      <tbody>
        <tr>
          <Cell n={ns[0]} l={`${title}: Nome e endereço do proprietário / Nombre y domicilio del propietario`} cs={2} h={40} vs={{ fontSize: fz(10.5) }}>{dd.proprietario}{dd.cidade_uf_pais ? `\n${dd.cidade_uf_pais}` : ''}</Cell>
        </tr>
        <tr>
          <Cell n={ns[1]} l="Cadastro / Rol de contribuyente" vs={{ fontFamily: mono, fontSize: fz(11.5) }}>{dd.cadastro}</Cell>
          <Cell n={ns[2]} l="Placa do caminhão / Placa del camión" vs={{ fontFamily: mono, fontSize: fz(12.5) }}>{dd.placa}</Cell>
        </tr>
        <tr>
          <Cell n={ns[3]} l="Marca e número / Marca y numero" vs={{ fontSize: fontMarcaNum(dd.marca_numero), maxHeight: MARCA_NUM_MAXH, overflow: 'hidden', display: 'block' }}>{dd.marca_numero}</Cell>
          <Cell n={ns[4]} l="Capacidade de tração (t)">{dd.capacidade}</Cell>
        </tr>
        <tr>
          <Cell n={ns[5]} l="Ano / Año">{dd.ano}</Cell>
          <Cell n={ns[6]} l="" vs={{ fontSize: fz(10.5) }}>
            <Chk on={dd.reboque_tipo === 'semi'} t="Semi-reb." /><Chk on={dd.reboque_tipo === 'reboque'} t="Reboque" />
            {dd.reboque_placa ? `\nPlaca: ${dd.reboque_placa}` : ''}
          </Cell>
        </tr>
      </tbody>
    </table>
  );

  const SHEET_W = 770;
  const sheetBase: React.CSSProperties = { background: '#fff', color: '#000', fontFamily: 'Arial,Helvetica,sans-serif', width: SHEET_W };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>MIC / DTA{d && d.numero ? ` · ${d.numero}` : ''}{tituloModo}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={imprimir} disabled={!d} style={{ ...btnPri }}><Ico d={I.printer} size={14} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {!d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet}>
            {/* ─────────────── PÁGINA 1 — formulário oficial ─────────────── */}
            <div className="pg mic-sheet" style={{ ...sheetBase, marginBottom: 16 }}>
              {/* Cabeçalho */}
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <colgroup><col style={{ width: 110 }} /><col /></colgroup>
                <tbody>
                  <tr>
                    <td style={{ ...td, textAlign: 'center', verticalAlign: 'middle' }}>
                      <span style={{ border: '1.5px solid #000', borderRadius: 14, padding: '4px 14px', fontWeight: 800, fontSize: fz(15), display: 'inline-block' }}>MIC / DTA</span>
                    </td>
                    <td style={{ ...td, textAlign: 'center', verticalAlign: 'middle' }}>
                      <div style={{ fontSize: fz(12), fontWeight: 700, lineHeight: 1.2 }}>Manifesto Internacional de Carga Rodoviária / Declaração de Trânsito Aduaneiro</div>
                      <div style={{ fontSize: fz(9.5), color: '#444', lineHeight: 1.2, marginTop: 1 }}>Manifesto Internacional de Carga por Carretera / Declaración de Transito Aduanero</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Grade principal — 12 colunas (col 1 = bandas A/B esquerdas ≈58%, restante direita) */}
              <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
                <colgroup>{Array.from({ length: 12 }).map((_, i) => <col key={i} style={{ width: `${100 / 12}%` }} />)}</colgroup>
                <tbody>
                  {/* Banda A */}
                  <tr>
                    <Cell n="1" l="Nome e endereço do transportador / Nombre y domicilio del porteador" cs={7} rs={2} h={86} vs={{ fontSize: fz(11.5) }} tds={{ verticalAlign: 'top' }}>
                      <span style={{ fontWeight: 800 }}>{d.transportador.nome}</span>
                      {d.transportador.endereco ? `\n${d.transportador.endereco}` : ''}
                      {d.transportador.bairro ? `\n${d.transportador.bairro}` : ''}
                      {d.transportador.cidade_uf_pais ? `\n${d.transportador.cidade_uf_pais}` : ''}
                    </Cell>
                    <Cell n="3" l="Trânsito aduaneiro / Transito aduanero" cs={3}><Chk on={d.transito_aduaneiro} t="Sim/Si" /><Chk on={!d.transito_aduaneiro} t="Não/No" /></Cell>
                    {/* Nº do MIC: 20px quebrava "BR630004029" em duas linhas (a célula tem 2 de 12
                        colunas). 14px + nowrap mantém em UMA linha e ainda é o maior valor da
                        folha — destaque vem de peso e tamanho relativo, não de estourar a célula.
                        Com o +1px de 14/08 vai a 15px: 11 caracteres monoespaçados ≈ 99px numa
                        célula útil de ~118px, ainda dentro. Este é o campo que estoura PRIMEIRO
                        se alguém subir o FZ — conferir aqui antes de aumentar de novo. */}
                    <Cell n="4" l="Nº" cs={2} vs={{ fontFamily: mono, fontSize: fz(14), fontWeight: 800, whiteSpace: 'nowrap' }}>{d.numero}</Cell>
                  </tr>
                  <tr>
                    <Cell n="5" l="Folha / Hoja" cs={2}>1</Cell>
                    <Cell n="6" l="Data de emissão / Fecha de emisión" cs={3}>{d.data_emissao}</Cell>
                  </tr>
                  {/* Banda B */}
                  <tr>
                    <Cell n="2" l="Cadastro geral de contribuinte / Rol de contribuyente" cs={7} vs={{ fontFamily: mono, fontSize: fz(11.5) }}>{[d.transportador.cnpj ? `CNPJ: ${d.transportador.cnpj}` : '', d.transportador.ie ? `I/E: ${d.transportador.ie}` : ''].filter(Boolean).join('   ')}</Cell>
                    <Cell n="7" l="Alfândega, cidade e país de partida / Aduana, ciudad y país de partida" cs={5}>{d.alfandega_partida}</Cell>
                  </tr>
                  <tr>
                    <Cell n="8" l="Cidade e país de destino final / Ciudad y país de destino" cs={12}>{d.destino_final}</Cell>
                  </tr>
                  {/* Banda C — veículos (duas metades iguais) */}
                  <tr>
                    <td style={{ ...td, padding: 0 }} colSpan={6}><VehicleHalf title="CAMINHÃO ORIGINAL" dd={o} ns={['9', '10', '11', '12', '13', '14', '15']} /></td>
                    <td style={{ ...td, padding: 0 }} colSpan={6}><VehicleHalf title="CAMINHÃO SUBSTITUTO" dd={s} ns={['16', '17', '18', '19', '20', '21', '22']} /></td>
                  </tr>
                  {/* Banda D */}
                  <tr>
                    <Cell n="23" l="N. do conhecimento / carta de porte" cs={3} vs={{ fontFamily: mono, fontSize: fz(12.5) }}>{d.conhecimento}</Cell>
                    <Cell n="24" l="Alfândega de destino / Aduana de destino" cs={3}>{d.alfandega_destino}</Cell>
                    {/* Cidade/UF/país sob o nome, como no MIC do Delphi (06/08/2026). */}
                    <Cell n="33" l="Remetente / Remitente" cs={6}>{d.remetente}{d.origem_remetente ? `\n${d.origem_remetente}` : ''}</Cell>
                  </tr>
                  {/* Banda E */}
                  <tr>
                    <Cell n="25" l="Moeda / Moneda" cs={3}>{d.moeda}</Cell>
                    <Cell n="26" l="Origem das mercadorias / Origen de las mercancias" cs={3}>{d.origem_mercadoria}</Cell>
                    <Cell n="34" l="Destinatário / Destinatario" cs={6}>{d.destinatario}{d.destino_dest ? `\n${d.destino_dest}` : ''}</Cell>
                  </tr>
                  {/* Banda F */}
                  <tr>
                    <Cell n="27" l="Valor FOT" cs={2} vs={{ fontFamily: mono }}>{m2(d.valor)}</Cell>
                    <Cell n="28" l="Frete / Flete" cs={2} vs={{ fontFamily: mono }}>{m2(d.frete)}</Cell>
                    <Cell n="29" l="Seguro em US$" cs={2} vs={{ fontFamily: mono }}>{m2(d.seguro)}</Cell>
                    <Cell n="35" l="Consignatário / Consignatario" cs={6}>{d.consignatario}{d.destino_dest ? `\n${d.destino_dest}` : ''}</Cell>
                  </tr>
                  {/* Banda G — col 36 abrange G+H via rowSpan */}
                  <tr>
                    <Cell n="30" l="Tipo de volumes / Tipo de bultos" cs={2} vs={{ fontSize: fz(11) }}>{d.tipo_volumes}</Cell>
                    <Cell n="31" l="Quantidade de vol. / Cantidad de bultos" cs={2} vs={{ fontFamily: mono }}>{d.qtd_volumes ?? ''}</Cell>
                    <Cell n="32" l="Peso bruto (Kg)" cs={2} vs={{ fontFamily: mono }}>{q4(d.peso_bruto)}</Cell>
                    {/* Campo 36 tem DOIS blocos, separados por um traço, como no MIC do Delphi:
                        em cima o MOTORISTA (rótulo + nome + documento), embaixo os DOCUMENTOS
                        (NF-es, DU-E e fatura comercial). O dono pediu a linha em 06/08/2026. */}
                    <Cell n="36" l="Documentos anexos / Documentos anexos" cs={6} rs={2} h={64} vs={{ fontSize: fz(10.5) }} tds={{ verticalAlign: 'top' }}>
                      {(() => {
                        const bloco1 = [
                          // No enlastre o rótulo marca que é viagem de retorno; o nome vem UMA vez.
                          mo.nome ? (d.enlastre_rotulo || 'MOTORISTA') : '',
                          mo.nome || '',
                          // Formato do MIC do Delphi: "RG 2.335.230  CPF:" — os dois rótulos
                          // sempre presentes. Motorista paraguaio tem Cédula de Identidad e nem
                          // RG nem CPF, então a cédula ocupa o campo RG e o CPF fica vazio, que é
                          // exatamente o que a aduana espera ver (06/08/2026).
                          (mo.rg || mo.cpf)
                            ? `RG ${mo.rg || ''}   CPF: ${mo.cpf || ''}`.replace(/\s+$/, '')
                            : (mo.documento || ''),
                        ].filter(Boolean).join('\n');
                        const bloco2 = [
                          d.doc_anexos || '',
                          // A DU-E vem da RELAÇÃO (processos vinculados às NF-es deste MIC).
                          // Antes imprimia `registro_exportacao`, que é OUTRO documento — o RE do
                          // regime antigo. O MIC do Delphi traz a DU-E real aqui ("DUE: 26BR..."),
                          // comparação feita pelo dono em 06/08/2026. RE fica como fallback
                          // (é o campo digitado à mão enquanto a DU-E não vem do Siscomex).
                          d.due ? `DUE: ${d.due}` : (d.registro_exportacao ? `DUE: ${d.registro_exportacao}` : ''),
                          d.fatura_comercial ? `FAT. COM: ${d.fatura_comercial}` : '',
                        ].filter(Boolean).join('\n');
                        if (!bloco1) return bloco2;
                        if (!bloco2) return bloco1;
                        return (
                          <>
                            <div>{bloco1}</div>
                            <div style={{ borderTop: '1px solid #000', margin: '3px 0' }} />
                            <div>{bloco2}</div>
                          </>
                        );
                      })()}
                    </Cell>
                  </tr>
                  {/* Banda H */}
                  <tr>
                    {/* A régua de asteriscos anula o campo no MIC com carga. No enlastre o
                        modelo do Delphi deixa o campo 37 em branco — não há o que lacrar. */}
                    <Cell n="37" l="Número de lacres / Numero de los precintos" cs={6}>{d.lacres || (d.enlastre ? '' : '*************************************')}</Cell>
                  </tr>
                  {/* Banda I */}
                  <tr>
                    {/* 14/09/2026 — MIC BR630004061 (Colorado): `marcas_descricao` pode ser um
                        texto longo (ex.: lista de várias NF-es, "999 VOLUMES/... CONFORME
                        DESCRITO NAS NFS: 17451 a 17457"). O `overflow:hidden` do `td` base só
                        funciona com altura FIXA, mas dentro da tabela o `height` da linha é
                        tratado como MÍNIMO pelo navegador (ver comentário grande em `imprimir()`)
                        — a célula cresce livremente com o texto e empurra o rodapé (campo 39,
                        assinatura) para uma 2ª página, que sai só com aquele resto.
                        Fonte dinâmica (`fontMarcas`) reduz o tamanho para caber SEM cortar na
                        maioria dos casos. Rede de segurança abaixo (maxHeight+overflow:hidden no
                        <div> de valor, não no td — este cresce livremente como sempre, aquele
                        não): garante que, mesmo se a estimativa por comprimento de caractere
                        errar, o pior caso é cortar as últimas palavras — nunca perder a página
                        inteira do rodapé/assinatura de novo. */}
                    <Cell n="38" l="Marcas e números dos volumes, descrição das mercadorias / Marcas y numeros de los bultos, descripción de las mercancias" cs={12} h={56} vs={{ fontSize: fz(fontMarcas(d.marcas_descricao)), maxHeight: 40, overflow: 'hidden', display: 'block' }}>{d.marcas_descricao}</Cell>
                  </tr>
                  {/* Banda J — rodapé */}
                  <tr>
                    {/* 🔴 07/08/2026 — o bloco da assinatura (campo 39) tinha ALTURA FIXA de 78px
                        dentro de uma célula que, na impressão, cresce (a regra `tr{height:58px}`
                        estica a linha para a folha fechar). Resultado: data e nome ficavam
                        ancorados a 78px do topo e sobrava faixa morta EMBAIXO deles — na tela
                        parecia certo, no papel não. O João pede o contrário: data e nome quase
                        encostados na linha de baixo, para sobrar espaço ACIMA e caber a
                        assinatura à mão. Agora a célula é uma coluna flex e o bloco estica com
                        ela, então `bottom` gruda no fundo de verdade. */}
                    <td style={{ ...td, padding: 0, height: '100%' }} colSpan={6}>
                      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                        <div style={{ padding: '4px 5px', fontSize: fz(6.5), color: '#333', lineHeight: 1.25, borderBottom: '1px solid #000', flex: 'none' }}>{declText}</div>
                        <div style={{ padding: '3px 5px', flex: 1, minHeight: 78, position: 'relative' }}>
                          <span style={labS}><b style={{ fontSize: fz(9) }}>39</b> Assinatura e carimbo do transportador / Firma y sello del porteador</span>
                          {/* Data à esquerda + nome centralizado, como no MIC do Delphi. O rótulo
                              "Data / Fecha" fica na última linha, colado na borda. */}
                          <div style={{ position: 'absolute', left: 5, bottom: 11, fontSize: fz(9), fontWeight: 700 }}>{d.data_emissao_mic || d.data_emissao || ''}</div>
                          <div style={{ position: 'absolute', left: 5, bottom: 2, fontSize: fz(6.5), color: '#333' }}>Data / Fecha</div>
                          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 11, textAlign: 'center', fontSize: fz(9), fontWeight: 700 }}>{d.transportador.nome}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ ...td, padding: 0 }} colSpan={6}>
                      {/* Altura casada com o bloco da declaração à esquerda: as duas metades da
                          banda J dividem na MESMA altura, senão as divisórias não se encontram
                          no meio da folha (o desalinhamento notado na impressão de 06/08/2026).
                          `declText` é fixo, então a altura é previsível. */}
                      <div style={{ padding: '3px 5px', height: 52, borderBottom: '1px solid #000' }}>
                        <span style={labS}><b style={{ fontSize: fz(9) }}>40</b> N. DTA rota e prazo de transporte / N. DTA ruta y plazo de transporte</span>
                      </div>
                      <div style={{ padding: '3px 5px', height: 78 }}>
                        <span style={labS}><b style={{ fontSize: fz(9) }}>41</b> Assinatura e carimbo da Alfândega de partida / Firma y sello de la Aduana de partida</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* ─────────────── PÁGINA 2 — certificação aduaneira padrão (fixa) ───────────────
                Três blocos, como no modelo do Delphi (`Enlastre.pdf`, verso):

                  País de partida  → [ Observações              | Certifico + assinatura ]
                  País de Trânsito → [ Rota e prazo             | Observações           ]
                                     [ Certifico + assinatura   | Certifico + assinatura ]
                  País de Trânsito → (idêntico ao anterior)

                A certificação REPETIDA lado a lado nos blocos de trânsito não é engano do
                formulário: cada país de trânsito é carimbado duas vezes — na entrada e na
                saída —, e por isso precisa de dois quadros de assinatura (dono, 06/08/2026).
                Vale igual para o MIC com carga e para os dois enlastres: é a mesma folha. */}
            <div className="mic-sheet mic-verso" style={{ ...sheetBase, padding: 24, fontSize: fz(9) }}>
              {(() => {
                const H_TOPO = 140, H_CERT = 120;
                const cel = (h: number) => ({ ...td, height: h });
                // Quadro que a alfândega carimba: texto fixo + linha de assinatura + data.
                const quadroCert = (h: number) => (
                  <td style={{ ...cel(h), fontSize: fz(7), color: '#333', lineHeight: 1.35 }}>
                    {certText}
                    <div style={{ marginTop: 14 }}>Assinatura e carimbo da Alfândega de saída / Firma y sello de la Aduana de Salida</div>
                    <div style={{ marginTop: 26 }}>Data / Fecha</div>
                  </td>
                );
                // Quadro em branco (só rótulo em cima e "Data / Fecha" no rodapé, se pedido).
                const quadroLivre = (rotulo: string, h: number, comData: boolean) => (
                  <td style={cel(h)}>
                    <div style={{ fontSize: fz(8.5), color: '#333' }}>{rotulo}</div>
                    {comData && <div style={{ marginTop: h - 42, fontSize: fz(7), color: '#333' }}>Data / Fecha</div>}
                  </td>
                );
                const bloco = (key: string, titulo: string, linhas: React.ReactNode, primeiro: boolean) => (
                  <div key={key} style={{ marginTop: primeiro ? 0 : 16 }}>
                    <div style={{ fontSize: fz(9), marginBottom: 6, fontWeight: 700 }}>{titulo}</div>
                    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                      <colgroup><col style={{ width: '50%' }} /><col style={{ width: '50%' }} /></colgroup>
                      <tbody>{linhas}</tbody>
                    </table>
                  </div>
                );
                return (
                  <>
                    {bloco('partida', 'País de partida / Pais de partida', (
                      <tr>{quadroLivre('Observações / Observaciones', H_TOPO, true)}{quadroCert(H_TOPO)}</tr>
                    ), true)}
                    {[0, 1].map((i) => bloco(`transito${i}`, 'País de Trânsito / Pais de Trânsito', (
                      <>
                        <tr>
                          {quadroLivre('Rota e prazo de transporte / Ruta y prazo de transporte', H_TOPO, true)}
                          {quadroLivre('Observações / Observaciones', H_TOPO, false)}
                        </tr>
                        <tr>{quadroCert(H_CERT)}{quadroCert(H_CERT)}</tr>
                      </>
                    ), false))}
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
