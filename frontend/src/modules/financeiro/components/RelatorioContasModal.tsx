// Relatório de contas PAGAS / A PAGAR no período — o que vai para a contabilidade todo mês.
//
// Cópia fiel do relatório do sistema antigo (modelo conferido com o dono em 10/08/2026): uma linha
// por PARCELA, agrupada pela empresa (que aqui é o centro de custo: ÓPERA, CIMENTÃO), Nº do
// documento trazendo a parcela junto no formato `175698/04`, e rodapé com data/hora e página.
//
// A folha é desenhada uma vez e serve aos dois caminhos: Imprimir (o navegador compõe) e
// Exportar PDF (motor vetorial da casa). Ver a skill `documento-pdf-vetorial`.

import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { exportarPdf } from '@/shared/lib/dom-pdf';
import { ID } from './FinVisual';

// 01/12/2026 — identidade da DU-E na barra da janela; a FOLHA do relatório continua clara (impresso).
const G = {
  border: ID.border, text: ID.text, muted: ID.muted,
  input: ID.input, green: ID.ok, mustard: ID.aviso,
};
const preto = '#111';
const FOLHA = 780; // largura da folha em px; o exportador reescala para a A4

const brl = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hojeISO = () => new Date().toISOString().slice(0, 10);
const primeiroDiaMes = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10); };
const dBR = (s: string) => String(s || '').split('-').reverse().join('/');

const cel: React.CSSProperties = { border: `1px solid #999`, padding: '2px 4px', color: preto, fontSize: 8.5, verticalAlign: 'top' };
const th: React.CSSProperties = { ...cel, background: '#eef2f6', fontWeight: 700, fontSize: 8, textAlign: 'center' };

export function RelatorioContasModal({ onClose }: { onClose: () => void }) {
  const [modo, setModo] = useState<'pagas' | 'apagar'>('pagas');
  const [de, setDe] = useState(primeiroDiaMes());
  const [ate, setAte] = useState(hojeISO());
  const [dados, setDados] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  // Filtros que o formulário do legado tinha: Favorecido e Conta (aqui, centro de custo).
  const [fornecedores, setFornecedores] = useState<any[]>([]);
  const [centros, setCentros] = useState<any[]>([]);
  const [idFornecedor, setIdFornecedor] = useState('');
  const [idCentro, setIdCentro] = useState('');
  const folha = useRef<HTMLDivElement>(null);

  async function gerar() {
    setCarregando(true); setErro(''); setDados(null);
    try {
      const r = await api.get('/financeiro/contas-pagar/relatorio', { params: { de, ate, modo, idFornecedor: idFornecedor || undefined, idCentro: idCentro || undefined } });
      setDados(r.data.data);
    } catch (e: any) { setErro(e?.response?.data?.message || 'Não foi possível gerar o relatório.'); }
    finally { setCarregando(false); }
  }
  useEffect(() => {
    gerar();
    api.get('/financeiro/fornecedores').then((r) => setFornecedores(r.data.data || [])).catch(() => {});
    api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {});
    /* eslint-disable-next-line */
  }, []);

  function imprimir() {
    const html = folha.current?.outerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title>`
      + `<style>@page{size:A4 portrait;margin:8mm} body{margin:0;font-family:Arial,Helvetica,sans-serif}`
      + `table{border-collapse:collapse;width:100%} thead{display:table-header-group}</style></head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  const titulo = modo === 'pagas'
    ? `Contas pagas no período de ${dBR(de)} a ${dBR(ate)}`
    : `Contas a pagar no período de ${dBR(de)} a ${dBR(ate)}`;
  const impressoEm = new Date().toLocaleString('pt-BR');
  // pílula, no desenho de .id-btn
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 36, padding: '0 16px', border: 'none', borderRadius: 999, fontWeight: 600, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' };
  const fInp: React.CSSProperties = { padding: '7px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={modo} onChange={(e) => setModo(e.target.value as any)} style={fInp}>
            <option value="pagas">Contas pagas</option>
            <option value="apagar">Contas a pagar</option>
          </select>
          <span style={{ color: '#fff', fontSize: 12.5 }}>de</span>
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} style={fInp} />
          <span style={{ color: '#fff', fontSize: 12.5 }}>até</span>
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} style={fInp} />
          <select value={idCentro} onChange={(e) => setIdCentro(e.target.value)} style={fInp} title="Conta / centro de custo">
            <option value="">Todos os centros</option>
            {centros.map((c: any) => <option key={c.id} value={c.id}>{c.descricao}</option>)}
          </select>
          <select value={idFornecedor} onChange={(e) => setIdFornecedor(e.target.value)} style={{ ...fInp, maxWidth: 230 }} title="Favorecido">
            <option value="">Todos os favorecidos</option>
            {fornecedores.map((f: any) => <option key={f.id} value={f.id}>{f.nome} ({f.contas})</option>)}
          </select>
          <button onClick={gerar} disabled={carregando} style={{ ...btn, background: G.green, color: '#04231b' }}>{carregando ? 'Gerando…' : 'Gerar'}</button>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => folha.current && exportarPdf(folha.current, `contas-${modo}-${de}-a-${ate}.pdf`)} disabled={!dados}
            style={{ ...btn, background: '#fff', color: ID.tinta }}>Exportar PDF</button>
          <button onClick={imprimir} disabled={!dados} style={{ ...btn, background: 'transparent', border: '1px solid var(--id-contorno)', color: '#fff' }}>Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid rgba(255,255,255,.3)', color: '#fff', fontWeight: 400 }}>Fechar</button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#3a3f46', borderRadius: 8, padding: 18, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {erro && <div style={{ color: '#fff', padding: 30 }}>{erro}</div>}
        {carregando && <div style={{ color: '#fff', padding: 30 }}>Levantando as parcelas…</div>}
        {dados && !carregando && (
          <div ref={folha} style={{ background: '#fff', width: FOLHA, color: preto, fontFamily: 'Arial,Helvetica,sans-serif', padding: '18px 20px', boxShadow: '0 10px 40px -12px rgba(0,0,0,.7)' }}>
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 11, border: '1px solid #999', background: '#eef2f6', padding: '4px 0' }}>{titulo}</div>
            {(idFornecedor || idCentro) && (
              <div style={{ fontSize: 8, color: '#444', padding: '2px 4px' }}>
                Filtros: {[idCentro && centros.find((c: any) => String(c.id) === idCentro)?.descricao,
                          idFornecedor && fornecedores.find((f: any) => String(f.id) === idFornecedor)?.nome].filter(Boolean).join(' · ')}
              </div>
            )}

            {dados.grupos.length === 0 && (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 10, color: '#555' }}>
                Nenhuma parcela {modo === 'pagas' ? 'paga' : 'em aberto'} neste período.
              </div>
            )}

            {dados.grupos.map((gr: any) => (
              <div key={gr.grupo} style={{ marginTop: 8 }}>
                {/* Faixa da empresa — é por ela que a contabilidade separa */}
                <div style={{ fontWeight: 700, fontSize: 9.5, border: '1px solid #999', borderBottom: 'none', padding: '2px 5px' }}>{gr.grupo}</div>
                <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
                  <colgroup>
                    <col style={{ width: '11%' }} /><col style={{ width: '9%' }} /><col style={{ width: '35%' }} />
                    <col style={{ width: '11%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: '14%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th style={{ ...th, textAlign: 'left' }}>Nº Doc.</th>
                      <th style={{ ...th, textAlign: 'left' }}>Data</th>
                      <th style={{ ...th, textAlign: 'left' }}>Favorecido</th>
                      <th style={{ ...th, textAlign: 'right' }}>Valor</th>
                      <th style={th}>Vencimento</th>
                      <th style={th}>Data pago</th>
                      <th style={{ ...th, textAlign: 'right' }}>Valor pago</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gr.linhas.map((l: any, i: number) => (
                      <tr key={i}>
                        <td style={cel}>{[l.numero_documento || '—', String(l.numero_parcela).padStart(2, '0')].join('/')}</td>
                        <td style={cel}>{l.data_emissao || '—'}</td>
                        <td style={{ ...cel, overflowWrap: 'anywhere' }}>{l.favorecido}</td>
                        <td style={{ ...cel, textAlign: 'right' }}>{brl(l.valor)}</td>
                        <td style={{ ...cel, textAlign: 'center' }}>{l.vencimento}</td>
                        <td style={{ ...cel, textAlign: 'center' }}>{l.data_pago || '—'}</td>
                        <td style={{ ...cel, textAlign: 'right' }}>{Number(l.valor_pago) ? brl(l.valor_pago) : '—'}</td>
                      </tr>
                    ))}
                    {/* Rótulos e coluna do total copiados do relatório antigo: "Total do c. custo:"
                        somando a coluna VALOR — é onde o contador bate o olho primeiro. */}
                    <tr>
                      <td style={{ ...cel, fontWeight: 700 }} colSpan={3}>Total do c. custo:</td>
                      <td style={{ ...cel, textAlign: 'right', fontWeight: 700 }}>{brl(gr.total_valor)}</td>
                      <td style={cel} colSpan={2}></td>
                      <td style={{ ...cel, textAlign: 'right', fontWeight: 700 }}>{Number(gr.total_pago) ? brl(gr.total_pago) : ''}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}

            {dados.grupos.length > 1 && (
              <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 10 }}>
                <tbody>
                  <tr>
                    <td style={{ ...cel, fontWeight: 700, background: '#eef2f6' }}>TOTAL GERAL — {dados.total_geral.linhas} parcela(s)</td>
                    <td style={{ ...cel, textAlign: 'right', fontWeight: 700, background: '#eef2f6', width: 110 }}>{brl(dados.total_geral.valor)}</td>
                    <td style={{ ...cel, textAlign: 'right', fontWeight: 700, background: '#eef2f6', width: 110 }}>
                      {brl(modo === 'pagas' ? dados.total_geral.pago : dados.total_geral.saldo)}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 7.5, marginTop: 10, color: '#444' }}>
              <span>Impresso em {impressoEm}</span>
              <span>AduanExp · SoftHam Sistemas</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
