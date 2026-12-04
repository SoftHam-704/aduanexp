// Baixa em LOTE de contas a pagar.
//
// Nasceu de uma foto: uma fita de somadora com dezenas de valores, cada linha marcada à caneta,
// que o operador usava para depois lançar as baixas UMA A UMA na tela. Aqui ele filtra o período,
// marca o que pagou e quita tudo de uma vez, com uma data só.
//
// A lista mostra o SALDO de cada parcela (não o valor original) — é o que será baixado. Parcela
// já quitada não aparece: a consulta enxerga tanto o ledger de baixas quanto o pagamento vindo da
// migração do sistema antigo.

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import { ID, tintaDe, pilAcao } from './FinVisual';

// 01/12/2026 — identidade da DU-E: abre dentro do `.id-raiz` de Contas a Pagar, então os tokens resolvem.
const G = {
  hero: ID.petroleo, card: ID.card, border: ID.border, text: ID.text, muted: ID.muted,
  input: ID.input, panelSolid: ID.panelSolid,
  mustard: ID.aviso, green: ID.ok, red: ID.risco,
};
const brl = (v: any) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hojeISO = () => new Date().toISOString().slice(0, 10);
const primeiroDiaMes = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); };

const fInp: React.CSSProperties = { padding: '7px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' };
const btn: React.CSSProperties = { ...pilAcao, border: 'none' };
const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'left', color: G.muted, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '.05em', borderBottom: `1px solid ${G.border}`, position: 'sticky', top: 0, background: 'var(--ae-head-solid, #062238)', zIndex: 1 };
const td: React.CSSProperties = { padding: '7px 10px', color: G.text, fontSize: 12.5, borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))` };

export function BaixaLoteModal({ onClose, onFeito }: { onClose: () => void; onFeito: () => void }) {
  const [de, setDe] = useState(primeiroDiaMes());
  const [ate, setAte] = useState(hojeISO());
  const [idFornecedor, setIdFornecedor] = useState('');
  const [idCentro, setIdCentro] = useState('');
  const [fornecedores, setFornecedores] = useState<any[]>([]);
  const [centros, setCentros] = useState<any[]>([]);
  const [caixas, setCaixas] = useState<any[]>([]);
  const [linhas, setLinhas] = useState<any[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [dataPg, setDataPg] = useState(hojeISO());
  const [idCaixa, setIdCaixa] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState(''); const [erro, setErro] = useState('');

  async function buscar() {
    setCarregando(true); setErro(''); setMsg(''); setSel(new Set());
    try {
      const r = await api.get('/financeiro/contas-pagar/abertas', {
        params: { de, ate, idFornecedor: idFornecedor || undefined, idCentro: idCentro || undefined },
      });
      setLinhas(r.data.data || []);
    } catch (e: any) { setErro(e?.response?.data?.message || 'Não foi possível listar as parcelas.'); }
    finally { setCarregando(false); }
  }
  useEffect(() => {
    buscar();
    api.get('/financeiro/fornecedores').then((r) => setFornecedores(r.data.data || [])).catch(() => {});
    api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {});
    api.get('/livro-caixa/contas').then((r) => setCaixas(r.data.data || [])).catch(() => {});
    /* eslint-disable-next-line */
  }, []);

  const alternar = (id: number) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todosMarcados = linhas.length > 0 && sel.size === linhas.length;
  const marcarTodos = () => setSel(todosMarcados ? new Set() : new Set(linhas.map((l) => l.id_parcela)));

  const totalSel = useMemo(
    () => linhas.filter((l) => sel.has(l.id_parcela)).reduce((s, l) => s + Number(l.saldo), 0),
    [linhas, sel]);
  const totalListado = useMemo(() => linhas.reduce((s, l) => s + Number(l.saldo), 0), [linhas]);

  // 04/12/2026: contas com o mesmo doc, valor e vencimento aparecem as DUAS nesta lista (Colorado:
  // 94 pares). Marcadas juntas, a mesma dívida é baixada duas vezes — isso o operador precisa ver.
  const marcadas = useMemo(() => linhas.filter((l) => sel.has(l.id_parcela)), [linhas, sel]);
  const contasMarcadas = useMemo(() => new Set(marcadas.map((l) => Number(l.id_conta_pagar))), [marcadas]);
  const paresMarcados = useMemo(() => marcadas.filter((l) =>
    Array.isArray(l.gemeas) && l.gemeas.some((g: number) => contasMarcadas.has(Number(g)))), [marcadas, contasMarcadas]);

  async function confirmar() {
    if (!sel.size) { setErro('Marque as parcelas que deseja baixar.'); return; }
    const aviso = paresMarcados.length
      ? `\n\nATENÇÃO: ${paresMarcados.length} das parcelas marcadas são de contas DUPLICADAS entre si (mesmo documento, valor e vencimento: ${[...new Set(paresMarcados.map((l) => l.numero_documento || '—'))].slice(0, 8).join(', ')}). Baixar as duas paga a mesma dívida duas vezes.`
      : '';
    if (!confirm(`Baixar ${sel.size} parcela(s), somando ${brl(totalSel)}, com data ${dataPg.split('-').reverse().join('/')}?${aviso}`)) return;
    setSalvando(true); setErro(''); setMsg('');
    try {
      const r = await api.post('/financeiro/contas-pagar/baixa-lote', {
        parcelas: [...sel], data_pagamento: dataPg, id_conta_caixa: idCaixa || null,
      });
      setMsg(r.data.message || 'Baixas registradas.');
      await buscar();
      onFeito();
    } catch (e: any) { setErro(e?.response?.data?.message || 'Erro ao registrar as baixas.'); }
    finally { setSalvando(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 14 }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        <div style={{ background: G.hero, padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#fff' }}>Baixa em lote</h2>
            <p style={{ margin: 0, fontSize: 11.5, color: 'rgba(255,255,255,.55)' }}>Marque as parcelas pagas e quite todas de uma vez</p>
          </div>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid rgba(255,255,255,.3)', color: '#fff', fontWeight: 400 }}>Fechar</button>
        </div>

        <div style={{ padding: '12px 20px', borderBottom: `1px solid ${G.border}`, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: G.muted }}>Vencimento de</span>
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={fInp} />
          <span style={{ fontSize: 12, color: G.muted }}>até</span>
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={fInp} />
          <select value={idCentro} onChange={(e) => setIdCentro(e.target.value)} style={fInp}>
            <option value="">Todos os centros</option>
            {centros.map((c: any) => <option key={c.id} value={c.id}>{c.descricao}</option>)}
          </select>
          <select value={idFornecedor} onChange={(e) => setIdFornecedor(e.target.value)} style={{ ...fInp, maxWidth: 230 }}>
            <option value="">Todos os favorecidos</option>
            {fornecedores.map((f: any) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <button onClick={buscar} disabled={carregando} style={{ ...btn, background: '#fff', color: ID.tinta }}>{carregando ? 'Buscando…' : 'Buscar'}</button>
        </div>

        {erro && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 20px', fontSize: 13 }}>⚠ {erro}</div>}
        {msg && <div style={{ background: tintaDe(G.green, 14), color: G.green, padding: '8px 20px', fontSize: 13 }}>✓ {msg}</div>}

        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {!carregando && linhas.length === 0 && (
            <div style={{ padding: 40, textAlign: 'center', color: G.muted, fontSize: 13 }}>
              Nenhuma parcela em aberto com vencimento neste período.
            </div>
          )}
          {linhas.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ ...th, width: 44, textAlign: 'center' }}>
                    <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} title="Marcar todas" />
                  </th>
                  <th style={th}>Vencimento</th>
                  <th style={th}>Documento</th>
                  <th style={th}>Favorecido</th>
                  <th style={th}>Centro</th>
                  <th style={{ ...th, textAlign: 'right' }}>Valor</th>
                  <th style={{ ...th, textAlign: 'right' }}>Saldo a pagar</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const marcada = sel.has(l.id_parcela);
                  const parcial = Number(l.pago) > 0;
                  return (
                    <tr key={l.id_parcela} onClick={() => alternar(l.id_parcela)}
                      style={{ cursor: 'pointer', background: marcada ? tintaDe(G.green, 10) : 'transparent' }}>
                      <td style={{ ...td, textAlign: 'center' }}>
                        <input type="checkbox" checked={marcada} onChange={() => alternar(l.id_parcela)} onClick={(e) => e.stopPropagation()} />
                      </td>
                      <td style={td}>{l.vencimento}</td>
                      <td style={{ ...td, fontFamily: "'IBM Plex Mono',monospace", fontSize: 11.5 }}>
                        {[l.numero_documento || '—', String(l.numero_parcela).padStart(2, '0')].join('/')}
                        {Array.isArray(l.gemeas) && l.gemeas.length > 0 && (
                          <span className="id-situ id-situ--risco" style={{ marginLeft: 6, fontSize: 10, fontFamily: 'inherit' }}
                            title={`Possível duplicada: a conta nº ${l.gemeas.join(', nº ')} tem o mesmo documento, valor e vencimento. Baixe só a conta certa.`}>
                            duplicada?
                          </span>
                        )}
                      </td>
                      <td style={td}>{l.favorecido}</td>
                      <td style={{ ...td, color: G.muted }}>{l.centro}</td>
                      <td style={{ ...td, textAlign: 'right', color: G.muted }}>{brl(l.valor)}</td>
                      <td style={{ ...td, textAlign: 'right', fontWeight: 700 }}>
                        {brl(l.saldo)}
                        {/* Parcela paga pela metade: o lote quita só o que falta, e o operador precisa ver isso */}
                        {parcial && <div style={{ fontSize: 10, color: G.mustard, fontWeight: 400 }}>parcial · pago {brl(l.pago)}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${G.border}`, padding: '12px 20px', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ fontSize: 12.5, color: G.muted }}>
            {linhas.length} listada(s) · {brl(totalListado)}
          </div>
          <div style={{ fontSize: 13, color: G.text }}>
            <b style={{ color: G.green }}>{sel.size} marcada(s)</b> · <b>{brl(totalSel)}</b>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: G.muted }}>Data do pagamento</span>
            <input type="date" value={dataPg} onChange={(e) => setDataPg(e.target.value)} style={fInp} />
            {/* Caixa continua opcional: exportadora não trabalha com caixa de loja. */}
            <select value={idCaixa} onChange={(e) => setIdCaixa(e.target.value)} style={fInp} title="Opcional">
              <option value="">— não lançar no caixa —</option>
              {caixas.map((c: any) => <option key={c.id} value={c.id}>{c.conta_nome}</option>)}
            </select>
            <button onClick={confirmar} disabled={salvando || !sel.size}
              style={{ ...btn, background: G.green, color: '#04231b', opacity: salvando || !sel.size ? .5 : 1 }}>
              {salvando ? 'Baixando…' : `Baixar ${sel.size || ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
