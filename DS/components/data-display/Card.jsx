import React from 'react';

const SURF = {
  glass: { background: 'var(--ae-glass)', backdropFilter: 'var(--ae-blur-glass)', WebkitBackdropFilter: 'var(--ae-blur-glass)', border: '1px solid var(--ae-glass-border)', boxShadow: 'var(--ae-shadow-glass)' },
  panel: { background: 'var(--ae-panel)', border: '1px solid var(--ae-border)', boxShadow: 'var(--ae-shadow-card)' },
  solid: { background: 'var(--ae-panel-solid)', border: '1px solid var(--ae-border)' },
};

export function Card({ variant = 'panel', accentTop = false, padding = 18, children, style }) {
  const base = { position: 'relative', overflow: 'hidden', borderRadius: 'var(--ae-r-lg)', padding: padding + 'px', ...SURF[variant], ...style };
  return (
    <div style={base}>
      {accentTop ? <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: 'var(--ae-grad-accent-line)' }} /> : null}
      {children}
    </div>
  );
}
