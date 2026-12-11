import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';

/**
 * Grid padrão do AduanExp: colunas ORDENÁVEIS (clique no cabeçalho) + largura
 * AJUSTÁVEL (arrastar a borda) + linhas de grade fraquíssimas. Padrão obrigatório
 * de todo grid do app (mesma UX do CrudPage). Tema escuro via tokens --ae-*.
 */
export interface GridCol<T = any> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  width?: number;            // largura inicial (px); senão auto
  mono?: boolean;
  sortable?: boolean;        // default true
  sortValue?: (row: T) => any;
  render?: (row: T) => ReactNode;
  // 09/09/2026: colunas de NÚMERO/CÓDIGO (nº do MIC/CRT, chave de acesso) não podem truncar com
  // "..." — o conteúdo inteiro é o dado, não uma descrição que se resume. O padrão (nowrap +
  // ellipsis) continua certo para texto longo (descrição, endereço); esta é a fuga explícita.
  noTruncate?: boolean;
}

// 11/12/2026 — ação padronizada (opcional, prop `acoes`): botão quadrado de 32 px. Com `confirmar`, o clique não
// executa: a própria linha pergunta ("Excluir este X? Sim / Não") e só o "Sim" chama o `onClick`.
export interface GridAcao {
  titulo: string;            // dica e nome acessível do botão
  icone: ReactNode;
  onClick: () => void;
  tom?: 'aviso' | 'ok' | 'risco';
  desabilitada?: boolean;    // botão apagado (o `titulo` deve dizer o motivo)
  confirmar?: string;        // a pergunta, ex.: "Excluir este MIC?"
}
const COR_ACAO = { aviso: 'var(--ae-warn, #f59e0a)', ok: 'var(--ae-accent-bright, #3DD797)', risco: 'var(--ae-danger, #f93f4e)' };
const btAcao: CSSProperties = { width: 32, height: 32, padding: 0, borderRadius: 9, border: '1px solid var(--ae-border)', background: 'var(--ae-surface, transparent)', display: 'inline-grid', placeItems: 'center', cursor: 'pointer', flex: 'none' };
// Botão quadrado de ação, o mesmo das grades com `acoes`; exportado para quem precisa misturar com um botão escrito.
export function AcaoBtn({ titulo, icone, tom, desabilitada, onClick }: { titulo: string; icone: ReactNode; tom?: GridAcao['tom']; desabilitada?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`ae-acao${tom ? ` ae-acao--${tom}` : ''}`} title={titulo} aria-label={titulo} disabled={desabilitada}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{ ...btAcao, color: tom ? COR_ACAO[tom] : 'var(--ae-text-muted)', opacity: desabilitada ? 0.4 : 1, cursor: desabilitada ? 'not-allowed' : 'pointer' }}>{icone}</button>
  );
}
const btResposta: CSSProperties = { height: 30, padding: '0 12px', borderRadius: 99, border: '1px solid var(--ae-border)', background: 'transparent', color: 'var(--ae-text)', font: 'inherit', fontWeight: 600, cursor: 'pointer' };

// Pontos de troca por variável (25/11/2026 — identidade da DU-E): quem envolve o grid pode trocar a fonte
// técnica e o rótulo do cabeçalho. Sem a variável, fica exatamente como sempre foi.
const mono = "var(--ae-grid-tech, 'IBM Plex Mono', monospace)";
const thFont = "var(--ae-grid-th-font, 'IBM Plex Mono', monospace)";

export function DataGrid<T = any>({ columns, rows, rowKey, actions, acoes, actionsWidth = 110, loading, emptyText = 'Nenhum registro.', maxHeight, fill, footer, onRowClick, selectedKey }: {
  columns: GridCol<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  actions?: (row: T) => ReactNode;
  acoes?: (row: T) => GridAcao[];         // ações padronizadas + confirmação na linha (no lugar de `actions`)
  actionsWidth?: number;
  loading?: boolean;
  emptyText?: string;
  maxHeight?: number | string;  // quando setado: scroll interno + cabeçalho fixo (sticky). aceita px ou calc()
  fill?: boolean;               // preenche a altura do pai flex (flex:1) e rola internamente, cabeçalho fixo
  footer?: (rows: T[]) => Record<string, ReactNode>; // linha de TOTAIS (sticky no rodapé) por coluna (key→conteúdo)
  onRowClick?: (row: T) => void;          // clique na linha (seleção)
  selectedKey?: string | number | null;   // linha destacada
}) {
  // Ordenação em várias colunas: clique ordena por uma; Shift+clique acrescenta critérios (1, 2, 3…).
  const [sorts, setSorts] = useState<{ key: string; dir: 'asc' | 'desc' }[]>([]);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [confirma, setConfirma] = useState<{ linha: string | number; titulo: string } | null>(null);
  const temAcoes = !!(actions || acoes);
  const resizing = useRef<{ key: string; startX: number; startW: number } | null>(null);

  const toggleSort = (key: string, acrescentar = false) =>
    setSorts((s) => {
      const i = s.findIndex((x) => x.key === key);
      const prox = (x: { key: string; dir: 'asc' | 'desc' }) => (x.dir === 'asc' ? { key, dir: 'desc' as const } : null);
      if (acrescentar) {
        if (i < 0) return [...s, { key, dir: 'asc' }];
        const n = prox(s[i]); return n ? s.map((x, j) => (j === i ? n : x)) : s.filter((_, j) => j !== i);
      }
      if (i >= 0 && s.length === 1) { const n = prox(s[0]); return n ? [n] : []; }
      return [{ key, dir: 'asc' }];
    });

  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement;
    resizing.current = { key, startX: e.clientX, startW: th.offsetWidth };
    document.body.style.cursor = 'col-resize'; document.body.style.userSelect = 'none';
  };
  useEffect(() => {
    const move = (e: MouseEvent) => { const r = resizing.current; if (!r) return; setWidths((p) => ({ ...p, [r.key]: Math.max(60, r.startW + (e.clientX - r.startX)) })); };
    const up = () => { resizing.current = null; document.body.style.cursor = ''; document.body.style.userSelect = ''; };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, []);

  const colMap = useMemo(() => Object.fromEntries(columns.map((c) => [c.key, c])), [columns]);
  const sortedRows = useMemo(() => {
    if (!sorts.length) return rows;
    const cmp = (a: T, b: T, k: { key: string; dir: 'asc' | 'desc' }) => {
      const col = colMap[k.key]; const m = k.dir === 'asc' ? 1 : -1;
      const val = (r: T) => (col?.sortValue ? col.sortValue(r) : (r as any)[k.key]);
      const av = val(a), bv = val(b);
      const va = av == null || av === '', vb = bv == null || bv === '';
      if (va && vb) return 0; if (va) return 1; if (vb) return -1;
      const na = Number(av), nb = Number(bv);
      if (!isNaN(na) && !isNaN(nb) && String(av).trim() !== '' && String(bv).trim() !== '') return (na - nb) * m;
      return String(av).localeCompare(String(bv), 'pt-BR', { numeric: true, sensitivity: 'base' }) * m;
    };
    return [...rows].sort((a, b) => { for (const k of sorts) { const r = cmp(a, b, k); if (r) return r; } return 0; });
  }, [rows, sorts, colMap]);

  const border = 'var(--ae-border)', subtle = 'var(--ae-text-subtle)', muted = 'var(--ae-text-muted)', accent = 'var(--ae-accent-bright)';
  const colSpan = columns.length + (temAcoes ? 1 : 0);
  const sticky = maxHeight != null || fill;
  const thSticky = sticky ? { position: 'sticky' as const, top: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)' } : {};
  const footerMap = footer ? footer(rows) : null;
  const tdFoot: CSSProperties = { position: 'sticky', bottom: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)', borderTop: `1px solid ${border}`, padding: '9px 14px', fontFamily: mono, fontWeight: 700, color: 'var(--ae-text)', whiteSpace: 'nowrap' };
  // 26/11/2026 — colunas truncadas: a tabela é `table-layout: fixed` a 100%; quando a soma das colunas de largura
  // fixa passava da largura disponível, a coluna FLEXÍVEL (nome do cliente/importador) era espremida até sumir.
  // Agora a tabela tem LARGURA MÍNIMA = colunas fixas + um piso legível por coluna flexível + ações; se a área for
  // menor, o grid rola na horizontal (a coluna de ações segue fixa à direita) em vez de cortar.
  const MIN_FLEX = 180;
  // Coluna SEM largura definida: estima pelo CONTEÚDO (texto cru de até 300 linhas + o rótulo). Antes todas as
  // colunas sem largura dividiam o espaço por igual — a data ficava com 300 px e o fornecedor cortado. Agora:
  // conteúdo curto (≤ 170 px: datas, números, siglas) ganha largura FIXA do tamanho dele; conteúdo longo
  // (nome, descrição) continua flexível e divide o que sobrar. Coluna com `width` explícito não muda.
  const estimada = useMemo(() => {
    const est: Record<string, number> = {};
    const amostra = rows.slice(0, 300);
    for (const c of columns) {
      if (c.width) continue;
      let max = c.label.length * 1.15 + 2;   // rótulo em maiúsculas e espaçado ocupa mais
      for (const r of amostra) {
        const v = c.sortValue ? c.sortValue(r) : (r as any)[c.key];
        if (v == null) continue;
        const t = String(v);
        const n = /^\d{4}-\d{2}-\d{2}/.test(t) ? 10 : t.length;   // data ISO sai como dd/mm/aaaa
        if (n > max) max = n;
      }
      est[c.key] = Math.min(480, Math.max(64, Math.round((max + 4) * 7.2 + 28)));   // +4: "R$ ", separadores
    }
    return est;
  }, [columns, rows]);
  const curta = (c: GridCol<T>) => !c.width && (estimada[c.key] ?? 999) <= 170;
  const larguraDe = (c: GridCol<T>): number | undefined => widths[c.key] ?? c.width ?? (curta(c) ? estimada[c.key] : undefined);
  const larguraMinima = columns.reduce((t, c) => t + (larguraDe(c) ?? Math.max(MIN_FLEX, Math.min(estimada[c.key] ?? MIN_FLEX, 260))), 0) + (temAcoes ? actionsWidth : 0);
  const celulaAcoes = (row: T) => {
    const lista = acoes!(row);
    const linha = rowKey(row);
    const pend = confirma?.linha === linha ? lista.find((a) => a.titulo === confirma.titulo) : undefined;
    if (pend) return (
      <span role="group" aria-label={pend.confirmar} style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontWeight: 600, color: 'var(--ae-text)' }}>
        {pend.confirmar}
        <button type="button" onClick={() => { setConfirma(null); pend.onClick(); }} style={{ ...btResposta, background: COR_ACAO.risco, borderColor: COR_ACAO.risco, color: '#fff' }}>Sim</button>
        <button type="button" autoFocus onClick={() => setConfirma(null)} style={btResposta}>Não</button>
      </span>
    );
    return (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        {lista.map((a) => (
          <AcaoBtn key={a.titulo} titulo={a.titulo} icone={a.icone} tom={a.tom} desabilitada={a.desabilitada}
            onClick={() => (a.confirmar ? setConfirma({ linha, titulo: a.titulo }) : a.onClick())} />
        ))}
      </span>
    );
  };
  const wrapStyle: CSSProperties = fill
    ? { overflowX: 'auto', overflowY: 'auto', flex: 1, minHeight: 0 }
    : { overflowX: 'auto', overflowY: sticky ? 'auto' : undefined, maxHeight };

  return (
    <div style={wrapStyle}>
      <table style={{ width: '100%', minWidth: larguraMinima, borderCollapse: 'collapse', fontSize: 12.5, tableLayout: 'fixed' }}>
        <thead>
          <tr>
            {columns.map((col) => {
              const pos = sorts.findIndex((x) => x.key === col.key); const on = pos >= 0; const sortable = col.sortable !== false;
              return (
                <th key={col.key} style={{ padding: 0, borderBottom: `1px solid ${border}`, borderRight: `1px solid var(--ae-grid, rgba(174,191,206,.07))`, position: 'relative', width: larguraDe(col), ...thSticky }}>
                  <div onClick={sortable ? (e) => toggleSort(col.key, e.shiftKey) : undefined} title={sortable ? 'Ordenar (Shift+clique soma outro critério)' : undefined}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: col.align === 'right' ? 'flex-end' : 'flex-start', gap: 5, padding: '11px 14px', cursor: sortable ? 'pointer' : 'default', userSelect: 'none', fontFamily: thFont, fontSize: 'var(--ae-grid-th-size, 9.5px)', fontWeight: 'var(--ae-grid-th-weight, 400)' as any, textTransform: 'uppercase', letterSpacing: 'var(--ae-grid-th-ls, .08em)', color: on ? 'var(--ae-text)' : subtle }}>
                    {col.label}{sortable && <span style={{ color: accent, fontSize: 10, width: 8 }}>{on ? (sorts[pos].dir === 'asc' ? '▲' : '▼') : ''}</span>}{on && sorts.length > 1 && <span aria-label={`critério ${pos + 1}`} style={{ minWidth: 16, height: 16, borderRadius: 8, background: 'var(--ae-accent-soft, rgba(25,182,130,.14))', border: '1px solid var(--ae-accent-edge, rgba(25,182,130,.32))', color: 'var(--ae-text)', fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', letterSpacing: 0 }}>{pos + 1}</span>}
                  </div>
                  <span onMouseDown={(e) => startResize(col.key, e)} title="Ajustar largura"
                    style={{ position: 'absolute', right: 0, top: 7, bottom: 7, width: 8, cursor: 'col-resize' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--ae-accent-edge, rgba(25,182,130,.32))')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')} />
                </th>
              );
            })}
            {/* UAT 2026-08-01: a coluna de ações precisa ficar FIXA na borda direita. Ao
                acrescentar colunas (Peso br./Peso lq.), o grid passou a rolar na horizontal e o
                botão de excluir saiu do campo visível — o dono ficou preso achando que ele não
                existia. Ação nunca pode depender de rolagem. */}
            {temAcoes && <th className={acoes ? 'ae-col-acoes' : undefined} style={{ borderBottom: `1px solid ${border}`, width: actionsWidth, ...thSticky, position: 'sticky', right: 0, zIndex: 2, background: 'var(--ae-head-solid, #062238)', ...(acoes ? { padding: '11px 8px', textAlign: 'center' as const, fontFamily: thFont, fontSize: 'var(--ae-grid-th-size, 9.5px)', fontWeight: 'var(--ae-grid-th-weight, 400)' as any, textTransform: 'uppercase' as const, letterSpacing: 'var(--ae-grid-th-ls, .08em)', color: subtle } : {}) }}>{acoes ? 'Ações' : null}</th>}
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={colSpan} style={{ padding: 24, color: subtle, textAlign: 'center' }}>Carregando…</td></tr>}
          {!loading && sortedRows.length === 0 && <tr><td colSpan={colSpan} style={{ padding: 24, color: subtle, textAlign: 'center' }}>{emptyText}</td></tr>}
          {!loading && sortedRows.map((row) => {
            const sel = selectedKey != null && rowKey(row) === selectedKey;
            return (
            <tr key={rowKey(row)} aria-selected={acoes && sel ? true : undefined} onClick={onRowClick ? () => onRowClick(row) : undefined}
              style={{ borderTop: '1px solid var(--ae-hairline, rgba(174,191,206,.08))', cursor: onRowClick ? 'pointer' : undefined, background: sel ? 'var(--ae-accent-soft, rgba(25,182,130,.14))' : undefined, boxShadow: sel ? 'inset 3px 0 0 var(--ae-accent, #19B682)' : undefined }}>
              {columns.map((col) => {
                // Texto longo que não coube: o valor inteiro aparece ao passar o mouse (26/11/2026).
                const cru = col.sortValue ? col.sortValue(row) : (row as any)[col.key];
                const dica = typeof cru === 'string' && cru.length > 14 && !col.noTruncate ? cru : undefined;
                return (
                <td key={col.key} title={dica} style={{ padding: '10px 14px', textAlign: col.align || 'left', color: muted, whiteSpace: 'nowrap', overflow: col.noTruncate ? 'visible' : 'hidden', textOverflow: col.noTruncate ? 'clip' : 'ellipsis', borderRight: `1px solid var(--ae-grid, rgba(174,191,206,.06))`, fontFamily: col.mono ? mono : undefined }}>
                  {col.render ? col.render(row) : ((row as any)[col.key] ?? '—')}
                </td>
                );
              })}
              {/* `acoes`: o clique nesta célula nunca chega à linha (não seleciona nem dispara `onRowClick`). */}
              {acoes && <td className="ae-col-acoes" onClick={(e) => e.stopPropagation()} style={{ padding: '8px', textAlign: 'center', whiteSpace: 'nowrap', position: 'sticky', right: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)' }}>{celulaAcoes(row)}</td>}
              {!acoes && actions && <td style={{ padding: '8px 14px', textAlign: 'right', whiteSpace: 'nowrap', position: 'sticky', right: 0, zIndex: 1, background: 'var(--ae-head-solid, #062238)' }}>{actions(row)}</td>}
            </tr>
            );
          })}
        </tbody>
        {footerMap && !loading && sortedRows.length > 0 && (
          <tfoot>
            <tr>
              {columns.map((col) => (
                <td key={col.key} style={{ ...tdFoot, textAlign: col.align || 'left', color: footerMap[col.key] != null ? accent : 'var(--ae-text)' }}>{footerMap[col.key] ?? ''}</td>
              ))}
              {temAcoes && <td style={{ ...tdFoot, right: 0, zIndex: 2 }} />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
