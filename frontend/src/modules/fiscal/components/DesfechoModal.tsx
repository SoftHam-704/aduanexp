import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';

// Entrada de devolução que o sistema não consegue resolver sozinho: a gerência consulta a chave no portal da
// SEFAZ e informa o que viu. Daqui nada é transmitido (o reenvio abre a tela de devolução).

type Caso = { situacao: 'ENVIO' | 'CANCELAMENTO'; numero: number; origem_numero: number; chave: string; ambiente: string; motivo: string | null; existe_na_sefaz: boolean };

const mono = 'var(--id-f-tecnica)';
const inp: React.CSSProperties = { padding: '8px 10px', border: '1px solid var(--idc-campo-borda)', borderRadius: 10, fontSize: 13, fontFamily: mono, background: 'var(--id-campo)', color: 'var(--id-texto)', outline: 'none', width: '100%', boxSizing: 'border-box' };

export function DesfechoModal({ nfeId, onClose, onReenviar }: { nfeId: string; onClose: (mudou: boolean) => void; onReenviar?: () => void }) {
  const [c, setC] = useState<Caso | null>(null);
  const [resultado, setResultado] = useState('');
  const [protocolo, setProtocolo] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let vivo = true;
    api.get(`/fiscal/nfe/${nfeId}/devolucao/desfecho`)
      .then((r) => { if (vivo) setC(r.data.data); })
      .catch((e) => { if (vivo) setErr(e?.response?.data?.message || 'Não foi possível abrir.'); });
    return () => { vivo = false; };
  }, [nfeId]);

  const envio = c?.situacao === 'ENVIO';
  const opcoes = envio
    ? [['AUTORIZADA', 'O portal mostra a entrada AUTORIZADA'], ...(c?.existe_na_sefaz ? [] : [['NAO_EXISTE', 'O portal diz que esta chave NÃO EXISTE']])]
    : [['CANCELADA', 'O portal mostra o cancelamento registrado'], ['AUTORIZADA', 'O portal mostra a entrada autorizada, SEM cancelamento']];
  const pedeProtocolo = resultado === 'CANCELADA' || (envio && resultado === 'AUTORIZADA');
  const pronto = !!resultado && (!pedeProtocolo || protocolo.replace(/\D/g, '').length === 15);

  async function gravar() {
    setBusy(true); setErr('');
    try {
      await api.post(`/fiscal/nfe/${nfeId}/devolucao/desfecho`, { resultado, protocolo });
      onClose(true);
    } catch (e: any) {
      setErr(e?.response?.data?.message || 'Sem resposta do servidor. Feche e confira a lista.');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" role="dialog" aria-modal="true" aria-label="Resolver entrada de devolução"
        style={{ width: 620, maxWidth: '100%', maxHeight: '100%', overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--id-texto)' }}>Resolver a entrada {c?.numero ?? ''}</h3>
          <button data-atalho="fechar" onClick={() => onClose(false)} disabled={busy} className="id-btn id-btn--sec id-btn--compacto" style={{ marginLeft: 'auto' }}>Fechar</button>
        </div>
        {!c && !err && <div style={{ fontSize: 13, color: 'var(--id-texto-3)' }}>Carregando…</div>}
        {err && <div role="alert" style={{ fontSize: 13, color: 'var(--id-risco)' }}>{err}</div>}
        {c && (
          <>
            <div style={{ fontSize: 13, color: 'var(--id-texto-2)', lineHeight: 1.6 }}>
              Devolve a NF-e <b style={{ fontFamily: mono }}>{c.origem_numero}</b>.
              {envio ? ' O envio não teve confirmação.' : ' O cancelamento desta entrada ficou sem resposta.'} Consulte a chave no portal da SEFAZ ({c.ambiente === 'producao' ? 'produção' : 'homologação'}) e informe o que ele mostra.
              <div style={{ fontFamily: mono, fontSize: 12, color: 'var(--id-texto)', wordBreak: 'break-all', userSelect: 'all', marginTop: 6 }}>{c.chave}</div>
              {c.motivo && <div style={{ fontSize: 12, color: 'var(--id-texto-3)', marginTop: 6 }}>{c.motivo}</div>}
            </div>
            {envio && c.existe_na_sefaz && <div style={{ fontSize: 12, color: 'var(--id-aviso)' }}>A SEFAZ já respondeu que tem este documento. Se o portal ainda não mostra, aguarde ou reenvie.</div>}
            {opcoes.map(([v, t]) => (
              <label key={v} style={{ fontSize: 13, color: 'var(--id-texto)', display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="radio" name="desfecho" checked={resultado === v} onChange={() => setResultado(v)} /> {t}
              </label>
            ))}
            {pedeProtocolo && (
              <label style={{ fontSize: 12, color: 'var(--id-texto-3)', fontWeight: 600 }}>Protocolo (15 dígitos)
                <input value={protocolo} onChange={(e) => setProtocolo(e.target.value)} inputMode="numeric" style={inp} />
              </label>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              {envio && onReenviar && <button onClick={onReenviar} disabled={busy} className="id-btn id-btn--sec">Reenviar devolução</button>}
              <button onClick={gravar} disabled={!pronto || busy} className="id-btn id-btn--acao">{busy ? 'Gravando…' : 'Gravar o desfecho'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
