import * as React from 'react';
/** Square icon-only button (table row actions, toolbar, theme toggle). Always pass a label for a11y. */
export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: number;
  danger?: boolean;
  label: string;
  children: React.ReactNode;
}
export function IconButton(props: IconButtonProps): JSX.Element;
