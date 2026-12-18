import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';

// Inutilização de numeração da NF-e (docs/war-game/inutilizacao-nfe). Irreversível: o envio só sai depois
// de uma tela de conferência que repete a faixa por extenso.

/** Mesmo limite do servidor: acima disto o operador repete o número final. */
const FAIXA_GRANDE = 50;

const SITUACAO: Record<string, { label: string; tom: string }> = {
  HOMOLOGADA: { label: 'Homologada', tom: 'ok' },
  PENDENTE: { label: 'Sem resposta', tom: 'aviso' },
  REJEITADA: { label: 'Rejeitada', tom: 'risco' },
  ERRO: { label: 'Não enviada', tom: 'neutra' },
};
const inp: React.CSSProperties = { padding: '8px 10px', border: '1px solid var(--idc-campo-borda)', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', background: 'var(--id-campo)', color: 'var(--id-texto)', outline: 'none', width: '100%', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: 'var(--id-texto-3)', fontWeight: 600, marginBottom: 4, display: 'block' };
const mono = 'var(--id-f-tecnica)';
const aviso = (cor: string): React.CSSProperties => ({ background: `color-mix(in srgb, ${cor} 12%, transparent)`, border: `1px solid color-mix(in srgb, ${cor} 45%, transparent)`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--id-texto)', lineHeight: 1.55 });

const ico = (d: string) => <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: d }} />;
const IC = {
  xml: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  sync: '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>',
};

export function InutilizacaoModal({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [ambiente, setAmbiente] = useState('');
  const [loading, setLoading] = useState(true);
  const [serie, setSerie] = useState('1');
  const [ini, setIni] = useState('');
  const [fim, setFim] = useState('');
  const [just, setJust] = useState('');
  const [conferindo, setConferindo] = useState(false);
  const [repete, setRepete] = useState('');
  const [processos, setProcessos] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [retorno, setRetorno] = useState<any>(null);

  /** Devolve o ambiente lido agora ('' se não deu para saber: aí não se confere nada). */
  async function carregar(): Promise<string> {
    try {
      const r = await api.get('/fiscal/nfe/inutilizacoes');
      setRows(r.data.data || []); setAmbiente(r.data.ambiente || '');
      return r.data.ambiente || '';
    } catch (e: any) { setAmbiente(''); setErr(e?.response?.data?.message || 'Não foi possível carregar os pedidos.'); return ''; }
    finally { setLoading(false); }
  }
  async function conferir() {
    setRetorno(null); setErr(''); setBusy(true);
    const amb = await carregar();
    setBusy(false);
    if (amb) setConferindo(true);
  }
  useEffect(() => { carregar(); }, []);

  const nIni = Number(ini), nFim = Number(fim || ini);
  const quantos = nFim - nIni + 1;
  const formOk = Number.isInteger(nIni) && nIni > 0 && Number.isInteger(nFim) && nFim >= nIni && just.trim().length >= 15;
  const grande = quantos > FAIXA_GRANDE;
  const producao = ambiente === 'producao';
  const faixa = nIni === nFim ? `o número ${nIni}` : `os números ${nIni} a ${nFim}`;

  const voltar = () => { setConferindo(false); setRepete(''); setProcessos(null); setErr(''); };

  function mostrar(p: any) {
    setRetorno(p);
    carregar();
  }
  async function enviar() {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/fiscal/nfe/inutilizacoes', {
        ambiente, serie: Number(serie), numero_inicial: nIni, numero_final: nFim, justificativa: just.trim(),
        numero_final_confirmacao: grande ? Number(repete) : undefined, confirmar_processos: processos ? true : undefined,
      });
      voltar(); setIni(''); setFim(''); setJust('');
      mostrar(r.data.data);
    } catch (e: any) {
      const d = e?.response?.data;
      if (d?.error === 'CONFIRMAR_PROCESSOS') setProcessos(d.processos || []);
      else if (d?.error === 'AMBIENTE_MUDOU') { voltar(); await carregar(); setErr(d.message); }
      else setErr(d?.message || 'Sem resposta do servidor. Confira a lista antes de tentar de novo.');
      if (!d) carregar();
    } finally { setBusy(false); }
  }
  async function reconsultar(p: any) {
    setBusy(true); setErr(''); setRetorno(null);
    try { mostrar((await api.post(`/fiscal/nfe/inutilizacoes/${p.id}/reconsultar`)).data.data); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha na consulta.'); }
    finally { setBusy(false); }
  }
  async function baixar(p: any, tipo: 'xml' | 'pdf') {
    setErr('');
    try {
      const r = await api.get(`/fiscal/nfe/inutilizacoes/${p.id}/${tipo}`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `inutilizacao-serie${p.serie}-${p.numero_inicial}-${p.numero_final}.${tipo}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { setErr(`Não foi possível baixar o ${tipo.toUpperCase()}.`); }
  }

  const sit = retorno ? SITUACAO[retorno.status] : null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" role="dialog" aria-modal="true" aria-label="Inutilizar numeração"
        style={{ width: 1080, maxWidth: '100%', height: '100%', maxHeight: 760, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 24px 60px rgba(0,0,0,.5)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--id-texto)' }}>Inutilizar numeração</h3>
          {ambiente && (producao
            ? <span className="id-situ id-situ--aviso" style={{ fontWeight: 800 }}>⚠ PRODUÇÃO</span>
            : <span className="id-situ id-situ--neutra">homologação</span>)}
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec id-btn--compacto" style={{ marginLeft: 'auto' }}>Fechar</button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--id-texto-3)', margin: 0 }}>
          Para números que ficaram <b>sem nota</b> (salto na sequência). Nota já autorizada não se inutiliza: cancela-se.
        </p>

        {!conferindo ? (
          <div style={{ display: 'grid', gridTemplateColumns: '170px 130px 130px minmax(200px, 1fr) auto', gap: 10, alignItems: 'end' }}>
            <div><label style={lbl} htmlFor="inu-serie">Série</label>
              <select id="inu-serie" value={serie} onChange={(e) => setSerie(e.target.value)} style={inp}>
                <option value="1">1 · Exportação</option><option value="2">2 · Devolução</option>
              </select>
            </div>
            <div><label style={lbl} htmlFor="inu-ini">Número inicial</label><input id="inu-ini" inputMode="numeric" value={ini} onChange={(e) => setIni(e.target.value.replace(/\D/g, '').slice(0, 9))} style={{ ...inp, fontFamily: mono }} /></div>
            <div><label style={lbl} htmlFor="inu-fim">Número final</label><input id="inu-fim" inputMode="numeric" value={fim} placeholder={ini || 'igual'} onChange={(e) => setFim(e.target.value.replace(/\D/g, '').slice(0, 9))} style={{ ...inp, fontFamily: mono }} /></div>
            <div><label style={lbl} htmlFor="inu-just">Justificativa {just.trim().length < 15 ? `(${just.trim().length}/15)` : ''}</label><input id="inu-just" value={just} maxLength={255} onChange={(e) => setJust(e.target.value)} style={inp} /></div>
            <button className="id-btn id-btn--acao" disabled={!formOk || busy} onClick={conferir}>Conferir</button>
          </div>
        ) : (
          <div role="alert" style={aviso('var(--id-risco)')}>
            Você vai inutilizar <b>{faixa}</b> da <b>série {serie}</b> ({quantos} {quantos === 1 ? 'número' : 'números'}) em <b>{producao ? 'PRODUÇÃO' : 'homologação'}</b>.
            {' '}<b>Não há como desfazer.</b>
            <div style={{ color: 'var(--id-texto-3)' }}>Justificativa: {just.trim()}</div>
            {processos && (
              <div style={{ marginTop: 6, maxHeight: '14vh', overflowY: 'auto' }}>
                ⚠ A faixa atinge {processos.length} processo(s) sem NF-e neste sistema (se ainda forem emitir, sairão com outro número): <b style={{ fontFamily: mono }}>{processos.join(', ')}</b>
              </div>
            )}
            {grande && (
              <div style={{ marginTop: 8 }}>
                <label style={lbl} htmlFor="inu-repete">São mais de {FAIXA_GRANDE} números. Digite o número final de novo</label>
                <input id="inu-repete" inputMode="numeric" value={repete} onChange={(e) => setRepete(e.target.value.replace(/\D/g, ''))} style={{ ...inp, fontFamily: mono, width: 200 }} />
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <button className="id-btn id-btn--sec" onClick={voltar} disabled={busy}>Voltar</button>
              <button className="id-btn id-btn--sec" onClick={enviar} disabled={busy || (grande && Number(repete) !== nFim)}
                style={{ background: 'var(--id-risco)', borderColor: 'var(--id-risco)', color: '#2a0508', fontWeight: 700 }}>
                {busy ? 'Enviando…' : processos ? 'Inutilizar mesmo assim' : 'Inutilizar'}
              </button>
            </div>
          </div>
        )}

        {err && <div role="alert" style={aviso('var(--id-risco)')}>{err}</div>}
        {retorno && sit && (
          <div role="status" style={aviso(retorno.status === 'HOMOLOGADA' ? 'var(--id-ok)' : retorno.status === 'REJEITADA' ? 'var(--id-risco)' : 'var(--id-aviso)')}>
            <b>{sit.label}</b>: série {retorno.serie}, {retorno.numero_inicial} a {retorno.numero_final}.
            {retorno.motivo_status ? ` ${retorno.motivo_status}` : ''}
            {retorno.status === 'PENDENTE' && ' A faixa fica reservada; use Reconsultar na lista.'}
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(p: any) => p.id} fill actionsWidth={132}
            emptyText="Nenhuma numeração inutilizada."
            columns={[
              { key: 'criado_em', label: 'Pedido em', width: 145, noTruncate: true, sortValue: (p: any) => p.criado_em.replace(/(\d\d)\/(\d\d)\/(\d{4})/, '$3-$2-$1') },
              { key: 'serie', label: 'Série', width: 80, mono: true, align: 'right' },
              { key: 'numero_inicial', label: 'De', width: 100, mono: true, align: 'right', noTruncate: true },
              { key: 'numero_final', label: 'Até', width: 100, mono: true, align: 'right', noTruncate: true },
              { key: 'status', label: 'Situação', width: 130, noTruncate: true, render: (p: any) => <span className={`id-situ id-situ--${SITUACAO[p.status]?.tom || 'neutra'}`}>{SITUACAO[p.status]?.label || p.status}</span> },
              { key: 'numero_protocolo', label: 'Protocolo', width: 160, mono: true, noTruncate: true },
              { key: 'ambiente', label: 'Ambiente', width: 120, render: (p: any) => (p.ambiente === 'producao' ? 'Produção' : 'Homologação') },
              { key: 'motivo_status', label: 'Retorno' },
              { key: 'usuario_nome', label: 'Quem', width: 130 },
            ]}
            acoes={(p: any) => [
              { titulo: 'Baixar XML', icone: ico(IC.xml), desabilitada: !p.acbr_id || p.status !== 'HOMOLOGADA', onClick: () => baixar(p, 'xml') },
              { titulo: 'Baixar PDF', icone: ico(IC.pdf), desabilitada: !p.acbr_id || p.status !== 'HOMOLOGADA', onClick: () => baixar(p, 'pdf') },
              { titulo: 'Reconsultar', icone: ico(IC.sync), tom: 'aviso' as const, desabilitada: p.status !== 'PENDENTE' || busy, onClick: () => reconsultar(p) },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
