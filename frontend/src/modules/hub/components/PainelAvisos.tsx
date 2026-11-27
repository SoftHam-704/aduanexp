import { useState } from 'react';
import '@/shared/styles/identidade.css';

// ════════════════════════════════════════════════════════════════════════════════════════════
// TRILHO DE AVISOS — lateral direita do painel inicial (26/11/2026), no molde do trilho do 4Graf
// ("Dicas do dia": o que a operação está dizendo agora, lido do painel, sem palpite).
//
// 🔴 É LEITURA DETERMINÍSTICA: cada aviso sai de um número que o painel já carregou (regra fixa, sem IA e sem
// palpite). Por isso o trilho NÃO se chama IRIS — a IRIS conversacional ainda não está conectada ao
// AduanExp, e um cartão com a cara dela que não responde seria o botão morto de novo.
//
// Tom é SINAL, não moldura: o tipo do aviso vai num selo (ponto + texto), nunca só na cor.
//   risco = prazo vencido · aviso = atenção · info = informativo · ok = nada urgente
// ════════════════════════════════════════════════════════════════════════════════════════════

export type TomAviso = 'risco' | 'aviso' | 'info' | 'ok';
export interface Aviso { id: string; tom: TomAviso; tipo: string; texto: React.ReactNode; link?: string; aoClicar?: () => void; dispensavel?: boolean }

const num = (v: any, d = 0) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: d });
const compacto = (v: any) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} Mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
  return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** Monta os avisos a partir do que o painel já carregou. Função pura: dá para testar com dados de mentira. */
export function montarAvisos(args: {
  op: any; bi: any; irPara: (rota: string) => void; oea?: { visivel: boolean; abrir: () => void }; cct?: { visivel: boolean };
}): Aviso[] {
  const { op, bi, irPara, oea, cct } = args;
  const out: Aviso[] = [];
  const A = bi?.atual;
  const prazo = op?.prazo || {};
  const acao = op?.acao_agora || {};
  const motivos: any[] = bi?.motivos_rejeicao || [];

  // 1) OEA — primeiro lugar: é o aviso que o dono pediu para ser visto (genérico, vale para toda empresa).
  if (oea?.visivel) {
    out.push({
      id: 'oea', tom: 'info', tipo: 'Certificação OEA · novo', dispensavel: true, aoClicar: oea.abrir, link: 'Saiba mais e prazos',
      texto: <>Certificação da <b>Receita Federal</b> para quem exporta com conformidade — com uma modalidade mais enxuta para <b>comercial exportadora</b>. Veja o que é e os prazos.</>,
    });
  }

  // 1b) Novidade: manifestação de carga no CCT (publicada em 26/11/2026, pedido do dono) — logo abaixo da OEA.
  if (cct?.visivel) {
    out.push({
      id: 'cct', tom: 'info', tipo: 'Novo no AduanExp · CCT', dispensavel: true, aoClicar: () => irPara('/exportacao/cct'), link: 'Abrir o CCT',
      texto: <>A <b>manifestação de carga do MIC no CCT</b> (Portal Único) agora sai daqui, em nome da transportadora — sem digitar tudo de novo no Portal. O sistema confere os dados antes e não deixa manifestar o mesmo caminhão duas vezes.</>,
    });
  }

  // 2) Prazo do fim específico — o que tem dinheiro e lei.
  const venc = prazo.vencido, crit = prazo.critico;
  if (Number(venc?.valor) > 0) {
    const maisAntigo = (prazo.proximas || []).filter((n: any) => n.dias < 0).reduce((m: number, n: any) => Math.max(m, -n.dias), 0);
    out.push({
      id: 'vencido', tom: 'risco', tipo: 'Prazo · vencido', link: 'Ver no Mapa de Entradas', aoClicar: () => irPara('/exportacao/mapa-entradas?foco=vencidas'),
      texto: <><b>{compacto(venc.valor)}</b> em {num(venc.notas)} {Number(venc.notas) === 1 ? 'nota' : 'notas'} já passaram do prazo do fim específico (pior caso de {prazo.dias_primario ?? 90} dias){maisAntigo ? <>; a mais antiga venceu há <b>{num(maisAntigo)} dias</b></> : null}.</>,
    });
  }
  if (Number(crit?.valor) > 0) {
    out.push({
      id: 'critico', tom: 'aviso', tipo: 'Prazo · até 30 dias', link: 'Ver no Mapa de Entradas', aoClicar: () => irPara('/exportacao/mapa-entradas?foco=ate30'),
      texto: <><b>{num(crit.notas)}</b> {Number(crit.notas) === 1 ? 'nota vence' : 'notas vencem'} em até 30 dias ({compacto(crit.valor)}).</>,
    });
  }

  // 3) Processos travados
  if (Number(acao.total) > 0) {
    const rej = (acao.lista || []).filter((t: any) => t.ult_status === 'REJEITADA').length;
    out.push({
      id: 'travados', tom: 'aviso', tipo: 'Processos travados', link: 'Abrir Processos', aoClicar: () => irPara('/exportacao/processos'),
      texto: <><b>{num(acao.total)}</b> {Number(acao.total) === 1 ? 'processo está' : 'processos estão'} sem NF-e viva (sem emitir ou rejeitada){rej ? <> — {num(rej)} com NF-e rejeitada</> : null}.</>,
    });
  }

  // 3b) MDF-e com viagem não concluída (27/11, benchmark SimplesCTe) — esquecer de encerrar trava o próximo manifesto.
  const mdfeAb = op?.mdfe_abertos;
  if (Number(mdfeAb?.qtd) > 0) {
    const q = Number(mdfeAb.qtd), dias = Number(mdfeAb.mais_antigo_dias) || 0;
    out.push({
      id: 'mdfe', tom: 'aviso', tipo: 'MDF-e · não encerrado', link: 'Concluir viagens', aoClicar: () => irPara('/fiscal/mdfe'),
      texto: <><b>{num(q)}</b> {q === 1 ? 'MDF-e autorizado está' : 'MDF-e autorizados estão'} com a viagem não concluída{dias > 0 ? <>; o mais antigo foi emitido há <b>{num(dias)} {dias === 1 ? 'dia' : 'dias'}</b></> : null}. Manifesto não encerrado fica pendente na SEFAZ e pode impedir o próximo.</>,
    });
  }

  // 4) Rejeições da SEFAZ no período
  if (A && Number(A.retrabalho?.com_rejeicao) > 0) {
    out.push({
      id: 'rejeicao', tom: 'aviso', tipo: 'SEFAZ · rejeições',
      texto: <><b>{num(A.retrabalho.com_rejeicao)}</b> de {num(A.retrabalho.autorizadas)} NF-e tiveram rejeição no período{motivos[0] ? <>; a mais comum é a <b>{motivos[0].cstat}</b></> : null}. Cada rejeição é caminhão esperando.</>,
    });
  }

  // 5) Concentração em um importador
  const imp = bi?.importadores || [];
  const totImp = imp.reduce((s: number, x: any) => s + Number(x.valor), 0);
  if (imp[0] && totImp > 0 && Number(imp[0].valor) / totImp > 0.5) {
    out.push({
      id: 'concentracao', tom: 'aviso', tipo: 'Dependência',
      texto: <>Um importador concentra <b>{num((Number(imp[0].valor) / totImp) * 100)}%</b> do exportado no período — risco de dependência.</>,
    });
  }

  // 6) Venda no mercado interno
  if (A && Number(A.interno) > 0) {
    out.push({
      id: 'interno', tom: 'aviso', tipo: 'Mercado interno',
      texto: <><b>{compacto(A.interno)}</b> vendidos no mercado interno no período — cada real aqui é tributo do fornecedor a recolher.</>,
    });
  }

  // 7) Nada urgente — só quando os dados chegaram e não há aviso de operação
  const operacionais = out.filter((a) => a.id !== 'oea' && a.id !== 'cct');
  if (op && bi && operacionais.length === 0) {
    out.push({ id: 'ok', tom: 'ok', tipo: 'Operação', texto: <>Nada urgente: nenhuma nota vencida, nenhum processo travado e nenhuma rejeição no período.</> });
  }
  return out;
}

/** Novidade dispensável: some para sempre neste navegador quando o usuário fecha (localStorage; sem
 *  armazenamento, some só nesta sessão). */
const CHAVE_CCT = 'aduanexp.aviso.cct.dispensado';
export function useAvisoCct() {
  const [oculto, setOculto] = useState<boolean>(() => { try { return !!localStorage.getItem(CHAVE_CCT); } catch { return false; } });
  const dispensar = () => { try { localStorage.setItem(CHAVE_CCT, String(Date.now())); } catch { /* idem */ } setOculto(true); };
  return { oculto, dispensar };
}

export function PainelAvisos({ avisos, carregando, erro, leituraEm, onDispensar }: {
  avisos: Aviso[]; carregando: boolean; erro?: string; leituraEm?: Date | null; onDispensar: (id: string) => void;
}) {
  return (
    <aside className="id-cartao hub-trilho" aria-label="Avisos da operação">
      <div className="hub-trilho__cab">
        <div className="hub-trilho__nome">Avisos do dia</div>
        <div className="hub-trilho__sub">O que a operação está te dizendo agora — lido dos números do painel, sem palpite.</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <span className={`id-situ ${erro ? 'id-situ--risco' : 'id-situ--ok'}`}>
            <span className="id-ponto" />{erro ? 'painel indisponível' : carregando ? 'conectando…' : 'lendo a operação'}
          </span>
          {avisos.length > 0 && <span style={{ fontSize: 12.5, color: 'var(--id-texto-3)' }}>{avisos.length} {avisos.length === 1 ? 'aviso' : 'avisos'}</span>}
        </div>
      </div>

      <div className="hub-trilho__lista">
        {avisos.map((a) => (
          <article className="hub-aviso" key={a.id}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className={`id-situ id-situ--${a.tom === 'risco' ? 'risco' : a.tom === 'aviso' ? 'aviso' : a.tom === 'ok' ? 'ok' : 'neutra'}`}>
                {a.tom !== 'info' && <span className="id-ponto" />}{a.tipo}
              </span>
              {a.dispensavel && <button type="button" className="id-icone" onClick={() => onDispensar(a.id)} title="Esconde este aviso por 14 dias" aria-label="Dispensar aviso" style={{ color: 'var(--id-texto-3)', fontSize: 14, lineHeight: 1 }}>✕</button>}
            </div>
            <p>{a.texto}</p>
            {a.link && <button type="button" className="hub-aviso__link" onClick={a.aoClicar}>{a.link} ›</button>}
          </article>
        ))}
        {carregando && avisos.length === 0 && <article className="hub-aviso"><p>lendo a operação…</p></article>}
        {erro && <article className="hub-aviso"><span className="id-situ id-situ--risco"><span className="id-ponto" />erro</span><p>{erro}</p></article>}
      </div>

      <div className="hub-trilho__rodape">
        <b>LEITURA {(leituraEm ?? new Date()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b>
        <span>ao abrir a tela e ao trocar o período</span>
      </div>
    </aside>
  );
}
