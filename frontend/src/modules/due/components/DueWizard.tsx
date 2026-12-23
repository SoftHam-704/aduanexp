import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import { Fragment, useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { SeloSituacao, situacao, ETAPAS_CAMINHO, Ambiente } from './dueVisual';
import { FichaShell } from '@/shared/components/FichaShell';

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

// Identidade da DU-E (25/11/2026): os valores vêm dos tokens de ../id-raiz.css (a tela é sempre renderizada
// dentro de `.id-raiz`). Cor é SINAL — teal = ok, âmbar = atenção, vermelho = risco — nunca enfeite.
const G = {
  card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', subtle: 'var(--ae-text-subtle)',
  input: 'var(--ae-input-bg)', mustard: 'var(--id-aviso)', green: 'var(--id-ok)',
  red: 'var(--id-risco)', orange: 'var(--id-aviso)',
  accent: 'var(--id-ok)', accentSoft: 'var(--ae-accent-soft)',
  accentEdge: 'var(--ae-accent-edge)',
  hairline: 'var(--ae-hairline)', texto2: 'var(--id-texto-2)',
};
const mono = 'var(--id-f-tecnica)';
const titulo = 'var(--id-f-titulo)';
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

const lbl: React.CSSProperties = { fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', color: G.muted, display: 'block', marginBottom: 4 };
const inp: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '7px 9px', border: `1px solid ${G.border}`, borderRadius: 9, fontSize: 13, background: G.input, color: G.text, outline: 'none' };
// Botões em pílula. Ação = branco; transmitir ao Portal (ato que vale perante a Receita) = teal de marca.
const btnPri: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 16px', border: '1px solid #fff', borderRadius: 999, fontSize: 13, fontWeight: 600, color: 'var(--id-tinta)', background: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' };
const btnSec: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 15px', border: '1px solid var(--id-contorno)', borderRadius: 999, fontSize: 13, fontWeight: 600, color: G.text, cursor: 'pointer', background: 'transparent', whiteSpace: 'nowrap' };
const btnMarca: React.CSSProperties = { ...btnPri, background: 'var(--id-teal-marca)', borderColor: 'var(--id-teal-marca)', color: '#fff' };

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

/** Selo de situação: ver dueVisual.tsx (rótulo de gente + sinal). Mantido o nome para quem importava. */
export const Badge = ({ status }: { status: string }) => <SeloSituacao status={status} />;

/** Eventos gravados pelo próprio AduanExp (origem SISTEMA) — nome técnico → texto de gente. Os do
 *  Portal já chegam legíveis ("Registro", "Desembaraço"…) e passam direto. */
const EVENTO_SISTEMA: Record<string, { t: string; cor?: string }> = {
  ALTERACAO_PARA_RETIFICACAO: { t: 'Alterada no AduanExp — retificação ainda não enviada', cor: G.orange },
  RETIFICACAO_ENVIADA: { t: 'Retificação enviada ao Portal', cor: G.green },
  RETIFICACAO_RECUSADA: { t: 'Retificação recusada pelo Portal', cor: G.red },
  RESOLUCAO_DUVIDA_REGISTRADA: { t: 'Número confirmado manualmente (situação indeterminada)', cor: G.orange },
  RESOLUCAO_DUVIDA_NAO_REGISTRADA: { t: 'Confirmado que não foi registrada (situação indeterminada)', cor: G.orange },
};

export function EventosTimeline({ eventos }: { eventos: any[] }) {
  if (!eventos?.length) return <div style={{ fontSize: 12, color: G.muted }}>Sem eventos ainda. O AduanExp consulta o Portal toda manhã às 06:30; para ver agora, use <b>Consultar</b>.</div>;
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
              {detalhe && <div style={{ fontSize: 12, color: G.muted, lineHeight: 1.45, marginTop: 2, wordBreak: 'break-word' }}>{detalhe}</div>}
              <div style={{ fontSize: 12, color: G.muted }}>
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
  // LPCO por NCM (vale para todos os itens da NCM) — gravado junto com os itens.
  const [lpcos, setLpcos] = useState<{ ncm: string; numero: string }[]>([]);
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
      if (!manterItens) setLpcos((dd.lpcos || []).map((l: any) => ({ ncm: String(l.ncm).trim(), numero: String(l.numero) })));
      if (!manterItens) setItens((dd.itens || []).map((it: any) => ({ ...it, _enq: (it.enquadramentos || []).join(', '), _atr: JSON.stringify(it.atributos ?? []) })));
      setConfig(cfg);
    }).catch(() => { if (!d) setD(null); }).finally(() => setLoading(false));   // falha numa recarga não apaga a tela
  }
  useEffect(() => { load(); }, [id]);
  useRecarregarAoVoltar(() => load(true));   // voltou à aba: atualiza situação e eventos, mantendo o digitado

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
      lpcos,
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
        <div className="id-det-cab">
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff' }}><Ico d={I.back} size={15} /> Voltar</button>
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
      <div className="id-det-cab">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff' }}><Ico d={I.back} size={15} /> Voltar</button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff', fontFamily: titulo, display: 'flex', alignItems: 'baseline', gap: 10, whiteSpace: 'nowrap' }}>
              {d.numero
                ? <>DU-E <span style={{ fontFamily: mono, fontWeight: 500 }}>{d.numero}</span></>
                : d.crt_numero ? <>DU-E do CRT <span style={{ fontFamily: mono, fontWeight: 500 }}>{d.crt_numero}</span></> : `DU-E do processo ${d.processo}`}
            </h1>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 4, fontSize: 12.5, color: 'var(--id-texto-3)', minWidth: 0 }}>
              <SeloSituacao status={d.status} teste={d.ambiente !== 'producao' && !!d.numero} />
              <Ambiente amb={d.ambiente || config?.ambiente} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {d.numero && d.crt_numero ? `CRT ${d.crt_numero} · ` : ''}{nfes.length} NF-e · processo{nfes.length === 1 ? '' : 's'} {d.processo}{d.cliente_nome ? ` · ${d.cliente_nome}` : ''}
              </span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 9 }}>
          <button onClick={() => setShowXml(true)} style={{ ...btnSec, color: '#fff' }}><Ico d={I.code} size={14} /> Ver XML</button>
          {(registrada || retificando) && <button onClick={consultar} disabled={consultando || enviandoRetif} style={{ ...btnSec, color: '#fff' }}><Ico d={I.sync} size={14} /> {consultando ? 'Consultando…' : 'Consultar'}</button>}
          {registrada && retif.pode && (
            <button onClick={() => { setRetificando(true); setPasso(2); setErr(''); setOkMsg(''); }}
              title="Corrigir a DU-E já registrada: altere os itens e envie com o motivo"
              style={{ ...btnSec, color: G.mustard, borderColor: 'color-mix(in srgb, var(--id-aviso) 55%, transparent)' }}><Ico d={I.edit} size={14} color={G.mustard} /> Retificar</button>
          )}
          {retificando && (
            <button onClick={() => { setRetificando(false); setMotivo(''); setPasso(1); load(); }}
              title="Sai da retificação. O que já foi salvo continua pendente; o que não foi salvo é descartado."
              style={{ ...btnSec, color: '#fff' }}>Sair da retificação</button>
          )}
          {editavel && <button data-atalho="salvar" onClick={salvar} disabled={saving || enviandoRetif} style={{ ...btnSec, color: '#fff' }}><Ico d={I.save} size={14} /> {saving ? 'Salvando…' : 'Salvar'}</button>}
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
        <div style={{ background: 'color-mix(in srgb, var(--id-aviso) 10%, var(--id-abismo))', padding: '12px 32px', borderBottom: `1px solid ${G.border}`, flex: 'none' }}>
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
          {/* ── Trilho lateral de seções (27/11/2026, pedido do dono: "a tela fica menos poluída dessa forma") —
              mesmo FichaShell do MDF-e, no modelo do MeuDFe. Dentro de .id-raiz os tokens --ae-* já são os da
              identidade da DU-E (teal/petróleo), então o trilho herda a identidade sem nada à parte. As etapas,
              o conteúdo de cada passo e as regras de registro/retificação são os mesmos de antes. ── */}
          <FichaShell
            sections={ETAPAS.map((e) => ({
              id: String(e.n),
              label: e.t,
              total: e.n === 2 ? 3 : 1,
              filled: e.n === 2
                ? (itens.length ? [!semPeso.length, !semValor.length, !semQtd.length].filter(Boolean).length : 0)
                : (e.ok ? 1 : 0),
              content: (
                <div style={{ maxWidth: 1240 }}>
                  {e.n === 1 && <Passo1 d={d} itens={itens} nfes={nfes} notasDoItem={notasDoItem} />}
                  {e.n === 2 && <Passo2 moedaAviso={!d.numero && d.moeda && d.moeda !== 'BRL' ? d.moeda : null} nfes={nfes} itens={itens} editavel={!!editavel} setItemField={setItemField} semPeso={semPeso} dueId={id} onPesoDistribuido={load} gravarItens={gravarItens} />}
                  {e.n === 3 && <Passo3 nfes={nfes} itens={itens} editavel={!!editavel} setItemField={setItemField} aplicarTodos={aplicarTodos} avancado={avancado} setAvancado={setAvancado} lpcos={lpcos} setLpcos={setLpcos} />}
                  {e.n === 4 && !retificando && <Passo4 d={d} nfes={nfes} itens={itens} config={config} travado={travado} tudoPronto={tudoPronto} pendentes={pendentes} onIr={setPasso} />}
                  {e.n === 4 && retificando && <Passo4Retificacao d={d} itens={itens} config={config} travado={travado} motivo={motivo} setMotivo={setMotivo} />}
                </div>
              ),
            }))}
            active={String(passo)}
            onActive={(sid) => setPasso(Number(sid))}
            nota={<>As pendências de todas as etapas aparecem no rodapé — clique para ir até elas. Nada vai ao Portal antes de <b>{retificando ? 'Enviar retificação' : 'Registrar'}</b>.</>}
            footerInfo={
              <div style={{ minWidth: 0, fontSize: 12 }}>
                {d.avisos?.map((a: string) => <div key={a} role="alert" style={{ color: G.mustard, marginBottom: 4 }}>⚠ {a}</div>)}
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
            }
            footerActions={passo === 4 ? (retificando ? (
              <button onClick={enviarRetificacao} disabled={travado || !tudoPronto || tamMotivo(motivo) < MOTIVO_MIN || enviandoRetif || saving}
                title={travado ? 'Envio desabilitado em Configurações › DU-E' : undefined}
                style={{ ...btnMarca, opacity: (travado || !tudoPronto || tamMotivo(motivo) < MOTIVO_MIN) ? .45 : 1 }}>
                <Ico d={I.send} size={14} color="#fff" /> {enviandoRetif ? 'Enviando…' : 'Enviar retificação'}
              </button>
            ) : (
              <button onClick={registrar} disabled={!podeRegistrar || travado || !tudoPronto || registrando}
                title={travado ? 'Registro desabilitado em Configurações › DU-E' : undefined}
                style={{ ...btnMarca, opacity: (!podeRegistrar || travado || !tudoPronto) ? .45 : 1 }}>
                <Ico d={I.send} size={14} color="#fff" /> {registrando ? 'Transmitindo…' : 'Registrar no Portal'}
              </button>
            )) : undefined}
          />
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
                  <div key={n.id} style={{ fontSize: 12, fontFamily: mono, color: G.muted, wordBreak: 'break-all' }}>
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

// ── Ajuda de conferência do peso (SÓ INFORMA — nunca altera peso) ─────────────────────────────
// O João remaneja peso entre itens à mão para o valor por quilo não chamar a atenção do fiscal, e
// pediu que o sistema NÃO distribua sozinho. Aqui só mostramos: R$/kg por item (âmbar quando passa
// de LIMITE_RSKG vezes a média da DU-E — sinal RELATIVO nosso, não regra da Receita) e o total dos
// itens contra o peso dos processos, com a diferença. Escopo de módulo.
const LIMITE_RSKG = 3;
const rsKg = (it: any) => { const p = Number(it.peso_liquido || 0); return p > 0 ? Number(it.valor_local_embarque || 0) / p : null; };
const mediaRsKg = (itens: any[]) => {
  const v = itens.reduce((a, it) => a + Number(it.valor_local_embarque || 0), 0);
  const p = itens.reduce((a, it) => a + Number(it.peso_liquido || 0), 0);
  return p > 0 ? v / p : null;
};

function CelulaRsKg({ it, media }: { it: any; media: number | null }) {
  const r = rsKg(it);
  const alto = r !== null && media !== null && media > 0 && r > media * LIMITE_RSKG;
  return (
    <Td al="right" mono>
      {r === null ? <span style={{ color: G.subtle }}>—</span> : (
        <span title={alto ? `${(r / (media as number)).toFixed(1).replace('.', ',')}× a média da DU-E (R$ ${brl(media)}/kg) — o fiscal pode estranhar` : `Média da DU-E: R$ ${brl(media)}/kg`}
          style={{ color: alto ? G.mustard : undefined, fontWeight: alto ? 700 : undefined }}>
          {alto ? '▲ ' : ''}{brl(r)}
        </span>
      )}
    </Td>
  );
}

function ResumoPesos({ itens, nfes }: { itens: any[]; nfes: any[] }) {
  const soma = itens.reduce((a, it) => a + Number(it.peso_liquido || 0), 0);
  const ref = nfes.reduce((a, n) => a + Number(n.peso_processo || 0), 0);
  const temRef = nfes.length > 0 && nfes.every((n) => Number(n.peso_processo || 0) > 0);
  const dif = soma - ref;
  const fecha = Math.abs(dif) < 0.001;
  const media = mediaRsKg(itens);
  const altos = itens.filter((it) => { const r = rsKg(it); return r !== null && media !== null && r > media * LIMITE_RSKG; });
  const cor = fecha ? G.accent : G.mustard;
  return (
    <div className="id-cartao" style={{ padding: '12px 16px', marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><div style={{ fontSize: 12, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Soma dos itens</div>
          <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700 }}>{q4(soma)} kg</div></div>
        {temRef && (
          <>
            <div><div style={{ fontSize: 12, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Peso dos processos</div>
              <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700 }}>{q4(ref)} kg</div></div>
            <div><div style={{ fontSize: 12, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Diferença</div>
              <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700, color: cor }}>
                {fecha ? '✓ fecha' : `${dif > 0 ? 'sobram' : 'faltam'} ${q4(Math.abs(dif))} kg`}
              </div></div>
          </>
        )}
        {media !== null && (
          <div><div style={{ fontSize: 12, color: G.subtle, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 600 }}>Média da DU-E</div>
            <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700 }}>R$ {brl(media)}/kg</div></div>
        )}
      </div>
      {!temRef && <div style={{ fontSize: 12, color: G.subtle, marginTop: 8 }}>Sem o peso dos volumes do processo cadastrado, não há total de referência para comparar.</div>}
      {altos.length > 0 && (
        <div style={{ fontSize: 12.5, color: G.mustard, marginTop: 8, lineHeight: 1.5 }}>
          ▲ {altos.length === 1 ? `Item ${altos[0].sequencia} está` : `Itens ${altos.map((i) => i.sequencia).join(', ')} estão`} com R$/kg acima de {LIMITE_RSKG}× a média — o fiscal pode estranhar.
        </div>
      )}
      <div style={{ fontSize: 12, color: G.subtle, marginTop: 8, lineHeight: 1.5 }}>
        Só conferência: o sistema <b>não redistribui os pesos que você já informou</b> — o ajuste entre itens é seu. O total dos itens deve fechar com o peso dos processos; o aviso de R$/kg é uma comparação com a média desta DU-E, não uma regra da Receita.
      </div>
    </div>
  );
}

// ── ETAPA 2 — só o que precisa de atenção vira campo ────────────────────────────────────────
function Passo2({ moedaAviso, nfes, itens, editavel, setItemField, semPeso, dueId, onPesoDistribuido, gravarItens }: any) {
  const [confirmarRateio, setConfirmarRateio] = useState(false);
  const [rateando, setRateando] = useState(false);
  const [rateio, setRateio] = useState<any>(null);
  const [distribuindo, setDistribuindo] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [erroPeso, setErroPeso] = useState('');

  /** Rateio por nota, proporcional à quantidade. Grava antes o que está na tela (a recarga não pode perder edição). */
  async function ratear() {
    setConfirmarRateio(false); setRateando(true); setErroPeso(''); setResultado(null); setRateio(null);
    try {
      await gravarItens();
      const r = await api.post(`/due/${dueId}/ratear-peso`);
      setRateio(r.data.data);
      onPesoDistribuido();
    } catch (e: any) { setErroPeso(e?.response?.data?.message || 'Não foi possível ratear o peso.'); }
    finally { setRateando(false); }
  }

  async function distribuir() {
    setDistribuindo(true); setErroPeso(''); setResultado(null); setRateio(null);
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

      {moedaAviso && (
        <div style={{ background: FAIXA.aviso.bg, border: `1px solid ${FAIXA.aviso.borda}`, borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text, lineHeight: 1.5 }}>
          ⚠ <b>Esta DU-E está em {moedaAviso}, mas os valores vieram da NF-e em R$.</b> O sistema não converte: informe os valores em {moedaAviso} antes de registrar.
        </div>
      )}

      {erroPeso && (
        <div style={{ background: 'rgba(249,63,78,.12)', border: '1px solid rgba(249,63,78,.35)', borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text }}>
          ⚠ {erroPeso}
        </div>
      )}
      {editavel && (
        <div style={{ border: `1px solid ${G.accentEdge}`, borderRadius: 10, padding: '11px 15px', marginBottom: 14, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5, color: G.text, lineHeight: 1.5 }}>
          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            {confirmarRateio
              ? <b style={{ color: G.mustard }}>Os pesos de todos os itens serão recalculados, inclusive os que você editou. Confirma?</b>
              : <>Item em KG: peso = quantidade. Nos demais, o que sobra do peso líquido de <b>cada nota</b> é dividido pela <b>quantidade</b>.</>}
          </div>
          {confirmarRateio && <button data-atalho="fechar" onClick={() => setConfirmarRateio(false)} style={{ ...btnSec, color: '#fff', flex: 'none' }}>Cancelar</button>}
          <button onClick={() => (confirmarRateio ? ratear() : setConfirmarRateio(true))} disabled={rateando || distribuindo} style={{ ...btnPri, flex: 'none' }}>
            <Ico d={I.check} size={14} color="#04231b" /> {rateando ? 'Rateando…' : confirmarRateio ? 'Sim, ratear' : 'Ratear peso por quantidade'}
          </button>
        </div>
      )}
      {rateio && (
        <div style={{ background: 'rgba(46,212,190,.10)', border: `1px solid ${G.accentEdge}`, borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text, lineHeight: 1.5 }}>
          <b style={{ color: G.accent }}>✓ Peso rateado</b> — {rateio.mensagem}
          {(rateio.avisos || []).map((a: string) => <div key={a} style={{ color: G.mustard }}>⚠ {a}</div>)}
        </div>
      )}
      {resultado && (
        <div style={{ background: 'rgba(46,212,190,.10)', border: `1px solid ${G.accentEdge}`, borderRadius: 10, padding: '11px 15px', marginBottom: 14, fontSize: 12.5, color: G.text, lineHeight: 1.5 }}>
          <b style={{ color: G.accent }}>✓ Peso preenchido</b> — {String(resultado.mensagem || '').replace(/\*\*/g, '')}
          {resultado.bate && <> A soma dos itens bate com <b>{q4(resultado.peso_processo)} kg</b> do processo.</>}
        </div>
      )}

      {semPeso.length > 0 && (
        <div style={{ background: 'rgba(245,158,10,.10)', border: `1px solid rgba(245,158,10,.3)`, borderRadius: 10, padding: '13px 16px', marginBottom: 14, display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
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
      <ResumoPesos itens={itens} nfes={nfes} />
      <Tabela cabecalho={['Seq', 'Descrição', 'Valor no embarque', 'Valor cond. venda', 'Peso líquido (kg)', 'R$/kg', 'Qtd. estatística']}
        larguras={['5%', '25%', '15%', '15%', '15%', '10%', '15%']}>
        {porNota(itens, nfes, 7, (it: any) => (
          <tr key={it.id} style={{ borderBottom: `1px solid ${G.hairline}` }}>
            <Td mono>{it.sequencia}</Td>
            <Td>{it.descricao_complementar || '—'}</Td>
            <CelulaNum v={it.valor_local_embarque} dec={2} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'valor_local_embarque', v)} />
            <CelulaNum v={it.valor_condicao_venda} dec={2} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'valor_condicao_venda', v)} />
            <CelulaNum v={it.peso_liquido} dec={4} editavel={editavel} onChange={(v: any) => setItemField(it.id, 'peso_liquido', v)} />
            <CelulaRsKg it={it} media={mediaRsKg(itens)} />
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
function Passo3({ nfes, itens, editavel, setItemField, aplicarTodos, avancado, setAvancado, lpcos, setLpcos }: any) {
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
                {conhecido && <div style={{ fontSize: 12, color: G.subtle, marginTop: 2 }}>{conhecido.d}</div>}
              </Td>
            </tr>
          );
        })}
      </Tabela>

      <ResumoNcm itens={itens} lpcos={lpcos} setLpcos={setLpcos} editavel={editavel} />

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
              <span style={{ fontFamily: mono, fontSize: 12, color: G.subtle, width: 90, flex: 'none' }}>item {it.sequencia}</span>
              <input value={it._atr ?? ''} disabled={!editavel} onChange={(e) => setItemField(it.id, '_atr', e.target.value)}
                style={{ ...inp, fontFamily: mono, fontSize: 12 }} placeholder="[]" />
            </div>
          ))}
        </>
      )}
    </>
  );
}

// ── Resumo por NCM + LPCO ───────────────────────────────────────────────────────────────────
// Soma valor e peso por NCM (o que a Receita enxerga ao conferir a carga) e permite informar as
// licenças (LPCO) de cada NCM. O LPCO vale para TODOS os itens daquela NCM e vai no XML como
// AdditionalDocument (CategoryCode=LPCO) em cada um. Escopo de módulo (não definir no render).
function CelulaLpco({ ncm, lpcos, setLpcos, editavel }: any) {
  const [novo, setNovo] = useState('');
  const doNcm = (lpcos || []).filter((l: any) => l.ncm === ncm);
  const valido = /^[A-Z0-9]{1,11}$/.test(novo.trim().toUpperCase());
  const jaTem = doNcm.some((l: any) => l.numero === novo.trim().toUpperCase());
  const adicionar = () => {
    if (!valido || jaTem) return;
    setLpcos((a: any[]) => [...a, { ncm, numero: novo.trim().toUpperCase() }]);
    setNovo('');
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      {doNcm.map((l: any) => (
        <span key={l.numero} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: mono, fontSize: 12, padding: '2px 8px', borderRadius: 99, background: G.card, border: `1px solid ${G.border}` }}>
          {l.numero}
          {editavel && <button title="Remover este LPCO" onClick={() => setLpcos((a: any[]) => a.filter((x) => !(x.ncm === ncm && x.numero === l.numero)))} style={{ all: 'unset', cursor: 'pointer', color: G.red, fontWeight: 700 }}>×</button>}
        </span>
      ))}
      {!doNcm.length && !editavel && <span style={{ color: G.subtle }}>—</span>}
      {editavel && (
        <>
          <input value={novo} onChange={(e) => setNovo(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } }}
            maxLength={11} placeholder="E1800000067" aria-label={`Número do LPCO da NCM ${ncm}`}
            style={{ ...inp, width: 130, fontFamily: mono, fontSize: 12, padding: '4px 8px', borderColor: novo && !valido ? G.red : G.border }} />
          <button onClick={adicionar} disabled={!valido || jaTem} style={{ ...btnSec, padding: '4px 10px', fontSize: 12, opacity: valido && !jaTem ? 1 : .5 }}>Incluir</button>
        </>
      )}
    </div>
  );
}

function ResumoNcm({ itens, lpcos, setLpcos, editavel }: any) {
  const mapa = new Map<string, { ncm: string; qtd: number; vmcv: number; vmle: number; peso: number }>();
  for (const it of itens) {
    const k = String(it.ncm ?? '').trim() || '—';
    const g = mapa.get(k) ?? { ncm: k, qtd: 0, vmcv: 0, vmle: 0, peso: 0 };
    g.qtd += 1; g.vmcv += Number(it.valor_condicao_venda || 0); g.vmle += Number(it.valor_local_embarque || 0); g.peso += Number(it.peso_liquido || 0);
    mapa.set(k, g);
  }
  const linhas = [...mapa.values()];
  const tot = linhas.reduce((a, g) => ({ qtd: a.qtd + g.qtd, vmcv: a.vmcv + g.vmcv, vmle: a.vmle + g.vmle, peso: a.peso + g.peso }), { qtd: 0, vmcv: 0, vmle: 0, peso: 0 });
  if (!linhas.length) return null;
  return (
    <>
      <div style={{ marginTop: 22 }}><Titulo t="Resumo por NCM e licenças (LPCO)" s="O que a Receita vê ao conferir a carga, somado por NCM. Se alguma NCM exige licença (LPCO), informe o número aqui — ele vale para todos os itens daquela NCM." /></div>
      <Tabela cabecalho={['NCM', 'Itens', 'Valor cond. venda (VMCV)', 'Valor local embarque (VMLE)', 'Peso líquido (kg)', 'LPCO']} larguras={['11%', '7%', '17%', '17%', '16%', '32%']}>
        {linhas.map((g) => (
          <tr key={g.ncm} style={{ borderBottom: `1px solid ${G.hairline}` }}>
            <Td mono>{g.ncm}</Td>
            <Td al="right" mono>{g.qtd}</Td>
            <Td al="right" mono>{brl(g.vmcv)}</Td>
            <Td al="right" mono>{brl(g.vmle)}</Td>
            <Td al="right" mono>{q4(g.peso)}</Td>
            <Td>{g.ncm !== '—' ? <CelulaLpco ncm={g.ncm} lpcos={lpcos} setLpcos={setLpcos} editavel={editavel} /> : '—'}</Td>
          </tr>
        ))}
        <tr style={{ background: 'rgba(3,55,69,.35)' }}>
          <Td><b>Total</b></Td>
          <Td al="right" mono><b>{tot.qtd}</b></Td>
          <Td al="right" mono><b>{brl(tot.vmcv)}</b></Td>
          <Td al="right" mono><b>{brl(tot.vmle)}</b></Td>
          <Td al="right" mono><b>{q4(tot.peso)}</b></Td>
          <Td>{''}</Td>
        </tr>
      </Tabela>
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
        background: producao ? 'rgba(249,63,78,.10)' : 'rgba(255,255,255,.04)',
        border: `1px solid ${producao ? 'rgba(249,63,78,.4)' : G.border}`,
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

      {/* Resumo do que vai ser transmitido: superfície PAPEL (atenção — confira antes de enviar). */}
      <div className="id-cartao id-sup-papel" style={{ display: 'flex', gap: 30, flexWrap: 'wrap', padding: '16px 20px', marginBottom: 14 }}>
        {d.crt_numero && <Campo t="CRT" v={d.crt_numero} />}
        <Campo t={nfes.length === 1 ? 'Processo' : 'Processos'} v={d.processo} />
        <Campo t="NF-e" v={nfes.length} />
        <Campo t="Itens" v={itens.length} />
        <Campo t="Valor total" v={brl(valor)} destaque />
        <Campo t="Peso líquido" v={q4(peso) + ' kg'} />
        <Campo t="Enquadramento" v={[...new Set(itens.map((i: any) => i._enq))].join(', ') || '—'} />
      </div>

      {!tudoPronto && (
        <div style={{ background: 'rgba(249,63,78,.10)', border: '1px solid rgba(249,63,78,.35)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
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
        <div style={{ background: 'rgba(245,158,10,.10)', border: '1px solid rgba(245,158,10,.3)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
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
      <div className="id-cartao id-sup-papel" style={{ display: 'flex', gap: 30, flexWrap: 'wrap', padding: '16px 20px', marginBottom: 14 }}>
        <Campo t="DU-E" v={d.numero} destaque />
        <Campo t="Itens" v={itens.length} />
        <Campo t="Valor total" v={brl(valor)} />
        <Campo t="Peso líquido" v={q4(peso) + ' kg'} />
        <Campo t="Ambiente" v={producao ? 'PRODUÇÃO' : 'VALIDAÇÃO'} />
      </div>

      <label style={{ ...lbl, fontSize: 12 }}>Motivo da retificação (obrigatório)</label>
      <textarea value={motivo} maxLength={MOTIVO_MAX} rows={3} onChange={(e) => setMotivo(e.target.value)}
        placeholder="Ex.: Correção do peso líquido dos itens 0003 e 0004 conforme romaneio de carga."
        style={{ ...inp, fontSize: 13, lineHeight: 1.5, resize: 'vertical', borderColor: n < MOTIVO_MIN ? 'rgba(245,158,10,.5)' : G.border }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: n < MOTIVO_MIN ? G.mustard : G.muted, marginTop: 4, marginBottom: 14 }}>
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
        <div style={{ marginTop: 12, background: 'rgba(245,158,10,.10)', border: '1px solid rgba(245,158,10,.3)', borderRadius: 10, padding: '12px 16px', fontSize: 12.5, color: G.text }}>
          <b style={{ color: G.mustard }}>Envio desabilitado.</b> Ligue “Registro habilitado” em <b>Configurações › DU-E</b> (exige perfil master).
          {producao && ' Em produção também é preciso a segunda chave no servidor.'}
        </div>
      )}
    </>
  );
}

const quando = (v: any) => (v ? new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null);
const CANAL_TOM: Record<string, string> = { verde: G.green, amarelo: G.orange, laranja: G.orange, vermelho: G.red, cinza: G.red };

/** Caminho até a averbação: Registrada → Carga apresentada → Desembaraço → Embarque → Averbada.
 *  A etapa vem da SITUAÇÃO do Portal (dueVisual.situacao) e as datas, dos marcos gravados ou dos eventos.
 *  Situação de problema/encerrada marca a etapa em que parou (vermelho), em vez de fingir que anda. */
function Caminho({ d }: { d: any }) {
  const s = situacao(d.status);
  const evs: any[] = d.eventos || [];
  const evento = (re: RegExp) => evs.find((e) => e.origem !== 'SISTEMA' && re.test(String(e.evento || '')))?.data_evento;
  const datas = [
    d.data_registro,
    evento(/apresenta/i),
    d.data_desembaraco || evento(/desembara|liberad/i),
    evento(/embarq|completamente exportada/i),
    d.data_averbacao,
  ];
  const feito = (i: number) => i + 1 <= s.etapa || !!datas[i];
  const atual = ETAPAS_CAMINHO.findIndex((_, i) => !feito(i));
  const parou = s.grupo === 'problema' || s.grupo === 'encerrada';
  const consultado = quando(d.atualizado_em);
  return (
    <div className="id-cartao id-sup-meiotom" style={{ padding: '14px 18px 16px', marginBottom: 12 }}>
      {/* Texto à ESQUERDA: o canto superior direito é dos pontos do meio-tom — texto ali disputa com a textura. */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 17, fontWeight: 600, fontFamily: titulo, color: 'var(--id-forte)' }}>Caminho até a averbação</div>
        <div style={{ fontSize: 12.5, color: G.muted, marginTop: 2 }}>
          {d.ambiente !== 'producao' ? 'Ambiente de teste — a Receita não acompanha esta DU-E' : consultado ? `Atualizado ${consultado}` : 'O Portal é consultado toda manhã às 06:30'}
        </div>
      </div>
      <div className="id-cadeia">
        {ETAPAS_CAMINHO.map((nome, i) => {
          const ok = feito(i);
          const agora = !ok && i === atual;
          const classe = ok ? 'id-elo--feito' : agora ? (parou ? 'id-elo--parou' : 'id-elo--agora') : '';
          return (
            <div key={nome} className={`id-elo ${classe}`}>
              <span className="id-elo__bola">{ok ? '✓' : agora && parou ? '!' : String(i + 1).padStart(2, '0')}</span>
              <span className="id-elo__nome">{nome}</span>
              <span className="id-elo__quando">{ok ? (quando(datas[i]) || 'concluído') : agora ? (parou ? s.label : 'aguardando') : '—'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Visão pós-registro ──────────────────────────────────────────────────────────────────────
function Acompanhamento({ d, nfes, itens: itensLocais }: any) {
  // DU-E registrada FORA do AduanExp: mostra os itens COMO REGISTRADOS NO PORTAL (o despachante pode ter
  // remanejado pesos à mão); os locais são só o rascunho que montamos. Ver backend itensDoPortal().
  const doPortal = Array.isArray(d.itens_portal) && d.itens_portal.length > 0;
  const itens = doPortal ? d.itens_portal : itensLocais;
  const valor = itens.reduce((a: number, it: any) => a + Number(it.valor_condicao_venda || 0), 0);
  const peso = itens.reduce((a: number, it: any) => a + Number(it.peso_liquido || 0), 0);
  const canal = String(d.canal || '').toLowerCase();
  // Valor do resumo: na moeda da DU-E, sem centavos (o valor exato está na tabela e no XML).
  const valorCurto = (() => {
    try { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: d.moeda || 'BRL', maximumFractionDigits: 0 }).format(valor); }
    catch { return `${d.moeda || 'BRL'} ${Math.round(valor).toLocaleString('pt-BR')}`; }
  })();
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12, padding: '16px 32px 18px' }}>
      <div style={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.45fr) minmax(0,.8fr) minmax(0,1.15fr) minmax(0,1fr) minmax(0,.8fr)', gap: 10, marginBottom: 12 }}>
          {/* Número registrado em PRODUÇÃO = superfície MARCA (positivo). Em validação fica escura: é teste. */}
          <div className={`id-cartao id-kpi ${d.ambiente === 'producao' ? 'id-sup-marca' : ''}`}>
            <div className="id-kpi__r">Número da DU-E</div>
            <div className="id-kpi__v" style={{ fontFamily: mono, fontSize: 20, fontWeight: 500 }}>{d.numero || '—'}</div>
            <div className="id-kpi__a" style={{ fontFamily: mono, display: 'flex', alignItems: 'center', gap: 8 }} title={d.ruc || ''}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.ruc ? `RUC ${d.ruc}` : 'RUC ainda não recebido'}</span>
              {d.ruc && <button type="button" className="id-btn id-btn--sec id-btn--compacto" style={{ flex: 'none', height: 24, padding: '0 8px', fontSize: 12 }} title="Copiar o RUC" onClick={() => { navigator.clipboard?.writeText(String(d.ruc)).catch(() => {}); }}>Copiar</button>}
            </div>
          </div>
          <div className="id-cartao id-kpi">
            <div className="id-kpi__r">Canal</div>
            <div className="id-kpi__v" style={{ fontSize: 22, color: CANAL_TOM[canal] || '#fff' }}>{canal ? canal[0].toUpperCase() + canal.slice(1) : '—'}</div>
            <div className="id-kpi__a">{canal === 'verde' ? 'sem conferência' : canal ? 'com conferência' : 'sai na apresentação'}</div>
          </div>
          <div className="id-cartao id-kpi">
            <div className="id-kpi__r">Valor</div>
            <div className="id-kpi__v" style={{ fontSize: 22 }} title={`${d.moeda || 'BRL'} ${brl(valor)}`}>{valorCurto}</div>
            <div className="id-kpi__a">{itens.length} {itens.length === 1 ? 'item' : 'itens'} · {nfes.length} NF-e</div>
          </div>
          <div className="id-cartao id-kpi">
            <div className="id-kpi__r">Peso líquido</div>
            <div className="id-kpi__v" style={{ fontSize: 22 }}>{Number(peso).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg</div>
            <div className="id-kpi__a">{doPortal ? 'como registrado no Portal' : 'soma dos itens'}</div>
          </div>
          <div className="id-cartao id-kpi">
            <div className="id-kpi__r">Registrada</div>
            <div className="id-kpi__v" style={{ fontSize: 22 }}>{d.data_registro ? new Date(d.data_registro).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '—'}</div>
            <div className="id-kpi__a">{d.data_registro ? new Date(d.data_registro).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}</div>
          </div>
        </div>
        {Array.isArray(d.avisos) && d.avisos.length > 0 && (
          <div role="alert" style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, border: '1px solid color-mix(in srgb, var(--id-aviso) 45%, transparent)', background: 'color-mix(in srgb, var(--id-aviso) 10%, transparent)' }}>
            {d.avisos.map((a: string) => <div key={a} style={{ fontSize: 13, color: G.text, lineHeight: 1.6 }}>⚠ {a}</div>)}
          </div>
        )}
        {Array.isArray(d.alertas) && d.alertas.length > 0 && (
          <div role="alert" style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, border: '1px solid color-mix(in srgb, var(--id-risco) 45%, transparent)', background: 'color-mix(in srgb, var(--id-risco) 10%, transparent)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#fff', marginBottom: 4 }}>⚠ O Portal Único sinaliza nesta DU-E</div>
            {d.alertas.map((a: any) => <div key={a.codigo} style={{ fontSize: 13, color: G.text, lineHeight: 1.6 }}>• {a.texto}</div>)}
          </div>
        )}
        <Caminho d={d} />
        <ListaNfes nfes={nfes} />
        {doPortal ? (
          <div style={{ fontSize: 12.5, color: G.muted, margin: '0 0 6px' }}>
            Itens <b style={{ color: G.text }}>como registrados no Portal Único</b> (DU-E registrada fora do AduanExp) — pesos e valores são os declarados, não os do rascunho.
          </div>
        ) : d.numero && !d.transmitida_aqui ? (
          <div style={{ fontSize: 12.5, color: G.muted, margin: '0 0 6px' }}>
            DU-E registrada fora do AduanExp: os itens abaixo são o rascunho daqui. Use <b style={{ color: G.text }}>Consultar</b> para trazer os itens como foram registrados no Portal.
          </div>
        ) : null}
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
      <div className="id-cartao" style={{ width: 330, flex: 'none', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '14px 16px 10px' }}>
          <div style={{ fontSize: 17, fontWeight: 600, fontFamily: titulo, color: '#fff' }}>Histórico</div>
          <div style={{ fontSize: 12.5, color: G.muted }}>Portal Único e AduanExp, mais recente no topo</div>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 16px 14px' }}>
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
        <tr style={{ background: 'rgba(3,55,69,.45)', borderBottom: `1px solid ${G.hairline}` }}>
          <td colSpan={cols} style={{ padding: '7px 12px', fontSize: 12, fontFamily: mono, color: G.texto2 }}>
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
  <div className="id-cartao" style={{ padding: '10px 14px', marginBottom: 12, maxHeight: 150, overflowY: 'auto' }}>
    <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle, marginBottom: 5 }}>
      NF-e de exportação {nfes.length === 1 ? 'referenciada' : `desta DU-E (${nfes.length})`}
    </div>
    {nfes.length === 0 && <div style={{ fontSize: 12, color: G.muted }}>—</div>}
    {nfes.map((n: any) => (
      <div key={n.nfe_saida_id || n.processo_id} style={{ fontSize: 12, fontFamily: mono, color: G.text, wordBreak: 'break-all', lineHeight: 1.7 }}>
        <b>NF-e {n.nfe_numero ?? '—'}</b> · processo {n.processo_numero} · <span style={{ color: G.muted }}>{n.chave_acesso || 'sem chave'}</span>
      </div>
    ))}
  </div>
);

// ── Peças ───────────────────────────────────────────────────────────────────────────────────
const Titulo = ({ t, s }: { t: string; s: string }) => (
  <div style={{ marginBottom: 14 }}>
    <div style={{ fontSize: 18, fontWeight: 600, color: '#fff', fontFamily: titulo }}>{t}</div>
    <div style={{ fontSize: 13, color: G.muted, marginTop: 2, lineHeight: 1.5 }}>{s}</div>
  </div>
);
const Campo = ({ t, v, destaque }: { t: string; v: any; destaque?: boolean }) => (
  <div>
    <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle }}>{t}</div>
    <div style={{ fontSize: destaque ? 20 : 15, fontWeight: destaque ? 500 : 600, color: 'var(--id-forte)', fontFamily: destaque ? titulo : undefined, marginTop: 2 }}>{v ?? '—'}</div>
  </div>
);
const Nota = ({ children }: { children: React.ReactNode }) => (
  <div style={{ display: 'flex', gap: 9, marginTop: 12, fontSize: 12, color: G.muted, lineHeight: 1.55 }}>
    <Ico d={I.info} size={14} color={G.subtle} /><div>{children}</div>
  </div>
);
const FAIXA = {
  erro: { bg: 'color-mix(in srgb, var(--id-risco) 10%, var(--id-abismo))', borda: 'color-mix(in srgb, var(--id-risco) 30%, transparent)', ico: '⚠' },
  aviso: { bg: 'color-mix(in srgb, var(--id-aviso) 10%, var(--id-abismo))', borda: 'color-mix(in srgb, var(--id-aviso) 30%, transparent)', ico: '✎' },
  ok: { bg: 'color-mix(in srgb, var(--id-ok) 10%, var(--id-abismo))', borda: 'color-mix(in srgb, var(--id-ok) 30%, transparent)', ico: '✓' },
} as const;
const Faixa = ({ tom, children }: { tom: keyof typeof FAIXA; children: React.ReactNode }) => (
  <div style={{ background: FAIXA[tom].bg, color: G.text, padding: '9px 32px', fontSize: 12.5, lineHeight: 1.5, flex: 'none', borderBottom: `1px solid ${FAIXA[tom].borda}` }}>{FAIXA[tom].ico} {children}</div>
);
const Tabela = ({ cabecalho, larguras, children }: { cabecalho: string[]; larguras: string[]; children: React.ReactNode }) => (
  <div className="id-cartao" style={{ overflow: 'hidden' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr style={{ borderBottom: `1px solid ${G.border}` }}>
        {cabecalho.map((c, i) => (
          <th key={c} style={{ width: larguras[i], textAlign: i >= 3 ? 'right' : 'left', padding: '9px 12px', fontSize: 12, textTransform: 'uppercase', letterSpacing: '.06em', color: G.subtle, fontWeight: 600 }}>{c}</th>
        ))}
      </tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
const Td = ({ children, al, mono: m }: { children: React.ReactNode; al?: 'right'; mono?: boolean }) => (
  <td style={{ padding: '9px 12px', fontSize: 13, color: G.text, textAlign: al || 'left', fontFamily: m ? mono : undefined, verticalAlign: 'top' }}>{children}</td>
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
          background: falta ? 'rgba(249,63,78,.10)' : 'transparent',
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
        <button data-atalho="fechar" onClick={onClose} style={{ ...btnSec, color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>Fechar</button>
      </div>
      <pre style={{ flex: 1, minHeight: 0, overflow: 'auto', background: 'var(--id-abismo)', border: '1px solid var(--id-borda)', color: 'var(--id-texto-2)', padding: 16, borderRadius: 8, fontSize: 12, fontFamily: mono, margin: 0 }}>
        {erro || xml || 'Gerando…'}
      </pre>
    </div>
  );
}
