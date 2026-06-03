import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from '../Button';
import styles from './Modal.module.css';

export type ModalSize = 'sm' | 'md' | 'lg';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Used as the accessible dialog title (aria-labelledby). */
  title: string;
  description?: string;
  size?: ModalSize;
  children: ReactNode;
  footer?: ReactNode;
  /** When true the × button is hidden and Esc does not close the dialog. */
  hideClose?: boolean;
}

/**
 * Focus-trapped, accessible dialog built on Radix Dialog and styled with tokens.
 * Backs security moments (MasterPasswordUnlock, HostKeyPrompt). The overlay is a
 * floating layer (glass); the content card is a solid surface for legibility.
 * Esc closes; focus is trapped while open and restored to the trigger on close.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  hideClose = false,
}: ModalProps): JSX.Element {
  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && !hideClose && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay}>
          <Dialog.Content
            className={`${styles.content} ${styles[size]}`}
            onEscapeKeyDown={hideClose ? (e) => e.preventDefault() : undefined}
            {...(description ? {} : { 'aria-describedby': undefined })}
          >
            <div className={styles.header}>
              <div className={styles.titleGroup}>
                <Dialog.Title className={styles.title}>{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className={styles.description}>{description}</Dialog.Description>
                ) : null}
              </div>
              {!hideClose && (
                <Dialog.Close asChild>
                  <Button
                    className={styles.closeButton}
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label="Close dialog"
                  >
                    <X size={16} />
                  </Button>
                </Dialog.Close>
              )}
            </div>

            <div className={styles.body}>{children}</div>

            {footer ? <div className={styles.footer}>{footer}</div> : null}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
