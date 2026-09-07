import React from 'react';

const SIZES = {
  sm: { padding: '7px 12px', fontSize: 'var(--ae-fs-10)' },
  md: { padding: '9px 16px', fontSize: 'var(--ae-fs-11)' },
  lg: { padding: '11px 20px', fontSize: 'var(--ae-fs-12)' },
};
const VARIANTS = {
  primary: { color: '#fff', background: 'var(--ae-grad-brand)', boxShadow: 'var(--ae-glow-emerald), inset 0 1px 0 rgba(255,255,255,0.25)' },
  secondary: { color: 'var(--ae-text)', background: 'var(--ae-panel)', border: '1px solid var(--ae-border)' },
  ghost: { color: 'var(--ae-text-muted)', background: 'transparent', border: '1px solid var(--ae-border)' },
  danger: { color: '#fff', background: 'var(--ae-warning)', boxShadow: '0 6px 18px -8px rgba(227,90,10,0.7)' },
};

export function Button({ variant = 'primary', size = 'md', icon = null, mono = false, disabled = false, children, style, ...rest }) {
  const s = SIZES[size] || SIZES.md;
  const v = VARIANTS[variant] || VARIANTS.primary;
  const base = {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '7px',
    border: 'none', borderRadius: 'var(--ae-r-md)', cursor: disabled ? 'not-allowed' : 'pointer',
    fontFamily: mono ? 'var(--ae-font-mono)' : 'var(--ae-font-sans)', fontWeight: 600,
    textTransform: mono ? 'uppercase' : 'none', letterSpacing: mono ? '0.06em' : 'normal',
    opacity: disabled ? 0.5 : 1, transition: 'filter 140ms ease',
    ...s, ...v, ...style,
  };
  return (
    <button type="button" disabled={disabled} style={base}
      onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.filter = 'brightness(1.07)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.filter = 'none'; }} {...rest}>
      {icon}{children}
    </button>
  );
}
