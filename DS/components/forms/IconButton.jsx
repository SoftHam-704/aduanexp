import React from 'react';

export function IconButton({ size = 32, danger = false, label, children, style, ...rest }) {
  const base = {
    display: 'grid', placeItems: 'center', width: size + 'px', height: size + 'px',
    borderRadius: 'var(--ae-r-sm)', border: '1px solid var(--ae-border)', background: 'transparent',
    color: danger ? 'var(--ae-status-warn)' : 'var(--ae-text-muted)', cursor: 'pointer',
    transition: 'background 140ms ease, color 140ms ease', ...style,
  };
  return (
    <button type="button" aria-label={label} title={label} style={base}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--ae-hover)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }} {...rest}>
      {children}
    </button>
  );
}
