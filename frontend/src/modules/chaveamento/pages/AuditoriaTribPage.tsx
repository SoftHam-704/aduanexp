import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';
import { FundoHero } from '@/shared/components/IdentidadeFundo';
import '@/shared/styles/identidade.css';

// AUDITORIA DE QUANTIDADE TRIBUTÁVEL — 08/09/2026.
// Origem: a Cosmos teve NF-es com qTrib divergente do padrão (a Colorado não faz isso). A
// primeira reação foi travar a correção manual quando o XML do fornecedor não trazia
// divergência entre qCom/qTrib — errado: o Amarildo ajusta rotineiramente porque o produto
// tem uma conversão física real (ex.: M2 nominal da caixa × M2 útil) que o XML não declara,
// e também porque a carga é dividida entre caminhões (rateio, não erro). A trava foi removida
// (ver updateQuantidadeTrib) e virou isto: um relatório de AUDITORIA para revisão humana ANTES
// do lançamento da DU-E no Fazcomex — que é onde o erro só aparecia depois de já ter acontecido.
// Mostra, lado a lado, o que foi ajustado manualmente × o que cada NF-e de exportação realmente
// transmitiu à SEFAZ (payload é snapshot imutável — nunca mentira).

// 11/12/2026 — identidade nova (`.id-raiz`), classes `idm-`/`idc-`/`ide-` de identidade.css.
const G = { text: 'var(--id-texto)', muted: 'var(--id-texto-3)', red: 'var(--id-risco)', aviso: 'var(--id-aviso)', border: 'var(--id-borda)' };
const mono = 'var(--id-f-tecnica)';
const Ico = ({ d, size = 16, color = 'currentColor' }: { d: string; size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);
const I = {
  scale: '<path d="M12 3v18"/><path d="M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0z"/><path d="M19 7l-3 6a3 3 0 0 0 6 0z"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
};
const qtd4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const dtBR = (s?: string | null) => (s ? new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export function AuditoriaTribPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState<Set<string>>(new Set());

  function load(silencioso?: unknown) {
    const quieto = silencioso === true;
    if (!quieto) setLoading(true);
    api.get('/processos/auditoria/trib-ajustada').then((r) => setRows(r.data.data || [])).catch(() => { if (!quieto) setRows([]); }).finally(() => setLoading(false));
  }
  useEffect(() => { load(); }, []);
  useRecarregarAoVoltar(() => load(true));

  const toggle = (id: string) => setAberto((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const alertas = rows.filter((r) => r.alerta_diverge_do_transmitido).length;

  return (
    <div className="id-raiz ide-raiz" style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="idm-pg ide-rolavel">
      <header className="id-hero idm-hero">
        <FundoHero />
        <div className="idm-hero__lin">
          <div style={{ minWidth: 0 }}>
            <div className="id-sobretitulo">Exportação</div>
            <h1>Auditoria · Quantidade Tributável</h1>
            <p>Itens corrigidos manualmente × o que cada NF-e realmente transmitiu — revise antes de lançar a DU-E</p>
          </div>
          <div className="idm-hero__botoes" style={{ alignItems: 'center' }}>
            {alertas > 0 && (
              <span className="id-situ id-situ--risco" style={{ height: 30 }}>
                <Ico d={I.alert} size={14} color={G.red} /> {alertas} com divergência
              </span>
            )}
            <span className="id-chip id-chip--escuro">{rows.length} item(ns) ajustado(s)</span>
          </div>
        </div>
      </header>

      <div className="idm-corpo ide-corpo">
        <div className="id-cartao idm-quadro idc-quadro">
          <DataGrid
            rows={rows} loading={loading} rowKey={(r: any) => r.item_processo_id} fill actionsWidth={80}
            emptyText="Nenhum item com quantidade tributável ajustada manualmente."
            columns={[
              {
                key: 'alerta', label: '', width: 34, sortable: false,
                render: (r: any) => r.alerta_diverge_do_transmitido ? <Ico d={I.alert} size={15} color={G.red} /> : null,
              },
              { key: 'processo_numero', label: 'Processo', width: 90, mono: true, sortValue: (r: any) => Number(r.processo_numero) },
              { key: 'nota_numero', label: 'Nota compra', width: 110, mono: true, sortValue: (r: any) => Number(r.nota_numero) },
              { key: 'codigo_fornecedor', label: 'Código', width: 130, mono: true },
              {
                key: 'ajustado_no_processo', label: 'Origem', width: 112, noTruncate: true, sortable: false,
                render: (r: any) => <span className={`id-situ ${r.ajustado_no_processo ? 'id-situ--ok' : 'id-situ--neutra'}`}>{r.ajustado_no_processo ? 'processo' : 'nota'}</span>,
              },
              { key: 'descricao', label: 'Descrição', render: (r: any) => <span style={{ color: G.text }}>{r.descricao}</span> },
              { key: 'qtd_comercial', label: 'Comercial', width: 150, noTruncate: true, align: 'right', mono: true, sortValue: (r: any) => r.qtd_comercial, render: (r: any) => <span>{qtd4(r.qtd_comercial)} <span style={{ color: G.muted }}>{r.unidade}</span></span> },
              { key: 'qtd_trib_xml', label: 'Trib. antes', width: 130, align: 'right', mono: true, sortValue: (r: any) => r.qtd_trib_xml, render: (r: any) => <span style={{ color: G.muted }}>{r.qtd_trib_xml != null ? qtd4(r.qtd_trib_xml) : '—'}</span> },
              { key: 'qtd_trib_atual', label: 'Trib. ajustada', width: 130, align: 'right', mono: true, sortValue: (r: any) => r.qtd_trib_atual, render: (r: any) => <span style={{ color: G.aviso, fontWeight: 700 }}>{qtd4(r.qtd_trib_atual)}</span> },
              { key: 'fator', label: 'Fator', width: 80, align: 'right', mono: true, sortValue: (r: any) => r.fator, render: (r: any) => <span style={{ color: G.muted }}>{r.fator != null ? r.fator.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : '—'}</span> },
              { key: 'nfes', label: 'NF-e', width: 80, align: 'right', sortable: false, render: (r: any) => <span style={{ color: G.text }}>{r.nfes.length ? r.nfes[0].nfe_numero : '—'}</span> },
              { key: 'ajustada_em', label: 'Ajustado em', width: 158, noTruncate: true, sortValue: (r: any) => r.ajustada_em, render: (r: any) => <span style={{ fontSize: 12 }}>{dtBR(r.ajustada_em)}</span> },
              { key: 'ajustada_por', label: 'Por', width: 110 },
              { key: 'motivo', label: 'Motivo', width: 200, render: (r: any) => <span style={{ color: G.muted, fontSize: 12 }}>{r.motivo || '—'}</span> },
            ]}
            acoes={(r: any) => [{
              titulo: 'Ver NF-es', onClick: () => toggle(r.item_processo_id),
              icone: <span style={{ display: 'grid', transform: aberto.has(r.item_processo_id) ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><Ico d={I.chev} size={14} /></span>,
            }]}
          />
        </div>
      </div>

      {/* Detalhe das NF-es por item — abaixo do grid, um painel por item aberto */}
      {rows.filter((r) => aberto.has(r.item_processo_id)).map((r) => (
        <div key={r.item_processo_id} className="ide-faixa" style={{ paddingTop: 0, paddingBottom: 14 }}>
          <div className="id-cartao" style={{ padding: '12px 16px', overflowX: 'auto' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: G.text, marginBottom: 8 }}>{r.codigo_fornecedor} · {r.descricao} — processo {r.processo_numero}</div>
            {r.nfes.length === 0 ? (
              <div style={{ fontSize: 12.5, color: G.muted }}>Este processo ainda não tem NF-e de exportação autorizada.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: mono }}>
                <thead>
                  <tr style={{ color: G.muted }}>
                    {['Processo', 'NF-e', 'Status', 'Qtd. trib. transmitida', 'Chave'].map((h) => (
                      <th key={h} style={{ textAlign: h.startsWith('Qtd') ? 'right' : 'left', padding: '4px 8px', borderBottom: `1px solid ${G.border}`, fontWeight: 600 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.nfes.map((n: any, i: number) => (
                    <tr key={i}>
                      <td style={{ padding: '4px 8px', color: G.text }}>{n.processo}</td>
                      <td style={{ padding: '4px 8px', color: G.text }}>{n.nfe_numero}</td>
                      <td style={{ padding: '4px 8px', color: G.muted }}>{n.status}</td>
                      <td style={{ padding: '4px 8px', textAlign: 'right', color: G.text }}>{qtd4(n.qtrib_transmitido)}</td>
                      <td style={{ padding: '4px 8px', color: G.muted, fontSize: 12, wordBreak: 'break-all' }}>{n.chave_acesso}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ))}
      </div>
    </div>
  );
}
