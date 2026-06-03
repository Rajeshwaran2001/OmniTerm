import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  iconOnly?: boolean;
}

function classNames(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    isLoading = false,
    leftIcon,
    rightIcon,
    iconOnly = false,
    disabled = false,
    className,
    children,
    type = 'button',
    'aria-label': ariaLabel,
    ...rest
  },
  ref,
): JSX.Element {
  const isDisabled = disabled || isLoading;

  if (iconOnly && !ariaLabel) {
    // Accessibility guard: icon-only buttons must be labelled.
    // eslint-disable-next-line no-console
    console.warn('Button: iconOnly requires an aria-label for screen readers.');
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classNames(
        styles.button,
        styles[variant],
        styles[size],
        iconOnly && styles.iconOnly,
        isLoading && styles.loading,
        className,
      )}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      aria-label={ariaLabel}
      {...rest}
    >
      {isLoading && <span className={styles.spinner} aria-hidden="true" />}
      <span className={isLoading ? styles.loadingContent : styles.content}>
        {leftIcon && (
          <span className={styles.icon} aria-hidden="true">
            {leftIcon}
          </span>
        )}
        {children}
        {rightIcon && (
          <span className={styles.icon} aria-hidden="true">
            {rightIcon}
          </span>
        )}
      </span>
    </button>
  );
});
