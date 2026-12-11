import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import { FundoHero } from '@/shared/components/IdentidadeFundo';

// ENVIO DE XML AO CONTADOR — 10/09/2026. Port da rotina do legado Delphi (uXmlContab.pas): o
// operador escolhe um período, o sistema junta os XMLs das NF-es de EXPORTAÇÃO autorizadas nesse
// intervalo, monta um .zip e envia por e-mail. Diferenças de propósito em relação ao legado:
//  - só exportação por enquanto (mercado interno/devolução ficam de fora — baixo volume real);
//  - zip único (o legado também tinha modo "anexo por nota", que aqui não existe);
//  - RASTRO: fica registrado o que já foi enviado (envios_contador/envios_contador_nfes) — o
//    legado não guardava nada, então não dava pra saber depois o que já tinha sido mandado.

// 11/12/2026 — identidade nova (`.id-raiz`), classes `idm-`/`idc-`/`ide-` de identidade.css.
const G = { text: 'var(--id-texto)', muted: 'var(--id-texto-3)', green: 'var(--id-ok)', red: 'var(--id-risco)', aviso: 'var(--id-aviso)', mdfe: '#68ACBF' };
const mono = 'var(--id-f-tecnica)';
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
    <div className="id-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
        <header className="id-hero idm-hero">
          <FundoHero />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Fiscal</div>
              <h1>{paraFornecedor ? 'Envio de XML ao Fornecedor' : 'Envio de XML ao Contador'}</h1>
              <p>{paraFornecedor ? `NF-es de exportação que levaram mercadoria de ${fornecedor.nome}, em um .zip único` : 'NF-es de exportação e MDF-es autorizados no período, em um .zip único'}</p>
            </div>
            <div className="idm-hero__botoes">
              <button className="id-btn id-btn--sec" onClick={abrirHistorico}><Ico d={I.history} size={14} /> Histórico</button>
            </div>
          </div>
        </header>

        {/* Filtro de período */}
        <div className="idc-barra" style={{ alignItems: 'flex-end' }}>
          <div><span className="idl-rotulo">De</span><input type="date" value={dataDe} onChange={(e) => setDataDe(e.target.value)} className="idl-campo" /></div>
          <div><span className="idl-rotulo">Até</span><input type="date" value={dataAte} onChange={(e) => setDataAte(e.target.value)} className="idl-campo" /></div>
          {filtroHabilitado && (
            <label style={{ flex: '0 1 420px', minWidth: 240 }}><span className="idl-rotulo">Fornecedor (envia só as notas com a mercadoria dele)</span>
              <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className="idl-campo">
                <option value="">Todas as exportações — envio ao contador</option>
                {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome} — {docBR(f.cnpj)}</option>)}
              </select>
            </label>
          )}
          <span style={{ marginLeft: 'auto', fontSize: 12.5, color: G.muted }}>{loading ? 'Buscando…' : `${pendentes.filter((n) => n.tipo === 'NFE').length} NF-e(s) e ${pendentes.filter((n) => n.tipo === 'MDFE').length} MDF-e(s) no período`}</span>
        </div>

        {/* Lista de NF-es do período */}
        <div className="idm-corpo ide-corpo">
        <div className="id-cartao idm-quadro idc-quadro">
          <DataGrid
            rows={pendentes} loading={loading} rowKey={(n: any) => n.key} fill
            emptyText="Nenhuma NF-e de exportação nem MDF-e autorizado neste período."
            columns={[
              {
                key: 'sel', label: '', width: 36, sortable: false,
                render: (n: any) => <input type="checkbox" checked={sel.has(n.key)} onChange={() => toggle(n.key)} aria-label={`Selecionar ${n.tipo === 'MDFE' ? 'MDF-e' : 'NF-e'} ${n.numero}`} />,
              },
              { key: 'tipo', label: 'Documento', width: 116, noTruncate: true, render: (n: any) => <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 700, color: n.tipo === 'MDFE' ? G.mdfe : G.text }}>{n.tipo === 'MDFE' ? 'MDF-e' : 'NF-e'}</span> },
              { key: 'numero', label: 'Número', width: 90, mono: true, noTruncate: true },
              { key: 'processo_numero', label: 'Processo', width: 90, mono: true },
              { key: 'data', label: 'Data', width: 114, noTruncate: true, render: (n: any) => dBR(n.data) },
              { key: 'cliente_nome', label: 'Cliente / viagem', render: (n: any) => n.cliente_nome || '—' },
              {
                key: 'ja_enviada', label: '', width: 190, sortable: false,
                render: (n: any) => (
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {n.ja_enviada && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: G.aviso }}><Ico d={I.alert} size={12} color={G.aviso} /> já enviada antes</span>}
                    {n.n_fornecedores > 1 && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: G.red }} title="O XML inclui itens e valores de outro fornecedor"><Ico d={I.alert} size={12} color={G.red} /> {n.n_fornecedores} fornecedores na nota</span>}
                  </span>
                ),
              },
            ]}
            actions={() => null}
          />
          {pendentes.length > 0 && (
            <div className="idm-rodape" style={{ justifyContent: 'flex-start', alignItems: 'center' }}>
              <button className="id-btn id-btn--sec id-btn--compacto" onClick={toggleTudo}>{sel.size === pendentes.length ? 'Desmarcar todas' : 'Marcar todas'}</button>
              <span>{sel.size} selecionada(s)</span>
              {qtdJaEnviadasSelecionadas > 0 && (
                <span style={{ color: G.aviso, marginLeft: 'auto' }}>⚠ {qtdJaEnviadasSelecionadas} já enviada(s) antes — será reenviada</span>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Envio */}
        <div className="ide-faixa" style={{ paddingTop: 0, paddingBottom: 18 }}>
          <div data-form-aba className="id-cartao" style={{ padding: 16 }}>
            {err && <div role="alert" style={{ background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.red, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{err}</div>}
            {msg && <div role="status" style={{ background: 'var(--ae-accent-soft)', color: G.green, padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}><Ico d={I.check} size={14} color={G.green} /> {msg}</div>}
            <div className="ide-duas" style={{ marginBottom: 12 }}>
              <label><span className="idl-rotulo">{paraFornecedor ? `E-mail de ${fornecedor.nome} (${docBR(fornecedor.cnpj)})` : 'E-mail do contador'}</span><input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder={paraFornecedor ? 'sem e-mail no cadastro — digite aqui' : 'contador@escritorio.com.br'} className="idl-campo" /></label>
              <label><span className="idl-rotulo">Cópia (opcional)</span><input type="email" value={cc} onChange={(e) => setCc(e.target.value)} className="idl-campo" /></label>
            </div>
            <label style={{ display: 'block', marginBottom: 14 }}><span className="idl-rotulo">Mensagem (opcional)</span>
              <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={2} placeholder="Padrão: menciona o período e a quantidade de notas." className="idl-campo" style={{ resize: 'vertical' }} />
            </label>
            <button className="id-btn id-btn--acao" onClick={enviar} disabled={enviando || !sel.size}>
              <Ico d={I.zip} size={15} /> {enviando ? 'Enviando…' : `Enviar .zip (${sel.size} nota${sel.size === 1 ? '' : 's'})`}
            </button>
          </div>
        </div>
      </div>

      {verHistorico && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setVerHistorico(false)}>
          <div className="id-cartao" style={{ padding: 20, width: 760, maxWidth: '100%', maxHeight: '80vh', overflow: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,.5)' }} onClick={(e) => e.stopPropagation()}>
            <h3 className="id-titulo" style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: G.text }}>Histórico de envios (contador e fornecedores)</h3>
            <DataGrid
              rows={historico} rowKey={(h: any) => h.id}
              emptyText="Nenhum envio registrado ainda."
              columns={[
                { key: 'enviado_em', label: 'Enviado em', width: 140, mono: true },
                { key: 'periodo', label: 'Período', width: 150, render: (h: any) => `${dBR(h.data_de)} – ${dBR(h.data_ate)}` },
                { key: 'qtd_notas', label: 'Notas', width: 70, align: 'right' },
                { key: 'destinatario', label: 'Destinatário', render: (h: any) => h.destino_tipo === 'FORNECEDOR' ? `${h.fornecedor_nome || 'Fornecedor'} (${docBR(h.fornecedor_cnpj)}) · ${h.destinatario}` : `Contador · ${h.destinatario}` },
                { key: 'status', label: 'Status', width: 90, render: (h: any) => <span className={`id-situ ${h.status === 'ENVIADO' ? 'id-situ--ok' : 'id-situ--risco'}`}>{h.status}</span> },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
