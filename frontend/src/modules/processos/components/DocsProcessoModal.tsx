import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { exportarPdf } from '@/shared/lib/dom-pdf';

// IMPRESSÕES POR PROCESSO (17/11/2026) — portadas do legado Delphi (uManifestos, exportação indireta).
// Layouts em docs/legado_reports: FatComercial.fr3 (fatura), PackList.fr3 (packing list) e
// FatComPallet.fr3 (fatura com pallets: folha deitada, sem preço, com pesos e validade).
// Diferença deliberada: quantidade, unidade e preço do par COMERCIAL (o .fr3 misturava quantidade
// comercial com preço tributável — mesmo erro já corrigido na Fatura Agregada).

export type TipoDocProcesso = 'fatura' | 'packlist' | 'pallets';

const TITULO: Record<TipoDocProcesso, string> = { fatura: 'FACTURA COMERCIAL', packlist: 'PACKING LIST', pallets: 'FACTURA COMERCIAL' };
const NOME_ARQ: Record<TipoDocProcesso, string> = { fatura: 'FATURA-COMERCIAL', packlist: 'PACKING-LIST', pallets: 'FATURA-PALLETS' };

const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const q3 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const q4 = (v: any) => (v == null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }));
const btn: React.CSSProperties = { padding: '8px 14px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer' };

export function DocsProcessoModal({ processoId, tipo, onClose }: { processoId: string; tipo: TipoDocProcesso; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState('');
  const sheet = useRef<HTMLDivElement>(null);
  const paisagem = tipo === 'pallets';
  const titulo = `${TITULO[tipo]} Nº ${d?.numero ?? ''}`;
  useEffect(() => {
    api.get(`/processos/${processoId}/docs-impressao`).then((r) => setD(r.data.data)).catch((e) => setErro(e?.response?.data?.message || 'Não foi possível carregar os dados.'));
  }, [processoId]);

  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', paisagem ? 'width=1200,height=850' : 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title><style>@page{size:A4 ${paisagem ? 'landscape' : 'portrait'};margin:9mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:9px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:1px 3px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  const ed = d?.remitente || {}; const de = d?.destinatario || {};
  const cell: React.CSSProperties = { border: '1px solid #999', padding: '1px 4px', color: '#111', verticalAlign: 'top' };
  const th: React.CSSProperties = { ...cell, background: '#eef2f6', fontSize: 8, fontWeight: 700 };
  const r: React.CSSProperties = { ...cell, textAlign: 'right' };
  const c: React.CSSProperties = { ...cell, textAlign: 'center' };
  const numeracao = (d?.volumes || []).map((v: any) => v.numeracao).filter(Boolean).join(' / ');
  const somaPL = (d?.volumes || []).reduce((s: number, v: any) => s + Number(v.peso_liquido || 0), 0);
  const somaPB = (d?.volumes || []).reduce((s: number, v: any) => s + Number(v.peso_bruto || 0), 0);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff', gap: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{tipo === 'pallets' ? 'Fatura com Pallets' : TITULO[tipo]}{d ? ` · ${d.numero} · processo ${d.processo}` : ''}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          {!paisagem && (
            <button onClick={() => sheet.current && exportarPdf(sheet.current, `${NOME_ARQ[tipo]}-${String(d?.numero || '').replace(/\W+/g, '-')}.pdf`)} disabled={!d}
              style={{ ...btn, background: '#FFD200', color: '#1E2D3D' }}>Exportar PDF</button>
          )}
          <button onClick={imprimir} disabled={!d} title={paisagem ? 'Folha deitada. Para PDF, escolha "Salvar como PDF" na impressão.' : undefined}
            style={{ ...btn, background: '#3DD797', color: '#04231b' }}>Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btn, background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.3)' }}>Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {erro ? <div style={{ color: '#fff', padding: 30 }}>{erro}</div> : !d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet} style={{ background: '#fff', width: paisagem ? 1100 : 800, color: '#111', fontFamily: 'Arial,Helvetica,sans-serif', padding: '24px 28px', fontSize: 9 }}>
            {/* Cabeçalho do emitente */}
            <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 12, color: '#06243C' }}>{ed.nome}</div>
            <div style={{ textAlign: 'center', color: '#333' }}>{['CNPJ: ' + (ed.cnpj || ''), ed.ie && `I.EST: ${ed.ie}`].filter(Boolean).join('   ')}</div>
            <div style={{ textAlign: 'center', color: '#333' }}>{[ed.endereco, ed.bairro].filter(Boolean).join(' ')}</div>
            <div style={{ textAlign: 'center', color: '#333' }}>{[ed.cidade && `${ed.cidade} / ${ed.uf}`, 'BRASIL'].filter(Boolean).join('  /  ')}</div>
            <div style={{ display: 'flex', gap: 24, alignItems: 'baseline', marginTop: 10 }}>
              <span style={{ fontWeight: 800, fontSize: 12 }}>{titulo}</span>
              {numeracao && <span style={{ fontSize: 10 }}>{numeracao}</span>}
            </div>
            {/* Remitente / Destinatário */}
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 8, fontWeight: 700, textDecoration: 'underline' }}>NOMBRE Y DOMICILIO DEL REMITENTE (EXPORTADOR)</div>
              <div style={{ fontWeight: 700 }}>{ed.nome}</div>
              <div>{[ed.endereco, ed.bairro].filter(Boolean).join('   ')}</div>
              <div>{[ed.cidade && `${ed.cidade} / ${ed.uf}`, ed.cep].filter(Boolean).join('  /  ')}</div>
            </div>
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 8, fontWeight: 700, textDecoration: 'underline' }}>NOMBRE Y DOMICILIO DEL DESTINATARIO (IMPORTADOR)</div>
              <div style={{ fontWeight: 700 }}>{de.nome}</div>
              <div>RUC: {de.ruc || ''}</div>
              <div>{de.endereco}</div>
              <div>{[de.cidade, de.uf, de.pais].filter(Boolean).join('   ')}</div>
            </div>

            {/* Itens */}
            {paisagem ? (
              <table style={{ marginTop: 10 }}>
                <thead><tr>
                  <th style={{ ...th, width: 60, textAlign: 'right' }}>QUANT</th><th style={{ ...th, width: 34 }}>UN</th><th style={{ ...th, width: 66 }}>CÓDIGO</th>
                  <th style={th}>DESCRIÇÃO</th><th style={{ ...th, width: 80 }}>EMBALAGEM</th><th style={{ ...th, width: 76 }}>LOTE</th>
                  <th style={{ ...th, width: 80 }}>FABRICAÇÃO</th><th style={{ ...th, width: 80 }}>VALIDADE</th>
                  <th style={{ ...th, width: 76, textAlign: 'right' }}>PESO LÍQ. (KG)</th><th style={{ ...th, width: 80, textAlign: 'right' }}>PESO BRUTO (KG)</th>
                </tr></thead>
                <tbody>
                  {d.itens.map((it: any, i: number) => (
                    <tr key={i}>
                      <td style={r}>{q3(it.quant)}</td><td style={c}>{it.und}</td><td style={c}>{it.ncm}</td>
                      <td style={cell}>{it.descricao}</td><td style={cell}></td><td style={c}>{it.lote}</td>
                      <td style={cell}></td><td style={c}>{it.validade}</td>
                      <td style={r}>{q4(it.peso_liquido)}</td><td style={r}>{q4(it.peso_bruto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table style={{ marginTop: 10 }}>
                <thead><tr>
                  <th style={{ ...th, width: 56, textAlign: 'right' }}>QUANT</th><th style={{ ...th, width: 34 }}>UN</th><th style={{ ...th, width: 64 }}>CÓDIGO</th>
                  <th style={th}>CÓD BARRAS/DESCRIÇÃO</th><th style={{ ...th, width: 60 }}>LOTE</th>
                  <th style={{ ...th, width: 60 }}>{tipo === 'fatura' ? 'VALIDADE' : 'PALLETS'}</th>
                  <th style={{ ...th, width: 60, textAlign: 'right' }}>PREÇO UN.</th><th style={{ ...th, width: 76, textAlign: 'right' }}>TOTAL</th>
                </tr></thead>
                <tbody>
                  {d.itens.map((it: any, i: number) => (
                    <tr key={i}>
                      <td style={r}>{q3(it.quant)}</td><td style={c}>{it.und}</td><td style={c}>{it.ncm}</td>
                      <td style={cell}>{[it.ean, it.descricao].filter(Boolean).join(' - ')}</td>
                      <td style={c}>{it.lote}</td><td style={c}>{tipo === 'fatura' ? it.validade : ''}</td>
                      <td style={r}>{m2(it.vl_unit)}</td><td style={r}>{m2(it.total)}</td>
                    </tr>
                  ))}
                  <tr><td style={{ ...r, fontWeight: 800 }} colSpan={7}>TOTAL</td><td style={{ ...r, fontWeight: 800 }}>{m2(d.valor_total)}</td></tr>
                </tbody>
              </table>
            )}

            {/* Volumes */}
            <table style={{ marginTop: 8 }}>
              <thead><tr>
                <th style={{ ...th, width: 70, textAlign: 'right' }}>Cantidad</th><th style={{ ...th, width: 90 }}>Especie</th><th style={th}>Marca</th>
                <th style={{ ...th, width: 100, textAlign: 'right' }}>{paisagem ? 'Peso Líq. Total' : 'P.Bruto'}</th>
                <th style={{ ...th, width: 100, textAlign: 'right' }}>{paisagem ? 'Peso Bruto Total' : 'P.Liquido'}</th>
              </tr></thead>
              <tbody>
                {(d.volumes.length ? d.volumes : [{}]).map((v: any, i: number) => (
                  <tr key={i}>
                    <td style={{ ...r, fontWeight: 700 }}>{v.quantidade != null ? q3(v.quantidade) : ''}</td>
                    <td style={cell}>{v.especie}</td><td style={cell}>{v.marca}</td>
                    <td style={r}>{paisagem ? q4(v.peso_liquido) : q4(v.peso_bruto)}</td>
                    <td style={r}>{paisagem ? q4(v.peso_bruto) : q4(v.peso_liquido)}</td>
                  </tr>
                ))}
                {paisagem && d.volumes.length > 1 && (
                  <tr><td style={{ ...r, fontWeight: 800 }} colSpan={3}>TOTAL</td><td style={{ ...r, fontWeight: 800 }}>{q4(somaPL)}</td><td style={{ ...r, fontWeight: 800 }}>{q4(somaPB)}</td></tr>
                )}
              </tbody>
            </table>
            {!paisagem && <div style={{ marginTop: 10 }}><b>TOTAL R$:</b> {d.valor_extenso}</div>}

            {/* Local, data e assinatura */}
            <div style={{ textAlign: 'center', marginTop: 40 }}>{d.local_data}</div>
            <div style={{ textAlign: 'center', marginTop: 50, borderTop: '1px solid #111', width: 340, marginLeft: 'auto', marginRight: 'auto', paddingTop: 4, fontWeight: 700 }}>{ed.nome}</div>
          </div>
        )}
      </div>
    </div>
  );
}
