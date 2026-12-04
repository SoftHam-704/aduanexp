import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// ENVIO DE XML AO CONTADOR — 10/09/2026. Port da rotina do legado Delphi (uXmlContab.pas): o
// operador escolhe um período, o sistema junta os XMLs das NF-es de EXPORTAÇÃO autorizadas nesse
// intervalo, monta um .zip e envia por e-mail. Diferenças de propósito em relação ao legado:
//  - só exportação por enquanto (mercado interno/devolução ficam de fora — baixo volume real);
//  - zip único (o legado também tinha modo "anexo por nota", que aqui não existe);
//  - RASTRO: fica registrado o que já foi enviado (envios_contador/envios_contador_nfes) — o
//    legado não guardava nada, então não dava pra saber depois o que já tinha sido mandado.

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 5L2 7"/>',
  zip: '<path d="M4 2h16v20H4z"/><path d="M12 2v4M12 10v2M12 16v2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
};
const dISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hojeISO = dISO(new Date());
const inicioMesISO = dISO(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
// CNPJ/CPF com máscara (o cadastro guarda como veio): fornecedores com o MESMO nome só se distinguem por ele.
const docBR = (v?: string | null) => {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d || 'sem CNPJ';
};
const dBR = (s?: string | null) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '—');
const inp: React.CSSProperties = { padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 13, background: G.input, color: G.text, outline: 'none' };
const lbl: React.CSSProperties = { fontSize: 11, color: G.muted, fontWeight: 600, display: 'block', marginBottom: 4 };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };

export function EnvioContadorPage() {
  const [dataDe, setDataDe] = useState(inicioMesISO);
  const [dataAte, setDataAte] = useState(hojeISO);
  const [pendentes, setPendentes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [historico, setHistorico] = useState<any[]>([]);
  const [verHistorico, setVerHistorico] = useState(false);
  // 30/11/2026 — filtro por fornecedor: só as NF-es de exportação que levaram mercadoria dele, para enviar a ELE
  // (prova de fim específico). Vazio = envio ao contador, como sempre. `habilitado` = migration aplicada no tenant.
  const [fornecedores, setFornecedores] = useState<any[]>([]);
  const [fornecedorId, setFornecedorId] = useState('');
  const [filtroHabilitado, setFiltroHabilitado] = useState(false);
  const fornecedor = fornecedores.find((f) => f.id === fornecedorId) || null;
  const paraFornecedor = !!fornecedor;

  function carregar(silencioso?: unknown) {
    if (!dataDe || !dataAte) return;
    const quieto = silencioso === true;
    if (!quieto) { setLoading(true); setMsg(''); setErr(''); }
    api.get('/email/contador/pendentes', { params: { data_de: dataDe, data_ate: dataAte, ...(fornecedorId ? { fornecedor_id: fornecedorId } : {}) } })
      .then((r) => {
        // 27/11/2026: NF-es de exportação + MDF-es do período numa lista só (um .zip único ao contador).
        // `key` = tipo + id, porque os ids das duas tabelas não se distinguem entre si.
        const rows = [
          ...(r.data.data || []).map((n: any) => ({ ...n, tipo: 'NFE', key: `NFE:${n.id}` })),
          ...(r.data.mdfes || []).map((m: any) => ({
            ...m, tipo: 'MDFE', key: `MDFE:${m.id}`, numero: `${m.serie}/${m.numero}`, processo_numero: null,
            cliente_nome: `${m.placa || 'sem placa'} · ${m.uf_inicio} → ${m.uf_fim}${m.status === 'ENCERRADO' ? ' · encerrado' : ''}`,
          })),
        ];
        setPendentes(rows);
        // Pré-seleciona só os que NUNCA foram enviados — quem quiser reenviar um já mandado
        // marca à mão, olhando a badge de aviso.
        // Nota com mercadoria de MAIS DE UM fornecedor: o XML inteiro (itens e valores do outro) iria junto —
        // nunca pré-selecionada num envio a fornecedor; o operador marca à mão sabendo disso.
        // Na atualização silenciosa, o que o operador marcou ou desmarcou fica; a regra vale só para linha nova.
        const vistas = new Set(quieto ? pendentes.map((n: any) => n.key) : []);
        setSel((atual) => new Set(rows.filter((n: any) => (vistas.has(n.key) ? atual.has(n.key) : !n.ja_enviada && !(n.n_fornecedores > 1))).map((n: any) => n.key)));
      })
      .catch((e) => { if (quieto) return; setPendentes([]); setSel(new Set()); setErr(e?.response?.data?.message || ''); })
      .finally(() => setLoading(false));
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, [dataDe, dataAte, fornecedorId]);
  useRecarregarAoVoltar(() => carregar(true));
  useEffect(() => {
    api.get('/email/contador/fornecedores').then((r) => {
      setFornecedores(r.data.data || []); setFiltroHabilitado(!!r.data.habilitado);
    }).catch(() => {});
  }, []);
  // O destinatário acompanha o filtro: fornecedor escolhido → e-mail DELE (do cadastro); sem filtro → sugestão do contador.
  useEffect(() => {
    if (fornecedor) { setTo(fornecedor.email || ''); setCc(''); return; }
    api.get('/email/contador/ultimo-destinatario').then((r) => {
      if (r.data.data?.destinatario) { setTo(r.data.data.destinatario); setCc(r.data.data.cc || ''); }
      else { setTo(''); setCc(''); }
    }).catch(() => {});
    // eslint-disable-next-line
  }, [fornecedorId]);

  function toggle(id: string) { setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }); }
  function toggleTudo() { setSel((s) => s.size === pendentes.length ? new Set() : new Set(pendentes.map((n) => n.key))); }
  const qtdJaEnviadasSelecionadas = pendentes.filter((n) => sel.has(n.key) && n.ja_enviada).length;
  const idsDo = (tipo: string) => [...sel].filter((k) => k.startsWith(`${tipo}:`)).map((k) => k.slice(tipo.length + 1));

  async function enviar() {
    if (!to.trim()) { setErr(paraFornecedor ? 'Informe o e-mail do fornecedor.' : 'Informe o e-mail do contador.'); return; }
    if (!sel.size) { setErr('Selecione ao menos um documento.'); return; }
    // Trava de conferência: mandar XML a um terceiro é irreversível (cliente e valores vão junto).
    const multi = pendentes.filter((n) => sel.has(n.key) && n.n_fornecedores > 1).length;
    if (paraFornecedor && !window.confirm(`Enviar ${sel.size} nota(s) de exportação a ${fornecedor.nome} — ${docBR(fornecedor.cnpj)} (${to.trim()})? O e-mail não pode ser desfeito.${multi ? `\n\n⚠ ${multi} nota(s) têm mercadoria de mais de um fornecedor: o XML completo, com itens e valores do outro, vai junto.` : ''}`)) return;
    setEnviando(true); setErr(''); setMsg('');
    try {
      const { data } = await api.post('/email/contador', {
        data_de: dataDe, data_ate: dataAte, nfe_ids: idsDo('NFE'), mdfe_ids: paraFornecedor ? [] : idsDo('MDFE'), to: to.trim(), cc: cc.trim() || undefined, mensagem: mensagem.trim() || undefined,
        ...(paraFornecedor ? { destino: 'FORNECEDOR', fornecedor_id: fornecedorId } : {}),
      });
      setMsg(data.message || 'Enviado.'); carregar();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao enviar.'); }
    finally { setEnviando(false); }
  }

  function abrirHistorico() {
    setVerHistorico(true);
    api.get('/email/contador/historico').then((r) => setHistorico(r.data.data || [])).catch(() => setHistorico([]));
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '24px 32px 20px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)` }} />
        <div style={{ margin: '0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.mail} size={22} color={G.mustard} />
            <div><h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>{paraFornecedor ? 'Envio de XML ao Fornecedor' : 'Envio de XML ao Contador'}</h1>
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>{paraFornecedor ? `NF-es de exportação que levaram mercadoria de ${fornecedor.nome}, em um .zip único` : 'NF-es de exportação e MDF-es autorizados no período, em um .zip único'}</p></div>
          </div>
          <button onClick={abrirHistorico} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.history} size={14} /> Histórico</button>
        </div>
      </div>

      <div style={{ margin: '0 0', padding: '18px 32px 32px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 16, overflow: 'auto' }}>
        {/* Filtro de período */}
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16, display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div><span style={lbl}>De</span><input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} style={inp} /></div>
          <div><span style={lbl}>Até</span><input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} style={inp} /></div>
          {filtroHabilitado && (
            <label style={{ minWidth: 260 }}><span style={lbl}>Fornecedor (envia só as notas com a mercadoria dele)</span>
              <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} style={{ ...inp, width: '100%', boxSizing: 'border-box' }}>
                <option value="">Todas as exportações — envio ao contador</option>
                {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome} — {docBR(f.cnpj)}</option>)}
              </select>
            </label>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 11.5, color: G.muted }}>{loading ? 'Buscando…' : `${pendentes.filter((n) => n.tipo === 'NFE').length} NF-e(s) e ${pendentes.filter((n) => n.tipo === 'MDFE').length} MDF-e(s) no período`}</span>
        </div>

        {/* Lista de NF-es do período */}
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 220, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={pendentes} loading={loading} rowKey={(n: any) => n.key} fill
            emptyText="Nenhuma NF-e de exportação nem MDF-e autorizado neste período."
            columns={[
              {
                key: 'sel', label: '', width: 36, sortable: false,
                render: (n: any) => <input type="checkbox" checked={sel.has(n.key)} onChange={() => toggle(n.key)} aria-label={`Selecionar ${n.tipo === 'MDFE' ? 'MDF-e' : 'NF-e'} ${n.numero}`} />,
              },
              { key: 'tipo', label: 'Documento', width: 90, render: (n: any) => <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: 10.5, fontWeight: 700, color: n.tipo === 'MDFE' ? G.mustard : G.text }}>{n.tipo === 'MDFE' ? 'MDF-e' : 'NF-e'}</span> },
              { key: 'numero', label: 'Número', width: 90, mono: true, noTruncate: true },
              { key: 'processo_numero', label: 'Processo', width: 90, mono: true },
              { key: 'data', label: 'Data', width: 100, render: (n: any) => dBR(n.data) },
              { key: 'cliente_nome', label: 'Cliente / viagem', render: (n: any) => n.cliente_nome || '—' },
              {
                key: 'ja_enviada', label: '', width: 190, sortable: false,
                render: (n: any) => (
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {n.ja_enviada && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: G.mustard }}><Ico d={I.alert} size={12} color={G.mustard} /> já enviada antes</span>}
                    {n.n_fornecedores > 1 && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: G.red }} title="O XML inclui itens e valores de outro fornecedor"><Ico d={I.alert} size={12} color={G.red} /> {n.n_fornecedores} fornecedores na nota</span>}
                  </span>
                ),
              },
            ]}
            actions={() => null}
          />
          {pendentes.length > 0 && (
            <div style={{ padding: '8px 14px', borderTop: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: G.muted }}>
              <button onClick={toggleTudo} style={{ ...btnSec, padding: '4px 10px', fontSize: 11 }}>{sel.size === pendentes.length ? 'Desmarcar todas' : 'Marcar todas'}</button>
              <span>{sel.size} selecionada(s)</span>
              {qtdJaEnviadasSelecionadas > 0 && (
                <span style={{ color: G.mustard, marginLeft: 'auto' }}>⚠ {qtdJaEnviadasSelecionadas} já enviada(s) antes — será reenviada</span>
              )}
            </div>
          )}
        </div>

        {/* Envio */}
        <div data-form-aba style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: 16 }}>
          {err && <div style={{ background: 'rgba(242,96,107,.14)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{err}</div>}
          {msg && <div style={{ background: G.accentSoft, color: G.green, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.check} size={14} color={G.green} /> {msg}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12, marginBottom: 12 }}>
            <label><span style={lbl}>{paraFornecedor ? `E-mail de ${fornecedor.nome} (${docBR(fornecedor.cnpj)})` : 'E-mail do contador'}</span><input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder={paraFornecedor ? 'sem e-mail no cadastro — digite aqui' : 'contador@escritorio.com.br'} style={{ ...inp, width: '100%', boxSizing: 'border-box' }} /></label>
            <label><span style={lbl}>Cópia (opcional)</span><input type="email" value={cc} onChange={(e) => setCc(e.target.value)} style={{ ...inp, width: '100%', boxSizing: 'border-box' }} /></label>
          </div>
          <label style={{ display: 'block', marginBottom: 14 }}><span style={lbl}>Mensagem (opcional)</span>
            <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={2} placeholder="Padrão: menciona o período e a quantidade de notas." style={{ ...inp, width: '100%', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit' }} />
          </label>
          <button onClick={enviar} disabled={enviando || !sel.size} style={{ ...btnPri, opacity: enviando || !sel.size ? .5 : 1 }}>
            <Ico d={I.zip} size={15} color="#04231b" /> {enviando ? 'Enviando…' : `Enviar .zip (${sel.size} nota${sel.size === 1 ? '' : 's'})`}
          </button>
        </div>
      </div>

      {verHistorico && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setVerHistorico(false)}>
          <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14, padding: 20, width: 760, maxWidth: '100%', maxHeight: '80vh', overflow: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700, color: G.text }}>Histórico de envios (contador e fornecedores)</h3>
            <DataGrid
              rows={historico} rowKey={(h: any) => h.id}
              emptyText="Nenhum envio registrado ainda."
              columns={[
                { key: 'enviado_em', label: 'Enviado em', width: 140, mono: true },
                { key: 'periodo', label: 'Período', width: 150, render: (h: any) => `${dBR(h.data_de)} – ${dBR(h.data_ate)}` },
                { key: 'qtd_notas', label: 'Notas', width: 70, align: 'right' },
                { key: 'destinatario', label: 'Destinatário', render: (h: any) => h.destino_tipo === 'FORNECEDOR' ? `${h.fornecedor_nome || 'Fornecedor'} (${docBR(h.fornecedor_cnpj)}) · ${h.destinatario}` : `Contador · ${h.destinatario}` },
                { key: 'status', label: 'Status', width: 90, render: (h: any) => <span style={{ fontSize: 10.5, fontWeight: 700, color: h.status === 'ENVIADO' ? G.green : G.red }}>{h.status}</span> },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
