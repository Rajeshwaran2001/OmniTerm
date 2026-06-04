import type { ReactNode } from 'react';
import { Modal } from '../Modal';
import { Button } from '../Button';

export interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  /** Body message describing the action and its consequences. */
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** When true the confirm button uses the danger styling. */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app replacement for window.confirm — a token-styled, focus-trapped
 * confirmation dialog. Esc or the Cancel button dismisses.
 */
export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps): JSX.Element {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 'var(--font-size-sm)' }}>
        {message}
      </p>
    </Modal>
  );
}
