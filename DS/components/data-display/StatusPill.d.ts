import * as React from 'react';
/**
 * Fiscal-status pill. Tone is inferred from the status word, or set explicitly.
 * @startingPoint section="Data" subtitle="Fiscal status pill" viewport="700x90"
 */
export interface StatusPillProps {
  /** Liberado | Autorizado | Processando | Aguardando | Pendente | Rejeitado */
  status?: string;
  tone?: 'ok' | 'info' | 'warn';
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function StatusPill(props: StatusPillProps): JSX.Element;
