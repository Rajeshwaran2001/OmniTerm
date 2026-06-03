import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Modal } from './Modal';

describe('Modal', () => {
  it('renders title and children when open', () => {
    render(
      <Modal isOpen onClose={() => undefined} title="Unlock vault">
        <p>Body content</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Unlock vault')).toBeTruthy();
    expect(screen.getByText('Body content')).toBeTruthy();
  });

  it('does not render content when closed', () => {
    render(
      <Modal isOpen={false} onClose={() => undefined} title="Hidden">
        <p>Nope</p>
      </Modal>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('calls onClose when the close button is pressed', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen onClose={handleClose} title="Closable">
        <p>Body</p>
      </Modal>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose on Escape', () => {
    const handleClose = vi.fn();
    render(
      <Modal isOpen onClose={handleClose} title="Escapable">
        <p>Body</p>
      </Modal>,
    );
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(handleClose).toHaveBeenCalled();
  });
});
