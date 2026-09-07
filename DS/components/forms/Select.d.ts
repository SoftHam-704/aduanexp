import * as React from 'react';
/** Native select with the AduanExp field styling and a custom chevron. */
export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  mono?: boolean;
}
export function Select(props: SelectProps): JSX.Element;
