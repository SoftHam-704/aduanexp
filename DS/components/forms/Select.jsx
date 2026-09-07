import React from 'react';

export function Select({ label, mono = false, children, style, onFocus, onBlur, ...rest }) {
  const [focus, setFocus] = React.useState(false);
  const lbl = { fontFamily: 'var(--ae-font-mono)', fontSize: '9.5px', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--ae-text-muted)', marginBottom: '5px', display: 'block' };
  const field = {
    width: '100%', background: 'var(--ae-input-bg)',
    border: '1px solid ' + (focus ? 'var(--ae-accent)' : 'var(--ae-border)'),
    color: 'var(--ae-text)', borderRadius: 'var(--ae-r-md)', padding: '9px 28px 9px 11px',
    fontSize: 'var(--ae-fs-12)', fontFamily: mono ? 'var(--ae-font-mono)' : 'var(--ae-font-sans)',
    outline: 'none', cursor: 'pointer', WebkitAppearance: 'none', appearance: 'none',
    backgroundImage: 'linear-gradient(45deg,transparent 50%,var(--ae-text-subtle) 50%),linear-gradient(135deg,var(--ae-text-subtle) 50%,transparent 50%)',
    backgroundPosition: 'calc(100% - 16px) 16px, calc(100% - 11px) 16px', backgroundSize: '5px 5px,5px 5px', backgroundRepeat: 'no-repeat',
    transition: 'border-color 140ms ease', ...style,
  };
  return (
    <label style={{ display: 'block' }}>
      {label ? <span style={lbl}>{label}</span> : null}
      <select style={field}
        onFocus={(e) => { setFocus(true); onFocus && onFocus(e); }}
        onBlur={(e) => { setFocus(false); onBlur && onBlur(e); }} {...rest}>
        {children}
      </select>
    </label>
  );
}
