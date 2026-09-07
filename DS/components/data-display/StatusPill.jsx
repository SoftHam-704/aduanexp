import React from 'react';

const MAP = { Liberado: 'ok', Autorizado: 'ok', Processando: 'info', Aguardando: 'info', Pendente: 'warn', Rejeitado: 'warn' };
const TONE = {
  ok: { color: 'var(--ae-status-ok)', bg: 'var(--ae-status-ok-bg)' },
  info: { color: 'var(--ae-status-info)', bg: 'var(--ae-status-info-bg)' },
  warn: { color: 'var(--ae-status-warn)', bg: 'var(--ae-status-warn-bg)' },
};

export function StatusPill({ status, tone, children, style }) {
  const t = TONE[tone || MAP[status] || 'info'];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 9px', borderRadius: 'var(--ae-r-pill)', fontFamily: 'var(--ae-font-mono)', fontSize: '9.5px', fontWeight: 600, letterSpacing: '0.03em', textTransform: 'uppercase', color: t.color, background: t.bg, ...style }}>
      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: t.color }} />{children || status}
    </span>
  );
}
