import { useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import '@/shared/styles/identidade.css';

// Revisão dos proprietários (27/11/2026). O que a criação do cadastro de proprietários NÃO decidiu sozinha — grafias
// diferentes do mesmo dono, tipo legado ("0" do Delphi, "TAC" sem dizer qual), cidade/país/IE/documento divergentes — e
// o que TRAVA o MDF-e (dono de terceiro sem tipo ou sem RNTRC). O operador escolhe; grava no dono e vale para todos os
// veículos dele. O sistema nunca escolhe por ele.

// 11/12/2026 — identidade nova (`.id-raiz`), classes `idm-`/`idc-`/`idl-` de identidade.css.
const G = {
  border: 'var(--id-borda)', text: 'var(--id-texto)', muted: 'var(--id-texto-3)',
  aviso: 'var(--id-aviso)', ok: 'var(--id-ok)', red: 'var(--id-risco)', info: 'var(--id-nevoa)',
  accentSoft: 'var(--ae-accent-soft)', accentEdge: 'var(--ae-accent-edge)',
};
const mono = 'var(--id-f-tecnica)';

const TITULO: Record<string, string> = {
  tp_prop: 'Tipo do proprietário', rntrc: 'RNTRC', nome: 'Nome / razão social', documento: 'Formato do documento',
  cidade: 'Cidade', pais: 'País', ie: 'Inscrição Estadual', uf: 'UF', endereco: 'Endereço (dono estrangeiro)',
};
const ORDEM = ['tp_prop', 'rntrc', 'nome', 'documento', 'ie', 'uf', 'cidade', 'pais', 'endereco'];
const TIPOS = [
  { v: '0', t: 'TAC agregado', d: 'Caminhoneiro autônomo que roda com exclusividade para um transportador.' },
  { v: '1', t: 'TAC independente', d: 'Caminhoneiro autônomo que faz frete avulso, para quem contratar.' },
  { v: '2', t: 'Empresa ou cooperativa', d: 'Transportadora (ETC, com CNPJ) ou cooperativa (CTC).' },
];
const TP_LABEL: Record<string, string> = { '0': 'TAC agregado', '1': 'TAC independente', '2': 'Empresa/cooperativa' };

export function RevisaoProprietariosPage() {
  const [dados, setDados] = useState<{ donos: any[]; resumo: any } | null>(null);
  const [erro, setErro] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [soMdfe, setSoMdfe] = useState(true);
  const [busca, setBusca] = useState('');
  const [paises, setPaises] = useState<{ value: number; label: string }[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  function carregar(manter?: string | null) {
    api.get('/cadastros/proprietarios/revisao')
      .then((r) => {
        const d = r.data.data; setDados(d); setErro('');
        const ainda = manter && d.donos.some((x: any) => x.id === manter);
        setSel(ainda ? manter! : (d.donos[0]?.id ?? null));
      })
      .catch((e) => setErro(e?.response?.data?.message || 'Não foi possível carregar a revisão.'));
  }
  useEffect(() => { carregar(); api.get('/ref/paises').then((r) => setPaises(r.data.data || [])).catch(() => {}); }, []);
  useRecarregarAoVoltar(() => carregar(sel));

  const lista = useMemo(() => {
    const q = busca.trim().toUpperCase(); const qd = q.replace(/[^0-9A-Z]/g, '');
    return (dados?.donos || []).filter((d) => (!soMdfe || d.trava_mdfe)
      && (!q || String(d.nome).toUpperCase().includes(q) || (qd && String(d.doc_chave).includes(qd)) || (d.placas || []).some((p: string) => p.replace(/[^0-9A-Z]/g, '').includes(qd || q))));
  }, [dados, soMdfe, busca]);
  const atual = (dados?.donos || []).find((d) => d.id === sel) || null;

  async function resolver(campo: string, valor: any) {
    if (!atual) return;
    setMsg(null);
    try {
      const r = await api.post(`/cadastros/proprietarios/${atual.id}/resolver`, { campo, valor });
      setMsg({ ok: true, t: `${TITULO[campo]}: ${r.data.message}` });
      carregar(atual.id);
    } catch (e: any) { setMsg({ ok: false, t: e?.response?.data?.message || 'Não foi possível gravar.' }); }
  }

  return (
    <div className="id-raiz idc-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg">
      <header className="idm-hero">
        <img src="/cadastros-hero/transportadoras.webp" alt="" aria-hidden />
        <div className="idm-veu" aria-hidden />
        <div className="idm-hero__lin">
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo">Cadastros · Proprietários</div>
            <h1>Revisão dos proprietários</h1>
            <p>O que o sistema não decide sozinho. Cada escolha grava no proprietário e vale para todos os veículos dele.</p>
          </div>
        </div>
      </header>

      <div className="idm-corpo" style={{ flexDirection: 'column', gap: 12 }}>
        {erro && <div style={{ padding: '10px 14px', borderRadius: 10, fontSize: 12.5, background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.red }}>{erro}</div>}
        {dados && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flex: 'none' }}>
            <span style={{ fontSize: 12.5, color: G.text }}><b>{dados.resumo.donos}</b> proprietário(s) com algo a decidir</span>
            <span style={{ fontSize: 12.5, color: dados.resumo.travam_mdfe ? G.aviso : G.muted }}>· <b>{dados.resumo.travam_mdfe}</b> travam o MDF-e</span>
            {dados.resumo.sem_dono > 0 && <span style={{ fontSize: 12, color: G.muted }}>· {dados.resumo.sem_dono} linha(s) de veículos sem nome de dono (completar em Veículos)</span>}
            <span style={{ flex: 1 }} />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: G.text, cursor: 'pointer' }}>
              <input type="checkbox" checked={soMdfe} onChange={(e) => setSoMdfe(e.target.checked)} style={{ accentColor: 'var(--id-teal-marca)' }} /> Só o que trava o MDF-e
            </label>
            <input className="idl-campo" data-atalho="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, documento ou placa" aria-label="Buscar proprietário" style={{ width: 280, maxWidth: '100%' }} />
          </div>
        )}

        <div className="idl-duas">
          {/* Lista de proprietários — rola por dentro */}
          <div className="id-cartao" style={{ overflowY: 'auto', minHeight: 0 }}>
            {!dados && !erro && <div style={{ padding: 14, fontSize: 12.5, color: G.muted }}>Carregando…</div>}
            {dados && lista.length === 0 && (
              <div style={{ padding: 18, fontSize: 12.5, color: G.muted, lineHeight: 1.5 }}>
                {soMdfe ? <>Nenhum proprietário travando o MDF-e{busca ? ' com essa busca' : ''}. Desmarque "Só o que trava o MDF-e" para ver o resto.</> : 'Nada pendente de revisão. ✓'}
              </div>
            )}
            {lista.map((d) => {
              const on = d.id === sel;
              return (
                <button key={d.id} type="button" className="idl-dono" aria-current={on} onClick={() => { setSel(d.id); setMsg(null); }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.nome}</div>
                  <div style={{ fontSize: 12, color: G.muted, marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: mono }}>{d.documento}</span>
                    <span>{d.qtd_veiculos} veículo(s)</span>
                    {d.trava_mdfe && <span style={{ color: G.aviso, fontWeight: 700 }}>trava o MDF-e</span>}
                  </div>
                  <div style={{ fontSize: 12, color: G.muted, marginTop: 3 }}>{Object.keys(d.campos).map((c) => TITULO[c] || c).join(' · ')}</div>
                </button>
              );
            })}
          </div>

          {/* Detalhe do proprietário escolhido — rola por dentro */}
          <div data-form-aba style={{ minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!atual && dados && <div style={{ padding: 18, fontSize: 12.5, color: G.muted }}>Escolha um proprietário na lista.</div>}
            {atual && (
              <>
                <div className="id-cartao" style={{ padding: 14, flex: 'none' }}>
                  <div className="id-titulo" style={{ fontSize: 17, fontWeight: 700, color: '#fff' }}>{atual.nome}</div>
                  <div style={{ fontSize: 12, color: G.muted, marginTop: 3 }}>
                    <span style={{ fontFamily: mono }}>{atual.documento}</span>
                    {' · '}{atual.tp_prop == null ? 'tipo não informado' : TP_LABEL[String(atual.tp_prop)]}
                    {' · RNTRC '}{atual.rntrc || '—'}
                    {atual.eh_emitente && ' · é a própria empresa'}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    {(atual.placas || []).map((p: string) => <span key={p} style={{ fontFamily: mono, fontSize: 12, padding: '2px 7px', borderRadius: 6, border: `1px solid ${G.border}`, color: G.text }}>{p}</span>)}
                  </div>
                </div>
                {msg && <div style={{ padding: '9px 13px', borderRadius: 8, fontSize: 12.5, background: `color-mix(in srgb, ${msg.ok ? G.ok : G.red} 12%, transparent)`, color: msg.ok ? G.ok : G.red }}>{msg.t}</div>}
                {ORDEM.filter((c) => atual.campos[c]).map((c) => (
                  <CartaoCampo key={`${atual.id}-${c}`} campo={c} dono={atual} info={atual.campos[c]} paises={paises} onResolver={resolver} />
                ))}
              </>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

/** Um cartão por decisão. Escopo de módulo (nunca dentro do render — input perderia o foco). */
function CartaoCampo({ campo, dono, info, paises, onResolver }: {
  campo: string; dono: any; info: { opcoes: { valor: string; qtd: number }[]; motivo: string }; paises: { value: number; label: string }[];
  onResolver: (campo: string, valor: any) => Promise<void>;
}) {
  const [escolha, setEscolha] = useState<string>('');
  const [outro, setOutro] = useState('');
  const [busy, setBusy] = useState(false);
  const enviar = async (v: any) => { setBusy(true); await onResolver(campo, v); setBusy(false); };
  const atualDoDono: Record<string, any> = { nome: dono.nome, documento: dono.documento, cidade: dono.cidade, ie: dono.ie, uf: dono.uf, pais: dono.pais_nome, rntrc: dono.rntrc };

  return (
    <div className="id-cartao" style={{ padding: 14, flex: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, color: G.text }}>{TITULO[campo] || campo}</div>
        <div style={{ fontSize: 12, color: G.muted }}>{info.motivo}</div>
      </div>

      {campo === 'tp_prop' && (
        <>
          {info.opcoes.length > 0 && (
            <div style={{ fontSize: 12, color: G.muted, marginTop: 6 }}>
              O cadastro antigo dizia: {info.opcoes.map((o) => `"${o.valor}" em ${o.qtd} veículo(s)`).join(' · ')} — não dá para saber qual é sem você.
            </div>
          )}
          <div role="radiogroup" aria-label="Tipo do proprietário" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8, marginTop: 10 }}>
            {TIPOS.map((t) => (
              <button key={t.v} type="button" className="idl-opcao" role="radio" aria-checked={false} disabled={busy} onClick={() => enviar(t.v)}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{t.t}</span>
                <span style={{ fontSize: 12, color: G.muted, lineHeight: 1.4 }}>{t.d}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {campo === 'rntrc' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}>
          <div style={{ width: 200 }}>
            <span className="idl-rotulo">RNTRC (8 dígitos)</span>
            <input value={outro} onChange={(e) => setOutro(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" aria-label="RNTRC" className="idl-campo" style={{ fontFamily: mono }} />
          </div>
          <button type="button" disabled={busy || outro.length !== 8} onClick={() => enviar(outro)} className="id-btn id-btn--acao">Gravar</button>
          <a href="https://consultapublica.antt.gov.br/Site/ConsultaRNTRC.aspx" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: G.info }}>
            Consultar na ANTT pelo CPF/CNPJ {dono.documento} ↗
          </a>
        </div>
      )}

      {!['tp_prop', 'rntrc'].includes(campo) && (
        <>
          {atualDoDono[campo] != null && <div style={{ fontSize: 12, color: G.muted, marginTop: 6 }}>Hoje no cadastro: <b style={{ color: G.text }}>{String(atualDoDono[campo])}</b></div>}
          <div role="radiogroup" aria-label={TITULO[campo]} style={{ display: 'grid', gap: 6, marginTop: 10 }}>
            {campo !== 'pais' && info.opcoes.map((o) => (
              <label key={o.valor} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 8, cursor: 'pointer',
                border: `1px solid ${escolha === o.valor ? G.accentEdge : G.border}`, background: escolha === o.valor ? G.accentSoft : 'transparent' }}>
                <input type="radio" name={`${dono.id}-${campo}`} checked={escolha === o.valor} onChange={() => { setEscolha(o.valor); setOutro(''); }} />
                <span style={{ flex: 1, fontSize: 12.5, color: G.text, fontFamily: campo === 'documento' || campo === 'ie' ? mono : undefined }}>{o.valor}</span>
                <span style={{ fontSize: 12, color: G.muted }}>{o.qtd} veículo(s)</span>
              </label>
            ))}
            {campo === 'pais' && (
              <>
                {info.opcoes.length > 0 && <div style={{ fontSize: 12, color: G.muted }}>O cadastro antigo dizia: {info.opcoes.map((o) => `"${o.valor}" em ${o.qtd} veículo(s)`).join(' · ')}</div>}
                <select value={escolha} onChange={(e) => setEscolha(e.target.value)} aria-label="País do proprietário" className="idl-campo">
                  <option value="">— escolha o país —</option>
                  {paises.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </>
            )}
            {campo !== 'pais' && campo !== 'documento' && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input value={outro} onChange={(e) => { setOutro(e.target.value); if (e.target.value) setEscolha(''); }} placeholder="… ou digite o valor correto" aria-label={`Outro valor para ${TITULO[campo]}`} className="idl-campo" />
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10 }}>
            <button type="button" disabled={busy || !(outro.trim() || escolha)} onClick={() => enviar(outro.trim() || escolha)}
              className="id-btn id-btn--acao">{busy ? 'Gravando…' : 'Usar este'}</button>
            {campo === 'nome' && String(dono.doc_chave).length === 14 && (
              <a href="https://solucoes.receita.fazenda.gov.br/Servicos/cnpjreva/Cnpjreva_Solicitacao.asp" target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: G.info }}>
                Conferir a razão social na Receita (CNPJ {dono.documento}) ↗
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}
