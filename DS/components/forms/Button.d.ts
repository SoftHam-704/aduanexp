import * as React from 'react';
/**
 * Brand action button: emerald-to-blue gradient (primary), panel (secondary), ghost, danger.
 * @startingPoint section="Forms" subtitle="Brand action button" viewport="700x120"
 */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  /** mono uppercase label, e.g. AUTENTICAR ACESSO */
  mono?: boolean;
}
export function Button(props: ButtonProps): JSX.Element;
