import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';

// "Dados para a DU-E": a nota do fornecedor de cada item, pronta para copiar no Portal Único. Só leitura.
interface Dados {
  numero: number; chave: string; ambiente: string; destinatario: string; avisos: string[];
  itens: { item: number; descricao: string; ncm: string; quantidade: number; unidade: string; exige_nota: boolean;
    referencias: { chave: string; nota: string; fornecedor: string | null; item_nota: number | null; quantidade: number | null }[] }[];
}
const mono = 'var(--id-f-tecnica)';
const caixa = (cor: string): React.CSSProperties => ({ background: `color-mix(in srgb, ${cor} 12%, transparent)`, border: `1px solid color-mix(in srgb, ${cor} 45%, transparent)`, borderRadius: 10, padding: '10px 14px', fontSize: 13, color: 'var(--id-texto)', lineHeight: 1.55 });
// Sem separador de milhar: o número vai direto para o campo do Portal.
const qtd = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 4, useGrouping: false });

function BotaoCopiar({ feito, oque, onClick }: { feito: boolean; oque: string; onClick: () => void }) {
  return (
    <button type="button" className="id-btn id-btn--sec id-btn--compacto" title={`Copiar ${oque}`} onClick={onClick}
      style={{ flex: 'none', height: 24, padding: '0 8px', fontSize: 12, ...(feito ? { color: 'var(--id-ok)' } : {}) }}>
      {feito ? 'Copiado ✓' : 'Copiar'}
    </button>
  );
}

export function DadosDueModal({ nfeId, onClose }: { nfeId: string; onClose: () => void }) {
  const [d, setD] = useState<Dados | null>(null);
  const [err, setErr] = useState('');
  const [copiados, setCopiados] = useState<Set<string>>(new Set());   // marca onde a pessoa já passou

  useEffect(() => {
    let vivo = true;
    api.get(`/fiscal/nfe/${nfeId}/dados-due`)
      .then((r) => { if (vivo) setD(r.data.data); })
      .catch((e) => { if (vivo) setErr(e?.response?.data?.message || 'Não foi possível carregar os dados para a DU-E.'); });
    return () => { vivo = false; };
  }, [nfeId]);

  async function copiar(id: string, texto: string) {
    try { await navigator.clipboard.writeText(texto); setErr(''); setCopiados((s) => new Set(s).add(id)); }
    catch { setErr('O navegador não deixou copiar. Selecione o texto e use Ctrl+C.'); }
  }
  // Uma linha por nota do fornecedor; o item sem referência também aparece, para ninguém achar que foi esquecido.
  const linhas = (d?.itens ?? []).flatMap((i) => i.referencias.length
    ? i.referencias.map((r, k) => ({ ...i, ...r, qtd_item: i.quantidade, id: `${i.item}-${k}` }))
    : [{ ...i, chave: '', nota: '', fornecedor: null, item_nota: null, quantidade: null, qtd_item: i.quantidade, id: `${i.item}-0` }]);
  const pedeNota = !!d?.itens.some((i) => i.exige_nota);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="id-cartao" role="dialog" aria-modal="true" aria-label="Dados para a DU-E"
        style={{ width: 1240, maxWidth: '100%', height: '100%', maxHeight: 720, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 24px 60px rgba(0,0,0,.5)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--id-texto)' }}>Dados para a DU-E · NF-e {d?.numero ?? ''}</h3>
          {d && d.ambiente !== 'producao' && <span className="id-situ id-situ--aviso">homologação: não serve para a DU-E</span>}
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec id-btn--compacto" style={{ marginLeft: 'auto' }}>Fechar</button>
        </div>

        {err && <div role="alert" style={caixa('var(--id-risco)')}>{err}</div>}
        {!d && !err && <div style={{ fontSize: 13, color: 'var(--id-texto-3)' }}>Carregando…</div>}

        {d && (
          <>
            <div style={{ fontSize: 13, color: 'var(--id-texto-2)' }}>
              <b style={{ color: 'var(--id-texto)' }}>1. Nota de exportação</b> · {d.destinatario}. Esta chave entra só no começo da DU-E.
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                <span style={{ fontFamily: mono, color: 'var(--id-texto)', wordBreak: 'break-all' }}>{d.chave}</span>
                <BotaoCopiar feito={copiados.has('nfe')} oque="a chave da NF-e de exportação" onClick={() => copiar('nfe', d.chave)} />
              </div>
            </div>

            {pedeNota ? (
              <div style={caixa('var(--id-aviso)')}>
                <b>2. Notas fiscais referenciadas, em cada item.</b> Aqui vai a nota do <b>fornecedor</b>, da lista abaixo.
                Não use a chave da NF-e {d.numero}: o Portal recusa todos os itens.
              </div>
            ) : (
              <div style={caixa('var(--id-ok)')}><b>2. Venda direta.</b> Esta NF-e não é de fim específico, então os itens não pedem nota do fornecedor.</div>
            )}
            {d.avisos.length > 0 && (
              <div role="alert" style={{ ...caixa('var(--id-risco)'), maxHeight: 110, overflowY: 'auto', flex: 'none' }}>
                <b>Confira antes de ir ao Portal:</b>
                {d.avisos.map((a) => <div key={a}>{a}</div>)}
              </div>
            )}

            <div style={{ flex: 1, minHeight: 120, display: 'flex', flexDirection: 'column' }}>
              <DataGrid rows={linhas} loading={false} rowKey={(l) => l.id} fill emptyText="Sem itens."
                columns={[
                  { key: 'item', label: 'Item', width: 60, mono: true, align: 'right' },
                  { key: 'descricao', label: 'Produto', width: 230, render: (l) => <><span className="idt-c1" title={l.descricao}>{l.descricao}</span><span className="idt-c2">NCM {l.ncm} · {qtd(l.qtd_item)} {l.unidade}</span></> },
                  { key: 'nota', label: 'Nota do fornecedor', width: 190, render: (l) => l.chave
                    ? <><span className="idt-c1" style={{ fontWeight: 600 }}>nº {l.nota}</span><span className="idt-c2" title={l.fornecedor ?? ''}>{l.fornecedor ?? '—'}</span></>
                    : <span style={{ color: l.exige_nota ? 'var(--id-risco)' : 'var(--id-texto-3)' }}>{l.exige_nota ? 'falta na NF-e' : 'não se aplica'}</span> },
                  { key: 'chave', label: 'Chave para copiar', width: 450, mono: true, noTruncate: true, render: (l) => l.chave
                    ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 12.5 }}>{l.chave}</span><BotaoCopiar feito={copiados.has(l.id)} oque={`a chave da nota ${l.nota}`} onClick={() => copiar(l.id, l.chave)} /></span> : '—' },
                  { key: 'item_nota', label: 'Item na nota', width: 100, mono: true, align: 'right', noTruncate: true, render: (l) => l.item_nota ?? (l.chave ? 'confira' : '—') },
                  { key: 'quantidade', label: 'Quantidade', width: 140, mono: true, align: 'right', noTruncate: true, sortValue: (l) => l.quantidade ?? 0, render: (l) => l.quantidade == null ? (l.chave ? 'confira' : '—') : `${qtd(l.quantidade)} ${l.unidade}` },
                ]} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
