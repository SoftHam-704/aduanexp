import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { nomeProprio } from '@/shared/utils/nome';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { InutilizacaoModal } from '../components/InutilizacaoModal';
import { DevolucaoModal } from '../components/DevolucaoModal';
import { DesfechoModal } from '../components/DesfechoModal';
import { DadosDueModal } from '../components/DadosDueModal';
import { DanfeModal } from '@/modules/processos/components/DanfeModal';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 11/12/2026 — identidade nova (`.id-raiz`). O DanfeModal fica FORA do `.id-raiz`: a folha não herda nada daqui.
const G = {
  border: 'var(--id-borda)', text: 'var(--id-texto)', muted: 'var(--id-texto-3)',
  warn: 'var(--id-aviso)', green: 'var(--id-ok)', red: 'var(--id-risco)',
  accentSoft: 'var(--ae-accent-soft)',
};
const mono = 'var(--id-f-tecnica)';

/** Data em YYYY-MM-DD no fuso LOCAL. `toISOString()` converte para UTC e, à noite no Brasil,
 *  devolveria o dia seguinte — num filtro fiscal isso esconderia as notas do próprio dia. */
const dISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Período padrão da tela: do 1º dia do MÊS ANTERIOR até hoje. A Colorado emite muita nota e a
// listagem abria sem recorte nenhum, trazendo tudo (pedido do dono, 05/08/2026). O usuário
// ajusta à vontade — isto é só o ponto de partida.
const hojeISO = dISO(new Date());
const inicioMesAnterior = dISO(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1));
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  eye: '<path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z"/><circle cx="12" cy="12" r="3"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
  check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 5L2 7"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  volta: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  sync: '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  lista: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const inp: React.CSSProperties = { padding: '8px 10px', border: '1px solid var(--idc-campo-borda)', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', background: 'var(--id-campo)', color: G.text, outline: 'none' };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 600, marginBottom: 4 };
const janela: React.CSSProperties = { padding: 24, maxWidth: '100%', maxHeight: '100%', overflowY: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' };

const STATUS: Record<string, { label: string; tom: string }> = {
  AUTORIZADA: { label: 'Autorizada', tom: 'ok' },
  REJEITADA: { label: 'Rejeitada', tom: 'risco' },
  PROCESSANDO: { label: 'Processando', tom: 'aviso' },
  CANCELADA: { label: 'Cancelada', tom: 'neutra' },
  DEVOLVIDA: { label: 'Devolvida', tom: 'aviso' },
};
function StatusBadge({ s }: { s: string }) {
  const c = STATUS[s] || { label: s || '—', tom: 'neutra' };
  return <span className={`id-situ id-situ--${c.tom}`}>{c.label}</span>;
}

// ── Botão da barra de ações: TODOS do mesmo tamanho (uniforme) ───────────────
function ActionBtn({ icon, label, onClick, disabled, danger, busy }: { icon: string; label: string; onClick: () => void; disabled?: boolean; danger?: boolean; busy?: boolean }) {
  const off = disabled || busy;
  return (
    <button onClick={onClick} disabled={off} title={label} className={`idg-acao${danger ? ' idg-acao--risco' : ''}`}>
      <Ico d={busy ? I.sync : icon} size={18} color={off ? 'currentColor' : (danger ? G.red : G.green)} />
      {busy ? 'Aguarde…' : label}
    </button>
  );
}

/**
 * Cancelamento da NF-e. Criado em 03/08/2026, no dia da primeira emissão em PRODUÇÃO:
 * o backend já tinha a rota, mas a tela nunca ganhou o botão — nunca houve nota real
 * para cancelar. Exige digitar CANCELAR além da justificativa: cancelamento é
 * irreversível e some com um documento fiscal válido.
 */
function CancelarModal({ nfe, onClose, onDone }: { nfe: any; onClose: () => void; onDone: () => void }) {
  const [txt, setTxt] = useState('');
  const [conf, setConf] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const okTxt = txt.trim().length >= 15;
  const okConf = conf.trim().toUpperCase() === 'CANCELAR';
  // Alerta (não bloqueia): documentos que usam a nota e idade acima de 24 h.
  const [sinais, setSinais] = useState<{ horas: number; vinculos: { tipo: string; numero: string; situacao: string | null }[] } | null>(null);
  const [semSinais, setSemSinais] = useState(false);
  useEffect(() => {
    let vivo = true;
    api.get(`/fiscal/nfe/${nfe.id}/sinais-cancelamento`)
      .then((r) => { if (vivo) setSinais(r.data.data); })
      .catch(() => { if (vivo) setSemSinais(true); });
    return () => { vivo = false; };
  }, [nfe.id]);
  const vinculos = sinais?.vinculos || [];
  const foraDe24h = !!sinais && sinais.horas >= 24;
  async function enviar() {
    if (!okTxt) { setErr('A justificativa precisa ter ao menos 15 caracteres.'); return; }
    if (!okConf) { setErr('Digite CANCELAR para confirmar.'); return; }
    setBusy(true); setErr('');
    try { await api.post(`/fiscal/nfe/${nfe.id}/cancelar`, { justificativa: txt.trim() }); onDone(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao cancelar a NF-e.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" style={{ ...janela, width: 560, borderColor: G.red }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.red }}>Cancelar NF-e {nfe.numero}</h3>
          <button data-atalho="fechar" onClick={onClose} className="id-icone" aria-label="Fechar" style={{ color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <p style={{ fontSize: 12, color: G.muted, marginTop: 0 }}>
          Cancelar é <b style={{ color: G.red }}>irreversível</b> e só vale dentro do prazo legal (via de regra <b style={{ color: G.muted }}>24 horas</b> após a autorização).
          Não cancele nota cuja mercadoria já circulou — nesse caso o caminho é a recusa pelo destinatário.
        </p>
        {(vinculos.length > 0 || foraDe24h) && (
          <div role="alert" style={{ background: 'color-mix(in srgb, var(--id-aviso) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--id-aviso) 45%, transparent)', borderRadius: 10, padding: '11px 14px', marginBottom: 12, fontSize: 12.5, color: G.text, lineHeight: 1.55, maxHeight: '32vh', overflowY: 'auto' }}>
            <b>⚠ Atenção antes de cancelar: há risco de multa.</b>
            {vinculos.length > 0 && (
              <div style={{ marginTop: 6 }}>
                Esta nota está em documentos de transporte ou despacho. Confirme que a mercadoria <b>não saiu</b>:
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {vinculos.map((v, i) => <li key={i}>{v.tipo} <b style={{ fontFamily: mono }}>{v.numero}</b>{v.situacao ? ` — ${v.situacao.replace(/_/g, ' ').toLowerCase()}` : ''}</li>)}
                </ul>
              </div>
            )}
            {foraDe24h && <div style={{ marginTop: 6 }}>Emitida há <b>{sinais!.horas >= 48 ? `${Math.floor(sinais!.horas / 24)} dias` : `${sinais!.horas} horas`}</b>, além das 24 horas usuais. Confirme o prazo com o contador.</div>}
            <div style={{ marginTop: 6, color: G.muted }}>
              Multa sobre o valor de referência de IBS/CBS, inclusive na exportação: 66% por cancelar depois do fato gerador e 33% por cancelar fora do prazo (LC 214/2025, art. 341-G, XVII).
            </div>
          </div>
        )}
        {nfe.tipo === 'ENTRADA_DEV' && <div role="alert" style={{ fontSize: 12.5, color: G.text, marginBottom: 10 }}>⚠ Ao cancelar a entrada, a NF-e {nfe.origem_numero} volta a valer. Se o processo já foi ajustado, confira os itens.</div>}
        {semSinais && <div style={{ fontSize: 12, color: G.muted, marginBottom: 10 }}>⚠ Não foi possível verificar se a nota está em MIC, MDF-e ou DU-E. Confira antes de cancelar.</div>}
        <div style={{ fontSize: 12, color: G.muted, marginBottom: 10, fontFamily: mono }}>
          {nfe.chave_acesso || '—'} · {nfe.acbr_environment === 'producao' ? <span className="id-situ id-situ--aviso" style={{ fontWeight: 800 }}>⚠ PRODUÇÃO</span> : <span className="id-situ id-situ--neutra">homologação</span>}
        </div>
        {err && <div style={{ background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{err}</div>}
        <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={4} placeholder="Justificativa do cancelamento (mínimo 15 caracteres)…" style={{ ...inp, width: '100%', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 }} />
        <div style={{ fontSize: 12, color: okTxt ? G.green : G.muted, marginTop: 4 }}>{txt.trim().length}/15+ caracteres</div>
        <div style={{ marginTop: 12 }}>
          <label style={{ fontSize: 12, color: G.muted, display: 'block', marginBottom: 4 }}>Digite <b style={{ fontFamily: mono, color: G.red }}>CANCELAR</b> para confirmar</label>
          <input value={conf} onChange={(e) => setConf(e.target.value)} style={{ ...inp, fontFamily: mono, width: 200 }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Fechar</button>
          <button onClick={enviar} disabled={busy || !okTxt || !okConf} className="id-btn id-btn--sec"
            style={(okTxt && okConf) ? { background: G.red, borderColor: G.red, color: '#2a0508', fontWeight: 700 } : { color: G.muted }}>
            {busy ? 'Cancelando…' : 'Cancelar NF-e'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Abre o DACCe (espelho impresso do evento) em nova aba. */
async function abrirEventoPdf(nfeId: string, eventoId: string): Promise<void> {
  try {
    const r = await api.get(`/fiscal/nfe/${nfeId}/eventos/${eventoId}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data); window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e: any) {
    // erro vem como blob quando responseType é blob — extrai a mensagem antes de mostrar
    let msg = 'Não foi possível imprimir a carta de correção.';
    try { const t = await e?.response?.data?.text?.(); if (t) msg = JSON.parse(t).message || msg; } catch { /* */ }
    alert(msg);
  }
}

function CCeModal({ nfe, onClose, onDone }: { nfe: any; onClose: () => void; onDone: () => void }) {
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [eventos, setEventos] = useState<any[]>([]);
  // CC-es já registradas desta nota — cada uma imprimível a qualquer momento, não só
  // no instante do envio (pedido do operador em 05/08/2026: "precisa ser impressa").
  useEffect(() => {
    // Só CC-e ACEITAS: desde 01/12/2026 a tabela também guarda cancelamentos e CC-e recusadas (rastro).
    api.get(`/fiscal/nfe/${nfe.id}/eventos`).then((r) => setEventos((r.data.data || []).filter((e: any) => e.tipo === 'CCE'))).catch(() => setEventos([]));
  }, [nfe.id, busy]);
  async function enviar() {
    if (txt.trim().length < 15) { setErr('A correção precisa ter ao menos 15 caracteres.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await api.post(`/fiscal/nfe/${nfe.id}/carta-correcao`, { correcao: txt.trim() });
      const d = r.data?.data || {};
      setTxt('');
      if (d.evento_registro_id && d.imprimivel) {
        // Registrou e tem id de evento → imprime na hora, que é o fluxo que o operador quer.
        await abrirEventoPdf(nfe.id, d.evento_registro_id);
        onDone();
      } else {
        // Sem id do evento a impressão é impossível. Mantém o modal ABERTO com o aviso —
        // fechar aqui esconderia o fato de que a CC-e valeu mas não sai em papel.
        setErr('CC-e registrada na SEFAZ, mas a ACBr não devolveu o identificador do evento — a impressão ficou indisponível.');
      }
    }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao enviar a CC-e.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" style={{ ...janela, width: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>Carta de Correção · NF-e {nfe.numero}</h3>
          <button data-atalho="fechar" onClick={onClose} className="id-icone" aria-label="Fechar" style={{ color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <p style={{ fontSize: 12, color: G.muted, marginTop: 0 }}>A CC-e corrige dados que <b style={{ color: G.muted }}>não alteram valores, impostos nem o destinatário</b>. Para esses casos, é cancelamento/recusa.</p>
        {err && <div style={{ background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{err}</div>}
        <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={5} placeholder="Texto da correção (mínimo 15 caracteres)…" style={{ ...inp, width: '100%', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 }} />
        <div style={{ fontSize: 12, color: G.muted, marginTop: 4 }}>{txt.trim().length}/15+ caracteres</div>
        {eventos.length > 0 && (
          <div style={{ marginTop: 16, borderTop: `1px solid ${G.border}`, paddingTop: 12 }}>
            <div style={{ fontSize: 12, color: G.muted, textTransform: 'uppercase', letterSpacing: .5, marginBottom: 8 }}>Correções já registradas</div>
            {eventos.map((ev) => (
              <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: `1px solid ${G.border}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: G.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.texto}</div>
                  <div style={{ fontSize: 12, color: G.muted, fontFamily: mono }}>
                    {new Date(ev.criado_em).toLocaleString('pt-BR')}{ev.sequencia ? ` · seq ${ev.sequencia}` : ''}{ev.codigo_status ? ` · cStat ${ev.codigo_status}` : ''}
                  </div>
                </div>
                <button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={() => abrirEventoPdf(nfe.id, ev.id)} disabled={!ev.acbr_evento_id}
                  title={ev.acbr_evento_id ? 'Imprimir a carta de correção (DACCe)' : 'Sem identificador do evento na ACBr — impressão indisponível'}>Imprimir</button>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Fechar</button>
          <button onClick={enviar} disabled={busy} className="id-btn id-btn--acao">{busy ? 'Enviando…' : 'Enviar CC-e'}</button>
        </div>
      </div>
    </div>
  );
}

export function FiscalNfePage() {
  const [rows, setRows] = useState<any[]>([]);
  const [resumo, setResumo] = useState<Record<string, { n: number; valor: number }>>({});
  const [loading, setLoading] = useState(true);
  const [operacao, setOperacao] = useState('EXPORTACAO');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [de, setDe] = useState(inicioMesAnterior); const [ate, setAte] = useState(hojeISO);
  const [sel, setSel] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [cce, setCce] = useState(false);
  const [canc, setCanc] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  // 06/10/2026 — João e Amarildo reclamaram que o DANFE impresso por aqui não mostra as duas
  // unidades (comercial e tributável). Era o PDF NATIVO da ACBr; o DANFE PRÓPRIO (com a
  // dualidade, motor DOM→PDF da casa) já existia mas só era acessível a partir do processo.
  const [danfeOpen, setDanfeOpen] = useState(false);
  const [dadosDue, setDadosDue] = useState(false);
  const [inutOpen, setInutOpen] = useState(false);
  const [devol, setDevol] = useState<string | null>(null);   // id da nota ORIGINAL em devolução
  const [desfecho, setDesfecho] = useState<string | null>(null);
  // Inutilização: só gerência e master (o servidor também confere).
  const podeInutilizar = useAuthStore((s) => s.user?.role === 'gerencia' || s.user?.role === 'master');

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    const p = new URLSearchParams();
    p.set('operacao', operacao);
    if (status) p.set('status', status);
    if (q.trim()) p.set('q', q.trim());
    if (de) p.set('de', de); if (ate) p.set('ate', ate);
    api.get(`/fiscal/nfe?${p.toString()}`).then((r) => {
      const lista = r.data.data || [];
      setRows(lista);
      setResumo(Object.fromEntries((r.data.resumo || []).map((x: any) => [x.status, { n: Number(x.n) || 0, valor: Number(x.valor) || 0 }])));
      // Atualização silenciosa mantém a nota selecionada (já com a situação nova).
      setSel((s: any) => (quieto && s ? lista.find((n: any) => n.id === s.id) ?? null : null));
    }).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [operacao, status, de, ate]);
  useRecarregarAoVoltar(() => load(true));

  async function abrirPdf(n: any) {
    try { const r = await api.get(`/fiscal/nfe/${n.id}/pdf`, { responseType: 'blob' }); const url = URL.createObjectURL(r.data); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    catch { alert('DANFE indisponível (nota não autorizada na ACBr).'); }
  }
  async function visualizar(n: any) {
    // 06/10/2026 — mesma troca do botão "Imprimir DANFE": exportação autorizada abre o DANFE
    // PRÓPRIO (dualidade uCom/uTrib); devolução continua no PDF nativo da ACBr.
    const autorizada = n.status === 'AUTORIZADA' || n.status === 'DEVOLVIDA';
    if (autorizada && n.tipo === 'EXPORTACAO') { setSel(n); setDanfeOpen(true); return; }
    if (autorizada) return abrirPdf(n);
    if (n.acbr_id) { try { const r = await api.get(`/fiscal/nfe/${n.id}/xml`, { responseType: 'blob' }); const url = URL.createObjectURL(r.data); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60_000); return; } catch { /* */ } }
    alert(`NF-e ${n.numero} · ${STATUS[n.status]?.label || n.status}\n\n${n.motivo_rejeicao || 'Sem documento disponível.'}`);
  }
  async function validarXml(n: any) {
    setBusy('val'); try { const r = await api.post(`/fiscal/nfe/${n.id}/reconsultar`); const d = r.data.data; alert(d.codigo ? `SEFAZ cStat ${d.codigo}: ${d.motivo}${d.chave ? `\nChave: ${d.chave}` : ''}` : 'Sem retorno da SEFAZ ainda. Tente em instantes.'); load(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Falha na validação.'); } finally { setBusy(''); }
  }
  async function enviar(n: any) {
    if (n.status === 'AUTORIZADA') { alert('Esta NF-e já está autorizada na SEFAZ.'); return; }
    if (n.acbr_id) return validarXml(n); // já registrada → reconsulta o retorno
    if (n.tipo === 'ENTRADA_DEV') { alert(podeInutilizar ? 'Entrada de devolução: use "Resolver" (envio sem confirmação) ou, se rejeitada, "Devolver" na nota original.' : 'Entrada de devolução: peça à gerência para resolver.'); return; }
    alert('A emissão/envio é feita no Processo (Exportação → Processos → Finalizar) ou na Venda Local (mercado interno).');
  }
  const can = (cond: boolean) => !!sel && cond;
  const autorizadas = rows.filter((r) => r.status === 'AUTORIZADA' && r.tipo !== 'ENTRADA_DEV').length;
  // Nota devolvida continua autorizada na SEFAZ: DANFE, e-mail e XML seguem disponíveis.
  const naSefaz = sel?.status === 'AUTORIZADA' || sel?.status === 'DEVOLVIDA';
  // Devolução de exportação (liberada em produção em 23/12/2026). Entrada presa (sem acbr_id) reenvia pela original.
  const entradaPresa = sel?.tipo === 'ENTRADA_DEV' && sel?.status === 'PROCESSANDO' && !sel?.acbr_id;
  // Sem como o sistema saber o que a SEFAZ fez: a gerência consulta o portal e informa.
  const aResolver = podeInutilizar && (entradaPresa || (sel?.tipo === 'ENTRADA_DEV' && sel?.status === 'AUTORIZADA' && String(sel?.motivo_rejeicao || '').startsWith('Cancelamento sem resposta')));
  const alvoDevolucao: string | null = !podeInutilizar || !sel ? null
    : sel.tipo === 'EXPORTACAO' && sel.status === 'AUTORIZADA' ? sel.id : entradaPresa ? sel.nfe_origem_id : null;

  return (
    <>
    <div className="id-raiz idc-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
        <header className="idm-hero">
          <img src="/cadastros-hero/nfe.webp" alt="" aria-hidden />
          <div className="idm-veu" aria-hidden />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Fiscal · NF-e</div>
              <h1>Notas Fiscais Emitidas</h1>
              <p>Status SEFAZ, chave e documentos {rows.length ? `· ${autorizadas} autorizada(s) de ${rows.length}` : ''}</p>
            </div>
            {podeInutilizar && <button type="button" className="id-btn id-btn--sec" style={{ marginLeft: 'auto', alignSelf: 'center' }} onClick={() => setInutOpen(true)}>Inutilizar numeração</button>}
          </div>
        </header>

        {/* Resumo (amostra do protótipo, 11/12/2026): quantas notas em cada situação no recorte da tela. Clicar filtra a lista. */}
        <div className="ide-faixa" style={{ paddingBottom: 0 }}>
          <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', gap: 10 }}>
            {([['AUTORIZADA', 'Autorizadas', 'var(--id-ok)', (v: any) => (v.valor ? fmtBRL(v.valor) : '')], ['REJEITADA', 'Rejeitadas / retransmitir', 'var(--id-risco)', (v: any) => (v.n ? 'Selecione a nota e use Enviar NF-e' : '')], ['PROCESSANDO', 'Em transmissão', 'var(--id-aviso)', (v: any) => (v.n ? 'Aguardando a SEFAZ' : '')], ['CANCELADA', 'Canceladas', 'var(--id-texto-2)', () => ''], ['DEVOLVIDA', 'Devolvidas', 'var(--id-aviso)', () => '']] as const).filter(([k]) => k !== 'DEVOLVIDA' || !!resumo[k]?.n || status === k).map(([k, rot, cor, sub]) => {
              const v = resumo[k] || { n: 0, valor: 0 };
              return (
                <button key={k} type="button" className="id-cartao" aria-pressed={status === k} onClick={() => setStatus(status === k ? '' : k)} title={status === k ? 'Tirar o filtro' : `Filtrar: ${rot}${k === 'AUTORIZADA' ? ' (a contagem não inclui as entradas de devolução)' : ''}`}
                  style={{ textAlign: 'left', cursor: 'pointer', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 2, border: status === k ? `1px solid ${cor}` : undefined, font: 'inherit', color: 'inherit' }}>
                  <span style={{ fontSize: 12, color: 'var(--id-texto-3)' }}>{rot}</span>
                  <span style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.15, color: v.n ? cor : 'var(--id-texto-3)', fontVariantNumeric: 'tabular-nums' }}>{v.n}</span>
                  <span style={{ fontSize: 12, color: 'var(--id-texto-3)', minHeight: 16 }}>{sub(v)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* filtros */}
        <div className="ide-faixa">
          <div className="ide-campos">
            <div><div style={lbl}>Operação</div>
              <select value={operacao} onChange={(e) => setOperacao(e.target.value)} style={inp}>
                <option value="EXPORTACAO">Notas de exportação</option><option value="LOCAL">Mercado interno</option><option value="TODAS">Todas</option>
              </select>
            </div>
            <div><div style={lbl}>Status</div>
              {/* Ordem pedida pelo dono (05/08/2026): Autorizadas · Canceladas · Todas.
                  Rejeitadas e Processando ficam DEPOIS de "Todas" em vez de sumir — são estados
                  reais que o operador precisa achar (nota que falhou, nota presa na SEFAZ). */}
              <select value={status} onChange={(e) => setStatus(e.target.value)} style={inp}>
                <option value="AUTORIZADA">Autorizadas</option>
                <option value="CANCELADA">Canceladas</option>
                <option value="DEVOLVIDA">Devolvidas</option>
                <option value="">Todas</option>
                <option value="REJEITADA">Rejeitadas</option>
                <option value="PROCESSANDO">Processando</option>
              </select>
            </div>
            <div><div style={lbl}>De</div><input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={inp} /></div>
            <div><div style={lbl}>Até</div><input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={inp} /></div>
            <button onClick={() => { setDe(inicioMesAnterior); setAte(hojeISO); }} title="Voltar ao período padrão (mês anterior até hoje)"
              className="id-btn id-btn--sec">Período padrão</button>
            <div style={{ flex: 1, minWidth: 180 }}><div style={lbl}>Busca (nº, processo, destinatário, chave)</div>
              <input data-atalho="busca" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load()} placeholder="Digite e Enter…" style={{ ...inp, width: '100%', boxSizing: 'border-box' }} />
            </div>
            <button onClick={load} className="id-btn id-btn--sec"><Ico d={I.sync} size={15} /> Pesquisar</button>
          </div>
        </div>

        {/* lista */}
        <div className="idm-corpo ide-corpo">
          <div className="id-cartao idm-quadro idc-quadro">
            <DataGrid
              rows={rows} loading={loading} rowKey={(n: any) => n.id} fill
              onRowClick={(n: any) => setSel(n)} selectedKey={sel?.id ?? null}
              emptyText="Nenhuma NF-e emitida. A emissão acontece em Exportação → Processos → Finalizar Processo."
              columns={[
                { key: 'emitida_em', label: 'Emissão', width: 150, noTruncate: true, sortValue: (n: any) => n.criado_em, render: (n: any) => n.emitida_em },
                { key: 'numero', label: 'Nº NF-e', width: 110, mono: true, align: 'right', noTruncate: true },
                { key: 'processo_numero', label: 'Processo', width: 110, mono: true, align: 'right', noTruncate: true, render: (n: any) => n.processo_numero ?? '—' },
                { key: 'dest_nome', label: 'Destinatário', render: (n: any) => <><span className="idt-c1" style={{ color: G.text, fontWeight: 600 }} title={n.dest_nome}>{nomeProprio(n.dest_nome) || '—'}</span><span className="idt-c2">{[n.dest_pais, n.dest_cidade].filter(Boolean).join(' · ') || (n.tipo === 'LOCAL' ? 'Mercado interno' : '')}</span></> },
                { key: 'valor', label: 'Valor', width: 160, mono: true, align: 'right', noTruncate: true, sortValue: (n: any) => Number(n.valor), render: (n: any) => fmtBRL(n.valor) },
                { key: 'status', label: 'Status', width: 150, noTruncate: true, render: (n: any) => <><StatusBadge s={n.status} />{(n.devolucao_numero || n.origem_numero) && <span className="idt-c2">{n.tipo === 'ENTRADA_DEV' ? `devolve ${n.origem_numero}` : `entrada ${n.devolucao_numero}`}</span>}</> },
                { key: 'chave_acesso', label: 'Chave de acesso / retorno SEFAZ', width: 380, mono: true, noTruncate: true, render: (n: any) => n.chave_acesso && !String(n.motivo_rejeicao || '').startsWith('ATENÇÃO') ? <span title={n.chave_acesso} style={{ fontSize: 12 }}>{n.chave_acesso}</span> : (n.motivo_rejeicao ? <span title={n.motivo_rejeicao} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', color: G.red, fontSize: 12 }}>{n.motivo_rejeicao}</span> : '—') },
              ]}
            />
          </div>
        </div>

        {/* barra de ações — TODOS os botões do mesmo tamanho */}
        <div style={{ flex: 'none', borderTop: `1px solid ${G.border}`, background: 'var(--id-cartao)' }}>
          <div className="idg-barra">
            <div className="idg-barra__sel">
              {sel ? <>Selecionada:<br /><b style={{ color: G.text, fontFamily: mono }}>NF-e {sel.numero}</b></> : 'Selecione uma NF-e na lista'}
            </div>
            <div className={`idg-acoes idg-acoes--${podeInutilizar ? 9 : 8}`}>
              <ActionBtn icon={I.eye} label="Visualizar" onClick={() => visualizar(sel)} disabled={!sel} />
              <ActionBtn icon={I.send} label="Enviar NF-e" onClick={() => enviar(sel)} disabled={!can(!naSefaz)} />
              <ActionBtn icon={I.check} label="Validar XML" onClick={() => validarXml(sel)} disabled={!can(!!sel?.acbr_id)} busy={busy === 'val'} />
              <ActionBtn icon={I.edit} label="Eventos (CC-e)" onClick={() => setCce(true)} disabled={!can(sel?.status === 'AUTORIZADA')} />
              <ActionBtn icon={I.mail} label="E-mail" onClick={() => setEmailOpen(true)} disabled={!can(!!sel?.acbr_id)} />
              {/* 06/10/2026 — troca o PDF nativo da ACBr (sem dualidade uCom/uTrib) pelo DANFE
                  PRÓPRIO da casa (mesmo usado no Processo), que já resolve isso. Só vale para
                  exportação — devolução (tipo LOCAL) não tem a dualidade comercial×tributável no
                  mesmo sentido, então continua no PDF nativo. */}
              <ActionBtn icon={I.printer} label="Imprimir DANFE"
                onClick={() => sel?.tipo === 'EXPORTACAO' ? setDanfeOpen(true) : abrirPdf(sel)}
                disabled={!can(naSefaz)} />
              <ActionBtn icon={I.lista} label="Dados para a DU-E" onClick={() => setDadosDue(true)} disabled={!can(sel?.tipo === 'EXPORTACAO' && sel?.status === 'AUTORIZADA')} />
              {podeInutilizar && <ActionBtn icon={I.volta} label={aResolver ? 'Resolver' : 'Devolver'} onClick={() => (aResolver ? setDesfecho(sel.id) : setDevol(alvoDevolucao))} disabled={!aResolver && !alvoDevolucao} />}
              <ActionBtn icon={I.x} label="Cancelar NF-e" danger onClick={() => setCanc(true)} disabled={!can(sel?.status === 'AUTORIZADA')} />
            </div>
          </div>
        </div>
      </div>

      {cce && sel && <CCeModal nfe={sel} onClose={() => setCce(false)} onDone={() => { setCce(false); alert('Carta de Correção enviada à SEFAZ.'); load(); }} />}
      {canc && sel && <CancelarModal nfe={sel} onClose={() => setCanc(false)} onDone={() => { setCanc(false); alert('NF-e cancelada na SEFAZ.'); load(); }} />}
      {dadosDue && sel && <DadosDueModal nfeId={sel.id} onClose={() => setDadosDue(false)} />}
      {emailOpen && sel && <EmailModal nfe={sel} onClose={() => setEmailOpen(false)} />}
      {inutOpen && <InutilizacaoModal onClose={() => setInutOpen(false)} />}
      {desfecho && <DesfechoModal nfeId={desfecho} onClose={(mudou) => { setDesfecho(null); if (mudou) load(); }}
        onReenviar={entradaPresa && alvoDevolucao ? () => { setDesfecho(null); setDevol(alvoDevolucao); } : undefined} />}
      {devol && <DevolucaoModal nfeId={devol} onClose={(mudou) => { setDevol(null); if (mudou) load(); }} />}
    </div>
    {danfeOpen && sel && <DanfeModal nfeId={sel.id} onClose={() => setDanfeOpen(false)} />}
    </>
  );
}

function EmailModal({ nfe, onClose }: { nfe: any; onClose: () => void }) {
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  async function enviar() {
    if (!/.+@.+\..+/.test(to.trim())) { setErr('Informe um e-mail válido.'); return; }
    setBusy(true); setErr(''); setOk('');
    try { const r = await api.post(`/email/nfe/${nfe.id}`, { to: to.trim(), mensagem: msg.trim() }); setOk(r.data.message || 'Enviado!'); setTimeout(onClose, 1400); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao enviar.'); } finally { setBusy(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" style={{ ...janela, width: 520 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>Enviar NF-e {nfe.numero} por e-mail</h3>
          <button data-atalho="fechar" onClick={onClose} className="id-icone" aria-label="Fechar" style={{ color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <p style={{ fontSize: 12, color: G.muted, marginTop: 0 }}>Anexa a <b style={{ color: G.muted }}>DANFE (PDF)</b> e o <b style={{ color: G.muted }}>XML</b>. Usa o SMTP de Configurações → E-mail.</p>
        {err && <div style={{ background: 'color-mix(in srgb, var(--id-risco) 14%, transparent)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{err}</div>}
        {ok && <div style={{ background: G.accentSoft, color: G.green, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>✓ {ok}</div>}
        <label style={{ ...lbl, display: 'block', marginBottom: 4 }}>Destinatário</label>
        <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="importador@empresa.com" style={{ ...inp, width: '100%', boxSizing: 'border-box', marginBottom: 10 }} />
        <label style={{ ...lbl, display: 'block', marginBottom: 4 }}>Mensagem (opcional)</label>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} placeholder="Segue em anexo a NF-e de exportação…" style={{ ...inp, width: '100%', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 }} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button onClick={enviar} disabled={busy} className="id-btn id-btn--acao">{busy ? 'Enviando…' : 'Enviar e-mail'}</button>
        </div>
      </div>
    </div>
  );
}
