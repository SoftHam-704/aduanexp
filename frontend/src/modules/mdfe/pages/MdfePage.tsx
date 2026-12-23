import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { Placa } from '@/shared/components/Placa';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { FichaShell } from '@/shared/components/FichaShell';
import type { FichaSection } from '@/shared/components/FichaShell';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// MDF-e (modelo 58) — módulo DFe. Cobre o trecho BRASILEIRO do transporte; MIC e CRT cobrem o
// internacional. Padrões visuais copiados do CRT/MIC para a tela não parecer de outro sistema.

// 11/12/2026 — identidade nova (`.id-raiz`). O DAMDFE é PDF do servidor: nada da folha passa por esta tela.
const G = {
  card: 'var(--id-cartao)', border: 'var(--id-borda)',
  text: 'var(--id-texto)', muted: 'var(--id-texto-3)',
  warn: 'var(--id-aviso)', green: 'var(--id-ok)', red: 'var(--id-risco)',
  accent: 'var(--id-ok)', accentSoft: 'var(--ae-accent-soft)',
  accentEdge: 'var(--ae-accent-edge)', subtle: 'var(--id-texto-3)',
};
const mono = 'var(--id-f-tecnica)';
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  filePlus: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 12v6M9 15h6"/>',
  swap: '<path d="M17 3l4 4-4 4"/><path d="M3 7h18"/><path d="M7 21l-4-4 4-4"/><path d="M21 17H3"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const lbl: React.CSSProperties = { fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid var(--idc-campo-borda)', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', background: 'var(--id-campo)', color: G.text, outline: 'none' };
const janela: React.CSSProperties = { maxWidth: '100%', padding: 18, boxShadow: '0 24px 60px rgba(0,0,0,.5)' };
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

// Situação: cor + rótulo. ENCERRADO é o estado FINAL desejado, não um "cancelado leve" —
// manifesto autorizado e não encerrado fica pendente na SEFAZ e bloqueia o próximo.
const ST: Record<string, { c: string; t: string }> = {
  RASCUNHO:    { c: G.muted,   t: 'Rascunho' },
  PROCESSANDO: { c: G.warn, t: 'Processando' },
  AUTORIZADO:  { c: G.green,   t: 'Autorizado' },
  REJEITADO:   { c: G.red,     t: 'Rejeitado' },
  CANCELADO:   { c: G.red,     t: 'Cancelado' },
  ENCERRADO:   { c: '#68ACBF', t: 'Encerrado' },
};

// tpCarga oficial (Res. ANTT 5.849/2019, swagger ACBr) — escolha do operador, nada fixo.
const TIPOS_CARGA: [string, string][] = [
  ['01', 'Granel sólido'], ['02', 'Granel líquido'], ['03', 'Frigorificada'], ['04', 'Conteinerizada'], ['05', 'Carga geral'],
  ['06', 'Neogranel'], ['07', 'Perigosa (granel sólido)'], ['08', 'Perigosa (granel líquido)'], ['09', 'Perigosa (frigorificada)'],
  ['10', 'Perigosa (conteinerizada)'], ['11', 'Perigosa (carga geral)'], ['12', 'Granel pressurizada'],
];
const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

export function MdfePage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    api.get('/mdfe').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  async function novo() {
    const n = await api.get('/mdfe/proximo-numero').then((r) => r.data.data).catch(() => ({ serie: 1, proximo: 1 }));
    setEditing({ _novo: true, serie: n.serie, numero: n.proximo, tipo_emitente: 2, unidade_peso: 1, uf_inicio: 'MS', uf_fim: 'MS', condutores: [], documentos: [] });
  }
  async function editar(id: string) {
    const m = await api.get(`/mdfe/${id}`).then((r) => r.data.data).catch(() => null);
    if (m) setEditing({ ...m, data_emissao: m.data_emissao ? String(m.data_emissao).slice(0, 10) : '' });
  }

  // Uma função só para as quatro ações que falam com a SEFAZ — todas devolvem mensagem e recarregam.
  async function acao(id: string, rota: string, body?: any, confirmacao?: string) {
    if (confirmacao && !confirm(confirmacao)) return;
    setMsg(null);
    try {
      const r = await api.post(`/mdfe/${id}/${rota}`, body || {});
      setMsg({ tipo: r.data.success === false ? 'erro' : 'ok', texto: r.data.message || 'Feito.' });
    } catch (e: any) {
      const d = e?.response?.data;
      const pend = d?.data?.pendencias;
      setMsg({ tipo: 'erro', texto: pend?.length ? `${d.message} ${pend.map((p: any) => p.mensagem).join(' ')}` : (d?.message || 'Erro.') });
    } finally { load(); }
  }

  // 27/11 (pedido do dono: "trave o botão de emitir caso esteja faltando o peso ou algo obrigatório"): a lista não
  // transmite mais direto — abre o manifesto na CONFERÊNCIA, único lugar com o botão Transmitir, que só existe sem pendências.
  async function conferirDaLista(id: string) {
    const m = await api.get(`/mdfe/${id}`).then((r) => r.data.data).catch(() => null);
    if (m) setEditing({ ...m, data_emissao: m.data_emissao ? String(m.data_emissao).slice(0, 10) : '', _conferir: true });
  }
  async function cancelar(m: any) {
    const j = prompt('Justificativa do cancelamento (mínimo 15 caracteres):');
    if (j == null) return;
    await acao(m.id, 'cancelar', { justificativa: j });
  }
  // Encerramento pede o MUNICÍPIO, e município se escolhe numa lista — pedir o id por `prompt`
  // seria empurrar para o operador um dado que ele não tem como saber.
  const [encerrarDe, setEncerrarDe] = useState<any>(null);
  // Eventos sobre manifesto JÁ autorizado: condutor, documento e troca de veículo.
  const [emailDe, setEmailDe] = useState<any>(null);
  // PDF/XML exigem o token: abrir a URL direto (window.open) chegava sem Authorization e dava 401.
  async function baixar(m: any, tipo: 'pdf' | 'xml') {
    try {
      const r = await api.get(`/mdfe/${m.id}/${tipo}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([r.data], { type: tipo === 'pdf' ? 'application/pdf' : 'application/xml' }));
      if (tipo === 'pdf') { window.open(url, '_blank'); return; }
      const a = document.createElement('a'); a.href = url; a.download = `mdfe-${m.numero}.xml`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e: any) {
      let texto = 'Não foi possível baixar.';
      try { texto = JSON.parse(await (e?.response?.data as Blob).text()).message || texto; } catch { /* corpo não era JSON */ }
      setMsg({ tipo: 'erro', texto });
    }
  }
  const [eventoDe, setEventoDe] = useState<{ tipo: 'condutor' | 'documento' | 'veiculo'; mdfe: any } | null>(null);

  // ── Seleção e ações em LOTE (27/11/2026, benchmark SimplesCTe) ──
  // A barra mostra SÓ as ações válidas para TODOS os selecionados (interseção): todos autorizados → concluir
  // viagem em lote; todos com documento na SEFAZ → XML/e-mail em lote. Misturou rascunho? A barra não oferece
  // o que quebraria num deles. Cada item vai à SEFAZ pela MESMA rota individual — o lote é só a fila.
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [loteEncerrar, setLoteEncerrar] = useState<any[] | null>(null);
  const [loteEmail, setLoteEmail] = useState<any[] | null>(null);
  const [importar, setImportar] = useState(false);
  const [historicoDe, setHistoricoDe] = useState<any>(null);
  const selecionados = rows.filter((r) => sel.has(r.id));
  const todos = (sts: string[]) => selecionados.length > 0 && selecionados.every((r) => sts.includes(r.status));
  const podeConcluir = todos(['AUTORIZADO']);
  const temDocumento = todos(['AUTORIZADO', 'ENCERRADO', 'CANCELADO']);
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const abertos = rows.filter((r) => r.status === 'AUTORIZADO' && !r.encerrado_em);
  const maisAntigoAberto = abertos.reduce((mx, r) => Math.max(mx, Number(r.dias_emitido) || 0), 0);
  async function baixarXmls(lista: any[]) {
    // Um download por manifesto, em sequência (o navegador bloqueia rajada de downloads simultâneos).
    for (const m of lista) { await baixar(m, 'xml'); await new Promise((ok) => setTimeout(ok, 350)); }
  }

  async function excluir(m: any) {   // a confirmação é feita na própria linha do grid
    try { await api.delete(`/mdfe/${m.id}`); load(); }
    catch (e: any) { setMsg({ tipo: 'erro', texto: e?.response?.data?.message || 'Erro' }); }
  }

  if (editing) return <MdfeForm editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />;

  return (
    <div className="id-raiz idc-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
        <header className="idm-hero">
          <img src="/cadastros-hero/mdfe.webp" alt="" aria-hidden />
          <div className="idm-veu" aria-hidden />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Fiscal · Transporte</div>
              <h1>MDF-e · Manifesto Eletrônico de Documentos Fiscais</h1>
              <p>Modelo 58 · trecho brasileiro do transporte · manifesta as NF-es de exportação autorizadas</p>
            </div>
            <div className="idm-hero__botoes">
              <button onClick={() => setImportar(true)} title="Aprende a frota (veículos, reboques, proprietários, motoristas) com os XMLs de MDF-e já autorizados em outro sistema"
                className="id-btn id-btn--sec"><Ico d={I.filePlus} size={15} /> Importar XMLs</button>
              <button data-atalho="novo" onClick={novo} className="id-btn id-btn--acao"><Ico d={I.plus} size={15} /> Novo MDF-e</button>
            </div>
          </div>
        </header>

        <div className="idm-corpo ide-corpo" style={{ flexDirection: 'column', gap: 12 }}>
          {msg && (
            <div role="alert" style={{ flex: 'none', padding: '10px 14px', borderRadius: 10, fontSize: 13, lineHeight: 1.5, background: msg.tipo === 'ok' ? 'color-mix(in srgb, var(--id-ok) 12%, transparent)' : 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: msg.tipo === 'ok' ? G.green : G.red, border: `1px solid ${msg.tipo === 'ok' ? 'color-mix(in srgb, var(--id-ok) 30%, transparent)' : 'color-mix(in srgb, var(--id-risco) 30%, transparent)'}` }}>
              {msg.texto}
            </div>
          )}
          {/* Aviso de pendência de encerramento: é o tropeço clássico do modelo 58. */}
          {abertos.length > 0 && (
            <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 10, fontSize: 13, background: 'color-mix(in srgb, var(--id-aviso) 12%, transparent)', color: G.warn, border: '1px solid color-mix(in srgb, var(--id-aviso) 28%, transparent)' }}>
              <span style={{ flex: 1, minWidth: 240 }}>
                ⚠️ {abertos.length} manifesto(s) autorizado(s) e <b>viagem não concluída</b>{maisAntigoAberto > 0 && <> — o mais antigo foi emitido há <b>{maisAntigoAberto} dia(s)</b></>}. MDF-e sem encerramento fica pendente na SEFAZ e pode impedir o próximo.
              </span>
              <button onClick={() => { setSel(new Set(abertos.map((r) => r.id))); setLoteEncerrar(abertos); }}
                className="id-btn id-btn--aviso id-btn--compacto">
                <Ico d={I.flag} size={13} /> Concluir viagens…
              </button>
            </div>
          )}
          {/* Barra de lote — aparece com 1+ selecionado; só ações válidas para TODOS. */}
          {sel.size > 0 && (
            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 10, background: G.accentSoft, border: `1px solid ${G.accentEdge}` }}>
              <span style={{ fontSize: 13, color: G.text, marginRight: 6 }}><b>{sel.size}</b> selecionado(s)</span>
              {podeConcluir && (
                <button onClick={() => setLoteEncerrar(selecionados)} className="id-btn id-btn--sec id-btn--compacto" style={{ borderColor: 'color-mix(in srgb, #68ACBF 40%, transparent)', color: '#68ACBF' }}>
                  <Ico d={I.flag} size={13} /> Concluir viagem (encerrar MDF-e)
                </button>
              )}
              {temDocumento && <button onClick={() => baixarXmls(selecionados)} className="id-btn id-btn--sec id-btn--compacto"><Ico d={I.code} size={13} /> Baixar XMLs</button>}
              {temDocumento && selecionados.every((r) => r.status !== 'CANCELADO') && (
                <button onClick={() => setLoteEmail(selecionados)} className="id-btn id-btn--sec id-btn--compacto"><Ico d={I.mail} size={13} /> Enviar por e-mail</button>
              )}
              {!podeConcluir && !temDocumento && <span style={{ fontSize: 12, color: G.muted }}>Nenhuma ação vale para todos os selecionados (há rascunho/rejeitado no meio).</span>}
              <span style={{ flex: 1 }} />
              <button onClick={() => setSel(new Set())} className="id-btn id-btn--sec id-btn--compacto">Limpar seleção</button>
            </div>
          )}
          <div className="id-cartao idm-quadro idc-quadro idf-pergunta" style={{ minHeight: 260 }}>
            <DataGrid
              rows={rows} loading={loading} rowKey={(m: any) => m.id} fill actionsWidth={400}
              emptyText="Nenhum MDF-e. Clique em “Novo MDF-e” para manifestar uma viagem."
              columns={[
                { key: '_sel', label: '✓', width: 46, sortable: false, noTruncate: true, render: (m: any) => (
                  <input type="checkbox" checked={sel.has(m.id)} onChange={() => alternar(m.id)} aria-label={`Selecionar MDF-e ${m.serie}/${m.numero}`} style={{ cursor: 'pointer' }} />
                ) },
                { key: 'numero', label: 'Série/Nº', width: 120, mono: true, noTruncate: true, sortValue: (m: any) => Number(m.numero), render: (m: any) => <span style={{ fontWeight: 700, color: G.text }}>{m.serie}/{m.numero}</span> },
                { key: 'data_fmt', label: 'Emissão', width: 118, mono: true, noTruncate: true, sortValue: (m: any) => m.data_iso || '' },
                { key: 'status', label: 'Situação', width: 150, noTruncate: true, render: (m: any) => { const s = ST[m.status] || { c: G.muted, t: m.status }; return <span className="id-situ" style={{ color: s.c, borderColor: `color-mix(in srgb, ${s.c} 40%, transparent)`, background: `color-mix(in srgb, ${s.c} 12%, transparent)` }}><span className="id-ponto" />{s.t}</span>; } },
                { key: 'tipo_emitente', label: 'Operação', width: 170, render: (m: any) => (Number(m.tipo_emitente) === 1 ? 'Frete p/ terceiros' : 'Mercadoria própria') },
                { key: 'placa', label: 'Placa', width: 130, noTruncate: true, render: (m: any) => (m.placa ? <Placa placa={m.placa} /> : '—') },
                { key: 'percurso', label: 'Percurso', width: 110, noTruncate: true, render: (m: any) => `${m.uf_inicio} → ${m.uf_fim}` },
                { key: 'documentos', label: 'Documentos', width: 130, noTruncate: true, sortValue: (m: any) => Number(m.documentos), render: (m: any) => {
                  const n = Number(m.documentos) || 0; const t = Number(m.tipo_emitente) === 1 ? 'CT-e' : (n === 1 ? 'NF-e' : 'NF-es');
                  return n ? `${n} ${t}` : '—';
                } },
                // Seguro: carga própria com NF-e (tpEmit 2) não exige — dizer isso evita o operador "inventar" apólice.
                { key: 'tem_seguro', label: 'Seguro', width: 110, sortable: false, render: (m: any) => (
                  m.tem_seguro
                    ? <span title="Seguro da carga informado" style={{ color: G.green }}>🛡 sim</span>
                    : Number(m.tipo_emitente) === 1
                      ? <span title="Prestador de serviço (CT-e): a SEFAZ exige o seguro da carga" style={{ color: G.red }}>falta</span>
                      : <span title="Carga própria com NF-e: a SEFAZ não exige informar seguro" style={{ color: G.muted }}>não exige</span>
                ) },
                { key: 'peso_carga', label: 'Peso (kg)', width: 150, align: 'right', mono: true, noTruncate: true, sortValue: (m: any) => Number(m.peso_carga), render: (m: any) => q4(m.peso_carga) },
                { key: 'valor_carga', label: 'Valor', width: 160, align: 'right', mono: true, noTruncate: true, sortValue: (m: any) => Number(m.valor_carga), render: (m: any) => fmtBRL(m.valor_carga) },
              ]}
              acoes={(m: any) => [
                ...(['RASCUNHO', 'REJEITADO'].includes(m.status) ? [
                  { titulo: 'Editar', icone: <Ico d={I.edit} size={15} />, onClick: () => editar(m.id) },
                  // 27/11: a lista NÃO transmite — abre a Conferência, que só mostra "Transmitir" sem pendências (peso, tara…).
                  { titulo: 'Conferir e transmitir (abre a Conferência — só transmite sem pendências)', tom: 'ok' as const, icone: <Ico d={I.send} size={15} />, onClick: () => conferirDaLista(m.id) },
                ] : []),
                ...(m.status === 'RASCUNHO' ? [{ titulo: 'Excluir', tom: 'risco' as const, icone: <Ico d={I.trash} size={15} />, confirmar: `Excluir o rascunho ${m.serie}/${m.numero}?`, onClick: () => excluir(m) }] : []),
                ...(['PROCESSANDO', 'AUTORIZADO'].includes(m.status) ? [{ titulo: 'Consultar situação na SEFAZ', icone: <Ico d={I.refresh} size={15} />, onClick: () => acao(m.id, 'consultar') }] : []),
                ...(m.status === 'AUTORIZADO' ? [
                  { titulo: 'Incluir condutor (motorista trocou na viagem)', icone: <Ico d={I.user} size={15} />, onClick: () => setEventoDe({ tipo: 'condutor', mdfe: m }) },
                  { titulo: 'Incluir documento (NF-e a mais na carga)', icone: <Ico d={I.filePlus} size={15} />, onClick: () => setEventoDe({ tipo: 'documento', mdfe: m }) },
                  { titulo: 'Trocar veículo (encerra este e abre rascunho novo)', icone: <Ico d={I.swap} size={15} />, onClick: () => setEventoDe({ tipo: 'veiculo', mdfe: m }) },
                  { titulo: 'Concluir viagem (encerrar MDF-e)', tom: 'ok' as const, icone: <Ico d={I.flag} size={15} />, onClick: () => setEncerrarDe(m) },
                  { titulo: 'Cancelar o manifesto', tom: 'risco' as const, icone: <Ico d={I.x} size={15} />, onClick: () => cancelar(m) },
                ] : []),
                ...(['AUTORIZADO', 'ENCERRADO', 'CANCELADO', 'REJEITADO', 'PROCESSANDO'].includes(m.status) ? [{ titulo: 'Histórico de eventos (quem fez o quê e quando)', icone: <Ico d={I.clock} size={15} />, onClick: () => setHistoricoDe(m) }] : []),
                ...(['AUTORIZADO', 'ENCERRADO', 'CANCELADO'].includes(m.status) ? [
                  { titulo: 'DAMDFE (PDF)', icone: <Ico d={I.printer} size={15} />, onClick: () => baixar(m, 'pdf') },
                  { titulo: 'Baixar o XML', icone: <Ico d={I.code} size={15} />, onClick: () => baixar(m, 'xml') },
                  ...(m.status !== 'CANCELADO' ? [{ titulo: 'Enviar por e-mail (PDF + XML)', icone: <Ico d={I.mail} size={15} />, onClick: () => setEmailDe(m) }] : []),
                ] : []),
              ]}
            />
          </div>
        </div>
      </div>

      {emailDe && (
        <EmailMdfeModal mdfe={emailDe} onClose={() => setEmailDe(null)} />
      )}
      {eventoDe && (
        <EventoModal
          tipo={eventoDe.tipo}
          mdfe={eventoDe.mdfe}
          onClose={() => setEventoDe(null)}
          onFeito={(texto, erro) => { setEventoDe(null); setMsg({ tipo: erro ? 'erro' : 'ok', texto }); load(); }}
        />
      )}
      {encerrarDe && (
        <EncerrarModal
          mdfe={encerrarDe}
          onClose={() => setEncerrarDe(null)}
          onConfirm={async (municipioId) => {
            setEncerrarDe(null);
            await acao(encerrarDe.id, 'encerrar', { municipio_id: municipioId });
          }}
        />
      )}
      {loteEncerrar && (
        <EncerrarLoteModal
          mdfes={loteEncerrar}
          onClose={(houveEnvio) => { setLoteEncerrar(null); if (houveEnvio) { setSel(new Set()); load(); } }}
        />
      )}
      {loteEmail && <EmailMdfeModal mdfes={loteEmail} onClose={() => setLoteEmail(null)} />}
      {importar && <ImportarXmlModal onClose={() => setImportar(false)} />}
      {historicoDe && <HistoricoModal mdfe={historicoDe} onClose={() => setHistoricoDe(null)} />}
    </div>
  );
}

// ── Histórico de eventos (27/11, benchmark SimplesCTe): timeline com QUEM fez ──────────────────────────
const EVENTO_ROTULO: Record<string, { t: string; c: string }> = {
  AUTORIZACAO: { t: 'Autorizado', c: G.green }, REJEICAO: { t: 'Rejeitado', c: G.red },
  ENCERRAMENTO: { t: 'Viagem concluída (encerrado)', c: '#68ACBF' }, CANCELAMENTO: { t: 'Cancelado', c: G.red },
  INCLUSAO_CONDUTOR: { t: 'Condutor incluído', c: G.accent }, INCLUSAO_DFE: { t: 'Documento incluído', c: G.accent },
};
function HistoricoModal({ mdfe, onClose }: { mdfe: any; onClose: () => void }) {
  const [ev, setEv] = useState<any[] | null>(null);
  useEffect(() => { api.get(`/mdfe/${mdfe.id}`).then((r) => setEv(r.data.data?.eventos || [])).catch(() => setEv([])); }, [mdfe.id]);
  const rot = (e: string) => EVENTO_ROTULO[e] || (e.startsWith('CONSULTA_') ? { t: `Situação sincronizada: ${ST[e.slice(9)]?.t || e.slice(9)}`, c: G.muted } : { t: e, c: G.muted });
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 520, maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>Histórico · MDF-e {mdfe.serie}/{mdfe.numero}</div>
        <div style={{ marginTop: 14, overflowY: 'auto' }}>
          {ev == null && <div style={{ fontSize: 12, color: G.muted }}>Carregando…</div>}
          {ev?.length === 0 && <div style={{ fontSize: 12, color: G.muted }}>Nenhum evento registrado.</div>}
          {ev?.map((e, i) => {
            const r = rot(String(e.evento));
            const d = e.data_evento ? new Date(e.data_evento) : null;
            return (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: 10, paddingBottom: 14, position: 'relative' }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: r.c, marginTop: 4 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>{r.t}{e.sequencia > 1 ? ` (${e.sequencia}º)` : ''}</div>
                  <div style={{ fontSize: 12, color: G.muted }}>
                    {d ? `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '—'}
                    {' · '}{e.usuario_nome ? <>por <b style={{ color: G.text }}>{e.usuario_nome}</b></> : <i>autor não registrado</i>}
                    {e.protocolo ? <> · protocolo <span style={{ fontFamily: mono }}>{e.protocolo}</span></> : null}
                  </div>
                  {e.justificativa && <div style={{ fontSize: 12, color: G.subtle, marginTop: 2 }}>{e.justificativa}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}><button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Fechar</button></div>
      </div>
    </div>
  );
}

// ── Importar XMLs de MDF-e → cadastros (27/11, benchmark SimplesCTe) ────────────────────────────────
// Duas etapas: PRÉVIA (o servidor lê e diz o que faria — nada gravado) → CONFIRMAR (grava). Só preenche campo vazio;
// valor diferente do cadastro aparece como divergência e NÃO é trocado. Lotes de 40 XMLs por requisição.
const ROTULO_CAMPO: Record<string, string> = {
  tipo: 'tipo', uf: 'UF', renavam: 'RENAVAM', tara_kg: 'tara (kg)', capacidade_kg: 'capacidade (kg)', tipo_rodado: 'rodado',
  tipo_carroceria: 'carroceria', proprio: 'próprio', proprietario_cpf_cnpj: 'doc. proprietário', proprietario_nome: 'proprietário',
  proprietario_ie: 'IE proprietário', proprietario_uf: 'UF proprietário', proprietario_rntrc: 'RNTRC', proprietario_tipo: 'tipo proprietário',
};
function ImportarXmlModal({ onClose }: { onClose: () => void }) {
  const [arquivos, setArquivos] = useState<{ nome: string; xml: string }[]>([]);
  const [plano, setPlano] = useState<any>(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [feito, setFeito] = useState('');
  async function escolher(fs: FileList | null) {
    setPlano(null); setFeito(''); setErr('');
    const lidos = await Promise.all(Array.from(fs || []).filter((f) => /\.xml$/i.test(f.name)).map(async (f) => ({ nome: f.name, xml: await f.text() })));
    // Mais recente PRIMEIRO (dhEmi): se precisar de mais de um lote, o primeiro já leva os dados mais novos de cada
    // veículo e os lotes seguintes só completam campo vazio — a regra "vale o mais recente" continua valendo entre lotes.
    const dh = (x: string) => (x.match(/<dhEmi>([^<]+)<\/dhEmi>/) || [])[1] || '';
    setArquivos(lidos.sort((a, b) => dh(b.xml).localeCompare(dh(a.xml))));
  }
  async function chamar(aplicar: boolean) {
    setBusy(aplicar ? 'gravando' : 'lendo'); setErr('');
    try {
      // Lotes por TAMANHO (limite do servidor = 10 MB por requisição); na prática, um mês de XMLs vai numa só.
      const lotes: { nome: string; xml: string }[][] = [[]]; let tam = 0;
      for (const a of arquivos) {
        if (tam + a.xml.length > 7_000_000 && lotes[lotes.length - 1].length) { lotes.push([]); tam = 0; }
        lotes[lotes.length - 1].push(a); tam += a.xml.length;
      }
      const partes: any[] = [];
      for (const l of lotes) partes.push((await api.post('/mdfe/importar-xml', { xmls: l, aplicar })).data.data);
      // Junta sem repetir: o mesmo veículo/motorista em dois lotes aparece UMA vez (a do lote mais recente).
      const unico = (k: string, chave: (x: any) => string) => {
        const vistos = new Set<string>();
        return partes.flatMap((p) => p[k] || []).filter((x: any) => { const c = chave(x); if (vistos.has(c)) return false; vistos.add(c); return true; });
      };
      const r = {
        lidos: partes.reduce((a, p) => a + (p.lidos || 0), 0), ignorados: partes.flatMap((p) => p.ignorados || []),
        veiculos: unico('veiculos', (v) => v.placa), motoristas: unico('motoristas', (m) => m.cpf),
      };
      if (aplicar) {
        const nv = r.veiculos.filter((v: any) => v.acao === 'criar').length, cv = r.veiculos.filter((v: any) => v.acao === 'completar').length;
        const nm = r.motoristas.filter((m: any) => m.acao === 'criar').length;
        setFeito(`Gravado: ${nv} veículo(s) novo(s), ${cv} completado(s), ${nm} motorista(s) novo(s). Divergências não foram alteradas.`);
      }
      setPlano(r);
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao ler os XMLs.'); }
    finally { setBusy(''); }
  }
  const nCriar = plano?.veiculos?.filter((v: any) => v.acao === 'criar').length || 0;
  const nCompletar = plano?.veiculos?.filter((v: any) => v.acao === 'completar').length || 0;
  const nMot = plano?.motoristas?.filter((m: any) => m.acao === 'criar').length || 0;
  const nDiv = plano?.veiculos?.reduce((a: number, v: any) => a + (v.divergencias?.length || 0), 0) || 0;
  const temOQueGravar = nCriar + nCompletar + nMot > 0;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 860, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>Importar XMLs de MDF-e para os cadastros</div>
        <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>
          Use os XMLs de MDF-e <b>autorizados</b> da sua empresa (por exemplo, exportados do sistema anterior). O AduanExp aprende veículos, reboques, proprietários (RNTRC, tipo) e motoristas exatamente como foram à SEFAZ.
          Primeiro mostra a <b>prévia</b>; nada é gravado antes de você confirmar. Campo já preenchido <b>nunca</b> é trocado — diferença aparece como divergência.
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}>
          <input type="file" accept=".xml,text/xml" multiple onChange={(e) => escolher(e.target.files)} aria-label="Escolher XMLs de MDF-e" style={{ fontSize: 12, color: G.muted }} />
          <span style={{ fontSize: 12, color: G.muted }}>{arquivos.length ? `${arquivos.length} arquivo(s)` : ''}</span>
          <span style={{ flex: 1 }} />
          <button onClick={() => chamar(false)} disabled={!arquivos.length || !!busy} className="id-btn id-btn--sec">{busy === 'lendo' ? 'Lendo…' : 'Ver prévia'}</button>
        </div>
        {err && <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.red }}>{err}</div>}
        {feito && <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: G.accentSoft, color: G.green }}>✓ {feito}</div>}
        {plano && (
          <div style={{ marginTop: 12, overflowY: 'auto', display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: G.text }}>
              <b>{plano.lidos}</b> MDF-e lido(s) · <b>{nCriar}</b> veículo(s) novo(s) · <b>{nCompletar}</b> a completar · <b>{nMot}</b> motorista(s) novo(s) · <span style={{ color: nDiv ? G.warn : G.muted }}><b>{nDiv}</b> divergência(s)</span> · {plano.ignorados.length} ignorado(s)
            </div>
            {plano.ignorados.length > 0 && (
              <div style={{ fontSize: 12, color: G.muted }}>
                {plano.ignorados.map((x: any, i: number) => <div key={i}>✕ {x.nome}: {x.motivo}</div>)}
              </div>
            )}
            {plano.veiculos.filter((v: any) => v.acao !== 'nada' || v.divergencias?.length || v.avisos?.length).map((v: any) => (
              <div key={v.placa} style={{ padding: 10, borderRadius: 8, border: `1px solid ${G.border}` }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                  <span style={{ fontFamily: mono, fontWeight: 700, color: G.text }}>{v.placa}</span>
                  <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 700, color: v.acao === 'criar' ? G.green : v.acao === 'completar' ? G.accent : G.muted }}>{v.acao === 'criar' ? 'NOVO' : v.acao === 'completar' ? 'COMPLETAR' : 'SEM MUDANÇA'}</span>
                  <span style={{ fontSize: 12, color: G.muted }}>visto em {v.mdfes} MDF-e · mais recente {v.ultimo}</span>
                </div>
                {Object.keys(v.campos || {}).length > 0 && (
                  <div style={{ fontSize: 12, color: G.muted, marginTop: 4 }}>
                    {Object.entries(v.campos).map(([k, val]) => <span key={k} style={{ marginRight: 12 }}>{ROTULO_CAMPO[k] || k}: <b style={{ color: G.text }}>{String(val)}</b></span>)}
                  </div>
                )}
                {v.divergencias?.map((d: any, i: number) => (
                  <div key={i} style={{ fontSize: 12, color: G.warn, marginTop: 3 }}>≠ {ROTULO_CAMPO[d.campo] || d.campo}: cadastro <b>{String(d.cadastro)}</b> · XML <b>{String(d.xml)}</b> — não alterado</div>
                ))}
                {/* Revisão 27/11 (M1): o que acontece com o PROPRIETÁRIO e os avisos (ex.: RNTRC fora de 8 dígitos) aparecem. */}
                {v.dono && v.dono.acao !== 'nada' && (
                  <div style={{ fontSize: 12, color: G.accent, marginTop: 3 }}>
                    Proprietário {v.dono.doc}: {v.dono.acao === 'criar' ? 'será cadastrado em Cadastros → Proprietários' : 'terá campos vazios completados'}
                  </div>
                )}
                {v.avisos?.map((a: string, i: number) => (
                  <div key={`av${i}`} style={{ fontSize: 12, color: G.red, marginTop: 3 }}>⚠ {a}</div>
                ))}
              </div>
            ))}
            {plano.motoristas.filter((m: any) => m.acao === 'criar').length > 0 && (
              <div style={{ fontSize: 12, color: G.muted }}>
                Motoristas novos: {plano.motoristas.filter((m: any) => m.acao === 'criar').map((m: any) => m.nome).join(', ')}
              </div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button data-atalho="fechar" onClick={onClose} disabled={busy === 'gravando'} className="id-btn id-btn--sec">{feito ? 'Fechar' : 'Cancelar'}</button>
          {plano && !feito && temOQueGravar && (
            <button onClick={() => chamar(true)} disabled={!!busy} className="id-btn id-btn--acao">
              {busy === 'gravando' ? 'Gravando…' : `Confirmar e gravar (${nCriar + nCompletar} veículo(s), ${nMot} motorista(s))`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Cache de cidades por UF (as duas telas de encerramento pedem a mesma lista várias vezes).
const cacheCidades: Record<string, Promise<any[]>> = {};
function cidadesDa(uf: string): Promise<any[]> {
  if (!cacheCidades[uf]) cacheCidades[uf] = api.get(`/ref/cidades?uf=${uf}`).then((r) => r.data.data || []).catch(() => { delete cacheCidades[uf]; return []; });
  return cacheCidades[uf];
}

/** UF + município de encerramento, já preenchidos com a DESCARGA do manifesto (o caso de 100% das viagens normais). */
function LocalEncerramento({ mdfe, valor, onChange, disabled }: {
  mdfe: any; valor: { uf: string; id: string }; onChange: (v: { uf: string; id: string }) => void; disabled?: boolean;
}) {
  const [cidades, setCidades] = useState<any[]>([]);
  useEffect(() => { let vivo = true; cidadesDa(valor.uf).then((c) => vivo && setCidades(c)); return () => { vivo = false; }; }, [valor.uf]);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '80px 1fr', gap: 8 }}>
      <select disabled={disabled} value={valor.uf} onChange={(e) => onChange({ uf: e.target.value, id: '' })} style={inp} aria-label={`UF de encerramento do MDF-e ${mdfe.numero}`}>
        {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
      <select disabled={disabled} value={valor.id} onChange={(e) => onChange({ ...valor, id: e.target.value })} style={inp} aria-label={`Município de encerramento do MDF-e ${mdfe.numero}`}>
        <option value="">— selecione —</option>
        {cidades.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    </div>
  );
}
const localInicial = (m: any) => ({ uf: m.municipio_descarga_uf || m.uf_fim || 'MS', id: m.municipio_descarga_id ? String(m.municipio_descarga_id) : '' });

// ── Concluir viagem em LOTE ─────────────────────────────────────────────────────────────────
// Uma linha por manifesto, município de descarga pré-preenchido (editável). Envia UM POR VEZ pela rota individual
// e mostra o resultado de cada um — se um falhar, os outros não são afetados e o erro aparece na linha dele.
function EncerrarLoteModal({ mdfes, onClose }: { mdfes: any[]; onClose: (houveEnvio: boolean) => void }) {
  const [locais, setLocais] = useState<Record<string, { uf: string; id: string }>>(() => Object.fromEntries(mdfes.map((m) => [m.id, localInicial(m)])));
  const [res, setRes] = useState<Record<string, { ok: boolean; texto: string } | 'enviando'>>({});
  const [rodando, setRodando] = useState(false);
  const [enviou, setEnviou] = useState(false);
  const pendentes = mdfes.filter((m) => !(res[m.id] && res[m.id] !== 'enviando' && (res[m.id] as any).ok));
  const prontos = pendentes.every((m) => locais[m.id]?.id);
  async function concluir() {
    if (!confirm(`Concluir a viagem de ${pendentes.length} MDF-e na SEFAZ? O encerramento não pode ser desfeito.`)) return;
    setRodando(true); setEnviou(true);
    for (const m of pendentes) {
      setRes((r) => ({ ...r, [m.id]: 'enviando' }));
      try {
        const r = await api.post(`/mdfe/${m.id}/encerrar`, { municipio_id: Number(locais[m.id].id) });
        setRes((x) => ({ ...x, [m.id]: { ok: r.data.success !== false, texto: r.data.message || 'Encerrado.' } }));
      } catch (e: any) {
        setRes((x) => ({ ...x, [m.id]: { ok: false, texto: e?.response?.data?.message || 'Erro ao encerrar.' } }));
      }
    }
    setRodando(false);
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 760, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>Concluir viagem — encerrar {mdfes.length} MDF-e</div>
        <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>
          O local de encerramento já vem com o <b>município de descarga</b> de cada manifesto — confira e ajuste se a viagem terminou em outro lugar. Cada um vai à SEFAZ separadamente.
        </div>
        <div style={{ marginTop: 14, overflowY: 'auto', display: 'grid', gap: 8 }}>
          {mdfes.map((m) => {
            const r = res[m.id];
            const feito = r && r !== 'enviando' && r.ok;
            return (
              <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 10, alignItems: 'center', padding: 10, borderRadius: 8, border: `1px solid ${G.border}` }}>
                <div>
                  <div style={{ fontFamily: mono, fontWeight: 700, color: G.text }}>{m.serie}/{m.numero}</div>
                  <div style={{ fontSize: 12, color: G.muted }}>{m.placa || '—'} · {m.uf_inicio} → {m.uf_fim}</div>
                </div>
                <div>
                  <LocalEncerramento mdfe={m} valor={locais[m.id]} disabled={rodando || !!feito} onChange={(v) => setLocais((l) => ({ ...l, [m.id]: v }))} />
                  {r === 'enviando' && <div style={{ fontSize: 12, color: G.warn, marginTop: 5 }}>Enviando à SEFAZ…</div>}
                  {r && r !== 'enviando' && <div style={{ fontSize: 12, color: r.ok ? G.green : G.red, marginTop: 5 }}>{r.ok ? '✓ ' : '✕ '}{r.texto}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button data-atalho="fechar" onClick={() => onClose(enviou)} disabled={rodando} className="id-btn id-btn--sec">{enviou ? 'Fechar' : 'Cancelar'}</button>
          {pendentes.length > 0 && (
            <button onClick={concluir} disabled={rodando || !prontos} className="id-btn id-btn--acao">
              <Ico d={I.flag} size={14} /> {rodando ? 'Encerrando…' : `Concluir ${pendentes.length} viagem(ns)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Modal de encerramento ───────────────────────────────────────────────────────────────────
// Escopo de módulo (nunca dentro do render). O município vem de `public.cidades` filtrado pela
// UF de fim do percurso, que é onde a viagem termina em 100% dos casos normais.
function EncerrarModal({ mdfe, onClose, onConfirm }: { mdfe: any; onClose: () => void; onConfirm: (municipioId: number) => void }) {
  // 27/11: pré-preenchido com o município de DESCARGA do manifesto → concluir a viagem normal é 1 clique.
  const [local, setLocal] = useState(() => localInicial(mdfe));
  const id = local.id;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 460 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>Concluir viagem — encerrar MDF-e {mdfe.serie}/{mdfe.numero}</div>
        <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>
          Onde a viagem terminou? {mdfe.municipio_descarga_id ? <>Já preenchido com o <b>município de descarga</b> — ajuste se foi outro. </> : null}<b>O encerramento é obrigatório</b>: manifesto autorizado e não encerrado fica pendente na SEFAZ e pode impedir o próximo.
        </div>
        <div style={{ marginTop: 14 }}>
          <span style={lbl}>UF · Município</span>
          <LocalEncerramento mdfe={mdfe} valor={local} onChange={setLocal} />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button onClick={() => id && onConfirm(Number(id))} disabled={!id} className="id-btn id-btn--acao">
            <Ico d={I.flag} size={14} /> Concluir viagem
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Envio por e-mail (DAMDFE + XML) ─────────────────────────────────────────────────────────
function EmailMdfeModal({ mdfe, mdfes, onClose }: { mdfe?: any; mdfes?: any[]; onClose: () => void }) {
  // Um ou vários (lote, 27/11): um e-mail por manifesto, para o mesmo destinatário — cada envio é independente.
  const lista = mdfes ?? (mdfe ? [mdfe] : []);
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  async function enviar() {
    if (!/.+@.+\..+/.test(to.trim())) { setErr('Informe um e-mail válido.'); return; }
    setBusy(true); setErr(''); setOk('');
    const falhas: string[] = [];
    for (const m of lista) {
      try { await api.post(`/mdfe/${m.id}/email`, { to: to.trim(), mensagem: msg.trim() }); }
      catch (e: any) { falhas.push(`${m.serie}/${m.numero}: ${e?.response?.data?.message || 'falha ao enviar'}`); }
    }
    setBusy(false);
    if (falhas.length) setErr(`${lista.length - falhas.length} de ${lista.length} enviado(s). ${falhas.join(' · ')}`);
    else { setOk(lista.length === 1 ? 'Enviado!' : `${lista.length} e-mails enviados.`); setTimeout(onClose, 1400); }
  }
  const titulo = lista.length === 1 ? `MDF-e ${lista[0].serie}/${lista[0].numero}` : `${lista.length} MDF-e`;
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 480, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>Enviar {titulo} por e-mail</div>
        <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>Anexa o <b>DAMDFE (PDF)</b> e o <b>XML</b>{lista.length > 1 ? ' — um e-mail por manifesto' : ''}. Usa o SMTP de Configurações → E-mail.</div>
        {err && <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.red, border: '1px solid color-mix(in srgb, var(--id-risco) 30%, transparent)' }}>{err}</div>}
        {ok && <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: G.accentSoft, color: G.green }}>✓ {ok}</div>}
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <div><span style={lbl}>Destinatário</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="motorista@empresa.com" style={inp} /></div>
          <div><span style={lbl}>Mensagem (opcional)</span><textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Segue em anexo o MDF-e…" style={{ ...inp, resize: 'vertical' }} /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button onClick={enviar} disabled={busy} className="id-btn id-btn--acao">{busy ? 'Enviando…' : 'Enviar e-mail'}</button>
        </div>
      </div>
    </div>
  );
}

// ── Eventos sobre MDF-e já autorizado ───────────────────────────────────────────────────────
// Incluir condutor (110114), incluir documento (110115) e trocar veículo. Escopo de módulo.
// ⚠️ Trocar veículo NÃO é evento da SEFAZ: encerra o manifesto atual e abre um RASCUNHO novo com
// o veículo novo — por isso a janela pede o município onde o caminhão parou.
function EventoModal({ tipo, mdfe, onClose, onFeito }: {
  tipo: 'condutor' | 'documento' | 'veiculo'; mdfe: any; onClose: () => void; onFeito: (texto: string, erro?: boolean) => void;
}) {
  const [motoristas, setMotoristas] = useState<any[]>([]);
  const [veiculos, setVeiculos] = useState<any[]>([]);
  const [cidades, setCidades] = useState<any[]>([]);
  const [motoristaId, setMotoristaId] = useState('');
  const [chaves, setChaves] = useState('');
  const [veiculoId, setVeiculoId] = useState('');
  const [uf, setUf] = useState<string>(mdfe.uf_fim || 'MS');
  const [municipioId, setMunicipioId] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (tipo === 'condutor') api.get('/cadastros/motoristas').then((r) => setMotoristas(r.data.data || [])).catch(() => setMotoristas([]));
    if (tipo === 'veiculo') api.get('/cadastros/veiculos').then((r) => setVeiculos(r.data.data || [])).catch(() => setVeiculos([]));
  }, [tipo]);
  useEffect(() => {
    if (tipo !== 'veiculo') return;
    setMunicipioId('');
    api.get(`/ref/cidades?uf=${uf}`).then((r) => setCidades(r.data.data || [])).catch(() => setCidades([]));
  }, [tipo, uf]);

  const titulo = tipo === 'condutor' ? 'Incluir condutor' : tipo === 'documento' ? 'Incluir documento' : 'Trocar veículo';
  const lista = chaves.split(/[\s,;]+/).map((c) => c.replace(/\D/g, '')).filter(Boolean);
  const pronto = tipo === 'condutor' ? !!motoristaId : tipo === 'documento' ? lista.length > 0 : !!veiculoId && !!municipioId;

  async function confirmar() {
    setBusy(true); setErro('');
    try {
      const rota = tipo === 'condutor' ? 'condutor' : tipo === 'documento' ? 'incluir-documento' : 'trocar-veiculo';
      const body = tipo === 'condutor' ? { motorista_id: motoristaId }
        : tipo === 'documento' ? { chaves: lista }
        : { veiculo_id: veiculoId, municipio_id: Number(municipioId) };
      const r = await api.post(`/mdfe/${mdfe.id}/${rota}`, body);
      onFeito(r.data.message || 'Feito.');
    } catch (e: any) {
      setErro(e?.response?.data?.message || 'Não foi possível concluir.');
      setBusy(false);
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="id-cartao" style={{ ...janela, width: 480, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: G.text }}>{titulo} · MDF-e {mdfe.serie}/{mdfe.numero}</div>
        <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>
          {tipo === 'condutor' && 'O motorista trocou no meio da viagem. O evento vai à SEFAZ e o condutor passa a constar no manifesto, sem emitir outro.'}
          {tipo === 'documento' && 'O caminhão pegou mais carga. Cole a chave de acesso (44 dígitos) de cada NF-e — uma por linha. Elas entram no manifesto já autorizado.'}
          {tipo === 'veiculo' && <>A SEFAZ <b>não tem evento de troca de veículo</b>. O caminho correto é encerrar este manifesto (onde o caminhão parou) e emitir outro com a mesma carga no veículo novo. Eu encerro e deixo o <b>rascunho</b> pronto para você conferir e transmitir.</>}
        </div>

        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          {tipo === 'condutor' && (
            <div><span style={lbl}>Motorista</span>
              <select value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)} style={inp}>
                <option value="">— selecione —</option>
                {motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}{m.cpf ? ` · ${m.cpf}` : ''}</option>)}
              </select>
            </div>
          )}
          {tipo === 'documento' && (
            <div><span style={lbl}>Chaves de acesso</span>
              <textarea value={chaves} onChange={(e) => setChaves(e.target.value)} rows={4} placeholder="Uma chave por linha" style={{ ...inp, fontFamily: mono, resize: 'vertical' }} />
              <div style={{ fontSize: 12, color: G.subtle, marginTop: 4 }}>{lista.length} chave(s) lida(s)</div>
            </div>
          )}
          {tipo === 'veiculo' && (
            <>
              <div><span style={lbl}>Veículo que assume a carga</span>
                <select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} style={inp}>
                  <option value="">— selecione —</option>
                  {veiculos.filter((v) => String(v.id) !== String(mdfe.veiculo_id)).map((v) => <option key={v.id} value={v.id}>{v.placa}{v.tipo ? ` · ${v.tipo}` : ''}</option>)}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
                <div><span style={lbl}>UF onde parou</span><select value={uf} onChange={(e) => setUf(e.target.value)} style={inp}>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
                <div><span style={lbl}>Município onde parou</span>
                  <select value={municipioId} onChange={(e) => setMunicipioId(e.target.value)} style={inp}>
                    <option value="">— selecione —</option>
                    {cidades.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}
        </div>

        {erro && <div style={{ marginTop: 12, padding: '8px 10px', borderRadius: 8, fontSize: 12, background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.red, border: '1px solid color-mix(in srgb, var(--id-risco) 30%, transparent)' }}>{erro}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button data-atalho="fechar" onClick={onClose} disabled={busy} className="id-btn id-btn--sec">Cancelar</button>
          <button onClick={confirmar} disabled={!pronto || busy} className="id-btn id-btn--acao">
            {busy ? 'Enviando…' : tipo === 'veiculo' ? 'Encerrar e abrir rascunho' : 'Enviar à SEFAZ'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Formulário ──────────────────────────────────────────────────────────────────────────────
// Componente de escopo de MÓDULO (nunca dentro do render — input perderia o foco a cada tecla).
function MdfeForm({ editing, onClose, onSaved }: { editing: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(editing);
  const [nfes, setNfes] = useState<any[]>([]);
  const [refs, setRefs] = useState<{ veiculos: any[]; motoristas: any[]; transportadoras: any[]; cidades: any[] }>({ veiculos: [], motoristas: [], transportadoras: [], cidades: [] });
  // Seleção pela CHAVE (serve às NF-es de exportação e às de compra/entrada — 27/11/2026).
  const [sel, setSel] = useState<Set<string>>(new Set((editing.documentos || []).map((d: any) => d.chave).filter(Boolean)));
  const [cond, setCond] = useState<any[]>(editing.condutores?.length ? editing.condutores : []);
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  const set = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));
  // 27/11/2026 — dados REAIS que antes eram inventados (reboque, descarga, seguro, CIOT, contratante).
  const [reb, setReb] = useState<string[]>((editing.reboques || []).map((r: any) => r.veiculo_id));
  const [cidCarga, setCidCarga] = useState<any[]>([]);
  const [cidDesc, setCidDesc] = useState<any[]>([]);
  const [averbTxt, setAverbTxt] = useState<string>((editing.seg_averbacoes || []).join('\n'));
  const [msgPadrao, setMsgPadrao] = useState('');
  const isMaster = useAuthStore((s) => s.user?.role) === 'master';
  const soDig = (v: string) => String(v || '').replace(/\D/g, '');
  // Trava do CIOT (mesma do MeuDFe): corta a verificação depois da barra e deixa só os 12 dígitos.
  const ciotLimpo = (v: string) => soDig(String(v || '').split('/')[0]);

  useEffect(() => {
    Promise.all([
      api.get(`/mdfe/nfes-disponiveis${editing.id ? `?mdfe_id=${editing.id}` : ''}`).then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/veiculos').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/motoristas').then((r) => r.data.data || []).catch(() => []),
      api.get('/cadastros/transportadoras').then((r) => r.data.data || []).catch(() => []),
    ]).then(([n, veiculos, motoristas, transportadoras]) => {
      // Revisão 27/11: documento já no rascunho que saiu da lista (ex.: nota de compra com mais de 90 dias) NÃO some.
      const ja = new Set((n as any[]).map((x) => x.chave_acesso));
      const fora = (editing.documentos || []).filter((d: any) => d.chave && !ja.has(d.chave))
        .map((d: any) => ({ id: d.nfe_saida_id || d.id, numero: `…${String(d.chave).slice(-9, -1)}`, chave_acesso: d.chave, valor: d.valor, peso: d.peso, cliente: '(já no manifesto)', origem: d.nfe_saida_id ? 'EXPORTACAO' : 'ENTRADA' }));
      setNfes([...fora, ...n]); setRefs({ veiculos, motoristas, transportadoras, cidades: [] });
    });
  }, [editing.id]);
  // Município de carga é da UF de INÍCIO e o de descarga é da UF de FIM (a carga da 149 foi em SP).
  // UFs do percurso (infPercurso): sugere o caminho mais curto entre início e fim; o operador confirma/edita.
  const percursoUfs = useRef<string>(`${f.uf_inicio}>${f.uf_fim}`);
  useEffect(() => {
    const par = `${f.uf_inicio || 'MS'}>${f.uf_fim || 'MS'}`; const mudou = par !== percursoUfs.current; percursoUfs.current = par;
    if (!mudou && f.ufs_percurso) return;
    api.get('/mdfe/percurso-sugerido', { params: { ini: f.uf_inicio || 'MS', fim: f.uf_fim || 'MS' } })
      .then((r) => set('ufs_percurso', r.data.data?.ufs || null)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.uf_inicio, f.uf_fim]);
  useEffect(() => { api.get(`/ref/cidades?uf=${f.uf_inicio || 'MS'}`).then((r) => setCidCarga(r.data.data || [])).catch(() => setCidCarga([])); }, [f.uf_inicio]);
  useEffect(() => { api.get(`/ref/cidades?uf=${f.uf_fim || 'MS'}`).then((r) => setCidDesc(r.data.data || [])).catch(() => setCidDesc([])); }, [f.uf_fim]);
  // Manifesto NOVO vem com os padrões da empresa (seguradora/apólice/descarga) — dado real cadastrado uma vez.
  useEffect(() => {
    if (!editing._novo) return;
    api.get('/mdfe/config').then((r) => {
      const c = r.data.data || {};
      setF((o: any) => ({
        ...o,
        seg_resp: o.seg_resp ?? c.seg_resp ?? null, seg_resp_doc: o.seg_resp_doc ?? c.seg_resp_doc ?? '',
        seg_nome: o.seg_nome ?? c.seg_nome ?? '', seg_cnpj: o.seg_cnpj ?? c.seg_cnpj ?? '', seg_apolice: o.seg_apolice ?? c.seg_apolice ?? '',
        municipio_descarga_id: o.municipio_descarga_id ?? c.municipio_descarga_padrao_id ?? null,
        uf_fim: c.municipio_descarga_padrao_uf || o.uf_fim,
        tipo_carga: o.tipo_carga ?? c.tipo_carga_padrao ?? null,
      }));
    }).catch(() => {});
  }, [editing._novo]);
  async function salvarPadrao() {
    setMsgPadrao('');
    try {
      await api.put('/mdfe/config', { seg_resp: f.seg_resp || null, seg_resp_doc: f.seg_resp_doc || null, seg_nome: f.seg_nome || null,
        seg_cnpj: f.seg_cnpj || null, seg_apolice: f.seg_apolice || null, municipio_descarga_padrao_id: f.municipio_descarga_id || null,
        tipo_carga_padrao: f.tipo_carga || null });
      setMsgPadrao('✓ Seguro, município de descarga e tipo de carga salvos como padrão da empresa.');
    } catch (e: any) { setMsgPadrao(e?.response?.data?.message || 'Falha ao salvar o padrão.'); }
  }
  /** Ao escolher o cavalo, sugere a(s) carreta(s) vinculada(s) no cadastro — só se ainda não há reboque escolhido. */
  function escolherTracao(id: string | null) {
    set('veiculo_id', id);
    const v = refs.veiculos.find((x) => x.id === id);
    if (v && !reb.length) setReb([v.reboque_id, v.semi_reboque_id].filter(Boolean));
  }

  // Somatória automática: o manifesto declara valor e peso da carga, e os dois já existem nas
  // notas selecionadas. Digitar à mão aqui é convite a divergência com o que foi manifestado.
  const selecionadas = nfes.filter((n) => sel.has(n.chave_acesso));
  // Uma nota de COMPRA só: os CEPs de carga/descarga e o NCM saem do próprio XML dela (dado do documento) —
  // preenche só o que estiver vazio; o operador confere.
  useEffect(() => {
    if (selecionadas.length !== 1 || selecionadas[0].origem !== 'ENTRADA') return;
    const n = selecionadas[0];
    setF((o: any) => ({
      ...o,
      cep_carrega: o.cep_carrega || soDig(n.cep_emit || '') || o.cep_carrega,
      cep_descarrega: o.cep_descarrega || soDig(n.cep_dest || '') || o.cep_descarrega,
      ncm_predominante: o.ncm_predominante || soDig(n.ncm || '') || o.ncm_predominante,
    }));
  }, [selecionadas.length === 1 ? selecionadas[0].chave_acesso : '']); // eslint-disable-line react-hooks/exhaustive-deps
  const totalValor = selecionadas.reduce((a, n) => a + Number(n.valor || 0), 0);
  const totalPeso = selecionadas.reduce((a, n) => a + Number(n.peso || 0), 0);
  // Peso que vai no manifesto: o informado pelo operador ou, vazio, a soma das notas.
  const pesoEfetivo = Number(f.peso_informado) > 0 ? Number(f.peso_informado) : totalPeso;

  function toggleNfe(id: string) {
    setSel((s) => { const ns = new Set(s); ns.has(id) ? ns.delete(id) : ns.add(id); return ns; });
  }

  // ── Digitar ou BIPAR chave(s) (27/11, benchmark SimplesCTe) ──
  // O leitor de código de barras do DANFE "digita" os 44 dígitos + Enter: cada linha é uma chave. O servidor só
  // LOCALIZA no que o AduanExp já tem e diz, nota a nota, por que uma não pode entrar. Nada é importado daqui.
  const [chavesTxt, setChavesTxt] = useState('');
  const [chavesRes, setChavesRes] = useState<any[]>([]);
  const [buscandoChaves, setBuscandoChaves] = useState(false);
  async function localizarChaves() {
    if (!chavesTxt.trim()) return;
    setBuscandoChaves(true);
    try {
      const r = await api.post('/mdfe/localizar-chaves', { chaves: chavesTxt, mdfe_id: f.id || null });
      const res: any[] = r.data.data || [];
      const novas = res.filter((x) => x.situacao === 'disponivel').map((x) => x.doc);
      setNfes((lista) => [...novas.filter((d) => !lista.some((n) => n.chave_acesso === d.chave_acesso)), ...lista]);
      setSel((s) => { const ns = new Set(s); novas.forEach((d) => ns.add(d.chave_acesso)); return ns; });
      setChavesRes(res);
      // Mantém na caixa só o que NÃO entrou — o operador corrige e tenta de novo sem redigitar o resto.
      setChavesTxt(res.filter((x) => x.situacao !== 'disponivel').map((x) => x.chave).join('\n'));
    } catch (e: any) {
      setChavesRes([{ chave: '', situacao: 'invalida', motivo: e?.response?.data?.message || 'Falha ao localizar as chaves.' }]);
    } finally { setBuscandoChaves(false); }
  }

  /**
   * Puxa do PROCESSO das notas escolhidas o que ele já sabe do transporte: veículo,
   * transportadora, RNTRC do proprietário, produto predominante (item de maior peso) e o
   * condutor cadastrado no veículo.
   *
   * Regra: **nunca sobrescreve o que já está preenchido.** Quem digitou tem razão sobre o
   * sistema — a sugestão só preenche buraco. Foi a mesma escolha feita no "Preencher dos MICs"
   * do CRT, e é o que permite clicar sem medo depois de já ter mexido no formulário.
   */
  async function preencherDasNfes() {
    setErr('');
    const exp = selecionadas.filter((n) => n.origem !== 'ENTRADA').map((n) => n.id);
    if (!exp.length) { setErr('“Preencher das NF-es” usa o processo das notas de EXPORTAÇÃO — selecione ao menos uma.'); return; }
    const s = await api.post('/mdfe/sugestao', { nfe_ids: exp })
      .then((r) => r.data.data)
      .catch((e: any) => { setErr(e?.response?.data?.message || 'Falha ao buscar os dados das notas.'); return null; });
    if (!s) return;
    if (s.divergencia?.length) { setErr(s.divergencia.join(' ')); return; }
    setF((o: any) => ({
      ...o,
      veiculo_id: o.veiculo_id || s.veiculo_id || null,
      transportadora_id: o.transportadora_id || s.transportadora_id || null,
      rntrc: o.rntrc || s.rntrc || '',
      produto_predominante: o.produto_predominante || s.produto_predominante || '',
    }));
    if (!cond.length && s.condutores?.length) setCond(s.condutores);
  }
  function addCondutor() { setCond((c) => [...c, { nome: '', cpf: '', motorista_id: '' }]); }
  function setCondutor(i: number, k: string, v: any) {
    setCond((arr) => arr.map((c, idx) => {
      if (idx !== i) return c;
      if (k === 'motorista_id') {
        const m = refs.motoristas.find((x) => x.id === v);
        // Puxa nome e CPF do cadastro: o MDF-e exige CPF de 11 dígitos, e digitar de novo é
        // onde nasce a divergência entre o condutor cadastrado e o manifestado.
        return { ...c, motorista_id: v, nome: m ? `${m.nome} ${m.sobrenome || ''}`.trim() : c.nome, cpf: m?.cpf || c.cpf };
      }
      return { ...c, [k]: v };
    }));
  }

  // ── Wizard no modelo do MeuDFe (27/11/2026): trilho de seções → Rascunho / Conferir → Conferência → Transmitir ──
  const [secao, setSecao] = useState('emitente');
  const [stage, setStage] = useState<'edit' | 'conferencia'>('edit');
  const [mdfeId, setMdfeId] = useState<string | null>(editing._novo ? null : editing.id);
  const [salvo, setSalvo] = useState(false);
  const [gravou, setGravou] = useState(false);
  const [busy, setBusy] = useState<'' | 'salvando' | 'conferindo' | 'transmitindo'>('');
  const [conf, setConf] = useState<{ pendencias: any[]; payload: any; avisos?: string[] } | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string; pend?: any[] } | null>(null);
  // Vindo do botão "Conferir" da lista (27/11): abre DIRETO na Conferência, lendo o rascunho já salvo — sem regravar
  // (regravar antes de a lista de notas carregar apagaria os documentos do rascunho).
  useEffect(() => {
    if (!editing._conferir || !editing.id) return;
    setBusy('conferindo');
    api.get(`/mdfe/${editing.id}/previa`)
      .then((r) => { setConf(r.data.data); setStage('conferencia'); })
      .catch((e) => setErr(e?.response?.data?.message || 'Falha ao conferir.'))
      .finally(() => setBusy(''));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function montarPayload() {
    return {
      ...f,
      valor_carga: totalValor, peso_carga: pesoEfetivo, peso_informado: Number(f.peso_informado) > 0 ? Number(f.peso_informado) : null,
      condutores: cond.filter((c) => String(c.nome || '').trim()),
      reboques: reb.filter(Boolean).map((id) => ({ veiculo_id: id })),
      seg_averbacoes: averbTxt.split('\n'),
      ciot: ciotLimpo(f.ciot || ''),
      // Documentos herdam o município de DESCARGA do manifesto — nunca o de carga.
      documentos: selecionadas.map((n) => ({
        tipo: 'NFE', chave: n.chave_acesso, nfe_saida_id: n.origem === 'ENTRADA' ? null : n.id, valor: n.valor, peso: n.peso,
        municipio_descarga_id: f.municipio_descarga_id || null,
      })),
    };
  }

  /** Grava o rascunho (cria na 1ª vez, atualiza depois). Devolve o id ou null. */
  async function gravar(): Promise<string | null> {
    setErr(''); setSalvo(false);
    if (!f.uf_inicio || !f.uf_fim) { setErr('Informe as UFs de início e fim do percurso (seção Rota).'); setSecao('rota'); return null; }
    if (!sel.size) { setErr('Selecione ao menos uma NF-e para manifestar (seção Documentos).'); setSecao('docs'); return null; }
    const temSeguro = !!(f.seg_nome || f.seg_cnpj || f.seg_apolice || averbTxt.trim());
    if (temSeguro && !f.seg_resp) { setErr('Seguro: escolha quem é o responsável (emitente ou contratante).'); setSecao('seguro'); return null; }
    try {
      let id = mdfeId;
      if (!id) id = (await api.post('/mdfe', montarPayload())).data.data.id as string;
      else await api.put(`/mdfe/${id}`, montarPayload());
      setMdfeId(id); setSalvo(true); setGravou(true);
      return id;
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); return null; }
  }
  async function rascunho() { setBusy('salvando'); await gravar(); setBusy(''); }
  async function conferir() {
    setBusy('conferindo');
    const id = await gravar();
    if (id) {
      try { setConf((await api.get(`/mdfe/${id}/previa`)).data.data); setResultado(null); setStage('conferencia'); }
      catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao conferir.'); }
    }
    setBusy('');
  }
  async function transmitir() {
    if (!mdfeId) return;
    const prod = conf?.payload?.ambiente === 'producao';
    if (prod && !window.confirm(`Transmitir o MDF-e ${f.serie}/${f.numero} à SEFAZ em PRODUÇÃO? O documento passa a ter valor fiscal.`)) return;
    setBusy('transmitindo');
    try {
      const r = await api.post(`/mdfe/${mdfeId}/emitir`);
      setResultado({ ok: r.data.success !== false, texto: r.data.message || 'Transmitido.' });
    } catch (e: any) {
      const d = e?.response?.data;
      setResultado({ ok: false, texto: d?.message || 'Falha ao transmitir.', pend: d?.data?.pendencias });
    } finally { setBusy(''); setGravou(true); }
  }
  const fechar = () => (gravou ? onSaved() : onClose());

  /** Pendência → seção onde se corrige (as do emitente se corrigem em Configurações). */
  function secaoDe(campo: string): string | null {
    const c = String(campo || '');
    if (/^emitente\./.test(c)) return null;
    if (/^(uf_|municipio_)/.test(c)) return 'rota';
    if (/^(veiculo|reboques|condutores)/.test(c)) return 'veiculo';
    if (/^documentos/.test(c)) return 'docs';
    if (/^(seg_|ciot|contratante|pag_)/.test(c)) return 'seguro';
    if (/^tipo_emitente/.test(c)) return 'emitente';
    return 'carga';
  }

  const card: React.CSSProperties = { background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16 };
  const escolha = (on: boolean): React.CSSProperties => ({ textAlign: 'left', padding: '14px 16px', border: `1px solid ${on ? G.accentEdge : G.border}`, borderRadius: 12, background: on ? G.accentSoft : 'transparent', cursor: 'pointer', color: G.text });

  // ── Seções ──
  const secEmitente = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 12 }}>
        <button type="button" onClick={() => set('tipo_emitente', 2)} style={escolha(Number(f.tipo_emitente ?? 2) === 2)}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Transportando mercadoria própria</div>
          <div style={{ fontFamily: mono, fontSize: 12, color: G.subtle, marginTop: 2 }}>carga própria · NF-e</div>
          <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>A empresa é dona da mercadoria — mesmo com caminhão de terceiro (autônomo ou transportadora, inclusive a do grupo). Manifesta <b>NF-es</b> (exportação ou compra).</div>
        </button>
        <button type="button" onClick={() => set('tipo_emitente', 1)} style={escolha(Number(f.tipo_emitente) === 1)}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Fazendo frete para terceiros</div>
          <div style={{ fontFamily: mono, fontSize: 12, color: G.subtle, marginTop: 2 }}>prestador de serviço de transporte · CT-e</div>
          <div style={{ fontSize: 12, color: G.subtle, marginTop: 4, lineHeight: 1.5 }}>A empresa é a transportadora e a carga é de outro. Só aceita <b>CT-e</b>, exige RNTRC, contratante e seguro.</div>
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '120px 160px', gap: 12 }}>
        <div><span style={lbl}>Série</span><input type="number" value={f.serie ?? 1} onChange={(e) => set('serie', Number(e.target.value))} disabled={!!mdfeId} style={{ ...inp, fontFamily: mono }} /></div>
        <div><span style={lbl}>Número</span><input type="number" value={f.numero ?? ''} onChange={(e) => set('numero', Number(e.target.value))} disabled={!!mdfeId} style={{ ...inp, fontFamily: mono }} /></div>
      </div>
    </div>
  );

  const secDocs = (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div style={{ fontSize: 12, color: G.subtle, lineHeight: 1.5 }}>
          <b>Exportação</b> (autorizadas) e <b>compra</b> (notas de entrada dos últimos 90 dias com frete por conta da empresa — o trecho fornecedor → empresa). Valor e peso vêm daqui — não se digita.
        </div>
        <button type="button" onClick={preencherDasNfes} disabled={!sel.size}
          title="Traz veículo, transportadora, produto predominante e condutor do processo das notas de exportação selecionadas"
          className="id-btn id-btn--sec id-btn--compacto" style={{ flex: 'none', borderColor: G.accentEdge, color: G.accent }}>
          <Ico d={I.refresh} size={13} /> Preencher das NF-es
        </button>
      </div>
      <details style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 8, border: `1px dashed ${G.border}` }} open={chavesRes.length > 0 || undefined}>
        <summary style={{ cursor: 'pointer', fontSize: 12, color: G.text, fontWeight: 600 }}>Tem a nota na mão? Digite ou bipe a chave de acesso</summary>
        <div style={{ fontSize: 12, color: G.subtle, margin: '6px 0 8px', lineHeight: 1.5 }}>
          Uma chave por linha — o leitor de código de barras do DANFE preenche sozinho. A nota precisa já estar no AduanExp (exportação autorizada ou compra importada).
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <textarea value={chavesTxt} onChange={(e) => setChavesTxt(e.target.value)} rows={3} aria-label="Chaves de acesso, uma por linha"
            placeholder="44 dígitos por linha (ex.: lidos do código de barras do DANFE)" style={{ ...inp, fontFamily: mono, resize: 'vertical', flex: 1 }} />
          <button type="button" onClick={localizarChaves} disabled={buscandoChaves || !chavesTxt.trim()}
            className="id-btn id-btn--sec" style={{ flex: 'none', borderColor: G.accentEdge, color: G.accent }}>
            {buscandoChaves ? 'Localizando…' : 'Adicionar'}
          </button>
        </div>
        {chavesRes.length > 0 && (
          <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
            {chavesRes.map((x, i) => (
              <div key={x.chave + i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, color: x.situacao === 'disponivel' ? G.green : x.situacao === 'nao_importada' ? G.warn : G.red }}>
                <span style={{ fontFamily: mono, flex: 'none' }}>{x.chave ? `…${x.chave.slice(-10)}` : ''}</span>
                <span style={{ flex: 1 }}>{x.situacao === 'disponivel' ? `✓ ${x.doc.origem === 'ENTRADA' ? 'Compra' : 'Exportação'} nº ${x.doc.numero} adicionada e marcada.` : x.motivo}</span>
                {x.situacao === 'nao_importada' && (
                  <a href={`/exportacao/nfe-compra?chave=${x.chave}`} target="_blank" rel="noopener noreferrer" style={{ flex: 'none', color: 'var(--ae-info)' }}>Importar em Compras ↗</a>
                )}
              </div>
            ))}
          </div>
        )}
      </details>
      {nfes.length === 0 && <div style={{ fontSize: 12, color: G.subtle }}>Nenhuma NF-e disponível.</div>}
      <div style={{ display: 'grid', gap: 6, overflowX: 'auto' }}>
        {nfes.map((n) => (
          <label key={n.chave_acesso} style={{ display: 'grid', gridTemplateColumns: '24px 76px 100px minmax(120px,1fr) 150px 140px', minWidth: 660, gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 8, cursor: 'pointer', border: `1px solid ${sel.has(n.chave_acesso) ? G.accentEdge : G.border}`, background: sel.has(n.chave_acesso) ? G.accentSoft : 'transparent' }}>
            <input type="checkbox" checked={sel.has(n.chave_acesso)} onChange={() => toggleNfe(n.chave_acesso)} />
            <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 700, color: n.origem === 'ENTRADA' ? G.warn : G.accent }}>{n.origem === 'ENTRADA' ? 'COMPRA' : 'EXPORT.'}</span>
            <span style={{ fontFamily: mono, fontSize: 12.5, fontWeight: 700, color: G.text }}>{n.numero}</span>
            <span style={{ fontSize: 12, color: G.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.cliente || '—'}</span>
            <span style={{ fontFamily: mono, fontSize: 12, textAlign: 'right', color: Number(n.peso) > 0 ? G.muted : G.red }}>{Number(n.peso) > 0 ? `${q4(n.peso)} kg` : 'SEM PESO'}</span>
            <span style={{ fontFamily: mono, fontSize: 12, textAlign: 'right', color: G.text }}>{fmtBRL(n.valor)}</span>
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, justifyContent: 'flex-end', marginTop: 12, paddingTop: 12, borderTop: `1px solid ${G.border}` }}>
        <div style={{ marginRight: 'auto', width: 230 }}>
          <span style={lbl}>Peso real da carga (kg), se diferente</span>
          <input inputMode="numeric" value={f.peso_informado ? Math.round(Number(f.peso_informado)) : ''} placeholder="vazio = soma das notas"
            onChange={(e) => set('peso_informado', Number(soDig(e.target.value).slice(0, 6)) || null)} style={{ ...inp, fontFamily: mono }} />
        </div>
        <div style={{ textAlign: 'right' }}><span style={lbl}>Peso das notas (bruto)</span><div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: G.text }}>{q4(totalPeso)} kg</div></div>
        <div style={{ textAlign: 'right' }}><span style={lbl}>Valor da carga</span><div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: G.accent }}>{fmtBRL(totalValor)}</div></div>
      </div>
    </div>
  );

  const secRota = (
    <div className="idg-g12" style={{ display: 'grid', gap: 12 }}>
      <div style={{ gridColumn: 'span 3' }}><span style={lbl}>UF de início</span><select value={f.uf_inicio || 'MS'} onChange={(e) => { set('uf_inicio', e.target.value); set('municipio_carga_id', null); }} style={inp}>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
      <div style={{ gridColumn: 'span 9' }}><span style={lbl}>Município de CARREGAMENTO ({f.uf_inicio || 'MS'}) — onde o caminhão carrega</span>
        <select value={f.municipio_carga_id || ''} onChange={(e) => set('municipio_carga_id', e.target.value ? Number(e.target.value) : null)} style={inp}>
          <option value="">—</option>{cidCarga.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </div>
      <div style={{ gridColumn: 'span 3' }}><span style={lbl}>UF de fim</span><select value={f.uf_fim || 'MS'} onChange={(e) => { set('uf_fim', e.target.value); set('municipio_descarga_id', null); }} style={inp}>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
      <div style={{ gridColumn: 'span 9' }}><span style={lbl}>Município de DESCARREGAMENTO ({f.uf_fim || 'MS'}) — onde a carga é entregue</span>
        <select value={f.municipio_descarga_id || ''} onChange={(e) => set('municipio_descarga_id', e.target.value ? Number(e.target.value) : null)} style={inp}>
          <option value="">—</option>{cidDesc.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </div>
      <div style={{ gridColumn: 'span 8' }}><span style={lbl}>UFs do percurso (entre início e fim, em ordem)</span><input value={f.ufs_percurso || ''} placeholder='ex.: SC,PR — vazio se as UFs forem vizinhas' onChange={(e) => set('ufs_percurso', e.target.value.toUpperCase().replace(/[^A-Z,]/g, '') || null)} style={inp} /><span style={{ ...lbl, textTransform: 'none', opacity: 0.8 }}>Sugerido pelo caminho mais curto; confira com a rota real. Sem isso a SEFAZ recusa (663) quando início e fim não são vizinhos.</span></div>
      <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Início da viagem (opcional)</span><input type="date" value={f.data_inicio_viagem ? String(f.data_inicio_viagem).slice(0, 10) : ''} onChange={(e) => set('data_inicio_viagem', e.target.value || null)} style={inp} /></div>
    </div>
  );

  const secVeiculo = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div><span style={lbl}>Veículo de tração</span>
          <select value={f.veiculo_id || ''} onChange={(e) => escolherTracao(e.target.value || null)} style={inp}>
            <option value="">—</option>
            {refs.veiculos.filter((v) => !v.tipo || /cavalo|tra|truck/i.test(v.tipo)).map((v) => <option key={v.id} value={v.id}>{v.placa}{v.proprietario_nome ? ` · ${v.proprietario_nome}` : ''}</option>)}
          </select>
        </div>
        <div><span style={lbl}>Transportadora</span>
          <select value={f.transportadora_id || ''} onChange={(e) => set('transportadora_id', e.target.value || null)} style={inp}>
            <option value="">—</option>{refs.transportadoras.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </div>
      </div>
      <div>
        <span style={lbl}>Reboques / semirreboques (até 3 — tara, capacidade e carroceria vêm do cadastro)</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <select key={i} value={reb[i] || ''} onChange={(e) => setReb((arr) => { const n = [...arr]; n[i] = e.target.value; return n.filter((x, j) => x || j < i); })} style={inp}>
              <option value="">— {i === 0 ? 'sem reboque' : 'nenhum'} —</option>
              {refs.veiculos.filter((v) => /reboque/i.test(v.tipo || '') && v.id !== f.veiculo_id).map((v) => <option key={v.id} value={v.id}>{v.placa}{v.proprietario_nome ? ` · ${v.proprietario_nome}` : ''}</option>)}
            </select>
          ))}
        </div>
      </div>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>Condutores</div>
            <div style={{ fontSize: 12, color: G.subtle, marginTop: 2 }}>O MDF-e exige <b>CPF válido</b> — motorista estrangeiro sem CPF não pode conduzir o trecho brasileiro manifestado.</div>
          </div>
          <button onClick={addCondutor} className="id-btn id-btn--sec id-btn--compacto"><Ico d={I.plus} size={13} /> Adicionar</button>
        </div>
        {cond.length === 0 && <div style={{ fontSize: 12, color: G.subtle }}>Nenhum condutor. Adicione ao menos um.</div>}
        {cond.map((c, i) => (
          <div key={i} className="idg-condutor">
            <div><span style={lbl}>Do cadastro</span>
              <select value={c.motorista_id || ''} onChange={(e) => setCondutor(i, 'motorista_id', e.target.value)} style={inp}>
                <option value="">— digitar manualmente —</option>
                {refs.motoristas.map((m) => <option key={m.id} value={m.id}>{`${m.nome} ${m.sobrenome || ''}`.trim()}</option>)}
              </select>
            </div>
            <div><span style={lbl}>Nome</span><input value={c.nome || ''} onChange={(e) => setCondutor(i, 'nome', e.target.value)} style={inp} /></div>
            <div><span style={lbl}>CPF</span><input value={c.cpf || ''} onChange={(e) => setCondutor(i, 'cpf', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <button onClick={() => setCond((arr) => arr.filter((_, idx) => idx !== i))} className="id-btn id-btn--sec" aria-label="Remover condutor" style={{ color: G.red, padding: '0 11px' }}><Ico d={I.trash} size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );

  const secSeguro = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={card}>
        <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>Seguro da carga</div>
        <div style={{ fontSize: 12, color: G.subtle, margin: '2px 0 10px' }}>Obrigatório para prestador de serviço; em carga própria, informe se a viagem tem seguro. Vai para o MDF-e exatamente como digitado — sem apólice fictícia.</div>
        <div className="idg-g12" style={{ display: 'grid', gap: 12 }}>
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Responsável pelo seguro</span>
            <select value={f.seg_resp ?? ''} onChange={(e) => set('seg_resp', e.target.value ? Number(e.target.value) : null)} style={inp}>
              <option value="">— sem seguro —</option><option value={1}>Emitente do MDF-e</option><option value={2}>Contratante do serviço</option>
            </select>
          </div>
          {Number(f.seg_resp) === 2 && <div style={{ gridColumn: 'span 4' }}><span style={lbl}>CPF/CNPJ do responsável</span><input value={f.seg_resp_doc || ''} onChange={(e) => set('seg_resp_doc', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>}
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Seguradora (até 30)</span><input value={f.seg_nome || ''} maxLength={30} onChange={(e) => set('seg_nome', e.target.value)} placeholder="ex.: SEGUROS SURA S/A" style={inp} /></div>
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>CNPJ da seguradora</span><input value={f.seg_cnpj || ''} onChange={(e) => set('seg_cnpj', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Nº da apólice</span><input value={f.seg_apolice || ''} maxLength={20} onChange={(e) => set('seg_apolice', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 12' }}><span style={lbl}>Averbações (uma por linha)</span><textarea value={averbTxt} onChange={(e) => setAverbTxt(e.target.value)} rows={2} style={{ ...inp, fontFamily: mono, resize: 'vertical' }} /></div>
        </div>
      </div>
      <div style={card}>
        <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>CIOT e contratante</div>
        <div style={{ fontSize: 12, color: G.subtle, margin: '2px 0 10px' }}>CIOT: frete contratado de transportador autônomo/TAC ou equiparado (ETC com até 3 veículos). Contratante: obrigatório quando o emitente é prestador.</div>
        <div className="idg-g12" style={{ display: 'grid', gap: 12 }}>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>CIOT (12 dígitos)</span><input value={f.ciot || ''} onChange={(e) => set('ciot', ciotLimpo(e.target.value))} placeholder="ex.: 520.050.255.088" style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>CPF/CNPJ de quem gerou o CIOT</span><input value={f.ciot_doc || ''} onChange={(e) => set('ciot_doc', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Contratante — nome</span><input value={f.contratante_nome || ''} maxLength={60} onChange={(e) => set('contratante_nome', e.target.value)} style={inp} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Contratante — CPF/CNPJ</span><input value={f.contratante_doc || ''} onChange={(e) => set('contratante_doc', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>
        </div>
      </div>
      <div style={card}>
        <div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>Pagamento do frete {selecionadas.length === 1 ? '(obrigatório: carga lotação)' : '(opcional)'}</div>
        <div style={{ fontSize: 12, color: G.subtle, margin: '2px 0 10px' }}>Regra da SEFAZ (NT 2025.001, rejeição 302): MDF-e com 1 só documento, de prestador de serviço ou com veículo de terceiro, informa quem paga, o valor do frete e do contrato e como é pago.</div>
        <div className="idg-g12" style={{ display: 'grid', gap: 12 }}>
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Quem paga — nome</span><input value={f.pag_nome || ''} maxLength={60} onChange={(e) => set('pag_nome', e.target.value)} style={inp} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Quem paga — CPF/CNPJ</span><input value={f.pag_doc || ''} onChange={(e) => set('pag_doc', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 2' }}><span style={lbl}>&nbsp;</span><button type="button" className="id-btn id-btn--sec id-btn--compacto" title="Copia o nome e o CPF/CNPJ do contratante" onClick={() => { set('pag_nome', f.contratante_nome || ''); set('pag_doc', f.contratante_doc || ''); }}>Usar o contratante</button></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Forma de pagamento</span>
            <select value={f.pag_ind ?? ''} onChange={(e) => set('pag_ind', e.target.value === '' ? null : Number(e.target.value))} style={inp}><option value="">— escolha —</option><option value={0}>À vista</option><option value={1}>A prazo</option></select>
          </div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Valor do frete (R$)</span><input type="number" min="0" step="0.01" value={f.pag_valor_frete ?? ''} onChange={(e) => set('pag_valor_frete', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Valor total do contrato (R$)</span><input type="number" min="0" step="0.01" value={f.pag_valor_contrato ?? ''} onChange={(e) => set('pag_valor_contrato', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 12', fontSize: 12, color: G.subtle }}>Dados bancários (opcional; use <b>uma</b> forma): PIX, CNPJ da instituição de pagamento (IPEF) ou banco + agência.</div>
          <div style={{ gridColumn: 'span 4' }}><span style={lbl}>Chave PIX</span><input value={f.pag_pix || ''} maxLength={60} onChange={(e) => set('pag_pix', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>CNPJ da IPEF</span><input value={f.pag_cnpj_ipef || ''} onChange={(e) => set('pag_cnpj_ipef', soDig(e.target.value).slice(0, 14))} style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Banco</span><input value={f.pag_banco || ''} onChange={(e) => set('pag_banco', soDig(e.target.value).slice(0, 3))} placeholder="ex.: 237" style={{ ...inp, fontFamily: mono }} /></div>
          <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Agência</span><input value={f.pag_agencia || ''} maxLength={10} onChange={(e) => set('pag_agencia', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
        </div>
      </div>
      {isMaster && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="button" onClick={salvarPadrao} className="id-btn id-btn--sec id-btn--compacto">Salvar seguro, descarga e tipo de carga como padrão da empresa</button>
          {msgPadrao && <span style={{ fontSize: 12, color: msgPadrao.startsWith('✓') ? G.green : G.red }}>{msgPadrao}</span>}
        </div>
      )}
    </div>
  );

  const secCarga = (
    <div className="idg-g12" style={{ display: 'grid', gap: 12 }}>
      <div style={{ gridColumn: 'span 8' }}><span style={lbl}>Produto predominante</span><input value={f.produto_predominante || ''} maxLength={120} onChange={(e) => set('produto_predominante', e.target.value)} placeholder="ex.: REFRIGERANTES" style={inp} /></div>
      <div style={{ gridColumn: 'span 4' }}><span style={lbl}>NCM predominante{selecionadas.length === 1 ? ' (obrigatório na lotação)' : ' (opcional)'}</span><input value={f.ncm_predominante || ''} onChange={(e) => set('ncm_predominante', soDig(e.target.value).slice(0, 8))} style={{ ...inp, fontFamily: mono }} /></div>
      <div style={{ gridColumn: 'span 6' }}><span style={lbl}>Tipo de carga</span>
        <select value={f.tipo_carga || ''} onChange={(e) => set('tipo_carga', e.target.value || null)} style={inp}>
          <option value="">— escolha —</option>{TIPOS_CARGA.map(([c, t]) => <option key={c} value={c}>{c} · {t}</option>)}
        </select>
      </div>
      <div style={{ gridColumn: 'span 3' }}><span style={lbl}>Declarar o peso em</span>
        <select value={f.unidade_peso ?? 1} onChange={(e) => set('unidade_peso', Number(e.target.value))} style={inp}><option value={1}>KG</option><option value={2}>TON (converte)</option></select>
      </div>
      <div style={{ gridColumn: 'span 3' }}><span style={lbl}>RNTRC do emitente (se tiver)</span><input value={f.rntrc || ''} onChange={(e) => set('rntrc', soDig(e.target.value).slice(0, 8))} style={{ ...inp, fontFamily: mono }} /></div>
      {selecionadas.length === 1 && <>
        <div style={{ gridColumn: 'span 12', fontSize: 12, color: G.subtle }}>Com <b>1 documento</b> o MDF-e é carga lotação — a SEFAZ exige os CEPs. Na nota de compra eles vêm do próprio XML; confira.</div>
        <div style={{ gridColumn: 'span 4' }}><span style={lbl}>CEP de carregamento</span><input value={f.cep_carrega || ''} onChange={(e) => set('cep_carrega', soDig(e.target.value).slice(0, 8))} style={{ ...inp, fontFamily: mono }} /></div>
        <div style={{ gridColumn: 'span 4' }}><span style={lbl}>CEP de descarregamento</span><input value={f.cep_descarrega || ''} onChange={(e) => set('cep_descarrega', soDig(e.target.value).slice(0, 8))} style={{ ...inp, fontFamily: mono }} /></div>
      </>}
      <div style={{ gridColumn: 'span 12' }}><span style={lbl}>Observações (informações complementares)</span><input value={f.observacoes || ''} onChange={(e) => set('observacoes', e.target.value)} style={inp} /></div>
    </div>
  );

  const prestador = Number(f.tipo_emitente) === 1;
  const secoes: FichaSection[] = [
    { id: 'emitente', label: 'Tipo de emitente', total: 1, filled: 1, content: secEmitente },
    { id: 'docs', label: 'Documentos', total: 1, filled: sel.size ? 1 : 0, content: secDocs },
    { id: 'rota', label: 'Rota', total: 4, filled: [f.uf_inicio, f.uf_fim, f.municipio_carga_id, f.municipio_descarga_id].filter(Boolean).length, content: secRota },
    { id: 'veiculo', label: 'Veículo e condutores', total: 2, filled: [f.veiculo_id, cond.length ? 'x' : ''].filter(Boolean).length, content: secVeiculo },
    { id: 'seguro', label: 'Seguro, CIOT, contratante e pagamento', total: prestador ? 3 : 0, filled: [f.seg_nome && f.seg_apolice, averbTxt.trim(), f.contratante_doc].filter(Boolean).length, content: secSeguro },
    { id: 'carga', label: 'Carga', total: selecionadas.length === 1 ? 4 : 2,
      filled: [f.produto_predominante, f.tipo_carga, ...(selecionadas.length === 1 ? [f.cep_carrega, f.cep_descarrega] : [])].filter(Boolean).length, content: secCarga },
  ];
  const ambienteConf = conf?.payload?.ambiente === 'producao' ? 'PRODUÇÃO' : 'HOMOLOGAÇÃO';

  return (
    <div className="id-raiz idc-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
     <div className="idm-pg idg-ficha">
      <div className="id-hero" style={{ padding: '16px 28px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Ico d={I.truck} size={20} color={G.accent} />
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo" style={{ letterSpacing: '.16em' }}>MDF-e · Manifesto {mdfeId ? '· rascunho salvo' : ''}</div>
            <h1 style={{ margin: '2px 0 0', font: '700 22px var(--id-f-titulo)', color: '#fff' }}>
              {stage === 'conferencia' ? `Conferência · MDF-e ${f.serie}/${f.numero}` : mdfeId ? `MDF-e ${f.serie}/${f.numero}` : `Novo MDF-e ${f.serie}/${f.numero}`}
            </h1>
          </div>
        </div>
        <button data-atalho="fechar" onClick={fechar} className="id-btn id-btn--sec">Fechar</button>
      </div>

      {err && stage === 'edit' && <div style={{ flex: 'none', margin: '12px 28px 0', background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: G.red, padding: '9px 13px', borderRadius: 8, fontSize: 12.5 }}>{err}</div>}

      {stage === 'edit' ? (
        <FichaShell sections={secoes} active={secao} onActive={setSecao} onCancel={fechar} onSave={rascunho} saving={!!busy} saveLabel="Salvar rascunho"
          footerInfo={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontFamily: mono, fontSize: 12.5, color: G.muted }}>
              Carga <b style={{ color: G.text }}>{fmtBRL(totalValor)}</b> · <b style={{ color: G.text }}>{q4(pesoEfetivo)} kg</b>
              {salvo && <span style={{ color: G.green, fontFamily: 'inherit' }}>✓ rascunho salvo</span>}
            </span>
          }
          footerActions={
            <button onClick={conferir} disabled={!!busy} className="id-btn id-btn--acao">
              {busy === 'conferindo' ? 'Conferindo…' : 'Conferir'}
            </button>
          } />
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {resultado ? (
            <div style={{ ...card, textAlign: 'center', padding: '36px 20px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: resultado.ok ? G.green : G.red }}>{resultado.ok ? `MDF-e ${f.serie}/${f.numero} autorizado` : 'Não autorizado'}</div>
              <div style={{ fontSize: 13, color: G.muted, maxWidth: 560 }}>{resultado.texto}</div>
              {resultado.pend?.length ? <ul style={{ textAlign: 'left', fontSize: 12.5, color: G.text }}>{resultado.pend.map((p: any, i: number) => <li key={i}>{p.mensagem}</li>)}</ul> : null}
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                {!resultado.ok && <button onClick={() => { setStage('edit'); setResultado(null); }} className="id-btn id-btn--sec">Voltar e corrigir</button>}
                <button onClick={onSaved} className="id-btn id-btn--acao">Ir para a lista</button>
              </div>
            </div>
          ) : conf?.pendencias?.length ? (
            <div style={{ ...card, borderColor: 'color-mix(in srgb, var(--id-risco) 40%, transparent)' }}>
              {conf.avisos?.map((a) => <div key={a} role="alert" style={{ color: G.warn, fontSize: 12.5, marginBottom: 8 }}>⚠ {a}</div>)}
              <div style={{ fontSize: 14, fontWeight: 700, color: G.red, marginBottom: 8 }}>Falta resolver antes de transmitir ({conf.pendencias.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {conf.pendencias.map((p: any, i: number) => {
                  const s = secaoDe(p.campo);
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5, color: G.text }}>
                      <span style={{ flex: 1 }}>• {p.mensagem}</span>
                      {s && <button onClick={() => { setSecao(s); setStage('edit'); }} className="id-btn id-btn--sec id-btn--compacto">Ir para a seção</button>}
                    </div>
                  );
                })}
              </div>
              <div style={{ marginTop: 14 }}><button onClick={() => setStage('edit')} className="id-btn id-btn--sec">‹ Voltar e editar</button></div>
            </div>
          ) : (
            <>
              <div role="status" style={ambienteConf === 'PRODUÇÃO'
                ? { padding: '12px 14px', borderRadius: 10, background: 'color-mix(in srgb, var(--id-aviso) 18%, transparent)', border: '2px solid var(--id-aviso)', color: G.warn, fontSize: 14, fontWeight: 800 }
                : { padding: '11px 14px', borderRadius: 10, background: 'color-mix(in srgb, var(--id-ok) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--id-ok) 40%, transparent)', color: G.green, fontSize: 13, fontWeight: 600 }}>
                Sem pendências — pronto para transmitir em {ambienteConf}{ambienteConf === 'PRODUÇÃO' ? ' (valor fiscal real)' : ' (sem valor fiscal)'}
              </div>
              {conf?.avisos?.map((a) => <div key={a} role="alert" style={{ padding: '10px 14px', borderRadius: 10, border: `1px solid ${G.warn}`, color: G.text, fontSize: 12.5 }}>⚠ {a}</div>)}
              {Number(f.peso_informado) > 0 && Number(f.peso_informado) !== totalPeso && (
                <div style={{ padding: '10px 14px', borderRadius: 10, border: `1px solid ${G.warn}`, color: G.text, fontSize: 12.5 }}>
                  Atenção: peso informado <b>{q4(pesoEfetivo)} kg</b>; a soma das notas é <b>{q4(totalPeso)} kg</b>. Vai para a SEFAZ o peso informado.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 10 }}>
                <div style={card}><span style={lbl}>Rota</span><div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>{f.uf_inicio} → {f.uf_fim}</div><div style={{ fontSize: 12, color: G.subtle }}>{cidCarga.find((c) => c.id === f.municipio_carga_id)?.nome || '—'} → {cidDesc.find((c) => c.id === f.municipio_descarga_id)?.nome || '—'}</div></div>
                <div style={card}><span style={lbl}>Veículo</span><div style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, color: G.text }}>{[refs.veiculos.find((v) => v.id === f.veiculo_id)?.placa, ...reb.map((id) => refs.veiculos.find((v) => v.id === id)?.placa)].filter(Boolean).join(' / ') || '—'}</div><div style={{ fontSize: 12, color: G.subtle }}>{cond.map((c) => c.nome).join(', ') || '—'}</div></div>
                <div style={card}><span style={lbl}>Carga</span><div style={{ fontSize: 13, fontWeight: 700, color: G.text }}>{f.produto_predominante || '—'}</div><div style={{ fontFamily: mono, fontSize: 12, color: G.subtle }}>{q4(pesoEfetivo)} kg · {fmtBRL(totalValor)}</div></div>
              </div>
              <div style={card}>
                <span style={lbl}>Documentos ({selecionadas.length})</span>
                {selecionadas.map((n) => <div key={n.chave_acesso} style={{ fontFamily: mono, fontSize: 12, color: G.text, padding: '3px 0' }}>{n.origem === 'ENTRADA' ? 'COMPRA' : 'EXPORT.'} · {n.numero} · {n.chave_acesso} · {fmtBRL(n.valor)}</div>)}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setStage('edit')} disabled={!!busy} className="id-btn id-btn--sec">‹ Voltar e editar</button>
                {/* Trava (27/11, pedido do dono): só transmite com a Conferência LIMPA e o payload montado — o servidor
                    ainda revalida tudo (peso relido das notas) e recusa com as pendências se algo mudou no meio. */}
                <button onClick={transmitir} disabled={!!busy || !conf?.payload || !!conf?.pendencias?.length} className="id-btn id-btn--marca" style={{ flex: 1, justifyContent: 'center', ...(ambienteConf === 'PRODUÇÃO' ? { background: 'var(--id-aviso)', borderColor: 'var(--id-aviso)', color: '#1a1000', fontWeight: 800 } : {}) }}>
                  {busy === 'transmitindo' ? 'Transmitindo…' : `Transmitir à SEFAZ (${ambienteConf})`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
     </div>
    </div>
  );
}
