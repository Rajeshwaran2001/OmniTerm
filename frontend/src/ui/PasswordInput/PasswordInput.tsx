import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, type InputProps } from '../Input';
import styles from './PasswordInput.module.css';

export type PasswordInputProps = Omit<InputProps, 'type' | 'suffix'>;

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ ...rest }, ref): JSX.Element {
    const [isVisible, setIsVisible] = useState(false);

    const toggle = (
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setIsVisible((v) => !v)}
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        tabIndex={-1}
      >
        {isVisible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    );

    return (
      <Input
        {...rest}
        ref={ref}
        type={isVisible ? 'text' : 'password'}
        suffix={toggle}
      />
    );
  },
);
