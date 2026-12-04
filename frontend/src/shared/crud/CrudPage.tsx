import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import type { CrudModule, CrudField, CrudOption } from './CrudModule';
import { FotoHero } from '@/shared/components/FotoHero';
import { useAbaAtiva } from '@/shared/components/layout/abas/abaAtiva';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

const mono = "'IBM Plex Mono',monospace";
const C = {
  panel: 'var(--ae-panel-solid, #06243c)', border: 'var(--ae-border)', text: 'var(--ae-text)',
  muted: 'var(--ae-text-muted)', subtle: 'var(--ae-text-subtle)',
  accent: 'var(--ae-accent)', accentBright: 'var(--ae-accent-bright)',
  accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))', accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', warn: 'var(--ae-warning)', elev: 'rgba(255,255,255,0.05)',
};
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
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
  const [asyncRows, setAsyncRows] = useState<Record<string, any[]>>({}); // chave = optionsUrl
  const [active, setActive] = useState(0);
  const [toast, setToast] = useState('');
  const [pwShow, setPwShow] = useState<Record<string, boolean>>({});   // password: olho
  const [confirms, setConfirms] = useState<Record<string, string>>({}); // password: confirmar
  // grid: ordenação (clique no header) + largura ajustável (arrastar a borda) — padrão DS
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const resizing = useRef<{ key: string; startX: number; startW: number } | null>(null);

  const toggleSort = (key: string) =>
    setSort((s) => (s?.key === key ? (s.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' }));

  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement;
    resizing.current = { key, startX: e.clientX, startW: th.offsetWidth };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const r = resizing.current; if (!r) return;
      const w = Math.max(60, r.startW + (e.clientX - r.startX));
      setWidths((prev) => ({ ...prev, [r.key]: w }));
    };
    const up = () => { resizing.current = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, []);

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

  // Esc fecha (intencional). Clique fora NÃO fecha (evita perder dados).
  const abaAtiva = useAbaAtiva();   // Esc só vale na aba que está na frente
  useEffect(() => {
    if (!form || !abaAtiva) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setForm(null); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [form, abaAtiva]);

  const openForm = (data: Record<string, any>) => { setErro(''); setActive(0); setPwShow({}); setConfirms({}); setForm(data); };
  const set = (name: string, value: any) => setForm((f) => ({ ...(f || {}), [name]: value }));
  const onField = (f: CrudField, raw: string) => set(f.name, f.mask ? module.applyMask(f, raw) : raw);
  const runLookup = async (f: CrudField) => {
    if (!form) return;
    setLookupField(f.name);
    try {
      const p = f.mask === 'cnpj' ? await module.lookupCnpj(form[f.name] || '') : f.mask === 'cep' ? await module.lookupCep(form[f.name] || '') : null;
      if (p) setForm((cur) => ({ ...(cur || {}), ...p }));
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

  const del = async (row: any) => {
    if (!confirm(`Excluir "${row[module.fields[0].name] || row.id}"?`)) return;
    await api.delete(`${ep}/${row.id}`); await load();
  };

  const filled = (fs: CrudField[]) => fs.filter((f) => isFilled(form?.[f.name])).length;

  // 26/11/2026 — largura pelo CONTEÚDO (mesma regra do DataGrid): coluna curta (placa, tipo, situação) ganha a
  // largura que precisa; coluna longa (nome, proprietário) divide o resto. Antes todas dividiam por igual.
  const estimada = useMemo(() => {
    const est: Record<string, number> = {};
    for (const c of module.columns as any[]) {
      let max = String(c.label || '').length * 1.15 + 2;
      for (const r of rows.slice(0, 300)) {
        const v = (r as any)[c.key];
        if (v == null) continue;
        const t = String(v);
        const n = /^\d{4}-\d{2}-\d{2}/.test(t) ? 10 : t.length;
        if (n > max) max = n;
      }
      est[c.key] = Math.min(480, Math.max(72, Math.round((max + 3) * 7.4 + 28)));
    }
    return est;
  }, [module.columns, rows]);
  const larguraCol = (k: string): number | undefined => widths[k] ?? ((estimada[k] ?? 999) <= 170 ? estimada[k] : undefined);

  const temSituacao = module.fields.some((f) => f.name === 'ativo');
  const visiveis = useMemo(
    () => (situacao === 'todos' ? rows : rows.filter((r) => (situacao === 'ativo' ? r.ativo !== false : r.ativo === false))),
    [rows, situacao],
  );
  const sortedRows = useMemo(() => {
    if (!sort) return visiveis;
    const { key, dir } = sort, m = dir === 'asc' ? 1 : -1;
    return [...visiveis].sort((a, b) => {
      const av = a[key], bv = b[key];
      if (av == null || av === '') return 1;
      if (bv == null || bv === '') return -1;
      const na = Number(av), nb = Number(bv);
      if (!isNaN(na) && !isNaN(nb) && String(av).trim() !== '' && String(bv).trim() !== '') return (na - nb) * m;
      return String(av).localeCompare(String(bv), 'pt-BR', { numeric: true, sensitivity: 'base' }) * m;
    });
  }, [visiveis, sort]);

  const labelCss: React.CSSProperties = { fontFamily: mono, fontSize: 10, textTransform: 'uppercase', letterSpacing: '.07em', color: C.subtle, display: 'block', marginBottom: 6 };
  const inputCss: React.CSSProperties = { width: '100%', boxSizing: 'border-box', background: C.input, border: `1px solid ${C.border}`, borderRadius: 9, color: C.text, fontSize: 12.5, padding: '9px 11px', outline: 'none' };
  const btnGhost: React.CSSProperties = { background: 'transparent', border: `1px solid ${C.border}`, color: C.muted, borderRadius: 9, padding: '8px 14px', fontSize: 12, cursor: 'pointer' };
  const btnPrimary: React.CSSProperties = { border: 'none', borderRadius: 9, padding: '9px 18px', cursor: 'pointer', color: '#fff', fontWeight: 600, fontSize: 12.5, background: 'linear-gradient(135deg,#19B682,#107DC2)' };

  const renderControl = (f: CrudField) => {
    const v = form?.[f.name];
    if (f.type === 'switch') {
      return (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.muted, fontSize: 12, padding: '8px 0' }}>
          <input type="checkbox" checked={!!v} onChange={(e) => set(f.name, e.target.checked)} /> {v ? 'Ativo' : 'Inativo'}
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
          {help && <div style={{ fontSize: 10.5, color: C.subtle, marginTop: 5, lineHeight: 1.4 }}>{help}</div>}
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
                    background: on ? 'var(--ae-accent-soft, rgba(25,182,130,.14))' : 'transparent',
                    border: `1px solid ${on ? 'var(--ae-accent-edge, rgba(25,182,130,.45))' : C.border}`, color: on ? C.text : C.muted }}>
                  {o.icon && <svg aria-hidden viewBox="0 0 64 32" width="64" height="32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: o.icon }} />}
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{o.label}</span>
                  {o.help && <span style={{ fontSize: 10.5, color: C.subtle, lineHeight: 1.35 }}>{o.help}</span>}
                </button>
              );
            })}
          </div>
          {!conhecido && (
            <div style={{ fontSize: 10.5, color: C.warn, marginTop: 6, lineHeight: 1.4 }}>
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
              style={{ flex: 'none', width: 42, border: `1px solid ${C.border}`, background: 'transparent', color: C.muted, borderRadius: 9, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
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
    if (f.mask === 'cnpj' || f.mask === 'cep') {
      return (
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={v ?? ''} placeholder={f.placeholder} maxLength={f.maxLength} onChange={(e) => onField(f, e.target.value)} onBlur={() => runLookup(f)} style={{ ...inputCss, fontFamily: mono }} />
          <button type="button" onClick={() => runLookup(f)} disabled={lookupField === f.name} title="Buscar dados"
            style={{ flex: 'none', width: 42, border: `1px solid ${C.border}`, background: 'rgba(16,125,194,.14)', color: 'var(--ae-info)', borderRadius: 9, cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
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
          {pwEdit && <span style={{ textTransform: 'none', letterSpacing: 0, color: C.subtle, fontSize: 9.5 }}>deixe em branco para manter</span>}
        </label>
        {renderControl(f)}
        {(f.hint || f.hintLink) && (
          <div style={{ fontSize: 10.5, color: C.subtle, marginTop: 5, lineHeight: 1.4 }}>
            {typeof f.hint === 'function' ? f.hint(form?.[f.name], form) : f.hint}
            {f.hintLink && <> <a href={f.hintLink.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ae-info)' }}>{f.hintLink.label} ↗</a></>}
          </div>
        )}
      </div>
    );
  };

  const fieldsOf = (sec: string) => module.fields.filter((f) => (f.section || 'Dados') === sec && isVisible(f));

  return (
    // 26/11/2026 — padrão do dono: cabeçalho FIXO no topo (mesmo hero do MIC/CRT) e só o grid rola, com a
    // linha de títulos das colunas presa (sticky). Antes a página inteira rolava e o cabeçalho sumia.
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0, color: C.text }}>
      {/* Cabeçalho — padrão RepOne v2 (Cadastro de Clientes): foto escura + degradê, sobretítulo, título grande,
          frase curta e o botão de novo à direita. Sem foto no módulo = fundo navy quadriculado. */}
      <div style={{ position: 'relative', overflow: 'hidden', flex: 'none', background: '#06243C', backgroundImage: module.heroImg ? undefined : GRID_BG, borderBottom: '1px solid rgba(255,255,255,.1)' }}>
        {module.heroImg && <FotoHero img={module.heroImg} />}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14, padding: '22px 28px 16px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: mono, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em', color: 'rgba(255,255,255,.65)' }}>
              <span aria-hidden style={{ width: 4, height: 4, borderRadius: 2, background: '#FFD200' }} />Cadastros
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 32, fontWeight: 600, lineHeight: 1.05, letterSpacing: '-.02em', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{module.title}</h1>
            {module.descricao && <p style={{ margin: '5px 0 0', fontSize: 13, color: 'rgba(255,255,255,.75)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{module.descricao}</p>}
          </div>
          <button onClick={() => openForm(module.emptyForm())} style={{ ...btnPrimary, flex: 'none', height: 40, padding: '0 18px', fontSize: 13.5, background: '#FFD200', color: '#1E2D3D', whiteSpace: 'nowrap', boxShadow: '0 8px 20px rgba(0,0,0,.3)' }}>+ Novo {module.singular}</button>
        </div>
      </div>

      {/* Barra de busca e filtros */}
      <div style={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '10px 28px', borderBottom: `1px solid ${C.border}`, background: 'var(--ae-panel)' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', minWidth: 200 }}>
          <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: C.subtle }}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar em ${module.title.toLowerCase()}…`} aria-label="Buscar" style={{ ...inputCss, paddingLeft: 34, height: 36 }} />
        </div>
        <span style={{ flex: 'none', fontFamily: mono, fontSize: 12, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 7, padding: '3px 9px', fontVariantNumeric: 'tabular-nums' }}>
          {loading ? 'carregando…' : `${visiveis.length} registro${visiveis.length === 1 ? '' : 's'}`}
        </span>
        {temSituacao && (
          <div role="tablist" aria-label="Filtrar por situação" style={{ flex: 'none', display: 'flex', gap: 3, padding: 3, border: `1px solid ${C.border}`, borderRadius: 8 }}>
            {(['todos', 'ativo', 'inativo'] as const).map((s) => (
              <button key={s} role="tab" aria-selected={situacao === s} onClick={() => setSituacao(s)}
                style={{ border: 'none', cursor: 'pointer', borderRadius: 6, padding: '5px 12px', fontSize: 12, fontWeight: 600, textTransform: 'capitalize', background: situacao === s ? 'rgba(255,255,255,.12)' : 'transparent', color: situacao === s ? C.text : C.muted }}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tabela — só ela rola */}
      <div style={{ padding: '14px 28px 24px', flex: 1, minHeight: 0, display: 'flex' }}>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 14, overflow: 'hidden', background: 'var(--ae-panel)', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          {/* 26/11/2026: largura mínima por coluna (160 px, ou a que o usuário arrastou) + ações — com muitas colunas a
              tabela rola na horizontal em vez de espremer todas até cortar o texto (mesma regra do DataGrid). */}
          <table style={{ width: '100%', minWidth: module.columns.reduce((t: number, c: any) => t + (larguraCol(c.key) ?? 180), 0) + 172, borderCollapse: 'collapse', fontSize: 12.5, tableLayout: 'fixed' }}>
            <thead>
              <tr>
                {module.columns.map((col) => {
                  const on = sort?.key === col.key;
                  return (
                    <th key={col.key} style={{ padding: 0, borderBottom: `1px solid ${C.border}`, borderRight: `1px solid var(--ae-grid, rgba(174,191,206,.07))`, position: 'sticky', top: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)', width: larguraCol(col.key) }}>
                      <div onClick={() => toggleSort(col.key)} title="Ordenar"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: col.align === 'right' ? 'flex-end' : 'flex-start', gap: 5, padding: '11px 14px', cursor: 'pointer', userSelect: 'none', fontFamily: mono, fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '.08em', color: on ? C.text : C.subtle }}>
                        {col.label}<span style={{ color: C.accentBright, fontSize: 10, width: 8 }}>{on ? (sort!.dir === 'asc' ? '▲' : '▼') : ''}</span>
                      </div>
                      <span onMouseDown={(e) => startResize(col.key, e)} title="Ajustar largura"
                        style={{ position: 'absolute', right: 0, top: 7, bottom: 7, width: 8, cursor: 'col-resize' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = C.accentEdge)}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')} />
                    </th>
                  );
                })}
                <th style={{ borderBottom: `1px solid ${C.border}`, width: 172, position: 'sticky', top: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)' }} />
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={module.columns.length + 1} style={{ padding: 24, color: C.subtle, textAlign: 'center' }}>Carregando…</td></tr>}
              {!loading && sortedRows.length === 0 && <tr><td colSpan={module.columns.length + 1} style={{ padding: 24, color: C.subtle, textAlign: 'center' }}>Nenhum registro.</td></tr>}
              {!loading && sortedRows.map((row) => (
                <tr key={row.id} style={{ borderBottom: '1px solid var(--ae-hairline, rgba(174,191,206,.08))' }}>
                  {module.columns.map((col) => (
                    <td key={col.key} title={typeof row[col.key] === 'string' && String(row[col.key]).length > 14 ? String(row[col.key]) : undefined} style={{ padding: '11px 14px', textAlign: col.align || 'left', color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', borderRight: `1px solid var(--ae-grid, rgba(174,191,206,.06))` }}>
                      {col.render ? col.render(row) : (row[col.key] ?? '—')}
                    </td>
                  ))}
                  <td style={{ padding: '8px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button onClick={() => openForm(module.toForm(row))} style={{ ...btnGhost, padding: '6px 11px', fontSize: 11 }}>Editar</button>
                    <button onClick={() => del(row)} style={{ ...btnGhost, padding: '6px 11px', fontSize: 11, color: C.warn, marginLeft: 6 }}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {/* ── Editor ── */}
      {form && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(2px)', overflowY: 'auto' }}>
          <div style={{ minHeight: '100%', display: 'flex', alignItems: sectioned ? 'flex-start' : 'center', justifyContent: 'center', padding: '36px 16px' }}>
            <div style={{ width: '100%', maxWidth: sectioned ? 900 : 720, margin: 'auto', background: C.panel, border: `1px solid ${C.border}`, borderRadius: 16, overflow: 'hidden', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${C.accentBright},${C.accent},${C.border})` }} />
              {/* header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: `1px solid ${C.border}` }}>
                <div>
                  <div style={{ fontSize: 9.5, fontFamily: mono, color: C.subtle, textTransform: 'uppercase', letterSpacing: '.12em' }}>{form.id ? `Editar ${module.singular}` : 'Novo cadastro'}</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{form[module.fields[0].name] || `Novo ${module.singular}`}</div>
                </div>
                <button onClick={() => setForm(null)} style={{ ...btnGhost, padding: '6px 12px', fontSize: 11 }}>Fechar (Esc) ×</button>
              </div>

              {sectioned ? (
                <div style={{ display: 'flex', alignItems: 'stretch', minHeight: 320 }}>
                  {/* rail de seções */}
                  <div style={{ flex: '0 0 210px', borderRight: `1px solid ${C.border}`, padding: 16 }}>
                    <div style={{ fontSize: 9.5, fontFamily: mono, color: C.subtle, textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 10 }}>Seções</div>
                    {secs.map((s, i) => {
                      const on = i === active; const fs = fieldsOf(s);
                      return (
                        <div key={s} onClick={() => setActive(i)} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px', borderRadius: 9, cursor: 'pointer', marginBottom: 2, background: on ? C.accentSoft : 'transparent', borderLeft: `2px solid ${on ? C.accent : 'transparent'}` }}>
                          <span style={{ width: 18, height: 18, borderRadius: 9, display: 'grid', placeItems: 'center', fontSize: 10, fontFamily: mono, fontWeight: 700, background: on ? C.accent : 'transparent', color: on ? '#04231b' : C.subtle, border: on ? 'none' : `1px solid ${C.border}` }}>{i + 1}</span>
                          <span style={{ flex: 1, fontSize: 12.5, color: on ? C.text : C.muted, fontWeight: on ? 600 : 400 }}>{s}</span>
                          <span style={{ fontSize: 9, fontFamily: mono, color: C.subtle }}>{filled(fs)}/{fs.length}</span>
                        </div>
                      );
                    })}
                    <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid var(--ae-hairline, rgba(174,191,206,.08))`, fontSize: 10.5, color: C.subtle, lineHeight: 1.5 }}>Campos com <span style={{ color: C.warn }}>*</span> são obrigatórios. Em rascunho até Salvar.</div>
                  </div>
                  {/* seção ativa */}
                  <div style={{ flex: 1, padding: 20, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
                      <div><div style={{ fontSize: 9.5, fontFamily: mono, color: C.subtle, textTransform: 'uppercase', letterSpacing: '.1em' }}>Seção {active + 1}</div><div style={{ fontSize: 17, fontWeight: 700 }}>{secs[active]}</div></div>
                      <span style={{ fontSize: 11, fontFamily: mono, color: C.subtle }}>{fieldsOf(secs[active]).length} campos · {filled(fieldsOf(secs[active]))} preenchidos</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,1fr)', gap: 13 }}>{fieldsOf(secs[active]).map(renderCell)}</div>
                    {erro && <div style={{ marginTop: 14, padding: 11, color: C.warn, fontSize: 12, border: `1px solid ${C.border}`, borderRadius: 10 }}>⚠ {erro}</div>}
                  </div>
                </div>
              ) : (
                <div style={{ padding: 20 }}>
                  {secs.map((s) => (
                    <div key={s} style={{ marginBottom: 16 }}>
                      <div style={{ ...labelCss, color: C.accentBright, marginBottom: 10 }}>{s}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,1fr)', gap: 12 }}>{fieldsOf(s).map(renderCell)}</div>
                    </div>
                  ))}
                  {erro && <div style={{ padding: 11, color: C.warn, fontSize: 12, border: `1px solid ${C.border}`, borderRadius: 10, marginBottom: 8 }}>⚠ {erro}</div>}
                </div>
              )}

              {/* footer */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px', borderTop: `1px solid ${C.border}`, gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 10, fontFamily: mono, color: C.accentBright, background: C.accentSoft, border: `1px solid ${C.accentEdge}`, padding: '3px 9px', borderRadius: 6 }}>● rascunho</span>
                  {sectioned && <>
                    <button onClick={() => setActive((a) => Math.max(0, a - 1))} disabled={active === 0} style={{ ...btnGhost, padding: '8px 12px', fontSize: 11, opacity: active === 0 ? 0.4 : 1 }}>← Anterior</button>
                    <button onClick={() => setActive((a) => Math.min(secs.length - 1, a + 1))} disabled={active === secs.length - 1} style={{ ...btnGhost, padding: '8px 12px', fontSize: 11, opacity: active === secs.length - 1 ? 0.4 : 1 }}>Próxima →</button>
                  </>}
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setForm(null)} style={btnGhost}>Cancelar</button>
                  {!form.id && <button onClick={() => save(true)} disabled={saving} style={{ ...btnGhost, color: C.accentBright, borderColor: C.accentEdge }}>Salvar e adicionar outro</button>}
                  <button onClick={() => save(false)} disabled={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{saving ? 'Salvando…' : `Salvar ${module.singular}`}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div style={{ position: 'fixed', bottom: 22, left: '50%', transform: 'translateX(-50%)', zIndex: 70, background: C.elev, border: `1px solid ${C.border}`, color: C.text, padding: '11px 18px', borderRadius: 11, fontSize: 13, fontFamily: mono }}>{toast}</div>}
    </div>
  );
}
