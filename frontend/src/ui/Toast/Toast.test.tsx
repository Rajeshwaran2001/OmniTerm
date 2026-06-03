import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ToastProvider, useToast, type ToastVariant } from './Toast';

function Trigger({ message, variant }: { message: string; variant?: ToastVariant }): JSX.Element {
  const { addToast } = useToast();
  return (
    <button type="button" onClick={() => addToast(message, variant)}>
      fire
    </button>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Toast', () => {
  it('throws when useToast is used outside a ToastProvider', () => {
    function Orphan(): JSX.Element {
      useToast();
      return <span />;
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Orphan />)).toThrow('useToast must be used inside ToastProvider');
    spy.mockRestore();
  });

  it('renders a toast with the given message and role status', () => {
    render(
      <ToastProvider>
        <Trigger message="Saved" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('fire'));
    expect(screen.getByRole('status').textContent).toContain('Saved');
  });

  it('removes the toast when the dismiss button is clicked', () => {
    render(
      <ToastProvider>
        <Trigger message="Dismiss me" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('fire'));
    expect(screen.getByText('Dismiss me')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Dismiss me')).toBeNull();
  });

  it('auto-dismisses the toast after the timeout', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="Temporary" />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText('fire'));
    expect(screen.getByText('Temporary')).toBeTruthy();
    act(() => {
      vi.runAllTimers();
    });
    expect(screen.queryByText('Temporary')).toBeNull();
  });

  it('renders a toast with role status for all four variants', () => {
    const variants: ToastVariant[] = ['success', 'error', 'warning', 'info'];
    for (const variant of variants) {
      const { unmount } = render(
        <ToastProvider>
          <Trigger message={`${variant} message`} variant={variant} />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByText('fire'));
      expect(screen.getByRole('status').textContent).toContain(`${variant} message`);
      unmount();
    }
  });
});
