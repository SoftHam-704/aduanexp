import { useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DueDetail } from '../components/DueWizard';
import { SeloSituacao, situacao, Ambiente, prazoCarga, PRAZO_CARGA_DIAS } from '../components/dueVisual';
import { FotoHero } from '@/shared/components/FotoHero';
import { DataGrid } from '@/shared/components/DataGrid';
import { Placa } from '@/shared/components/Placa';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// DU-E (Declaração Única de Exportação — Siscomex Portal Único). Lista × detalhe (selectedId null = lista);
// modais e subcomponentes SEMPRE no escopo do módulo (nunca definidos dentro do render).
// Identidade visual própria desde 25/11/2026: tudo sob `.id-raiz` (../id-raiz.css, protótipo aprovado em
// DS/AduanExp DU-E Identidade.html). Cor é SINAL: teal = averbada, âmbar = em andamento/atenção, vermelho = recusa.

const G = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)', text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)',
  panelSolid: 'var(--id-cartao)', input: 'var(--ae-input-bg)',
  aviso: 'var(--id-aviso)', ok: 'var(--id-ok)', risco: 'var(--id-risco)', texto2: 'var(--id-texto-2)',
};
const mono = 'var(--id-f-tecnica)';
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};
const lbl: React.CSSProperties = { fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${G.border}`, borderRadius: 10, fontSize: 13, background: G.input, color: G.text, outline: 'none', marginTop: 4 };
/** Janela (modal) na identidade: cartão escuro, borda fina, raio generoso. */
const janela: React.CSSProperties = { background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 14 };
const scrim: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 };

// Traz de volta o número da DU-E que o despachante (ou o exportador) registrou FORA do sistema.
// Só vai para o Hub e o MIC se for de PRODUÇÃO — o checkbox é explícito e desligado por padrão,
// mesma proteção do registro direto (número de treinamento não vale e faria o painel mentir).
function InformarRegistroModal({ alvo, onClose, onSaved }: { alvo: { id: string; processo: string }; onClose: () => void; onSaved: () => void }) {
  const [numero, setNumero] = useState('');
  const [data, setData] = useState('');
  const [producao, setProducao] = useState(false);
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  // "Procurar no Portal" (26/11/2026): acha a DU-E pela chave da NF-e e só traz se as NF-e baterem.
  const [procurando, setProcurando] = useState(false);
  const [achado, setAchado] = useState<{ ok: boolean; texto: string } | null>(null);
  async function procurar() {
    setProcurando(true); setErr(''); setAchado(null);
    try {
      const r = await api.post(`/due/${alvo.id}/procurar-no-portal`);
      const res = r.data?.data?.resultado;
      // Revisão de 26/11/2026 (achado 1): NUNCA pré-preencher o campo manual com um número que o sistema
      // acabou de recusar (várias = pode ser a DU-E cancelada; divergente = NF-e diferentes) — um clique em
      // Salvar levaria o número errado ao processo e ao campo 36 do MIC. O operador digita o que conferir no Portal.
      if (res === 'adotada') { setAchado({ ok: true, texto: r.data?.message || 'DU-E trazida do Portal.' }); setTimeout(onSaved, 1600); return; }
      setAchado({ ok: false, texto: r.data?.message || 'Nada foi trazido.' });
    } catch (e: any) { setErr(e?.response?.data?.message || 'Erro ao procurar no Portal.'); } finally { setProcurando(false); }
  }
  async function salvar() {
    setSv(true); setErr('');
    try { await api.post(`/due/${alvo.id}/informar-registro`, { numero, data_registro: data || undefined, producao }); onSaved(); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Erro ao salvar.'); } finally { setSv(false); }
  }
  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 500, maxWidth: '100%', maxHeight: '100%', overflowY: 'auto', padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div className="id-titulo" style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Informar DU-E registrada — {alvo.processo}</div>
          <div style={{ fontSize: 12.5, color: G.muted, marginTop: 4, lineHeight: 1.5 }}>Use quando o despachante (ou você) registrou a DU-E direto no Portal Único. O número volta para o sistema.</div>
        </div>
        <div className="id-cartao" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, color: G.text, lineHeight: 1.5 }}>
            <b>Procurar e trazer do Portal</b> — o sistema pergunta ao Portal Único pela chave da NF-e desta DU-E e traz o número, a situação e os itens <b>só se as NF-e baterem</b>. Usa o ambiente configurado em Configurações → DU-E.
          </div>
          <button onClick={procurar} disabled={procurando || sv} className="id-btn id-btn--acao" style={{ alignSelf: 'flex-start' }}>{procurando ? 'Procurando…' : 'Procurar e trazer do Portal'}</button>
          {achado && <div style={{ fontSize: 12.5, color: achado.ok ? G.ok : G.aviso, lineHeight: 1.5 }}>{achado.texto}</div>}
        </div>
        <div style={{ fontSize: 12, color: G.muted, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Ou informe o número à mão</div>
        {err && <div style={{ background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.risco, padding: '8px 12px', borderRadius: 10, fontSize: 13 }}>⚠ {err}</div>}
        <label style={lbl}>Número da DU-E<input value={numero} onChange={(e) => setNumero(e.target.value.toUpperCase())} placeholder="26BR0014042272" maxLength={20} style={{ ...inp, fontFamily: mono }} autoFocus /></label>
        <label style={lbl}>Data do registro (opcional)<input type="date" value={data} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setData(e.target.value)} style={inp} /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: G.text, cursor: 'pointer', lineHeight: 1.5 }}>
          <input type="checkbox" checked={producao} onChange={(e) => setProducao(e.target.checked)} style={{ marginTop: 4 }} />
          <span>Registrada no Portal de <b>PRODUÇÃO</b> (não é treinamento/validação). Só assim o número vai para o Hub, o checklist e o campo 36 do MIC.</span>
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button data-atalho="salvar" onClick={salvar} disabled={sv || !numero.trim()} className="id-btn id-btn--acao">{sv ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}

type Filtro = 'todas' | 'rascunho' | 'andamento' | 'averbada' | 'problema';
const FILTROS: { k: Filtro; t: string; cor?: string }[] = [
  { k: 'todas', t: 'Todas' },
  { k: 'rascunho', t: 'Rascunho', cor: 'var(--id-texto-3)' },
  { k: 'andamento', t: 'Aguardando averbação', cor: 'var(--id-aviso)' },
  { k: 'averbada', t: 'Averbadas', cor: 'var(--id-ok)' },
  { k: 'problema', t: 'Com problema', cor: 'var(--id-risco)' },
];
// Faixa de distribuição sob os filtros (ideia do protótipo): quanto da carteira está em cada situação.
const DISTRIB: { k: Exclude<Filtro, 'todas'>; t: string; cor: string }[] = [
  { k: 'problema', t: 'Com problema', cor: 'var(--id-risco)' },
  { k: 'andamento', t: 'Aguardando averbação', cor: 'var(--id-aviso)' },
  { k: 'averbada', t: 'Averbadas', cor: 'var(--id-ok)' },
  { k: 'rascunho', t: 'Rascunho', cor: 'var(--id-texto-3)' },
];
const grupoDe = (d: any): Filtro => {
  const g = situacao(d.status).grupo;
  return g === 'encerrada' ? 'rascunho' : g;   // cancelada conta junto do que não anda (não é "problema")
};
const mesmoMes = (iso: any, ref = new Date()) => { if (!iso) return false; const x = new Date(iso); return x.getFullYear() === ref.getFullYear() && x.getMonth() === ref.getMonth(); };
const diasDesde = (iso: any) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : null);

/** Os quatro números do topo: só DU-E de PRODUÇÃO conta (validação é teste e não vale perante a Receita). */
function Numeros({ rows, crtsSemDue }: { rows: any[]; crtsSemDue: number | null }) {
  const prod = rows.filter((d) => d.ambiente === 'producao');
  const andando = prod.filter((d) => situacao(d.status).grupo === 'andamento');
  const maisAntiga = andando.reduce<string | null>((m, d) => (d.data_registro_iso && (!m || d.data_registro_iso < m) ? d.data_registro_iso : m), null);
  const averbadasMes = prod.filter((d) => situacao(d.status).grupo === 'averbada' && mesmoMes(d.data_averbacao_iso)).length;
  // Valor do mês por moeda (a DU-E é na moeda do processo; sem moeda = BRL). Mostra a maior e avisa se há outras.
  const porMoeda = new Map<string, number>();
  for (const d of prod) if (d.numero && mesmoMes(d.data_registro_iso)) porMoeda.set(d.moeda || 'BRL', (porMoeda.get(d.moeda || 'BRL') || 0) + Number(d.valor || 0));
  const moedas = [...porMoeda.entries()].sort((a, b) => b[1] - a[1]);
  const dias = diasDesde(maisAntiga);
  const aApresentar = prod.map((d) => prazoCarga(d)).filter((p): p is NonNullable<typeof p> => !!p);
  const kpis = [
    { r: 'Aguardando averbação', sup: 'id-sup-papel', cor: 'var(--id-aviso)', v: String(andando.length), a: andando.length ? `a mais antiga registrada há ${dias} dia${dias === 1 ? '' : 's'}` : 'nenhuma em produção (teste não conta)' },
    { r: 'Averbadas no mês', sup: 'id-sup-marca', cor: 'var(--id-ok)', v: String(averbadasMes), a: 'só produção · fecham o fim específico' },
    { r: 'Valor registrado no mês', sup: 'id-sup-meiotom', v: moedas.length ? fmtValor(moedas[0][1], moedas[0][0]) : '—', a: moedas.length > 1 ? `+ ${moedas.length - 1} outra${moedas.length > 2 ? 's' : ''} moeda${moedas.length > 2 ? 's' : ''}` : 'soma das DU-Es registradas' },
    { r: 'CRTs sem DU-E', sup: '', v: crtsSemDue == null ? '—' : String(crtsSemDue), a: 'com NF-e dos últimos 30 dias' },
    { r: `Carga a apresentar (${PRAZO_CARGA_DIAS} d)`, sup: '', cor: aApresentar.some((p) => p.tom === 'risco') ? 'var(--id-risco)' : aApresentar.some((p) => p.tom === 'aviso') ? 'var(--id-aviso)' : 'var(--id-ok)',
      v: String(aApresentar.filter((p) => p.tom !== 'ok').length),
      a: aApresentar.length ? `${aApresentar.length} registrada${aApresentar.length === 1 ? '' : 's'} sem carga · vencem em até 5 dias ou já venceram` : 'nenhuma registrada aguardando a carga' },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, flex: 'none' }}>
      {kpis.map((k, i) => (
        <div key={k.r} className={`id-cartao id-kpi id-sobe ${k.sup}`} style={{ animationDelay: `${i * 40}ms` }}>
          <div className="id-kpi__r">{k.cor && <span className="id-ponto" style={{ color: k.cor, width: 8, height: 8 }} />}{k.r}</div>
          <div className="id-kpi__v" title={k.v}>{k.v}</div>
          <div className="id-kpi__a">{k.a}</div>
        </div>
      ))}
    </div>
  );
}

export function DuePage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null); // null = lista
  const [showNovo, setShowNovo] = useState(false);
  const [informando, setInformando] = useState<{ id: string; processo: string } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [crtsSemDue, setCrtsSemDue] = useState<number | null>(null);

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    api.get('/due').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
    api.get('/due/crts-elegiveis')
      // Só CRT com NF-e dos últimos 30 dias: CRT antigo sem DU-E aqui teve a DU-E feita pelo despachante, fora do sistema.
      .then((r) => setCrtsSemDue((r.data.data || []).filter((g: any) => g.crt_id && g.qtd_nfes > 0 && g.compativel
        && g.ultima_nfe_em && Date.now() - new Date(g.ultima_nfe_em).getTime() <= 30 * 86400000).length))
      .catch(() => setCrtsSemDue(null));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { todas: rows.length, rascunho: 0, andamento: 0, averbada: 0, problema: 0 };
    for (const d of rows) c[grupoDe(d)]++;
    return c;
  }, [rows]);
  const visiveis = filtro === 'todas' ? rows : rows.filter((d) => grupoDe(d) === filtro);

  // Pacote de dados (planilha CSV na ordem das telas do Portal) p/ quem registra a DU-E.
  // Não transmite nada ao Siscomex.
  async function baixarPacote(id: string, nome: string) {
    try {
      const r = await api.get(`/due/${id}/pacote`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data as Blob);
      const a = document.createElement('a');
      a.href = url; a.download = `DUE_${nome}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao gerar o pacote.'); }
  }

  async function excluir(id: string, numero: string | null, processo: string) {
    if (!confirm(`Excluir a DU-E ${processo}${numero ? ` (nº ${numero})` : ' (rascunho)'}?`)) return;
    try { await api.delete(`/due/${id}`); load(); } catch (e: any) { alert(e?.response?.data?.message || 'Erro ao excluir.'); }
  }

  if (selectedId) {
    return (
      <div key="detalhe" data-form-aba className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <DueDetail id={selectedId} onClose={() => { setSelectedId(null); load(); }} />
      </div>
    );
  }

  return (
    <div className="id-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="id-hero idh-topo" style={{ padding: '22px 32px 16px' }}>
        <FotoHero img="due.webp" tom="abismo" />
        <div className="idh-linha" style={{ margin: '0 0', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20 }}>
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo">Exportação · Portal Único Siscomex</div>
            <h1 className="id-titulo-hero">DU-E <span>Declaração Única de Exportação</span></h1>
            <div style={{ fontSize: 13, color: 'var(--id-texto-2)' }}>Do CRT à averbação, com o andamento num lugar só. Uma DU-E por CRT, com todas as NF-e de exportação dele.</div>
          </div>
          <button data-atalho="novo" onClick={() => setShowNovo(true)} className="id-btn id-btn--acao" style={{ flex: 'none' }}><Ico d={I.plus} size={15} /> Nova DU-E</button>
        </div>
        <div style={{ margin: '14px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Filtrar por situação">
            {FILTROS.map((f) => (
              <button key={f.k} className="id-pil" aria-pressed={filtro === f.k} onClick={() => setFiltro(f.k)}>
                {f.cor && <span className="id-ponto" style={{ color: f.cor }} />}{f.t} <span className="id-n">{contagem[f.k]}</span>
              </button>
            ))}
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--id-texto-3)' }}>O Portal é consultado toda manhã às 06:30 · para ver agora, abra a DU-E e use Consultar</span>
        </div>
        {rows.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div role="img" aria-label={`Distribuição das ${rows.length} DU-E por situação`} style={{ display: 'flex', height: 4, borderRadius: 99, overflow: 'hidden', background: 'rgba(255,255,255,.08)' }}>
              {DISTRIB.map((g) => contagem[g.k] > 0 && <div key={g.k} title={`${g.t}: ${contagem[g.k]}`} style={{ flex: contagem[g.k], background: g.cor }} />)}
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 6, fontSize: 12, color: 'var(--id-texto-3)', fontFamily: mono }}>
              {DISTRIB.map((g) => contagem[g.k] > 0 && <span key={g.k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 7, height: 7, borderRadius: 99, background: g.cor, display: 'inline-block' }} />{g.t} ({contagem[g.k]})</span>)}
            </div>
          </div>
        )}
      </div>

      <div style={{ margin: '14px 0 0', padding: '0 32px 20px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Numeros rows={rows} crtsSemDue={crtsSemDue} />
        <div className="id-cartao" style={{ overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={visiveis} loading={loading} rowKey={(d: any) => d.id} fill onRowClick={(d: any) => setSelectedId(d.id)}
            emptyText={filtro === 'todas'
              ? 'Nenhuma DU-E ainda. Clique em “Nova DU-E” para criar um rascunho a partir de um CRT com NF-e 7501 autorizadas.'
              : 'Nenhuma DU-E nesta situação.'}
            columns={[
              { key: 'crt_numero', label: 'CRT', width: 112, mono: true, render: (d: any) => <span style={{ color: G.text }}>{d.crt_numero || '—'}</span> },
              { key: 'qtd_nfes', label: 'NF-e', width: 80, mono: true, align: 'right', render: (d: any) => d.qtd_nfes },
              // Uma DU-E por CRT pode ter 10+ processos — nenhuma largura comporta a lista: mostra o 1º e quantos mais;
              // a lista inteira fica no tooltip (26/11/2026, conferência dos grids).
              { key: 'processo', label: 'Processos', width: 112, mono: true, render: (d: any) => {
                const ps = String(d.processo || '').split(',').map((x) => x.trim()).filter(Boolean);
                if (!ps.length) return '—';
                return <span title={ps.join(', ')}>{ps[0]}{ps.length > 1 && <span style={{ color: 'var(--id-texto-3)' }}> +{ps.length - 1}</span>}</span>;
              } },
              { key: 'cliente_nome', label: 'Importador', render: (d: any) => <span style={{ color: G.text }}>{d.cliente_nome || '—'}</span> },
              { key: 'placas', label: 'Veículo', width: 150, sortValue: (d: any) => (d.placas || [])[0] || '', render: (d: any) => {
                const ps: string[] = d.placas || [];
                if (!ps.length) return <span style={{ color: 'var(--id-texto-3)' }}>—</span>;
                return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} title={ps.join(', ')}><Placa placa={ps[0]} tamanho="p" />{ps.length > 1 && <span style={{ color: 'var(--id-texto-3)', fontFamily: mono, fontSize: 12 }}>+{ps.length - 1}</span>}</span>;
              } },
              // Alerta do Portal (plano 3.2) DENTRO da coluna Nº DU-E: uma coluna própria estourava a lista na tela de
              // 1203 px (revisão 26/11/2026, achado 11). Sinal + texto curto; o detalhe está na faixa do acompanhamento.
              { key: 'numero', label: 'Nº DU-E', width: 150, mono: true,
                sortValue: (d: any) => `${d.alerta_impedido ? 3 : d.alerta_bloqueio ? 2 : d.alerta_exigencia ? 1 : 0}${d.numero || ''}`,
                render: (d: any) => {
                  const al = d.alerta_impedido ? { t: 'Impedida de embarque', c: 'var(--id-risco)' } : d.alerta_bloqueio ? { t: 'Bloqueio no Portal', c: 'var(--id-risco)' }
                    : d.alerta_exigencia ? { t: 'Exigência fiscal ativa', c: 'var(--id-aviso)' } : null;
                  return (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ color: G.text }}>{d.numero || '—'}</span>
                      {al && <span title={al.t} aria-label={`Alerta: ${al.t}`} style={{ color: al.c, fontWeight: 700, fontFamily: 'inherit' }}>⚠</span>}
                    </span>
                  );
                } },
              { key: 'ambiente', label: 'Ambiente', width: 100, render: (d: any) => <Ambiente amb={d.ambiente} compacto /> },
              { key: 'status', label: 'Situação', width: 196, sortValue: (d: any) => situacao(d.status).label, render: (d: any) => <SeloSituacao status={d.status} teste={d.ambiente !== 'producao' && !!d.numero} semSufixo /> },   // neutro em validação; "teste" já está na coluna Ambiente
              { key: 'valor', label: 'Valor', width: 132, mono: true, align: 'right', sortValue: (d: any) => Number(d.valor || 0), render: (d: any) => fmtValor(d.valor, d.moeda || 'BRL') },
              { key: 'prazo_carga', label: 'Prazo da carga', width: 124, mono: true, sortValue: (d: any) => prazoCarga(d)?.restam ?? 9999,
                render: (d: any) => { const p = prazoCarga(d); return p
                  ? <span title={`A DU-E é cancelada pelo Portal se a carga não for apresentada em ${PRAZO_CARGA_DIAS} dias do registro (IN RFB 1702/2017, art. 69). É só um aviso.`}
                      style={{ color: p.tom === 'risco' ? 'var(--id-risco)' : p.tom === 'aviso' ? 'var(--id-aviso)' : 'var(--id-texto-2)', fontWeight: p.tom === 'ok' ? 400 : 700 }}>{p.texto}</span>
                  : <span style={{ color: 'var(--id-texto-3)' }}>—</span>; } },
              { key: 'data_registro', label: 'Registro', width: 100, mono: true, sortValue: (d: any) => d.data_registro_iso || '', render: (d: any) => d.data_registro_iso ? new Date(d.data_registro_iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—' },
            ]}
            actionsWidth={120}
            acoes={(d: any) => [
              ...(!d.numero && ['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status) ? [{ titulo: 'Informar DU-E registrada (pelo despachante ou direto no Portal)', tom: 'ok' as const, icone: <Ico d={I.check} size={15} />, onClick: () => setInformando({ id: d.id, processo: d.crt_numero ? `CRT ${d.crt_numero}` : `processo ${d.processo}` }) }] : []),
              { titulo: 'Baixar pacote de dados (planilha para quem registra a DU-E)', icone: <Ico d={I.download} size={15} />, onClick: () => baixarPacote(d.id, d.crt_numero ? `CRT_${d.crt_numero}` : `processo_${d.processo}`) },
              { titulo: 'Excluir', tom: 'risco' as const, icone: <Ico d={I.trash} size={15} />, onClick: () => excluir(d.id, d.numero, d.crt_numero ? `do CRT ${d.crt_numero}` : `do processo ${d.processo}`) },
            ]}
          />
        </div>
      </div>
      {/* onCreated → abre o rascunho (criação unitária). onLote → volta para a LISTA: depois de
          criar vários, o próximo passo é percorrer, não editar um deles. */}
      {informando && <InformarRegistroModal alvo={informando} onClose={() => setInformando(null)} onSaved={() => { setInformando(null); load(); }} />}
      {showNovo && <NovaDueModal onClose={() => setShowNovo(false)}
        onCreated={(id) => { setShowNovo(false); load(); setSelectedId(id); }}
        onLote={() => { setShowNovo(false); load(); }} />}
    </div>
  );
}

// ── Modal "Nova DU-E" — CRTs elegíveis (NF-e 7501 autorizadas sem DU-E viva, agrupadas por CRT) ──
// 1 DU-E = N NF-e do CRT (todas as elegíveis). NF-e sem CRT (ex.: fluvial) aparecem uma a uma.
const fmtValor = (v: any, moeda?: string | null) => {
  const n = Number(v) || 0;
  const m = String(moeda || '').trim().toUpperCase();
  try { return /^[A-Z]{3}$/.test(m) ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: m }).format(n) : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  catch { return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
};

function NovaDueModal({ onClose, onCreated, onLote }: { onClose: () => void; onCreated: (id: string) => void; onLote: () => void }) {
  const [grupos, setGrupos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  // Seleção múltipla (06/08/2026): marcar vários CRTs e criar de uma vez (uma DU-E por CRT).
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [lote, setLote] = useState<{ feitos: number; total: number; erros: string[] } | null>(null);

  // Mais recentes primeiro (pela NF-e mais nova do CRT): os antigos sem DU-E aqui quase sempre tiveram a DU-E feita
  // pelo despachante — o que interessa hoje está no topo.
  useEffect(() => {
    api.get('/due/crts-elegiveis')
      .then((r) => setGrupos([...(r.data.data || [])].sort((x: any, y: any) => String(y.ultima_nfe_em || '').localeCompare(String(x.ultima_nfe_em || '')))))
      .catch(() => setGrupos([])).finally(() => setLoading(false));
  }, []);

  const livres = grupos.filter((g) => g.qtd_nfes > 0 && g.compativel);
  const toggle = (k: string) => setSel((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const marcarTodos = () => setSel((s) => (s.size === livres.length ? new Set() : new Set(livres.map((g) => g.key))));
  // Corpo do POST: CRT → todas as NF-e elegíveis dele; nota sem CRT → só ela.
  const corpo = (g: any) => (g.crt_id ? { crt_id: g.crt_id } : { nfe_saida_ids: g.nfes.map((n: any) => n.nfe_saida_id) });
  const rotulo = (g: any) => (g.crt_numero ? `CRT ${g.crt_numero}` : `NF-e ${g.nfes[0]?.nfe_numero ?? ''}`);

  // João lança a DU-E ANTES do MIC/CRT (28/11/2026): as NF-e ainda não têm CRT e cada uma aparece como um grupo.
  // "Juntar" cria UMA DU-E com todas as NF-e soltas marcadas (o servidor já valida país/moeda/processo único).
  const soltasMarcadas = livres.filter((g) => sel.has(g.key) && !g.crt_id);
  async function criarJunto() {
    const ids = soltasMarcadas.flatMap((g) => g.nfes.map((n: any) => n.nfe_saida_id));
    if (ids.length < 2) return;
    setErr(''); setLote({ feitos: 0, total: 1, erros: [] });
    try {
      const r = await api.post('/due', { nfe_saida_ids: ids });
      const avisos: string[] = r.data?.avisos || [];
      if (avisos.length) { setErr(avisos.join(' · ')); setTimeout(() => onCreated(r.data.data.id), 4000); }
      else onCreated(r.data.data.id);
    } catch (e: any) {
      setLote(null);
      setErr(e?.response?.data?.message || 'Não foi possível juntar as NF-e em uma DU-E.');
    }
  }

  // Cria em SÉRIE, não em paralelo: cada POST reserva as NF-e (índices únicos de due_nfes são a rede de
  // segurança). Em série o erro de um CRT não derruba os outros — cada falha é reportada com o CRT.
  async function criarLote() {
    const alvos = livres.filter((g) => sel.has(g.key));
    if (!alvos.length) return;
    setErr(''); setLote({ feitos: 0, total: alvos.length, erros: [] });
    const erros: string[] = [];
    const avisos: string[] = [];   // avisos do servidor (importadores diferentes, NF-e que ficou fora...) — NÃO descartar
    for (let i = 0; i < alvos.length; i++) {
      try { const r = await api.post('/due', corpo(alvos[i])); for (const a of (r.data?.avisos || [])) avisos.push(`${rotulo(alvos[i])}: ${a}`); }
      catch (e: any) { erros.push(`${rotulo(alvos[i])}: ${e?.response?.data?.message || 'falha'}`); }
      setLote({ feitos: i + 1, total: alvos.length, erros: [...erros] });
    }
    if (erros.length || avisos.length) setErr([...erros, ...avisos].join(' · '));
    // Volta para a LISTA (não abre um rascunho específico): em lote, o próximo passo é percorrer os rascunhos.
    setTimeout(() => onLote(), erros.length ? 1200 : avisos.length ? 6000 : 350);
  }

  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 780, maxWidth: '100%', maxHeight: '82vh', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '14px 20px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 'none' }}>
          <div>
            <div className="id-titulo" style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Nova DU-E — escolha o CRT</div>
            <div style={{ fontSize: 12, color: 'var(--id-texto-3)' }}>Uma DU-E leva todas as NF-e 7501 autorizadas do CRT. Quem já tem DU-E aparece marcado — clique para abrir.</div>
          </div>
          <button data-atalho="fechar" onClick={onClose} className="id-icone" aria-label="Fechar" style={{ color: '#fff' }}><Ico d={I.x} size={17} /></button>
        </div>
        {err && <div style={{ background: 'color-mix(in srgb, var(--id-risco) 12%, transparent)', color: G.risco, padding: '8px 20px', fontSize: 12.5, flex: 'none' }}>⚠ {err}</div>}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {loading && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 12.5 }}>Carregando…</div>}
          {!loading && grupos.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: G.muted, fontSize: 12.5 }}>Nenhuma NF-e elegível — emita a NF-e 7501 de exportação primeiro.</div>}
          {grupos.map((g) => {
            // CRT que já tem DU-E viva não some da lista: aparece marcado e ABRE a que existe
            // (UAT 05/08/2026 — filtro invisível é pior que filtro ausente).
            const viva = g.dues_vivas?.[0];
            const soViva = g.qtd_nfes === 0 && !!viva;
            const bloqueado = g.qtd_nfes > 0 && !g.compativel;
            const marcado = sel.has(g.key);
            const podeMarcar = g.qtd_nfes > 0 && g.compativel;
            return (
              <div key={g.key}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '11px 20px', borderBottom: `1px solid var(--ae-hairline, rgba(174,191,206,.08))`, background: marcado ? 'rgba(36,140,163,.12)' : 'transparent', opacity: bloqueado ? .6 : 1 }}>
                {podeMarcar
                  ? <input type="checkbox" checked={marcado} disabled={!!lote} onChange={() => toggle(g.key)} style={{ flex: 'none', cursor: 'pointer' }} />
                  : <span style={{ width: 14, flex: 'none' }} />}
                <button onClick={() => (soViva ? onCreated(viva.id) : podeMarcar ? toggle(g.key) : undefined)} disabled={!!lote || bloqueado}
                  title={soViva ? `Este CRT já tem uma DU-E (${situacao(viva.status).label}) — clique para abrir` : bloqueado ? g.motivo : 'Marcar para criar'}
                  style={{ display: 'flex', flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'space-between', gap: 10, border: 'none', background: 'transparent', cursor: lote ? 'wait' : bloqueado ? 'not-allowed' : 'pointer', textAlign: 'left', padding: 0 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: '#fff', fontFamily: mono }}>
                      {g.crt_numero ? `CRT ${g.crt_numero}` : `NF-e ${g.nfes[0]?.nfe_numero ?? ''} · sem CRT`}
                      {g.qtd_nfes > 0 && <span style={{ color: G.texto2, fontWeight: 700 }}> · {g.qtd_nfes} NF-e</span>}
                      {g.qtd_nfes > 0 && <span style={{ color: 'var(--id-texto-3)', fontWeight: 400 }}> · {fmtValor(g.valor_total, g.moeda)}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--id-texto-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.qtd_nfes > 0
                        ? `Processo${g.processos.length === 1 ? '' : 's'} ${g.processos.join(', ')} · ${g.importadores.join(' / ') || 'sem importador'}${g.pais_nome ? ` · ${g.pais_nome}` : ''}`
                        : 'Todas as NF-e deste CRT já estão em DU-E'}
                    </div>
                    {bloqueado && <div style={{ fontSize: 12, color: G.risco, marginTop: 2 }}>⚠ {g.motivo}</div>}
                    {g.qtd_nfes > 0 && viva && <div style={{ fontSize: 12, color: G.aviso, marginTop: 2 }}>Este CRT já tem outra DU-E ({situacao(viva.status).label}) — esta leva só as NF-e restantes.</div>}
                  </div>
                  {soViva ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                        <span className="id-situ id-situ--aviso">
                          Já tem DU-E · {situacao(viva.status).label}{viva.qtd_nfes ? ` · ${viva.qtd_nfes} NF-e` : ''}
                        </span>
                        <span style={{ fontSize: 12.5, color: '#fff', fontWeight: 600, whiteSpace: 'nowrap' }}>abrir ›</span>
                      </span>
                    ) : podeMarcar ? <span style={{ fontSize: 12, color: 'var(--id-texto-3)', whiteSpace: 'nowrap' }}>{marcado ? 'marcado' : 'marcar'}</span> : null}
                </button>
              </div>
            );
          })}
        </div>
        {/* Barra de ação do lote — fica FORA da área rolável, sempre visível. */}
        {livres.length > 0 && (
          <div style={{ padding: '10px 20px', borderTop: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flex: 'none' }}>
            <button onClick={marcarTodos} disabled={!!lote} className="id-btn id-btn--sec id-btn--compacto">
              {sel.size === livres.length ? 'Desmarcar todos' : `Marcar todos (${livres.length})`}
            </button>
            {lote ? (
              <span style={{ fontSize: 12.5, color: G.aviso, fontFamily: mono }}>
                Criando {lote.feitos}/{lote.total}…{lote.erros.length ? ` · ${lote.erros.length} com erro` : ''}
              </span>
            ) : (
              <span style={{ display: 'inline-flex', gap: 8 }}>
              {soltasMarcadas.length >= 2 && (
                <button onClick={criarJunto} className="id-btn id-btn--sec"
                  title="Cria uma única DU-E com todas as NF-e sem CRT que estão marcadas (mesmo país e moeda)">
                  Juntar {soltasMarcadas.length} NF-e em 1 DU-E
                </button>
              )}
              <button onClick={criarLote} disabled={!sel.size} className="id-btn id-btn--acao">
                <Ico d={I.plus} size={14} />
                Criar {sel.size || ''} DU-E{sel.size === 1 ? '' : 's'}
              </button>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
