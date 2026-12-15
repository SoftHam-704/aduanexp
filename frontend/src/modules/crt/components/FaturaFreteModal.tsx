import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { exportarPdf } from '@/shared/lib/dom-pdf';

// FATURA DE FRETE (documento comercial do exportador cobrando o frete do importador; sem valor fiscal).
// Tudo sai do CRT (GET /crt/:id/frete-doc). A moeda é escolhida aqui, não vem do CRT: no CRT o frete
// costuma estar em R$ e a fatura de frete sai em US$ (padrão da casa, modelo em Word de 04/12/2026).
// A folha impressa tem estilos próprios (preto sobre branco, serifada como o modelo): não usa o tema da tela.

const Ico = ({ d, size = 14, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: '#3DD797', cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: '1px solid rgba(255,255,255,.3)', borderRadius: 8, fontSize: 12.5, color: '#fff', cursor: 'pointer', background: 'transparent' };

const MOEDAS = [{ rotulo: 'U$D', coluna: 'U$' }, { rotulo: 'R$', coluna: 'R$' }];
const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// O número da fatura é "NN/AAAA": a barra não pode ir para nome de arquivo.
const nomePdf = (numero: any) => `FATURA-FRETE-${String(numero ?? '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'SEM-NUMERO'}.pdf`;

export function FaturaFreteModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState('');
  const [moeda, setMoeda] = useState(0);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.get(`/crt/${id}/frete-doc`).then((r) => setD(r.data.data)).catch((e) => setErro(e?.response?.data?.message || 'Não foi possível carregar o CRT.'));
  }, [id]);

  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Fatura de Frete ${d?.fatura || ''}</title><style>@page{size:A4 portrait;margin:12mm} body{margin:0;font-family:'Times New Roman',Times,serif;color:#000;font-size:13px} table{border-collapse:collapse;width:100%}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  const em = d?.emitente || {}; const imp = d?.importador || {};
  const mo = MOEDAS[moeda];
  const avisos = d ? [!d.fatura && 'o CRT não tem nº de fatura comercial', !(d.valor_frete > 0) && 'o CRT não tem valor de frete', !d.importador?.nome && 'o CRT não tem importador'].filter(Boolean) : [];
  const box: React.CSSProperties = { border: '1px solid #000', padding: '2px 5px' };
  const enderecoEmit = [em.endereco, em.bairro, em.cep && `CEP:${em.cep}`, em.cidade && `${em.cidade}/${em.uf}`, 'BRASIL'].filter(Boolean).join(' – ');

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>Fatura de Frete{d?.fatura ? ` · ${d.fatura}` : ''}</span>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>Moeda
            <select value={moeda} onChange={(e) => setMoeda(Number(e.target.value))} style={{ padding: '7px 8px', borderRadius: 8, fontSize: 13, background: '#fff', color: '#111', border: 'none' }}>
              {MOEDAS.map((x, i) => <option key={x.rotulo} value={i}>{x.rotulo}</option>)}
            </select>
          </label>
          <button onClick={() => sheet.current && exportarPdf(sheet.current, nomePdf(d?.fatura))} disabled={!d}
            style={{ ...btnPri, background: '#FFD200', color: '#1E2D3D' }}><Ico d={I.baixar} color="#1E2D3D" /> Exportar PDF</button>
          <button onClick={imprimir} disabled={!d} style={btnPri}><Ico d={I.printer} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={btnSec}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      {avisos.length > 0 && <div role="status" style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 8, background: '#FFE9A8', color: '#4a3500', fontSize: 13 }}>Confira antes de enviar: {avisos.join('; ')}. Corrija no CRT.</div>}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {erro ? <div style={{ color: '#fff', padding: 30 }}>{erro}</div> : !d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet} style={{ background: '#fff', width: 800, color: '#000', fontFamily: "'Times New Roman',Times,serif", padding: '28px 34px', fontSize: 13 }}>
            {d.logo && <div style={{ textAlign: 'center', marginBottom: 10 }}><img src={String(d.logo).startsWith('data:') ? d.logo : `data:image/png;base64,${d.logo}`} alt="" style={{ height: 54, maxWidth: 220, objectFit: 'contain' }} /></div>}
            <div style={{ ...box, textAlign: 'center', padding: '6px 8px' }}>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{em.nome}</div>
              <div style={{ fontSize: 11 }}>{enderecoEmit}</div>
              {em.telefone && <div style={{ fontSize: 11 }}>Tel.: {em.telefone}</div>}
              {em.email && <div style={{ fontSize: 11 }}>{em.email}</div>}
            </div>

            <table style={{ marginTop: 22, fontSize: 14 }}>
              <tbody>
                <tr><td style={{ ...box, fontWeight: 700, fontSize: 16 }}>Factura Frete: {d.fatura}</td><td style={{ ...box, fontWeight: 700, fontSize: 16, width: 190 }}>Data: {d.data}</td></tr>
                <tr><td style={box}><b>Importador:</b> {imp.nome}</td><td style={box}>RUC: {imp.documento}</td></tr>
                <tr><td style={box} colSpan={2}><b>Endereço:</b> {imp.endereco}</td></tr>
                <tr><td style={box} colSpan={2}><b>PORTO DE DESCARGA:</b> {d.porto_descarga} VIA TERRESTRE</td></tr>
                <tr><td style={box} colSpan={2}><b>CONDICOES DE PAGAMENTO:</b> A VISTA</td></tr>
              </tbody>
            </table>

            <div style={{ marginTop: 24, marginBottom: 6, fontWeight: 700, fontFamily: 'Arial,Helvetica,sans-serif', fontSize: 13 }}>Produtos</div>
            <table style={{ fontSize: 12 }}>
              <thead><tr>
                <th style={{ ...box, textAlign: 'center' }}>DESCRIÇÃO</th><th style={{ ...box, textAlign: 'center', width: 90 }}>QTD</th>
                <th style={{ ...box, textAlign: 'center', width: 130 }}>UNIDADE {mo.coluna}</th><th style={{ ...box, textAlign: 'center', width: 130 }}>TOTAL {mo.coluna}</th>
              </tr></thead>
              <tbody>
                <tr>
                  <td style={{ ...box, textAlign: 'center', padding: '4px 8px' }}>
                    FRETE INTERNACIONAL {d.origem} A {d.destino}<br />FACTURA COMERCIAL Nº {d.fatura}<br />CRT: {d.numero}
                  </td>
                  <td style={{ ...box, textAlign: 'center' }}>1</td>
                  <td style={{ ...box, textAlign: 'center' }}>{m2(d.valor_frete)}</td>
                  <td style={{ ...box, textAlign: 'center' }}>{m2(d.valor_frete)}</td>
                </tr>
                <tr>
                  <td style={{ ...box, textAlign: 'center', fontWeight: 700, fontSize: 16 }} colSpan={2}>Valor Total</td>
                  <td style={{ ...box, textAlign: 'center', fontSize: 16 }} colSpan={2}>{mo.rotulo} {m2(d.valor_frete)}</td>
                </tr>
              </tbody>
            </table>

            <div style={{ textAlign: 'center', marginTop: 120 }}>
              <div style={{ borderTop: '1px solid #000', width: 340, margin: '0 auto', paddingTop: 4, fontWeight: 700, fontSize: 12 }}>
                {em.nome}<br />CNPJ: {em.cnpj}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
