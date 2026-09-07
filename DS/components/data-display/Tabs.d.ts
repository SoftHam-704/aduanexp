import * as React from 'react';
export interface TabItem { value: string; label: React.ReactNode; icon?: React.ReactNode; }
/** Underline tabs (Listagem / Edicao). Controlled via value + onChange. */
export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange?: (value: string) => void;
  style?: React.CSSProperties;
}
export function Tabs(props: TabsProps): JSX.Element;
