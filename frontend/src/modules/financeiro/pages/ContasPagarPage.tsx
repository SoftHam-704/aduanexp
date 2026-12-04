import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { RelatorioContasModal } from '../components/RelatorioContasModal';
import { BaixaLoteModal } from '../components/BaixaLoteModal';
import { FinHero, FinKpis, ID, tintaDe, pilAcao, pilSec } from '../components/FinVisual';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 01/12/2026 — identidade da DU-E (`.id-raiz`): tokens no lugar das cores fixas; mostarda sai.
const G = {
  card: ID.card, border: ID.border, text: ID.text, muted: ID.muted,
  input: ID.input, panelSolid: ID.panelSolid,
  mustard: ID.aviso, green: ID.ok, red: ID.risco, navy: ID.petroleo,
};
// stroke via style: atributo SVG não resolve var(--id-*)
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ stroke: color }} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  eye: '<path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z"/><circle cx="12" cy="12" r="3"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  arrowUp: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/><path d="m8 12 4-4 4 4"/><path d="M12 16V8"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  lapis: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>',
  folha: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
  cifrao: '<path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
};
const fmtBRL = (v: any) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');

interface Conta { id: number; descricao: string; numero_documento: string | null; valor_total: number; valor_pago: number; data_emissao: string | null; data_vencimento: string; status: string; saldo: number; fornecedor_nome: string | null; plano_contas_descricao: string | null; centro_custo_descricao: string | null; gemeas?: number[] | null }
interface Opt { id: number; codigo?: string; descricao: string; tipo?: string }

const inp: React.CSSProperties = { display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', border: `1px solid ${ID.inputBorda}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none', boxSizing: 'border-box' };
const lbl: React.CSSProperties = { fontSize: 12, color: G.muted, fontWeight: 500 };
// pílulas (desenho de .id-btn); altura livre porque várias linhas da tabela encolhem o padding
const btnSec: React.CSSProperties = { ...pilSec, height: 'auto', padding: '8px 16px' };
const btnPri: React.CSSProperties = { ...pilAcao, height: 'auto', padding: '8px 16px' };

/** O mesmo formulário cria e EDITA. `conta` preenchido = edição. */
function ContaModal({ planos, centros, conta, onClose, onSaved }: { planos: Opt[]; centros: Opt[]; conta?: any; onClose: () => void; onSaved: () => void }) {
  const editando = !!conta?.id;
  // Conta com pagamento lançado só aceita correção dos campos descritivos — valor, vencimento e
  // parcelamento ficam travados aqui e no servidor. Mexer neles depois da baixa faria o extrato
  // do caixa mentir; para isso existe o estorno.
  // 04/12/2026: `tem_movimento` vem do servidor (cabeçalho, parcelas E extrato de baixas, inclusive
  // estornadas). Só `valor_pago` deixava passar baixa sem caixa/estornada e as parcelas eram refeitas.
  const temPagamento = editando && (Number(conta.valor_pago || 0) > 0 || !!conta.tem_movimento);
  // 26/11/2026: na EDIÇÃO o parcelamento começa com o que a conta TEM (antes começava sempre "1 parcela, 30 dias"
  // e salvar uma simples correção de descrição juntava 5 parcelas de 14 dias numa só).
  const parcAtuais: any[] = Array.isArray(conta?.parcelas) ? [...conta.parcelas].sort((x: any, y: any) => x.numero_parcela - y.numero_parcela) : [];
  const intervaloAtual = parcAtuais.length > 1
    ? Math.max(1, Math.round((Date.parse(String(parcAtuais[1].data_vencimento).slice(0, 10)) - Date.parse(String(parcAtuais[0].data_vencimento).slice(0, 10))) / 86_400_000))
    : 30;
  const [form, setForm] = useState({
    descricao: conta?.descricao ?? '', valor_total: conta?.valor_total != null ? String(conta.valor_total) : '',
    numero_documento: conta?.numero_documento ?? '', data_emissao: (conta?.data_emissao || '').slice(0, 10),
    data_vencimento: (conta?.data_vencimento || '').slice(0, 10),
    id_plano_contas: conta?.id_plano_contas ? String(conta.id_plano_contas) : '',
    id_centro_custo: conta?.id_centro_custo ? String(conta.id_centro_custo) : '',
    numero_parcelas: String(parcAtuais.length || 1), intervalo_dias: String(intervaloAtual), observacoes: conta?.observacoes ?? '',
  });
  const [saving, setSaving] = useState(false); const [error, setError] = useState('');
  const set = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.descricao || !form.valor_total || !form.data_vencimento) { setError('Descrição, valor e vencimento são obrigatórios.'); return; }
    setSaving(true); setError('');
    try {
      const corpo: any = {
        ...form, valor_total: Number(form.valor_total),
        id_plano_contas: form.id_plano_contas || null, id_centro_custo: form.id_centro_custo || null,
        numero_parcelas: parseInt(form.numero_parcelas) || 1, intervalo_dias: parseInt(form.intervalo_dias) || 30,
      };
      // Numa conta já paga, nem manda os campos travados — evita 409 por campo que a tela nem exibe.
      if (temPagamento) { delete corpo.valor_total; delete corpo.data_vencimento; delete corpo.numero_parcelas; }
      if (editando) await api.put(`/financeiro/contas-pagar/${conta.id}`, corpo);
      else await api.post('/financeiro/contas-pagar', corpo);
      onSaved();
    } catch (err: any) {
      // 22/10/2026: conta já lançada (ex.: importada do XML em Compras). Mostra qual é e só cria
      // outra se o operador confirmar — antes a mesma dívida entrava duas vezes sem aviso.
      if (err?.response?.status === 409 && err.response.data?.error === 'CONTA_DUPLICADA') {
        if (confirm(`${err.response.data.message}\n\nÉ outra conta mesmo e quer lançar assim?`)) {
          try {
            await api.post('/financeiro/contas-pagar', { ...form, valor_total: Number(form.valor_total),
              id_plano_contas: form.id_plano_contas || null, id_centro_custo: form.id_centro_custo || null,
              numero_parcelas: parseInt(form.numero_parcelas) || 1, intervalo_dias: parseInt(form.intervalo_dias) || 30,
              forcar_duplicada: true });
            onSaved(); return;
          } catch (e2: any) { setError(e2?.response?.data?.message ?? 'Erro ao salvar'); return; }
        }
        setError(err.response.data.message);
      } else setError(err?.response?.data?.message ?? 'Erro ao salvar');
    }
    finally { setSaving(false); }
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 26, width: 560, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{editando ? 'Editar Conta a Pagar' : 'Nova Conta a Pagar'}</h3>
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
          {error && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
          {temPagamento && (
            <div style={{ background: tintaDe(G.mustard, 12), color: G.mustard, padding: '8px 12px', borderRadius: 8, fontSize: 12.5 }}>
              Esta conta já tem pagamento lançado: valor, vencimento e parcelamento estão travados.
              Para alterá-los, estorne a baixa primeiro.
            </div>
          )}
          <label style={lbl}>Descrição *<input value={form.descricao} onChange={(e) => set('descricao', e.target.value)} style={inp} required /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <label style={lbl}>Valor total (R$) *<input type="number" step="0.01" value={form.valor_total} onChange={(e) => set('valor_total', e.target.value)} style={{ ...inp, opacity: temPagamento ? .55 : 1 }} disabled={temPagamento} required /></label>
            <label style={lbl}>Emissão<input type="date" value={form.data_emissao} onChange={(e) => set('data_emissao', e.target.value)} style={inp} /></label>
            <label style={lbl}>1º Vencimento *<input type="date" value={form.data_vencimento} onChange={(e) => set('data_vencimento', e.target.value)} style={{ ...inp, opacity: temPagamento ? .55 : 1 }} disabled={temPagamento} required /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={lbl}>Documento<input value={form.numero_documento} onChange={(e) => set('numero_documento', e.target.value)} style={inp} placeholder="NF / boleto" /></label>
            <label style={lbl}>Centro de custo
              <select value={form.id_centro_custo} onChange={(e) => set('id_centro_custo', e.target.value)} style={inp}>
                <option value="">—</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.descricao}</option>)}
              </select>
            </label>
          </div>
          <label style={lbl}>Plano de contas
            <select value={form.id_plano_contas} onChange={(e) => set('id_plano_contas', e.target.value)} style={inp}>
              <option value="">—</option>{planos.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.descricao}</option>)}
            </select>
          </label>
          {!temPagamento && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={lbl}>Nº de parcelas<input type="number" min="1" value={form.numero_parcelas} onChange={(e) => set('numero_parcelas', e.target.value)} style={inp} /></label>
              <label style={lbl}>Intervalo (dias)<input type="number" min="1" value={form.intervalo_dias} onChange={(e) => set('intervalo_dias', e.target.value)} style={inp} /></label>
            </div>
          )}
          {editando && !temPagamento && (
            <div style={{ fontSize: 11.5, color: G.muted }}>
              Salvar refaz as parcelas a partir do valor, do vencimento e do parcelamento acima.
            </div>
          )}
          <label style={lbl}>Observações<textarea value={form.observacoes} onChange={(e) => set('observacoes', e.target.value)} rows={2} style={{ ...inp, resize: 'vertical' }} /></label>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button data-atalho="fechar" type="button" onClick={onClose} style={btnSec}>Cancelar</button>
            <button data-atalho="salvar" type="submit" disabled={saving} style={{ ...btnPri, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VerModal({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<any>(null);
  const [caixas, setCaixas] = useState<any[]>([]);
  const [extrato, setExtrato] = useState<any[]>([]);
  const [pg, setPg] = useState<any | null>(null); // parcela em pagamento
  const [pf, setPf] = useState({ id_conta_caixa: '', data_pagamento: new Date().toISOString().slice(0, 10), valor_pago: '', juros: '0', desconto: '0', observacoes: '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);

  function reload() {
    api.get(`/financeiro/contas-pagar/${id}`).then((r) => setData(r.data.data)).catch(() => {});
    api.get(`/financeiro/contas-pagar/${id}/extrato`).then((r) => setExtrato(r.data.data || [])).catch(() => {});
  }
  useEffect(() => { reload(); api.get('/livro-caixa/contas').then((r) => setCaixas(r.data.data || [])).catch(() => {}); /* eslint-disable-next-line */ }, [id]);

  function abrirPg(p: any) { setErr(''); setPg(p); setPf({ id_conta_caixa: '', data_pagamento: new Date().toISOString().slice(0, 10), valor_pago: String(Number(p.valor) - Number(p.valor_pago || 0)), juros: '0', desconto: '0', observacoes: '' }); }
  async function pagar(e: React.FormEvent) {
    e.preventDefault();
    setSv(true); setErr('');
    try {
      await api.post(`/financeiro/contas-pagar/${id}/baixa`, { id_parcela: pg.id, id_conta_caixa: Number(pf.id_conta_caixa), data_pagamento: pf.data_pagamento, valor_pago: Number(pf.valor_pago), juros: Number(pf.juros), desconto: Number(pf.desconto), observacoes: pf.observacoes });
      setPg(null); reload(); onChanged();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Erro ao pagar.'); } finally { setSv(false); }
  }
  async function estornar(idBaixa: number) {
    if (!confirm('Estornar este pagamento?')) return;
    try { await api.post(`/financeiro/contas-pagar/baixa/${idBaixa}/estornar`, {}); reload(); onChanged(); }
    catch (e: any) { alert(e?.response?.data?.message || 'Erro ao estornar.'); }
  }

  const th: React.CSSProperties = { padding: '8px 12px', textAlign: 'left', color: G.muted, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '.05em', borderBottom: `1px solid ${G.border}` };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 26, width: 680, maxWidth: '100%', margin: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: G.text }}>{data?.descricao || 'Conta'}</h3>
          <button data-atalho="fechar" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted }}><Ico d={I.x} size={18} /></button>
        </div>
        {!data ? <div style={{ color: G.muted, padding: 20 }}>Carregando…</div> : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, fontSize: 12.5, marginBottom: 16 }}>
              <div><div style={lbl}>Valor total</div><div style={{ color: G.text, fontWeight: 700 }}>{fmtBRL(data.valor_total)}</div></div>
              <div><div style={lbl}>Pago</div><div style={{ color: G.green, fontWeight: 700 }}>{fmtBRL(data.valor_pago)}</div></div>
              <div><div style={lbl}>Saldo</div><div style={{ color: G.red, fontWeight: 700 }}>{data.status === 'CANCELADO' ? '—' : fmtBRL(Number(data.valor_total) - Number(data.valor_pago || 0))}</div></div>
            </div>
            {/* 04/12/2026: a "baixa que voltou" era o pagamento lançado numa conta e a gêmea aberta. */}
            {data.status === 'CANCELADO' && (
              <div style={{ background: tintaDe(G.muted, 14), color: G.text, padding: '8px 12px', borderRadius: 8, fontSize: 12.5, marginBottom: 12 }}>
                Conta CANCELADA — não recebe pagamento. O extrato abaixo fica como histórico.
              </div>
            )}
            {data.status !== 'CANCELADO' && Array.isArray(data.gemeas) && data.gemeas.length > 0 && (
              <div style={{ background: tintaDe(G.mustard, 16), color: G.text, padding: '8px 12px', borderRadius: 8, fontSize: 12.5, marginBottom: 12 }}>
                <b style={{ color: G.mustard }}>Possível duplicada:</b> a conta nº {data.gemeas.join(', nº ')} tem o mesmo documento, valor e vencimento.
                Confira em qual das duas o pagamento deve ser lançado — pagar nas duas conta a mesma dívida duas vezes.
              </div>
            )}
            <div style={{ fontSize: 12, color: G.muted, marginBottom: 6 }}>Parcelas</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr>{['#', 'Vencimento', 'Valor', 'Pago', 'Status', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {(data.parcelas || []).map((p: any) => (
                  <tr key={p.id} style={{ borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))` }}>
                    <td style={{ padding: '8px 12px', color: G.muted }}>{p.numero_parcela}</td>
                    <td style={{ padding: '8px 12px', color: G.text }}>{dBR(p.data_vencimento)}</td>
                    <td style={{ padding: '8px 12px', color: G.text }}>{fmtBRL(p.valor)}</td>
                    <td style={{ padding: '8px 12px', color: G.muted }}>{fmtBRL(p.valor_pago)}</td>
                    <td style={{ padding: '8px 12px' }}><span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 5, background: p.status === 'PAGO' ? tintaDe(G.green, 16) : tintaDe(G.mustard, 16), color: p.status === 'PAGO' ? G.green : G.mustard }}>{p.status}</span></td>
                    <td style={{ padding: '8px 12px', textAlign: 'right' }}>{p.status !== 'PAGO' && p.status !== 'CANCELADO' && data.status !== 'CANCELADO' && <button onClick={() => abrirPg(p)} style={{ ...btnPri, padding: '4px 12px', fontSize: 11, background: G.green, color: '#04231b' }}>Pagar</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* form de baixa */}
            {pg && (
              <form onSubmit={pagar} style={{ marginTop: 14, padding: 16, border: `1px solid ${G.green}`, borderRadius: 10, background: tintaDe(G.green, 6) }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: G.text, marginBottom: 10 }}>Pagar parcela #{pg.numero_parcela} · venc. {dBR(pg.data_vencimento)}</div>
                {err && <div style={{ background: tintaDe(G.red, 14), color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{err}</div>}
                {/* Conta de caixa é OPCIONAL: exportadora não é comércio, não trabalha com caixa
                    (ofício do dono, 10/08/2026). Exigi-la travava a baixa — nenhum tenant tinha
                    conta cadastrada, e era essa a razão real do "não sabemos como baixar".
                    Informada, o pagamento também entra no Livro Caixa; em branco, apenas quita a
                    duplicata. */}
                {caixas.length === 0 && (
                  <div style={{ color: G.muted, fontSize: 11.5, marginBottom: 10 }}>
                    Sem conta de caixa cadastrada — a baixa quita a duplicata normalmente. Se um dia
                    quiser controlar entradas e saídas, cadastre em Financeiro › Livro Caixa.
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
                  <label style={lbl}>Conta de caixa (opcional)<select value={pf.id_conta_caixa} onChange={(e) => setPf({ ...pf, id_conta_caixa: e.target.value })} style={inp}><option value="">— não lançar no caixa —</option>{caixas.map((c) => <option key={c.id} value={c.id}>{c.conta_nome} ({fmtBRL(c.saldo_atual)})</option>)}</select></label>
                  <label style={lbl}>Data *<input type="date" value={pf.data_pagamento} onChange={(e) => setPf({ ...pf, data_pagamento: e.target.value })} style={inp} required /></label>
                  <label style={lbl}>Valor *<input type="number" step="0.01" value={pf.valor_pago} onChange={(e) => setPf({ ...pf, valor_pago: e.target.value })} style={inp} required /></label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr', gap: 10, marginTop: 10 }}>
                  <label style={lbl}>Juros<input type="number" step="0.01" value={pf.juros} onChange={(e) => setPf({ ...pf, juros: e.target.value })} style={inp} /></label>
                  <label style={lbl}>Desconto<input type="number" step="0.01" value={pf.desconto} onChange={(e) => setPf({ ...pf, desconto: e.target.value })} style={inp} /></label>
                  <label style={lbl}>Observações<input value={pf.observacoes} onChange={(e) => setPf({ ...pf, observacoes: e.target.value })} style={inp} /></label>
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
                  <button data-atalho="fechar" type="button" onClick={() => setPg(null)} style={btnSec}>Cancelar</button>
                  <button type="submit" disabled={sv} style={{ ...btnPri, background: G.green, color: '#04231b' }}>{sv ? 'Pagando…' : 'Confirmar pagamento'}</button>
                </div>
              </form>
            )}

            {/* extrato de baixas */}
            {extrato.length > 0 && (
              <>
                <div style={{ fontSize: 12, color: G.muted, margin: '18px 0 6px' }}>Pagamentos (extrato)</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead><tr>{['Data', 'Parc.', 'Tipo', 'Valor', 'Caixa', ''].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {extrato.map((b: any) => (
                      <tr key={b.id} style={{ borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))`, opacity: b.tipo === 'ESTORNO' ? 0.7 : 1 }}>
                        <td style={{ padding: '7px 12px', color: G.text }}>{dBR(b.data)}</td>
                        <td style={{ padding: '7px 12px', color: G.muted }}>#{b.numero_parcela}</td>
                        <td style={{ padding: '7px 12px', color: b.tipo === 'BAIXA' ? G.green : G.red }}>{b.tipo}</td>
                        <td style={{ padding: '7px 12px', color: G.text }}>{fmtBRL(b.valor_pago)}</td>
                        <td style={{ padding: '7px 12px', color: G.muted }}>{b.caixa_nome || '—'}</td>
                        <td style={{ padding: '7px 12px', textAlign: 'right' }}>{b.tipo === 'BAIXA' && !b.estornada && <button onClick={() => estornar(b.id)} style={{ ...btnSec, padding: '3px 10px', fontSize: 11, color: G.red, borderColor: 'rgba(242,96,107,.4)' }}>Estornar</button>}{b.estornada && <span style={{ fontSize: 10.5, color: G.muted }}>estornada</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function ContasPagarPage() {
  const [rows, setRows] = useState<Conta[]>([]);
  const [loading, setLoading] = useState(true);
  const [planos, setPlanos] = useState<Opt[]>([]);
  const [centros, setCentros] = useState<Opt[]>([]);
  const [novo, setNovo] = useState(false);
  const [relatorio, setRelatorio] = useState(false);
  const [lote, setLote] = useState(false);
  const [editar, setEditar] = useState<any | null>(null);
  const [ver, setVer] = useState<number | null>(null);
  const [fStatus, setFStatus] = useState('');
  const [di, setDi] = useState(''); const [df, setDf] = useState('');
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');

  // A busca espera o operador parar de digitar — sem isso é uma requisição por tecla.
  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca), 350);
    return () => clearTimeout(t);
  }, [busca]);

  function load(silencioso?: unknown) {
    if (silencioso !== true) setLoading(true);
    const params: any = {};
    if (fStatus) params.status = fStatus;
    if (di) params.dataInicio = di;
    if (df) params.dataFim = df;
    if (buscaAplicada.trim()) params.busca = buscaAplicada.trim();
    api.get('/financeiro/contas-pagar', { params }).then((r) => r.data.success && setRows(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [fStatus, di, df, buscaAplicada]);

  /** Abre a conta para edição — busca o registro completo, que a listagem não traz inteiro. */
  async function abrirEdicao(id: number) {
    try {
      const c = await api.get(`/financeiro/contas-pagar/${id}`).then((r) => r.data.data);
      setEditar(c);
    } catch { alert('Não foi possível abrir a conta para edição.'); }
  }
  function loadRefs() {
    api.get('/financeiro/plano-contas').then((r) => setPlanos((r.data.data || []).filter((p: Opt) => p.tipo === 'D'))).catch(() => {});
    api.get('/financeiro/centro-custo').then((r) => setCentros(r.data.data || [])).catch(() => {});
  }
  useEffect(() => { loadRefs(); }, []);
  useRecarregarAoVoltar(() => { load(true); loadRefs(); });

  // 22/10/2026: a coluna de ações tinha 96px e, depois que entrou o botão "Baixar", a lixeira
  // ficou cortada — o financeiro achou que não existia exclusão. Largura corrigida no grid.
  // 04/12/2026: conta com valor pago NÃO se exclui mais (o servidor recusa) — excluir a conta paga
  // de um par duplicado deixou 51 baixas órfãs na Colorado e a gêmea "voltou a ficar aberta".
  // O caminho é estornar no Extrato e lançar na conta certa. Conta só com pagamento estornado é
  // CANCELADA pelo servidor em vez de apagada.
  async function excluir(id: number) {
    const c = rows.find((r: any) => r.id === id);
    const pago = Number(c?.valor_pago || 0);
    if (pago > 0) {
      alert(`Esta conta tem ${fmtBRL(pago)} PAGO e não pode ser excluída — o registro do pagamento se perderia.\n\n`
        + 'Se o pagamento foi lançado na conta errada (ex.: a duplicada), abra o Extrato, estorne a baixa, lance o pagamento na conta certa e então exclua esta.');
      return;
    }
    if (!confirm('Excluir esta conta?')) return;
    try {
      const r = await api.delete(`/financeiro/contas-pagar/${id}`);
      if (r.data?.cancelada) alert(r.data.message);
      load();
    } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao excluir.'); }
  }

  // ── Exclusão em lote (22/10/2026) — auditoria das contas lançadas em duplicidade ─────────────
  // Conta com pagamento não é selecionável: excluir apagaria a baixa e o caixa junto, então essas
  // só saem individualmente (o servidor também recusa, defesa em profundidade).
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [excluindo, setExcluindo] = useState(false);
  const selecionavel = (c: any) => !(Number(c.valor_pago || 0) > 0);
  function alternar(id: number) { setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }
  function selecionarListadas() { setSel(new Set(rows.filter(selecionavel).map((c: any) => c.id))); }
  async function excluirLote() {
    const ids = [...sel];
    if (!ids.length) return;
    if (!confirm(`Excluir ${ids.length} conta(s) selecionada(s)?\n\nContas com pagamento não são excluídas aqui. Se a conta veio da importação do XML, a nota é religada à conta equivalente antes.\n\nNão dá para desfazer.`)) return;
    setExcluindo(true);
    try {
      const r = await api.post('/financeiro/contas-pagar/excluir-lote', { ids });
      const { excluidas, recusadas } = r.data.data;
      setSel(new Set());
      load();
      if (recusadas.length) alert(`${excluidas.length} excluída(s).\n\n${recusadas.length} NÃO excluída(s):\n` + recusadas.slice(0, 15).map((x: any) => `• ${x.descricao} — ${x.motivo}`).join('\n') + (recusadas.length > 15 ? `\n… e mais ${recusadas.length - 15}` : ''));
    } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao excluir em lote.'); }
    finally { setExcluindo(false); }
  }
  // a seleção não sobrevive a uma nova listagem (filtro/busca): evita excluir conta que saiu da tela
  useEffect(() => { setSel(new Set()); }, [fStatus, di, df, buscaAplicada]);

  const totalAberto = rows.reduce((s, r) => s + Number(r.saldo || 0), 0);
  const hoje = new Date().toISOString().slice(0, 10);
  const vencido = rows.filter((r) => r.status !== 'PAGO' && r.status !== 'CANCELADO' && r.data_vencimento < hoje).reduce((s, r) => s + Number(r.saldo || 0), 0);
  const fInp: React.CSSProperties = { padding: '8px 11px', border: `1px solid ${ID.inputBorda}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' };

  return (
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <FinHero img="contas-pagar.webp" sobretitulo="Financeiro · Pagamentos" titulo="Contas a Pagar" sub="Duplicatas e vencimentos"
        desc="Lançamentos, parcelas e baixas — o que se deve às indústrias e quando vence."
        acoes={<>
          <button onClick={() => setLote(true)} title="Marcar várias parcelas e quitar todas de uma vez" className="id-btn id-btn--marca"><Ico d={I.cifrao} size={15} /> Baixa em lote</button>
          {/* O relatório do mês para a contabilidade — o antigo tinha, o novo não tinha. */}
          <button onClick={() => setRelatorio(true)} title="Relatório de contas pagas ou a pagar no período" className="id-btn id-btn--sec"><Ico d={I.folha} size={15} /> Relatório</button>
          <button data-atalho="novo" onClick={() => setNovo(true)} className="id-btn id-btn--acao"><Ico d={I.plus} size={15} /> Nova Conta</button>
        </>}>
        {/* Status em pílulas, como os filtros da DU-E (mesmo estado `fStatus` do combo de antes) */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Filtrar por status">
          {([['', 'Todas', ''], ['ABERTO', 'Em aberto', 'var(--id-aviso)'], ['PAGO', 'Pagas', 'var(--id-ok)']] as const).map(([k, t, cor]) => (
            <button key={k || 'todas'} className="id-pil" aria-pressed={fStatus === k} onClick={() => setFStatus(k)}>
              {cor && <span className="id-ponto" style={{ color: cor }} />}{t}
            </button>
          ))}
        </div>
      </FinHero>

      <div style={{ padding: '14px 32px 20px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <FinKpis kpis={[
          { r: 'Vencido', v: fmtBRL(vencido), a: vencido > 0 ? 'precisa de providência' : 'nada vencido na lista', cor: vencido > 0 ? 'var(--id-risco)' : 'var(--id-ok)', sup: 'id-sup-papel' },
          { r: 'Total em aberto', v: fmtBRL(totalAberto), a: 'saldo das contas listadas', cor: 'var(--id-aviso)', sup: '' },
          { r: 'Contas listadas', v: String(rows.length), a: 'com os filtros atuais', sup: 'id-sup-meiotom' },
        ]} />

        <div className="id-cartao" style={{ padding: '10px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', flex: 'none' }}>
          {/* A busca vem primeiro: é por ela que o operador chega numa duplicata específica.
              Procura em descrição, número do documento e nome do fornecedor. */}
          <div style={{ position: 'relative', flex: '1 1 260px', minWidth: 220 }}>
            <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: G.muted, display: 'flex' }}>
              <Ico d={I.lupa} size={15} />
            </span>
            <input data-atalho="busca"
              value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por fornecedor, descrição ou nº do documento…"
              style={{ ...fInp, width: '100%', boxSizing: 'border-box', paddingLeft: 32 }} />
          </div>
          <span style={{ ...lbl, fontWeight: 700 }}>Vencimento de</span>
          <input type="date" value={di} onChange={(e) => setDi(e.target.value)} style={fInp} />
          <span style={lbl}>até</span>
          <input type="date" value={df} onChange={(e) => setDf(e.target.value)} style={fInp} />
          {(di || df || fStatus || busca) && <button onClick={() => { setDi(''); setDf(''); setFStatus(''); setBusca(''); }} style={{ ...btnSec, padding: '6px 12px', fontSize: 12 }}>Limpar</button>}
        </div>

        <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: `1px solid ${G.border}`, flexWrap: 'wrap', flex: 'none' }}>
            <button onClick={selecionarListadas} disabled={!rows.length} style={{ ...btnSec, padding: '5px 11px', fontSize: 12 }}>Selecionar todas as listadas</button>
            {sel.size > 0 && <button onClick={() => setSel(new Set())} style={{ ...btnSec, padding: '5px 11px', fontSize: 12 }}>Limpar seleção</button>}
            <span style={{ fontSize: 12, color: G.muted }}>{sel.size ? `${sel.size} selecionada(s)` : 'Marque as contas na primeira coluna para excluir em lote (contas já pagas não podem ser marcadas).'}</span>
            {sel.size > 0 && (
              <button onClick={excluirLote} disabled={excluindo}
                style={{ ...btnSec, marginLeft: 'auto', padding: '5px 14px', fontSize: 12.5, fontWeight: 700, color: G.red, borderColor: tintaDe(G.red, 50), display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ico d={I.trash} size={14} color={G.red} /> {excluindo ? 'Excluindo…' : `Excluir ${sel.size} selecionada(s)`}
              </button>
            )}
          </div>
          <DataGrid
            rows={rows} loading={loading} rowKey={(c: any) => c.id} fill actionsWidth={150} emptyText="Nenhuma conta a pagar."
            columns={[
              { key: 'sel', label: '', width: 38, render: (c: any) => (
                <input type="checkbox" checked={sel.has(c.id)} disabled={!selecionavel(c)}
                  title={selecionavel(c) ? 'Marcar para exclusão em lote' : 'Conta com pagamento — exclua individualmente'}
                  onChange={() => alternar(c.id)} />
              ) },
              { key: 'data_vencimento', label: 'Vencimento', render: (c: any) => dBR(c.data_vencimento) },
              { key: 'descricao', label: 'Descrição', render: (c: any) => (
                <span style={{ color: G.text, fontWeight: 600 }}>
                  {c.descricao}
                  {/* 04/12/2026: mesmo doc, valor e vencimento em outra conta — o par que fazia "a baixa voltar" */}
                  {Array.isArray(c.gemeas) && c.gemeas.length > 0 && (
                    <span className="id-situ id-situ--risco" style={{ marginLeft: 8, fontSize: 10.5 }}
                      title={`Possível duplicada: a conta nº ${c.gemeas.join(', nº ')} tem o mesmo documento, valor e vencimento. Confira em qual delas o pagamento deve ser lançado.`}>
                      duplicada?
                    </span>
                  )}
                </span>
              ) },
              { key: 'fornecedor_nome', label: 'Fornecedor', render: (c: any) => c.fornecedor_nome || '—' },
              { key: 'numero_documento', label: 'Documento', mono: true, render: (c: any) => c.numero_documento || '—' },
              { key: 'valor_total', label: 'Valor', align: 'right', sortValue: (c: any) => Number(c.valor_total), render: (c: any) => fmtBRL(c.valor_total) },
              { key: 'saldo', label: 'Saldo', align: 'right', sortValue: (c: any) => Number(c.saldo), render: (c: any) => <span style={{ color: G.red, fontWeight: 600 }}>{fmtBRL(c.saldo)}</span> },
              { key: 'status', label: 'Status', render: (c: any) => <span className={`id-situ ${c.status === 'PAGO' ? 'id-situ--ok' : c.status === 'CANCELADO' ? 'id-situ--neutra' : 'id-situ--aviso'}`}>{c.status}</span> },
            ]}
            actions={(c: any) => (
              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                {/* A BAIXA estava escondida atrás de um ícone de olho rotulado "Ver" — ninguém
                    imaginava que era ali que se paga a duplicata. Agora é um botão escrito, verde
                    e primeiro na linha. Conta já paga volta a ser só consulta. */}
                {c.status !== 'PAGO' && c.status !== 'CANCELADO' ? (
                  <button onClick={() => setVer(c.id)} title="Registrar o pagamento desta duplicata"
                    style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 11px', border: 'none', borderRadius: 7, fontSize: 11.5, fontWeight: 700, background: G.green, color: '#04231b', cursor: 'pointer' }}>
                    <Ico d={I.cifrao} size={13} color="#04231b" /> Baixar
                  </button>
                ) : (
                  <button onClick={() => setVer(c.id)} title="Ver parcelas e extrato de pagamentos"
                    style={{ background: 'none', border: `1px solid ${G.border}`, borderRadius: 7, cursor: 'pointer', color: G.muted, padding: '4px 10px', fontSize: 11.5 }}>Extrato</button>
                )}
                <button onClick={() => abrirEdicao(c.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.muted, padding: 4 }} title="Editar"><Ico d={I.lapis} size={15} /></button>
                <button onClick={() => excluir(c.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: G.red, padding: 4 }} title="Excluir"><Ico d={I.trash} size={14} /></button>
              </div>
            )}
          />
        </div>
      </div>

      {lote && <BaixaLoteModal onClose={() => setLote(false)} onFeito={load} />}
      {relatorio && <RelatorioContasModal onClose={() => setRelatorio(false)} />}
      {novo && <ContaModal planos={planos} centros={centros} onClose={() => setNovo(false)} onSaved={() => { setNovo(false); load(); }} />}
      {editar && <ContaModal planos={planos} centros={centros} conta={editar} onClose={() => setEditar(null)} onSaved={() => { setEditar(null); load(); }} />}
      {ver != null && <VerModal id={ver} onClose={() => setVer(null)} onChanged={load} />}
    </div>
  );
}
