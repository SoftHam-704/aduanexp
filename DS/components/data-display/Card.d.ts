import * as React from 'react';
/**
 * Surface container. glass = frosted signature card; panel = standard; solid = opaque.
 * @startingPoint section="Data" subtitle="Surface / glass card" viewport="700x200"
 */
export interface CardProps {
  variant?: 'glass' | 'panel' | 'solid';
  /** show the emerald-to-blue accent line on top (form cards) */
  accentTop?: boolean;
  padding?: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}
export function Card(props: CardProps): JSX.Element;
