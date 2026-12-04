import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DanfeFolha } from '@/modules/processos/components/DanfeModal';
import { exportarPdf } from '@/shared/lib/dom-pdf';

/**
 * Prévia do DANFE da DEVOLUÇÃO — conferência ANTES de transmitir e impressão DEPOIS.
 *
 * ── DOIS MODELOS, ESCOLHA DE QUEM IMPRIME (31/08/2026, decisão do dono) ─────────────────────
 * Quem sabe qual papel serve é quem entrega o papel. Então em vez de o sistema decidir, o
 * operador alterna:
 *
 *   AduanExp  → a `DanfeFolha` da casa, montada do PAYLOAD. Régua medida do DANFeRetrato.fr3,
 *               fonte +1px (a que os fiscais da SEFAZ pediram) e as duas unidades quando
 *               existem. É o ÚNICO possível antes de transmitir — o outro ainda não existe.
 *   ACBr      → o DANFE padrão do emissor, em PDF. Só existe DEPOIS de autorizada, porque é
 *               gerado do XML que a SEFAZ devolveu.
 *
 * A escolha fica no `localStorage`: o João configura uma vez e não escolhe de novo toda nota.
 *
 * ⚠️ O seletor NÃO aparece antes de autorizar, e isso é de propósito. Oferecer uma opção que
 * ainda não pode existir seria botão morto — o operador clicaria, não aconteceria nada, e ele
 * concluiria (com razão) que o sistema está quebrado.
 *
 * Regra de ouro do WYSIWYG fiscal: a PRÉVIA é montada do MESMO objeto que será transmitido.
 * Nada é recalculado aqui — se a prévia e a nota divergissem, a conferência não valeria nada.
 */

const CHAVE_PREF = 'aduanexp:danfe-devolucao:modelo';
type Modelo = 'casa' | 'acbr';

function lerPreferencia(): Modelo {
  try { return localStorage.getItem(CHAVE_PREF) === 'acbr' ? 'acbr' : 'casa'; } catch { return 'casa'; }
}

export function DanfeDevolucaoModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [faltando, setFaltando] = useState<string[] | null>(null);
  const [erro, setErro] = useState('');
  const [amb, setAmb] = useState('');
  const [emitida, setEmitida] = useState(false);
  const [nfeId, setNfeId] = useState<string | null>(null);
  const [temAcbr, setTemAcbr] = useState(false);
  const [modelo, setModelo] = useState<Modelo>(lerPreferencia);
  const [pdfAcbr, setPdfAcbr] = useState<string | null>(null);
  const [carregandoAcbr, setCarregandoAcbr] = useState(false);
  const folha = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get(`/devolucao/${id}/danfe`)
      .then((r) => {
        const v = r.data.data;
        setAmb(v.ambiente || ''); setEmitida(!!v.emitida);
        setNfeId(v.nfe_id || null); setTemAcbr(!!v.tem_pdf_acbr);
        if (!v.pronto) { setFaltando(v.faltando || []); return; }
        setD(v.danfe);
      })
      .catch((ex) => setErro(ex?.response?.data?.message || 'Não foi possível montar a prévia.'));
  }, [id]);

  // O PDF da ACBr vem como binário autenticado — não dá para apontar um <iframe src> direto
  // para a rota, porque o navegador não manda o token. Baixa via axios e vira blob URL.
  useEffect(() => {
    if (modelo !== 'acbr' || !temAcbr || !nfeId || pdfAcbr) return;
    setCarregandoAcbr(true);
    api.get(`/fiscal/nfe/${nfeId}/pdf`, { responseType: 'blob' })
      .then((r) => setPdfAcbr(URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }))))
      .catch(() => setErro('Não foi possível baixar o DANFE da ACBr. O modelo AduanExp continua disponível.'))
      .finally(() => setCarregandoAcbr(false));
  }, [modelo, temAcbr, nfeId, pdfAcbr]);

  // Blob URL segura memória até ser revogada — solta ao fechar o modal.
  useEffect(() => () => { if (pdfAcbr) URL.revokeObjectURL(pdfAcbr); }, [pdfAcbr]);

  function escolher(m: Modelo) {
    setModelo(m);
    try { localStorage.setItem(CHAVE_PREF, m); } catch { /* modo privado: só não lembra */ }
  }

  function imprimir() {
    if (modelo === 'acbr' && pdfAcbr) { window.open(pdfAcbr, '_blank')?.print(); return; }
    const html = folha.current?.outerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>DANFE devolução ${d?.nNF || ''}</title>`
      + `<style>@page{size:A4 portrait;margin:8mm} body{margin:0;font-family:'Times New Roman',Times,serif;zoom:${(194 / 197) / 1.42}}</style>`
      + `</head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  function baixarPdf() {
    if (modelo === 'acbr' && pdfAcbr) {
      const a = document.createElement('a');
      a.href = pdfAcbr; a.download = `DANFE-DEVOLUCAO-${d?.nNF || ''}.pdf`; a.click();
      return;
    }
    if (folha.current) exportarPdf(folha.current, `DANFE-DEVOLUCAO-${d?.nNF || 'previa'}.pdf`);
  }

  const usandoAcbr = modelo === 'acbr' && temAcbr;
  const pronto = usandoAcbr ? !!pdfAcbr : !!d;
  const btn: React.CSSProperties = { padding: '9px 16px', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' };
  const aba = (ativo: boolean): React.CSSProperties => ({
    padding: '5px 12px', borderRadius: 7, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
    border: `1px solid ${ativo ? '#FFD200' : 'rgba(255,255,255,.22)'}`,
    background: ativo ? 'rgba(255,210,0,.16)' : 'transparent',
    color: ativo ? '#FFD200' : 'rgba(255,255,255,.7)',
  });

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          DANFE · Devolução{d ? ` nº ${d.nNF}` : ''}
          {!emitida && (
            <span style={{ padding: '2px 8px', borderRadius: 99, background: 'rgba(255,210,0,.18)', color: '#FFD200', fontSize: 11 }}>
              PRÉVIA — ainda não transmitida
            </span>
          )}
          {amb === 'homologacao' && (
            <span style={{ padding: '2px 8px', borderRadius: 99, background: 'rgba(255,255,255,.12)', color: '#cfe', fontSize: 11 }}>
              HOMOLOGAÇÃO
            </span>
          )}

          {/* O seletor só existe quando os DOIS modelos existem. Antes de autorizar, o da ACBr
              não foi gerado ainda — mostrar a opção seria prometer o que não há. */}
          {temAcbr && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 4 }}>
              <span style={{ fontSize: 10.5, fontWeight: 400, color: 'rgba(255,255,255,.5)' }}>modelo:</span>
              <button onClick={() => escolher('casa')} style={aba(modelo === 'casa')} title="Folha da casa: fonte maior e as duas unidades quando existem">AduanExp</button>
              <button onClick={() => escolher('acbr')} style={aba(modelo === 'acbr')} title="DANFE padrão do emissor ACBr, gerado do XML autorizado">ACBr</button>
            </span>
          )}
        </span>

        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={baixarPdf} disabled={!pronto}
            style={{ ...btn, background: '#FFD200', color: '#1E2D3D', opacity: pronto ? 1 : .5 }}>Exportar PDF</button>
          <button onClick={imprimir} disabled={!pronto}
            style={{ ...btn, background: '#3DD797', color: '#04231b', opacity: pronto ? 1 : .5 }}>Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid rgba(255,255,255,.3)', color: '#fff', fontWeight: 400 }}>Fechar</button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#3a3f46', borderRadius: 8, padding: usandoAcbr ? 0 : 20, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {erro && <div style={{ color: '#fff', padding: 30 }}>{erro}</div>}
        {faltando && (
          <div style={{ color: '#fff', padding: 30, maxWidth: 560 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Não dá para montar a prévia ainda:</div>
            <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>{faltando.map((f, i) => <li key={i}>{f}</li>)}</ul>
          </div>
        )}
        {!d && !erro && !faltando && <div style={{ color: '#fff', padding: 30 }}>Montando o documento…</div>}

        {usandoAcbr
          ? (carregandoAcbr || !pdfAcbr
              ? <div style={{ color: '#fff', padding: 30 }}>Baixando o DANFE da ACBr…</div>
              : <iframe src={pdfAcbr} title="DANFE ACBr" style={{ width: '100%', height: '100%', border: 'none', borderRadius: 8, background: '#fff' }} />)
          : (d && <DanfeFolha d={d} refFolha={folha} />)}
      </div>
    </div>
  );
}
