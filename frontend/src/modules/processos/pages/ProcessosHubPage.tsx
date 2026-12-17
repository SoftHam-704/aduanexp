import { nomeProprio } from '@/shared/utils/nome';
import { Fragment, useEffect, useRef, useState } from 'react';
import { SelectBusca } from '@/shared/components/SelectBusca';
import { api } from '@/shared/lib/api';
import { DanfeModal } from '../components/DanfeModal';
import { DocsProcessoModal, type TipoDocProcesso } from '../components/DocsProcessoModal';
import { DataGrid } from '@/shared/components/DataGrid';
import { Fios } from '@/shared/components/IdentidadeFundo';
import { FotoHero } from '@/shared/components/FotoHero';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import { pegarProcessoPedido } from '../processoPedido';
import { Placa } from '@/shared/components/Placa';
import { DICA_PRAZO, etapas, etapasDaLinha, exportadoDaLinha, Ic, prazo as calcPrazo, resumoMemorando, situacao, situacaoDaLinha, Trilha } from '../andamento';

// Identidade nova do AduanExp (25/11/2026 — mesma da DU-E): a página é renderizada dentro de `.id-raiz`
// (shared/styles/identidade.css). Cor é SINAL — teal = ok, âmbar = atenção, vermelho = risco; o mostarda da
// marca saiu das telas (fica só no logo). Documentos de IMPRESSÃO (carta, memorando, NCM, espelho) continuam
// em papel claro, com as cores e tamanhos de papel — a identidade escura vale para a TELA.
const mono = 'var(--id-f-tecnica)';
const titulo = 'var(--id-f-titulo)';
const G = {
  hero: 'var(--id-petroleo)', card: 'var(--ae-panel)', panelSolid: 'var(--id-cartao)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-muted)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg)', accent: 'var(--id-ok)', accentBright: 'var(--id-ok)',
  accentSoft: 'var(--ae-accent-soft)', accentEdge: 'var(--ae-accent-edge)',
  mustard: 'var(--id-aviso)', green: 'var(--id-ok)', red: 'var(--id-risco)', cyan: 'var(--id-nevoa)', hairline: 'var(--ae-hairline)',
};
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>', chevR: '<path d="m9 18 6-6-6-6"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', circle: '<circle cx="12" cy="12" r="9"/>', trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v5h-5"/>',
  ship: '<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/>',
  route: '<circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M6 16V8a4 4 0 0 1 4-4h4M18 8v8a4 4 0 0 1-4 4h-4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
  truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.3a1 1 0 0 0-.3-.7l-3.7-3.7a1 1 0 0 0-.7-.3H14v8h3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const fmtPeso = (kg: number) => kg >= 1000 ? `${(kg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t` : `${Number(kg || 0).toLocaleString('pt-BR')} kg`;
// UAT 2026-08-01: fornecedores com nomes quase idênticos (filiais, razões sociais parecidas)
// levaram o operador a escolher o CNPJ errado no memorando — o rótulo do <option> passa a
// mostrar nome + CNPJ. Só formata quando vier em dígitos puros (14); já formatado, passa direto.
const fmtCnpj = (v?: string | null) => { const d = String(v || '').replace(/\D/g, ''); if (d.length !== 14) return v || ''; return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`; };

const inp: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 10, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: G.subtle, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em' };
// ── Formulário do modal de dados do processo (26/11/2026) — mais legível ─────────────────────────────
// Rótulo em frase (não VERSALETE de 12px), 13px, cor `texto-2`; campo de 40px, 14px, um degrau acima do
// cartão (token `--id-campo`) com borda de contraste. Só o ProcessoEditModal usa (sombreia `lbl`/`inp`).
const rotForm: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--id-texto-2)' };
const campoForm: React.CSSProperties = { display: 'block', width: '100%', marginTop: 6, height: 40, padding: '0 12px', border: '1px solid var(--id-campo-borda)', borderRadius: 10, fontSize: 14, background: 'var(--id-campo)', color: 'var(--id-forte)', outline: 'none', boxSizing: 'border-box' };
/** Grupo de campos com título — escopo de módulo (nunca dentro do render). */
function Secao({ n, t, children }: { n?: string; t: string; children: React.ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        {n && <span style={{ font: '300 22px/1 var(--id-f-titulo)', color: 'var(--id-nevoa)', letterSpacing: '-.01em' }}>{n}</span>}
        <span style={{ font: '700 12.5px var(--id-f-texto)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--id-texto-2)' }}>{t}</span>
        <span style={{ flex: 1, height: 1, background: 'var(--id-borda)', alignSelf: 'center' }} />
      </div>
      {children}
    </section>
  );
}
// Botões em pílula. Ação principal = branco; transmitir à SEFAZ (ato fiscal) = teal de marca.
const btnSec: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 15px', border: '1px solid var(--id-contorno)', borderRadius: 999, fontSize: 13, fontWeight: 600, color: G.text, cursor: 'pointer', background: 'transparent', whiteSpace: 'nowrap' };

/** Abre o DANFE do processo em nova aba. Escopo de módulo (nunca dentro do render — ver
 *  [[feedback_componente_no_render]]). Resolve a nota pelo PROCESSO, então serve tanto logo
 *  após emitir quanto ao reabrir o processo depois. */
async function abrirDanfeProcesso(processoId: string): Promise<void> {
  try {
    const r = await api.get(`/processos/${processoId}/danfe`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data); window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e: any) {
    // com responseType blob a mensagem de erro também vem como blob — extrai antes de exibir
    let msg = 'DANFE indisponível para este processo.';
    try { const t = await e?.response?.data?.text?.(); if (t) msg = JSON.parse(t).message || msg; } catch { /* */ }
    alert(msg);
  }
}
const btnPri: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', border: '1px solid #fff', borderRadius: 999, fontSize: 13, color: 'var(--id-tinta)', cursor: 'pointer', fontWeight: 600, background: '#fff', whiteSpace: 'nowrap' };
const btnMarca: React.CSSProperties = { ...btnPri, background: 'var(--id-teal-marca)', borderColor: 'var(--id-teal-marca)', color: '#fff' };
type Opt = { value?: any; id?: any; codigo?: string; label?: string; nome?: string; descricao?: string; cnpj?: string };

function Modal({ title, onClose, children, width = 460, chips, selo }: { title: string; onClose: () => void; children: React.ReactNode; width?: number; chips?: React.ReactNode; selo?: React.ReactNode }) {
  // "Processo Nº 17696 · dados e emissão" → título "Processo Nº 17696" + sobretítulo "dados e emissão".
  const [tit, ...resto] = title.split(' · ');
  const sobre = resto.join(' · ');
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div role="dialog" aria-modal="true" aria-label={title} style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 20, padding: '0 26px 24px', width, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)', overflow: 'hidden' }}>
        {/* Faixa da identidade nova: petróleo→abismo, fios, grade de pontos e "+" (estáticos), sangrando até as bordas do modal */}
        <div className="id-hero" style={{ margin: '0 -26px 20px', padding: '20px 26px 18px' }}>
          <Fios /><div className="id-meiatinta" />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              {sobre && <div className="id-sobretitulo" style={{ letterSpacing: '.2em' }}>{sobre}</div>}
              <h3 style={{ margin: sobre ? '6px 0 0' : 0, fontSize: 28, fontWeight: 700, color: '#fff', fontFamily: titulo, letterSpacing: '-.015em', lineHeight: 1.1 }}>{tit}</h3>
              <span className="id-traco" style={{ margin: '10px 0 0' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
              {selo}
              <button data-atalho="fechar" className="id-icone" onClick={onClose} aria-label="Fechar" style={{ color: '#fff', padding: 8 }}><Ico d={I.x} size={20} /></button>
            </div>
          </div>
          {chips && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>{chips}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}

function MemorandoModal({ editing, fornecedores, funcionarios, proximoNumero, onClose, onSaved }: { editing: any | null; fornecedores: Opt[]; funcionarios: any[]; proximoNumero: number; onClose: () => void; onSaved: (m: any) => void }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    fornecedor_id: editing?.fornecedor_id || '',
    funcionario_id: editing?.funcionario_id || '',
    data: editing?.data ? String(editing.data).slice(0, 10) : hoje,
    ano: editing?.ano || new Date().getFullYear(),
    // Sugestão vinda do backend = último do ANO + 1. Quando o ano ainda não tem memorando, o
    // backend devolve `null` e o campo NASCE VAZIO — é o usuário quem informa a sequência dele.
    numero: editing ? String(editing.numero).padStart(3, '0')
      : (proximoNumero ? String(proximoNumero).padStart(3, '0') : ''),
  });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  // UAT 2026-08-01: saldo de estoque por fornecedor — anota as options e avisa quando o
  // fornecedor escolhido não tem nota de entrada com saldo (memorando nasceria vazio).
  // Só avisa; nunca bloqueia — criar o memorando antes de importar as notas é fluxo legítimo.
  const [saldoForn, setSaldoForn] = useState<Record<string, { itens: number; qtd_disponivel: number }>>({});
  useEffect(() => {
    api.get('/processos/fornecedores-saldo').then((r) => {
      const map: Record<string, { itens: number; qtd_disponivel: number }> = {};
      for (const row of (r.data.data || [])) map[row.fornecedor_id] = { itens: row.itens, qtd_disponivel: row.qtd_disponivel };
      setSaldoForn(map);
    }).catch(() => {});
  }, []);
  const saldoSel = f.fornecedor_id ? saldoForn[f.fornecedor_id] : undefined;
  const semEstoque = !!f.fornecedor_id && !saldoSel;
  // ao trocar a data, sincroniza o ano (igual ao legado)
  const onData = (data: string) => setF((o) => ({ ...o, data, ano: data ? Number(data.slice(0, 4)) : o.ano }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.fornecedor_id) { setErr('Selecione a indústria (fornecedor).'); return; }
    // Na criação o número é obrigatório: é o usuário quem abre a sequência. Na edição o campo
    // fica travado (mudar o nº de um memorando com processos vinculados é outra conversa).
    if (!editing) {
      const n = Number(String(f.numero || '').replace(/\D/g, ''));
      if (!n || n < 1 || n > 999) { setErr('Informe o número do memorando (1 a 999) — máscara 999/9999.'); return; }
    }
    setSv(true); setErr('');
    try {
      const { data } = editing
        ? await api.put(`/processos/memorandos/${editing.id}`, f)
        : await api.post('/processos/memorandos', f);
      onSaved(data.data);
    } catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title={editing ? `Editar Memorando ${editing.referencia}` : 'Novo Memorando'} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr', gap: 12 }}>
          {/* Número do memorando — máscara 999/9999 (07/08/2026). Era um campo TRAVADO com o
              número imposto pelo sistema. Agora o usuário digita a sequência dele e o sistema só
              continua a partir dela. O ano fica colado à direita, não editável aqui (vem do campo
              Ano ao lado), que é o que dá o formato fixo sem obrigar a digitar a barra. */}
          <label style={lbl}>Nº do memorando
            <div style={{ ...inp, display: 'flex', alignItems: 'center', gap: 0, padding: 0, overflow: 'hidden' }}>
              <input
                value={f.numero ?? ''} inputMode="numeric" placeholder="000" maxLength={3} disabled={!!editing}
                onChange={(e) => setF({ ...f, numero: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                onBlur={(e) => { const v = e.target.value.replace(/\D/g, ''); setF((o: any) => ({ ...o, numero: v ? String(Number(v)).padStart(3, '0') : '' })); }}
                style={{ width: '3.6em', border: 'none', outline: 'none', background: 'transparent', color: G.accentBright, fontFamily: mono, fontWeight: 700, fontSize: 13, padding: '8px 0 8px 10px', textAlign: 'right' }} />
              <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 13, color: G.subtle, paddingRight: 10 }}>/{f.ano}</span>
            </div>
          </label>
          <label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => onData(e.target.value)} style={inp} /></label>
          <label style={lbl}>Ano<input type="number" value={f.ano} onChange={(e) => setF({ ...f, ano: Number(e.target.value) })} style={{ ...inp, fontFamily: mono }} /></label>
        </div>
        <label style={lbl}>Funcionário<select value={f.funcionario_id} onChange={(e) => setF({ ...f, funcionario_id: e.target.value })} style={inp}><option value="">—</option>{funcionarios.map((o) => <option key={o.id} value={o.id}>{`${o.nome} ${o.sobrenome || ''}`.trim()}</option>)}</select></label>
        {/* Busca em vez de <select> (31/08/2026): a Cosmos tem 167 fornecedores. A situação de
            estoque vai no DETALHE, que também é pesquisável — o operador costuma ter o CNPJ na
            mão, não a razão social exata. Escolher pelo que está perto do cursor numa lista
            longa é como se erra o CNPJ do memorando. */}
        <label style={lbl}>Indústria / Fornecedor (BR)
          <SelectBusca
            opcoes={fornecedores.map((o: any) => {
              const s = saldoForn[o.id];
              const estoque = s ? `${s.itens} ${s.itens === 1 ? 'item' : 'itens'} em estoque` : 'sem estoque';
              // 19/10/2026 — o CNPJ ia concatenado no rótulo (fornecedorLabel), mas nomes
              // longos (ex.: "SAINT-GOBAIN DO BRASIL PRODUTOS INDUSTRIAIS...") truncam a linha
              // ANTES do CNPJ aparecer — e há vários fornecedores com nome quase idêntico e
              // CNPJ diferente (filiais), justamente o caso que o CNPJ deveria desambiguar.
              // Agora o CNPJ vai na 2ª linha (detalhe), que não trunca, sempre visível.
              return {
                valor: o.id,
                rotulo: o.nome || '',
                detalhe: o.cnpj ? `${fmtCnpj(o.cnpj)} · ${estoque}` : estoque,
              };
            })}
            valor={f.fornecedor_id}
            aoEscolher={(v) => setF({ ...f, fornecedor_id: v })}
            placeholder="buscar por nome ou CNPJ…"
            obrigatorio
            estilo={inp}
          />
        </label>
        {semEstoque && <div style={{ background: 'rgba(245,158,10,.12)', color: G.mustard, padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>⚠️ Este fornecedor não tem notas de entrada com saldo. O processo deste memorando nascerá com estoque vazio — confira o CNPJ.</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button data-atalho="salvar" type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : editing ? 'Salvar' : 'Criar memorando'}</button></div>
      </form>
    </Modal>
  );
}

// Aduanas que o CORREDOR sugere (14/12/2026, 1ª exportação para a Bolívia): a alfândega de origem da
// empresa só vale no corredor "da casa". Nos demais, despacho e saída são o local do corredor — senão a
// NF-e de Corumbá saía com "Ponta Porã". Só troca o que está vazio ou foi preenchido automaticamente.
const localDoCorredor = (c: any): string => String(c?.aduana_saida || '').replace(/\s*\(.*\)\s*$/, '');
const semAcento = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
function aduanasDoCorredor(o: any, novo: any, anterior: any, origem: string) {
  const local = localDoCorredor(novo);
  if (!local) return {};
  const daCasa = !!origem && semAcento(origem).startsWith(semAcento(local));
  const automatico = (v: string) => !v || v === origem || (!!anterior && (v === anterior.aduana_saida || v === localDoCorredor(anterior)));
  return {
    aduana_despacho: automatico(o.aduana_despacho) ? (daCasa ? origem : local) : o.aduana_despacho,
    aduana_saida: automatico(o.aduana_saida) && !(daCasa && o.aduana_saida === origem) ? local : o.aduana_saida,
  };
}

function NovoProcessoModal({ memo, clientes, corredores, incoterms, onClose, onSaved }: { memo: any; clientes: Opt[]; corredores: any[]; incoterms: Opt[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({ cliente_id: '', corredor_codigo: '', modal: '', regime: 'DEFINITIVA', tipo_exportacao: '', incoterm_id: '', data: new Date().toISOString().slice(0, 10), aduana_despacho: '', aduana_saida: '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  // Correção UAT 2026-08-01/#3: mesma auto-preenchida do ProcessoEditModal, aplicada já na
  // criação (campos não aparecem neste form enxuto, mas vão preenchidos pro backend — só quando
  // ainda vazios; nunca sobrescreve).
  const [alfandegaOrigem, setAlfandegaOrigem] = useState('');
  useEffect(() => { api.get('/config/emitente').then((r) => setAlfandegaOrigem(r.data.data?.emitente?.alfandega_origem || '')).catch(() => {}); }, []);
  useEffect(() => {
    if (alfandegaOrigem) setF((o: any) => (o.aduana_despacho ? o : { ...o, aduana_despacho: alfandegaOrigem }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alfandegaOrigem]);
  // UAT com o João (05/08/2026): o 2º processo do mesmo memorando repetia funcionário, importador,
  // logística e transporte do anterior — no Delphi isso era amarrado ao memorando. Traz como
  // SUGESTÃO: só preenche campo ainda vazio, nunca sobrescreve o que o operador já digitou.
  const [herdou, setHerdou] = useState(false);
  useEffect(() => {
    if (!memo?.id) return;
    api.get(`/processos/memorandos/${memo.id}/defaults`).then((r) => {
      const d = r.data.data || {};
      if (!d.herdado) return;
      setF((o: any) => {
        const novo = { ...o };
        for (const k of ['cliente_id', 'corredor_codigo', 'modal', 'regime', 'tipo_exportacao',
                         'incoterm_id', 'moeda_id', 'pais_destino_id', 'aduana_despacho', 'aduana_saida',
                         'transportadora_id', 'veiculo_id', 'modalidade_frete', 'vendedor_id']) {
          if (!novo[k] && d[k]) novo[k] = d[k];
        }
        return novo;
      });
      setHerdou(true);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memo?.id]);
  const onCorredor = (codigo: string) => {
    const c = corredores.find((x) => x.value === codigo);
    setF((o: any) => ({
      ...o,
      corredor_codigo: codigo,
      modal: c?.modal_padrao || o.modal,
      ...aduanasDoCorredor(o, c, corredores.find((x) => x.value === o.corredor_codigo), alfandegaOrigem),
    }));
  };
  async function submit(e: React.FormEvent) { e.preventDefault(); if (!f.cliente_id) { setErr('Selecione o cliente (importador).'); return; } setSv(true); setErr(''); try { await api.post('/processos', { ...f, memorando_id: memo.id, incoterm_id: f.incoterm_id || null }); onSaved(); } catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); } }
  return (
    <Modal title={`Novo Processo · Memo ${memo.referencia}`} onClose={onClose} width={560}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        {herdou && (
          <div style={{ background: G.accentSoft, border: `1px solid ${G.accentEdge}`, color: G.accentBright, padding: '7px 11px', borderRadius: 8, fontSize: 12 }}>
            Campos trazidos do processo anterior deste memorando — confira e altere o que precisar.
          </div>
        )}
        <label style={lbl}>Cliente (importador)<select value={f.cliente_id} onChange={(e) => setF({ ...f, cliente_id: e.target.value })} style={inp} required><option value="">—</option>{clientes.map((o: any) => <option key={o.id} value={o.id}>{o.razao_social || o.nome}</option>)}</select></label>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
          <label style={lbl}>Corredor logístico<select value={f.corredor_codigo} onChange={(e) => onCorredor(e.target.value)} style={inp}><option value="">—</option>{corredores.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
          <label style={lbl}>Modal<select value={f.modal} onChange={(e) => setF({ ...f, modal: e.target.value })} style={inp}><option value="">—</option><option value="RODOVIARIO">Rodoviário</option><option value="FLUVIAL">Fluvial</option><option value="MULTIMODAL">Multimodal</option></select></label>
        </div>
        <label style={lbl}>Tipo de exportação<select value={f.tipo_exportacao || ''} onChange={(e) => setF({ ...f, tipo_exportacao: e.target.value })} style={inp}><option value="">Padrão da empresa</option><option value="INDIRETA">Indireta — CFOP 7501 (fim específico, NF-e do fabricante)</option><option value="DIRETA">Direta — CFOP 7102 (mercadoria adquirida de terceiros)</option></select></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          <label style={lbl}>Regime<select value={f.regime} onChange={(e) => setF({ ...f, regime: e.target.value })} style={inp}><option value="DEFINITIVA">Definitiva</option><option value="FICTA">Ficta</option><option value="DRAWBACK">Drawback</option><option value="TRANSITO">Trânsito</option></select></label>
          <label style={lbl}>Incoterm<select value={f.incoterm_id} onChange={(e) => setF({ ...f, incoterm_id: e.target.value })} style={inp}><option value="">—</option>{incoterms.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
          <label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} style={inp} /></label>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button data-atalho="salvar" type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Criar processo'}</button></div>
      </form>
    </Modal>
  );
}

function fileToDataUrl(file: File): Promise<{ dados: string; nome: string }> {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve({ dados: String(r.result), nome: file.name }); r.onerror = reject; r.readAsDataURL(file); });
}

function MarcarDocModal({ processoId, doc, onClose, onSaved }: { processoId: string; doc: any; onClose: () => void; onSaved: () => void }) {
  const st = doc.status || {};
  const [numero, setNumero] = useState(st.numero || '');
  const [observacao, setObservacao] = useState(st.observacao || '');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setSv(true); setErr('');
    try {
      const body: any = { tipo_documento_codigo: doc.codigo, numero, observacao };
      if (file) body.arquivo = await fileToDataUrl(file);
      await api.post(`/processos/${processoId}/documentos`, body);
      onSaved();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title={`${st.feito ? 'Editar' : 'Marcar pronto'} · ${doc.sigla}`} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
        {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <div style={{ fontSize: 12, color: G.subtle, lineHeight: 1.5 }}>{DOC_PARA_QUE[doc.codigo] || doc.nome}</div>
        <label style={lbl}>Nº do documento<input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="ex.: nº do Certificado de Origem" style={inp} /></label>
        <label style={lbl}>Observação<input value={observacao} onChange={(e) => setObservacao(e.target.value)} style={inp} /></label>
        <label style={lbl}>Anexo (PDF/imagem){st.tem_arquivo && !file && <span style={{ color: G.green, fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}> · já anexado: {st.arquivo_nome}</span>}
          <input type="file" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ ...inp, padding: 7 }} /></label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}><button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button><button data-atalho="salvar" type="submit" disabled={sv} style={btnPri}>{sv ? 'Salvando…' : 'Confirmar'}</button></div>
      </form>
    </Modal>
  );
}

function VincularEstoqueModal({ processoId, onClose, onSaved }: { processoId: string; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [todos, setTodos] = useState(false);
  const [sel, setSel] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [sv, setSv] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    setLoading(true);
    api.get(`/processos/${processoId}/estoque-disponivel`, { params: { todos: todos ? 1 : 0 } })
      .then((r) => setRows(r.data.data || [])).catch(() => setRows([])).finally(() => setLoading(false));
  }, [todos, processoId]);
  const toggle = (r: any) => setSel((s) => { const n = { ...s }; const k = r.nota_entrada_item_id; if (n[k] != null) delete n[k]; else n[k] = Number(r.qtd_em_estoque); return n; });
  const setQtd = (r: any, v: string) => setSel((s) => ({ ...s, [r.nota_entrada_item_id]: Math.max(0, Math.min(Number(v) || 0, Number(r.qtd_em_estoque))) }));
  const selKeys = Object.keys(sel); const todosMarcados = rows.length > 0 && rows.every((r) => sel[r.nota_entrada_item_id] != null); const marcarTodos = () => setSel((s) => { const n = { ...s }; if (todosMarcados) rows.forEach((r) => delete n[r.nota_entrada_item_id]); else rows.forEach((r) => { if (n[r.nota_entrada_item_id] == null) n[r.nota_entrada_item_id] = Number(r.qtd_em_estoque); }); return n; });
  const totalSel = rows.filter((r) => sel[r.nota_entrada_item_id] != null).reduce((a, r) => a + (sel[r.nota_entrada_item_id] || 0) * Number(r.valor_venda_unitario || 0), 0);
  async function submit() {
    const itens = Object.entries(sel).filter(([, q]) => Number(q) > 0).map(([nota_entrada_item_id, quantidade]) => ({ nota_entrada_item_id, quantidade }));
    if (!itens.length) { setErr('Selecione itens e quantidades.'); return; }
    setSv(true); setErr('');
    try { await api.post(`/processos/${processoId}/itens/vincular`, { itens }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  return (
    <Modal title="Vincular itens do estoque" onClose={onClose} width={780}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 12, color: G.subtle }}>Selecione as notas de entrada (compras) e a quantidade a exportar. O valor já é o de <b style={{ color: G.muted }}>venda</b> (custo + margem).</span>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}><button onClick={marcarTodos} disabled={!rows.length} style={{ ...btnSec, padding: '5px 10px', fontSize: 12, opacity: rows.length ? 1 : .5 }}>{todosMarcados ? 'Limpar seleção' : `Selecionar todos (${rows.length})`}</button><button onClick={() => setTodos((v) => !v)} style={{ ...btnSec, padding: '5px 10px', fontSize: 12 }}>{todos ? 'Só deste fornecedor' : 'Todo o estoque'}</button></div>
        </div>
        <div style={{ border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '26px 1fr 92px 110px 96px', gap: 8, padding: '8px 12px', borderBottom: `1px solid ${G.border}`, fontSize: 12, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle }}>
            <span onClick={marcarTodos} title={todosMarcados ? 'Limpar seleção' : 'Selecionar todos'} style={{ cursor: 'pointer', width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', border: `1.5px solid ${todosMarcados ? G.accent : G.border}`, background: todosMarcados ? G.green : 'transparent' }}>{todosMarcados ? <Ico d={I.check} size={12} color="#04231b" /> : null}</span><span>Produto · nota · fornecedor</span><span style={{ textAlign: 'right' }}>Saldo</span><span style={{ textAlign: 'right' }}>R$ venda/un</span><span style={{ textAlign: 'right' }}>Qtd export</span>
          </div>
          <div style={{ maxHeight: '46vh', overflowY: 'auto' }}>
            {loading && <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Carregando estoque…</div>}
            {!loading && rows.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Sem saldo disponível {todos ? '' : 'deste fornecedor'}. Importe uma compra (XML) ou veja "Todo o estoque".</div>}
            {!loading && rows.map((r) => {
              const on = sel[r.nota_entrada_item_id] != null;
              return (
                <div key={r.nota_entrada_item_id} onClick={() => toggle(r)} style={{ display: 'grid', gridTemplateColumns: '26px 1fr 92px 110px 96px', gap: 8, alignItems: 'center', padding: '9px 12px', borderBottom: `1px solid ${G.hairline}`, cursor: 'pointer', background: on ? G.accentSoft : 'transparent' }}>
                  <span style={{ width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', border: `1.5px solid ${on ? G.accent : G.border}`, background: on ? G.green : 'transparent' }}>{on ? <Ico d={I.check} size={12} color="#04231b" /> : ''}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, color: G.text, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.descricao || '—'}</div>
                    <div style={{ fontSize: 12, color: G.subtle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>NF {r.nota_numero} · {r.fornecedor_nome || '—'}{r.ncm ? ` · NCM ${r.ncm}` : ''}</div>
                  </div>
                  <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12 }}>{Number(r.qtd_em_estoque).toLocaleString('pt-BR')} {r.unidade || ''}</span>
                  <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: G.muted }}>{fmtBRL(r.valor_venda_unitario)}</span>
                  <span style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    {on ? <input type="number" value={sel[r.nota_entrada_item_id]} min={0} max={Number(r.qtd_em_estoque)} step="any" onChange={(e) => setQtd(r, e.target.value)} style={{ ...inp, marginTop: 0, padding: '5px 7px', textAlign: 'right', fontFamily: mono }} /> : <span style={{ color: G.subtle, fontSize: 12 }}>—</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 12, color: G.subtle }}>{selKeys.length} item(ns) · total venda <b style={{ color: G.green }}>{fmtBRL(totalSel)}</b></span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button>
            <button type="button" onClick={submit} disabled={sv || !selKeys.length} style={{ ...btnPri, opacity: selKeys.length ? 1 : .5 }}>{sv ? 'Vinculando…' : 'Vincular ao processo'}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ProcessoEditModal({ proc, onClose, onSaved }: { proc: any; onClose: () => void; onSaved: () => void }) {
  const lbl = rotForm; const inp = campoForm;   // formulário legível — vale só dentro deste modal
  const [tab, setTab] = useState<'cab' | 'transp' | 'due' | 'vol' | 'obs'>('cab');
  const [clientes, setClientes] = useState<any[]>([]); const [corredores, setCorredores] = useState<any[]>([]); const [incoterms, setIncoterms] = useState<any[]>([]);
  const [transportadoras, setTransportadoras] = useState<any[]>([]); const [veiculos, setVeiculos] = useState<any[]>([]); const [paises, setPaises] = useState<any[]>([]);
  const [alfandegaOrigem, setAlfandegaOrigem] = useState('');
  useEffect(() => {
    api.get('/cadastros/clientes').then((r) => setClientes(r.data.data || [])).catch(() => {});
    api.get('/ref/corredores').then((r) => setCorredores(r.data.data || [])).catch(() => {});
    api.get('/ref/incoterms').then((r) => setIncoterms(r.data.data || [])).catch(() => {});
    api.get('/cadastros/transportadoras').then((r) => setTransportadoras(r.data.data || [])).catch(() => {});
    api.get('/cadastros/veiculos').then((r) => setVeiculos(r.data.data || [])).catch(() => {});
    api.get('/ref/paises').then((r) => setPaises(r.data.data || [])).catch(() => {});
    // Correção UAT 2026-08-01/#3: alfândega de origem do emitente, p/ pré-preencher "Aduana
    // despacho" só quando o campo do processo estiver vazio.
    api.get('/config/emitente').then((r) => setAlfandegaOrigem(r.data.data?.emitente?.alfandega_origem || '')).catch(() => {});
  }, []);
  const [f, setF] = useState<any>({
    data: proc.data ? String(proc.data).slice(0, 10) : '', cliente_id: proc.cliente_id || '', corredor_codigo: proc.corredor_codigo || '',
    modal: proc.modal || '', regime: proc.regime || 'DEFINITIVA', tipo_exportacao: proc.tipo_exportacao || 'INDIRETA', incoterm_id: proc.incoterm_id || '', pais_destino_id: proc.pais_destino_id || '',
    numero_nota: proc.numero_nota || '', aduana_despacho: proc.aduana_despacho || '', aduana_saida: proc.aduana_saida || '',
    transportadora_id: proc.transportadora_id || '', veiculo_id: proc.veiculo_id || '',
    // modFrete do layout NF-e 4.00 — '0' (Remetente) é o padrão pedido pelo dono em 05/08/2026.
    modalidade_frete: proc.modalidade_frete || '0',
    chave_due: proc.chave_due || '', numero_due: proc.numero_due || '',
    // `registro_exportacao` continua no estado (o backend ainda o lê para o <nRE> da NF-e), mas
    // saiu da TELA: regime anterior à DU-E, zero uso em 114 processos.
    registro_exportacao: proc.registro_exportacao || '', declaracao_despacho: proc.declaracao_despacho || '',
    mic: proc.mic || '', crt: proc.crt || '', numero_fatura: proc.numero_fatura || '', observacoes: proc.observacoes || '',
  });
  const [pct, setPct] = useState(Number(proc.percentual_desconto) || 0);
  const [desc, setDesc] = useState(Number(proc.valor_desconto) || 0);
  const [outras, setOutras] = useState(Number(proc.outras_despesas) || 0);
  const v0 = proc.volumes || {};
  const [vol, setVol] = useState<any>({ quantidade: v0.quantidade || '', especie: v0.especie || '', marca: v0.marca || '', numeracao: v0.numeracao || '', peso_liquido: v0.peso_liquido || '', peso_bruto: v0.peso_bruto || '', valor: v0.valor || '', frete: v0.frete || '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false); const [genLoad, setGenLoad] = useState(false); const [volLoad, setVolLoad] = useState(false);
  const [finalizar, setFinalizar] = useState(false);
  async function atualizarDados() {
    setGenLoad(true);
    // Manda o CRT DO FORMULÁRIO (aba "DUE / CRT"), não o do banco: o operador digita o número
    // e clica em "Atualizar dados" antes de salvar — o backend não enxergaria o valor ainda.
    // Relatado na operação real do processo 17313 (05/08/2026).
    try {
      const { data } = await api.get(`/processos/${proc.id}/observacoes`, { params: { crt: f.crt || '' } });
      set('observacoes', data.data.observacoes || '');
    } catch { /* ignore */ } finally { setGenLoad(false); }
  }
  // 08/09/2026: "Trazer do XML" sobrescrevia `vol` inteiro sem aviso — o operador digitava a
  // Marca à mão (ex.: "Nova Era"), clicava em Trazer do XML de novo (ou reabria o modal antes de
  // salvar) e via o valor voltar para "DIVERSAS" (o default de getVolumesXml quando o XML de
  // compra não traz marca). Parecia o campo estar travado em "DIVERSAS"; na verdade o valor
  // digitado sempre foi salvo normalmente — o que sumia era a sobrescrita automática. Agora só
  // sobrescreve sem perguntar quando o formulário ainda está vazio (auto-preenchimento inicial);
  // havendo dado já digitado, confirma antes de substituir.
  async function trazerVolumes(auto = false) {
    const jaTemDado = !!(vol.quantidade || vol.especie || vol.marca || vol.numeracao || vol.peso_liquido || vol.peso_bruto || vol.valor || vol.frete);
    if (!auto && jaTemDado && !confirm('Isso vai SUBSTITUIR os dados já preenchidos nesta aba (ex.: Marca, Numeração) pelo que estiver no XML de compra. Continuar?')) return;
    setVolLoad(true);
    try {
      const r = await api.get(`/processos/${proc.id}/volumes-xml`); const v = r.data.data;
      setVol({ quantidade: v.quantidade ?? '', especie: v.especie || '', marca: v.marca || '', numeracao: v.numeracao || '', peso_liquido: v.peso_liquido ?? '', peso_bruto: v.peso_bruto ?? '', valor: v.valor ?? '', frete: v.frete ?? '' });
    } catch { /* ignore */ } finally { setVolLoad(false); }
  }
  // UAT 2026-08-01/#4: se o processo ainda não tem NENHUM dado de volume gravado, traz do XML
  // automaticamente ao abrir o modal (mesmo princípio já usado na aduana de despacho/saída:
  // preenche se vazio, nunca sobrescreve). O botão "Trazer do XML" continua ali para recarregar
  // manualmente quando o operador quiser (ex.: depois de vincular mais itens).
  useEffect(() => {
    const vazio = !v0.quantidade && !v0.especie && !v0.marca && !v0.numeracao && !v0.peso_liquido && !v0.peso_bruto && !v0.valor && !v0.frete;
    if (vazio) trazerVolumes(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const produtos = Number(proc.total_produtos) || 0;
  const totalNota = Math.max(0, produtos - (Number(desc) || 0) + (Number(outras) || 0));
  const set = (k: string, val: any) => setF((o: any) => ({ ...o, [k]: val }));
  // Correção UAT 2026-08-01/#3: ao carregar a config do emitente, preenche "Aduana despacho" com
  // a alfândega de origem — só se o processo ainda não tiver o campo preenchido. Nunca sobrescreve
  // o que o operador já digitou.
  useEffect(() => {
    if (alfandegaOrigem && !f.aduana_despacho) {
      const cr = corredores.find((x) => x.value === f.corredor_codigo);
      set('aduana_despacho', (aduanasDoCorredor(f, cr, null, alfandegaOrigem) as any).aduana_despacho || alfandegaOrigem);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alfandegaOrigem]);
  const onCorredor = (codigo: string) => {
    const cr = corredores.find((x) => x.value === codigo);
    setF((o: any) => ({
      ...o,
      corredor_codigo: codigo,
      modal: cr?.modal_padrao || o.modal,
      ...aduanasDoCorredor(o, cr, corredores.find((x) => x.value === o.corredor_codigo), alfandegaOrigem),
    }));
  };
  const onPct = (p: number) => { setPct(p); setDesc(Number((produtos * p / 100).toFixed(2))); };
  const onDesc = (dv: number) => { setDesc(dv); setPct(produtos ? Number((dv / produtos * 100).toFixed(2)) : 0); };
  // veículos de tração + placas de reboque/semi
  const placaById: Record<string, string> = Object.fromEntries(veiculos.map((v) => [v.id, v.placa]));
  const cavalos = veiculos.filter((v) => /caval/i.test(String(v.tipo || '')));
  const selVeic = veiculos.find((v) => v.id === f.veiculo_id);

  async function salvar() {
    await api.put(`/processos/${proc.id}`, { ...f, percentual_desconto: pct, valor_desconto: desc, outras_despesas: outras, volumes: vol });
  }
  async function submit() {
    setSv(true); setErr('');
    try { await salvar(); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  // Fase final: grava os dados e abre o Espelho + emissão da NF-e (sequência Colorado/Cosmos).
  async function finalizarEEmitir() {
    setSv(true); setErr('');
    try { await salvar(); setFinalizar(true); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro ao salvar antes de finalizar'); } finally { setSv(false); }
  }

  const TabBtn = ({ id, label, ico }: { id: typeof tab; label: string; ico: string }) => (
    <button type="button" className={`id-aba ${tab === id ? 'id-aba--ativa' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
      <Ico d={ico} size={17} />{label}
    </button>
  );



  // UAT 2026-08-01: título alinhado ao rótulo do botão. "Finalizar Processo" sugeria ação
  // irreversível — o dono não encontrou esta tela justamente por isso, sendo que é aqui que
  // se editam desconto/frete/transporte/volumes e se emite a NF-e.
  return (
    <Modal title={`Processo Nº ${proc.numero} · dados e emissão`} onClose={onClose} width={980}
      selo={proc.bloqueado_fiscal
        ? <span className="id-situ id-situ--ok"><span className="id-ponto" />NF-e emitida</span>
        : <span className="id-situ id-situ--aviso"><span className="id-ponto" />NF-e pendente</span>}>
      {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '184px minmax(0, 1fr)', gap: 24 }}>
      <nav aria-label="Seções do processo" style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingRight: 16, borderRight: `1px solid ${G.border}` }}>
        <TabBtn id="cab" label="Cabeçalho" ico={I.doc} /><TabBtn id="transp" label="Transportador" ico={I.truck} /><TabBtn id="due" label="DUE / CRT" ico={I.file} /><TabBtn id="vol" label="Volumes" ico={I.ship} /><TabBtn id="obs" label="Dados adicionais" ico={I.edit} />
      </nav>
      <div style={{ minWidth: 0 }}>

      <div style={{ minHeight: 330 }}>
        {tab === 'cab' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: '14px' }}>
            <div style={{ gridColumn: 'span 6' }}><label style={lbl}>Importador (cliente)<select value={f.cliente_id} onChange={(e) => set('cliente_id', e.target.value)} style={inp}><option value="">—</option>{clientes.map((o: any) => <option key={o.id} value={o.id}>{o.razao_social || o.nome}</option>)}</select></label></div>
            <div style={{ gridColumn: 'span 3' }}><label style={lbl}>Data<input type="date" value={f.data} onChange={(e) => set('data', e.target.value)} style={inp} /></label></div>


              {/* 14/08/2026 — este campo mandava no nº da NF-e (`numero_nota || numero`) mas nascia
                  VAZIO, porque o processo novo só preenche `numero`. Na reemissão após cancelamento
                  o operador precisa trocar o número aqui e não tinha como saber disso: via um campo
                  em branco e a nota saindo com 17370 assim mesmo — 539 em looping na SEFAZ.
                  O placeholder mostra o número EFETIVO e a legenda diz quando mexer. */}
              {/* 03/09/2026: a explicação virou HINT no campo. Como legenda fixa ela empurrava a
                  linha inteira para baixo e desalinhava os campos vizinhos — texto de ajuda não
                  pode custar layout. Fica no `title`, onde quem precisa acha e quem já sabe não vê. */}
              {/* 08/09/2026 — o placeholder mostrava `proc.numero` como se fosse O número da NF-e,
                  mas ele só é isso na 1ª emissão sem nenhum outro processo emitindo no meio-tempo.
                  Numa fila de processos criados e emitidos fora de ordem (o caso real: 13 processos
                  em sequência, emitidos depois em ordem diferente), esse número já não bate mais —
                  o processo com cabeçalho "18019" saiu como NF-e 18018, sem nada de errado no
                  cálculo, só a dica prometendo um número que o momento da emissão desmentiu.
                  Marcado "sugestão" para não afirmar o que só se confirma no clique de emitir. */}
            <div style={{ gridColumn: 'span 3' }}><label style={lbl}>Nº Nota Export.
                <input value={f.numero_nota} onChange={(e) => set('numero_nota', e.target.value)}
                  placeholder={`sugestão: ${proc.numero ?? ''}`} style={{ ...inp, fontFamily: mono }}
                  title={`Vazio = tenta o nº do processo (${proc.numero}) na hora de emitir — mas se outro processo emitir antes, o número real pode ser outro; a nota nunca sai com número repetido. Reemitindo após cancelamento? Digite aqui o próximo nº livre — o cancelado fica queimado.`} />
              </label></div>
            <div style={{ gridColumn: 'span 8' }}><label style={lbl}>Corredor logístico<select value={f.corredor_codigo} onChange={(e) => onCorredor(e.target.value)} style={inp}><option value="">—</option>{corredores.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label></div>
            <div style={{ gridColumn: 'span 4' }}><label style={lbl}>Modal<select value={f.modal} onChange={(e) => set('modal', e.target.value)} style={inp}><option value="">—</option><option value="RODOVIARIO">Rodoviário</option><option value="FLUVIAL">Fluvial</option><option value="MULTIMODAL">Multimodal</option></select></label></div>
            <div style={{ gridColumn: 'span 8' }}><label style={lbl}>Tipo de exportação<select value={f.tipo_exportacao || 'INDIRETA'} onChange={(e) => set('tipo_exportacao', e.target.value)} disabled={!!proc.bloqueado_fiscal} title={proc.bloqueado_fiscal ? 'Há NF-e ativa: o CFOP já foi transmitido. Cancele a NF-e para trocar.' : undefined} style={inp}><option value="INDIRETA">Indireta — CFOP 7501 (fim específico, NF-e do fabricante)</option><option value="DIRETA">Direta — CFOP 7102 (mercadoria adquirida de terceiros)</option></select></label></div>
            <div style={{ gridColumn: 'span 4' }}><label style={lbl}>Regime<select value={f.regime} onChange={(e) => set('regime', e.target.value)} style={inp}><option value="DEFINITIVA">Definitiva</option><option value="FICTA">Ficta</option><option value="DRAWBACK">Drawback</option><option value="TRANSITO">Trânsito</option></select></label></div>
            <div style={{ gridColumn: 'span 6' }}><label style={lbl}>Incoterm<select value={f.incoterm_id} onChange={(e) => set('incoterm_id', e.target.value)} style={inp}><option value="">—</option>{incoterms.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label></div>
            {paises.length > 0 && <div style={{ gridColumn: 'span 6' }}><label style={lbl}>País destino<select value={f.pais_destino_id} onChange={(e) => set('pais_destino_id', e.target.value)} style={inp}><option value="">—</option>{paises.map((o: any) => <option key={o.value ?? o.id} value={o.value ?? o.id}>{o.label ?? o.nome_pt ?? o.nome}</option>)}</select></label></div>}
            <div style={{ gridColumn: 'span 6' }}><label style={lbl}>Aduana despacho<input value={f.aduana_despacho} onChange={(e) => set('aduana_despacho', e.target.value)} style={inp} /></label></div>
            <div style={{ gridColumn: 'span 6' }}><label style={lbl}>Aduana saída<input value={f.aduana_saida} onChange={(e) => set('aduana_saida', e.target.value)} style={inp} /></label></div>
          </div>
        )}
        {tab === 'transp' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {/* Ao escolher a transportadora, o frete passa a 0 (Remetente) — 99% dos casos,
                segundo o operador (UAT 05/08/2026). Só age quando o campo ainda está no
                default '0' ou vazio: se alguém já escolheu 1/2/3/4/9, a escolha é respeitada. */}
            <label style={lbl}>Transportadora<select value={f.transportadora_id} onChange={(e) => {
              const v = e.target.value;
              setF((o: any) => ({ ...o, transportadora_id: v,
                modalidade_frete: (v && (!o.modalidade_frete || o.modalidade_frete === '0' || o.modalidade_frete === '9')) ? '0' : o.modalidade_frete }));
            }} style={inp}><option value="">—</option>{transportadoras.map((o: any) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
            {/* Busca por placa (31/08/2026): são 719 veículos na Cosmos. A normalização ignora
                hífen, então "1234" acha "ABC-1234" — quem procura placa lembra dos números.
                O reboque e o semi continuam vindo AUTOMÁTICOS do cavalo escolhido (campos ao
                lado): quem monta a composição é o cadastro do veículo, não esta tela. */}
            <label style={lbl}>Veículo de tração (cavalo)
              <SelectBusca
                opcoes={cavalos.map((o: any) => ({
                  valor: o.id,
                  rotulo: `${o.placa}${o.uf ? `/${o.uf}` : ''}`,
                  detalhe: [o.marca, o.modelo, o.reboque_id ? `reb. ${placaById[o.reboque_id] || ''}` : '']
                    .filter(Boolean).join(' · ') || undefined,
                }))}
                valor={f.veiculo_id}
                aoEscolher={(v) => set('veiculo_id', v)}
                placeholder="buscar placa…"
                estilo={inp}
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={lbl}>Reboque<input value={selVeic?.reboque_id ? (placaById[selVeic.reboque_id] || '') : ''} disabled style={{ ...inp, opacity: .7 }} placeholder="auto" title="Vem do cadastro do veículo de tração — para alterar, edite o cavalo em Cadastros › Veículos." /></label>
              <label style={lbl}>Semi-reboque<input value={selVeic?.semi_reboque_id ? (placaById[selVeic.semi_reboque_id] || '') : ''} disabled style={{ ...inp, opacity: .7 }} placeholder="auto" title="Vem do cadastro do veículo de tração — para alterar, edite o cavalo em Cadastros › Veículos." /></label>
            </div>

            <label style={lbl}>Frete por conta de
              <select value={f.modalidade_frete} onChange={(e) => set('modalidade_frete', e.target.value)} style={inp}
                title={'Vai no campo modFrete da NF-e. Se houver valor de frete nos Volumes, a opção 9 não se aplica — a nota não pode dizer que não houve transporte e cobrar frete.'}>
                <option value="0">0 — Remetente (CIF)</option>
                <option value="1">1 — Destinatário (FOB)</option>
                <option value="2">2 — Terceiros</option>
                <option value="3">3 — Transporte próprio, por conta do Remetente</option>
                <option value="4">4 — Transporte próprio, por conta do Destinatário</option>
                <option value="9">9 — Sem ocorrência de transporte</option>
              </select>
            </label>
          </div>
        )}
        {tab === 'due' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
            {/* ── 03/09/2026: a DU-E tem DOIS identificadores ───────────────────────────────
                O legado Delphi sempre teve os dois separados; aqui só havia a chave, e o
                placeholder mostrava um NÚMERO — os dois viviam confundidos. Sem o campo certo,
                anotação livre acabou dentro da chave ("RESTANTE DA NOTA FISCAL", proc. 17337).
                O "Registro de exportação" SAIU: é do regime anterior à DU-E, não se emite mais,
                e estava vazio nos 114 processos dos dois tenants. */}
            <label style={lbl}>DU-E nº
              <input value={f.numero_due} onChange={(e) => set('numero_due', e.target.value.toUpperCase())}
                style={{ ...inp, fontFamily: mono }} placeholder="ex.: 26BR000610445-0"
                title="Número da declaração no Siscomex. É o que sai impresso no MIC e no CRT." /></label>
            <label style={lbl}>DU-E (chave de acesso)
              <input value={f.chave_due} onChange={(e) => set('chave_due', e.target.value)}
                style={{ ...inp, fontFamily: mono }} placeholder="ex.: 26CEF164987944"
                title="Chave de acesso da DU-E — diferente do número. Para anotações use Dados adicionais: o que estiver aqui é impresso como número oficial." /></label>
            <label style={lbl}>MIC nº<input value={f.mic} onChange={(e) => set('mic', e.target.value)} style={{ ...inp, fontFamily: mono }} /></label>
            <label style={lbl}>CRT nº<input value={f.crt} onChange={(e) => set('crt', e.target.value)} style={{ ...inp, fontFamily: mono }} /></label>
            <label style={lbl}>Fatura comercial nº<input value={f.numero_fatura} onChange={(e) => set('numero_fatura', e.target.value)} style={inp} /></label>
            <label style={lbl}>Declaração de despacho<input value={f.declaracao_despacho} onChange={(e) => set('declaracao_despacho', e.target.value)} style={{ ...inp, fontFamily: mono }} /></label>
          </div>
        )}
        {tab === 'vol' && (
          <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
            <button type="button" onClick={() => trazerVolumes(false)} disabled={volLoad} title="Somar os volumes/pesos das NF-es de entrada vinculadas" style={{ ...btnSec, padding: '6px 12px', borderColor: G.accentEdge, color: G.accentBright }}><Ico d={I.refresh} size={13} /> {volLoad ? 'Trazendo…' : 'Trazer do XML'}</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
            <label style={lbl}>Quantidade total<input type="number" value={vol.quantidade} onChange={(e) => setVol({ ...vol, quantidade: e.target.value })} style={inp} /></label>
            <label style={lbl}>Numeração<input value={vol.numeracao} onChange={(e) => setVol({ ...vol, numeracao: e.target.value })} style={inp} /></label>
            <label style={lbl}>Espécie<input value={vol.especie} onChange={(e) => setVol({ ...vol, especie: e.target.value })} style={inp} placeholder="VOLUMES" /></label>
            <label style={lbl}>Marca<input value={vol.marca} onChange={(e) => setVol({ ...vol, marca: e.target.value })} style={inp} placeholder="DIVERSAS" /></label>
            <label style={lbl}>Peso líquido (kg)<input type="number" step="any" value={vol.peso_liquido} onChange={(e) => setVol({ ...vol, peso_liquido: e.target.value })} style={inp} /></label>
            <label style={lbl}>Peso bruto (kg)<input type="number" step="any" value={vol.peso_bruto} onChange={(e) => setVol({ ...vol, peso_bruto: e.target.value })} style={inp} /></label>
            <label style={lbl}>Valor da carga<input type="number" step="any" value={vol.valor} onChange={(e) => setVol({ ...vol, valor: e.target.value })} style={inp} /></label>
            {/* O frete NAO entra na NF-e (03/09/2026): e dado logistico, vai para o campo 28 do
                MIC. O rotulo diz isso para o operador nao procurar o valor no total da nota. */}
            <label style={lbl}>Valor do frete
              <input type="number" step="any" value={vol.frete} onChange={(e) => setVol({ ...vol, frete: e.target.value })} style={inp}
                title={'Dado logístico: vai no campo 28 do MIC, NÃO entra no valor da NF-e. O total da nota é só a mercadoria.'} /></label>
          </div>
          </>
        )}
        {tab === 'obs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={lbl}>Observações</span>
              <button type="button" onClick={atualizarDados} disabled={genLoad} title="Gerar a partir das NF-es referenciadas, fornecedor, parte/total da nota e CRT" style={{ ...btnSec, padding: '6px 12px', borderColor: G.accentEdge, color: G.accentBright }}><Ico d={I.refresh} size={13} /> {genLoad ? 'Gerando…' : 'Atualizar dados'}</button>
            </div>
            <textarea value={f.observacoes} onChange={(e) => set('observacoes', e.target.value)} rows={9}
              title={'Sai em INFORMAÇÕES COMPLEMENTARES da NF-e — é o bloco que a aduana lê. “Atualizar dados” monta o texto com as notas referenciadas (chave/nº/data), fornecedor/CNPJ, se é parte ou totalidade da nota e o CRT. Você pode editar depois.'}
              style={{ ...inp, height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: mono, fontSize: 13, lineHeight: 1.55 }} />
          </div>
        )}
      </div>

      </div>
      </div>

      {/* Rodapé: totais com desconto */}
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 420px', display: 'flex', alignItems: 'flex-end', gap: 14, padding: '14px 16px 16px', border: `1px solid ${G.border}`, borderRadius: 12, background: 'var(--id-cartao-2)', flexWrap: 'wrap' }}>
        <label style={{ ...lbl, flex: '1 1 100px' }}>Produtos<input value={fmtBRL(produtos)} disabled style={{ ...inp, fontFamily: mono, opacity: .8 }} /></label>
        <label style={{ ...lbl, flex: '0 0 72px' }}>Desc. (%)<input type="number" step="any" value={pct} onChange={(e) => onPct(Number(e.target.value))} style={{ ...inp, fontFamily: mono }} /></label>
        <label style={{ ...lbl, flex: '0 0 106px' }}>Desc. (R$)<input type="number" step="any" value={desc} onChange={(e) => onDesc(Number(e.target.value))} style={{ ...inp, fontFamily: mono }} /></label>
        <label style={{ ...lbl, flex: '0 0 106px' }}>Outras desp.<input type="number" step="any" value={outras} onChange={(e) => setOutras(Number(e.target.value))} style={{ ...inp, fontFamily: mono }} /></label>
        </div>
        <div className="id-cartao id-sup-marca" style={{ flex: '0 0 auto', minWidth: 212, padding: '14px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'right', position: 'relative', overflow: 'hidden', borderRadius: 16 }}>
          <div className="id-meiatinta" style={{ width: '70%' }} />
          <div style={{ fontSize: 13, fontWeight: 600, position: 'relative' }}>Total da nota</div>
          <div style={{ fontFamily: titulo, fontSize: 30, fontWeight: 700, lineHeight: 1.1, color: '#fff', letterSpacing: '-.01em', position: 'relative' }}>{fmtBRL(totalNota)}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}>
        <button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button>
        <button data-atalho="salvar" type="button" onClick={submit} disabled={sv} style={{ ...btnSec, marginLeft: 'auto' }}>{sv ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" onClick={finalizarEEmitir} disabled={sv} title="Salvar a fase final e abrir o espelho da NF-e para conferência" style={{ ...btnPri, padding: '10px 18px', cursor: sv ? 'default' : 'pointer', opacity: sv ? .6 : 1 }}><Ico d={I.eye} size={15} /> Salvar/Espelho NF-e</button>
      </div>
      {finalizar && <EspelhoModal processoId={proc.id} finalizar onClose={() => setFinalizar(false)} />}
    </Modal>
  );
}

function DetalheItemModal({ processoId, item, bloqueadoFiscal, direta, onClose, onSaved }: { processoId: string; item: any; bloqueadoFiscal?: boolean; direta?: boolean; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [lote, setLote] = useState(item.numero_lote || '');
  // Validade do lote (17/11/2026) — sai na Fatura Comercial e na Fatura com Pallets por processo.
  const validadeIni = item.validade_lote ? String(item.validade_lote).slice(0, 10) : '';
  const [validade, setValidade] = useState(validadeIni);
  // Valor unitário editável (16/11/2026). Total do item = qtd × unitário; recalcula os totais do processo.
  const unitTxt = (v: any) => (v != null && v !== '' ? String(Number(v)) : '');
  const [unit, setUnit] = useState(unitTxt(item.valor_unitario));
  // Exportação DIRETA (7102, 23/10/2026): o item é digitado (ex.: máquina usada), então descrição
  // e pesos são editáveis. "Compor" monta o xProd: PRODUTO MARCA x MODELO y SERIE z ANO w.
  // Na indireta nada disso aparece — a descrição continua a da nota do fabricante.
  const pesoTxt = (v: any) => (v != null && v !== '' ? String(Number(v)) : '');
  const [desc, setDesc] = useState(item.descricao || '');
  const [pesoL, setPesoL] = useState(pesoTxt(item.peso_liquido));
  const [pesoB, setPesoB] = useState(pesoTxt(item.peso_bruto));
  const [comp, setComp] = useState({ produto: item.descricao || '', marca: '', modelo: '', serie: '', ano: '' });
  const compor = () => setDesc(
    [comp.produto, comp.marca && `MARCA ${comp.marca}`, comp.modelo && `MODELO ${comp.modelo}`, comp.serie && `SERIE ${comp.serie}`, comp.ano && `ANO ${comp.ano}`]
      .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 120));
  const descChanged = !!direta && desc.trim() !== String(item.descricao || '').trim();
  const pesoLChanged = !!direta && pesoL !== pesoTxt(item.peso_liquido);
  const pesoBChanged = !!direta && pesoB !== pesoTxt(item.peso_bruto);
  const descPesoChanged = descChanged || pesoLChanged || pesoBChanged;
  const [sv, setSv] = useState(false); const [err, setErr] = useState('');
  // Tributável por ITEM DO PROCESSO (08/09/2026) — não mais por item da nota de entrada.
  // `item.id` (itens_processo) é o mesmo para todas as linhas de `rows` (todas vêm do mesmo
  // GET /itens/:itemId/origem), então basta UM valor de estado. Antes editava a NOTA e propagava
  // por rateio proporcional para todos os processos que a consomem — bug real: um item consumido
  // por 2 processos (rateio de carga) recebeu o MESMO fator de correção nos dois, mas só um
  // deveria tê-lo. Agora cada processo corrige o seu, direto, sem afetar os outros.
  const [trib, setTrib] = useState('');
  // Unidade tributável editável (01/12/2026, Aquidaban: XML de entrada em PC, NCM exige KG — rejeição 817).
  const [unTrib, setUnTrib] = useState('');
  // Motivo real do ajuste (08/09/2026) — antes ia sempre o mesmo texto fixo ("divergência no
  // XML do fornecedor"), mesmo quando o motivo verdadeiro era outro (conversão física do
  // produto, ex.: M2 nominal × M2 útil). Motivo errado no rastro de auditoria é pior que rastro
  // vazio — parece explicar e não explica nada.
  const [motivoTrib, setMotivoTrib] = useState('');
  const [avisoNfe, setAvisoNfe] = useState<any>(null);
  useEffect(() => {
    setLoading(true);
    api.get(`/processos/${processoId}/itens/${item.id}/origem`).then((r) => {
      const d = r.data.data || []; setRows(d);
      setEdits(Object.fromEntries(d.map((x: any) => [x.id, String(Number(x.quantidade))])));
      setTrib(d[0]?.quantidade_trib != null ? String(Number(d[0].quantidade_trib)) : '');
      setUnTrib(String(d[0]?.unidade_trib || d[0]?.unidade || '').toUpperCase());
    }).catch(() => setRows([])).finally(() => setLoading(false));
  }, [processoId, item.id]);
  const maxOf = (r: any) => Number(r.saldo || 0) + Number(r.quantidade || 0); // saldo restante + o que este consumo já ocupa
  const changed = rows.filter((r) => Number(edits[r.id]) !== Number(r.quantidade));
  const loteChanged = (lote || '') !== (item.numero_lote || '');
  const validadeChanged = validade !== validadeIni;
  const unitChanged = unit !== '' && Number(unit) !== Number(item.valor_unitario);
  const tribAtual = rows[0]?.quantidade_trib;
  const tribChanged = trib !== '' && trib != null && tribAtual != null && Number(trib) !== Number(tribAtual);
  const unTribAtual = String(rows[0]?.unidade_trib || rows[0]?.unidade || '').toUpperCase();
  const unTribChanged = unTrib.trim() !== '' && unTrib.trim().toUpperCase() !== unTribAtual;
  const totalQtd = rows.reduce((a, r) => a + (Number(edits[r.id]) || 0), 0);
  async function salvar() {
    setSv(true); setErr(''); setAvisoNfe(null);
    try {
      // `changed`/`loteChanged` mexem no saldo físico já exportado — continuam bloqueados
      // quando o processo tem NF-e ativa (checado no backend também).
      if (!bloqueadoFiscal) {
        for (const r of changed) {
          const q = Number(edits[r.id]);
          if (!(q > 0)) throw new Error('Quantidade deve ser maior que zero.');
          if (q > maxOf(r) + 1e-9) throw new Error(`Nota ${r.nota_numero}: máximo ${maxOf(r).toLocaleString('pt-BR')}.`);
          await api.put(`/processos/${processoId}/itens/${item.id}/origem/${r.id}`, { quantidade: q });
        }
        if (loteChanged || validadeChanged) await api.put(`/processos/${processoId}/itens/${item.id}`, {
          ...(loteChanged ? { numero_lote: lote } : {}),
          ...(validadeChanged ? { validade_lote: validade || null } : {}),
        });
        if (unitChanged) {
          if (!(Number(unit) > 0)) throw new Error('Valor unitário deve ser maior que zero.');
          await api.put(`/processos/${processoId}/itens/${item.id}`, { valor_unitario: Number(unit) });
        }
        if (descPesoChanged) {
          await api.put(`/processos/${processoId}/itens/${item.id}`, {
            ...(descChanged ? { descricao: desc } : {}),
            ...(pesoLChanged ? { peso_liquido: pesoL === '' ? null : Number(pesoL) } : {}),
            ...(pesoBChanged ? { peso_bruto: pesoB === '' ? null : Number(pesoB) } : {}),
          });
        }
      }
      // A tributável agora é do ITEM DO PROCESSO — endpoint próprio, com rastro (quem, quando,
      // valor anterior). Editável mesmo com `bloqueadoFiscal` (NF-e já autorizada): o erro só é
      // percebido tarde (lançamento da DU-E no Fazcomex), e o payload já transmitido é snapshot
      // imutável — este UPDATE não o altera, só a leitura interna. `nfe_ativa` no retorno avisa
      // do descompasso quando existir.
      if (tribChanged || unTribChanged) {
        const resp = await api.put(`/processos/${processoId}/itens/${item.id}/quantidade-trib`, {
          quantidade_trib: Number(trib),
          ...(unTribChanged ? { unidade_tributaria: unTrib.trim().toUpperCase() } : {}),
          motivo: motivoTrib || 'Correção manual do operador.',
        });
        if (resp.data?.nfe_ativa) { setAvisoNfe(resp.data.nfe_ativa); setSv(false); return; }
      }
      onSaved();
    } catch (e: any) { setErr(e?.response?.data?.message || e?.message || 'Erro'); setSv(false); }
  }
  const GC = '64px 1fr 132px 50px';
  return (
    <Modal title={`Detalhes do item · ${item.descricao || ''}`} onClose={onClose} width={700}>
      {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{err}</div>}
      {bloqueadoFiscal && <div style={{ background: 'rgba(245,158,10,.12)', color: G.mustard, padding: '8px 12px', borderRadius: 8, fontSize: 12.5, marginBottom: 10 }}>Processo com NF-e de exportação autorizada não pode ter <b>quantidade exportada</b> ou <b>lote</b> alterados (mexeria no saldo físico já exportado). Cancele a NF-e antes. A <b>quantidade tributável</b> abaixo pode ser corrigida normalmente.</div>}
      {avisoNfe && (
        <div style={{ background: 'rgba(245,158,10,.12)', color: G.mustard, padding: '10px 12px', borderRadius: 8, fontSize: 12, marginBottom: 10, lineHeight: 1.5 }}>
          ⚠ Corrigido no registro interno. Mas a NF-e {avisoNfe.numero} deste processo já foi transmitida à SEFAZ ({avisoNfe.status}) — o XML autorizado <b>não muda</b>. Vale a partir de agora (relatórios, próximo chaveamento). Se precisar refletir na SEFAZ, avalie cancelar/reemitir esta NF-e.
          <div style={{ marginTop: 8 }}><button onClick={() => { setAvisoNfe(null); onSaved(); }} style={{ ...btnSec, padding: '5px 10px', fontSize: 12 }}>Entendi, fechar</button></div>
        </div>
      )}
      <div style={{ fontSize: 12, color: G.subtle, marginBottom: 10 }}>De quais <b style={{ color: G.muted }}>NF-es de entrada</b> (fabricante) este item foi consumido. A <b style={{ color: G.muted }}>quantidade é editável</b> — nem sempre se exporta 100% da nota; o saldo volta ao estoque.</div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label style={{ ...lbl, display: 'block' }}>Número do lote<input value={lote} disabled={bloqueadoFiscal} onChange={(e) => setLote(e.target.value)} placeholder="opcional" style={{ ...inp, maxWidth: 240, opacity: bloqueadoFiscal ? .6 : 1 }} /></label>
        <label style={{ ...lbl, display: 'block' }}>Validade do lote
          <input type="date" value={validade} disabled={bloqueadoFiscal} onChange={(e) => setValidade(e.target.value)} style={{ ...inp, width: 160, colorScheme: 'dark', opacity: bloqueadoFiscal ? .6 : 1 }} /></label>
        <label style={{ ...lbl, display: 'block' }}>Valor unitário (R$ por {item.unidade || 'un'})
          <input type="number" step="any" min={0} value={unit} disabled={bloqueadoFiscal} onChange={(e) => setUnit(e.target.value)} style={{ ...inp, width: 170, fontFamily: mono, textAlign: 'right', opacity: bloqueadoFiscal ? .6 : 1 }} /></label>
        <span style={{ fontSize: 12, color: G.subtle, paddingBottom: 9 }}>Total do item: <b style={{ color: unitChanged ? G.mustard : G.muted, fontFamily: mono }}>{fmtBRL((Number(unit) || 0) * Number(item.quantidade || 0))}</b>{unitChanged && <span> (era {fmtBRL(item.valor_total)})</span>}</span>
      </div>
      {direta && (
        <div style={{ border: `1px solid ${G.border}`, borderRadius: 10, padding: 12, marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8, opacity: bloqueadoFiscal ? .6 : 1 }}>
          <div style={{ fontSize: 12, color: G.subtle }}>Exportação <b style={{ color: G.muted }}>direta (7102)</b>: descrição e pesos do item são digitados. A descrição da nota de compra fica guardada na nota de entrada.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 80px', gap: 8 }}>
            <label style={lbl}>Produto<input value={comp.produto} disabled={bloqueadoFiscal} onChange={(e) => setComp({ ...comp, produto: e.target.value })} style={inp} /></label>
            <label style={lbl}>Marca<input value={comp.marca} disabled={bloqueadoFiscal} onChange={(e) => setComp({ ...comp, marca: e.target.value })} style={inp} /></label>
            <label style={lbl}>Modelo<input value={comp.modelo} disabled={bloqueadoFiscal} onChange={(e) => setComp({ ...comp, modelo: e.target.value })} style={inp} /></label>
            <label style={lbl}>Série<input value={comp.serie} disabled={bloqueadoFiscal} onChange={(e) => setComp({ ...comp, serie: e.target.value })} style={{ ...inp, fontFamily: mono }} /></label>
            <label style={lbl}>Ano<input value={comp.ano} disabled={bloqueadoFiscal} onChange={(e) => setComp({ ...comp, ano: e.target.value })} style={{ ...inp, fontFamily: mono }} /></label>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label style={{ ...lbl, flex: 1 }}>Descrição na NF-e <span style={{ fontFamily: mono, color: desc.length > 120 ? G.red : G.subtle }}>({desc.length}/120)</span>
              <input value={desc} maxLength={120} disabled={bloqueadoFiscal} onChange={(e) => setDesc(e.target.value)} style={inp} /></label>
            <button type="button" onClick={compor} disabled={bloqueadoFiscal} style={{ ...btnSec, padding: '8px 12px' }}>Compor</button>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <label style={{ ...lbl, width: 160 }}>Peso líquido (kg)<input type="number" step="any" min={0} value={pesoL} disabled={bloqueadoFiscal} onChange={(e) => setPesoL(e.target.value)} style={{ ...inp, fontFamily: mono, textAlign: 'right' }} /></label>
            <label style={{ ...lbl, width: 160 }}>Peso bruto (kg)<input type="number" step="any" min={0} value={pesoB} disabled={bloqueadoFiscal} onChange={(e) => setPesoB(e.target.value)} style={{ ...inp, fontFamily: mono, textAlign: 'right' }} /></label>
          </div>
        </div>
      )}
      <div style={{ border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, padding: '8px 12px', borderBottom: `1px solid ${G.border}`, fontSize: 12, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle }}>
          <span>Nota</span><span>NF-e referenciada (chave)</span><span style={{ textAlign: 'right' }}>Qtd exportada</span><span style={{ textAlign: 'right' }}>Seq</span>
        </div>
        <div style={{ maxHeight: '46vh', overflowY: 'auto' }}>
          {loading && <div style={{ padding: 20, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Carregando…</div>}
          {!loading && rows.length === 0 && <div style={{ padding: 20, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Sem origem registrada.</div>}
          {!loading && rows.map((r) => (
            <div key={r.id} style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, alignItems: 'center', padding: '9px 12px', borderBottom: `1px solid ${G.hairline}` }}>
              <span style={{ fontFamily: mono, fontSize: 12 }}>{r.nota_numero || '—'}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: mono, fontSize: 12, color: G.cyan, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.chave || '—'}</div>
                <div style={{ fontSize: 12, color: G.subtle, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.fornecedor_nome || ''} · comprado {Number(r.qtd_comprada || 0).toLocaleString('pt-BR')} · máx {maxOf(r).toLocaleString('pt-BR')}</div>
              </div>
              <span style={{ textAlign: 'right' }}>
                <input type="number" step="any" min={0} max={maxOf(r)} value={edits[r.id] ?? ''} disabled={bloqueadoFiscal} onChange={(e) => setEdits((s) => ({ ...s, [r.id]: e.target.value }))} style={{ ...inp, marginTop: 0, padding: '5px 7px', textAlign: 'right', fontFamily: mono, opacity: bloqueadoFiscal ? .6 : 1 }} />
              </span>
              <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: G.subtle }}>{r.seq ?? '—'}</span>
            </div>
          ))}
        </div>
        {rows.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, padding: '8px 12px', borderTop: `1px solid ${G.border}`, fontSize: 12 }}>
          <span /><span style={{ color: G.subtle, textAlign: 'right' }}>Total exportado</span><span style={{ textAlign: 'right', fontFamily: mono, fontWeight: 700, color: G.accentBright }}>{totalQtd.toLocaleString('pt-BR')}</span><span />
        </div>}
      </div>

      {/* ── Quantidade TRIBUTÁVEL do ITEM DO PROCESSO ─────────────────────────────────────
          08/09/2026: passou a ser por PROCESSO (itens_processo.quantidade_trib), não mais por
          nota de entrada — um mesmo item pode ser consumido por vários processos (rateio de
          carga entre caminhões), e cada um pode ter seu próprio valor tributável correto; não
          faz sentido propagar o mesmo fator de correção para todos. É esta quantidade que vai
          para a NF-e de exportação e para o chaveamento. O XML da nota de entrada NÃO é
          alterado; o sistema guarda o valor de origem (quantidade_trib_original). */}
      {rows.length > 0 && (
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px dashed ${G.hairline}`, display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <span style={{ ...lbl, fontSize: 12 }}>Unidade tributável</span>
            <input
              value={unTrib} maxLength={6} onChange={(e) => setUnTrib(e.target.value.toUpperCase())}
              title="Ex.: KG. A SEFAZ recusa (817) quando a unidade não é a que a NCM exige."
              style={{ ...inp, marginTop: 0, marginBottom: 8, padding: '5px 7px', width: 90, fontFamily: mono, textTransform: 'uppercase' }} />
          </div>
          <div>
            <span style={{ ...lbl, fontSize: 12 }}>Qtd tributável deste processo ({unTrib || rows[0].unidade_trib || rows[0].unidade || '—'})</span>
            <input
              type="number" step="any" min={0}
              value={trib}
              onChange={(e) => setTrib(e.target.value)}
              style={{ ...inp, marginTop: 0, padding: '5px 7px', width: 150, textAlign: 'right', fontFamily: mono }} />
          </div>
          <div style={{ fontSize: 12, color: G.subtle, paddingBottom: 6, lineHeight: 1.45 }}>
            Comercial deste processo: <b style={{ color: G.muted, fontFamily: mono }}>{totalQtd.toLocaleString('pt-BR')} {rows[0].unidade || ''}</b>
            {/* Informativo neutro: mostra a diferença sem insinuar que está errada — a Cosmos
                ajusta isto por rotina, por conversão física real que o XML não declara. */}
            {rows[0].unidade && rows[0].unidade_trib && rows[0].unidade === rows[0].unidade_trib
              && Math.abs(Number(trib || 0) - totalQtd) > 1e-6 && (
              <span style={{ color: G.subtle }}> · fator {(Number(trib || 0) / (totalQtd || 1)).toFixed(4)} sobre o comercial</span>
            )}
            {rows[0].quantidade_trib_original != null && (
              <span style={{ display: 'block', color: G.mustard }}>
                corrigida neste processo · antes {Number(rows[0].quantidade_trib_original).toLocaleString('pt-BR')}
              </span>
            )}
          </div>
          {/* Motivo do ajuste — DIGITADO. Só aparece quando o valor realmente mudou: pedir
              motivo de algo que não mudou é ruído. Vai para `trib_ajuste_motivo`, que é como
              alguém revisando meses depois entende "M2 nominal × M2 útil" em vez de ler sempre
              a mesma frase genérica que não dizia nada sobre o caso real. */}
          {(tribChanged || unTribChanged) && (
            <div style={{ flex: '1 1 220px', minWidth: 180 }}>
              <span style={{ ...lbl, fontSize: 12 }}>Motivo do ajuste</span>
              <input
                value={motivoTrib}
                onChange={(e) => setMotivoTrib(e.target.value)}
                placeholder="ex.: M2 nominal da caixa × M2 útil"
                style={{ ...inp, marginTop: 0, padding: '5px 7px', fontSize: 12 }} />
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
        <button data-atalho="fechar" onClick={onClose} style={btnSec}>Cancelar</button>
        {(() => {
          const haAlgoParaSalvar = tribChanged || (!bloqueadoFiscal && (changed.length > 0 || loteChanged || validadeChanged || unitChanged || descPesoChanged));
          return <button data-atalho="salvar" onClick={salvar} disabled={sv || !haAlgoParaSalvar} style={{ ...btnPri, opacity: sv || !haAlgoParaSalvar ? .5 : 1 }}>{sv ? 'Salvando…' : 'Salvar'}</button>;
        })()}
      </div>
    </Modal>
  );
}

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function CartaModal({ processoId, onClose }: { processoId: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheets = useRef<HTMLDivElement>(null);
  useEffect(() => { api.get(`/processos/${processoId}/carta`).then((r) => setD(r.data.data)).catch(() => setD({ cartas: [] })); }, [processoId]);
  const now = new Date();
  const dataExt = `${DIAS[now.getDay()]}, ${String(now.getDate()).padStart(2, '0')} de ${MESES[now.getMonth()]} de ${now.getFullYear()}`;
  const ed = d?.emitente_dados || {};
  function imprimir() {
    const html = sheets.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=840,height=1000'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Carta de Ciência</title><style>@page{size:A4;margin:14mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a} .ae-sheet{page-break-after:always}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 300);
  }
  const cartas = d?.cartas || [];
  const labelStrong: React.CSSProperties = { fontWeight: 700, color: '#06243C' };
  return (
    <Modal title="Carta de ciência ao fornecedor" onClose={onClose} width={780}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: 12, color: G.subtle }}>{cartas.length} carta(s) — uma por indústria fornecedora dos itens exportados.</span>
        <button onClick={imprimir} disabled={!cartas.length} style={{ ...btnPri, padding: '8px 14px' }}><Ico d={I.file} size={14} color="#04231b" /> Imprimir</button>
      </div>
      <div style={{ maxHeight: '64vh', overflowY: 'auto', background: 'rgba(0,0,0,.25)', borderRadius: 10, padding: 12 }}>
        {!d && <div style={{ padding: 24, textAlign: 'center', color: G.subtle }}>Carregando…</div>}
        {d && cartas.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Sem fornecedor vinculado (vincule itens do estoque primeiro).</div>}
        <div ref={sheets}>
          {cartas.map((c: any, i: number) => (
            <div key={i} className="ae-sheet" style={{ background: '#fff', color: '#1a1a1a', padding: '40px 48px', marginBottom: 12, fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 13, lineHeight: 1.55, borderRadius: 4 }}>
              {/* LETTERHEAD */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #06243C', paddingBottom: 14, marginBottom: 22 }}>
                <img src="/aduanexp-icon.webp" alt="" width={54} height={54} style={{ display: 'block', flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#06243C', letterSpacing: '.01em' }}>{ed.razao_social || d.emitente}</div>
                  <div style={{ fontSize: 10.5, color: '#444', marginTop: 2 }}>{[ed.endereco, ed.bairro, ed.cidade && `${ed.cidade}/${ed.uf}`, ed.cep && `CEP ${ed.cep}`].filter(Boolean).join(' · ')}</div>
                  <div style={{ fontSize: 10.5, color: '#444' }}>{['CNPJ ' + (ed.cnpj || ''), ed.ie && `IE ${ed.ie}`, ed.telefone, ed.email].filter(Boolean).join(' · ')}</div>
                </div>
              </div>

              <div style={{ textAlign: 'right', fontSize: 12 }}>{String(d.local || '').toUpperCase()}, {dataExt}</div>

              <div style={{ marginTop: 24 }}>À</div>
              <div style={labelStrong}>{c.fornecedor}</div>
              {c.endereco && <div style={labelStrong}>{c.endereco}</div>}
              {(c.cidade_uf || c.cep) && <div style={labelStrong}>{[c.cidade_uf, c.cep && `CEP ${c.cep}`].filter(Boolean).join(' · ')}</div>}

              <div style={{ marginTop: 26 }}>PREZADOS SENHORES,</div>
              <div style={{ marginTop: 14 }}>REF. S/NF. Nº:</div>
              <div style={labelStrong}>{c.ref_nfs || '—'}</div>

              <div style={{ marginTop: 22 }}>Passamos à mão de V.Sa. documentos de exportação de mercadorias adquiridas em vossa firma conforme notas fiscais em epígrafe.</div>

              <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: '4px 22px' }}>
                <span><span style={labelStrong}>NFe. Nº:</span> {c.nfe}</span>
                <span><span style={labelStrong}>DUE.:</span> {c.due || '—'}</span>
                <span><span style={labelStrong}>CRT.:</span> {c.crt || '—'}</span>
                <span><span style={labelStrong}>CHAVE DUE:</span> {c.chave_due || '—'}</span>
              </div>
              <div style={{ marginTop: 6 }}><span style={labelStrong}>Mem. Nº:</span> {c.memorando}</div>

              <div style={{ textAlign: 'center', marginTop: 34 }}>Sem mais, subscrevemo-nos mui,</div>
              <div style={{ textAlign: 'center', marginTop: 10, fontWeight: 700 }}>Cordialmente</div>
              <div style={{ textAlign: 'center', fontWeight: 700, color: '#06243C' }}>{d.emitente}</div>

              <div style={{ marginTop: 40, fontWeight: 700, fontSize: 12 }}>OBS: SOLICITAMOS ACUSAR O RECEBIMENTO DO MESMO</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Fechar</button></div>
    </Modal>
  );
}

// Memorando de Exportação — documento de nível MEMORANDO (consolida os processos).
// Página 1: exportador (header elegante) + notas/DU-E + produtos agregados + remetente + remessas.
function MemorandoExportModal({ memorandoId, onClose }: { memorandoId: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { api.get(`/processos/memorandos/${memorandoId}/export-doc`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [memorandoId]);
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q3 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=880,height=1000'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Memorando de Exportação</title><style>@page{size:A4 portrait;margin:12mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:11px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:3px 6px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 300);
  }
  const cell: React.CSSProperties = { border: '1px solid #999', padding: '3px 6px', color: '#111', verticalAlign: 'top' };
  const th: React.CSSProperties = { ...cell, background: '#eef2f6', fontSize: 9, fontWeight: 700, textTransform: 'uppercase' };
  const band: React.CSSProperties = { textAlign: 'center', fontWeight: 700, fontSize: 11, color: '#06243C', letterSpacing: '.04em', margin: '12px 0 4px' };
  const ed = d?.emit || {}; const rm = d?.remetente || {};
  return (
    <Modal title="Memorando de Exportação" onClose={onClose} width={900}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: G.subtle }}>Documento do memorando — consolida os processos (notas, produtos, remessas). Página 2 (CRT/transporte) após a emissão do CRT.</span>
        <button onClick={imprimir} disabled={!d} style={{ ...btnPri, padding: '8px 14px' }}><Ico d={I.file} size={14} color="#04231b" /> Imprimir</button>
      </div>
      <div style={{ maxHeight: '66vh', overflow: 'auto', background: 'rgba(0,0,0,.25)', borderRadius: 10, padding: 12 }}>
        {!d && <div style={{ padding: 24, textAlign: 'center', color: G.subtle }}>Carregando…</div>}
        {d && (
          <div ref={sheet} style={{ background: '#fff', color: '#111', padding: '34px 40px', fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 11, borderRadius: 4 }}>
            {/* Cabeçalho elegante (logo + exportador) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #06243C', paddingBottom: 14 }}>
              <img src="/aduanexp-icon.webp" alt="" width={52} height={52} style={{ display: 'block', flex: 'none' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#06243C' }}>{ed.razao_social || 'EXPORTADORA'}</div>
                <div style={{ fontSize: 10, color: '#444', marginTop: 2 }}>{[ed.endereco, ed.cidade && `${ed.cidade}/${ed.uf}`, ed.cep && `CEP ${ed.cep}`].filter(Boolean).join(' · ')}</div>
                <div style={{ fontSize: 10, color: '#444' }}>{['CNPJ ' + (ed.cnpj || ''), ed.ie && `IE ${ed.ie}`, ed.telefone, ed.email].filter(Boolean).join(' · ')}</div>
              </div>
              <div style={{ textAlign: 'center', flex: 'none' }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#06243C' }}>MEMORANDO</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#06243C' }}>DE EXPORTAÇÃO</div>
                <div style={{ fontSize: 13, fontWeight: 800, fontFamily: mono, marginTop: 4 }}>{d.referencia}</div>
                <div style={{ fontSize: 9, color: '#666' }}>VIA 01 · {d.data}</div>
              </div>
            </div>

            {/* Dados das notas (export) */}
            <div style={band}>DADOS DAS NOTAS</div>
            <table><thead><tr>
              <th style={{ ...th, width: 70 }}>NF-e nº</th><th style={{ ...th, width: 46 }}>Modelo</th><th style={{ ...th, width: 60 }}>Série</th><th style={{ ...th, width: 80 }}>Data</th>
              <th style={th}>Chave de acesso</th><th style={{ ...th, width: 150 }}>Despacho Export. (DU-E)</th>
            </tr></thead><tbody>
              {d.notas.map((n: any, i: number) => (
                <tr key={i}>
                  <td style={{ ...cell, fontFamily: mono, fontWeight: 700 }}>{n.numero}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{n.modelo}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{n.serie}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{n.data}</td>
                  <td style={{ ...cell, fontFamily: mono, fontSize: 9.5, wordBreak: 'break-all' }}>{n.chave || '— (após emissão) —'}</td>
                  <td style={{ ...cell, fontFamily: mono, fontSize: 9.5 }}>{n.due || '—'}</td>
                </tr>
              ))}
              <tr><td style={cell} colSpan={6}><b>PAÍS DE DESTINO DA MERCADORIA:</b> {d.pais_destino || '—'}</td></tr>
            </tbody></table>

            {/* Produtos exportados (agregado) */}
            <div style={band}>DESCRIÇÃO DOS PRODUTOS EXPORTADOS</div>
            <table><thead><tr>
              <th style={{ ...th, width: 80, textAlign: 'right' }}>Qtd</th><th style={{ ...th, width: 40 }}>Und</th><th style={{ ...th, width: 80 }}>NCM</th>
              <th style={th}>Descrição</th><th style={{ ...th, width: 80, textAlign: 'right' }}>Vlr Unit</th><th style={{ ...th, width: 92, textAlign: 'right' }}>Valor Total</th>
            </tr></thead><tbody>
              {d.produtos.map((p: any, i: number) => (
                <tr key={i}>
                  <td style={{ ...cell, textAlign: 'right' }}>{q3(p.qtd)}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{p.unidade}</td>
                  <td style={{ ...cell, fontFamily: mono }}>{p.ncm}</td>
                  <td style={cell}>{p.descricao}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{m2(p.unitario)}</td>
                  <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{m2(p.valor_total)}</td>
                </tr>
              ))}
              <tr>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{q3(d.produtos.reduce((s: number, p: any) => s + Number(p.qtd || 0), 0))}</td>
                <td style={cell} colSpan={4}></td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700, color: '#06243C' }}>{m2(d.produtos.reduce((s: number, p: any) => s + Number(p.valor_total || 0), 0))}</td>
              </tr>
            </tbody></table>

            {/* Remetente fim específico */}
            <div style={band}>REMETENTE COM FIM ESPECÍFICO DE EXPORTAÇÃO</div>
            <table><tbody>
              <tr><td style={cell}>Razão Social: <b>{rm.nome || '—'}</b></td><td style={{ ...cell, width: 200 }}>CNPJ: {rm.cnpj || '—'}</td></tr>
              <tr><td style={cell}>Endereço: {[rm.endereco, rm.bairro, rm.cidade && `${rm.cidade}/${rm.uf}`].filter(Boolean).join(' · ') || '—'}</td><td style={cell}>IE: {rm.ie || '—'}</td></tr>
            </tbody></table>

            {/* Documentos fiscais de remessa */}
            <div style={band}>DADOS DOS DOCUMENTOS FISCAIS DE REMESSA</div>
            <table><thead><tr>
              <th style={{ ...th, width: 72 }}>Nota Fiscal</th><th style={th}>Chave de acesso</th><th style={{ ...th, width: 40 }}>Série</th>
              <th style={{ ...th, width: 80 }}>Data</th><th style={{ ...th, width: 80, textAlign: 'right' }}>Quantidade</th><th style={{ ...th, width: 44 }}>Und</th>
            </tr></thead><tbody>
              {d.remessas.length === 0 && <tr><td style={{ ...cell, textAlign: 'center', color: '#888' }} colSpan={6}>Sem notas de remessa vinculadas.</td></tr>}
              {d.remessas.map((r: any, i: number) => (
                <tr key={i}>
                  <td style={{ ...cell, fontFamily: mono }}>{r.numero}</td>
                  <td style={{ ...cell, fontFamily: mono, fontSize: 9.5, wordBreak: 'break-all' }}>{r.chave || '—'}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{r.serie || '—'}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{r.data}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>{q3(r.quantidade)}</td>
                  <td style={{ ...cell, textAlign: 'center' }}>{r.unidade || 'UN'}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Fechar</button></div>
    </Modal>
  );
}

// Filtro antes de gerar o relatório NCM por Nota — 10/09/2026, pedido do dono: no legado Delphi
// o relatório saía só da nota SELECIONADA no grid; a rotina daqui é geral (memorando inteiro),
// então em vez de duas versões da mesma lógica, pergunta primeiro qual escopo o operador quer.
function NcmFiltroModal({ memorando, procs, onClose, onEscolher }: { memorando: any; procs: any[]; onClose: () => void; onEscolher: (processoId: string | null) => void }) {
  const [sel, setSel] = useState<string>('');
  return (
    <Modal title="Relatório de Notas por NCM" onClose={onClose} width={440}>
      <div style={{ fontSize: 12.5, color: G.subtle, marginBottom: 14 }}>
        Memo <b style={{ color: G.text }}>{memorando.referencia}</b> — escolha uma nota específica ou o memorando todo.
      </div>
      <label style={{ ...lbl, display: 'block', marginBottom: 16 }}>Nota fiscal
        <select value={sel} onChange={(e) => setSel(e.target.value)} style={inp}>
          <option value="">— Memorando todo ({procs.length} processo{procs.length === 1 ? '' : 's'}) —</option>
          {/* 10/09/2026: lista pelo NÚMERO REAL DA NF-e (nfe_numero), não pelo número do
              processo — os dois só coincidem na 1ª emissão em série 1; numa reemissão (ou
              quando a série 2 entrar) eles divergem, e listar por processo confundiria a
              escolha da nota certa. Sem NF-e emitida ainda, mostra "processo X — sem NF-e". */}
          {procs.map((p: any) => (
            <option key={p.id} value={p.id}>
              {p.nfe_numero ? `NF-e ${p.nfe_numero}` : `Processo ${p.numero} — sem NF-e`} — {p.cliente_nome || 'sem cliente'}
            </option>
          ))}
        </select>
      </label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button data-atalho="fechar" onClick={onClose} style={btnSec}>Cancelar</button>
        <button onClick={() => onEscolher(sel || null)} style={btnPri}><Ico d={I.file} size={14} color="#04231b" /> Gerar relatório</button>
      </div>
    </Modal>
  );
}

// Relatório de Notas Emitidas por NCM — itens do processo agrupados por NCM, com subtotais.
// `processoId` opcional: filtra para as NF(s) de UM processo só (paridade com o legado Delphi,
// que emitia isto só da nota selecionada no grid); ausente, traz o memorando inteiro.
function NcmNotaModal({ memorandoId, processoId, onClose }: { memorandoId: string; processoId?: string | null; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setD(null);
    api.get(`/processos/memorandos/${memorandoId}/ncm-doc`, { params: processoId ? { processo_id: processoId } : {} })
      .then((r) => setD(r.data.data)).catch(() => setD(null));
  }, [memorandoId, processoId]);
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=880,height=1000'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Notas por NCM</title><style>@page{size:A4 portrait;margin:12mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:11px} table{border-collapse:collapse;width:100%} td,th{padding:3px 6px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 300);
  }
  const ed = d?.emit || {};
  const td: React.CSSProperties = { padding: '3px 6px', color: '#222', borderBottom: '1px solid #eee' };
  const hd: React.CSSProperties = { padding: '5px 6px', fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', color: '#06243C', borderBottom: '2px solid #06243C', textAlign: 'left' };
  return (
    <Modal title="Notas Emitidas por NCM" onClose={onClose} width={880}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: G.subtle }}>Itens do processo agrupados por NCM, com subtotais e total da nota.</span>
        <button onClick={imprimir} disabled={!d} style={{ ...btnPri, padding: '8px 14px' }}><Ico d={I.file} size={14} color="#04231b" /> Imprimir</button>
      </div>
      <div style={{ maxHeight: '66vh', overflow: 'auto', background: 'rgba(0,0,0,.25)', borderRadius: 10, padding: 12 }}>
        {!d && <div style={{ padding: 24, textAlign: 'center', color: G.subtle }}>Carregando…</div>}
        {d && (
          <div ref={sheet} style={{ background: '#fff', color: '#111', padding: '34px 40px', fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 11, borderRadius: 4 }}>
            {/* Cabeçalho elegante */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #06243C', paddingBottom: 14 }}>
              <img src="/aduanexp-icon.webp" alt="" width={52} height={52} style={{ display: 'block', flex: 'none' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#06243C' }}>{ed.razao_social || 'EXPORTADORA'}</div>
                <div style={{ fontSize: 10, color: '#444', marginTop: 2 }}>{[ed.endereco, ed.cidade && `${ed.cidade}/${ed.uf}`, ed.cep && `CEP ${ed.cep}`].filter(Boolean).join(' · ')}</div>
                <div style={{ fontSize: 10, color: '#444' }}>{['CNPJ ' + (ed.cnpj || ''), ed.ie && `IE ${ed.ie}`].filter(Boolean).join(' · ')}</div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#06243C' }}>NOTAS POR NCM</div>
                <div style={{ fontSize: 11, fontFamily: mono }}>Memo {d.referencia}</div>
                <div style={{ fontSize: 9, color: '#666' }}>{d.data}</div>
              </div>
            </div>

            <table style={{ marginTop: 14 }}>
              <thead><tr>
                <th style={{ ...hd, width: 70 }}>NF nº</th><th style={{ ...hd, width: 78 }}>Data</th><th style={{ ...hd, width: 40 }}>Unid</th>
                <th style={hd}>Produtos</th><th style={{ ...hd, width: 90, textAlign: 'right' }}>Quant.</th><th style={{ ...hd, width: 100, textAlign: 'right' }}>Total</th>
              </tr></thead>
              <tbody>
                {d.grupos.map((g: any, gi: number) => (
                  <Fragment key={gi}>
                    <tr><td colSpan={6} style={{ padding: '8px 6px 2px', fontWeight: 800, fontFamily: mono, color: '#9A3B26' }}>{g.ncm}</td></tr>
                    {g.itens.map((it: any, ii: number) => (
                      <tr key={ii}>
                        <td style={{ ...td, fontFamily: mono }}>{it.nf}</td>
                        <td style={td}>{it.data}</td>
                        <td style={{ ...td, textAlign: 'center' }}>{it.unidade || 'UN'}</td>
                        <td style={td}>{it.descricao}</td>
                        <td style={{ ...td, textAlign: 'right' }}>{q4(it.quantidade)}</td>
                        <td style={{ ...td, textAlign: 'right' }}>{m2(it.valor_total)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td colSpan={4} style={{ padding: '3px 6px', textAlign: 'right', fontWeight: 700, color: '#06243C', borderTop: '1px solid #ccc' }}>SUB-TOTAL:</td>
                      <td style={{ padding: '3px 6px', textAlign: 'right', fontWeight: 700, color: '#06243C', borderTop: '1px solid #ccc' }}>{q4(g.sub_qtd)}</td>
                      <td style={{ padding: '3px 6px', textAlign: 'right', fontWeight: 700, color: '#06243C', borderTop: '1px solid #ccc' }}>{m2(g.sub_total)}</td>
                    </tr>
                  </Fragment>
                ))}
                <tr>
                  <td colSpan={4} style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 800, color: '#06243C', borderTop: '2px solid #06243C' }}>TOTAL DA NOTA:</td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 800, color: '#06243C', borderTop: '2px solid #06243C' }}>{q4(d.total_qtd)}</td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 800, color: '#06243C', borderTop: '2px solid #06243C' }}>{m2(d.total_valor)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Fechar</button></div>
    </Modal>
  );
}

function EspelhoModal({ processoId, onClose, finalizar }: { processoId: string; onClose: () => void; finalizar?: boolean }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [conf, setConf] = useState(false);
  const [emitRes, setEmitRes] = useState<any>(null); const [emitting, setEmitting] = useState(false);
  useEffect(() => { api.get(`/processos/${processoId}/espelho`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [processoId]);
  async function aprovarEmitir() {
    setEmitting(true); setEmitRes(null);
    try { const r = await api.post(`/processos/${processoId}/emitir-nfe`); setEmitRes(r.data.data); }
    catch (e: any) { setEmitRes({ pronto: false, faltando: [e?.response?.data?.message || 'Erro na checagem de emissão.'] }); }
    finally { setEmitting(false); }
  }
  const f4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1000'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${finalizar ? 'Preview NF-e' : 'Espelho NF-e'}</title><style>@page{size:A4 portrait;margin:8mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:10px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:2px 4px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 300);
  }
  // estilos da folha (papel branco, tom DANFE)
  const cell: React.CSSProperties = { border: '1px solid #999', padding: '2px 5px', color: '#111' };
  const lab: React.CSSProperties = { ...cell, fontSize: 8, color: '#555', background: '#f2f2f2' };
  const th: React.CSSProperties = { ...cell, background: '#eef2f6', fontSize: 8.5, fontWeight: 700, textTransform: 'uppercase' };
  return (
    <Modal title={finalizar ? 'Preview da Nota Fiscal · conferência antes de transmitir' : 'Espelho da NF-e (conferência)'} onClose={onClose} width={940}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: G.subtle }}>{finalizar ? 'Pré-visualização completa da NF-e' : 'Prévia da NF-e'} — confira os dados e valores <b style={{ color: G.muted }}>antes de transmitir</b>. Unitário tributável com 4 casas; total arredondado.</span>
        <button onClick={imprimir} disabled={!d} style={{ ...btnPri, padding: '8px 14px' }}><Ico d={I.file} size={14} color="#04231b" /> Imprimir</button>
      </div>
      <div style={{ maxHeight: '66vh', overflow: 'auto', background: 'rgba(0,0,0,.25)', borderRadius: 10, padding: 12 }}>
        {!d && <div style={{ padding: 24, textAlign: 'center', color: G.subtle }}>Carregando…</div>}
        {d && (
          <div ref={sheet} style={{ background: '#fff', color: '#111', padding: 16, fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 10.5, borderRadius: 4 }}>
            {/* Emitente (preview completo da nota) */}
            {finalizar && d.emit && (<>
              <div style={lab}>EMITENTE</div>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
                <tr><td style={cell}>Razão Social: <b>{d.emit.nome || '—'}</b></td><td style={{ ...cell, width: 200 }}>CNPJ: {d.emit.cnpj || '—'}</td><td style={{ ...cell, width: 150 }}>IE: {d.emit.ie || '—'}</td></tr>
                <tr><td style={cell}>Endereço: {d.emit.endereco || '—'}</td><td style={cell}>Município: {[d.emit.cidade, d.emit.uf].filter(Boolean).join('/') || '—'}</td><td style={cell}>CEP: {d.emit.cep || '—'}</td></tr>
                <tr><td style={cell} colSpan={3}>Fone: {d.emit.fone || '—'} · E-mail: {d.emit.email || '—'}</td></tr>
              </tbody></table>
            </>)}
            {/* Cabeçalho */}
            <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: finalizar ? 8 : 0 }}><tbody>
              {finalizar && (
                <tr>
                  <td style={cell}><div style={{ fontSize: 8, color: '#555' }}>Natureza da Operação</div><b>{d.natureza}</b></td>
                  <td style={{ ...cell, width: 64 }}><div style={{ fontSize: 8, color: '#555' }}>CFOP</div><b>{d.cfop}</b></td>
                  <td style={{ ...cell, width: 62 }}><div style={{ fontSize: 8, color: '#555' }}>Modelo</div>{d.modelo}</td>
                  <td style={{ ...cell, width: 54 }}><div style={{ fontSize: 8, color: '#555' }}>Série</div>{d.serie}</td>
                </tr>
              )}
              <tr>
                <td style={cell}><div style={{ fontSize: 8, color: '#555' }}>Chave NFe</div><span style={{ fontFamily: 'monospace' }}>{d.chave || '— (gerada na emissão) —'}</span></td>
                <td style={{ ...cell, width: 90 }}><div style={{ fontSize: 8, color: '#555' }}>Nota Fiscal</div><b>{d.tipo}</b></td>
                {/* 08/09/2026: quando `numero_projetado` vem true, este número ainda pode mudar —
                    é calculado pela série no instante da leitura, e outra emissão no meio-tempo
                    (inclusive de outro processo da fila) desloca o resultado. Foi exatamente essa
                    projeção não avisada que fez o Amarildo ler "18019" aqui e a nota sair 18018. */}
                <td style={{ ...cell, width: 90, textAlign: 'right' }}>
                  <div style={{ fontSize: 8, color: '#555' }}>Número{d.numero_projetado ? ' (projetado)' : ''}</div>
                  <b style={{ fontSize: 14 }}>{d.numero}</b>
                  {d.numero_projetado && (
                    <div style={{ fontSize: 7.5, color: G.mustard, fontWeight: 400 }}>
                      pode mudar até emitir
                    </div>
                  )}
                </td>
                <td style={{ ...cell, width: 92 }}><div style={{ fontSize: 8, color: '#555' }}>Data Emissão</div>{d.data}</td>
              </tr>
            </tbody></table>
            {/* Destinatário */}
            <div style={{ ...lab, marginTop: 8 }}>DESTINATÁRIO</div>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
              <tr><td style={cell}>Razão Social: <b>{d.dest.nome}</b></td><td style={{ ...cell, width: 200 }}>CNPJ/Doc: {d.dest.doc}</td></tr>
              <tr><td style={cell}>Endereço: {d.dest.endereco || '—'}</td><td style={cell}>CEP: {d.dest.cep || '—'}</td></tr>
              {/* O CÓDIGO do país (cPais) vai ao lado do nome de propósito: em 05/08/2026 o texto
                  dizia "Paraguai" e o código era 2496 (Estados Unidos) — o Siscomex lê o código,
                  e o erro atravessou toda conferência visual justamente por não estar à vista. */}
              <tr><td style={cell} colSpan={2}>Município: {[d.dest.cidade, d.dest.uf].filter(Boolean).join(' / ') || '/'}
                {d.dest.pais ? <> · País: <b>{d.dest.pais}</b></> : null}
                {d.dest_pais_cod ? <span style={{ fontFamily: mono, opacity: .8 }}> (cPais {d.dest_pais_cod})</span> : null}
              </td></tr>
            </tbody></table>
            {/* Itens */}
            <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 8 }}>
              <thead><tr>
                <th style={{ ...th, width: 26 }}>Sq</th><th style={{ ...th, width: 70 }}>Código</th><th style={th}>Descrição</th>
                <th style={{ ...th, width: 66 }}>NCM</th>
                {finalizar && <><th style={{ ...th, width: 50 }}>CFOP</th><th style={{ ...th, width: 44 }}>CST</th></>}
                <th style={{ ...th, width: 34 }}>U.Com</th><th style={{ ...th, width: 64, textAlign: 'right' }}>Qtd Com.</th>
                <th style={{ ...th, width: 34 }}>U.Trib</th><th style={{ ...th, width: 70, textAlign: 'right' }}>Qtd Trib</th>
                <th style={{ ...th, width: 78, textAlign: 'right' }}>Unitário</th><th style={{ ...th, width: 84, textAlign: 'right' }}>Total</th>
              </tr></thead>
              <tbody>
                {d.itens.map((it: any, i: number) => (
                  <tr key={i}>
                    <td style={{ ...cell, textAlign: 'center' }}>{it.sq}</td>
                    <td style={cell}>{it.codigo_fabrica}</td>
                    <td style={cell}>{it.descricao}</td>
                    <td style={{ ...cell, fontFamily: 'monospace' }}>{it.ncm || ''}</td>
                    {finalizar && <><td style={{ ...cell, textAlign: 'center', fontFamily: 'monospace' }}>{d.cfop}</td><td style={{ ...cell, textAlign: 'center' }}>{d.cst}</td></>}
                    <td style={{ ...cell, textAlign: 'center' }}>{it.unidade || ''}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{f4(it.quantidade)}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{it.unidade_tributaria || ''}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{f4(it.quantidade_trib)}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{f4(it.unitario)}</td>
                    <td style={{ ...cell, textAlign: 'right', fontWeight: 600 }}>{m2(it.valor_total)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={cell} colSpan={finalizar ? 7 : 5}></td>
                  <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{f4(d.tot_qcom)}</td>
                  <td style={cell}></td>
                  <td style={{ ...cell, textAlign: 'right', fontWeight: 700, color: '#06243C' }}>{f4(d.tot_qtrib)}</td>
                  <td style={cell} colSpan={2}></td>
                </tr>
              </tbody>
            </table>
            {/* 09/09/2026: bloco "VÍNCULO DE EXPORTAÇÃO (DETEXPORT)" removido do preview a pedido
                do Amarildo — poluía a tela sem ser algo que o operador precise conferir visualmente.
                O envio real do detExport à SEFAZ (que evita a rejeição 701 em exportação indireta)
                continua acontecendo no backend, normalmente — isto era só a EXIBIÇÃO. */}
            {/* Cálculo dos impostos */}
            <div style={{ ...lab, marginTop: 8 }}>CÁLCULO DOS IMPOSTOS</div>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
              {finalizar ? (<>
                <tr>
                  <td style={{ ...cell, textAlign: 'right' }}>BC ICMS<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. ICMS<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>BC ICMS ST<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. ICMS ST<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. IPI<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. Produtos<br /><b>{m2(d.vprod)}</b></td>
                </tr>
                <tr>
                  {/* V. Frete sai sempre 0,00 na NF-e (desde 03/09); o valor contratado continua na aba Volumes. */}
                  <td style={{ ...cell, textAlign: 'right' }}>V. Frete<br /><b>{m2(0)}</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. Seguro<br /><b>{m2(d.seguro)}</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>Desconto<br /><b>{m2(d.desconto)}</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>Outras Desp.<br /><b>{m2(d.outras)}</b></td>
                  <td style={cell}></td>
                  <td style={{ ...cell, textAlign: 'right', background: '#eef7f2' }}>V. TOTAL NOTA<br /><b style={{ fontSize: 13, color: '#06243C' }}>{m2(d.vnf)}</b></td>
                </tr>
              </>) : (
                <tr>
                  <td style={{ ...cell, textAlign: 'right' }}>BC ICMS<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. ICMS<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>BC ST<br /><b>0,00</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>Desconto<br /><b>{m2(d.desconto)}</b></td>
                  <td style={{ ...cell, textAlign: 'right' }}>V. Produtos<br /><b>{m2(d.vprod)}</b></td>
                  <td style={{ ...cell, textAlign: 'right', background: '#eef7f2' }}>V. TOTAL NOTA<br /><b style={{ fontSize: 13, color: '#06243C' }}>{m2(d.vnf)}</b></td>
                </tr>
              )}
            </tbody></table>
            {/* Transportador e volumes */}
            <div style={{ ...lab, marginTop: 8 }}>TRANSPORTADOR E VOLUMES TRANSPORTADOS</div>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
              <tr>
                <td style={cell}><b>{d.transportadora || '—'}</b>{d.transportadora_cnpj ? ` · CNPJ ${d.transportadora_cnpj}` : ''}{d.transportadora_ie ? ` · IE ${d.transportadora_ie}` : ''}</td>
                {/* FRETE POR CONTA — escolha do operador que muda a nota. Destacado porque
                    conferir isso depois de autorizar não adianta mais (pedido do dono, 05/08). */}
                <td style={{ ...cell, width: 260, background: 'rgba(255,210,0,.12)' }}>
                  <span style={{ fontSize: 9.5, letterSpacing: .4, opacity: .75, display: 'block' }}>FRETE POR CONTA</span>
                  <b style={{ color: G.mustard }}>{d.modalidade_frete_label || d.modalidade_frete || '—'}</b>
                </td>
              </tr>
              <tr>
                <td style={cell}>Placas: <b>{d.placas || '—'}</b></td>
                <td style={cell}>Código ANTT (RNTRC): <b>{d.rntrc || '—'}</b></td>
              </tr>
              {/* 09/09/2026: Qtd/Espécie/Marca e Peso B/L destacados a pedido do Amarildo —
                  fonte maior + negrito, é o que ele confere primeiro no preview antes de emitir. */}
              <tr>
                <td style={{ ...cell, fontSize: 13, fontWeight: 700 }}>Qtd: {d.volumes?.quantidade ?? '—'} · Espécie: {d.volumes?.especie || '—'} · Marca: {d.volumes?.marca || '—'}</td>
                <td style={{ ...cell, fontSize: 13, fontWeight: 700 }}>Peso B: {f4(d.volumes?.peso_bruto)} · Peso L: {f4(d.volumes?.peso_liquido)}</td>
              </tr>
              <tr>
                {/* 08/09/2026: campo NUMERAÇÃO da NF-e — a fatura comercial manda sempre que
                    preenchida (nfe-export-payload.ts); a numeração manual da aba Volumes só entra
                    quando não há fatura. Faltava aqui: um processo podia ter fatura vinculada e
                    emitir com outro número (da aba Volumes) sem ninguém perceber antes de autorizar. */}
                <td style={cell} colSpan={2}>
                  {/* 09/09/2026: rótulo corrigido — o campo é a FATURA COMERCIAL (pedido do
                      Amarildo). "Numeração" é só o nome técnico do campo nVol no XML; o que o
                      operador reconhece e confere é a fatura. */}
                  Fatura Comercial: <b>{d.nvol_efetivo || '—'}</b>
                  {d.nvol_origem === 'volumes' && d.numero_fatura === '' && (
                    <span style={{ color: '#888' }}> · vem da aba Volumes (sem fatura vinculada)</span>
                  )}
                  {d.numero_fatura && d.volumes?.numeracao && d.numero_fatura !== d.volumes.numeracao && (
                    <span style={{ color: '#B00', fontWeight: 700 }}> ⚠ aba Volumes tem "{d.volumes.numeracao}" — IGNORADO, prevalece a fatura</span>
                  )}
                </td>
              </tr>
            </tbody></table>
            {/* Dados adicionais */}
            <div style={{ ...lab, marginTop: 8 }}>DADOS ADICIONAIS</div>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}><tbody>
              <tr>
                {/* 22/09/2026: "DUE Nº" mostrava a CHAVE (`chave_due`) em vez do NÚMERO
                    (`numero_due`) — campos separados, digitados em inputs distintos na aba
                    DUE/CRT. Processo com só o número preenchido saía "—" mesmo tendo dado
                    cadastrado. Agora mostra os dois, cada um no seu rótulo. */}
                <td style={cell}>DUE Nº: <b>{d.due || '—'}</b></td>
                <td style={cell}>DUE Chave: {d.chave_due || '—'}</td>
                <td style={cell}>RE: {d.registro || '—'}</td>
                <td style={cell}>CRT Nº: {d.crt || '—'}</td>
              </tr>
              <tr><td style={cell} colSpan={4}>Mem: {d.memorando}</td></tr>
              <tr><td style={cell} colSpan={4}>Conforme NFe nº: {(d.conforme || []).map((c: any) => `${c.numero} (${c.data})`).join(' · ') || '—'}</td></tr>
              {/* O texto da aba "Dados adicionais" do processo (02/09/2026). Ele SEMPRE foi para
                  o XML em infAdic/infCpl, mas o espelho não o mostrava: o operador conferia a
                  nota sem ver o bloco "DA FIRMA" com os dados da indústria — que é o que a
                  aduana lê. `pre-wrap` porque o texto tem quebras de linha que importam:
                  razão social, endereço, CNPJ e IE ficam um por linha no documento impresso. */}
              {d.observacoes && (
                <tr><td style={{ ...cell, whiteSpace: 'pre-wrap', lineHeight: 1.45 }} colSpan={4}>{d.observacoes}</td></tr>
              )}
              {/* UAT 2026-08-01/#6: grupo de exportação — justamente os campos que erraram no
                  incidente de hoje (aduana de saída apontando cidade paraguaia). Linha discreta. */}
              <tr><td style={{ ...cell, fontSize: 9.5, color: G.subtle }} colSpan={4}>UFSaidaPais: {d.grupoExportacao?.ufSaidaPais || '—'} · xLocExporta: {d.grupoExportacao?.xLocExporta || '—'} · xLocDespacho: {d.grupoExportacao?.xLocDespacho || '—'}</td></tr>
            </tbody></table>
          </div>
        )}
      </div>
      {finalizar ? (
        <div style={{ marginTop: 14, borderTop: `1px solid ${G.border}`, paddingTop: 14 }}>
          {emitRes && !emitRes.pronto && (
            <div style={{ background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--id-risco) 40%, transparent)', borderRadius: 8, padding: '10px 12px', marginBottom: 12 }}>
              <div style={{ color: G.red, fontWeight: 700, fontSize: 12.5, marginBottom: 4 }}>Ainda não dá pra emitir:</div>
              <ul style={{ margin: 0, paddingLeft: 18, color: G.muted, fontSize: 12 }}>{emitRes.faltando.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul>
            </div>
          )}
          {emitRes && emitRes.pronto && emitRes.emitida && (
            <div style={{ background: G.accentSoft, border: `1px solid ${G.accentEdge}`, borderRadius: 8, padding: '10px 12px', marginBottom: 12, color: G.accentBright, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>✓ NF-e AUTORIZADA ({emitRes.ambiente}) · cStat {emitRes.codigo}</div>
              <div style={{ fontFamily: mono, fontSize: 12, wordBreak: 'break-all', color: G.muted }}>Chave: {emitRes.chave}</div>
              {/* UAT 05/08/2026: imprimir exigia sair da rotina e procurar a nota em Fiscal → NF-e. */}
              <button type="button" onClick={() => abrirDanfeProcesso(processoId)}
                style={{ ...btnSec, marginTop: 9, padding: '6px 12px', fontSize: 12, borderColor: G.accentEdge, color: G.accentBright }}>
                <Ico d={I.file} size={13} /> Imprimir DANFE
              </button>
            </div>
          )}
          {emitRes && emitRes.pronto && !emitRes.emitida && (
            <div style={{ background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--id-risco) 40%, transparent)', borderRadius: 8, padding: '10px 12px', marginBottom: 12, color: G.red, fontSize: 12.5 }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>{emitRes.status === 'PROCESSANDO' ? 'Em processamento na SEFAZ' : `Rejeitada${emitRes.codigo ? ` (cStat ${emitRes.codigo})` : ''}`}</div>
              <div style={{ color: G.muted }}>{emitRes.motivo || 'Sem detalhe — tente novamente em instantes.'}</div>
              {/* Rejeição de duplicidade (204/539) vira instrução: o texto cru da SEFAZ diz que o
                  número existe, mas não diz o que fazer. Acontece quando um documento sai por
                  outro sistema e queima o número que este contador achava livre. */}
              {emitRes.orientacao && (
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid color-mix(in srgb, var(--id-risco) 30%, transparent)', color: G.text, lineHeight: 1.55 }}>
                  <b>Como resolver:</b> {emitRes.orientacao}
                </div>
              )}
            </div>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: G.muted, cursor: 'pointer', marginBottom: 12 }}>
            <input type="checkbox" checked={conf} onChange={(e) => setConf(e.target.checked)} /> Confiro que o preview da nota está correto e aprovo a emissão.
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button data-atalho="fechar" onClick={onClose} style={btnSec}>{emitRes?.emitida ? 'Fechar' : 'Cancelar'}</button>
            <button onClick={aprovarEmitir} disabled={!conf || emitting || emitRes?.emitida} style={{ ...btnMarca, opacity: (conf && !emitRes?.emitida) ? 1 : .5 }}>{emitRes?.emitida ? '✓ Emitida' : (emitting ? 'Emitindo…' : '✓ Emitir NF-e')}</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Fechar</button></div>
      )}
    </Modal>
  );
}

function ImportarXmlModal({ processoId, direta, onClose, onSaved }: { processoId: string; direta?: boolean; onClose: () => void; onSaved: () => void }) {
  const [xmlText, setXmlText] = useState('');
  const [prev, setPrev] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [pct, setPct] = useState(0);
  const [pctExp, setPctExp] = useState(100);
  const [loading, setLoading] = useState(false);
  const [sv, setSv] = useState(false); const [err, setErr] = useState('');
  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      const buf = rd.result as ArrayBuffer;
      let text = new TextDecoder('utf-8').decode(buf);
      // respeita encoding declarado (NF-e às vezes vem em ISO-8859-1/Windows-1252)
      if (/encoding=["'](iso-8859-1|latin1|windows-1252)["']/i.test(text.slice(0, 200))) {
        try { text = new TextDecoder('iso-8859-1').decode(buf); } catch { /* */ }
      }
      setXmlText(text); setLoading(true); setErr('');
      try {
        // UAT 2026-08-01: manda processo_id p/ o backend comparar o emitente do XML com o
        // fornecedor do memorando deste processo (diagnostico.fornecedor_confere / T2).
        const resp = await api.post('/compras/preview', { xml: text, processo_id: processoId });
        const pv = resp.data.data;          // envelope { success, data } → pega o data interno
        setPrev(pv);
        // 14/08/2026: marca só o que TEM saldo, e a quantidade nunca nasce acima do disponível.
        // Antes vinha tudo marcado em 100% e o operador batia no erro do servidor sem entender.
        const its = (pv.itens || []).map((it: any) => {
          const saldo = Number(it.saldo ?? it.quantidade) || 0;
          return { ...it, saldo, sel: saldo > 0, qtd: Math.min(Number(it.quantidade) || 0, saldo) };
        });
        setItems(its); setPctExp(100);
        // 05/10/2026 — Cosmos (Amarildo), processo 18085: este modal NUNCA lia `margem_padrao`
        // (campo existia na resposta, a tela de Compras já usa, este não usava). O (%) nascia
        // sempre em 0, e vincular o SALDO RESTANTE de uma nota já importada (cenário comum: a
        // nota é grande, um processo pega parte, outro vem buscar o resto depois) era barrado
        // por "informe a margem" — mesmo a nota já tendo margem própria gravada no banco,
        // porque ninguém lia o campo. Backend já prioriza margem da nota (se já importada) sobre
        // o padrão da empresa — aqui só aplica o que ele sugeriu.
        if (Number(pv.margem_padrao) > 0) setPct(Number(pv.margem_padrao));
        if (!its.length) setErr('Nenhum item encontrado neste XML — confira se é uma NF-e modelo 55 (não NFC-e/CT-e/evento).');
        // O caso que derrubou o João: nota já importada e TODOS os itens já vinculados a outro
        // processo. Sem esta mensagem a tela mostra 27 linhas cinzas e nenhuma explicação.
        else if (pv.itens_com_saldo === 0) {
          setErr('Todos os itens desta nota já estão vinculados a outro processo — não há saldo para vincular aqui. '
            + 'Para reaproveitá-los, desvincule-os do processo de origem primeiro (se houver NF-e autorizada, ela precisa ser cancelada antes).');
        }
      } catch (e: any) { setErr(e?.response?.data?.message || 'XML inválido.'); setPrev(null); setItems([]); }
      finally { setLoading(false); }
    };
    rd.readAsArrayBuffer(f);
  }
  // O (%) exportado incide sobre a quantidade COMPRADA, mas nunca pode passar do saldo — senão
  // "100%" numa nota parcialmente consumida volta a gerar o erro do servidor.
  const aplicarPctExp = (p: number) => {
    setPctExp(p);
    setItems((arr) => arr.map((it) => ({
      ...it,
      qtd: Math.min(Number((Number(it.quantidade) * p / 100).toFixed(4)), Number(it.saldo) || 0),
    })));
  };
  const totalSel = items.filter((i) => i.sel).reduce((a, i) => a + (Number(i.qtd) || 0) * Number(i.valor_unitario || 0), 0);
  // Exportação DIRETA (7102): o operador digita o PREÇO DE VENDA por item (ex.: trator a
  // R$ 61.500). Com preço em todos os itens marcados a margem deixa de ser exigida. Na indireta
  // nada disto aparece e a regra da margem obrigatória (UAT 05/08/2026) segue igual.
  const preco = (i: any) => Number(String(i.preco ?? '').replace(',', '.')) || 0;
  const selecionados = items.filter((i) => i.sel && Number(i.qtd) > 0);
  const todosComPreco = !!direta && selecionados.length > 0 && selecionados.every((i) => preco(i) > 0);
  const totalVenda = direta
    ? selecionados.reduce((a, i) => a + (Number(i.qtd) || 0) * (preco(i) > 0 ? preco(i) : Number(i.valor_unitario || 0) * (1 + pct / 100)), 0)
    : totalSel * (1 + pct / 100);
  async function confirmar() {
    const sel = items.filter((i) => i.sel && Number(i.qtd) > 0).map((i) => ({
      numero_item: i.numero_item, quantidade: Number(i.qtd),
      ...(direta && preco(i) > 0 ? { valor_unitario_venda: preco(i) } : {}),
    }));
    if (!sel.length) { setErr('Selecione ao menos um item com quantidade.'); return; }
    // Margem obrigatória (UAT 05/08/2026): 10 notas entraram com o campo zerado sem ninguém
    // perceber — sem margem o valor de venda sai igual ao de compra. O backend também barra.
    if (!(Number(pct) > 0) && !todosComPreco) { setErr(direta ? 'Informe o preço de venda de cada item (ou o (%) de margem).' : 'Informe o (%) de margem — sem ele o valor de venda sai igual ao de compra.'); return; }
    setSv(true); setErr('');
    try {
      const r = await api.post(`/processos/${processoId}/itens/importar-xml`, { xml: xmlText, percentual_acrescimo: pct, itens: sel });
      // A nota podia já estar no estoque com OUTRA margem — nesse caso a importação vale mas o
      // % digitado não foi aplicado, e o operador precisa saber disso antes de emitir.
      const aviso = r.data?.aviso;
      if (aviso) alert(aviso);
      onSaved();
    }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro'); } finally { setSv(false); }
  }
  const GC = direta ? '26px 40px 96px 1fr 70px 70px 110px 130px' : '26px 40px 96px 1fr 70px 70px 110px';
  return (
    <Modal title="Importar XML (puxar nota de entrada)" onClose={onClose} width={direta ? 1010 : 880}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {err && <div style={{ background: 'rgba(249,63,78,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ ...lbl, flex: '1 1 260px' }}>Arquivo XML (NF-e do fabricante)<input type="file" accept=".xml,application/xml,text/xml" onChange={onFile} style={{ ...inp, padding: 7 }} /></label>
          <label style={{ ...lbl, flex: '0 0 110px' }}>(%) Exportado<input type="number" step="any" value={pctExp} onChange={(e) => aplicarPctExp(Number(e.target.value))} style={{ ...inp, fontFamily: mono }} disabled={!items.length} /></label>
          <label style={{ ...lbl, flex: '0 0 100px' }}>(%) Margem {!todosComPreco && <span style={{ color: G.red }}>*</span>}
            <input type="number" step="any" value={pct} onChange={(e) => setPct(Number(e.target.value))}
              style={{ ...inp, fontFamily: mono, borderColor: (Number(pct) > 0 || todosComPreco) ? undefined : G.red }} /></label>
        </div>
        {loading && <div style={{ padding: 16, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Lendo XML…</div>}
        {prev && (
          <>
            <div style={{ fontSize: 12, color: G.subtle }}>
              <b style={{ color: G.muted }}>{prev.emit?.nome}</b> · CNPJ {prev.emit?.cnpj} · NF {prev.numero} · {fmtBRL(prev.valor_produtos)}
              {prev.ja_importada && <span style={{ color: G.mustard, marginLeft: 8 }}>· nota já no estoque (será só vinculada)</span>}
              {prev.entrada_propria && <span style={{ color: G.cyan, marginLeft: 8 }}>· NF-e de entrada própria — fornecedor = vendedor (destinatário da nota)</span>}
            </div>
            {/* UAT 2026-08-01: T2 (fornecedor não confere) e T3 (item fora do CFOP de fim específico)
                são só AVISO — nunca desabilitam a seleção nem o Confirmar (ver diagnosticarNFe). */}
            {prev.diagnostico && !prev.diagnostico.fornecedor_confere && (
              <div style={{ background: 'rgba(245,158,10,.12)', color: G.mustard, padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>
                ⚠️ Emitente desta NF-e (CNPJ {prev.diagnostico.emit_cnpj}) é diferente do fornecedor do memorando (CNPJ {prev.diagnostico.memorando_fornecedor_cnpj}). Misturar fornecedores num processo é permitido — confira se é intencional.
              </div>
            )}
            {/* Em exportação DIRETA (7102) a nota de entrada é compra comum (5102, entrada própria…) —
                "fora de fim específico" é o ESPERADO, então o aviso só vale na indireta. */}
            {!direta && prev.diagnostico?.itens_fora_fim_especifico?.length > 0 && (
              <div style={{ background: 'rgba(245,158,10,.12)', color: G.mustard, padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>
                ⚠️ {prev.diagnostico.itens_fora_fim_especifico.length} item(ns) com CFOP fora de remessa com fim específico (5501/5502/6501/6502) — pode não ser mercadoria destinada à exportação (erro do comprador/fornecedor): {prev.diagnostico.itens_fora_fim_especifico.map((it: any) => `#${it.numero_item} (CFOP ${it.cfop})`).join(', ')}.
              </div>
            )}
            <div style={{ border: `1px solid ${G.border}`, borderRadius: 10, overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, padding: '8px 12px', borderBottom: `1px solid ${G.border}`, fontSize: 12, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle }}>
                <span>✓</span><span>Seq</span><span>Código</span><span>Descrição</span><span style={{ textAlign: 'right' }}>Compra</span><span style={{ textAlign: 'right' }}>Saldo</span><span style={{ textAlign: 'right' }}>Qtd export</span>{direta && <span style={{ textAlign: 'right' }}>Preço venda (un.)</span>}
              </div>
              <div style={{ maxHeight: '40vh', overflowY: 'auto' }}>
                {items.map((it, idx) => {
                  // Sem saldo = não há o que vincular. A linha continua VISÍVEL (o operador precisa
                  // ver que o item existe na nota e por que não pode ir), mas não é selecionável.
                  const semSaldo = !(Number(it.saldo) > 0);
                  return (
                  <div key={idx} title={semSaldo ? 'Sem saldo — esta quantidade já foi vinculada a outro processo.' : undefined}
                    style={{ display: 'grid', gridTemplateColumns: GC, gap: 8, alignItems: 'center', padding: '7px 12px', borderBottom: `1px solid ${G.hairline}`, opacity: it.sel ? 1 : (semSaldo ? .35 : .45) }}>
                    <input type="checkbox" checked={it.sel} disabled={semSaldo} onChange={(e) => setItems((arr) => arr.map((x, i) => i === idx ? { ...x, sel: e.target.checked } : x))} />
                    <span style={{ fontFamily: mono, fontSize: 12, color: G.subtle }}>{it.numero_item}</span>
                    <span style={{ fontFamily: mono, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.codigo_fornecedor}</span>
                    <span style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.descricao}</span>
                    <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: G.subtle }}>{Number(it.quantidade).toLocaleString('pt-BR')}</span>
                    <span style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: semSaldo ? G.red : G.green, fontWeight: 700 }}>
                      {semSaldo ? '0' : Number(it.saldo).toLocaleString('pt-BR')}
                    </span>
                    <span style={{ textAlign: 'right' }}>
                      <input type="number" step="any" value={it.qtd} max={Number(it.saldo) || 0} disabled={!it.sel || semSaldo} onChange={(e) => setItems((arr) => arr.map((x, i) => i === idx ? { ...x, qtd: Math.max(0, Math.min(Number(e.target.value) || 0, Number(x.saldo) || 0)) } : x))} style={{ ...inp, marginTop: 0, padding: '4px 6px', textAlign: 'right', fontFamily: mono }} />
                    </span>
                    {direta && (
                      <span style={{ textAlign: 'right' }}>
                        <input type="number" step="any" min={0} value={it.preco ?? ''} placeholder="0,00" disabled={!it.sel || semSaldo}
                          onChange={(e) => setItems((arr) => arr.map((x, i) => i === idx ? { ...x, preco: e.target.value } : x))}
                          style={{ ...inp, marginTop: 0, padding: '4px 6px', textAlign: 'right', fontFamily: mono }} />
                      </span>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: G.subtle }}>{items.filter((i) => i.sel).length} item(ns) · total venda <b style={{ color: G.green }}>{fmtBRL(totalVenda)}</b></span>
              <div style={{ display: 'flex', gap: 10 }}>
                <button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button>
                <button type="button" onClick={confirmar} disabled={sv} style={btnPri}>{sv ? 'Importando…' : 'Confirmar'}</button>
              </div>
            </div>
          </>
        )}
        {!prev && !loading && <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button data-atalho="fechar" onClick={onClose} style={btnSec}>Cancelar</button></div>}
      </div>
    </Modal>
  );
}


// Ordem operacional do fluxo de exportação (fiscal → aduaneiro → comercial → transporte)
const DOC_ORDEM = ['NFE_EXPORT', 'DUE', 'FATURA_AGREGADA', 'PACKING_LIST', 'CERT_ORIGEM', 'MIC_DTA', 'CRT', 'CONHEC_AQUAV'];
// "Para que serve" em português claro — para o operador defender o checklist com o cliente
const DOC_PARA_QUE: Record<string, string> = {
  NFE_EXPORT: 'Nota fiscal de exportação — o documento fiscal brasileiro da venda ao exterior. Emitida aqui no sistema.',
  DUE: 'Declaração Única de Exportação. Registrada na Receita/Siscomex referenciando a NF-e; é a base do despacho e prova a saída do país (averbação).',
  FATURA_AGREGADA: 'Fatura comercial (Commercial Invoice) — mostra o valor da venda ao importador. Exigida no destino.',
  PACKING_LIST: 'Romaneio de carga — o que vai em cada volume (peso, quantidade). Confere a mercadoria na fronteira.',
  CERT_ORIGEM: 'Certificado de Origem MERCOSUL — comprova a origem brasileira → o importador paga menos imposto no destino (ACE-18 Paraguai, ACE-36 Bolívia).',
  MIC_DTA: 'Manifesto Internacional de Carga + Declaração de Trânsito Aduaneiro — autoriza a carga a cruzar a fronteira por via terrestre.',
  CRT: 'Conhecimento de Transporte Rodoviário internacional — o "contrato de frete" do Mercosul. Emitido pela transportadora.',
  CONHEC_AQUAV: 'Conhecimento de Transporte Aquaviário — equivale ao CRT, mas para a hidrovia (corredor fluvial).',
};

/** Tela inicial (nenhum memorando selecionado): em vez de um cartão vazio, a fila "precisa de você" —
 *  os processos que já têm itens e ainda não têm NF-e de exportação. Clicar abre o processo direto. */
function InicioProcessos({ memos, onAbrir, onAbrirMemo, onFila }: { memos: any[]; onAbrir: (r: any) => void; onAbrirMemo: (m: any) => void; onFila: () => void }) {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { api.get('/processos/pendentes-emissao').then((r) => setRows(r.data.data || [])).catch(() => setRows([])); }, []);
  const linha: React.CSSProperties = { alignItems: 'center', gap: 12, padding: '11px 18px', borderRadius: 0, borderBottom: `1px solid ${G.hairline}`, fontSize: 13 };
  const corta: React.CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
  return (
    <div className="id-cartao" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        {rows && rows.length > 0 && (<>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', borderBottom: `1px solid ${G.border}` }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: G.text, fontFamily: titulo }}>Precisa de você</div>
              <div style={{ fontSize: 12.5, color: G.subtle }}>{rows.length} processo{rows.length > 1 ? 's' : ''} com itens, esperando a NF-e de exportação</div>
            </div>
            <button onClick={onFila} style={{ ...btnSec, padding: '8px 14px' }}><Ico d={I.ship} size={14} /> Fila de Emissão</button>
          </div>
          {rows.map((r) => (
            <button key={r.id} type="button" onClick={() => onAbrir(r)} className="id-menu-item" style={{ ...linha, display: 'grid', gridTemplateColumns: '84px minmax(0,1.2fr) minmax(0,1.2fr) 150px 60px 120px' }}>
              <span style={{ fontFamily: mono, fontWeight: 700 }}>{r.memorando_ref}</span>
              <span style={{ ...corta, color: G.muted }} title={r.fornecedor_nome}>{r.fornecedor_nome}</span>
              <span style={{ ...corta, fontWeight: 600 }} title={r.cliente_nome}>{r.cliente_nome}</span>
              <span style={{ ...corta, color: G.subtle, fontSize: 12.5 }}>{r.corredor_nome || '—'}</span>
              <span style={{ color: G.subtle, fontSize: 12.5 }}>{r.itens} it.</span>
              <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(r.total_nota)}</span>
            </button>
          ))}
        </>)}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', borderBottom: `1px solid ${G.border}`, borderTop: rows && rows.length > 0 ? `1px solid ${G.border}` : 'none' }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: G.text, fontFamily: titulo }}>Memorandos</div>
            <div style={{ fontSize: 12.5, color: G.subtle }}>
              {rows === null ? 'Carregando…' : rows.length === 0 ? 'Nenhum processo esperando NF-e — tudo em dia. Escolha um memorando para abrir.' : 'Escolha um memorando para ver os processos.'}
            </div>
          </div>
          {rows && rows.length === 0 && <button onClick={onFila} style={{ ...btnSec, padding: '8px 14px' }}><Ico d={I.ship} size={14} /> Fila de Emissão</button>}
        </div>
        {memos.map((m) => (
          <button key={m.id} type="button" onClick={() => onAbrirMemo(m)} className="id-menu-item" style={{ ...linha, display: 'grid', gridTemplateColumns: '84px 92px minmax(0,1fr) 72px 130px' }}>
            <span style={{ fontFamily: mono, fontWeight: 700 }}>{m.referencia}</span>
            <span style={{ color: G.subtle, fontSize: 12.5 }}>{dBR(m.data)}</span>
            <span style={{ ...corta, fontWeight: 600 }} title={m.fornecedor_nome}>{nomeProprio(m.fornecedor_nome)}</span>
            <span className="id-situ id-situ--neutra" style={{ height: 22, justifySelf: 'start' }}>{m.processos} proc.</span>
            <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{Number(m.valor) > 0 ? fmtBRL(m.valor) : '—'}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ProcessosHubPage() {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [q, setQ] = useState('');
  const [memos, setMemos] = useState<any[]>([]);
  const [kpis, setKpis] = useState<any>({});
  const [selMemo, setSelMemo] = useState<any>(null);
  const [memoDoc, setMemoDoc] = useState<any>(null);
  const [ncmDoc, setNcmDoc] = useState<any>(null);
  // 10/09/2026: no legado Delphi este relatório saía só da nota SELECIONADA no grid. A rotina
  // aqui é geral (memorando inteiro) — em vez de duplicá-la, pergunta antes: uma nota específica
  // ou o memorando todo. `ncmFiltro` guarda o memorando escolhido, aberto neste modal de filtro.
  const [ncmFiltro, setNcmFiltro] = useState<any>(null);
  const [procs, setProcs] = useState<any[]>([]);
  const [loadingP, setLoadingP] = useState(false);
  const [selProc, setSelProc] = useState<string | null>(null);
  const [proc, setProc] = useState<any>(null);
  const [modal, setModal] = useState<'' | 'memo' | 'proc'>('');
  const [editMemo, setEditMemo] = useState<any>(null);
  const [hoverMemo, setHoverMemo] = useState<string | null>(null);
  const [excluindoMemo, setExcluindoMemo] = useState<any>(null);
  const [filtroMemo, setFiltroMemo] = useState<'andamento' | 'atencao' | 'todos'>('andamento');
  const soAndamento = filtroMemo !== 'todos'; // "Atenção" é um recorte da lista em andamento, feito aqui na tela
  const [proximoNumero, setProximoNumero] = useState(0);
  // Fila de emissão (06/10/2026) — pedido do Amarildo: 14 notas de fornecedores diferentes
  // num dia, sem trocar de memorando a cada uma.
  const [fila, setFila] = useState(false);
  const abrirRef = useRef<string | null>(null); // processo a abrir assim que a lista do memorando carregar
  const [fornecedores, setFornecedores] = useState<Opt[]>([]); const [clientes, setClientes] = useState<Opt[]>([]); const [corredores, setCorredores] = useState<any[]>([]); const [incoterms, setIncoterms] = useState<Opt[]>([]); const [funcionarios, setFuncionarios] = useState<any[]>([]);

  function loadMemos(silencioso?: unknown) {
    api.get('/processos/memorandos', { params: { ano, q, andamento: soAndamento ? 1 : 0 } }).then((r) => {
      const lista = r.data.data.memorandos || [];
      setMemos(lista); setKpis(r.data.data.kpis || {}); setProximoNumero(r.data.data.proximo_numero || 0);
      // 22/09/2026: busca por Nº de processo/NF-e (número puro) — se achou exatamente 1
      // memorando, seleciona direto (o operador não precisa clicar de novo pra ver o processo).
      if (silencioso !== true && /^\d+$/.test(q.trim()) && lista.length === 1) setSelMemo(lista[0]);
    }).catch(() => {});
  }
  useEffect(() => { const t = setTimeout(loadMemos, 200); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [ano, q, soAndamento]);
  // Contagem de cada aba. Com "Todos" carregado dá para contar as três; nas outras, a lista já vem só em andamento.
  const emAndamento = (m: any) => (Number(m.processos) || 0) === 0 || (Number(m.exportados) || 0) < (Number(m.processos) || 0);
  const contaAba = (k: 'andamento' | 'atencao' | 'todos'): number | null => {
    if (k === 'todos') return filtroMemo === 'todos' ? memos.length : (kpis.memorandos ?? null);
    const base = filtroMemo === 'todos' ? memos.filter(emAndamento) : memos;
    return k === 'atencao' ? base.filter((m) => resumoMemorando(m).atencao).length : base.length;
  };
  const memosVis = filtroMemo === 'atencao' ? memos.filter((m) => resumoMemorando(m).atencao) : memos;
  function loadRefs() {
    api.get('/cadastros/fornecedores').then((r) => setFornecedores(r.data.data || [])).catch(() => {});
    api.get('/cadastros/clientes').then((r) => setClientes(r.data.data || [])).catch(() => {});
    api.get('/ref/corredores').then((r) => setCorredores(r.data.data || [])).catch(() => {});
    api.get('/ref/incoterms').then((r) => setIncoterms(r.data.data || [])).catch(() => {});
    api.get('/cadastros/usuarios').then((r) => setFuncionarios(r.data.data || [])).catch(() => {});
  }
  useEffect(() => { loadRefs(); }, []);
  // Pedido vindo do Painel: acha o memorando do processo (a busca por número ignora ano e andamento) e abre.
  const raizRef = useRef<HTMLDivElement>(null);
  /** Devolve true quando vai abrir o pedido. Com janela ou editor aberto na tela não troca de
   *  memorando: o que está sendo digitado iria para o memorando errado ou se perderia. */
  function abrirPedido() {
    const id = pegarProcessoPedido();
    if (!id) return false;
    if (raizRef.current?.querySelector('[style*="position: fixed"], [data-form-aba]')) {
      alert('Há uma janela aberta em Processos. Feche-a e clique de novo em "Abrir processo" no Painel.');
      return false;
    }
    irAoProcesso(id);
    return true;
  }
  async function irAoProcesso(id: string) {
    try {
      const p = (await api.get(`/processos/${id}`)).data.data;
      const r = await api.get('/processos/memorandos', { params: { q: String(p.numero) } });
      const memo = (r.data.data.memorandos || []).find((m: any) => m.id === p.memorando_id);
      if (!memo) return;
      abrirRef.current = id;
      setSelMemo(memo);
    } catch { /* processo excluído nesse meio-tempo: a tela fica como está */ }
  }
  useEffect(() => { abrirPedido(); }, []);
  // Voltou para a aba: atualiza as listas e o processo aberto SEM perder o memorando e o processo selecionados.
  useRecarregarAoVoltar(() => {
    loadMemos(true); loadRefs();
    if (abrirPedido()) return;   // vai trocar de memorando: não recarregar o antigo por cima
    if (selMemo) api.get('/processos', { params: { memorando_id: selMemo.id } }).then((r) => setProcs(r.data.data || [])).catch(() => {});
    if (selProc) api.get(`/processos/${selProc}`).then((r) => setProc(r.data.data))
      .catch((e) => { if (e?.response?.status === 404) { setSelProc(null); setProc(null); } });
  });
  useEffect(() => {
    if (!selMemo) { setProcs([]); return; }
    setLoadingP(true); setSelProc(null); setProc(null);
    api.get('/processos', { params: { memorando_id: selMemo.id } }).then((r) => { setProcs(r.data.data || []); if (abrirRef.current) { setSelProc(abrirRef.current); abrirRef.current = null; } }).catch(() => {}).finally(() => setLoadingP(false));
  }, [selMemo]);
  useEffect(() => { if (!selProc) { setProc(null); return; } api.get(`/processos/${selProc}`).then((r) => setProc(r.data.data)).catch(() => {}); }, [selProc]);

  function reloadAll() { loadMemos(); if (selMemo) api.get('/processos', { params: { memorando_id: selMemo.id } }).then((r) => setProcs(r.data.data || [])); }
  async function excluirMemo(m: any) {   // a confirmação é feita no próprio cartão do memorando
    setExcluindoMemo(null);
    try {
      await api.delete(`/processos/memorandos/${m.id}`);
      if (selMemo?.id === m.id) { setSelMemo(null); setSelProc(null); setProc(null); }
      loadMemos();
    } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  const kpiChip = (label: string, value: string, color: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1, padding: '6px 14px', borderLeft: `2px solid ${color}` }}>
      <span style={{ fontSize: 18, fontWeight: 500, color: '#fff', fontFamily: titulo }}>{value}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--id-texto-3)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{label}</span>
    </div>
  );

  return (
    <div ref={raizRef} className="id-raiz" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Hero — identidade nova: fios, grade de pontos e "+" (estáticos). Mesmos controles de sempre. */}
      <div className="id-hero" style={{ padding: '16px 28px' }}>
        <FotoHero img="processos.webp" tom="abismo" forte />
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo" style={{ letterSpacing: '.16em' }}>Memorando → Processo</div>
            <h1 style={{ margin: '2px 0 0', fontSize: 26, fontWeight: 700, color: '#fff', fontFamily: titulo, letterSpacing: '-.01em', whiteSpace: 'nowrap' }}>Processos <span style={{ fontWeight: 400, fontSize: 18, color: 'var(--id-texto-2)' }}>de Exportação</span></h1>
          </div>
          {/* Exercício stepper */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginLeft: 8, border: '1px solid var(--id-contorno)', borderRadius: 999, padding: 2 }}>
            <button onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior" style={{ ...btnSec, border: 'none', padding: '5px 8px', color: 'var(--id-texto-2)' }}><Ico d={I.chevL} size={15} /></button>
            <span style={{ fontFamily: mono, fontSize: 14, fontWeight: 600, color: '#fff', minWidth: 46, textAlign: 'center' }}>{ano}</span>
            <button onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano" style={{ ...btnSec, border: 'none', padding: '5px 8px', color: 'var(--id-texto-2)' }}><Ico d={I.chevR} size={15} /></button>
          </div>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
            <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--id-texto-3)', display: 'flex' }}><Ico d={I.search} size={15} /></span>
            {/* 22/09/2026: busca agora também aceita Nº de processo ou Nº de NF-e (número puro) —
                acha o memorando pai e ignora o filtro de ano/andamento nesse caso. */}
            <input data-atalho="busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Fornecedor / referência / Nº processo / Nº NF-e…" style={{ width: '100%', boxSizing: 'border-box', padding: '9px 14px 9px 36px', borderRadius: 999, border: '1px solid var(--id-contorno)', background: 'rgb(4 17 19 / .55)', color: '#fff', fontSize: 13, outline: 'none' }} />
          </div>
          {/* KPIs */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
            {kpiChip('Memorandos', String(kpis.memorandos ?? 0), 'var(--id-texto-2)')}
            {kpiChip('Processos', String(kpis.processos ?? 0), 'var(--id-ok)')}
            {kpiChip('Exportado', fmtBRL(kpis.valor), 'var(--id-teal-vivo)')}
            {kpiChip('Peso', fmtPeso(Number(kpis.peso || 0)), 'var(--id-fio)')}
          </div>
          <button onClick={() => setFila(true)} title="Lançar o nº da nota e emitir vários processos em sequência, de qualquer fornecedor" style={{ ...btnSec, color: '#fff' }}><Ico d={I.ship} size={14} /> Fila de Emissão</button>
          <button data-atalho="novo2" onClick={() => { setEditMemo(null); setModal('memo'); }} style={btnPri}><Ico d={I.plus} size={15} /> Novo Memorando</button>
        </div>
      </div>

      {/* Corpo master-detail */}
      <div style={{ flex: 1, minHeight: 0, width: '100%', padding: '18px 28px', boxSizing: 'border-box', display: 'flex', gap: 16, alignItems: 'stretch', overflow: 'hidden' }}>
        {/* Rail Memorandos — some com um processo aberto (11/12/2026): ninguém troca de memorando no meio da edição,
            e a ficha ganha a largura toda. "Fechar" traz o rail de volta. */}
        <div className="id-cartao" style={{ flex: '0 0 300px', overflow: 'hidden', display: selProc ? 'none' : 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '11px 10px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap' }} role="group" aria-label="Filtro de memorandos">
            {([['andamento', 'Andamento', 'Memorandos com processo ainda sem DU-E'], ['atencao', 'Atenção', 'Com NF-e recusada ou prazo do fim específico curto'], ['todos', 'Todos', 'Inclui os já exportados']] as const).map(([k, rot, dica]) => (
              <button key={k} type="button" className="id-pil" aria-pressed={filtroMemo === k} title={dica} onClick={() => setFiltroMemo(k)} style={{ height: 26, padding: '0 7px', fontSize: 12, whiteSpace: 'nowrap', flex: 'none' }}>
                {rot}{contaAba(k) != null && <span style={{ opacity: .7, marginLeft: 4 }}>{contaAba(k)}</span>}
              </button>
            ))}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {memosVis.length === 0 && <div style={{ padding: 28, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>{filtroMemo === 'atencao' ? `Nenhum memorando pedindo atenção em ${ano}.` : soAndamento ? `Nenhum memorando em andamento em ${ano}.` : `Nenhum memorando em ${ano}.`}</div>}
            {memosVis.map((m) => {
              const rs = resumoMemorando(m);
              const on = selMemo?.id === m.id;
              const showAct = hoverMemo === m.id || on;
              const iconBtn: React.CSSProperties = { display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: 99, border: `1px solid ${G.border}`, background: 'var(--id-cartao)', cursor: 'pointer' };
              return (
                <div key={m.id} onClick={() => setSelMemo(selMemo?.id === m.id ? null : m)} title={selMemo?.id === m.id ? 'Clique de novo para voltar à visão geral' : undefined} onMouseEnter={() => setHoverMemo(m.id)} onMouseLeave={() => setHoverMemo(null)} style={{ position: 'relative', cursor: 'pointer', padding: '11px 14px', borderLeft: `3px solid ${on ? G.accent : 'transparent'}`, borderBottom: `1px solid ${G.hairline}`, background: on ? G.accentSoft : 'transparent' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 13, color: on ? G.accentBright : G.text }}>{m.referencia}</span>
                    <span style={{ fontSize: 12, color: G.subtle }}>{dBR(m.data)}</span>
                  </div>
                  <div style={{ fontSize: 12, color: G.muted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: 4 }}>{nomeProprio(m.fornecedor_nome)}</div>
                  {m.fornecedor_cnpj && <div title="CNPJ do fornecedor do memorando" style={{ fontSize: 11, color: G.subtle, fontFamily: mono, marginTop: 1 }}>{fmtCnpj(m.fornecedor_cnpj)}</div>}
                  <div style={{ display: 'flex', gap: 7, marginTop: 7, alignItems: 'center', fontSize: 12, color: G.subtle, whiteSpace: 'nowrap' }}>
                    {rs.total > 0 ? (<>
                      <span className="idt-segs" aria-hidden="true" title={`${rs.exportados} exportado(s), ${rs.recusadas} recusado(s), ${rs.transmitindo} transmitindo, de ${rs.total}`}>
                        {Array.from({ length: Math.min(rs.total, 12) }, (_, i) => <i key={i} className={i < rs.exportados ? 'ok' : i < rs.exportados + rs.recusadas ? 'risco' : i < rs.exportados + rs.recusadas + rs.transmitindo ? 'curso' : ''} />)}
                      </span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{rs.exportados} de {rs.total} exportado{rs.exportados === 1 ? '' : 's'}</span>
                    </>) : <span>sem processos</span>}
                    {Number(m.valor) > 0 && <span style={{ marginLeft: 'auto', flex: 'none' }}>{fmtBRL(m.valor)}</span>}
                  </div>
                  {rs.avisos.length > 0 && (
                    <div className={rs.avisos.some((x) => x.tom === 'risco') ? 'idt-t-risco' : 'idt-t-aviso'} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, fontWeight: 600 }}>
                      <Ic nome="alerta" size={13} /><span>{rs.avisos.map((x) => x.texto).join(' · ')}</span>
                    </div>
                  )}
                  {/* Ações do memorando — aparecem no hover/seleção, no canto direito */}
                  <div style={{ position: 'absolute', top: 8, right: 10, display: 'flex', gap: 5, opacity: showAct ? 1 : 0, transition: 'opacity .15s', pointerEvents: showAct ? 'auto' : 'none' }}>
                    <button title="Editar memorando" onClick={(e) => { e.stopPropagation(); setEditMemo(m); setModal('memo'); }} style={{ ...iconBtn, color: G.muted }}><Ico d={I.edit} size={13} /></button>
                    <button title="Excluir memorando" onClick={(e) => { e.stopPropagation(); setExcluindoMemo(m.id); }} style={{ ...iconBtn, color: G.red, borderColor: 'rgba(249,63,78,.4)' }}><Ico d={I.trash} size={13} /></button>
                  </div>
                  {excluindoMemo === m.id && (
                    <div role="group" aria-label={`Excluir o memorando ${m.referencia}?`} onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8, cursor: 'default', fontSize: 12.5, fontWeight: 600, color: G.text }}>
                      Excluir o memorando {m.referencia}?
                      <button type="button" onClick={() => excluirMemo(m)} className="id-btn id-btn--compacto" style={{ background: G.red, borderColor: G.red, color: '#fff' }}>Sim</button>
                      <button type="button" autoFocus onClick={() => setExcluindoMemo(null)} className="id-btn id-btn--sec id-btn--compacto">Não</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Main */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'hidden' }}>
          {!selMemo ? (
            <InicioProcessos memos={memos} onAbrirMemo={setSelMemo} onFila={() => setFila(true)} onAbrir={(r) => {
              abrirRef.current = r.id;
              const m = memos.find((x) => x.id === r.memorando_id);
              setSelMemo(m || { id: r.memorando_id, referencia: r.memorando_ref, fornecedor_nome: r.fornecedor_nome });
            }} />
          ) : (
            <>
              {/* Processos do memorando — oculto quando um processo está aberto (detalhe) ou em criação (modal) */}
              {!proc && modal !== 'proc' && (
              <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', borderBottom: `1px solid ${G.border}` }}>
                  <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                    <div style={{ fontSize: 18, fontWeight: 700, color: G.text, fontFamily: titulo }}>Memo {selMemo.referencia} · {selMemo.fornecedor_nome}{selMemo.fornecedor_cnpj ? <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 500, color: G.muted }}> · CNPJ {fmtCnpj(selMemo.fornecedor_cnpj)}</span> : null}</div>
                    <div style={{ fontSize: 12, color: G.subtle }}>{selMemo.funcionario_nome ? `Funcionário: ${selMemo.funcionario_nome} · ` : ''}Processos relativos ao memorando</div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {/* Volta para a visão geral (fila "Precisa de você" + todos os memorandos). Clicar de novo no memorando marcado faz o mesmo. */}
                    <button type="button" onClick={() => { setSelMemo(null); setSelProc(null); setProc(null); }} title="Voltar à visão geral de todos os memorandos" style={{ ...btnSec, padding: '8px 14px' }}><Ico d={I.x} size={14} /> Visão geral</button>
                    <button onClick={() => setMemoDoc(selMemo)} title="Imprimir o Memorando de Exportação (consolida os processos)" style={{ ...btnSec, padding: '8px 14px' }}><Ico d={I.file} size={14} /> Memorando Export.</button>
                    <button onClick={() => setNcmFiltro(selMemo)} title="Relatório de itens por NCM — de uma nota ou do memorando todo" style={{ ...btnSec, padding: '8px 14px' }}><Ico d={I.file} size={14} /> NCM por Nota</button>
                    <button data-atalho="novo" onClick={() => setModal('proc')} style={{ ...btnPri }}><Ico d={I.plus} size={14} /> Novo Processo</button>
                  </div>
                </div>
                <DataGrid
                  rows={procs} loading={loadingP} rowKey={(p: any) => p.id} actionsWidth={64} fill emptyText="Sem processos neste memorando."
                  columns={[
                    // 11/12/2026 — linha em duas camadas (amostra aprovada): o principal em cima, o apoio embaixo.
                    { key: 'numero', label: 'Processo', width: 132, sortValue: (p: any) => Number(p.numero), render: (p: any) => {
                      const n = p.nfe_numero ?? p.numero_nota;
                      return <><span className="idt-c1 idt-num">{p.numero}</span><span className="idt-c2">{dBR(p.data).slice(0, 5)} · {n ? <span className={p.nfe_numero ? 'idt-t-ok' : undefined}>NF-e {n}{p.nfe_numero ? ' ✓' : ''}</span> : 'sem NF-e'}</span></>;
                    } },
                    { key: 'cliente_nome', label: 'Cliente (importador)', width: 250, render: (p: any) => <><span className="idt-c1" style={{ fontWeight: 600, color: G.text }} title={p.cliente_nome}>{nomeProprio(p.cliente_nome) || '—'}</span><span className="idt-c2" title={p.corredor_nome || ''}>{p.corredor_nome ? <><Ico d={p.modal_padrao === 'FLUVIAL' ? I.ship : I.route} size={12} color={G.cyan} />{p.corredor_nome}</> : '—'}</span></> },
                    { key: 'placa_cavalo', label: 'Veículo', width: 132, sortValue: (p: any) => p.placa_cavalo || '', render: (p: any) => {
                      const todas = [p.placa_cavalo, p.placa_reboque, p.placa_semi].filter(Boolean);
                      return todas.length ? <span title={todas.join(' + ')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Placa placa={todas[0]} tamanho="p" />{todas.length > 1 && <span style={{ fontSize: 12, fontWeight: 600, color: G.muted }}>+{todas.length - 1}</span>}</span> : <span style={{ color: G.subtle }}>—</span>;
                    } },
                    { key: 'andamento', label: 'Andamento', width: 268, noTruncate: true, sortValue: (p: any) => etapasDaLinha(p).filter((x) => x === 'ok').length, render: (p: any) => <Trilha est={etapasDaLinha(p)} concluido={exportadoDaLinha(p)} /> },
                    { key: 'situacao', label: 'Situação', width: 230, sortValue: (p: any) => situacaoDaLinha(p).texto, render: (p: any) => {
                      const st = situacaoDaLinha(p);
                      return <><span className={`id-situ id-situ--${st.tom}`}>{st.icone ? <Ic nome={st.icone} size={12} /> : <span className="id-ponto" />}{st.texto}</span><span className="idt-c2" title={st.motivo}>{st.motivo}</span></>;
                    } },
                    { key: 'prazo', label: 'Prazo', width: 124, sortValue: (p: any) => calcPrazo(p.dias_nota_antiga, exportadoDaLinha(p))?.ordem ?? 100000, render: (p: any) => {
                      const pz = calcPrazo(p.dias_nota_antiga, exportadoDaLinha(p));
                      if (!pz) return <span style={{ color: G.subtle }} title="Sem nota de compra vinculada: não há de onde contar o prazo">—</span>;
                      return <span title={DICA_PRAZO} className={pz.tom ? `idt-t-${pz.tom}` : undefined}><span className="idt-c1" style={{ fontWeight: 600 }}>{pz.texto}</span>{pz.sub && <span className="idt-prazo-barra"><i><b style={{ width: `${pz.pct}%` }} /></i><span>{pz.sub}</span></span>}</span>;
                    } },
                    { key: 'total_nota', label: 'Valor', width: 124, align: 'right', sortValue: (p: any) => Number(p.total_nota), render: (p: any) => {
                      const kg = Number(p.peso) || 0;
                      return <><span className="idt-c1" style={{ fontWeight: 600, color: 'var(--id-forte)' }}>{Number(p.total_nota) ? fmtBRL(p.total_nota) : '—'}</span><span className="idt-c2">{kg >= 1000 ? `${(kg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t` : kg > 0 ? `${kg.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg` : ''}</span></>;
                    } },
                  ]}
                  acoes={(p: any) => [{ titulo: 'Abrir o processo', icone: <Ico d={I.chevR} size={15} />, onClick: () => setSelProc(p.id) }]}
                />
                {/* Rodapé da lista (amostra): totais do memorando e a dica de ordenação. */}
                <div style={{ flex: 'none', display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 16px', borderTop: '1px solid var(--id-fio)', fontSize: 12, color: 'var(--id-texto-3)' }}>
                  <span><b style={{ color: 'var(--id-forte)' }}>{procs.length} {procs.length === 1 ? 'processo' : 'processos'}</b> · <b style={{ color: 'var(--id-forte)' }}>{fmtBRL(procs.reduce((t: number, p: any) => t + (Number(p.total_nota) || 0), 0))}</b></span>
                  <span>Clique no título para ordenar · Shift+clique soma outro critério · arraste a borda para ajustar a largura</span>
                </div>
              </div>
              )}

              {/* Detalhe do processo — "tudo num lugar" (só a grade de itens rola) */}
              {proc && (
                <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <ProcessoDetalhe proc={proc} onClose={() => { setSelProc(null); setProc(null); }} /* UAT 01/08: recarregava SÓ o processo aberto — o grid do memorando e os KPIs do topo
                     ficavam com o retrato anterior (vincular item mudava o total no banco e a lista
                     seguia mostrando R$ 0,00). Número certo no banco e errado na tela corrói a
                     confiança do operador mais rápido que bug de verdade. reloadAll() já atualiza
                     memorandos + lista; não fecha o processo aberto (o reset de selProc mora no
                     efeito de [selMemo], que não dispara aqui). */
                  onReload={() => { api.get(`/processos/${proc.id}`).then((r) => setProc(r.data.data)); reloadAll(); }} onDeleted={() => { setSelProc(null); setProc(null); reloadAll(); }} />
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {modal === 'memo' && <MemorandoModal editing={editMemo} fornecedores={fornecedores} funcionarios={funcionarios} proximoNumero={proximoNumero} onClose={() => setModal('')} onSaved={(m) => { setModal(''); loadMemos(); setSelMemo((cur: any) => (editMemo && cur?.id === m.id) ? m : (editMemo ? cur : m)); }} />}
      {modal === 'proc' && selMemo && <NovoProcessoModal memo={selMemo} clientes={clientes} corredores={corredores} incoterms={incoterms} onClose={() => setModal('')} onSaved={() => { setModal(''); reloadAll(); }} />}
      {memoDoc && <MemorandoExportModal memorandoId={memoDoc.id} onClose={() => setMemoDoc(null)} />}
      {ncmFiltro && (
        <NcmFiltroModal
          memorando={ncmFiltro} procs={procs}
          onClose={() => setNcmFiltro(null)}
          onEscolher={(processoId) => { setNcmDoc({ memorandoId: ncmFiltro.id, processoId }); setNcmFiltro(null); }}
        />
      )}
      {ncmDoc && <NcmNotaModal memorandoId={ncmDoc.memorandoId} processoId={ncmDoc.processoId} onClose={() => setNcmDoc(null)} />}
      {fila && <FilaEmissaoModal onClose={() => setFila(false)} />}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════
// FILA DE EMISSÃO (06/10/2026) — pedido do Amarildo: 14 notas de fornecedores diferentes num
// dia só. A tela por memorando obriga trocar de fornecedor a cada nota para achar o processo e
// digitar o nº. Aqui a lista junta os processos prontos para emitir de QUALQUER memorando —
// digita o nº inline, abre o MESMO Espelho/emissão de sempre (não pula a conferência, que é
// fato fiscal) e, ao emitir, a linha some da fila e ele segue para a próxima sem sair da tela.
function FilaEmissaoModal({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [espelhoId, setEspelhoId] = useState<string | null>(null);

  function load() {
    setLoading(true);
    api.get('/processos/pendentes-emissao').then((r) => setRows(r.data.data || [])).catch(() => setRows([])).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);

  function setNumero(id: string, v: string) { setRows((a) => a.map((r) => r.id === id ? { ...r, numero_nota: v } : r)); }

  async function salvarNumero(r: any) {
    setSalvandoId(r.id);
    try { await api.patch(`/processos/${r.id}/numero-nota`, { numero_nota: r.numero_nota }); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro ao salvar o número.'); }
    finally { setSalvandoId(null); }
  }

  // Ao fechar o Espelho, recarrega a fila: se emitiu, o processo sai da lista (já tem NF-e
  // autorizada/processando); se só conferiu e voltou, continua ali para o Amarildo seguir editando.
  function fecharEspelho() { setEspelhoId(null); load(); }

  return (
    <Modal title="Fila de Emissão · todos os fornecedores" onClose={onClose} width={960}>
      <div style={{ fontSize: 12, color: G.subtle, marginBottom: 12, lineHeight: 1.5 }}>
        Processos prontos para emitir, de todos os memorandos. Informe o nº da nota (espelho) de cada um e abra o
        Espelho para conferir e emitir — sem precisar trocar de fornecedor a cada nota.
      </div>
      {loading && <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Carregando…</div>}
      {!loading && rows.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center', color: G.subtle, fontSize: 12.5 }}>Nenhum processo pendente de emissão agora.</div>
      )}
      {!loading && rows.length > 0 && (
        <div style={{ maxHeight: '60vh', overflowY: 'auto', border: `1px solid ${G.border}`, borderRadius: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1.4fr 140px 110px', gap: 8, padding: '8px 12px', borderBottom: `1px solid ${G.border}`, fontSize: 12, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle, position: 'sticky', top: 0, background: 'var(--ae-head-solid)' }}>
            <span>Processo</span><span>Fornecedor</span><span>Cliente</span><span>Nº Nota</span><span></span>
          </div>
          {rows.map((r, idx) => (
            <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1.4fr 140px 110px', gap: 8, alignItems: 'center', padding: '7px 12px', borderBottom: `1px solid ${G.hairline}`, background: idx % 2 ? 'rgba(255,255,255,.015)' : 'transparent' }}>
              <span style={{ fontFamily: mono, fontWeight: 700, fontSize: 12.5, color: G.text }}>{r.numero}</span>
              <span style={{ fontSize: 12, color: G.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.fornecedor_nome}>{r.fornecedor_nome}</span>
              <span style={{ fontSize: 12, color: G.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.cliente_nome}>{r.cliente_nome}</span>
              <input
                value={r.numero_nota || ''} placeholder={`sugestão: ${r.numero}`}
                onChange={(e) => setNumero(r.id, e.target.value)}
                onBlur={() => salvarNumero(r)}
                style={{ ...inp, margin: 0, padding: '5px 8px', fontFamily: mono, fontSize: 12 }}
              />
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                {salvandoId === r.id
                  ? <span style={{ fontSize: 12, color: G.subtle }}>salvando…</span>
                  : <button onClick={() => setEspelhoId(r.id)} style={{ ...btnSec, padding: '5px 10px', fontSize: 12 }}><Ico d={I.eye} size={13} /> Espelho</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {espelhoId && <EspelhoModal processoId={espelhoId} finalizar onClose={fecharEspelho} />}
    </Modal>
  );
}

type ItemMenu = { label: string; icon: string; onClick?: () => void };
/** Menu suspenso que abre PARA CIMA (vive na barra de baixo do detalhe). Item sem `onClick` aparece apagado, com "em breve". */
function MenuImprimir({ itens }: { itens: ItemMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setAberto(false); } };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} style={{ ...btnSec, padding: '8px 14px' }}>
        <Ico d={I.file} size={14} /> Imprimir <span aria-hidden="true">▾</span>
      </button>
      {aberto && (
        <div role="menu" style={{ position: 'absolute', left: 0, bottom: 'calc(100% + 6px)', zIndex: 60, minWidth: 240, padding: 6, borderRadius: 12, border: `1px solid ${G.border}`, background: 'var(--id-cartao-2)', boxShadow: '0 16px 40px rgba(0,0,0,.5)' }}>
          {itens.map((it) => (
            <button key={it.label} type="button" role="menuitem" className="id-menu-item" disabled={!it.onClick} onClick={() => { setAberto(false); it.onClick?.(); }}>
              <Ico d={it.icon} size={14} />{it.label}{!it.onClick && <small>em breve</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProcessoDetalhe({ proc, onClose, onReload, onDeleted }: { proc: any; onClose: () => void; onReload: () => void; onDeleted: () => void }) {
  const docInfo = (codigo: string) => proc.docStatus?.[codigo];
  // D-02/A-01 (war-game pré-go-live 2026-07-29): processo com NF-e de exportação autorizada/em
  // processamento não pode ter itens ou consumo alterados (o backend já bloqueia com 409) — aqui
  // só desabilita os controles pra explicar o porquê antes do clique.
  // Andamento (amostra 11/12/2026): trilha, situação, próximo passo e prazo, calculados com os mesmos dados do checklist.
  const jaExportado = !!(proc.numero_due || proc.chave_due || docInfo('DUE')?.feito);
  const estFicha = etapas({ nfe: proc.nfe_ult_status ?? proc.nfe_status, due: jaExportado, mic: !!docInfo('MIC_DTA')?.feito, crt: !!docInfo('CRT')?.feito, fatura: !!docInfo('FATURA_AGREGADA')?.feito, chave: !!proc.chaveado });
  const sitFicha = situacao({ exportado: jaExportado, itens: Array.isArray(proc.itens) ? proc.itens.length : Number(proc.itens) || 0, nfe: proc.nfe_ult_status ?? proc.nfe_status, motivo: proc.nfe_ult_motivo, est: estFicha });
  const przFicha = calcPrazo(proc.dias_nota_antiga, jaExportado);
  const bloqueadoFiscal = !!proc.bloqueado_fiscal;
  const tituloBloqueado = 'Processo com NF-e de exportação autorizada não pode ter itens ou consumo alterados. Cancele a NF-e antes.';
  async function excluir() { if (!confirm(`Excluir o processo nº ${proc.numero}?`)) return; try { await api.delete(`/processos/${proc.id}`); onDeleted(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); } }
  const info = (label: string, val: any, quebra = false) => <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 600, color: 'var(--id-texto-3)', textTransform: 'uppercase', letterSpacing: '.06em' }}>{label}</div><div style={{ fontSize: 13.5, color: 'var(--id-forte)', fontWeight: 600, ...(quebra ? { whiteSpace: 'normal', wordBreak: 'break-word' } : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }} title={typeof val === 'string' ? val : undefined}>{val || '—'}</div></div>;
  // checklist na ordem operacional do fluxo
  const checklist = [...(proc.checklist || [])].sort((a: any, b: any) => {
    const ia = DOC_ORDEM.indexOf(a.codigo), ib = DOC_ORDEM.indexOf(b.codigo);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  const totalObr = checklist.filter((d: any) => d.obrigatorio).length;
  const feitosObr = checklist.filter((d: any) => d.obrigatorio && docInfo(d.codigo)?.feito).length;
  const [marcarDoc, setMarcarDoc] = useState<any>(null);
  async function desmarcar(codigo: string, sigla: string) {
    if (!confirm(`Remover a marcação de "${sigla}"?`)) return;
    try { await api.delete(`/processos/${proc.id}/documentos/${codigo}`); onReload(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }
  async function verAnexo(codigo: string) {
    try { const r = await api.get(`/processos/${proc.id}/documentos/${codigo}/arquivo`, { responseType: 'blob' }); window.open(URL.createObjectURL(r.data), '_blank'); }
    catch { alert('Não foi possível abrir o anexo.'); }
  }
  const [vincular, setVincular] = useState(false);
  const [editar, setEditar] = useState(false);
  const [detItem, setDetItem] = useState<any>(null);
  const [carta, setCarta] = useState(false);
  const [espelho, setEspelho] = useState(false);
  const [docProc, setDocProc] = useState<TipoDocProcesso | null>(null); // impressões por processo (legado uManifestos)
  const [danfeProprio, setDanfeProprio] = useState(false);
  const [importar, setImportar] = useState(false);
  async function desvincularItem(itemId: string, desc: string) {
    if (!confirm(`Remover "${desc}" do processo? O saldo volta ao estoque.`)) return;
    try { await api.delete(`/processos/${proc.id}/itens/${itemId}`); onReload(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  return (
    <>
    <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '14px 16px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div className="id-sobretitulo">Processo</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: '#fff', fontFamily: titulo }}>Nº <span style={{ fontFamily: mono, fontWeight: 500 }}>{proc.numero}</span> · {proc.cliente_nome}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexShrink: 0, alignItems: 'center' }}>
            <Trilha est={estFicha} grande concluido={jaExportado} />
            <button onClick={excluir} style={{ ...btnSec, color: G.red, borderColor: 'color-mix(in srgb, var(--id-risco) 50%, transparent)', padding: '6px 12px' }}><Ico d={I.trash} size={14} /> Excluir</button>
            <button data-atalho="fechar" onClick={onClose} title="Fechar detalhe" style={{ ...btnSec, padding: '6px 12px' }}><Ico d={I.x} size={15} /> Fechar</button>
          </div>
        </div>

        {/* Ficha do processo: o "quem é" em 2 linhas de 4 (cartão escuro, texto legível) e o TOTAL em destaque à direita.
            Antes era uma faixa azul de largura inteira com 9–10 campos miúdos — parecia banner e empurrava os itens. */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', marginBottom: 10, flex: 'none' }}>
          <div className="id-cartao" style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '10px 18px', padding: '12px 16px' }}>
            {info('Corredor', proc.corredor_nome, true)}
            {info('Modal', proc.modal)}
            {info('Incoterm', proc.incoterm)}
            {info('País destino', proc.pais_destino)}
            {info('Transportadora', proc.transportadora_nome)}
            {info('Veículo', [proc.veiculo_placa, proc.reboque_placa, proc.semi_placa].filter(Boolean).length ? <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>{[proc.veiculo_placa, proc.reboque_placa, proc.semi_placa].filter(Boolean).map((pl: string) => <Placa key={pl} placa={pl} tamanho="p" />)}</span> : null)}
            {info('Aduana saída', proc.aduana_saida || proc.corredor_aduana)}
            {info('MIC / CRT', proc.mic || proc.crt ? `${proc.mic || '—'} / ${proc.crt || '—'}` : null)}
          </div>
          <div className="id-cartao id-sup-marca" style={{ flex: '0 0 auto', minWidth: 210, padding: '12px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'right', position: 'relative', overflow: 'hidden', borderRadius: 16 }}>
            <div className="id-meiatinta" style={{ width: '70%' }} />
            <div style={{ fontSize: 13, fontWeight: 600, position: 'relative' }}>Total da nota</div>
            <div style={{ fontFamily: titulo, fontSize: 28, fontWeight: 700, lineHeight: 1.1, color: '#fff', letterSpacing: '-.01em', position: 'relative' }}>{fmtBRL(proc.total_nota)}</div>
            <div style={{ fontSize: 12.5, position: 'relative' }}>{proc.nfe_numero ? `NF-e nº ${proc.nfe_numero}` : proc.numero_nota ? `NF-e nº ${proc.numero_nota}` : 'NF-e ainda não emitida'}</div>
          </div>
        </div>

        {/* Próximo passo: o que falta e o que travou (motivo da SEFAZ em vermelho) + prazo do fim específico. */}
        <div className="idt-prox" style={{ flex: 'none', marginBottom: 10 }}>
          <span>Próximo passo: <b>{sitFicha.proximo || (jaExportado ? 'nada, processo exportado' : 'conferir os documentos')}</b></span>
          {sitFicha.tom === 'risco' && <span className="idt-t-risco"><Ic nome="x" size={12} /> {sitFicha.motivo}</span>}
          {przFicha && <span className={przFicha.tom ? `idt-t-${przFicha.tom}` : undefined} title={DICA_PRAZO}>Prazo do fim específico: <b>{przFicha.texto}</b>{przFicha.sub ? ` (${przFicha.sub} d)` : ''}</span>}
        </div>

        {/* Checklist do corredor — documentos que ESTE corredor exige p/ a carga sair do país */}
        {/* Documentos exigidos — quadro escuro (11/12/2026; era a faixa branca "papel", que cansava a vista):
            caixa marcada = pronto · tracejada = obrigatório pendente · cinza = opcional. */}
        <div className="id-cartao" style={{ padding: '9px 16px 12px', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 4 }}>
          <div title="Caixa marcada = pronto · tracejada = obrigatório pendente · cinza = opcional. Passe o mouse em cada documento para ver o que ele é." style={{ fontSize: 12, fontWeight: 700, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Documentos exigidos {proc.corredor_nome ? `· ${proc.corredor_nome}` : ''}</div>
          {checklist.length > 0 && <div style={{ fontSize: 12, color: G.subtle }}>Obrigatórios prontos: <b style={{ color: feitosObr === totalObr && totalObr > 0 ? G.green : G.mustard }}>{feitosObr}/{totalObr}</b></div>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(176px, 1fr))', gap: 8 }}>
          {checklist.length === 0 && <div style={{ fontSize: 12, color: G.subtle }}>Defina um corredor no processo para gerar a lista de documentos.</div>}
          {checklist.map((d: any) => {
            const st = docInfo(d.codigo); const feito = !!st?.feito; const auto = !!st?.auto;
            const tip = `${d.nome} — ${DOC_PARA_QUE[d.codigo] || ''}`;
            const iconBtn: React.CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'grid', placeItems: 'center' };
            return (
              <div key={d.codigo} title={tip} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 10px', border: `1px solid ${feito ? 'color-mix(in srgb, var(--id-ok) 40%, transparent)' : G.border}`, borderRadius: 10, background: feito ? 'color-mix(in srgb, var(--id-ok) 9%, transparent)' : 'transparent' }}>
                <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: 'grid', placeItems: 'center', background: feito ? G.green : 'transparent', border: feito ? 'none' : `1.5px ${d.obrigatorio ? 'dashed' : 'solid'} ${d.obrigatorio ? G.mustard : 'var(--id-fio)'}`, color: '#04201c' }}>{feito ? <Ico d={I.check} size={13} color="#04201c" /> : ''}</span>
                <div style={{ minWidth: 0, flex: 1, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: d.obrigatorio || feito ? G.text : G.subtle, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.sigla}</div>
                  <div style={{ fontSize: 12, color: feito ? G.green : d.obrigatorio ? G.mustard : G.subtle, overflow: 'hidden', textOverflow: 'ellipsis' }}>{feito ? (st.manual && st.info ? st.info : 'pronto') : auto ? 'automático' : d.obrigatorio ? 'pendente' : 'opcional'}</div>
                </div>
                {/* Ação compacta à direita */}
                {auto ? (
                  <span />
                ) : feito ? (
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    {st.tem_arquivo && <button title="Ver anexo" onClick={() => verAnexo(d.codigo)} style={{ ...iconBtn, color: G.cyan }}><Ico d={I.file} size={14} /></button>}
                    <button title="Editar" onClick={() => setMarcarDoc({ ...d, status: st })} style={{ ...iconBtn, color: G.muted }}><Ico d={I.edit} size={13} /></button>
                    <button title="Remover marcação" onClick={() => desmarcar(d.codigo, d.sigla)} style={{ ...iconBtn, color: G.red }}><Ico d={I.x} size={14} /></button>
                  </div>
                ) : (
                  <button title="Marcar como pronto" onClick={() => setMarcarDoc({ ...d, status: st })} aria-label={`Marcar ${d.sigla} como pronto`} style={{ background: 'none', border: '1px solid var(--id-contorno)', color: G.text, cursor: 'pointer', fontSize: 14, lineHeight: 1, fontWeight: 600, width: 22, height: 22, borderRadius: 99, flexShrink: 0 }}>+</button>
                )}
              </div>
            );
          })}
        </div>
        </div>

        {/* Itens (a grade rola; o resto fica fixo) */}
        {/* 06/10/2026 — Cosmos (Amarildo), processo 18084: o mesmo produto (RX44505A-A) tinha DUAS
            linhas separadas na lista (240 + 720 un., de duas importações de XML diferentes). Ele
            só viu a primeira linha e achou que o total do item era 240 — tentou liberar saldo
            reduzindo só ela, sem perceber a segunda linha mais abaixo com mais 720. Não é bug:
            são dois VÍNCULOS de estoque legítimos e independentes (podem vir de notas de compra
            diferentes), mas a grade não avisava que o código se repetia. */}
        {(() => {
          const codigos = (proc.itens || []).map((i: any) => i.codigo_fabrica).filter(Boolean);
          const repetidos = new Set(codigos.filter((c: string, idx: number) => codigos.indexOf(c) !== idx));
          return repetidos.size > 0 && (
            <div style={{ background: 'color-mix(in srgb, var(--id-aviso) 10%, var(--id-abismo))', border: '1px solid color-mix(in srgb, var(--id-aviso) 35%, transparent)', borderRadius: 10, padding: '7px 11px', marginBottom: 8, fontSize: 12.5, color: G.text, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Ico d={I.alert} size={13} color={G.mustard} />
              {repetidos.size === 1 ? 'Este código aparece em mais de uma linha' : `${repetidos.size} códigos aparecem em mais de uma linha`}: {[...repetidos].join(', ')} — some as quantidades de todas as linhas antes de decidir o que desvincular.
            </div>
          );
        })()}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, flex: 'none' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em' }}>Itens do processo · {proc.itens?.length || 0}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setImportar(true)} disabled={bloqueadoFiscal} title={bloqueadoFiscal ? tituloBloqueado : undefined} style={{ ...btnSec, padding: '6px 12px', opacity: bloqueadoFiscal ? .5 : 1, cursor: bloqueadoFiscal ? 'not-allowed' : 'pointer' }}><Ico d={I.doc} size={13} /> Importar XML</button>
            <button onClick={() => setVincular(true)} disabled={bloqueadoFiscal} title={bloqueadoFiscal ? tituloBloqueado : undefined} style={{ ...btnSec, padding: '6px 12px', opacity: bloqueadoFiscal ? .5 : 1, cursor: bloqueadoFiscal ? 'not-allowed' : 'pointer' }}><Ico d={I.plus} size={13} /> Vincular do estoque</button>
          </div>
        </div>
        <div style={{ border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', marginBottom: 10, flex: 1, minHeight: 120, display: 'flex', flexDirection: 'column' }}>
          <DataGrid rows={proc.itens || []} rowKey={(i: any) => i.id} actionsWidth={96} fill emptyText="Sem itens ainda — clique em “Vincular do estoque”."
            columns={[
              { key: 'codigo_fabrica', label: 'Código', width: 96, mono: true },
              { key: 'descricao', label: 'Produto', width: 240 },
              { key: 'quantidade', label: 'Quant', align: 'right', width: 100, sortValue: (i: any) => Number(i.quantidade), render: (i: any) => Number(i.quantidade || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'valor_unitario', label: 'Unitário', align: 'right', width: 96, mono: true, sortValue: (i: any) => Number(i.valor_unitario), render: (i: any) => Number(i.valor_unitario || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'valor_total', label: 'Total', align: 'right', width: 120, sortValue: (i: any) => Number(i.valor_total), render: (i: any) => fmtBRL(i.valor_total) },
              { key: 'unidade_tributaria', label: 'Un.trib', width: 74 },
              { key: 'quantidade_trib', label: 'Qtd.trib', align: 'right', width: 100, sortValue: (i: any) => Number(i.quantidade_trib), render: (i: any) => Number(i.quantidade_trib || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'preco_unitario_trib', label: 'Pç.un.trib', align: 'right', width: 100, mono: true, sortValue: (i: any) => Number(i.preco_unitario_trib), render: (i: any) => Number(i.preco_unitario_trib || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'sequencia_xml', label: 'Seq', width: 56, mono: true, sortValue: (i: any) => Number(i.sequencia_xml ?? i.sequencia), render: (i: any) => i.sequencia_xml ?? i.sequencia },
              { key: 'numero_lote', label: 'Lote', width: 96 },
              // UAT 2026-08-01: peso vem do uTrib/qTrib do XML (achado A-07 — DU-E sem peso).
              { key: 'peso_bruto', label: 'Peso br.', align: 'right', width: 96, mono: true, sortValue: (i: any) => Number(i.peso_bruto), render: (i: any) => Number(i.peso_bruto || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'peso_liquido', label: 'Peso lq.', align: 'right', width: 96, mono: true, sortValue: (i: any) => Number(i.peso_liquido), render: (i: any) => Number(i.peso_liquido || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
            ]}
            footer={(rows: any[]) => {
              const f4 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
              const sQ = rows.reduce((a, r) => a + Number(r.quantidade || 0), 0);
              const sT = rows.reduce((a, r) => a + Number(r.valor_total || 0), 0);
              const sQt = rows.reduce((a, r) => a + Number(r.quantidade_trib || 0), 0);
              return { codigo_fabrica: <span style={{ color: G.subtle, fontSize: 12, fontWeight: 600, letterSpacing: '.06em' }}>TOTAIS</span>, quantidade: f4(sQ), valor_total: fmtBRL(sT), quantidade_trib: f4(sQt) };
            }}
            acoes={(i: any) => [
              { titulo: 'Detalhes (NF-e de origem)', icone: <Ico d={I.eye} size={15} />, onClick: () => setDetItem(i) },
              { titulo: bloqueadoFiscal ? tituloBloqueado : 'Desvincular (devolve ao estoque)', tom: 'risco', desabilitada: bloqueadoFiscal, icone: <Ico d={I.trash} size={15} />, onClick: () => desvincularItem(i.id, i.descricao || '') },
            ]} />
        </div>

        {/* Barra de baixo: as impressões viraram um menu (eram 8 botões); a ação principal fica sozinha e à direita. */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 'none' }}>
          <MenuImprimir itens={[
            { label: 'Carta', icon: I.file, onClick: () => setCarta(true) },
            { label: 'Espelho NF-e', icon: I.eye, onClick: () => setEspelho(true) },
            { label: 'Fatura Comercial', icon: I.file, onClick: () => setDocProc('fatura') },
            { label: 'Packing List', icon: I.file, onClick: () => setDocProc('packlist') },
            { label: 'Fatura Pallets', icon: I.file, onClick: () => setDocProc('pallets') },
            // DANFE junto das outras impressões (UAT 05/08/2026); a rota resolve a nota pelo PROCESSO, então vale a qualquer momento.
            ...(docInfo('NFE_EXPORT')?.feito ? [
              { label: 'DANFE (ACBr)', icon: I.file, onClick: () => abrirDanfeProcesso(proc.id) },
              // DANFE da casa: o único que imprime as DUAS unidades (comercial e tributável) nas colunas — ver docs/DANFE_PROPRIO.md.
              { label: 'DANFE 2 unidades', icon: I.file, onClick: () => setDanfeProprio(true) },
            ] : []),
            { label: 'Memos/Data', icon: I.file },
          ]} />
          <button onClick={onReload} title="Atualizar os dados desta tela" aria-label="Atualizar" style={{ ...btnSec, padding: '8px 11px' }}><Ico d={I.refresh} size={14} /></button>
          {/* UAT 2026-08-01/#7: só o rótulo mudou — "Finalizar Processo" soava destrutivo/irreversível. */}
          <button onClick={() => setEditar(true)} title="Concluir a fase final (transporte, DU-E/CRT, volumes) e emitir a NF-e" style={{ ...btnPri, marginLeft: 'auto', padding: '9px 20px' }}><Ico d={I.check} size={15} /> Dados do processo / Emitir NF-e</button>
        </div>
      </div>
    </div>
    {marcarDoc && <MarcarDocModal processoId={proc.id} doc={marcarDoc} onClose={() => setMarcarDoc(null)} onSaved={() => { setMarcarDoc(null); onReload(); }} />}
    {vincular && <VincularEstoqueModal processoId={proc.id} onClose={() => setVincular(false)} onSaved={() => { setVincular(false); onReload(); }} />}
    {editar && <ProcessoEditModal proc={proc} onClose={() => setEditar(false)} onSaved={() => { setEditar(false); onReload(); }} />}
    {detItem && <DetalheItemModal processoId={proc.id} item={detItem} bloqueadoFiscal={bloqueadoFiscal} direta={proc.tipo_exportacao === 'DIRETA'} onClose={() => setDetItem(null)} onSaved={() => { setDetItem(null); onReload(); }} />}
    {carta && <CartaModal processoId={proc.id} onClose={() => setCarta(false)} />}
    {espelho && <EspelhoModal processoId={proc.id} onClose={() => setEspelho(false)} />}
    {docProc && <DocsProcessoModal processoId={proc.id} tipo={docProc} onClose={() => setDocProc(null)} />}
    {danfeProprio && <DanfeModal processoId={proc.id} onClose={() => setDanfeProprio(false)} />}
    {importar && <ImportarXmlModal processoId={proc.id} direta={proc.tipo_exportacao === 'DIRETA'} onClose={() => setImportar(false)} onSaved={() => { setImportar(false); onReload(); }} />}
    </>
  );
}
