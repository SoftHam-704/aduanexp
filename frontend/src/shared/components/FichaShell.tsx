import type { ReactNode } from 'react';

/**
 * Ficha com TRILHO DE SEÇÕES à esquerda (padrão wizard) — portado do MeuDFe (components/ui/FichaShell.tsx),
 * onde é o modelo do MDF-e e do CT-e (pedido do dono, 27/11/2026: "siga o modelo de wizard como fizemos no
 * MeuDFe"). Cada seção mostra só os seus campos → a tela fica curta e o progresso (preenchido/total) aparece
 * no trilho. Controlado por `active`/`onActive` (permite pular para a seção de uma pendência).
 * Diferença do original: sem o botão "Como fazer" da IRIS (a IRIS ainda não está ligada ao AduanExp — botão
 * que não responde seria pior que nenhum).
 */
export interface FichaSection {
  id: string;
  label: string;
  /** 0 = seção opcional (o trilho mostra "opc."). */
  total: number;
  filled: number;
  content: ReactNode;
}

export function FichaShell({ sections, active, onActive, onSave, onCancel, saving, saveLabel = 'Salvar', footerInfo, footerActions, nota }: {
  sections: FichaSection[];
  active: string;
  onActive: (id: string) => void;
  onSave?: () => void;
  onCancel?: () => void;
  saving?: boolean;
  saveLabel?: string;
  /** Informação fixa no rodapé, à esquerda (ex.: "Carga R$ 24.024,00"). */
  footerInfo?: ReactNode;
  /** Ações extras no rodapé, depois de Salvar (ex.: "Conferir"). */
  footerActions?: ReactNode;
  /** Texto curto no pé do trilho (padrão: aviso da Conferência do MDF-e). */
  nota?: ReactNode;
}) {
  const idx = Math.max(0, sections.findIndex((s) => s.id === active));
  const cur = sections[idx] ?? sections[0];
  const go = (d: number) => { const n = sections[idx + d]; if (n) onActive(n.id); };
  const over: React.CSSProperties = { fontFamily: "var(--id-f-tecnica, 'IBM Plex Mono', monospace)", fontSize: 10.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--ae-text-subtle)' };
  const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 9, border: '1px solid var(--ae-border)', background: 'transparent', color: 'var(--ae-text)', cursor: 'pointer', fontSize: 12, fontWeight: 600 };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'stretch' }}>
        {/* Trilho de seções */}
        <aside style={{ width: 236, flex: 'none', borderRight: '1px solid var(--ae-border)', padding: 14, overflowY: 'auto', background: 'var(--ae-panel)' }}>
          <div style={{ ...over, margin: '4px 6px 10px' }}>Seções</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {sections.map((sec, i) => {
              const on = sec.id === cur.id;
              const done = sec.total > 0 && sec.filled >= sec.total;
              return (
                <button key={sec.id} type="button" onClick={() => onActive(sec.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', textAlign: 'left',
                    background: on ? 'var(--ae-accent-soft, rgba(25,182,130,.14))' : 'transparent',
                    boxShadow: on ? 'inset 0 0 0 1px var(--ae-accent-edge, rgba(25,182,130,.32))' : 'none' }}>
                  <span style={{ display: 'grid', placeItems: 'center', width: 22, height: 22, borderRadius: '50%', flex: 'none', fontSize: 11, fontWeight: 700,
                    background: on ? 'var(--ae-accent-bright, #19B682)' : 'transparent', color: on ? '#04121f' : 'var(--ae-text-subtle)',
                    boxShadow: on ? 'none' : 'inset 0 0 0 1px var(--ae-border)' }}>{i + 1}</span>
                  <span style={{ flex: 1, fontSize: 12.5, fontWeight: 600, color: on ? 'var(--ae-text)' : 'var(--ae-text-subtle)' }}>{sec.label}</span>
                  <span style={{ fontFamily: "var(--id-f-tecnica, 'IBM Plex Mono', monospace)", fontSize: 10, color: done ? 'var(--ae-accent-bright, #19B682)' : 'var(--ae-text-subtle)' }}>
                    {sec.total === 0 ? 'opc.' : `${sec.filled}/${sec.total}`}
                  </span>
                </button>
              );
            })}
          </div>
          <p style={{ margin: '14px 6px 0', fontSize: 10.5, color: 'var(--ae-text-subtle)', lineHeight: 1.5 }}>
            {nota ?? <>O que faltar aparece na <b>Conferência</b>, antes de transmitir — nada é preenchido pelo sistema sem você ver.</>}
          </p>
        </aside>

        {/* Conteúdo da seção ativa */}
        <section style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 22, overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 18 }}>
            <div>
              <div style={{ ...over, marginBottom: 4 }}>Seção {idx + 1} de {sections.length}</div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, color: 'var(--ae-text)' }}>{cur.label}</h2>
            </div>
            <span style={{ ...over, fontSize: 10 }}>{cur.total === 0 ? 'opcional' : `${cur.total} itens · ${cur.filled} preenchidos`}</span>
          </div>
          {cur.content}
        </section>
      </div>

      {/* Rodapé */}
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderTop: '1px solid var(--ae-border)', background: 'var(--ae-panel)' }}>
        {footerInfo}
        <div style={{ flex: 1 }} />
        <button type="button" style={{ ...btn, opacity: idx === 0 ? 0.45 : 1 }} disabled={idx === 0} onClick={() => go(-1)}>‹ Anterior</button>
        <button type="button" style={{ ...btn, opacity: idx === sections.length - 1 ? 0.45 : 1 }} disabled={idx === sections.length - 1} onClick={() => go(1)}>Próxima ›</button>
        <span style={{ width: 1, height: 22, background: 'var(--ae-border)', margin: '0 2px' }} />
        {onCancel && <button type="button" data-atalho="fechar" style={btn} onClick={onCancel} disabled={saving}>Fechar</button>}
        {onSave && <button type="button" data-atalho="salvar" style={btn} onClick={onSave} disabled={saving}>{saving ? 'Salvando…' : saveLabel}</button>}
        {footerActions}
      </div>
    </div>
  );
}
