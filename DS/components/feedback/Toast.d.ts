import * as React from 'react';
/** Inline confirmation / notice bar. tone: ok | info | warn. */
export interface ToastProps { tone?: 'ok' | 'info' | 'warn'; icon?: React.ReactNode; children?: React.ReactNode; style?: React.CSSProperties; }
export function Toast(props: ToastProps): JSX.Element;
