import { Fragment, useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';

// ════════════════════════════════════════════════════════════════════════════════════════════
// DU-E — WIZARD DE ETAPAS.
//
// Reescrita de 21/08/2026. O dono (Hamilton), que conhece o domínio melhor que ninguém, não
// conseguiu operar a tela anterior: "extremamente confusa". O diagnóstico, com os dados na mão:
//
//   · Os valores JÁ vinham preenchidos na criação do rascunho. A tela pedia conferência, mas se
//     APRESENTAVA como formulário — 7 campos por item, em cartões empilhados. No processo 17327,
//     com 16 itens, eram 112 caixas de texto quase todas já corretas.
//   · O que realmente faltava era UM campo: peso líquido, ausente em 29 de 30 itens. Um campo
//     só, sem dizer qual, espalhado por 29 lugares.
//   · Dois campos recebem o MESMO valor na criação (valor local embarque = valor condição de
//     venda) — dois rótulos, números idênticos, nenhuma explicação da diferença.
//   · "Atributos ATT_* (JSON)" pedia JSON numa tela de operação.
//
// A correção de fundo é de ENQUADRAMENTO, não de estilo: **isto é uma conferência, não um
// formulário**. Cada etapa mostra o que já está certo em texto, e só o que precisa de atenção
// vira campo — destacado, contado e com ação em lote.
//
// A versão anterior evitou etapas de propósito ("filtro invisível é pior que filtro ausente").
// A ideia estava certa, o remédio é que estava errado: aqui nada some. O stepper é clicável, as
// pendências de TODAS as etapas aparecem sempre no rodapé, e o avançado fica atrás de um
// "mostrar", nunca atrás de adivinhação.
// ════════════════════════════════════════════════════════════════════════════════════════════

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg, rgba(2,15,28,.5))', mustard: '#FFD200', green: '#3DD797',
  red: '#F2606B', orange: '#FF9F45',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
  accentEdge: 'var(--ae-accent-edge, rgba(25,182,130,.32))',
  hairline: 'var(--ae-hairline, rgba(174,191,206,.08))',
};
const mono = "'IBM Plex Mono',monospace";
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  next: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  sync: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
};

/** Mesmo mínimo do servidor (due.controller MOTIVO_MIN): o Portal recusa motivo genérico. */
const MOTIVO_MIN = 20;
const MOTIVO_MAX = 1000;
/** Conta como o servidor conta (espaços repetidos viram um). */
const tamMotivo = (m: string) => m.replace(/\s+/g, ' ').trim().length;

const lbl: React.CSSProperties = { fontSize: 10, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', border: `1px solid ${G.border}`, borderRadius: 7, fontSize: 12.5, background: G.input, color: G.text, outline: 'none' };
const btnPri: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '9px 16px', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700, color: '#04231b', background: G.green, cursor: 'pointer' };
const btnSec: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 7, padding: '8px 14px', border: `1px solid ${G.border}`, borderRadius: 8, fontSize: 12.5, color: G.text, cursor: 'pointer', background: 'transparent' };

const n0 = (v: any) => Number(v || 0) > 0;
const brl = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** Enquadramentos usuais. Antes era texto livre com placeholder "80000" — o operador não tinha
 *  lista nem descrição, e código fiscal digitado de cabeça é como erro entra em documento. */
const ENQUADRAMENTOS = [
  { c: '80000', d: 'Exportação definitiva comum' },
  { c: '81018', d: 'Exportação com fim específico (trading / comercial exportadora)' },
  { c: '80100', d: 'Exportação de mercadoria nacionalizada' },
];

export function statusMeta(status: string): { label: string; bg: string; fg: string } {
  const s = String(status || '').toUpperCase();
  if (s === 'RASCUNHO') return { label: 'Rascunho', bg: 'rgba(174,191,206,.12)', fg: G.muted };
  if (s === 'REGISTRADA') return { label: 'Registrada', bg: 'rgba(61,215,151,.14)', fg: G.green };
  if (s === 'AVERBADA' || s.startsWith('AVERBADA')) return { label: 'Averbada', bg: 'rgba(61,215,151,.2)', fg: G.green };
  if (s === 'REJEITADA') return { label: 'Rejeitada', bg: 'rgba(242,96,107,.14)', fg: G.red };
  if (s === 'ERRO') return { label: 'Erro', bg: 'rgba(242,96,107,.14)', fg: G.red };
  if (s === 'EM_DUVIDA') return { label: 'Situação indeterminada', bg: 'rgba(255,159,69,.14)', fg: G.orange };
  if (s.startsWith('CANCELADA')) return { label: 'Cancelada', bg: 'rgba(174,191,206,.12)', fg: G.muted };
  return { label: s || '—', bg: 'rgba(255,210,0,.14)', fg: G.mustard };
}
export const Badge = ({ status }: { status: string }) => {
  const m = statusMeta(status);
  return <span style={{ padding: '2px 9px', borderRadius: 99, background: m.bg, color: m.fg, fontSize: 10.5, fontWeight: 700, letterSpacing: '.03em' }}>{m.label}</span>;
};

/** Eventos gravados pelo próprio AduanExp (origem SISTEMA) — nome técnico → texto de gente. Os do
 *  Portal já chegam legíveis ("Registro", "Desembaraço"…) e passam direto. */
const EVENTO_SISTEMA: Record<string, { t: string; cor?: string }> = {
  ALTERACAO_PARA_RETIFICACAO: { t: 'Alterada no AduanExp — retificação ainda não enviada', cor: G.orange },
  RETIFICACAO_ENVIADA: { t: 'Retificação enviada ao Portal', cor: G.green },
  RETIFICACAO_RECUSADA: { t: 'Retificação recusada pelo Portal', cor: G.red },
};

export function EventosTimeline({ eventos }: { eventos: any[] }) {
  if (!eventos?.length) return <div style={{ fontSize: 12, color: G.muted }}>Sem eventos ainda. A consulta automática roda toda madrugada; para ver agora, use <b>Consultar</b>.</div>;
  // Mais recente no topo: é o que o operador procura primeiro.
  const lista = [...eventos].sort((a, b) => new Date(b.data_evento || b.data || 0).getTime() - new Date(a.data_evento || a.data || 0).getTime());
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {lista.map((e: any, i: number) => {
        const sis = EVENTO_SISTEMA[e.evento];
        const quando = e.data_evento || e.data;
        const detalhe = e.evento === 'RETIFICACAO_ENVIADA' || e.evento === 'RETIFICACAO_RECUSADA'
          ? (e.evento === 'RETIFICACAO_RECUSADA' ? e.informacoes_adicionais : (e.motivo ? `Motivo: ${e.informacoes_adicionais || e.motivo}` : null))
          : (sis ? null : (e.detalhes || e.motivo || null));
        return (
          <div key={e.id || i} style={{ display: 'flex', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' }}>
              <span style={{ width: 9, height: 9, borderRadius: 99, background: sis?.cor || (i === 0 ? G.accent : G.border), marginTop: 4 }} />
              {i < lista.length - 1 && <span style={{ flex: 1, width: 1, background: G.border }} />}
            </div>
            <div style={{ paddingBottom: 14, minWidth: 0 }}>
              <div style={{ fontSize: 12, color: G.text, fontWeight: 600 }}>{sis?.t || e.evento || e.situacao || '—'}</div>
              {detalhe && <div style={{ fontSize: 11, color: G.muted, lineHeight: 1.45, marginTop: 2, wordBreak: 'break-word' }}>{detalhe}</div>}
              <div style={{ fontSize: 10.5, color: G.muted }}>
                {quando ? new Date(quando).toLocaleString('pt-BR') : ''}{e.responsavel ? ` · ${e.responsavel}` : ''}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════════════════════

export function DueDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [itens, setItens] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [config, setConfig] = useState<any>(null);
  const [showXml, setShowXml] = useState(false);
  const [avancado, setAvancado] = useState(false);
  const [passo, setPasso] = useState(1);
  const [duvida, setDuvida] = useState<{ decisao: 'NAO_REGISTRADA' | 'REGISTRADA'; numero: string }>({ decisao: 'NAO_REGISTRADA', numero: '' });
  const [resolvendo, setResolvendo] = useState(false);
  // Retificação (25/11/2026): a DU-E registrada volta ao assistente, editável, e o passo 4 vira
  // "Enviar retificação" com o motivo (obrigatório no Portal).
  const [retificando, setRetificando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [enviandoRetif, setEnviandoRetif] = useState(false);
  const [okMsg, setOkMsg] = useState('');

  // Recarregar NÃO limpa o erro (quem inicia uma ação limpa no começo dela): antes, o load() do `finally`
  // apagava na mesma passada o erro que o `catch` tinha acabado de mostrar (revisão 25/11/2026, A1).
  // E só a 1ª carga mostra "Carregando…" — recarga não pisca a tela inteira.
  // manterItens: atualiza a situação/eventos SEM trocar o que está digitado na tela (Consultar durante a
  // retificação, ou envio que falhou ao gravar) — senão a edição não salva sumiria sem aviso.
  function load(manterItens = false) {
    if (!d) setLoading(true);
    Promise.all([
      api.get(`/due/${id}`).then((r) => r.data.data),
      api.get('/due/config').then((r) => r.data.data).catch(() => null),
    ]).then(([dd, cfg]) => {
      setD(dd);
      if (!manterItens) setItens((dd.itens || []).map((it: any) => ({ ...it, _enq: (it.enquadramentos || []).join(', '), _atr: JSON.stringify(it.atributos ?? []) })));
      setConfig(cfg);
    }).catch(() => setD(null)).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, [id]);

  const retif = d?.retificacao || {};
  const editavel = d && (['RASCUNHO', 'REJEITADA'].includes(d.status) || (retificando && retif.pode));
  const podeRegistrar = d && ['RASCUNHO', 'REJEITADA', 'ERRO'].includes(d.status) && !d.numero;
  const travado = !config || !config.pode_registrar;

  const setItemField = (itemId: string, k: string, v: any) =>
    setItens((arr) => arr.map((it) => (it.id === itemId ? { ...it, [k]: v } : it)));

  /** Ação em lote: o operador nunca deveria digitar o mesmo código 30 vezes. */
  const aplicarTodos = (k: string, v: any) => setItens((arr) => arr.map((it) => ({ ...it, [k]: v })));

  async function salvar() {
    setSaving(true); setErr(''); setOkMsg('');
    try {
      await gravarItens();
      load();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao salvar.'); }
    finally { setSaving(false); }
  }

  /** Retificar = gravar os itens como estão na tela + enviar ao Portal com o motivo. */
  async function enviarRetificacao() {
    setEnviandoRetif(true); setErr(''); setOkMsg('');
    let gravou = false;
    try {
      await gravarItens(); gravou = true;
      await api.put(`/due/${id}/retificar`, { motivo: motivo.trim() });
      setRetificando(false); setMotivo(''); setPasso(1);
      setOkMsg('Retificação enviada ao Portal. Se ela cair em análise da Receita, a situação aparece no acompanhamento.');
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao enviar a retificação.'); }
    finally { setEnviandoRetif(false); load(!gravou); }
  }

  function gravarItens() {
    return api.put(`/due/${id}`, {
      itens: itens.map((it) => {
        let atributos: any = undefined;
        try { atributos = it._atr ? JSON.parse(it._atr) : undefined; } catch { atributos = undefined; }
        return {
          id: it.id,
          valor_local_embarque: it.valor_local_embarque,
          valor_condicao_venda: it.valor_condicao_venda,
          peso_liquido: it.peso_liquido,
          quantidade_estatistica: it.quantidade_estatistica,
          descricao_complementar: it.descricao_complementar,
          enquadramentos: String(it._enq || '').split(',').map((s: string) => s.trim()).filter(Boolean),
          atributos,
        };
      }),
    });
  }

  async function registrar() {
    setRegistrando(true); setErr('');
    try { await api.post(`/due/${id}/registrar`); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao registrar a DU-E.'); }
    finally { setRegistrando(false); load(); }
  }
  async function consultar() {
    setConsultando(true); setErr('');
    try { await api.post(`/due/${id}/consultar`); load(retificando); }
    catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao consultar o status.'); }
    finally { setConsultando(false); }
  }
  async function resolver() {
    setResolvendo(true); setErr('');
    try {
      await api.post(`/due/${id}/resolver-duvida`,
        duvida.decisao === 'REGISTRADA' ? { decisao: 'REGISTRADA', numero: duvida.numero.trim().toUpperCase() } : { decisao: 'NAO_REGISTRADA' });
      load();
    } catch (e: any) { setErr(e?.response?.data?.message || 'Falha ao resolver a dúvida.'); }
    finally { setResolvendo(false); }
  }

  if (loading || !d) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: G.hero, padding: '18px 32px', display: 'flex', gap: 10 }}>
          <button onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.back} size={15} /> Voltar</button>
        </div>
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: G.muted }}>{loading ? 'Carregando…' : 'DU-E não encontrada.'}</div>
      </div>
    );
  }

  const notasDoItem = (itemId: string) => (d.notas_ref || []).filter((n: any) => n.tipo === 'REMESSA' && n.due_item_id === itemId);
  // DU-E por CRT: 1 DU-E = N NF-e (d.nfes, de due_nfes). Itens agrupados por nota; a sequência é contínua na DU-E.
  const nfes: any[] = d.nfes || [];

  // ── Pendências por etapa ────────────────────────────────────────────────────────────────
  const semPeso = itens.filter((it) => !n0(it.peso_liquido));
  const semValor = itens.filter((it) => !n0(it.valor_local_embarque) || !n0(it.valor_condicao_venda));
  const semQtd = itens.filter((it) => !n0(it.quantidade_estatistica));
  const semEnq = itens.filter((it) => !String(it._enq ?? '').trim());

  const ETAPAS = [
    { n: 1, t: 'Conferir a carga', ok: itens.length > 0, pend: itens.length ? '' : 'A DU-E não tem itens — verifique o processo de origem.' },
    {
      n: 2, t: 'Valores e pesos',
      ok: itens.length > 0 && !semPeso.length && !semValor.length && !semQtd.length,
      pend: [
        semPeso.length && `${semPeso.length} item(ns) sem peso líquido`,
        semValor.length && `${semValor.length} sem valor`,
        semQtd.length && `${semQtd.length} sem quantidade estatística`,
      ].filter(Boolean).join(' · '),
    },
    { n: 3, t: 'Classificação', ok: itens.length > 0 && !semEnq.length, pend: semEnq.length ? `${semEnq.length} item(ns) sem enquadramento` : '' },
    retificando
      ? { n: 4, t: 'Enviar retificação', ok: false,
          pend: tamMotivo(motivo) < MOTIVO_MIN ? 'Falta o motivo da retificação' : (travado ? 'Envio travado em Configurações › DU-E' : '') }
      : { n: 4, t: 'Registrar', ok: !!d.numero, pend: travado ? 'Registro travado em Configurações › DU-E' : '' },
  ];
  const pendentes = ETAPAS.filter((e) => !e.ok && e.pend);
  const tudoPronto = ETAPAS.slice(0, 3).every((e) => e.ok);

  // Já registrada: a DU-E virou acompanhamento. Wizard de preenchimento não faz mais sentido —
  // mostrar formulário sobre documento transmitido só confunde.
  // Exceção: em RETIFICAÇÃO ela volta ao assistente, editável, até o envio.
  const registrada = (!!d.numero || !['RASCUNHO', 'REJEITADA', 'ERRO', 'EM_DUVIDA'].includes(d.status)) && !retificando;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* ── Cabeçalho ──────────────────────────────────────────────────────────── */}
      <div style={{ background: G.hero, padding: '14px 32px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.back} size={15} /> Voltar</button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#fff' }}>
              {d.crt_numero ? `DU-E do CRT ${d.crt_numero}` : `DU-E do processo ${d.processo}`}
              <span style={{ marginLeft: 10, fontSize: 12, fontWeight: 500, color: 'rgba(255,255,255,.55)' }}>{nfes.length} NF-e · processo{nfes.length === 1 ? '' : 's'} {d.processo}</span>
              {d.numero && <span style={{ marginLeft: 10, fontFamily: mono, fontSize: 14, color: G.mustard }}>{d.numero}</span>}
            </h1>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 3 }}>
              <Badge status={d.status} />
              {config && (
                <span style={{
                  padding: '2px 9px', borderRadius: 99, fontSize: 10.5, fontWeight: 700,
                  background: config.ambiente === 'producao' ? 'rgba(242,96,107,.18)' : 'rgba(255,255,255,.12)',
                  color: config.ambiente === 'producao' ? G.red : '#cfe',
                }}>{config.ambiente === 'producao' ? 'PRODUÇÃO' : 'VALIDAÇÃO'}</span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 9 }}>
          <button onClick={() => setShowXml(true)} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.code} size={14} /> Ver XML</button>
          {(registrada || retificando) && <button onClick={consultar} disabled={consultando || enviandoRetif} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}><Ico d={I.sync} size={14} /> {consultando ? 'Consultando…' : 'Consultar'}</button>}
          {registrada && retif.pode && (
            <button onClick={() => { setRetificando(true); setPasso(2); setErr(''); setOkMsg(''); }}
              title="Corrigir a DU-E já registrada: altere os itens e envie com o motivo"
              style={{ ...btnSec, color: G.mustard, borderColor: 'rgba(255,210,0,.45)' }}><Ico d={I.edit} size={14} color={G.mustard} /> Retificar</button>
          )}
          {retificando && (
            <button onClick={() => { setRetificando(false); setMotivo(''); setPasso(1); load(); }}
              title="Sai da retificação. O que já foi salvo continua pendente; o que não foi salvo é descartado."
              style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}>Sair da retificação</button>
          )}
          {editavel && <button onClick={salvar} disabled={saving || enviandoRetif} style={{ ...btnSec, background: 'rgba(255,255,255,.10)', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><Ico d={I.save} size={14} /> {saving ? 'Salvando…' : 'Salvar'}</button>}
        </div>
      </div>

      {err && <Faixa tom="erro">{err}</Faixa>}
      {okMsg && <Faixa tom="ok">{okMsg}</Faixa>}
      {retificando && (
        <Faixa tom="aviso">
          <b>Retificação da DU-E {d.numero}.</b> Altere o que precisa nos passos 2 e 3 e envie no passo 4 com o motivo.
          A quantidade estatística não pode aumentar, e retificar depois da apresentação da carga pode cair em análise da Receita.
        </Faixa>
      )}
      {!retificando && retif.pendente && (
        <Faixa tom="aviso">
          <b>Há alterações salvas que ainda NÃO foram enviadas ao Portal.</b> O Portal continua com a versão anterior.{' '}
          {retif.pode && <button onClick={() => { setRetificando(true); setPasso(4); }} style={{ background: 'none', border: 'none', color: G.mustard, cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: 12.5 }}>Continuar a retificação</button>}
        </Faixa>
      )}
      {d.status === 'REJEITADA' && d.motivo_rejeicao && <Faixa tom="erro"><b>Rejeitada pelo Portal:</b> {d.motivo_rejeicao}</Faixa>}

      {d.status === 'EM_DUVIDA' && (
        <div style={{ background: 'rgba(255,159,69,.10)', padding: '12px 32px', borderBottom: `1px solid ${G.border}`, flex: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: G.orange, fontWeight: 700, fontSize: 12.5, marginBottom: 6 }}>
            <Ico d={I.alert} size={15} color={G.orange} /> Situação indeterminada — confirme no Portal Único antes de decidir
          </div>
          {d.motivo_rejeicao && <div style={{ fontSize: 12, color: G.text, marginBottom: 8 }}>{d.motivo_rejeicao}</div>}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <div><span style={lbl}>Decisão (verificada no Portal)</span>
              <select value={duvida.decisao} onChange={(e) => setDuvida((o) => ({ ...o, decisao: e.target.value as any }))} style={{ ...inp, width: 280 }}>
                <option value="NAO_REGISTRADA">NÃO registrada — liberar para novo registro</option>
                <option value="REGISTRADA">REGISTRADA — informar o número</option>
              </select>
            </div>
            {duvida.decisao === 'REGISTRADA' && (
              <div><span style={lbl}>Número visto no Portal</span>
                <input value={duvida.numero} onChange={(e) => setDuvida((o) => ({ ...o, numero: e.target.value.toUpperCase() }))} placeholder="19BR0000056196" style={{ ...inp, fontFamily: mono, width: 200 }} />
              </div>
            )}
            <button onClick={resolver} disabled={resolvendo || (duvida.decisao === 'REGISTRADA' && !duvida.numero.trim())} style={btnPri}>
              <Ico d={I.check} size={14} color="#04231b" /> {resolvendo ? 'Enviando…' : 'Resolver'}
            </button>
          </div>
        </div>
      )}

      {registrada ? (
        <Acompanhamento d={d} nfes={nfes} itens={itens} />
      ) : (
        <>
          {/* ── Stepper clicável ────────────────────────────────────────────────── */}
          <div style={{ padding: '12px 32px', borderBottom: `1px solid ${G.border}`, display: 'flex', alignItems: 'center', gap: 0, flex: 'none' }}>
            {ETAPAS.map((e, i) => {
              const atual = e.n === passo;
              const cor = e.ok ? G.accent : (atual ? G.mustard : G.muted);
              return (
                <div key={e.n} style={{ display: 'flex', alignItems: 'center', flex: i < ETAPAS.length - 1 ? 1 : '0 0 auto', minWidth: 0 }}>
                  <button onClick={() => setPasso(e.n)} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, minWidth: 0 }}>
                    {/* Estado por ÍCONE + cor, nunca só cor (daltonismo). */}
                    <span style={{
                      display: 'grid', placeItems: 'center', width: 24, height: 24, borderRadius: 99, flex: 'none',
                      border: `2px solid ${cor}`, background: atual ? cor : 'transparent',
                      color: atual ? '#04231b' : cor, fontSize: 11, fontWeight: 800,
                    }}>{e.ok ? <Ico d={I.check} size={12} color={atual ? '#04231b' : cor} /> : e.n}</span>
                    <span style={{ fontSize: 12.5, fontWeight: atual ? 700 : 500, color: atual ? G.text : cor, whiteSpace: 'nowrap' }}>{e.t}</span>
                  </button>
                  {i < ETAPAS.length - 1 && <span style={{ flex: 1, height: 2, margin: '0 12px', background: e.ok ? G.accentEdge : G.border, minWidth: 12, borderRadius: 2 }} />}
                </div>
              );
            })}
          </div>

          {/* ── Corpo da etapa ──────────────────────────────────────────────────── */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 32px 24px' }}>
            <div style={{ maxWidth: 1240, margin: '0 auto' }}>
              {passo === 1 && <Passo1 d={d} itens={itens} nfes={nfes} notasDoItem={notasDoItem} />}
              {passo === 2 && <Passo2 nfes={nfes} itens={itens} editavel={!!editavel} setItemField={setItemField} semPeso={semPeso} dueId={id} onPesoDistribuido={load} />}
              {passo === 3 && <Passo3 nfes={nfes} itens={itens} editavel={!!editavel} setItemField={setItemField} aplicarTodos={aplicarTodos} avancado={avancado} setAvancado={setAvancado} />}
              {passo === 4 && !retificando && <Passo4 d={d} nfes={nfes} itens={itens} config={config} travado={travado} tudoPronto={tudoPronto} pendentes={pendentes} onIr={setPasso} />}
              {passo === 4 && retificando && <Passo4Retificacao d={d} itens={itens} config={config} travado={travado} motivo={motivo} setMotivo={setMotivo} />}
            </div>
          </div>

          {/* ── Rodapé: pendências de TODAS as etapas + navegação ───────────────── */}
          <div style={{ flex: 'none', borderTop: `1px solid ${G.border}`, background: 'rgba(0,0,0,.14)', padding: '10px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            <div style={{ minWidth: 0, fontSize: 12 }}>
              {pendentes.length === 0 ? (
                <span style={{ color: G.accent }}>✓ Tudo conferido — {retificando ? <>clique em <b>Enviar retificação</b>.</> : <>vá para <b>Registrar</b>.</>}</span>
              ) : (
                <span style={{ color: G.muted }}>
                  Falta: {pendentes.map((p) => (
                    <button key={p.n} onClick={() => setPasso(p.n)} style={{ background: 'none', border: 'none', color: G.mustard, cursor: 'pointer', padding: 0, marginRight: 10, fontSize: 12, textDecoration: 'underline' }}>
                      {p.pend}
                    </button>
                  ))}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 9, flex: 'none' }}>
              <button onClick={() => setPasso((p) => Math.max(1, p - 1))} disabled={passo === 1} style={{ ...btnSec, opacity: passo === 1 ? .4 : 1 }}>
                <Ico d={I.back} size={14} /> Voltar
              </button>
              {passo < 4 ? (
                <button onClick={() => setPasso((p) => Math.min(4, p + 1))} style={btnPri}>Avançar <Ico d={I.next} size={14} color="#04231b" /></button>
              ) : retificando ? (
                <button onClick={enviarRetificacao} disabled={travado || !tudoPronto || tamMotivo(motivo) < MOTIVO_MIN || enviandoRetif || saving}
                  title={travado ? 'Envio desabilitado em Configurações › DU-E' : undefined}
                  style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: (travado || !tudoPronto || tamMotivo(motivo) < MOTIVO_MIN) ? .45 : 1 }}>
                  <Ico d={I.send} size={14} color="#1E2D3D" /> {enviandoRetif ? 'Enviando…' : 'Enviar retificação'}
                </button>
              ) : (
                <button onClick={registrar} disabled={!podeRegistrar || travado || !tudoPronto || registrando}
                  title={travado ? 'Registro desabilitado em Configurações › DU-E' : undefined}
                  style={{ ...btnPri, background: G.mustard, color: '#1E2D3D', opacity: (!podeRegistrar || travado || !tudoPronto) ? .45 : 1 }}>
                  <Ico d={I.send} size={14} color="#1E2D3D" /> {registrando ? 'Transmitindo…' : 'Registrar no Portal'}
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {showXml && <XmlModal dueId={id} retificacao={retificando} motivo={motivo} onClose={() => setShowXml(false)} />}
    </div>
  );
}

// ── ETAPA 1 — conferência, tudo em texto ────────────────────────────────────────────────────
function Passo1({ d, itens, nfes, notasDoItem }: any) {
  const total = itens.reduce((a: number, it: any) => a + Number(it.valor_local_embarque || 0), 0);
  return (
    <>
      <Titulo t="Confira a carga" s="Tudo aqui vem do processo e da NF-e — é só leitura. Se algo estiver errado, o conserto é no processo, não aqui." />
      <div style={{ display: 'flex', gap: 26, flexWrap: 'wrap', background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '14px 18px', marginBottom: 14 }}>
        {d.crt_numero && <Campo t="CRT" v={d.crt_numero} />}
        <Campo t={nfes.length === 1 ? 'Processo' : 'Processos'} v={d.processo} />
        <Campo t="NF-e" v={nfes.length} />
        <Campo t="Itens" v={itens.length} />
        <Campo t="Valor total" v={brl(total)} destaque />
        <Campo t="Moeda" v={d.moeda || 'BRL'} />
      </div>
      <ListaNfes nfes={nfes} />

      <Tabela cabecalho={['Seq', 'NCM', 'Descrição', 'Quantidade', 'Valor', 'Notas de remessa do produtor']}
        larguras={['6%', '10%', '30%', '12%', '14%', '28%']}>
        {porNota(itens, nfes, 6, (it: any) => (
          <tr key={it.id} style={{ borderBottom: `1px solid ${G.hairline}` }}>
            <Td mono>{it.sequencia}</Td>
            <Td mono>{it.ncm || '—'}</Td>
            <Td>{it.descricao_complementar || '—'}</Td>
            <Td al="right" mono>{q4(it.quantidade_estatistica)}</Td>
            <Td al="right" mono>{brl(it.valor_local_embarque)}</Td>
            <Td>
              {notasDoItem(it.id).length === 0 ? <span style={{ color: G.subtle }}>—</span> :
                notasDoItem(it.id).map((n: any) => (
                  <div key={n.id} style={{ fontSize: 10, fontFamily: mono, color: G.muted, wordBreak: 'break-all' }}>
                    …{String(n.chave || '').slice(25, 34)} · item {n.item_nota} · {q4(n.quantidade)}
                  </div>
                ))}
            </Td>
          </tr>
        ))}
      </Tabela>
    </>
  );
}

// ── ETAPA 2 — só o que precisa de atenção vira campo ────────────────────────────────────────
function Passo2({ nfes, itens, editavel, setItemField, semPeso, dueId, onPesoDistribuido }: any) {
  const [distribuindo, setDistribuindo] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [erroPeso, setErroPeso] = useState('');

  async function distribuir() {
    setDistribuindo(true); setErroPeso(''); setResultado(null);
    try {
      const r = await api.post(`/due/${dueId}/distribuir-peso`);
      setResultado(r.data.data);
      onPesoDistribuido();       // recarrega para a tabela mostrar os pesos gravados
    } catch (e: any) { setErroPeso(e?.response?.data?.message || 'Não foi possível distribuir o peso.'); }
    finally { setDistribuindo(false); }
  }

  return (
    <>
      <Titulo t="Valores e pesos"
        s="Os valores já vieram da NF-e. Confira, e preencha o que estiver em vermelho." />

      {erroPeso && (
        <div style={{ background: 'rgba(242,96,107,.12)', border: '1px solid rgba(242,96,107,.35)', borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text }}>
          ⚠ {erroPeso}
        </div>
      )}
      {resultado && (
        <div style={{ background: 'rgba(61,215,151,.10)', border: `1px solid ${G.accentEdge}`, borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text, lineHeight: 1.5 }}>
          <b style={{ color: G.accent }}>✓ Peso preenchido</b> — {String(resultado.mensagem || '').replace(/\*\*/g, '')}
          {resultado.bate && <> A soma dos itens bate com <b>{q4(resultado.peso_processo)} kg</b> do processo.</>}
        </div>
      )}

      {semPeso.length > 0 && (
        <div style={{ background: 'rgba(255,210,0,.10)', border: `1px solid rgba(255,210,0,.3)`, borderRadius: 10, padding: '13px 16px', marginBottom: 14, display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <Ico d={I.alert} size={15} color={G.mustard} />
          <div style={{ fontSize: 12.5, color: G.text, lineHeight: 1.55, flex: '1 1 420px', minWidth: 0 }}>
            <b style={{ color: G.mustard }}>{semPeso.length} de {itens.length} {semPeso.length === 1 ? 'item sem peso líquido' : 'itens sem peso líquido'}.</b>{' '}
            O peso só desce sozinho quando a unidade tributável da nota do fabricante é KG. Nos outros
            casos ele existe no processo (aba Volumes) — é o peso que vai no MIC e que a aduana pesa.
            {semPeso.length === itens.length && itens.length === 1
              ? ' Como este processo tem um item só, o peso dele é o peso do processo: valor exato.'
              : ' Distribuir preserva quem já tem peso real e rateia o restante pelo valor. Confira depois — rateio é estimativa.'}
          </div>
          {editavel && (
            <button onClick={distribuir} disabled={distribuindo} style={{ ...btnPri, flex: 'none' }}>
              <Ico d={I.check} size={14} color="#04231b" /> {distribuindo ? 'Preenchendo…' : 'Usar o peso do processo'}
            </button>
          )}
        </div>
      )}
      <Tabela cabecalho={['Seq', 'Descrição', 'Valor no embarque', 'Valor cond. venda', 'Peso líquido (kg)', 'Qtd. estatística']}
        larguras={['6%', '28%', '17%', '17%', '16%', '16%']}>
        {porNota(itens, nfes, 6, (it: any) => (
          <tr key={it.id} style={{ borderBottom: `1px solid ${G.hairline}` }}>
            <Td mono>{it.sequencia}</Td>
            <Td>{it.descricao_complementar || '—'}</Td>
            <CelulaNum v={it.valor_local_embarque} dec={2} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'valor_local_embarque', v)} />
            <CelulaNum v={it.valor_condicao_venda} dec={2} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'valor_condicao_venda', v)} />
            <CelulaNum v={it.peso_liquido} dec={4} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'peso_liquido', v)} />
            <CelulaNum v={it.quantidade_estatistica} dec={4} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'quantidade_estatistica', v)} />
          </tr>
        ))}
      </Tabela>
      <Nota>
        <b>Valor no embarque</b> é quanto a mercadoria vale ao cruzar a fronteira; <b>valor da condição de venda</b> é o
        que foi combinado com o importador (FCA, FOB…). Nascem iguais porque na exportação indireta o preço é o mesmo —
        só divergem quando há frete ou seguro embutidos na condição.
      </Nota>
    </>
  );
}

// ── ETAPA 3 — enquadramento com descrição e ação em lote ────────────────────────────────────
function Passo3({ nfes, itens, editavel, setItemField, aplicarTodos, avancado, setAvancado }: any) {
  const [emLote, setEmLote] = useState('80000');
  return (
    <>
      <Titulo t="Classificação" s="O enquadramento diz à Receita que tipo de exportação é esta. Quase sempre é o mesmo para todos os itens." />
      {editavel && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '13px 16px', marginBottom: 14, flexWrap: 'wrap' }}>
          <label style={{ ...lbl, flex: '1 1 380px' }}>Enquadramento
            <select value={emLote} onChange={(e) => setEmLote(e.target.value)} style={inp}>
              {ENQUADRAMENTOS.map((e) => <option key={e.c} value={e.c}>{e.c} — {e.d}</option>)}
            </select>
          </label>
          <button onClick={() => aplicarTodos('_enq', emLote)} style={btnPri}>
            <Ico d={I.check} size={14} color="#04231b" /> Aplicar aos {itens.length} itens
          </button>
        </div>
      )}
      <Tabela cabecalho={['Seq', 'NCM', 'Descrição', 'Enquadramento']} larguras={['6%', '12%', '46%', '36%']}>
        {porNota(itens, nfes, 4, (it: any) => {
          const vazio = !String(it._enq ?? '').trim();
          const conhecido = ENQUADRAMENTOS.find((e) => e.c === String(it._enq ?? '').trim());
          return (
            <tr key={it.id} style={{ borderBottom: `1px solid ${G.hairline}` }}>
              <Td mono>{it.sequencia}</Td>
              <Td mono>{it.ncm || '—'}</Td>
              <Td>{it.descricao_complementar || '—'}</Td>
              <Td>
                {editavel ? (
                  <input value={it._enq ?? ''} onChange={(e) => setItemField(it.id, '_enq', e.target.value)}
                    style={{ ...inp, fontFamily: mono, borderColor: vazio ? G.red : G.border }} placeholder="80000" />
                ) : <span style={{ fontFamily: mono }}>{it._enq || '—'}</span>}
                {conhecido && <div style={{ fontSize: 10, color: G.subtle, marginTop: 2 }}>{conhecido.d}</div>}
              </Td>
            </tr>
          );
        })}
      </Tabela>

      <button onClick={() => setAvancado(!avancado)} style={{ ...btnSec, marginTop: 14 }}>
        <Ico d={I.info} size={14} /> {avancado ? 'Esconder' : 'Mostrar'} atributos avançados (ATT_*)
      </button>
      {avancado && (
        <>
          <Nota>
            Alguns NCMs exigem atributos próprios no Portal. Eles já vêm preenchidos sozinhos, a partir do
            padrão da empresa em Configurações › DU-E › Atributos por NCM — o certo é corrigir lá, uma vez.
            Mexa aqui só em caso excepcional, para este item. Formato JSON.
          </Nota>
          {itens.map((it: any) => (
            <div key={it.id} style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 8 }}>
              <span style={{ fontFamily: mono, fontSize: 11, color: G.subtle, width: 90, flex: 'none' }}>item {it.sequencia}</span>
              <input value={it._atr ?? ''} disabled={!editavel} onChange={(e) => setItemField(it.id, '_atr', e.target.value)}
                style={{ ...inp, fontFamily: mono, fontSize: 11 }} placeholder="[]" />
            </div>
          ))}
        </>
      )}
    </>
  );
}

// ── ETAPA 4 — resumo do que vai ser transmitido ─────────────────────────────────────────────
function Passo4({ d, nfes, itens, config, travado, tudoPronto, pendentes, onIr }: any) {
  const valor = itens.reduce((a: number, it: any) => a + Number(it.valor_local_embarque || 0), 0);
  const peso = itens.reduce((a: number, it: any) => a + Number(it.peso_liquido || 0), 0);
  const producao = config?.ambiente === 'producao';
  return (
    <>
      <Titulo t="Registrar no Portal Único" s="Confira o resumo. A transmissão é um ato irreversível." />

      <div style={{
        background: producao ? 'rgba(242,96,107,.10)' : 'rgba(255,255,255,.04)',
        border: `1px solid ${producao ? 'rgba(242,96,107,.4)' : G.border}`,
        borderRadius: 12, padding: '14px 18px', marginBottom: 14,
      }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: producao ? G.red : G.text, marginBottom: 4 }}>
          {producao ? '⚠ Ambiente de PRODUÇÃO — documento oficial' : 'Ambiente de VALIDAÇÃO — documento de teste'}
        </div>
        <div style={{ fontSize: 12, color: G.muted, lineHeight: 1.5 }}>
          {producao
            ? 'Esta DU-E vale perante a Receita. Depois de registrada, só se desfaz por retificação ou cancelamento no Portal.'
            : 'Nada aqui vale perante a Receita. Serve para provar a rotina de ponta a ponta antes de valer.'}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '16px 20px', marginBottom: 14 }}>
        {d.crt_numero && <Campo t="CRT" v={d.crt_numero} />}
        <Campo t={nfes.length === 1 ? 'Processo' : 'Processos'} v={d.processo} />
        <Campo t="NF-e" v={nfes.length} />
        <Campo t="Itens" v={itens.length} />
        <Campo t="Valor total" v={brl(valor)} destaque />
        <Campo t="Peso líquido" v={q4(peso) + ' kg'} />
        <Campo t="Enquadramento" v={[...new Set(itens.map((i: any) => i._enq))].join(', ') || '—'} />
      </div>

      {!tudoPronto && (
        <div style={{ background: 'rgba(242,96,107,.10)', border: '1px solid rgba(242,96,107,.35)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
          <b style={{ color: G.red }}>Ainda não dá para registrar.</b>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
            {pendentes.map((p: any) => (
              <li key={p.n}>
                {p.pend} — <button onClick={() => onIr(p.n)} style={{ background: 'none', border: 'none', color: G.mustard, cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: 12.5 }}>ir para o passo {p.n}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tudoPronto && travado && (
        <div style={{ background: 'rgba(255,210,0,.10)', border: '1px solid rgba(255,210,0,.3)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
          <b style={{ color: G.mustard }}>Registro desabilitado.</b> Ligue “Registro habilitado” em
          <b> Configurações › DU-E</b> (exige perfil master).
          {config?.ambiente === 'producao' && ' Em produção também é preciso a segunda chave no servidor.'}
        </div>
      )}
      {tudoPronto && !travado && (
        <div style={{ fontSize: 12.5, color: G.accent }}>
          ✓ Tudo conferido. Clique em <b>Registrar no Portal</b> abaixo.
        </div>
      )}
    </>
  );
}

// ── ETAPA 4 (retificação) — motivo + o que acontece ao enviar ───────────────────────────────
function Passo4Retificacao({ d, itens, config, travado, motivo, setMotivo }: any) {
  const valor = itens.reduce((a: number, it: any) => a + Number(it.valor_local_embarque || 0), 0);
  const peso = itens.reduce((a: number, it: any) => a + Number(it.peso_liquido || 0), 0);
  const producao = (d.ambiente || config?.ambiente) === 'producao';
  const n = tamMotivo(motivo);
  return (
    <>
      <Titulo t="Enviar retificação" s="O Portal recebe a DU-E inteira de novo, já com as suas correções, junto com o motivo." />
      <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '16px 20px', marginBottom: 14 }}>
        <Campo t="DU-E" v={d.numero} destaque />
        <Campo t="Itens" v={itens.length} />
        <Campo t="Valor total" v={brl(valor)} />
        <Campo t="Peso líquido" v={q4(peso) + ' kg'} />
        <Campo t="Ambiente" v={producao ? 'PRODUÇÃO' : 'VALIDAÇÃO'} />
      </div>

      <label style={{ ...lbl, fontSize: 11 }}>Motivo da retificação (obrigatório)</label>
      <textarea value={motivo} maxLength={MOTIVO_MAX} rows={3} onChange={(e) => setMotivo(e.target.value)}
        placeholder="Ex.: Correção do peso líquido dos itens 0003 e 0004 conforme romaneio de carga."
        style={{ ...inp, fontSize: 13, lineHeight: 1.5, resize: 'vertical', borderColor: n < MOTIVO_MIN ? 'rgba(255,210,0,.5)' : G.border }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: n < MOTIVO_MIN ? G.mustard : G.muted, marginTop: 4, marginBottom: 14 }}>
        <span>{n < MOTIVO_MIN ? `Escreva pelo menos ${MOTIVO_MIN} caracteres, dizendo O QUE mudou e POR QUÊ. O Portal recusa motivo genérico ("ajuste", "correção").` : 'Motivo ok.'}</span>
        <span style={{ fontFamily: mono }}>{n}/{MOTIVO_MAX}</span>
      </div>

      <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '13px 18px', fontSize: 12.5, color: G.text, lineHeight: 1.65 }}>
        <b>Antes de enviar, saiba:</b>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          <li>A <b>quantidade estatística não pode aumentar</b> numa DU-E com nota fiscal — só diminuir.</li>
          <li>Enquanto a carga está <b>"apresentada para despacho"</b>, o Portal não aceita retificação; espere a próxima situação.</li>
          <li>Depois da apresentação da carga, a retificação pode ir para <b>análise da Receita</b> — a situação aparece no acompanhamento.</li>
          <li>O que foi registrado da primeira vez fica guardado: cada envio, com o motivo e quem enviou, entra no histórico.</li>
          <li><b>Cancelar</b> uma DU-E não é retificação: o cancelamento é pedido no próprio Portal Único.</li>
        </ul>
      </div>
      {travado && (
        <div style={{ marginTop: 12, background: 'rgba(255,210,0,.10)', border: '1px solid rgba(255,210,0,.3)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
          <b style={{ color: G.mustard }}>Envio desabilitado.</b> Ligue “Registro habilitado” em <b>Configurações › DU-E</b> (exige perfil master).
          {producao && ' Em produção também é preciso a segunda chave no servidor.'}
        </div>
      )}
    </>
  );
}

// ── Visão pós-registro ──────────────────────────────────────────────────────────────────────
function Acompanhamento({ d, nfes, itens }: any) {
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '18px 32px' }}>
        <Titulo t="DU-E registrada" s="A partir daqui ela anda sozinha no Siscomex. O AduanExp consulta o Portal toda madrugada; para ver agora, use Consultar. Precisa corrigir algo? Use Retificar." />
        <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '16px 20px', marginBottom: 14 }}>
          <Campo t="Número da DU-E" v={d.numero || '—'} destaque />
          <Campo t="RUC" v={d.ruc || '—'} />
          <Campo t="Situação no Siscomex" v={d.situacao_siscomex || d.status} />
          <Campo t="Canal" v={d.canal || '—'} />
          <Campo t="Registrada em" v={d.data_registro ? new Date(d.data_registro).toLocaleString('pt-BR') : '—'} />
        </div>
        <ListaNfes nfes={nfes} />
        <Tabela cabecalho={['Seq', 'NCM', 'Descrição', 'Peso líq.', 'Valor']} larguras={['8%', '14%', '44%', '16%', '18%']}>
          {porNota(itens, nfes, 5, (it: any) => (
            <tr key={it.id} style={{ borderBottom: `1px solid ${G.hairline}` }}>
              <Td mono>{it.sequencia}</Td><Td mono>{it.ncm || '—'}</Td>
              <Td>{it.descricao_complementar || '—'}</Td>
              <Td al="right" mono>{q4(it.peso_liquido)}</Td>
              <Td al="right" mono>{brl(it.valor_local_embarque)}</Td>
            </tr>
          ))}
        </Tabela>
      </div>
      <div style={{ width: 340, flex: 'none', borderLeft: `1px solid ${G.border}`, background: 'rgba(0,0,0,.12)', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${G.border}` }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: G.text }}>Acompanhamento (Siscomex)</div>
          <div style={{ fontSize: 11, color: G.muted }}>Registrada → desembaraçada → averbada.</div>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 16px' }}>
          <EventosTimeline eventos={d.eventos || []} />
        </div>
      </div>
    </div>
  );
}

// ── DU-E por CRT: itens agrupados por NF-e (GoodsShipment) ──────────────────────────────────
/** Renderiza as linhas dos itens na ordem de sequencia (CONTÍNUA na DU-E inteira), com uma linha de
 *  cabeçalho por NF-e quando a DU-E tem mais de uma. Função (não componente) — roda no render do pai. */
function porNota(itens: any[], nfes: any[], cols: number, linha: (it: any) => React.ReactNode): React.ReactNode[] {
  const multi = nfes.length > 1;
  const grupos: { chave: string; nfe: any; itens: any[] }[] = [];
  for (const it of itens) {
    const k = it.nfe_saida_id || '';
    let g = grupos.find((x) => x.chave === k);
    if (!g) { g = { chave: k, nfe: nfes.find((n: any) => n.nfe_saida_id === k) || null, itens: [] }; grupos.push(g); }
    g.itens.push(it);
  }
  return grupos.map((g) => (
    <Fragment key={g.chave || 'sem-nota'}>
      {multi && g.nfe && (
        <tr style={{ background: 'rgba(255,255,255,.04)', borderBottom: `1px solid ${G.hairline}` }}>
          <td colSpan={cols} style={{ padding: '7px 12px', fontSize: 11, fontFamily: mono, color: G.mustard }}>
            NF-e {g.nfe.nfe_numero} · processo {g.nfe.processo_numero}{g.nfe.cliente_nome ? ` · ${g.nfe.cliente_nome}` : ''} · {g.itens.length} {g.itens.length === 1 ? 'item' : 'itens'}
          </td>
        </tr>
      )}
      {g.itens.map(linha)}
    </Fragment>
  ));
}

/** NF-es de exportação da DU-E (1 por GoodsShipment) — só leitura. */
const ListaNfes = ({ nfes }: { nfes: any[] }) => (
  <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, padding: '10px 14px', marginBottom: 14, maxHeight: 150, overflowY: 'auto' }}>
    <div style={{ fontSize: 9.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle, marginBottom: 5 }}>
      NF-e de exportação {nfes.length === 1 ? 'referenciada' : `desta DU-E (${nfes.length})`}
    </div>
    {nfes.length === 0 && <div style={{ fontSize: 11.5, color: G.muted }}>—</div>}
    {nfes.map((n: any) => (
      <div key={n.nfe_saida_id || n.processo_id} style={{ fontSize: 11, fontFamily: mono, color: G.text, wordBreak: 'break-all', lineHeight: 1.7 }}>
        <b>NF-e {n.nfe_numero ?? '—'}</b> · processo {n.processo_numero} · <span style={{ color: G.muted }}>{n.chave_acesso || 'sem chave'}</span>
      </div>
    ))}
  </div>
);

// ── Peças ───────────────────────────────────────────────────────────────────────────────────
const Titulo = ({ t, s }: { t: string; s: string }) => (
  <div style={{ marginBottom: 14 }}>
    <div style={{ fontSize: 15, fontWeight: 700, color: G.text }}>{t}</div>
    <div style={{ fontSize: 12, color: G.muted, marginTop: 2, lineHeight: 1.5 }}>{s}</div>
  </div>
);
const Campo = ({ t, v, destaque }: { t: string; v: any; destaque?: boolean }) => (
  <div>
    <div style={{ fontSize: 9.5, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle }}>{t}</div>
    <div style={{ fontSize: destaque ? 16 : 13.5, fontWeight: destaque ? 800 : 700, color: destaque ? G.green : G.text, fontFamily: destaque ? mono : undefined }}>{v ?? '—'}</div>
  </div>
);
const Nota = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'flex', gap: 9, marginTop: 12, fontSize: 11.5, color: G.muted, lineHeight: 1.55 }}>
    <Ico d={I.info} size={14} color={G.subtle} /><div>{children}</div>
  </div>
);
const FAIXA = {
  erro: { bg: 'rgba(242,96,107,.12)', borda: 'rgba(242,96,107,.3)', ico: '⚠' },
  aviso: { bg: 'rgba(255,210,0,.10)', borda: 'rgba(255,210,0,.3)', ico: '✎' },
  ok: { bg: 'rgba(61,215,151,.12)', borda: 'rgba(61,215,151,.3)', ico: '✓' },
} as const;
const Faixa = ({ tom, children }: { tom: keyof typeof FAIXA; children: React.ReactNode }) => (
  <div style={{ background: FAIXA[tom].bg, color: G.text, padding: '9px 32px', fontSize: 12.5, lineHeight: 1.5, flex: 'none', borderBottom: `1px solid ${FAIXA[tom].borda}` }}>{FAIXA[tom].ico} {children}</div>
);
const Tabela = ({ cabecalho, larguras, children }: { cabecalho: string[]; larguras: string[]; children: React.ReactNode }) => (
  <div style={{ border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', background: G.card }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr style={{ borderBottom: `1px solid ${G.border}` }}>
        {cabecalho.map((c, i) => (
          <th key={c} style={{ width: larguras[i], textAlign: i >= 3 ? 'right' : 'left', padding: '9px 12px', fontSize: 9, fontFamily: mono, textTransform: 'uppercase', letterSpacing: '.05em', color: G.subtle, fontWeight: 500 }}>{c}</th>
        ))}
      </tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
const Td = ({ children, al, mono: m }: { children: React.ReactNode; al?: 'right'; mono?: boolean }) => (
  <td style={{ padding: '8px 12px', fontSize: 12, color: G.text, textAlign: al || 'left', fontFamily: m ? mono : undefined, verticalAlign: 'top' }}>{children}</td>
);

/** Célula numérica: mostra VALOR quando está certo, vira campo vermelho quando falta.
 *  É a tradução do princípio — conferência por padrão, formulário só na exceção. */
function CelulaNum({ v, dec, editavel, onChange }: { v: any; dec: number; editavel: boolean; onChange: (n: any) => void }) {
  const falta = !n0(v);
  const fmt = (x: any) => (x == null || x === '' ? '' : Number(x).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  if (!editavel) return <Td al="right" mono>{fmt(v) || '—'}</Td>;
  return (
    <td style={{ padding: '5px 8px', verticalAlign: 'middle' }}>
      <input value={fmt(v)} inputMode="numeric" placeholder={dec === 4 ? '0,0000' : '0,00'}
        onChange={(e) => { const dg = e.target.value.replace(/\D/g, ''); onChange(dg === '' ? '' : Number(dg) / Math.pow(10, dec)); }}
        style={{
          ...inp, textAlign: 'right', fontFamily: mono,
          borderColor: falta ? G.red : 'transparent',
          background: falta ? 'rgba(242,96,107,.10)' : 'transparent',
        }} />
    </td>
  );
}

// ── Modal do XML (preview, não transmite) ───────────────────────────────────────────────────
function XmlModal({ dueId, retificacao, motivo, onClose }: { dueId: string; retificacao?: boolean; motivo?: string; onClose: () => void }) {
  const [xml, setXml] = useState(''); const [erro, setErro] = useState('');
  useEffect(() => {
    // Em retificação a prévia é a do ENVIO de retificação (com o motivo e o RUC), não a do registro.
    api.get(`/due/${dueId}/xml`, { params: retificacao ? { retificacao: 1, motivo: motivo || '' } : undefined })
      .then((r) => setXml(r.data.xml || ''))
      .catch((e) => setErro(e?.response?.data?.message || 'Não foi possível gerar o XML.'));
  }, [dueId, retificacao, motivo]);
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>{retificacao ? 'XML da RETIFICAÇÃO' : 'XML da DU-E'} · prévia (não transmite)</span>
        <button onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>Fechar</button>
      </div>
      <pre style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#0b1622', color: '#cfe', padding: 16, borderRadius: 8, fontSize: 11, fontFamily: mono, margin: 0 }}>
        {erro || xml || 'Gerando…'}
      </pre>
    </div>
  );
}
