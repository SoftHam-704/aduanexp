import React from 'react';

const TONES = {
  accent: { color: 'var(--ae-accent-bright)', background: 'var(--ae-accent-soft)' },
  neutral: { color: 'var(--ae-text-muted)', background: 'var(--ae-hover)' },
  warn: { color: '#fff', background: 'var(--ae-warning)' },
};

export function Badge({ tone = 'accent', children, style }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 8px', borderRadius: 'var(--ae-r-pill)', fontFamily: 'var(--ae-font-mono)', fontSize: '10px', fontWeight: 600, letterSpacing: '0.02em', ...(TONES[tone] || TONES.accent), ...style }}>
      {children}
    </span>
  );
}
