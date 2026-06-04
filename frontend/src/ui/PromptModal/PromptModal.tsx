import { useEffect, useRef, useState } from 'react';
import { Modal } from '../Modal';
import { Input } from '../Input';
import { Button } from '../Button';

export interface PromptModalProps {
  isOpen: boolean;
  title: string;
  /** Label shown above the text field. */
  label?: string;
  /** Pre-filled value (e.g. the current name when renaming). */
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  /** Called with the trimmed value when the user confirms a non-empty entry. */
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

/**
 * In-app replacement for window.prompt — a token-styled, focus-trapped text
 * entry dialog. Enter submits, Esc cancels. Empty values are rejected.
 */
export function PromptModal({
  isOpen,
  title,
  label,
  defaultValue = '',
  placeholder,
  confirmLabel = 'OK',
  onSubmit,
  onCancel,
}: PromptModalProps): JSX.Element {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setValue(defaultValue);
      // Focus + select after the dialog mounts.
      const id = window.setTimeout(() => inputRef.current?.select(), 0);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [isOpen, defaultValue]);

  const submit = (): void => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!value.trim()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input
          ref={inputRef}
          label={label}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </form>
    </Modal>
  );
}
