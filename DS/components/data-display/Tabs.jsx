import React from 'react';

export function Tabs({ items = [], value, onChange, style }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', ...style }}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button key={it.value} type="button" onClick={() => onChange && onChange(it.value)}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '11px 16px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'var(--ae-font-sans)', fontSize: '12px', fontWeight: 600, color: active ? 'var(--ae-text)' : 'var(--ae-text-muted)', borderBottom: '2px solid ' + (active ? 'var(--ae-accent-bright)' : 'transparent') }}>
            {it.icon}{it.label}
          </button>
        );
      })}
    </div>
  );
}
