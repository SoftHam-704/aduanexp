import React from 'react';

export function Input({ label, icon = null, mono = false, style, onFocus, onBlur, ...rest }) {
  const [focus, setFocus] = React.useState(false);
  const lbl = { fontFamily: 'var(--ae-font-mono)', fontSize: '9.5px', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ae-text-muted)', marginBottom: '5px', display: 'block' };
  const field = {
    width: '100%', background: 'var(--ae-input-bg)',
    border: '1px solid ' + (focus ? 'var(--ae-accent)' : 'var(--ae-border)'),
    color: 'var(--ae-text)', borderRadius: 'var(--ae-r-md)',
    padding: icon ? '9px 12px 9px 34px' : '9px 12px',
    fontSize: 'var(--ae-fs-12)', fontFamily: mono ? 'var(--ae-font-mono)' : 'var(--ae-font-sans)',
    outline: 'none', transition: 'border-color 140ms ease', ...style,
  };
  return (
    <label style={{ display: 'block' }}>
      {label ? <span style={lbl}>{label}</span> : null}
      <span style={{ position: 'relative', display: 'block' }}>
        {icon ? <span style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--ae-text-subtle)', display: 'flex' }}>{icon}</span> : null}
        <input style={field}
          onFocus={(e) => { setFocus(true); onFocus && onFocus(e); }}
          onBlur={(e) => { setFocus(false); onBlur && onBlur(e); }} {...rest} />
      </span>
    </label>
  );
}
