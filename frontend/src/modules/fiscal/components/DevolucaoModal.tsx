import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';

// Devolução de exportação: entrada CFOP 3503 da nota inteira (docs/war-game/devolucao-3503).
// Nota de entrada autorizada não se desfaz com facilidade: nada é enviado sem conferência.

type Previa = {
  ambiente: string; reenvio: boolean; numero: number; chave: string; data: string; processo: number | null;
  destinatario: string; valor: number; numero_entrada: number;
  itens: { item: number; codigo: string; descricao: string; quantidade: number; unidade: string; valor: number }[];
  vinculos: { tipo: string; numero: string; situacao: string | null }[];
};

const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const mono = 'var(--id-f-tecnica)';
const inp: React.CSSProperties = { padding: '8px 10px', border: '1px solid var(--idc-campo-borda)', borderRadius: 10, fontSize: 13, fontFamily: 'inherit', background: 'var(--id-campo)', color: 'var(--id-texto)', outline: 'none', width: '100%', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: 'var(--id-texto-3)', fontWeight: 600, marginBottom: 4, display: 'block' };
const caixa = (cor: string): React.CSSProperties => ({ background: `color-mix(in srgb, ${cor} 12%, transparent)`, border: `1px solid color-mix(in srgb, ${cor} 45%, transparent)`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--id-texto)', lineHeight: 1.55 });

export function DevolucaoModal({ nfeId, onClose }: { nfeId: string; onClose: (mudou: boolean) => void }) {
  const [p, setP] = useState<Previa | null>(null);
  const [motivo, setMotivo] = useState('');
  const [naoSaiu, setNaoSaiu] = useState(false);
  const [conf, setConf] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [retorno, setRetorno] = useState<any>(null);
  const [mudou, setMudou] = useState(false);

  useEffect(() => {
    let vivo = true;
    api.get(`/fiscal/nfe/${nfeId}/devolucao`)
      .then((r) => { if (vivo) setP(r.data.data); })
      .catch((e) => { if (vivo) setErr(e?.response?.data?.message || 'Não foi possível preparar a devolução.'); });
    return () => { vivo = false; };
  }, [nfeId]);

  const pronto = !!p && motivo.trim().length >= 15 && naoSaiu && conf.trim().toUpperCase() === 'DEVOLVER';
  const autorizada = !!retorno?.emitida;

  async function emitir() {
    setBusy(true); setErr(''); setRetorno(null);
    try {
      const r = await api.post(`/fiscal/nfe/${nfeId}/devolucao`, { motivo: motivo.trim() });
      setRetorno(r.data.data); setMudou(true);
    } catch (e: any) {
      const d = e?.response?.data;
      // Sem resposta ou transmissão incerta: a entrada pode ter ficado gravada — a lista precisa recarregar.
      setMudou(true);
      setErr(d?.message || 'Sem resposta do servidor. Feche e confira a lista antes de tentar de novo.');
    } finally { setBusy(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" role="dialog" aria-modal="true" aria-label="Devolução de exportação"
        style={{ width: 1000, maxWidth: '100%', height: '100%', maxHeight: 760, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 24px 60px rgba(0,0,0,.5)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--id-texto)' }}>Devolver a NF-e {p?.numero ?? ''}</h3>
          {p && <span className={`id-situ ${p.ambiente === 'producao' ? 'id-situ--aviso' : 'id-situ--neutra'}`}>{p.ambiente === 'producao' ? 'PRODUÇÃO' : 'homologação'}</span>}
          <button data-atalho="fechar" onClick={() => onClose(mudou)} disabled={busy} className="id-btn id-btn--sec id-btn--compacto" style={{ marginLeft: 'auto' }}>Fechar</button>
        </div>

        {err && <div role="alert" style={caixa('var(--id-risco)')}>{err}</div>}
        {!p && !err && <div style={{ fontSize: 13, color: 'var(--id-texto-3)' }}>Carregando…</div>}

        {autorizada ? (
          <div role="status" style={caixa('var(--id-ok)')}>
            <b>Entrada nº {retorno.numero} autorizada.</b> A NF-e {p?.numero} ficou como devolvida.
            <div style={{ fontSize: 12, fontFamily: mono, wordBreak: 'break-all' }}>{retorno.chave}</div>
            <ol style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              <li>Abra o processo {p?.processo ?? ''} e ajuste os itens para o que vai embarcar.</li>
              <li>Emita a nova NF-e pelo processo.</li>
              {!!p?.vinculos.length && <li>Troque a nota nos documentos: {p.vinculos.map((v) => `${v.tipo} ${v.numero}`).join(', ')}.</li>}
            </ol>
          </div>
        ) : p && (
          <>
            <div style={{ fontSize: 13, color: 'var(--id-texto-2)', lineHeight: 1.6 }}>
              Entrada <b style={{ fontFamily: mono }}>nº {p.numero_entrada}</b> (série 1, CFOP 3503) devolvendo a <b>nota inteira</b>:
              NF-e <b style={{ fontFamily: mono }}>{p.numero}</b> de {p.data.split('-').reverse().join('/')}
              {p.processo ? <> · processo <b style={{ fontFamily: mono }}>{p.processo}</b></> : null} · {p.destinatario} · <b>{fmtBRL(p.valor)}</b>
              <div style={{ fontSize: 12, fontFamily: mono, color: 'var(--id-texto-3)', wordBreak: 'break-all' }}>{p.chave}</div>
            </div>
            {p.reenvio && <div role="alert" style={caixa('var(--id-aviso)')}>O envio anterior não teve resposta. Este reenvia o <b>mesmo número e o mesmo conteúdo</b> (o motivo digitado antes é mantido).</div>}
            {p.vinculos.length > 0 && (
              <div role="alert" style={{ ...caixa('var(--id-aviso)'), maxHeight: 110, overflowY: 'auto', flex: 'none' }}>
                <b>⚠ A nota está em: </b>{p.vinculos.map((v) => `${v.tipo} ${v.numero}${v.situacao ? ` (${v.situacao.replace(/_/g, ' ').toLowerCase()})` : ''}`).join(' · ')}.
                <div>Depois da devolução, troque-os pela nota nova.{p.vinculos.some((v) => v.tipo === 'DU-E') ? ' Há DU-E: avise o despachante antes de continuar.' : ''}</div>
              </div>
            )}
            <div style={{ flex: 1, minHeight: 90, display: 'flex', flexDirection: 'column' }}>
              <DataGrid rows={p.itens} loading={false} rowKey={(i: any) => i.item} fill emptyText="Sem itens."
                columns={[
                  { key: 'item', label: '#', width: 60, mono: true, align: 'right' },
                  { key: 'codigo', label: 'Código', width: 110, mono: true },
                  { key: 'descricao', label: 'Descrição', width: 420 },
                  { key: 'quantidade', label: 'Quantidade', width: 130, mono: true, align: 'right', sortValue: (i: any) => i.quantidade, render: (i: any) => `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}` },
                  { key: 'valor', label: 'Valor', width: 140, mono: true, align: 'right', sortValue: (i: any) => i.valor, render: (i: any) => fmtBRL(i.valor) },
                ]} />
            </div>
            {retorno && (
              <div role="alert" style={caixa(retorno.status === 'REJEITADA' ? 'var(--id-risco)' : 'var(--id-aviso)')}>
                <b>{retorno.status === 'REJEITADA' ? `SEFAZ rejeitou (${retorno.codigo})` : 'Em processamento na SEFAZ'}:</b> {retorno.motivo || 'sem retorno ainda'}.
                <div>{retorno.status === 'REJEITADA' ? `A NF-e ${p.numero} continua autorizada.` : retorno.orientacao || 'Não emita outra: feche e use "Validar XML" na entrada.'}</div>
              </div>
            )}
            <label style={{ fontSize: 13, color: 'var(--id-texto)', display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={naoSaiu} onChange={(e) => setNaoSaiu(e.target.checked)} />
              A mercadoria desta nota <b>não saiu do país</b>.
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 200px auto', gap: 10, alignItems: 'end' }}>
              <div>
                <label style={lbl} htmlFor="dev-motivo">Motivo (vai na nota, mínimo 15 caracteres)</label>
                <input id="dev-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} style={inp} />
              </div>
              <div>
                <label style={lbl} htmlFor="dev-conf">Digite DEVOLVER</label>
                <input id="dev-conf" value={conf} onChange={(e) => setConf(e.target.value)} style={{ ...inp, fontFamily: mono }} />
              </div>
              <button onClick={emitir} disabled={!pronto || busy || retorno?.status === 'PROCESSANDO'} className="id-btn id-btn--acao">
                {busy ? 'Enviando à SEFAZ…' : p.reenvio ? 'Reenviar entrada' : 'Emitir entrada'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
