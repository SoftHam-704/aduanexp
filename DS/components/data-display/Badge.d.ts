import * as React from 'react';
/** Small mono badge/count. tone: accent | neutral | warn (e.g. Urgente). */
export interface BadgeProps { tone?: 'accent' | 'neutral' | 'warn'; children?: React.ReactNode; style?: React.CSSProperties; }
export function Badge(props: BadgeProps): JSX.Element;
