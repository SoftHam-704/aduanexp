import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { FotoHero } from '@/shared/components/FotoHero';
import { exportarPdf } from '@/shared/lib/dom-pdf';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
// 14/08/2026 — os fiscais da SEFAZ reclamaram da letra do documento impresso. `fz()` é o knob
// ÚNICO das fontes da FATURA COMERCIAL: soma FZ a cada tamanho, então rótulo e valor sobem
// JUNTOS. Vale só para a FOLHA IMPRESSA — as fontes da tela não passam por aqui de propósito.
// Ao contrário do MIC e do CRT, a fatura NÃO tem página fixa: a tabela de itens já quebra em
// várias folhas conforme o número de produtos, então aumentar a fonte só move a quebra.
// ⚠️ Pack List e Remision (PackListModal, logo abaixo) NÃO foram aumentados — não estavam no
// pedido. Se a aduana reclamar deles também, é o mesmo tratamento.
const FZ = 1;
const fz = (px: number) => px + FZ;
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', sum: '<path d="M18 7V4H6l6 8-6 8h12v-3"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };
const Sec = ({ t }: { t: string }) => <div style={{ gridColumn: '1/-1', fontSize: 10.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.08em', color: G.accent, borderBottom: `1px solid ${G.border}`, paddingBottom: 5, marginTop: 6 }}>{t}</div>;
// Nome do arquivo que chega ao despachante e à aduana paraguaia. O número da fatura é "NN/AAAA"
// e a barra não pode ir para nome de arquivo — vira hífen. Sem espaço nem acento: o arquivo vai
// por e-mail e às vezes é copiado em pen drive para o guichê.
const nomePdf = (prefixo: string, numero: any) =>
  `${prefixo}-${String(numero ?? '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'SEM-NUMERO'}.pdf`;

function NumMask({ value, onChange, dec = 2 }: { value: any; onChange: (n: number | '') => void; dec?: number }) {
  const fmt = (n: any) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return <input value={fmt(value)} inputMode="numeric" onChange={(e) => { const dg = e.target.value.replace(/\D/g, ''); onChange(dg === '' ? '' : Number(dg) / Math.pow(10, dec)); }} style={{ ...inp, fontFamily: mono, textAlign: 'right' }} />;
}

export function FaturaPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [printId, setPrintId] = useState<string | null>(null);
  const [packList, setPackList] = useState<{ id: string; idioma: 'pt' | 'en' } | null>(null);
  const [clientes, setClientes] = useState<any[]>([]);

  function load(silencioso?: unknown) { const quieto = silencioso === true; if (!quieto) setLoading(true); api.get('/faturas').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false)); }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));
  useEffect(() => { if (editing) api.get('/cadastros/clientes').then((r) => setClientes(r.data.data || [])).catch(() => {}); }, [editing]);

  async function novo() {
    const prox = await api.get('/faturas/proximo-numero').then((r) => r.data.data.proximo).catch(() => '');
    setEditing({ numero: prox, data: new Date().toISOString().slice(0, 10), _proc_ids: [] });
  }
  async function editar(id: string) {
    const fa = await api.get(`/faturas/${id}`).then((r) => r.data.data).catch(() => null);
    if (!fa) return;
    setEditing({ ...fa, data: fa.data ? String(fa.data).slice(0, 10) : '', _proc_ids: (fa.processos || []).map((p: any) => p.id) });
  }
  async function excluir(id: string, numero: string) {
    if (!confirm(`Excluir a fatura ${numero}? Os processos serão liberados.`)) return;
    try { await api.delete(`/faturas/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro'); }
  }

  if (editing) return <FaturaForm editing={editing} clientes={clientes} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 26/11/2026 — cabeçalho no padrão RepOne v2 (foto da rotina + degradê), fixo no topo; só o grid rola. */}
      <div style={{ background: G.hero, position: 'relative', overflow: 'hidden', flex: 'none', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        <FotoHero img="fatura.webp" />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: G.mustard }} />Exportação · Comercial
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Faturas Agregadas</h1>
            <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Fatura comercial consolidando vários processos</p>
          </div>
          <button data-atalho="novo" onClick={novo} style={{ ...btnPri, flex: 'none', height: 40, background: G.mustard, color: '#1E2D3D', boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}><Ico d={I.plus} size={15} color="#1E2D3D" /> Nova Fatura</button>
        </div>
      </div>
      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(f: any) => f.id} fill
            emptyText="Nenhuma fatura. Clique em “Nova Fatura” para agregar processos."
            columns={[
              { key: 'numero', label: 'Fatura', width: 110, mono: true, render: (f: any) => <span style={{ fontWeight: 700, color: G.text }}>{f.numero}</span> },
              { key: 'data', label: 'Data', width: 110, sortValue: (f: any) => f.data_iso },
              { key: 'destinatario_nome', label: 'Destinatário', render: (f: any) => f.destinatario_nome || '—' },
              { key: 'processos', label: 'Proc.', width: 70, align: 'right' },
              { key: 'peso_bruto', label: 'Peso bruto', width: 130, align: 'right', sortValue: (f: any) => Number(f.peso_bruto), render: (f: any) => Number(f.peso_bruto || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) },
              { key: 'valor_total', label: 'Valor', width: 130, align: 'right', sortValue: (f: any) => Number(f.valor_total), render: (f: any) => fmtBRL(f.valor_total) },
            ]}
            actionsWidth={185}
            actions={(f: any) => (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => setPrintId(f.id)} title="Imprimir Fatura Comercial" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.accent, padding: 4 }}><Ico d={I.printer} size={15} /></button>
                <button onClick={() => setPackList({ id: f.id, idioma: 'pt' })} title="Imprimir Pack List" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.green, padding: 4 }}><Ico d={I.list} size={15} /></button>
                <button onClick={() => setPackList({ id: f.id, idioma: 'en' })} title="Imprimir Remision (remito PY)" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.mustard, padding: 4 }}><Ico d={I.globe} size={15} /></button>
                <button onClick={() => editar(f.id)} title="Editar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted, padding: 4 }}><Ico d={I.edit} size={15} /></button>
                <button onClick={() => excluir(f.id, f.numero)} title="Excluir" style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.red, padding: 4 }}><Ico d={I.trash} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>
      {printId && <FaturaPrintModal id={printId} onClose={() => setPrintId(null)} />}
      {packList && <PackListModal id={packList.id} idioma={packList.idioma} onClose={() => setPackList(null)} />}
    </div>
  );
}

// ── Impressão da FATURA COMERCIAL — header caprichado + itens agrupados por NCM ──
function FaturaPrintModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => { api.get(`/faturas/${id}/print-doc`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [id]);
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q3 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const v5 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 5, maximumFractionDigits: 5 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Fatura Comercial</title><style>@page{size:A4 portrait;margin:10mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:${fz(10)}px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:2px 4px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }
  const ed = d?.remitente || {}; const de = d?.destinatario || {};
  const cell: React.CSSProperties = { border: '1px solid #999', padding: '2px 5px', color: '#111' };
  const th: React.CSSProperties = { ...cell, background: '#eef2f6', fontSize: fz(8.5), fontWeight: 700 };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>Fatura Comercial{d ? ` · ${d.numero}` : ''}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => sheet.current && exportarPdf(sheet.current, nomePdf('FATURA-COMERCIAL', d?.numero))}
            disabled={!d} title="Gera o arquivo PDF — formato adotado para envio à aduana paraguaia"
            style={{ ...btnPri, background: G.mustard, color: '#1E2D3D' }}><Ico d={I.baixar} size={14} color="#1E2D3D" /> Exportar PDF</button>
          <button onClick={imprimir} disabled={!d} style={{ ...btnPri }}><Ico d={I.printer} size={14} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {!d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet} style={{ background: '#fff', width: 800, color: '#111', fontFamily: 'Arial,Helvetica,sans-serif', padding: '28px 34px', fontSize: fz(10) }}>
            {/* Header caprichado */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #06243C', paddingBottom: 12 }}>
              <img src="/aduanexp-icon.webp" alt="" width={50} height={50} style={{ display: 'block', flex: 'none' }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: fz(15), fontWeight: 800, color: '#06243C' }}>{ed.nome || 'EXPORTADORA'}</div>
                <div style={{ fontSize: fz(9.5), color: '#444' }}>{[ed.endereco, ed.bairro, ed.cidade && `${ed.cidade}/${ed.uf}`, ed.cep && `CEP ${ed.cep}`].filter(Boolean).join(' · ')}</div>
                <div style={{ fontSize: fz(9.5), color: '#444' }}>{['CNPJ ' + (ed.cnpj || ''), ed.ie && `IE ${ed.ie}`].filter(Boolean).join(' · ')}</div>
              </div>
              <div style={{ textAlign: 'center', flex: 'none' }}>
                <div style={{ fontSize: fz(12), fontWeight: 700, color: '#06243C' }}>FATURA COMERCIAL</div>
                <div style={{ fontSize: fz(16), fontWeight: 800, fontFamily: mono }}>{d.numero}</div>
                <div style={{ fontSize: fz(9), color: '#666' }}>{d.data}</div>
              </div>
            </div>
            {/* Remitente / Destinatário */}
            <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
              <div style={{ flex: 1, border: '1px solid #999', padding: 8 }}>
                <div style={{ fontSize: fz(8), color: '#555', fontWeight: 700 }}>NOMBRE Y DOMICILIO DEL REMITENTE</div>
                <div style={{ fontWeight: 700 }}>{ed.nome}</div>
                <div>{ed.endereco}{ed.bairro ? ` ${ed.bairro}` : ''}</div>
                <div>{[ed.cep, ed.cidade && `${ed.cidade}/${ed.uf}`, 'BRASIL'].filter(Boolean).join(' ')}</div>
              </div>
              <div style={{ flex: 1, border: '1px solid #999', padding: 8 }}>
                <div style={{ fontSize: fz(8), color: '#555', fontWeight: 700 }}>NOMBRE Y DOMICILIO DEL DESTINATARIO</div>
                <div style={{ fontWeight: 700 }}>{de.nome}</div>
                <div>RUC: {de.ruc || ''}</div>
                <div>{de.endereco}</div>
                <div>{[de.cidade, de.uf, de.pais].filter(Boolean).join(' / ')}</div>
              </div>
            </div>
            {/* Itens por NCM */}
            <table style={{ marginTop: 12 }}>
              <thead><tr>
                <th style={{ ...th, width: 70, textAlign: 'right' }}>Quant</th><th style={{ ...th, width: 36 }}>Und</th><th style={{ ...th, width: 50 }}>Lote</th><th style={{ ...th, width: 56 }}>Validade</th>
                <th style={th}>Produto</th><th style={{ ...th, width: 74 }}>Marca</th><th style={{ ...th, width: 76, textAlign: 'right' }}>Vl. Unit.</th><th style={{ ...th, width: 84, textAlign: 'right' }}>Total</th>
              </tr></thead>
              <tbody>
                {d.grupos.map((g: any, gi: number) => (
                  <Fragment key={gi}>
                    <tr><td colSpan={8} style={{ ...cell, textAlign: 'center', fontWeight: 800, background: '#f4f6f8' }}>NCM: {g.ncm}</td></tr>
                    {g.itens.map((it: any, ii: number) => (
                      <tr key={ii}>
                        <td style={{ ...cell, textAlign: 'right' }}>{q3(it.quant)}</td>
                        <td style={{ ...cell, textAlign: 'center' }}>{it.und}</td>
                        <td style={{ ...cell, textAlign: 'center' }}>{it.lote}</td>
                        <td style={{ ...cell, textAlign: 'center' }}>{it.validade}</td>
                        <td style={cell}>{it.descricao}</td>
                        <td style={{ ...cell, fontSize: fz(8.5) }}>{it.marca}</td>
                        <td style={{ ...cell, textAlign: 'right' }}>{v5(it.vl_unit)}</td>
                        <td style={{ ...cell, textAlign: 'right' }}>{m2(it.total)}</td>
                      </tr>
                    ))}
                    <tr><td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{q3(g.sub_qtd)}</td><td style={cell} colSpan={6}></td><td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{m2(g.sub_total)}</td></tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
            {/* Totais consolidados */}
            <table style={{ marginTop: 10 }}>
              <thead><tr><th style={th}>Quantidade</th><th style={th}>Espécies</th><th style={th}>Marcas</th><th style={{ ...th, textAlign: 'right' }}>Peso bruto total</th><th style={{ ...th, textAlign: 'right' }}>Peso líq. total</th><th style={{ ...th, textAlign: 'right' }}>Valor total</th></tr></thead>
              <tbody><tr>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{q3(d.quantidade_total)}</td>
                <td style={cell}>{d.especies}</td>
                <td style={{ ...cell, fontSize: fz(8.5) }}>{d.marcas}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{q4(d.peso_bruto)}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{q4(d.peso_liquido)}</td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 800, color: '#06243C' }}>{m2(d.valor_total)}</td>
              </tr></tbody>
            </table>
            {/* Extenso + obs + assinatura */}
            <div style={{ marginTop: 12, fontSize: fz(10) }}><b>TOTAL R$:</b> {d.valor_extenso}</div>
            <div style={{ marginTop: 8, fontSize: fz(9.5) }}>Obs: A quantidade acima mencionada <b>{q3(d.quantidade_total)}</b> volumes/m² está acondicionada em <b>{Number(d.volumes_total).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b> volumes.</div>
            {/* Observação DIGITADA na fatura, logo abaixo da automática e em negrito (pedido do
                operador, 06/08/2026). `pre-wrap` preserva as quebras de linha que ele escreveu —
                o campo é textarea. Só aparece quando há texto: nada de linha vazia no documento. */}
            {String(d.observacoes || '').trim() && (
              <div style={{ marginTop: 6, fontSize: fz(9.5), fontWeight: 700, whiteSpace: 'pre-wrap' }}>{String(d.observacoes).trim()}</div>
            )}
            {/* Incoterm + condição de pagamento (pedido da agência, 11/11/2026): só aparece o que tiver valor. */}
            {(d.incoterm || String(d.condicao_pagamento || '').trim()) && (
              <div style={{ marginTop: 12, display: 'flex', gap: 28, fontSize: fz(10), borderTop: '1px solid #999', paddingTop: 6 }}>
                {d.incoterm && <div><b>INCOTERM:</b> {d.incoterm}</div>}
                {String(d.condicao_pagamento || '').trim() && <div><b>PLAZO DE PAGO:</b> {String(d.condicao_pagamento).trim()}</div>}
              </div>
            )}
            <div style={{ textAlign: 'center', marginTop: 40 }}>{(ed.cidade || '').toUpperCase()}, {d.data_extenso}</div>
            <div style={{ textAlign: 'center', marginTop: 36, borderTop: '1px solid #111', width: 320, marginLeft: 'auto', marginRight: 'auto', paddingTop: 4, fontWeight: 700 }}>{ed.nome}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Impressão do PACK LIST / REMISION — lista corrida c/ EAN, sem agrupar por NCM ──
// idioma 'pt' = Pack List (extenso em português) · 'en' = Remision/remito PY (extenso em inglês)
function PackListModal({ id, idioma, onClose }: { id: string; idioma: 'pt' | 'en'; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const remision = idioma === 'en';
  const titulo = remision ? 'REMISION' : 'PACK LIST';
  useEffect(() => { api.get(`/faturas/${id}/packlist`).then((r) => setD(r.data.data)).catch(() => setD(null)); }, [id]);
  const m2 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const q3 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  function imprimir() {
    const html = sheet.current?.innerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title><style>@page{size:A4 portrait;margin:9mm} body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:9px} table{border-collapse:collapse;width:100%} td,th{border:1px solid #999;padding:1px 3px}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }
  const ed = d?.remitente || {}; const de = d?.destinatario || {};
  const cell: React.CSSProperties = { border: '1px solid #999', padding: '1px 4px', color: '#111', verticalAlign: 'top' };
  const th: React.CSSProperties = { ...cell, background: '#eef2f6', fontSize: 8, fontWeight: 700 };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{titulo}{d ? ` · ${d.numero}` : ''}</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => sheet.current && exportarPdf(sheet.current, nomePdf(remision ? 'REMISION' : 'PACK-LIST', d?.numero))}
            disabled={!d} title="Gera o arquivo PDF — formato adotado para envio à aduana paraguaia"
            style={{ ...btnPri, background: G.mustard, color: '#1E2D3D' }}><Ico d={I.baixar} size={14} color="#1E2D3D" /> Exportar PDF</button>
          <button onClick={imprimir} disabled={!d} style={{ ...btnPri }}><Ico d={I.printer} size={14} color="#04231b" /> Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.x} size={15} /> Fechar</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#555', borderRadius: 8, padding: 16, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {!d ? <div style={{ color: '#fff', padding: 30 }}>Carregando…</div> : (
          <div ref={sheet} style={{ background: '#fff', width: 800, color: '#111', fontFamily: 'Arial,Helvetica,sans-serif', padding: '24px 28px', fontSize: 9 }}>
            {/* Cabeçalho — bloco do emitente centralizado */}
            <div style={{ textAlign: 'center', fontWeight: 800, fontSize: 12, color: '#06243C' }}>{ed.nome}</div>
            <div style={{ textAlign: 'center', fontSize: 9, color: '#333' }}>{['CNPJ: ' + (ed.cnpj || ''), ed.ie && `I.EST: ${ed.ie}`].filter(Boolean).join('   ')}</div>
            <div style={{ textAlign: 'center', fontSize: 9, color: '#333' }}>{[ed.endereco, ed.bairro].filter(Boolean).join(' ')}</div>
            <div style={{ textAlign: 'center', fontSize: 9, color: '#333' }}>{[ed.cep, ed.cidade && `${ed.cidade} / ${ed.uf}`, 'BRASIL'].filter(Boolean).join(' ')}</div>
            <div style={{ fontWeight: 800, fontSize: 12, marginTop: 10 }}>{titulo} Nº {d.numero}</div>
            {/* Remitente / Destinatário */}
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 8, fontWeight: 700, textDecoration: 'underline' }}>NOMBRE Y DOMICILIO DEL REMITENTE (EXPORTADOR)</div>
              <div style={{ fontWeight: 700 }}>{ed.nome}</div>
            </div>
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 8, fontWeight: 700, textDecoration: 'underline' }}>NOMBRE Y DOMICILIO DEL DESTINATARIO (IMPORTADOR)</div>
              <div style={{ fontWeight: 700 }}>{de.nome}</div>
              <div>RUC: {de.ruc || ''}</div>
              <div>{de.endereco}</div>
              <div>{[de.cidade, de.uf, de.pais].filter(Boolean).join('   ')}</div>
            </div>
            {/* Itens — lista corrida */}
            <table style={{ marginTop: 10 }}>
              <thead><tr>
                <th style={{ ...th, width: 56, textAlign: 'right' }}>QUANT</th><th style={{ ...th, width: 34 }}>UN</th><th style={{ ...th, width: 64 }}>CÓDIGO</th>
                <th style={th}>CÓD BARRAS/DESCRIÇÃO</th><th style={{ ...th, width: 50 }}>LOTE</th><th style={{ ...th, width: 44 }}>PALLETS</th>
                <th style={{ ...th, width: 60, textAlign: 'right' }}>PREÇO UN.</th><th style={{ ...th, width: 76, textAlign: 'right' }}>TOTAL</th>
              </tr></thead>
              <tbody>
                {d.itens.map((it: any, i: number) => (
                  <tr key={i}>
                    <td style={{ ...cell, textAlign: 'right' }}>{q3(it.quant)}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{it.und}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{it.ncm}</td>
                    <td style={cell}>{[it.ean, it.descricao].filter(Boolean).join(' - ')}</td>
                    <td style={{ ...cell, textAlign: 'center' }}>{it.lote}</td>
                    <td style={cell}></td>
                    <td style={{ ...cell, textAlign: 'right' }}>{m2(it.vl_unit)}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{m2(it.total)}</td>
                  </tr>
                ))}
                <tr><td style={{ ...cell, textAlign: 'right', fontWeight: 800 }} colSpan={7}>TOTAL</td><td style={{ ...cell, textAlign: 'right', fontWeight: 800 }}>{m2(d.valor_total)}</td></tr>
              </tbody>
            </table>
            {/* Rodapé Cantidad/Especie/Marca/Pesos */}
            <table style={{ marginTop: 8 }}>
              <thead><tr><th style={{ ...th, width: 70, textAlign: 'right' }}>Cantidad</th><th style={{ ...th, width: 70 }}>Especie</th><th style={th}>Marca</th><th style={{ ...th, width: 90, textAlign: 'right' }}>P.Bruto</th><th style={{ ...th, width: 90, textAlign: 'right' }}>P.Liquido</th></tr></thead>
              <tbody><tr>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{q3(d.cantidad)}</td>
                <td style={cell}>{d.especies}</td>
                <td style={{ ...cell, fontSize: 8 }}>{d.marcas}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{q4(d.peso_bruto)}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{q4(d.peso_liquido)}</td>
              </tr></tbody>
            </table>
            <div style={{ marginTop: 10, fontSize: 9 }}><b>TOTAL R$:</b> {remision ? d.valor_extenso_en : d.valor_extenso_pt}</div>
            {/* Assinatura */}
            <div style={{ textAlign: 'center', marginTop: 70, borderTop: '1px solid #111', width: 340, marginLeft: 'auto', marginRight: 'auto', paddingTop: 4, fontWeight: 700 }}>{ed.nome}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function FaturaForm({ editing, clientes, onClose, onSaved }: { editing: any; clientes: any[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(editing);
  const [procs, setProcs] = useState<any[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set(editing._proc_ids || []));
  const [saving, setSaving] = useState(false); const [err, setErr] = useState('');
  const isNew = !editing.id;
  const set = (k: string, v: any) => setF((o: any) => ({ ...o, [k]: v }));

  useEffect(() => {
    api.get(`/faturas/processos-disponiveis${editing.id ? `?fatura_id=${editing.id}` : ''}`)
      .then((r) => setProcs(r.data.data || [])).catch(() => setProcs([]));
  }, [editing.id]);
  const podeSel = (p: any) => !p.fatura_agregada_id || (editing.id && p.fatura_agregada_id === editing.id);
  const toggle = (id: string) => setSel((s) => { const ns = new Set(s); ns.has(id) ? ns.delete(id) : ns.add(id); return ns; });
  const totalSel = procs.filter((p) => sel.has(p.id)).reduce((a, p) => a + Number(p.total_nota || 0), 0);

  async function processar() {
    if (sel.size === 0) { setErr('Selecione os processos primeiro.'); return; }
    // UAT 2026-08-01: (1) o banner do erro anterior sobrevivia a um processamento bem
    // sucedido — a tela mostrava aviso vermelho com todos os campos corretos embaixo;
    // (2) `.catch(() => null)` engolia a falha e o botão virava um clique sem resposta.
    setErr('');
    const s = await api.post('/faturas/sugestao', { processo_ids: [...sel] })
      .then((r) => r.data.data)
      .catch((e: any) => { setErr(e?.response?.data?.message || 'Falha ao processar.'); return null; });
    if (!s) return;
    setF((o: any) => ({
      ...o,
      numero: o.numero || s.numero, data: s.data || o.data, destinatario_id: o.destinatario_id || s.destinatario_id,
      volumes_total: s.volumes_total ?? o.volumes_total, quantidade_total: s.quantidade_total ?? o.quantidade_total,
      peso_bruto: s.peso_bruto ?? o.peso_bruto, peso_liquido: s.peso_liquido ?? o.peso_liquido, valor_total: s.valor_total ?? o.valor_total,
      marcas: s.marcas || o.marcas, especies: s.especies || o.especies,
    }));
  }
  async function salvar() {
    if (!String(f.numero || '').trim()) { setErr('Informe o número da fatura.'); return; }
    if (sel.size === 0) { setErr('Selecione ao menos um processo.'); return; }
    setSaving(true); setErr('');
    const payload = { ...f, processo_ids: [...sel] };
    try { if (isNew) await api.post('/faturas', payload); else await api.put(`/faturas/${editing.id}`, payload); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); } finally { setSaving(false); }
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, padding: '18px 32px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Ico d={I.doc} size={20} color={G.mustard} />
          <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>{isNew ? 'Nova Fatura' : `Fatura ${f.numero}`} <span style={{ fontSize: 12, color: 'rgba(255,255,255,.5)', fontWeight: 400 }}>· {sel.size} processo(s) · {fmtBRL(totalSel)}</span></h1>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}>Cancelar</button>
          <button data-atalho="salvar" onClick={salvar} disabled={saving} style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: saving ? .6 : 1 }}>{saving ? 'Salvando…' : 'Salvar Fatura'}</button>
        </div>
      </div>
      {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 32px', fontSize: 13, flex: 'none' }}>⚠ {err}</div>}

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '18px 24px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, maxWidth: 860 }}>
            <Sec t="Identificação" />
            <div><span style={lbl}>Número</span><input value={f.numero ?? ''} onChange={(e) => set('numero', e.target.value)} style={{ ...inp, fontFamily: mono }} placeholder="NN/AAAA" /></div>
            <div><span style={lbl}>Data</span><input type="date" value={f.data ?? ''} onChange={(e) => set('data', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Destinatário (importador)</span><select value={f.destinatario_id ?? ''} onChange={(e) => set('destinatario_id', e.target.value || null)} style={inp}><option value="">—</option>{clientes.map((c: any) => <option key={c.id} value={c.id}>{c.razao_social || c.nome}</option>)}</select></div>

            <Sec t="Consolidação (Processar)" />
            <div><span style={lbl}>Volumes total</span><input type="number" value={f.volumes_total ?? ''} onChange={(e) => set('volumes_total', e.target.value)} style={{ ...inp, fontFamily: mono }} /></div>
            <div><span style={lbl}>Quantidade total</span><NumMask value={f.quantidade_total} dec={3} onChange={(v) => set('quantidade_total', v)} /></div>
            <div><span style={lbl}>Peso bruto (Kg)</span><NumMask value={f.peso_bruto} dec={4} onChange={(v) => set('peso_bruto', v)} /></div>
            <div><span style={lbl}>Peso líquido (Kg)</span><NumMask value={f.peso_liquido} dec={4} onChange={(v) => set('peso_liquido', v)} /></div>
            <div style={{ gridColumn: 'span 2' }}><span style={lbl}>Valor total</span><NumMask value={f.valor_total} dec={2} onChange={(v) => set('valor_total', v)} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Marcas</span><input value={f.marcas ?? ''} onChange={(e) => set('marcas', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Espécies</span><input value={f.especies ?? ''} onChange={(e) => set('especies', e.target.value)} style={inp} /></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Prazo de pagamento (sai no fim da fatura)</span>
              <input list="cond-pgto" value={f.condicao_pagamento ?? ''} onChange={(e) => set('condicao_pagamento', e.target.value)} maxLength={60} placeholder="AL CONTADO  ou  30 DÍAS  ou  30/60/90 DÍAS" style={inp} />
              <datalist id="cond-pgto"><option value="AL CONTADO" /><option value="30 DÍAS" /><option value="60 DÍAS" /><option value="90 DÍAS" /></datalist></div>
            <div style={{ gridColumn: '1/-1' }}><span style={lbl}>Observações</span><textarea value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} rows={2} style={{ ...inp, resize: 'vertical' }} /></div>
          </div>
        </div>

        {/* Relação de notas (processos sem fatura) */}
        <div style={{ width: 440, flex: 'none', borderLeft: `1px solid ${G.border}`, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'rgba(0,0,0,.12)' }}>
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${G.border}` }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: G.text }}>Relação de notas · selecione os processos</div>
            <div style={{ fontSize: 11, color: G.muted }}>Processos ainda sem fatura gerada. Quem já tem nº anotado aparece marcado.</div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {procs.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 12.5 }}>Nenhum processo disponível.</div>}
            {procs.map((p) => {
              const ok = podeSel(p); const checked = sel.has(p.id);
              return (
                <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))`, cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : .45, background: checked ? G.accentSoft : 'transparent' }}>
                  <input type="checkbox" disabled={!ok} checked={checked} onChange={() => toggle(p.id)} />
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      {/* 14/08/2026: mostrava p.numero (o PROCESSO) como se fosse a nota. Depois
                          da reemissão os dois divergem e o operador não achava a NF-e autorizada
                          na lista. Quando divergem, o nº do processo aparece ao lado, discreto —
                          esconder um dos dois é o que gerou a confusão da primeira vez. */}
                      <div style={{ fontSize: 12, fontWeight: 600, color: G.text, fontFamily: mono }}>
                        {p.nfe_numero || p.numero}
                        {p.nfe_numero && Number(p.nfe_numero) !== Number(p.numero) && (
                          <span style={{ color: G.muted, fontWeight: 400, fontSize: 10.5 }}> (proc. {p.numero})</span>
                        )}
                        <span style={{ color: G.muted, fontWeight: 400 }}> · {p.data}</span>
                      </div>
                      <div style={{ fontSize: 10.5, color: G.muted, fontFamily: mono }}>
                        CRT {p.crt || '—'}
                        {/* Nº de fatura anotado à mão no processo (aba DUE/CRT) NÃO esconde mais
                            o processo daqui — ele só avisa. Esconder foi o que deixou a lista
                            vazia com 9 notas esperando fatura (06/08/2026). */}
                        {p.numero_fatura && (
                          <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 99, background: 'rgba(255,210,0,.16)', color: G.mustard, fontSize: 9.5, fontWeight: 700 }}>
                            nº anotado: {p.numero_fatura}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: G.text, whiteSpace: 'nowrap' }}>{fmtBRL(p.total_nota)}</div>
                  </div>
                </label>
              );
            })}
          </div>
          <div style={{ padding: '10px 16px', borderTop: `1px solid ${G.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button onClick={processar} disabled={sel.size === 0} style={{ ...btnSec, justifyContent: 'center', borderColor: G.accentEdge, color: G.accent, opacity: sel.size === 0 ? .5 : 1 }}><Ico d={I.sum} size={14} /> Processar (somatória)</button>
            <div style={{ fontSize: 12.5, color: G.text, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: G.muted }}>{sel.size} selecionado(s)</span><b style={{ color: G.accent }}>{fmtBRL(totalSel)}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
