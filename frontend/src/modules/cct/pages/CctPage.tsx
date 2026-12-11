import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { Placa } from '@/shared/components/Placa';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

// CCT — manifestação dos dados de embarque do MIC/DTA no Portal Único, pelo TRANSPORTADOR (26/11/2026).
// Backend: backend/src/modules/cct/*. Levantamento: docs/due/CCT_MANIFESTACAO_2026-11-26.md.
// Regras: o segredo da chave entra uma vez e nunca volta; produção só com a trava do master ligada;
// manifestar SEMPRE passa pela conferência (pendências em português antes de transmitir).

// 11/12/2026 — identidade (.id-raiz): cores só por tokens; campos `idl-campo`, botões `id-btn`.
const G = {
  border: 'var(--id-borda)', text: 'var(--id-texto)', muted: 'var(--id-texto-3)',
  green: 'var(--id-ok)', red: 'var(--id-risco)', amber: 'var(--id-aviso)',
};
const mono = 'var(--id-f-tecnica)';
const lbl: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, color: G.muted, fontWeight: 600 };
const tom = (cor: string, p: number) => `color-mix(in srgb, ${cor} ${p}%, transparent)`;
const scrim: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgb(0 8 9 / .62)', backdropFilter: 'blur(2px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 };
const janela: React.CSSProperties = { background: 'var(--id-cartao)', border: `1px solid ${G.border}`, borderRadius: 14, maxHeight: '100%', overflowY: 'auto', padding: 22, display: 'flex', flexDirection: 'column', gap: 14, color: G.text };
const fmtNum = (v: any, c = 2) => (v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }));
const dBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const dhBR = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const ambRot = (a?: string) => (a === 'producao' ? 'PRODUÇÃO' : 'VALIDAÇÃO (teste)');
const erroMsg = (e: any, pad: string) => e?.response?.data?.message || pad;

const SITUACAO: Record<string, { t: string; c: string }> = {
  MANIFESTADA: { t: 'Manifestado', c: 'ok' }, ENVIANDO: { t: 'Enviando…', c: 'aviso' }, EM_DUVIDA: { t: 'Em dúvida — consultar', c: 'aviso' },
  REJEITADA: { t: 'Rejeitado', c: 'risco' }, ERRO: { t: 'Erro', c: 'risco' },
};

function Selo({ status, situacao }: { status?: string | null; situacao?: string | null }) {
  const s = status ? SITUACAO[status] : null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
      <span className={`id-situ id-situ--${s?.c || 'neutra'}`}><span className="id-ponto" aria-hidden />{s ? s.t : 'A manifestar'}</span>
      {situacao ? <span style={{ color: G.muted }}>· {situacao}</span> : null}
    </span>
  );
}

// ── Conferência de um MIC (prévia) ───────────────────────────────────────────────────────────
function ConferenciaModal({ mic, tipos, ambiente, onClose, onEnviado }: { mic: any; tipos: any[]; ambiente: string; onClose: () => void; onEnviado: (r: any[]) => void }) {
  const [p, setP] = useState<any>(null);
  const [err, setErr] = useState('');
  const [frete, setFreteRaw] = useState(mic.frete_usd ?? '');
  const [tipo, setTipoRaw] = useState(mic.tipo_volume_codigo ?? '');
  const setFrete = (v: string) => { setFreteRaw(v); setSalvos(false); setConfirmar(false); };
  const setTipo = (v: string) => { setTipoRaw(v); setSalvos(false); setConfirmar(false); };
  const [sv, setSv] = useState(false);
  const [verXml, setVerXml] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const carregar = useCallback(() => {
    setErr('');
    api.get(`/cct/mics/${mic.id}/previa`).then((r) => setP(r.data.data)).catch((e) => setErr(erroMsg(e, 'Erro ao conferir.')));
  }, [mic.id]);
  useEffect(() => { carregar(); }, [carregar]);
  async function salvarDados() {
    setSv(true); setErr('');
    try { await api.put(`/cct/mics/${mic.id}/dados`, { frete_usd: frete === '' ? null : frete, tipo_volume_codigo: tipo || null }); setSalvos(true); carregar(); }
    catch (e) { setErr(erroMsg(e, 'Erro ao salvar.')); } finally { setSv(false); }
  }
  async function enviar() {
    setSv(true); setErr('');
    // O ambiente que o operador VIU vai junto: se mudou no servidor, ele recusa (revisão 26/11, achado 5).
    try { const r = await api.post('/cct/manifestar', { mic_ids: [mic.id], ambiente }); onEnviado(r.data.data.resultados); }
    catch (e) { setErr(erroMsg(e, 'Erro ao manifestar.')); setSv(false); setConfirmar(false); }
  }
  // Frete/tipo digitados e NÃO salvos não podem ser confundidos com o que vai no XML (achado 13).
  const sujo = String(frete ?? '') !== String(mic.frete_usd ?? '') || String(tipo ?? '') !== String(mic.tipo_volume_codigo ?? '');
  const [salvos, setSalvos] = useState(false);
  const pendenteSalvar = sujo && !salvos;
  const ok = p && !p.pendencias?.length && !pendenteSalvar;
  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 720, maxWidth: '100%' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Conferência — MIC {mic.numero}</div>
          <div style={{ fontSize: 12.5, color: G.muted, marginTop: 4 }}>Ambiente: <b style={{ color: ambiente === 'producao' ? G.amber : G.text }}>{ambRot(ambiente)}</b> · {mic.transportadora || 'sem transportadora'}</div>
        </div>
        {err && <div style={{ color: G.red, fontSize: 13 }}>⚠ {err}</div>}
        {!p && !err && <div style={{ color: G.muted }}>Conferindo…</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <label style={{ ...lbl, flex: '1 1 220px' }}>Frete em dólar (USD) — o CCT só aceita dólar
            <input value={frete} onChange={(e) => setFrete(e.target.value)} placeholder="Ex.: 167,00" className="idl-campo" style={{ fontFamily: mono }} />
          </label>
          <label style={{ ...lbl, flex: '1 1 220px' }}>Tipo de volume
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="idl-campo">
              <option value="">(padrão da configuração)</option>
              {tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.codigo} — {t.descricao}</option>)}
            </select>
          </label>
          <button data-atalho="salvar" onClick={salvarDados} disabled={sv} className="id-btn id-btn--sec">Salvar no MIC</button>
        </div>
        {p?.pendencias?.length > 0 && (
          <div style={{ border: `1px solid ${tom(G.red, 33)}`, borderRadius: 10, padding: '10px 14px', background: tom(G.red, 7) }}>
            <div style={{ fontWeight: 700, color: G.red, marginBottom: 6 }}>Falta resolver antes de manifestar ({p.pendencias.length})</div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
              {p.pendencias.map((x: string, i: number) => <li key={i}>{x}</li>)}
            </ul>
          </div>
        )}
        {ok && p.resumo && (
          <div style={{ border: `1px solid ${tom(G.green, 33)}`, borderRadius: 10, padding: '10px 14px', background: tom(G.green, 6), display: 'grid', gridTemplateColumns: '160px 1fr', gap: '4px 12px', fontSize: 13 }}>
            <span style={{ color: G.muted }}>Veículo</span><span style={{ fontFamily: mono }}>{p.resumo.veiculo}</span>
            <span style={{ color: G.muted }}>Condutor</span><span>{p.resumo.condutor}</span>
            <span style={{ color: G.muted }}>CRT</span><span style={{ fontFamily: mono }}>{p.resumo.crt || '— (transporte próprio)'}</span>
            <span style={{ color: G.muted }}>NF-e</span><span style={{ fontFamily: mono }}>{p.resumo.nfes.join(', ')}</span>
            <span style={{ color: G.muted }}>Volumes / peso</span><span>{p.resumo.volumes ?? '—'} · {fmtNum(p.resumo.peso_bruto, 3)} kg</span>
            <span style={{ color: G.muted }}>Valor FOT / frete</span><span>{fmtNum(p.resumo.valor_fot)} · US$ {fmtNum(p.resumo.frete_usd)}</span>
            <span style={{ color: G.muted }}>Rota</span><span style={{ fontFamily: mono }}>{p.resumo.rota}</span>
          </div>
        )}
        {ok && (
          <div>
            <button onClick={() => setVerXml(!verXml)} className="id-btn id-btn--sec id-btn--compacto">{verXml ? 'Esconder' : 'Ver'} o XML que será enviado</button>
            {verXml && <pre style={{ marginTop: 8, maxHeight: 260, overflow: 'auto', background: 'rgba(0,0,0,.35)', borderRadius: 8, padding: 10, fontSize: 12, fontFamily: mono }}>{p.xml}</pre>}
          </div>
        )}
        {confirmar && ok && (
          <div style={{ border: `1px solid ${tom(G.amber, 55)}`, borderRadius: 10, padding: '10px 14px', background: tom(G.amber, 8), fontSize: 13, lineHeight: 1.5 }}>
            Vai transmitir a manifestação do MIC <b>{mic.numero}</b> ao Portal Único em <b>{ambRot(ambiente)}</b>, em nome da transportadora
            (chave de acesso dela).{ambiente === 'producao' ? ' Em produção isto vale perante a Receita e o MIC fica travado para edição.' : ''} Confirma?
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
          {pendenteSalvar && p && !p.pendencias?.length && <span style={{ fontSize: 12.5, color: G.amber, marginRight: 'auto' }}>Você alterou frete/tipo de volume — clique em “Salvar no MIC” antes de manifestar.</span>}
          <button data-atalho="fechar" onClick={onClose} disabled={sv} className="id-btn id-btn--sec">Fechar</button>
          {!confirmar
            ? <button onClick={() => setConfirmar(true)} disabled={!ok || sv} className="id-btn id-btn--acao">Manifestar no CCT</button>
            : <button onClick={enviar} disabled={sv} className="id-btn id-btn--acao">{sv ? 'Transmitindo…' : 'Sim, transmitir'}</button>}
        </div>
      </div>
    </div>
  );
}

function ResultadosModal({ resultados, onClose }: { resultados: any[]; onClose: () => void }) {
  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 640, maxWidth: '100%' }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>Resultado do envio</div>
        {resultados.map((r) => (
          <div key={r.mic_id} style={{ borderTop: `1px solid ${G.border}`, paddingTop: 10, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <b style={{ fontFamily: mono }}>{r.mic || r.mic_id}</b>
              <span style={{ color: r.ok ? G.green : (r.status === 'EM_DUVIDA' ? G.amber : G.red), fontWeight: 700 }}>
                {r.ok ? 'Manifestado' : r.status === 'PENDENTE' ? 'Não enviado (pendências)' : r.status === 'EM_DUVIDA' ? 'Em dúvida' : r.status === 'DUPLICADA' ? 'Já manifestado' : 'Recusado'}
              </span>
            </div>
            {r.numero_rut && <div style={{ color: G.muted }}>RUT: <span style={{ fontFamily: mono }}>{r.numero_rut}</span></div>}
            {r.mensagem && <div style={{ color: G.muted, marginTop: 4 }}>{r.mensagem}</div>}
            {r.pendencias?.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18, color: G.muted }}>{r.pendencias.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
            {r.status === 'EM_DUVIDA' && <div style={{ color: G.amber, marginTop: 4 }}>A conexão caiu depois do envio. Use “Consultar” na linha do MIC — o sistema confere no Portal se entrou. Não reenvie antes disso.</div>}
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--acao">OK</button></div>
      </div>
    </div>
  );
}

// Saída humana para envio em dúvida (só master): quem conferiu no Portal decide, com motivo registrado.
function ResolverModal({ mic, onClose, onSaved }: { mic: any; onClose: () => void; onSaved: () => void }) {
  const [desfecho, setDesfecho] = useState<'manifestada' | 'nao_entrou' | ''>('');
  const [motivo, setMotivo] = useState('');
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  async function salvar() {
    setSv(true); setErr('');
    try { await api.post(`/cct/manifestacoes/${mic.manif_id}/resolver`, { desfecho, motivo }); onSaved(); }
    catch (e) { setErr(erroMsg(e, 'Erro ao resolver.')); } finally { setSv(false); }
  }
  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 540, maxWidth: '100%' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Resolver envio em dúvida — MIC {mic.numero}</div>
          <div style={{ fontSize: 12.5, color: G.muted, marginTop: 4, lineHeight: 1.5 }}>
            Use só se o “Consultar” não resolver. Antes, confira no Portal Único (Carga e Trânsito → Manifestação dos Dados de Embarque → Consultar) se este MIC aparece.
          </div>
        </div>
        {err && <div style={{ color: G.red, fontSize: 13 }}>⚠ {err}</div>}
        <label style={{ display: 'flex', gap: 8, fontSize: 13 }}><input type="radio" checked={desfecho === 'manifestada'} onChange={() => setDesfecho('manifestada')} /> Aparece no Portal — entrou</label>
        <label style={{ display: 'flex', gap: 8, fontSize: 13 }}><input type="radio" checked={desfecho === 'nao_entrou'} onChange={() => setDesfecho('nao_entrou')} /> Não aparece no Portal — não entrou (libera enviar de novo)</label>
        <label style={lbl}>Como você conferiu (fica registrado)
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: consultei pela DU-E no Portal às 15h, não há manifestação" className="idl-campo" />
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button onClick={salvar} disabled={sv || !desfecho || motivo.trim().length < 10} className="id-btn id-btn--acao">{sv ? 'Salvando…' : 'Registrar'}</button>
        </div>
      </div>
    </div>
  );
}

// ── Aba Chaves de acesso ─────────────────────────────────────────────────────────────────────
function ChaveForm({ alvo, onClose, onSaved }: { alvo: { transportadora_id: string; nome: string; ambiente: string }; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ client_id: '', client_secret: '', cpf_titular: '', expira_em: '' });
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false);
  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  async function salvar() {
    setSv(true); setErr('');
    try { await api.put('/cct/chaves', { ...f, transportadora_id: alvo.transportadora_id, ambiente: alvo.ambiente }); onSaved(); }
    catch (e) { setErr(erroMsg(e, 'Erro ao salvar.')); } finally { setSv(false); }
  }
  return (
    <div style={scrim}>
      <div style={{ ...janela, width: 520, maxWidth: '100%' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Chave de acesso — {alvo.nome}</div>
          <div style={{ fontSize: 12.5, color: G.muted, marginTop: 4, lineHeight: 1.5 }}>
            Ambiente <b style={{ color: G.text }}>{ambRot(alvo.ambiente)}</b>. O representante da transportadora gera no Portal Único:
            ícone de usuário → <b>Chaves de acesso</b> → Incluir → Pessoa Física → perfil <b>Transportador (TRANSPORT)</b>.
            A senha fica cifrada e <b>nunca</b> volta para a tela. Não use a chave da DU-E aqui.
          </div>
        </div>
        {err && <div style={{ color: G.red, fontSize: 13 }}>⚠ {err}</div>}
        <label style={lbl}>Client-Id<input value={f.client_id} onChange={(e) => set('client_id', e.target.value)} autoComplete="off" className="idl-campo" style={{ fontFamily: mono }} /></label>
        <label style={lbl}>Client-Secret (senha)<input type="password" value={f.client_secret} onChange={(e) => set('client_secret', e.target.value)} autoComplete="new-password" className="idl-campo" style={{ fontFamily: mono }} /></label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label style={lbl}>CPF do titular da chave<input value={f.cpf_titular} onChange={(e) => set('cpf_titular', e.target.value)} placeholder="000.000.000-00" className="idl-campo" style={{ fontFamily: mono }} /></label>
          <label style={lbl}>Validade (a que o Portal mostrou)<input type="date" value={f.expira_em} onChange={(e) => set('expira_em', e.target.value)} className="idl-campo" /></label>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button data-atalho="fechar" onClick={onClose} className="id-btn id-btn--sec">Cancelar</button>
          <button data-atalho="salvar" onClick={salvar} disabled={sv || !f.client_id || !f.client_secret} className="id-btn id-btn--acao">{sv ? 'Salvando…' : 'Salvar chave'}</button>
        </div>
      </div>
    </div>
  );
}

function StatusChave({ k }: { k: any }) {
  if (!k?.configurada) return <span style={{ color: G.muted, fontSize: 12.5 }}>Não cadastrada</span>;
  const venc = k.dias_para_expirar != null && k.dias_para_expirar < 0;
  const perto = k.dias_para_expirar != null && k.dias_para_expirar <= 30;
  return (
    <span style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ color: venc ? G.red : G.green, fontWeight: 700 }}>{venc ? 'Vencida' : 'Configurada'}</span>
      <span style={{ color: G.muted, fontFamily: mono }}>{k.client_id_mascarado} · CPF {k.cpf_titular}</span>
      <span style={{ color: perto ? G.amber : G.muted }}>vale até {dBR(k.expira_em)}</span>
    </span>
  );
}

function AbaChaves({ isMaster, recarga, onCadastrar }: { isMaster: boolean; recarga: number; onCadastrar: (a: { transportadora_id: string; nome: string; ambiente: string }) => void }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const load = useCallback((silencioso?: unknown) => { if (silencioso !== true) setLoading(true); api.get('/cct/chaves').then((r) => setRows(r.data.data)).finally(() => setLoading(false)); }, []);
  useRecarregarAoVoltar(() => load(true));
  useEffect(() => { load(); }, [load, recarga]);
  async function testar(tid: string, ambiente: string) {
    setMsg(null);
    try { const r = await api.post('/cct/chaves/testar', { transportadora_id: tid, ambiente }); setMsg({ ok: true, t: r.data.data.mensagem }); }
    catch (e) { setMsg({ ok: false, t: erroMsg(e, 'Falha ao autenticar.') }); }
  }
  async function apagar(tid: string, ambiente: string) {
    if (!window.confirm(`Apagar a chave de ${ambRot(ambiente)} desta transportadora do AduanExp? (Para invalidar de vez, revogue também no Portal.)`)) return;
    await api.delete('/cct/chaves', { params: { transportadora_id: tid, ambiente } }); load();
  }
  const cel = (r: any, amb: 'producao' | 'validacao') => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <StatusChave k={r[amb]} />
      {isMaster && (
        <span style={{ display: 'flex', gap: 6, flex: 'none' }}>
          <button onClick={() => onCadastrar({ transportadora_id: r.transportadora_id, nome: r.nome, ambiente: amb })} className="id-btn id-btn--sec id-btn--compacto">{r[amb]?.configurada ? 'Trocar' : 'Cadastrar'}</button>
          {r[amb]?.configurada && <button onClick={() => testar(r.transportadora_id, amb)} className="id-btn id-btn--sec id-btn--compacto">Testar</button>}
          {r[amb]?.configurada && <button onClick={() => apagar(r.transportadora_id, amb)} className="id-btn id-btn--sec id-btn--compacto" style={{ color: G.red }}>Apagar</button>}
        </span>
      )}
    </div>
  );
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontSize: 13, color: G.muted, lineHeight: 1.5 }}>
        Cada transportadora manifesta com a <b style={{ color: G.text }}>chave de acesso do seu representante</b> (perfil Transportador). O teste só autentica — nada é lido nem gravado.
        {!isMaster && <span style={{ color: G.amber }}> Somente o administrador (master) cadastra chaves.</span>}
      </div>
      {msg && <div style={{ fontSize: 13, color: msg.ok ? G.green : G.red }}>{msg.ok ? '✓' : '⚠'} {msg.t}</div>}
      <div className="id-cartao idm-quadro">
        <DataGrid rows={rows} loading={loading} rowKey={(r: any) => r.transportadora_id} fill emptyText="Nenhuma transportadora ativa."
          columns={[
            { key: 'nome', label: 'Transportadora', render: (r: any) => <span style={{ fontWeight: 600 }}>{r.nome}</span> },
            { key: 'cnpj', label: 'CNPJ', width: 170, mono: true },
            { key: 'producao', label: 'Produção', width: 380, sortable: false, render: (r: any) => cel(r, 'producao') },
            { key: 'validacao', label: 'Validação (teste)', width: 380, sortable: false, render: (r: any) => cel(r, 'validacao') },
          ]} />
      </div>
    </div>
  );
}

// ── Aba Configuração ─────────────────────────────────────────────────────────────────────────
function AbaConfig({ cfg, isMaster, onSaved }: { cfg: any; isMaster: boolean; onSaved: () => void }) {
  const [f, setF] = useState<any>(cfg);
  const [err, setErr] = useState(''); const [sv, setSv] = useState(false); const [ok, setOk] = useState(false);
  useEffect(() => { setF(cfg); }, [cfg]);
  const set = (k: string, v: any) => { setOk(false); setF((x: any) => ({ ...x, [k]: v })); };
  async function salvar() {
    // Confirma sempre que o RESULTADO for "produção liberada" e antes não era — em qualquer ordem de cliques (achado 9).
    const antes = cfg.ambiente === 'producao' && !!cfg.manifestacao_habilitada;
    const depois = f.ambiente === 'producao' && !!f.manifestacao_habilitada;
    if (depois && !antes && !window.confirm('Ligar a manifestação em PRODUÇÃO? A partir daí o botão “Manifestar” transmite de verdade à Receita.')) return;
    setSv(true); setErr('');
    try {
      await api.put('/cct/config', { ambiente: f.ambiente, manifestacao_habilitada: f.manifestacao_habilitada, tipo_volume_padrao: f.tipo_volume_padrao || null,
        frete_forma_pagamento_padrao: f.frete_forma_pagamento_padrao || null, consignado_a_ordem_padrao: f.consignado_a_ordem_padrao === '' ? null : f.consignado_a_ordem_padrao });
      setOk(true); onSaved();
    } catch (e) { setErr(erroMsg(e, 'Erro ao salvar.')); } finally { setSv(false); }
  }
  const dis = !isMaster;
  return (
    <div style={{ maxWidth: 760, flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!isMaster && <div style={{ color: G.amber, fontSize: 13 }}>Somente o administrador (master) altera a configuração do CCT.</div>}
      {err && <div style={{ color: G.red, fontSize: 13 }}>⚠ {err}</div>}
      <div className="ide-duas">
        <label style={lbl}>Ambiente do Portal
          <select disabled={dis} value={f.ambiente || 'validacao'} onChange={(e) => set('ambiente', e.target.value)} className="idl-campo">
            <option value="validacao">Validação (teste — não vale perante a Receita)</option>
            <option value="producao">Produção</option>
          </select>
        </label>
        <label style={{ ...lbl, justifyContent: 'flex-end' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: G.text, fontWeight: 500, fontSize: 13, height: 36 }}>
            <input type="checkbox" disabled={dis} checked={!!f.manifestacao_habilitada} onChange={(e) => set('manifestacao_habilitada', e.target.checked)} />
            Manifestação em <b>produção</b> liberada
          </span>
        </label>
        <label style={lbl}>Tipo de volume padrão
          <select disabled={dis} value={f.tipo_volume_padrao || ''} onChange={(e) => set('tipo_volume_padrao', e.target.value)} className="idl-campo">
            <option value="">(nenhum)</option>
            {(cfg.tipos_embalagem || []).map((t: any) => <option key={t.codigo} value={t.codigo}>{t.codigo} — {t.descricao}</option>)}
          </select>
        </label>
        <label style={lbl}>Forma de pagamento do frete (padrão)
          <select disabled={dis} value={f.frete_forma_pagamento_padrao || ''} onChange={(e) => set('frete_forma_pagamento_padrao', e.target.value)} className="idl-campo">
            <option value="">(nenhuma)</option><option value="COLLECT">Collect (a pagar no destino)</option><option value="PREPAID">Prepaid (pago na origem)</option>
          </select>
        </label>
        <label style={lbl}>Carga consignada à ordem? (padrão)
          <select disabled={dis} value={f.consignado_a_ordem_padrao == null ? '' : String(f.consignado_a_ordem_padrao)} onChange={(e) => set('consignado_a_ordem_padrao', e.target.value === '' ? '' : e.target.value === 'true')} className="idl-campo">
            <option value="">(não definido)</option><option value="true">Sim</option><option value="false">Não</option>
          </select>
        </label>
      </div>
      <div>
        <div style={{ fontSize: 12, color: G.muted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 6 }}>Rotas dos corredores (referência SoftHam)</div>
        {(cfg.rotas || []).map((r: any) => (
          <div key={r.corredor_codigo} style={{ fontSize: 13, color: G.text, lineHeight: 1.6 }}>
            <b style={{ fontFamily: mono }}>{r.corredor_codigo}</b> · saída URF {r.urf_saida} / recinto {r.ra_saida} · {r.cidade_saida} → {r.cidade_destino} ({r.nome_aduana_destino}, aduana {r.aduana_destino}) · {r.tempo_percurso_h} h
          </div>
        ))}
      </div>
      {isMaster && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button data-atalho="salvar" onClick={salvar} disabled={sv} className="id-btn id-btn--acao">{sv ? 'Salvando…' : 'Salvar configuração'}</button>
          {ok && <span style={{ color: G.green, fontSize: 13 }}>✓ Salvo</span>}
        </div>
      )}
    </div>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────────────────────
type Aba = 'manifestacoes' | 'chaves' | 'config';

export function CctPage() {
  const isMaster = useAuthStore((s) => s.user?.role) === 'master';
  const [aba, setAba] = useState<Aba>('manifestacoes');
  const [cfg, setCfg] = useState<any>(null);
  const [dados, setDados] = useState<any>({ mics: [] });
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [conferir, setConferir] = useState<any>(null);
  const [resultados, setResultados] = useState<any[] | null>(null);
  const [consultando, setConsultando] = useState<string | null>(null);
  const [aviso, setAviso] = useState('');
  const [resolvendo, setResolvendo] = useState<any>(null);

  const loadCfg = useCallback(() => api.get('/cct/config').then((r) => setCfg(r.data.data)).catch((e) => setErro(erroMsg(e, 'Erro ao carregar o CCT.'))), []);
  const load = useCallback((silencioso?: unknown) => {
    if (silencioso !== true) setLoading(true);
    api.get('/cct/mics', { params: { dias: 60 } }).then((r) => { setDados(r.data.data); setErro(''); })
      .catch((e) => setErro(erroMsg(e, 'Erro ao carregar os MICs.'))).finally(() => setLoading(false));
  }, []);
  useEffect(() => { loadCfg(); load(); }, [loadCfg, load]);
  useRecarregarAoVoltar(() => load(true));

  async function consultar(m: any) {
    setConsultando(m.manif_id); setErro(''); setAviso('');
    try {
      const r = await api.post(`/cct/manifestacoes/${m.manif_id}/consultar`);
      const d = r.data.data;
      setAviso(d.aviso || (d.encontrado ? `MIC ${m.numero} consta no CCT: ${d.situacao}.` : `MIC ${m.numero}: consulta registrada.`));
      load();
    } catch (e) { setErro(erroMsg(e, 'Erro ao consultar o Portal.')); } finally { setConsultando(null); }
  }

  const rows = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (dados.mics || []).filter((m: any) => !q || [m.numero, m.placas, m.transportadora, m.cliente, m.crt_numero].some((x) => String(x || '').toLowerCase().includes(q)));
  }, [dados, busca]);
  const ambiente = dados.ambiente || cfg?.ambiente || 'validacao';
  const contagem = useMemo(() => {
    const c = { a: 0, ok: 0, prob: 0 };
    for (const m of dados.mics || []) { if (!m.status) c.a++; else if (m.status === 'MANIFESTADA') c.ok++; else c.prob++; }
    return c;
  }, [dados]);

  const [chaveAlvo, setChaveAlvo] = useState<{ transportadora_id: string; nome: string; ambiente: string } | null>(null);
  const [recargaChaves, setRecargaChaves] = useState(0);

  const abaBtn = (k: Aba, t: string) => (
    <button key={k} type="button" className="id-pil" aria-pressed={aba === k} onClick={() => setAba(k)}>{t}</button>
  );

  return (
    <div className="id-raiz idc-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
        <header className="idm-hero">
          <img src="/cadastros-hero/cct.webp" alt="" aria-hidden />
          <div className="idm-veu" aria-hidden />
          <div className="idm-hero__lin">
            <div style={{ minWidth: 0 }}>
              <div className="id-sobretitulo">Exportação · Carga e Trânsito</div>
              <h1>CCT — Manifestação de Carga</h1>
              <p>
                Manifesta o MIC no Portal Único em nome da transportadora · {contagem.a} a manifestar · {contagem.ok} manifestados{contagem.prob ? ` · ${contagem.prob} com pendência` : ''}
              </p>
            </div>
            <span className={`id-chip ${ambiente === 'producao' ? '' : 'id-chip--escuro'}`} style={ambiente === 'producao' ? { background: 'var(--id-aviso)', color: 'var(--id-tinta)' } : undefined}>
              {ambRot(ambiente)}{ambiente === 'producao' && !cfg?.manifestacao_habilitada ? ' · TRAVADA' : ''}
            </span>
          </div>
        </header>
        <div className="idc-barra">
          {abaBtn('manifestacoes', 'Manifestações')}{abaBtn('chaves', 'Chaves de acesso')}{abaBtn('config', 'Configuração')}
        </div>

        <div className="idm-corpo ide-corpo" style={{ flexDirection: 'column', gap: 10 }}>
          {erro && <div role="alert" style={{ color: G.red, fontSize: 13, flex: 'none' }}>⚠ {erro}</div>}
          {aviso && !erro && <div style={{ color: G.amber, fontSize: 13, flex: 'none' }}>{aviso}</div>}
          {aba === 'manifestacoes' && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', flex: 'none' }}>
                <input data-atalho="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar MIC, placa, transportadora, cliente, CRT…" aria-label="Buscar MIC" className="idl-campo" style={{ width: 420, maxWidth: '100%' }} />
                <span style={{ fontSize: 12.5, color: G.muted }}>{rows.length} MIC{rows.length === 1 ? '' : 's'} dos últimos 60 dias</span>
                <button onClick={load} className="id-btn id-btn--sec id-btn--compacto" style={{ marginLeft: 'auto' }}>Atualizar</button>
              </div>
              <div className="id-cartao idm-quadro">
                <DataGrid rows={rows} loading={loading} rowKey={(m: any) => m.id} fill emptyText="Nenhum MIC nos últimos 60 dias."
                  columns={[
                    { key: 'numero', label: 'Nº MIC', width: 140, mono: true, noTruncate: true, render: (m: any) => <span style={{ fontWeight: 700, color: 'var(--id-forte)' }}>{m.numero}</span> },
                    { key: 'data', label: 'Data', width: 112, mono: true, noTruncate: true, render: (m: any) => dBR(m.data) },
                    { key: 'placas', label: 'Placas', width: 128, render: (m: any) => m.placas ? <div className="idm-conj">{String(m.placas).split(' / ').map((p, i) => <Placa key={i} placa={p} tamanho="p" />)}</div> : '—' },
                    { key: 'transportadora', label: 'Transportadora', render: (m: any) => m.transportadora || '—' },
                    { key: 'crt_numero', label: 'CRT', width: 150, mono: true, noTruncate: true, render: (m: any) => m.crt_numero || '—' },
                    { key: 'qtd_nfes', label: 'NF-es', width: 96, align: 'right', mono: true, noTruncate: true },
                    { key: 'status', label: 'Situação no CCT', width: 300, sortValue: (m: any) => m.status || '', render: (m: any) => <Selo status={m.status} situacao={m.situacao_portal} /> },
                    { key: 'enviado_em', label: 'Enviado', width: 156, mono: true, noTruncate: true, render: (m: any) => dhBR(m.enviado_em) },
                  ]}
                  actionsWidth={260}
                  actions={(m: any) => (
                    <span style={{ display: 'flex', gap: 6 }}>
                      {m.status !== 'MANIFESTADA' && m.status !== 'ENVIANDO' && m.status !== 'EM_DUVIDA' &&
                        <button onClick={(e) => { e.stopPropagation(); setConferir(m); }} className="id-btn id-btn--acao id-btn--compacto">Conferir</button>}
                      {m.manif_id && <button onClick={(e) => { e.stopPropagation(); consultar(m); }} disabled={consultando === m.manif_id} className="id-btn id-btn--sec id-btn--compacto">{consultando === m.manif_id ? 'Consultando…' : 'Consultar'}</button>}
                      {isMaster && (m.status === 'EM_DUVIDA' || m.status === 'ENVIANDO') &&
                        <button onClick={(e) => { e.stopPropagation(); setResolvendo(m); }} className="id-btn id-btn--aviso id-btn--compacto">Resolver</button>}
                    </span>
                  )} />
              </div>
            </>
          )}
          {aba === 'chaves' && <AbaChaves isMaster={isMaster} recarga={recargaChaves} onCadastrar={setChaveAlvo} />}
          {aba === 'config' && cfg && <AbaConfig cfg={cfg} isMaster={isMaster} onSaved={() => { loadCfg(); load(); }} />}
        </div>
      </div>

      {/* Fora de .idm-pg: dentro dele a janela fixa ficaria presa à área da tela. */}
      {chaveAlvo && <ChaveForm alvo={chaveAlvo} onClose={() => setChaveAlvo(null)} onSaved={() => { setChaveAlvo(null); setRecargaChaves((n) => n + 1); }} />}
      {conferir && <ConferenciaModal mic={conferir} tipos={cfg?.tipos_embalagem || []} ambiente={ambiente} onClose={() => setConferir(null)}
        onEnviado={(r) => { setConferir(null); setResultados(r); load(); }} />}
      {resultados && <ResultadosModal resultados={resultados} onClose={() => setResultados(null)} />}
      {resolvendo && <ResolverModal mic={resolvendo} onClose={() => setResolvendo(null)} onSaved={() => { setResolvendo(null); load(); }} />}
    </div>
  );
}
