import { useEffect, useState } from 'react';
import { api } from '@/shared/lib/api';
import { DataGrid } from '@/shared/components/DataGrid';
import { useRecarregarAoVoltar } from '@/shared/components/layout/abas/useRecarregarAoVoltar';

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

const G = {
  hero: '#06243C', card: 'var(--ae-panel)', border: 'var(--ae-border)',
  text: 'var(--ae-text)', muted: 'var(--ae-text-subtle)', panelSolid: 'var(--ae-panel-solid, #06243c)',
  mustard: '#FFD200', green: '#3DD797', red: '#F2606B',
  accent: 'var(--ae-accent-bright)', accentSoft: 'var(--ae-accent-soft, rgba(25,182,130,.14))',
};
const mono = "'IBM Plex Mono',monospace";
const GRID_BG = `url("data:image/svg+xml,%3Csvg width='40' height='40' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 0v40M40 0v40M0 0h40M0 40h40' stroke='%23ffffff' stroke-width='0.4' stroke-opacity='0.06'/%3E%3C/svg%3E")`;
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
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ background: G.hero, backgroundImage: GRID_BG, padding: '24px 32px 20px', position: 'relative', overflow: 'hidden', flex: 'none' }}>
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: `radial-gradient(circle, ${G.mustard}20 0%, transparent 70%)` }} />
        <div style={{ margin: '0 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Ico d={I.scale} size={22} color={G.mustard} />
            <div>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Auditoria · Quantidade Tributável</h1>
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,.5)' }}>Itens corrigidos manualmente × o que cada NF-e realmente transmitiu — revise antes de lançar a DU-E</p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {alertas > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: G.red, background: 'rgba(242,96,107,.14)', border: '1px solid rgba(242,96,107,.35)', borderRadius: 8, padding: '6px 12px' }}>
                <Ico d={I.alert} size={14} color={G.red} /> {alertas} com divergência
              </span>
            )}
            <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,.5)' }}>{rows.length} item(ns) ajustado(s)</span>
          </div>
        </div>
      </div>

      <div style={{ margin: '16px 0 0', padding: '0 28px 24px', width: '100%', boxSizing: 'border-box', flex: 1, minHeight: 0, display: 'flex' }}>
        <div style={{ background: G.card, border: `1px solid ${G.border}`, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <DataGrid
            rows={rows} loading={loading} rowKey={(r: any) => r.item_processo_id} fill actionsWidth={40}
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
                key: 'ajustado_no_processo', label: 'Origem', width: 90, sortable: false,
                render: (r: any) => <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: r.ajustado_no_processo ? G.accentSoft : 'rgba(255,210,0,.12)', color: r.ajustado_no_processo ? G.accent : G.mustard }}>{r.ajustado_no_processo ? 'processo' : 'nota'}</span>,
              },
              { key: 'descricao', label: 'Descrição', render: (r: any) => <span style={{ color: G.text }}>{r.descricao}</span> },
              { key: 'qtd_comercial', label: 'Comercial', width: 110, align: 'right', mono: true, sortValue: (r: any) => r.qtd_comercial, render: (r: any) => <span>{qtd4(r.qtd_comercial)} <span style={{ color: G.muted }}>{r.unidade}</span></span> },
              { key: 'qtd_trib_xml', label: 'Trib. antes', width: 130, align: 'right', mono: true, sortValue: (r: any) => r.qtd_trib_xml, render: (r: any) => <span style={{ color: G.muted }}>{r.qtd_trib_xml != null ? qtd4(r.qtd_trib_xml) : '—'}</span> },
              { key: 'qtd_trib_atual', label: 'Trib. ajustada', width: 130, align: 'right', mono: true, sortValue: (r: any) => r.qtd_trib_atual, render: (r: any) => <span style={{ color: G.mustard, fontWeight: 700 }}>{qtd4(r.qtd_trib_atual)}</span> },
              { key: 'fator', label: 'Fator', width: 80, align: 'right', mono: true, sortValue: (r: any) => r.fator, render: (r: any) => <span style={{ color: G.muted }}>{r.fator != null ? r.fator.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : '—'}</span> },
              { key: 'nfes', label: 'NF-e', width: 80, align: 'right', sortable: false, render: (r: any) => <span style={{ color: G.text }}>{r.nfes.length ? r.nfes[0].nfe_numero : '—'}</span> },
              { key: 'ajustada_em', label: 'Ajustado em', width: 140, sortValue: (r: any) => r.ajustada_em, render: (r: any) => <span style={{ fontSize: 11 }}>{dtBR(r.ajustada_em)}</span> },
              { key: 'ajustada_por', label: 'Por', width: 110 },
              { key: 'motivo', label: 'Motivo', width: 200, render: (r: any) => <span style={{ color: G.muted, fontSize: 11.5 }}>{r.motivo || '—'}</span> },
            ]}
            actions={(r: any) => (
              <button title="Ver NF-es" onClick={() => toggle(r.item_processo_id)} style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 7, border: `1px solid ${G.border}`, background: 'transparent', cursor: 'pointer', color: G.muted, transform: aberto.has(r.item_processo_id) ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}>
                <Ico d={I.chev} size={14} />
              </button>
            )}
          />
        </div>
      </div>

      {/* Detalhe das NF-es por item — abaixo do grid, um painel por item aberto */}
      {rows.filter((r) => aberto.has(r.item_processo_id)).map((r) => (
        <div key={r.item_processo_id} style={{ margin: '0 0 16px', padding: '0 32px', width: '100%', boxSizing: 'border-box' }}>
          <div style={{ background: G.panelSolid, border: `1px solid ${G.border}`, borderRadius: 10, padding: '12px 16px' }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: G.text, marginBottom: 8 }}>{r.codigo_fornecedor} · {r.descricao} — processo {r.processo_numero}</div>
            {r.nfes.length === 0 ? (
              <div style={{ fontSize: 11.5, color: G.muted }}>Este processo ainda não tem NF-e de exportação autorizada.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5, fontFamily: mono }}>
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
                      <td style={{ padding: '4px 8px', color: G.muted, fontSize: 10, wordBreak: 'break-all' }}>{n.chave_acesso}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
