import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface StyleProps {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
}

function classes({ variant = 'secondary', size = 'md' }: StyleProps, extra?: string) {
  return [styles.btn, styles[variant], size === 'sm' ? styles.sm : '', extra ?? ''].filter(Boolean).join(' ');
}

/** Standard button. Defaults to type="button" so it never submits a form by accident. */
export default function Button({
  variant, size, className, type = 'button', ...rest
}: StyleProps & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={classes({ variant, size }, className)} {...rest} />;
}

/** A router link that looks like a button (for "next step" actions). */
export function LinkButton({ variant, size, className, ...rest }: StyleProps & LinkProps) {
  return <Link className={classes({ variant, size }, className)} {...rest} />;
}
