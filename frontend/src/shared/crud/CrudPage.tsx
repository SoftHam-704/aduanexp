import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import type { CrudModule, CrudField, CrudOption, CnpjFicha } from './CrudModule';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// 11/12/2026 — identidade nova (`.id-raiz`) e lista no modelo da amostra do MIC (classes `idm-` + `idc-`).
const mono = 'var(--id-f-tecnica)';
const C = {
  panel: 'var(--id-cartao)', border: 'var(--id-borda)', text: 'var(--id-texto)',
  muted: 'var(--id-texto-2)', subtle: 'var(--id-texto-3)',
  accent: 'var(--id-ok)', accentSoft: 'var(--ae-accent-soft)', accentEdge: 'var(--ae-accent-edge)',
  input: 'var(--id-campo)', inputBorder: 'var(--idc-campo-borda)', warn: 'var(--id-aviso)', info: 'var(--id-nevoa)',
};
const svg = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const IcoEditar = <svg {...svg}><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>;
const IcoExcluir = <svg {...svg}><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>;
const isFilled = (v: any) => (typeof v === 'boolean' ? v : v != null && v !== '');

export function CrudPage({ module }: { module: CrudModule }) {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [situacao, setSituacao] = useState<'todos' | 'ativo' | 'inativo'>('todos');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState('');
  const [lookupField, setLookupField] = useState<string | null>(null);
  const [ncmInfo, setNcmInfo] = useState<{ codigo: string; ok: boolean; descricao?: string } | null>(null);  // consulta oficial do NCM
  const [ficha, setFicha] = useState<CnpjFicha | null>(null);   // cartão da Receita (só leitura, vem da última consulta)
  const [asyncRows, setAsyncRows] = useState<Record<string, any[]>>({}); // chave = optionsUrl
  const [active, setActive] = useState(0);
  const [toast, setToast] = useState('');
  const [pwShow, setPwShow] = useState<Record<string, boolean>>({});   // password: olho
  const [confirms, setConfirms] = useState<Record<string, string>>({}); // password: confirmar
  const [selId, setSelId] = useState<string | number | null>(null);   // linha destacada

  const ep = '/' + module.endpoint;
  const sectioned = module.layout === 'sections';
  const secs = module.sections;

  const load = useCallback(async (silencioso?: unknown) => {
    if (silencioso !== true) setLoading(true);
    try { const { data } = await api.get(ep, { params: q ? { q } : {} }); setRows(data.data || []); }
    finally { setLoading(false); }
  }, [ep, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const loadOpcoes = async () => {
    const urls = [...new Set(module.fields.map((f) => f.optionsUrl).filter(Boolean) as string[])];
    const out: Record<string, any[]> = {};
    await Promise.all(urls.map(async (u) => {
      try { const { data } = await api.get(u); out[u] = data.data || []; } catch { out[u] = []; }
    }));
    setAsyncRows(out);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadOpcoes(); }, []);
  useRecarregarAoVoltar(() => { load(true).catch(() => {}); loadOpcoes(); });

  // opções de um select (estáticas, ou de optionsUrl com filtro optionsWhere)
  const optionsFor = (f: CrudField): CrudOption[] => {
    if (f.options) return f.options;
    if (!f.optionsUrl) return [];
    const vk = f.optionValueKey || 'value', lk = f.optionLabelKey || 'label';
    let rs = asyncRows[f.optionsUrl] || [];
    if (f.optionsWhere) rs = rs.filter((r) => Object.entries(f.optionsWhere!).every(([k, v]) => r[k] === v));
    return rs.map((r) => ({ value: r[vk], label: r[lk] }));
  };
  // campo condicional: só exibe se a dependência casar
  const isVisible = (f: CrudField) => !f.showWhen || f.showWhen.in.includes(form?.[f.showWhen.field]);

  // Esc fecha pelo atalho geral (`useAtalhos`). Clique fora NÃO fecha (evita perder dados).

  const openForm = (data: Record<string, any>) => { setErro(''); setFicha(null); setNcmInfo(null); setActive(0); setPwShow({}); setConfirms({}); setForm(data); };
  const set = (name: string, value: any) => setForm((f) => ({ ...(f || {}), [name]: value }));
  const onField = (f: CrudField, raw: string) => set(f.name, f.mask ? module.applyMask(f, raw) : raw);
  const runLookup = async (f: CrudField) => {
    if (!form) return;
    setLookupField(f.name);
    try {
      if (f.mask === 'cnpj') {
        const r = await module.lookupCnpjFicha(form[f.name] || '');
        if (r) { setForm((cur) => ({ ...(cur || {}), ...r.patch })); setFicha(r.ficha); }
      } else if (f.mask === 'ncm') {
        const d = String(form[f.name] || '').replace(/\D/g, '');
        if (d.length === 8) { const r = await module.lookupNcm(d); setNcmInfo(r ? { codigo: d, ok: true, descricao: r.descricao } : { codigo: d, ok: false }); }
        else setNcmInfo(null);
      } else if (f.mask === 'cep') {
        const p = await module.lookupCep(form[f.name] || '');
        if (p) setForm((cur) => ({ ...(cur || {}), ...p }));
      }
    } finally { setLookupField(null); }
  };

  const save = async (andNew = false) => {
    if (!form) return;
    const jumpTo = (f: CrudField) => { if (sectioned) { const si = secs.indexOf(f.section || 'Dados'); if (si >= 0) setActive(si); } };
    for (const f of module.fields) {
      if (!isVisible(f)) continue;
      if (f.type === 'password') {
        const val = form[f.name];
        if (f.required && !form.id && !val) { jumpTo(f); setErro(`Informe: ${f.label}.`); return; }
        if (val && f.confirm && val !== (confirms[f.name] || '')) { jumpTo(f); setErro('As senhas não conferem.'); return; }
        continue;
      }
      if (f.required && !isFilled(form[f.name])) { jumpTo(f); setErro(`Informe: ${f.label}.`); return; }
    }
    setSaving(true); setErro('');
    try {
      const data = module.beforeSave({ ...form });
      const isNew = !form.id;
      if (form.id) await api.put(`${ep}/${form.id}`, data); else await api.post(ep, data);
      setToast(form.id ? 'Registro atualizado.' : 'Registro criado.'); setTimeout(() => setToast(''), 2500);
      if (andNew && isNew) openForm(module.emptyForm()); else setForm(null);
      await load();
    } catch (e: any) { setErro(e?.response?.data?.message || 'Erro ao salvar.'); }
    finally { setSaving(false); }
  };

  const del = async (row: any) => {   // a confirmação é feita na própria linha do grid
    await api.delete(`${ep}/${row.id}`); await load();
  };

  const filled = (fs: CrudField[]) => fs.filter((f) => isFilled(form?.[f.name])).length;
  // Completude: % dos itens fiscais que o cadastro já tem. É só informação — nunca bloqueia o salvar.
  const completude = useMemo(() => {
    const itens = module.completude;
    if (!itens?.length || !form) return null;
    const ok = (i: NonNullable<typeof itens>[number]) => (i.ok ? i.ok(form) : isFilled(form[i.campo!]));
    const falta = itens.filter((i) => !ok(i)).map((i) => i.rotulo);
    return { pct: Math.round(((itens.length - falta.length) / itens.length) * 100), falta };
  }, [module, form]);
  const corCompl = (pct: number) => (pct >= 80 ? C.accent : pct >= 50 ? C.warn : 'var(--id-risco)');

  const temSituacao = module.fields.some((f) => f.name === 'ativo');
  const visiveis = useMemo(
    () => (situacao === 'todos' ? rows : rows.filter((r) => (situacao === 'ativo' ? r.ativo !== false : r.ativo === false))),
    [rows, situacao],
  );
  const labelCss: React.CSSProperties = { fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em', color: C.subtle, display: 'block', marginBottom: 6 };
  const inputCss: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: C.input, border: `1px solid ${C.inputBorder}`, borderRadius: 9, color: C.text, fontFamily: 'inherit', fontSize: 13, padding: '9px 11px', outline: 'none' };
  // botões ao lado do campo (buscar CNPJ/CEP, ver senha)
  const btnCampo: React.CSSProperties = { flex: 'none', width: 42, border: `1px solid ${C.inputBorder}`, background: 'transparent', color: C.muted, borderRadius: 9, cursor: 'pointer', display: 'grid', placeItems: 'center' };
  const caixaErro: React.CSSProperties = { padding: 11, color: C.warn, fontSize: 13, border: `1px solid ${C.warn}`, borderRadius: 10 };

  const renderControl = (f: CrudField) => {
    const v = form?.[f.name];
    if (f.type === 'switch') {
      return (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted, fontSize: 13, padding: '8px 0' }}>
          <input type="checkbox" style={{ accentColor: 'var(--id-teal-marca)' }} checked={!!v} onChange={(e) => set(f.name, e.target.checked)} /> {f.name === 'ativo' ? (v ? 'Ativo' : 'Inativo') : (v ? 'Sim' : 'Não')}
        </label>
      );
    }
    if (f.type === 'select') {
      const help = f.optionHelp?.[v];
      return (
        <>
          <select value={v ?? ''} onChange={(e) => set(f.name, e.target.value)} style={inputCss}>
            <option value="">{f.placeholder || '—'}</option>
            {optionsFor(f).map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
          </select>
          {help && <div style={{ fontSize: 12, color: C.subtle, marginTop: 5, lineHeight: 1.4 }}>{help}</div>}
        </>
      );
    }
    if (f.type === 'cards') {
      // Seletor VISUAL (27/11, benchmark SimplesCTe): o operador reconhece o caminhão pela forma, não pelo código
      // da SEFAZ. Valor antigo fora dos cartões (texto livre do legado) NÃO é apagado — aparece e pede escolha.
      const opts = optionsFor(f);
      const atual = v == null ? '' : String(v);
      const conhecido = atual === '' || opts.some((o) => String(o.value) === atual);
      return (
        <>
          <div role="radiogroup" aria-label={f.label} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))', gap: 8 }}>
            {opts.map((o) => {
              const on = String(o.value) === atual;
              return (
                <button type="button" role="radio" aria-checked={on} key={String(o.value)} onClick={() => set(f.name, o.value)}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 8px', borderRadius: 10, cursor: 'pointer', textAlign: 'center', minHeight: 44,
                    background: on ? C.accentSoft : C.input,
                    border: `1px solid ${on ? C.accent : C.inputBorder}`, color: on ? C.text : C.muted }}>
                  {o.icon && <svg aria-hidden viewBox="0 0 64 32" width="64" height="32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: o.icon }} />}
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{o.label}</span>
                  {o.help && <span style={{ fontSize: 12, color: C.subtle, lineHeight: 1.35 }}>{o.help}</span>}
                </button>
              );
            })}
          </div>
          {!conhecido && (
            <div style={{ fontSize: 12, color: C.warn, marginTop: 6, lineHeight: 1.4 }}>
              Valor atual no cadastro: <b style={{ fontFamily: mono }}>{atual}</b> — escolha o cartão correspondente para o MDF-e entender sem adivinhar.
            </div>
          )}
        </>
      );
    }
    if (f.type === 'password') {
      const show = pwShow[f.name];
      return (
        <>
          <div style={{ display: 'flex', gap: 6 }}>
            <input type={show ? 'text' : 'password'} value={v ?? ''} autoComplete="new-password"
              placeholder={form?.id ? '••••••' : (f.placeholder || 'senha')}
              onChange={(e) => set(f.name, e.target.value)} style={{ ...inputCss, fontFamily: mono }} />
            <button type="button" onClick={() => setPwShow((s) => ({ ...s, [f.name]: !s[f.name] }))} title={show ? 'Ocultar' : 'Mostrar'}
              style={btnCampo}>
              {show
                ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19M6.61 6.61A18.5 18.5 0 0 0 2 12s3 8 10 8a9.12 9.12 0 0 0 5.39-1.61" /><line x1="2" y1="2" x2="22" y2="22" /></svg>
                : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z" /><circle cx="12" cy="12" r="3" /></svg>}
            </button>
          </div>
          {f.confirm && <input type={show ? 'text' : 'password'} value={confirms[f.name] ?? ''} autoComplete="new-password"
            placeholder="confirmar senha" onChange={(e) => setConfirms((s) => ({ ...s, [f.name]: e.target.value }))}
            style={{ ...inputCss, fontFamily: mono, marginTop: 6 }} />}
        </>
      );
    }
    if (f.type === 'textarea') {
      return <textarea value={v ?? ''} onChange={(e) => set(f.name, e.target.value)} rows={3} style={{ ...inputCss, resize: 'vertical' }} />;
    }
    if (f.mask === 'cnpj' || f.mask === 'cep' || f.mask === 'ncm') {
      return (
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={v ?? ''} placeholder={f.placeholder} maxLength={f.maxLength} onChange={(e) => onField(f, e.target.value)} onBlur={() => runLookup(f)} style={{ ...inputCss, fontFamily: mono }} />
          <button type="button" onClick={() => runLookup(f)} disabled={lookupField === f.name} title="Buscar dados"
            style={{ ...btnCampo, color: C.info }}>
            {lookupField === f.name ? '…' : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>}
          </button>
        </div>
      );
    }
    const itype = f.type === 'email' ? 'email' : f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text';
    return <input value={v ?? ''} type={itype} placeholder={f.placeholder} maxLength={f.maxLength} onChange={(e) => onField(f, e.target.value)} style={{ ...inputCss, fontFamily: f.mono ? mono : undefined }} />;
  };

  const renderCell = (f: CrudField) => {
    const pwEdit = f.type === 'password' && !!form?.id;
    return (
      <div key={f.name} style={{ gridColumn: `span ${f.span || 6}` }}>
        <label style={{ ...labelCss, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span>{f.label}{f.required && !pwEdit && <span style={{ color: C.warn, marginLeft: 3 }}>*</span>}</span>
          {pwEdit && <span style={{ textTransform: 'none', letterSpacing: 0, color: C.subtle, fontSize: 12 }}>deixe em branco para manter</span>}
        </label>
        {renderControl(f)}
        {f.mask === 'ncm' && ncmInfo && ncmInfo.codigo === String(form?.[f.name] || '').replace(/\D/g, '') && (
          <div style={{ fontSize: 12, marginTop: 5, lineHeight: 1.4, color: ncmInfo.ok ? C.accent : C.warn }}>
            {ncmInfo.ok ? `✓ ${ncmInfo.descricao}` : 'NCM não encontrado na tabela oficial — confira o código. Pode salvar mesmo assim.'}
          </div>
        )}
        {(f.hint || f.hintLink) && (
          <div style={{ fontSize: 12, color: C.subtle, marginTop: 5, lineHeight: 1.4 }}>
            {typeof f.hint === 'function' ? f.hint(form?.[f.name], form) : f.hint}
            {f.hintLink && <> <a href={f.hintLink.href} target="_blank" rel="noopener noreferrer" style={{ color: C.info }}>{f.hintLink.label} ↗</a></>}
          </div>
        )}
      </div>
    );
  };

  const completudeJsx = completude && (
    <div aria-label="Completude do cadastro">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
        <span style={{ ...labelCss, marginBottom: 0 }}>Completude</span>
        <b style={{ fontFamily: mono, fontSize: 13, color: corCompl(completude.pct) }}>{completude.pct}%</b>
      </div>
      <div role="progressbar" aria-valuenow={completude.pct} aria-valuemin={0} aria-valuemax={100} style={{ height: 5, borderRadius: 3, background: C.inputBorder, overflow: 'hidden' }}>
        <div style={{ width: `${completude.pct}%`, height: '100%', background: corCompl(completude.pct) }} />
      </div>
      <div style={{ fontSize: 12, color: C.subtle, marginTop: 7, lineHeight: 1.45 }}>
        {completude.falta.length === 0 ? 'Nada pendente para emitir.' : <>Falta: {completude.falta.join(', ')}.</>}
      </div>
    </div>
  );
  const fieldsOf = (sec: string) => module.fields.filter((f) => (f.section || 'Dados') === sec && isVisible(f));

  return (
    // 26/11/2026 — padrão do dono: cabeçalho FIXO no topo e só o grid rola, com os títulos das colunas presos.
    <div className="id-raiz idc-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg">
        <header className="idm-hero">
          {module.heroImg && <img src={`/cadastros-hero/${module.heroImg}`} alt="" aria-hidden />}
          <div className="idm-veu" aria-hidden />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Cadastros</div>
              <h1>{module.title}</h1>
              {module.descricao && <p>{module.descricao}</p>}
            </div>
            <div className="idm-hero__botoes">
              <button className="id-btn id-btn--acao" data-atalho="novo" onClick={() => openForm(module.emptyForm())}>+ {module.feminino ? 'Nova' : 'Novo'} {module.singular}</button>
            </div>
          </div>
        </header>

        {/* Barra de busca e filtros */}
        <div className="idc-barra">
          <div style={{ position: 'relative', flex: '1 1 260px', minWidth: 200 }}>
            <svg {...svg} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: C.subtle }}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
            <input data-atalho="busca" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar em ${module.title.toLowerCase()}…`} aria-label="Buscar" style={{ ...inputCss, paddingLeft: 34, height: 36 }} />
          </div>
          {temSituacao && (
            <div role="group" aria-label="Filtrar por situação" style={{ flex: 'none', display: 'flex', gap: 6 }}>
              {(['todos', 'ativo', 'inativo'] as const).map((s) => (
                <button key={s} type="button" className="id-pil" aria-pressed={situacao === s} onClick={() => setSituacao(s)} style={{ textTransform: 'capitalize' }}>{s}</button>
              ))}
            </div>
          )}
        </div>

        {/* Tabela — só ela rola */}
        <div className="idm-corpo">
          <div className="id-cartao idm-quadro idc-quadro">
            <DataGrid
              columns={module.columns} rows={visiveis} rowKey={(r: any) => r.id} loading={loading} fill
              onRowClick={(r: any) => setSelId(r.id)} selectedKey={selId}
              actionsWidth={190}
              acoes={(row: any) => [
                { titulo: 'Editar', icone: IcoEditar, onClick: () => { setSelId(row.id); openForm(module.toForm(row)); } },
                { titulo: 'Excluir', tom: 'risco', icone: IcoExcluir, confirmar: 'Excluir?', onClick: () => del(row) },
              ]}
            />
            <div className="idm-rodape">
              <span>{loading ? 'carregando…' : <><b>{visiveis.length}</b> {visiveis.length === 1 ? 'registro' : 'registros'}</>}</span>
              <span>Clique no título para ordenar · arraste a borda para ajustar a largura</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Editor ── */}
      {form && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', overflowY: 'auto' }}>
          <div style={{ minHeight: '100%', display: 'flex', alignItems: sectioned ? 'flex-start' : 'center', justifyContent: 'center', padding: '36px 16px' }}>
            <div className="idc-janela" style={{ width: '100%', maxWidth: sectioned ? 900 : 720, margin: 'auto', background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, overflow: 'hidden', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${C.accent},var(--id-teal-marca),${C.border})` }} />
              {/* header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '16px 20px', borderBottom: `1px solid ${C.border}`, background: 'linear-gradient(90deg, var(--id-petroleo) 0%, var(--id-cartao) 75%)' }}>
                <div>
                  <div style={{ ...labelCss, marginBottom: 2 }}>{form.id ? `Editar ${module.singular}` : 'Novo cadastro'}</div>
                  <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--id-f-titulo)', color: 'var(--id-forte)' }}>{form.razao_social || form.nome || form.placa || form[module.fields[0].name] || `${module.feminino ? 'Nova' : 'Novo'} ${module.singular}`}</div>
                </div>
                <button className="id-btn id-btn--sec id-btn--compacto" onClick={() => setForm(null)}>Fechar (Esc) ×</button>
              </div>

              {sectioned ? (
                <div className="idc-secoes">
                  {/* rail de seções */}
                  <div className="idc-trilho">
                    <div style={{ ...labelCss, marginBottom: 10 }}>Seções</div>
                    {secs.map((s, i) => {
                      const on = i === active; const fs = fieldsOf(s);
                      return (
                        <div key={s} onClick={() => setActive(i)} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px', borderRadius: 9, cursor: 'pointer', marginBottom: 2, background: on ? C.accentSoft : 'transparent', borderLeft: `2px solid ${on ? C.accent : 'transparent'}` }}>
                          <span style={{ width: 18, height: 18, borderRadius: 9, display: 'grid', placeItems: 'center', fontSize: 12, fontFamily: mono, fontWeight: 700, background: on ? C.accent : 'transparent', color: on ? '#04231b' : C.subtle, border: on ? 'none' : `1px solid ${C.border}` }}>{i + 1}</span>
                          <span style={{ flex: 1, fontSize: 13, color: on ? C.text : C.muted, fontWeight: on ? 600 : 400 }}>{s}</span>
                          <span style={{ fontSize: 12, fontFamily: mono, color: C.subtle }}>{filled(fs)}/{fs.length}</span>
                        </div>
                      );
                    })}
                    {completude && <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid var(--ae-hairline)` }}>{completudeJsx}</div>}
                    {ficha && (
                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid var(--ae-hairline)`, fontSize: 12, lineHeight: 1.5 }} aria-label="Cartão da Receita Federal">
                        <div style={{ ...labelCss, marginBottom: 6 }}>Receita Federal</div>
                        {ficha.situacao && (
                          <span style={{ display: 'inline-block', marginBottom: 6, padding: '2px 8px', borderRadius: 6, fontWeight: 700, fontSize: 12, border: '1px solid currentColor',
                            color: /ativa/i.test(ficha.situacao) ? C.accent : C.warn }}>{ficha.situacao}</span>
                        )}
                        {([
                          ['Porte', ficha.porte],
                          ['Abertura', ficha.abertura ? ficha.abertura.split('-').reverse().join('/') : ''],
                          ['Capital', ficha.capital != null ? ficha.capital.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : ''],
                          ['Natureza', ficha.natureza],
                          ['CNAE', ficha.cnae],
                        ] as const).filter(([, v]) => v).map(([k, v]) => (
                          <div key={k} style={{ display: 'flex', gap: 6, color: C.muted }}>
                            <span style={{ color: C.subtle, minWidth: 54 }}>{k}</span><span style={{ fontFamily: mono, wordBreak: 'break-word' }}>{v}</span>
                          </div>
                        ))}
                        <div style={{ color: C.subtle, marginTop: 5 }}>Dado público da Receita; confira antes de salvar.</div>
                      </div>
                    )}
                    <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid var(--ae-hairline)`, fontSize: 12, color: C.subtle, lineHeight: 1.5 }}>Campos com <span style={{ color: C.warn }}>*</span> são obrigatórios. Em rascunho até Salvar.</div>
                  </div>
                  {/* seção ativa */}
                  <div style={{ flex: 1, padding: 20, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
                      <div><div style={{ ...labelCss, marginBottom: 2 }}>Seção {active + 1}</div><div style={{ fontSize: 17, fontWeight: 700 }}>{secs[active]}</div></div>
                      <span style={{ fontSize: 12, color: C.subtle }}>{fieldsOf(secs[active]).length} campos · {filled(fieldsOf(secs[active]))} preenchidos</span>
                    </div>
                    <div className="idc-grade" style={{ gap: 13 }}>{fieldsOf(secs[active]).map(renderCell)}</div>
                    {erro && <div role="alert" style={{ ...caixaErro, marginTop: 14 }}>⚠ {erro}</div>}
                  </div>
                </div>
              ) : (
                <div style={{ padding: 20 }}>
                  {secs.map((s) => (
                    <div key={s} style={{ marginBottom: 16 }}>
                      <div style={{ ...labelCss, color: C.accent, marginBottom: 10 }}>{s}</div>
                      <div className="idc-grade" style={{ gap: 12 }}>{fieldsOf(s).map(renderCell)}</div>
                    </div>
                  ))}
                  {completude && <div style={{ marginTop: 4, paddingTop: 12, borderTop: `1px solid var(--ae-hairline)` }}>{completudeJsx}</div>}
                  {erro && <div role="alert" style={{ ...caixaErro, marginBottom: 8 }}>⚠ {erro}</div>}
                </div>
              )}

              {/* footer */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', borderTop: `1px solid ${C.border}`, gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 12, color: C.accent, background: C.accentSoft, border: `1px solid ${C.accentEdge}`, padding: '3px 9px', borderRadius: 6 }}>● rascunho</span>
                  {sectioned && <>
                    <button className="id-btn id-btn--sec id-btn--compacto" onClick={() => setActive((a) => Math.max(0, a - 1))} disabled={active === 0}>← Anterior</button>
                    <button className="id-btn id-btn--sec id-btn--compacto" onClick={() => setActive((a) => Math.min(secs.length - 1, a + 1))} disabled={active === secs.length - 1}>Próxima →</button>
                  </>}
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button data-atalho="fechar" className="id-btn id-btn--sec" onClick={() => setForm(null)}>Cancelar</button>
                  {!form.id && <button className="id-btn id-btn--sec" onClick={() => save(true)} disabled={saving} style={{ color: C.accent, borderColor: C.accentEdge }}>Salvar e adicionar outro</button>}
                  <button data-atalho="salvar" className="id-btn id-btn--acao" onClick={() => save(false)} disabled={saving}>{saving ? 'Salvando…' : `Salvar ${module.singular}`}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div style={{ position: 'fixed', bottom: 22, left: '50%', transform: 'translateX(-50%)', zIndex: 70, background: 'var(--id-cartao-2)', border: `1px solid ${C.border}`, color: C.text, padding: '11px 18px', borderRadius: 11, fontSize: 13, fontFamily: mono }}>{toast}</div>}
    </div>
  );
}
