import React from 'react';

const TONES = {
  ok: { color: 'var(--ae-status-ok)', bg: 'var(--ae-status-ok-bg)', bd: 'rgba(25,182,130,0.30)' },
  info: { color: 'var(--ae-status-info)', bg: 'var(--ae-status-info-bg)', bd: 'rgba(16,125,194,0.30)' },
  warn: { color: 'var(--ae-status-warn)', bg: 'var(--ae-status-warn-bg)', bd: 'rgba(227,90,10,0.30)' },
};

export function Toast({ tone = 'ok', icon = null, children, style }) {
  const t = TONES[tone] || TONES.ok;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', padding: '11px 14px', borderRadius: 'var(--ae-r-md)', background: t.bg, border: '1px solid ' + t.bd, color: t.color, fontSize: '12px', ...style }}>
      {icon}{children}
    </div>
  );
}
