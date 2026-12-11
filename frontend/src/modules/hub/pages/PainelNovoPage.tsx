import { useMemo, useRef, useState } from 'react';
import '@/shared/styles/identidade.css';
import { useNavigate } from 'react-router-dom';
import { pedirProcesso } from '../../processos/processoPedido';
import { useAuthStore } from '@/shared/stores/useAuthStore';
import { useNetworkMap } from './HubPage';
import { OeaModal, useAvisoOea } from '../components/AvisoOea';
import { montarAvisos, useAvisoCct, type Aviso } from '../components/PainelAvisos';
import { CurvaMensal, Mostrador, Rosca, Selo, Trilha, Vidro } from '../components/PainelPecas';
import { Delta, PERIODOS, brl, compacto, dBR, janelas, limpa, num, usePainelDados, type Periodo } from '../painelBase';

// ═══════════════════════════════════════════════════════════════════════════════════════════
// PAINEL INICIAL NOVO (11/12/2026) — a amostra aprovada (docs/amostras/painel-amostra.html) no app.
// Mesmos dados, períodos e avisos do Painel BI (HubBIPage), que continua a um clique.
// Só indicador que o servidor já entrega: nada de índice inventado (D-16).
// ═══════════════════════════════════════════════════════════════════════════════════════════

const FAIXAS = [
  { k: 'vencido', rot: 'Vencido', curto: 'Venc', cor: '#C4353F' }, { k: 'critico', rot: 'até 30 d', curto: '≤30', cor: '#E5484D' },
  { k: 'atencao', rot: '31–60 d', curto: '31–60', cor: '#5C7D96' }, { k: 'confortavel', rot: 'mais de 60 d', curto: '', cor: '#1FAE84' },
];
const ETAPAS = [
  { k: 'nfe_ok', rot: 'Com NF-e autorizada' }, { k: 'em_mic', rot: 'Em MIC' }, { k: 'em_crt', rot: 'Em CRT' },
  { k: 'com_fatura', rot: 'Com fatura' }, { k: 'chaveados', rot: 'Chaveados' },
];
/** Qual aviso sobe para a faixa do topo, do mais grave para o menos. */
const GRAVIDADE = ['vencido', 'critico', 'cct', 'oea'];

const cnpjFmt = (v: string) => {
  const d = v.replace(/\D/g, '');
  return d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : v;
};

/** Dossiê do processo travado: só o que o servidor entrega na lista "Ação agora". */
function Dossie({ t, prazoDias, aoAbrir }: { t: any; prazoDias: number; aoAbrir: () => void }) {
  const rej = t.ult_status === 'REJEITADA';
  const resta = t.dias_nota_antiga === null || t.dias_nota_antiga === undefined ? null : prazoDias - Number(t.dias_nota_antiga);
  const passos: [string, boolean][] = [['NF-e', false], ['DU-E', !!t.tem_due], ['MIC', !!t.tem_mic], ['CRT', !!t.tem_crt], ['Fatura', !!t.tem_fatura], ['Chave', !!t.chaveado]];
  return (
    <Vidro i={5}>
      <div className="idp-lin idp-dossie-topo" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="idp-rot">Dossiê do processo</div>
          <div style={{ font: '700 22px/1.25 var(--id-f-titulo)', color: '#fff', marginTop: 3 }}>#{t.numero} · {limpa(t.cliente)}</div>
        </div>
        <div className="idp-dossie-prazo">
          <div className="idp-rot">{resta === null ? 'prazo' : resta < 0 ? 'prazo vencido há' : 'prazo vence em'}</div>
          {resta === null ? <div className="idp-sub">sem nota de compra vinculada</div>
            : <div className="idp-num" style={{ fontSize: 25, color: resta < 0 ? 'var(--id-risco)' : resta <= 30 ? 'var(--id-aviso)' : '#fff' }}>{num(Math.abs(resta))} dias</div>}
        </div>
      </div>
      <div className="idp-passos">
        {passos.map(([nome, feito], k) => (
          <div key={nome} className={`idp-passo ${feito ? 'idp-passo--ok' : k === 0 ? 'idp-passo--agora' : ''}`}><span>{feito ? '✓' : k + 1}</span>{nome}</div>
        ))}
      </div>
      <div className={`idp-faixa ${rej ? '' : 'idp-faixa--aviso'}`}>
        <span>{rej ? (limpa(t.motivo_rejeicao) || 'NF-e rejeitada pela SEFAZ.') : 'A NF-e de exportação ainda não foi emitida.'}</span>
      </div>
      <div className="idp-lin" style={{ marginTop: 14 }}>
        <span className="idp-sub">Valor do processo <b className="idp-num">{brl(t.total_nota)}</b></span>
        <button type="button" className="id-btn id-btn--acao" onClick={aoAbrir}>Abrir processo ›</button>
      </div>
    </Vidro>
  );
}

export interface PainelNovoViewProps {
  periodo: Periodo; setPeriodo: (p: Periodo) => void;
  op: any; bi: any; carregando: boolean; erro: string; onPainelBi: () => void;
  irPara: (rota: string) => void; empresa?: string; cnpj?: string;
}

export function PainelNovoView({ periodo, setPeriodo, op, bi, carregando, erro, onPainelBi, irPara, empresa, cnpj }: PainelNovoViewProps) {
  const mapRef = useRef<HTMLCanvasElement>(null);
  useNetworkMap(mapRef);
  const per = PERIODOS.find((p) => p.id === periodo)!;
  const jan = useMemo(() => janelas(periodo), [periodo]);
  const [selId, setSelId] = useState<any>(null);
  const [faixaSel, setFaixaSel] = useState('critico');
  const [faixaFechada, setFaixaFechada] = useState('');

  const A = bi?.atual, C = bi?.comparacao;
  const acao = op?.acao_agora || {};
  const prazo = op?.prazo || {};
  const esteira = op?.esteira || {};
  const lista: any[] = acao.lista || [];
  const travado = Number(acao.total || 0) > 0;
  const sel = lista.find((t) => t.id === selId) || lista[0];
  const importadores: any[] = bi?.importadores || [];
  const fornecedores: any[] = bi?.fornecedores || [];
  const motivos: any[] = bi?.motivos_rejeicao || [];
  const totImp = importadores.reduce((s, x) => s + Number(x.valor), 0);
  const val = (k: string) => Number(prazo?.[k]?.valor || 0);
  const totFaixas = FAIXAS.reduce((s, f) => s + val(f.k), 0);
  const risco = val('vencido') + val('critico');
  const aut = Number(A?.retrabalho.autorizadas || 0);
  const retrab = aut ? (A.retrabalho.com_rejeicao / aut) * 100 : 0;
  const retrabAnt = C && C.retrabalho.autorizadas ? (C.retrabalho.com_rejeicao / C.retrabalho.autorizadas) * 100 : null;

  const oea = useAvisoOea();
  const cct = useAvisoCct();
  const avisos = useMemo(
    () => montarAvisos({ op, bi, irPara, oea: { visivel: !oea.oculto, abrir: oea.abrir }, cct: { visivel: !cct.oculto } }),
    [op, bi, irPara, oea.oculto, cct.oculto], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const destaque: Aviso | undefined = GRAVIDADE.map((id) => avisos.find((a) => a.id === id)).find(Boolean);
  const dispensar = (id: string) => { if (id === 'oea') oea.dispensar(); if (id === 'cct') cct.dispensar(); };

  return (
    <div className="id-raiz id-painel" style={{ minHeight: '100%', flex: 'none', marginBottom: -38, paddingBottom: 38 }}>
      <div className="idp-nuvem" />
      <div className="idp-pg">
        <header className="idp-topo">
          <div className="idp-topo__mapa"><canvas ref={mapRef} /></div>
          <div className="idp-topo__lin">
            <div style={{ flex: '1 1 560px', minWidth: 0 }}>
              <div className="id-sobretitulo" style={{ letterSpacing: '.2em' }}>Painel · Inteligência da operação</div>
              <h1>Aduan<span style={{ color: 'var(--id-ok)' }}>Exp</span></h1>
              <div className="idp-sub">
                {dBR(jan.de)} a {dBR(jan.ate)}{empresa && ` · ${empresa}`}{cnpj && <> · <span style={{ fontFamily: 'var(--id-f-tecnica)' }}>CNPJ {cnpjFmt(cnpj)}</span></>}
                {op && ` · ${num(esteira.total)} processos ativos`}
              </div>
              <div className="idp-sub" style={{ color: 'var(--id-texto-3)' }}>
                comparado ao {per.cmp} ({dBR(jan.cde)} a {dBR(jan.cate)})
                {bi?.gerado_em && ` · atualizado ${new Date(bi.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="idp-seg">
                {PERIODOS.map((p) => <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.rotulo}</button>)}
              </div>
              <button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={onPainelBi}>Painel BI</button>
            </div>
          </div>
        </header>

        {erro && <div className="idp-faixa"><span><Selo tom="risco">erro</Selo> {erro}</span></div>}

        {destaque && faixaFechada !== destaque.id && (
          <div className={`idp-faixa ${destaque.tom === 'risco' ? '' : destaque.tom === 'aviso' ? 'idp-faixa--aviso' : 'idp-faixa--info'}`}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Selo tom={destaque.tom === 'info' ? 'neutra' : destaque.tom} ponto={destaque.tom !== 'info'}>{destaque.tipo}</Selo>
              <span>{destaque.texto}</span>
            </span>
            <span style={{ display: 'flex', gap: 8, flex: 'none' }}>
              {destaque.link && <button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={destaque.aoClicar}>{destaque.link} ›</button>}
              <button type="button" className="id-icone" style={{ color: 'var(--id-texto-3)' }} onClick={() => setFaixaFechada(destaque.id)} aria-label="Fechar faixa" title="Fecha só esta faixa; o aviso continua em Avisos do dia">✕</button>
            </span>
          </div>
        )}

        <section className="idp-bento">
          <Vidro i={0} className="idp-heroi" style={carregando ? { filter: 'opacity(0.55)' } : undefined}>
            <div className="idp-heroi__pontos" /><div className="idp-heroi__seda" />
            <div className="idp-heroi__radar" aria-hidden="true">
              <div className="idp-radar__palco">
                <div className="idp-radar__giro">
                  <div className="idp-radar__cone" />
                  <div className="idp-radar__raio" />
                </div>
                <svg viewBox="0 0 600 600" fill="none">
                  <circle cx="300" cy="300" r="285" stroke="#68ACBF" strokeOpacity="0.11" />
                  <circle cx="300" cy="300" r="225" stroke="#9CB9C1" strokeOpacity="0.11" strokeDasharray="3 6" />
                  <circle cx="300" cy="300" r="165" stroke="#68ACBF" strokeOpacity="0.14" />
                  <circle cx="300" cy="300" r="105" stroke="#9CB9C1" strokeOpacity="0.13" strokeDasharray="2 5" />
                  <circle cx="300" cy="300" r="48" stroke="#68ACBF" strokeOpacity="0.18" />
                  <line x1="300" y1="0" x2="300" y2="600" stroke="#9CB9C1" strokeOpacity="0.09" />
                  <line x1="0" y1="300" x2="600" y2="300" stroke="#9CB9C1" strokeOpacity="0.09" />
                  <circle cx="300" cy="300" r="8" fill="#9A3412" fillOpacity="0.28" />
                  <circle cx="300" cy="300" r="2.5" fill="#C2410C" fillOpacity="0.9" />
                </svg>
              </div>
            </div>
            <span className="id-mais" />
            <div>
              <div className="idp-rot">Exportado no período</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
                <span className="idp-num idp-grande" title="Soma dos processos com NF-e de exportação AUTORIZADA no período (data da NF-e).">{A ? brl(A.exportado.valor) : '—'}</span>
                {A && <span style={{ fontSize: 12 }}><Delta atual={A.exportado.valor} anterior={C?.exportado.valor} /></span>}
              </div>
              {A && <>
                <div className="idp-sub" style={{ marginTop: 5 }}>{num(A.exportado.notas)} NF-e autorizadas · {num(A.exportado.importadores)} importador(es) · vs. {per.cmp}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <span className="id-chip id-chip--escuro" title="Exportado ÷ número de NF-e autorizadas no período.">Ticket médio {compacto(A.exportado.ticket)} <Delta atual={A.exportado.ticket} anterior={C?.exportado.ticket} /></span>
                  <span className="id-chip id-chip--escuro" title="Valor das notas de entrada emitidas no período.">Comprado {compacto(A.comprado.valor)} · {num(A.comprado.notas)} nota(s) <Delta atual={A.comprado.valor} anterior={C?.comprado.valor} /></span>
                  <span className="id-chip id-chip--escuro" title="Dias entre a emissão da nota de compra e a NF-e de exportação. Menos é melhor: mercadoria parada consome o prazo do fim específico.">
                    {A.lead_time.amostras ? <>{num(A.lead_time.media, 1)} dias até exportar · 90% em até {num(A.lead_time.p90)} <Delta atual={A.lead_time.media} anterior={C && C.lead_time.amostras ? C.lead_time.media : null} menorMelhor /></> : 'Dias até exportar: sem exportação no período'}
                  </span>
                </div>
              </>}
            </div>
            <div>
              <div className="idp-rot" style={{ marginBottom: 6 }}>Saldo em estoque por faixa de prazo</div>
              {totFaixas <= 0 ? <div className="idp-sub">{op ? 'Nenhuma nota com saldo em aberto — nada correndo contra o prazo.' : 'lendo a operação…'}</div> : <>
                <div className="idp-barra">{FAIXAS.map((f) => (val(f.k) > 0 ? <div key={f.k} title={`${f.rot}: ${brl(val(f.k))}`} style={{ flex: val(f.k), background: f.cor }} /> : null))}</div>
                <div className="idp-leg">{FAIXAS.map((f) => <span key={f.k}><i style={{ background: f.cor }} />{f.rot} <b>{compacto(val(f.k))}</b> · {num(prazo?.[f.k]?.notas)} nota(s)</span>)}</div>
              </>}
            </div>
            {bi?.serie_mensal && <CurvaMensal serie={bi.serie_mensal} />}
          </Vidro>

          <div className="idp-col">
            <Vidro i={1} className="idp-mostra">
              <Mostrador pct={aut ? 100 - retrab : null} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
                <div title="NF-e autorizadas no período que não tiveram rejeição antes. Cada rejeição é caminhão esperando.">
                  <p className="idp-tit">Emissão sem rejeição</p>
                  <div className="idp-sub">{!A ? '—' : !aut ? 'nenhuma NF-e autorizada no período' : <>{num(A.retrabalho.com_rejeicao)} de {num(aut)} NF-e voltaram da SEFAZ antes{motivos[0] && <> · mais comum: <b>{motivos[0].cstat}</b></>}</>}</div>
                  {!!aut && <div className="idp-sub">retrabalho {num(retrab, 1)}% <Delta atual={retrab} anterior={retrabAnt} menorMelhor sufixo=" p.p." absoluto /></div>}
                </div>
                {ETAPAS.map((e) => {
                  const v = Number(esteira[e.k] || 0), pc = (v / Math.max(1, Number(esteira.total || 0))) * 100;
                  return (
                    <div className="idp-pilar" key={e.k}>
                      <div><span>{e.rot}</span><span className="idp-num" style={{ letterSpacing: 0 }}>{op ? `${num(v)} · ${num(pc)}%` : '—'}</span></div>
                      <Trilha pct={pc} />
                    </div>
                  );
                })}
              </div>
            </Vidro>
            <div className="idp-par">
              <Vidro i={2}>
                <div>
                  <div className="idp-rot">Saldo em risco de prazo</div>
                  <div className="idp-num" style={{ fontSize: 25, marginTop: 8 }}>{op ? compacto(risco) : '—'}</div>
                  {totFaixas > 0 && <>
                    <div style={{ marginTop: 12 }}><Trilha pct={((totFaixas - risco) / totFaixas) * 100} altura={6} /></div>
                    <div className="idp-sub" style={{ marginTop: 4, fontSize: 12 }}>{num(((totFaixas - risco) / totFaixas) * 100)}% do estoque com mais de 30 dias de prazo</div>
                  </>}
                </div>
                <div className="idp-divisa" style={{ color: 'var(--id-aviso)' }}>Vencido + até 30 dias</div>
              </Vidro>
              <Vidro i={3}>
                <div>
                  <div className="idp-rot">Prazo do fim específico</div>
                  <div className="idp-lin" style={{ alignItems: 'baseline', marginTop: 8, flexWrap: 'wrap' }}>
                    <span className="idp-num" style={{ fontSize: 25 }}>{op ? num(prazo?.[faixaSel]?.notas) : '—'}</span>
                    <span className="idp-sub">nota(s){op && ` · ${compacto(val(faixaSel))}`}</span>
                  </div>
                  <div className="idp-faixas">
                    {FAIXAS.slice(0, 3).map((f) => <button key={f.k} type="button" aria-pressed={faixaSel === f.k} onClick={() => setFaixaSel(f.k)}>{f.curto} · {num(prazo?.[f.k]?.notas)}</button>)}
                  </div>
                </div>
                <div className="idp-divisa">Pior caso: {prazo.dias_primario ?? 90} dias</div>
              </Vidro>
            </div>
          </div>
        </section>

        <section className={travado && sel ? 'idp-cock' : 'idp-col'}>
          <Vidro i={4}>
            <div className="idp-lin">
              <p className="idp-tit">Ação agora</p>
              {op && (travado ? <Selo tom="aviso">{num(acao.total)} {Number(acao.total) === 1 ? 'travado' : 'travados'}</Selo> : <Selo tom="ok">nada travado</Selo>)}
            </div>
            <div className="idp-sub">processos sem NF-e ou com NF-e rejeitada</div>
            {!op ? <div className="idp-vazio">lendo a operação…</div> : !travado ? <div className="idp-vazio">Todo processo ativo tem NF-e viva.</div> : lista.map((t) => {
              const rej = t.ult_status === 'REJEITADA';
              return (
                <button key={t.id} type="button" className="idp-item" aria-pressed={sel?.id === t.id} onClick={() => setSelId(t.id)} title={rej ? (t.motivo_rejeicao || 'NF-e rejeitada') : 'NF-e ainda não emitida'}>
                  <span className="idp-num" style={{ letterSpacing: 0 }}>#{t.numero}</span>
                  <span className="idp-corta" style={{ color: 'var(--id-texto-2)' }}>{limpa(t.cliente)}</span>
                  <Selo tom={rej ? 'risco' : 'aviso'}>{rej ? 'Rejeitada' : 'Sem NF-e'}</Selo>
                </button>
              );
            })}
            {Number(acao.total) > lista.length && <button type="button" className="idp-link" onClick={() => irPara('/exportacao/processos')}>+ {num(Number(acao.total) - lista.length)} outro(s) em Processos ›</button>}
          </Vidro>
          {travado && sel && <Dossie t={sel} prazoDias={prazo.dias_primario ?? 90} aoAbrir={() => { pedirProcesso(sel.id); irPara('/exportacao/processos'); }} />}
        </section>

        <Vidro i={6}>
          <div className="idp-lin">
            <div>
              <p className="idp-tit">Notas que vencem primeiro</p>
              <div className="idp-sub">saldo em estoque · dias na hipótese de {prazo.dias_primario ?? 90}; manufaturado tem {prazo.dias_manufaturado ?? 180}. Quem classifica o produto é o contador.</div>
            </div>
            <button type="button" className="id-btn id-btn--sec id-btn--compacto" onClick={() => irPara('/exportacao/mapa-entradas?foco=vencidas')}>Mapa de Entradas ›</button>
          </div>
          <div style={{ marginTop: 6 }}>
            {!(prazo.proximas || []).length ? <div className="idp-vazio">{op ? 'Nenhuma nota com saldo em aberto.' : 'lendo a operação…'}</div> : (prazo.proximas || []).slice(0, 5).map((n: any) => (
              <div className="idp-nota" key={n.id}>
                <span className="idp-num" style={{ color: n.dias < 0 ? 'var(--id-risco)' : n.dias <= 30 ? 'var(--id-aviso)' : undefined }}>{n.dias < 0 ? `${-n.dias}d atrás` : `em ${n.dias}d`}</span>
                <span className="idp-num">NF {n.numero}</span>
                <span className="idp-corta" style={{ color: 'var(--id-texto-2)' }}>{limpa(n.fornecedor)}</span>
                <span className="idp-num">{compacto(n.valor)}</span>
              </div>
            ))}
          </div>
        </Vidro>

        <section className="idp-tres">
          <Vidro i={6}>
            <p className="idp-tit">Para quem exportamos</p>
            <div className="idp-sub">participação no período · {compacto(totImp)}</div>
            {!importadores.length && <div className="idp-vazio">Sem exportação no período.</div>}
            {importadores.map((it) => {
              const pct = totImp > 0 ? (it.valor / totImp) * 100 : 0;
              return (
                <div className="idp-part" key={it.nome} title={`${limpa(it.nome)}: ${brl(it.valor)}${it.notas ? ` · ${it.notas} NF-e` : ''}`}>
                  <div><span className="idp-corta">{limpa(it.nome)}</span><span className="idp-num" style={{ letterSpacing: 0 }}>{num(pct, 1)}% · {compacto(it.valor)}</span></div>
                  <Trilha pct={pct} />
                </div>
              );
            })}
            {importadores[0] && totImp > 0 && importadores[0].valor / totImp > 0.5 && (
              <div style={{ marginTop: 14 }}><span className="id-situ id-situ--aviso" style={{ height: 'auto', padding: '5px 11px', whiteSpace: 'normal' }}><span className="id-ponto" />Um importador concentra mais da metade do exportado — risco de dependência.</span></div>
            )}
          </Vidro>
          <Vidro i={7}>
            <p className="idp-tit">De quem compramos</p>
            <div className="idp-sub">notas do período · quanto de cada compra já foi exportado</div>
            {!fornecedores.length && <div className="idp-vazio">Sem compras no período.</div>}
            {fornecedores.map((f) => {
              const pc = f.comprado > 0 ? (f.exportado / f.comprado) * 100 : 0;
              return (
                <div className="idp-part" key={f.nome} title={`${limpa(f.nome)}: comprado ${brl(f.comprado)} · exportado ${brl(f.exportado)} · ${f.notas} nota(s)`}>
                  <div><span className="idp-corta">{limpa(f.nome)}</span><span className="idp-num" style={{ letterSpacing: 0 }}>{compacto(f.comprado)} · {num(pc)}%</span></div>
                  <Trilha pct={pc} />
                </div>
              );
            })}
          </Vidro>
          <Vidro i={8}>
            <p className="idp-tit">Motivos de rejeição da SEFAZ</p>
            <div className="idp-sub">no período · o que mais trava o caminhão</div>
            {!motivos.length ? <div className="idp-vazio">{bi ? '✓ Nenhuma rejeição no período.' : 'lendo a operação…'}</div> : <Rosca motivos={motivos} />}
            {A && A.interno > 0 && (
              <div style={{ marginTop: 14 }}><span className="id-situ id-situ--aviso" style={{ height: 'auto', padding: '5px 11px', whiteSpace: 'normal' }}><span className="id-ponto" />{compacto(A.interno)} vendidos no mercado interno no período — cada real aqui é tributo do fornecedor a recolher.</span></div>
            )}
          </Vidro>
        </section>

        <Vidro i={9}>
          <div className="idp-lin" style={{ flexWrap: 'wrap' }}>
            <p className="idp-tit">Avisos do dia</p>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="idp-sub" style={{ color: 'var(--id-texto-3)' }}>leitura ao abrir a tela e ao trocar o período</span>
              <Selo tom={erro ? 'risco' : 'ok'}>{erro ? 'painel indisponível' : carregando ? 'conectando…' : 'lendo a operação'}</Selo>
            </span>
          </div>
          <div className="idp-avisos">
            {avisos.map((a) => (
              <div className="idp-aviso" key={a.id}>
                <div className="idp-lin">
                  <Selo tom={a.tom === 'info' ? 'neutra' : a.tom} ponto={a.tom !== 'info'}>{a.tipo}</Selo>
                  {a.dispensavel && <button type="button" className="id-icone" onClick={() => dispensar(a.id)} title="Esconde este aviso por 14 dias" aria-label="Dispensar aviso" style={{ color: 'var(--id-texto-3)', fontSize: 14, lineHeight: 1 }}>✕</button>}
                </div>
                <p>{a.texto}</p>
                {a.link && <button type="button" className="idp-link" onClick={a.aoClicar}>{a.link} ›</button>}
              </div>
            ))}
          </div>
        </Vidro>
      </div>

      <OeaModal aberto={oea.aberto} aoFechar={oea.fechar} aoDispensar={oea.dispensar} />
    </div>
  );
}

/** Container: busca os dados e entrega à view (a view é pura — dá para renderizá-la com dados de teste). */
export function PainelNovo({ onPainelBi }: { onPainelBi: () => void }) {
  const nav = useNavigate();
  const user = useAuthStore((s) => s.user);
  const dados = usePainelDados();
  return <PainelNovoView {...dados} onPainelBi={onPainelBi} irPara={nav} empresa={user?.empresa} cnpj={user?.cnpj} />;
}
