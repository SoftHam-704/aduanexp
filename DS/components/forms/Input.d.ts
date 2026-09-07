import * as React from 'react';
/** Text input with optional mono label and leading icon. Emerald focus ring. */
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  icon?: React.ReactNode;
  /** mono font for codes (CNPJ, NCM, valores) */
  mono?: boolean;
}
export function Input(props: InputProps): JSX.Element;
