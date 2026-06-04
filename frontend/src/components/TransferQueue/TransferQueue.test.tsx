import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { TransferQueue } from './TransferQueue';

vi.mock('../../../wailsjs/runtime/runtime', () => ({
  EventsOn: vi.fn(() => vi.fn()),
}));

import { EventsOn } from '../../../wailsjs/runtime/runtime';

type Handler = (...data: unknown[]) => void;

const mockedEventsOn = EventsOn as unknown as ReturnType<typeof vi.fn>;

function handlerFor(eventName: string): Handler {
  const call = mockedEventsOn.mock.calls.find((c) => c[0] === eventName);
  if (!call) throw new Error(`no handler registered for ${eventName}`);
  return call[1] as Handler;
}

const CONN = 'c1';

function startTransfer(id: string, name: string): void {
  act(() => {
    handlerFor('sftp:transfer:start')({
      id,
      connID: CONN,
      direction: 'upload',
      name,
      total: 1000,
    });
  });
}

function expand(): void {
  fireEvent.click(screen.getByRole('button', { name: /transfers/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TransferQueue', () => {
  it('returns null when no transfers exist', () => {
    const { container } = render(<TransferQueue connID={CONN} />);
    expect(container.firstChild).toBeNull();
  });

  it('subscribes to all three transfer event names on mount', () => {
    render(<TransferQueue connID={CONN} />);
    const names = mockedEventsOn.mock.calls.map((c) => c[0]);
    expect(names).toContain('sftp:transfer:start');
    expect(names).toContain('sftp:transfer:progress');
    expect(names).toContain('sftp:transfer:done');
  });

  it('shows a row with the filename after a start event', () => {
    render(<TransferQueue connID={CONN} />);
    startTransfer('t1', 'report.pdf');
    expand();
    expect(screen.getByText('report.pdf')).toBeTruthy();
  });

  it('ignores start events for a different connID', () => {
    const { container } = render(<TransferQueue connID={CONN} />);
    act(() => {
      handlerFor('sftp:transfer:start')({
        id: 't9',
        connID: 'other',
        direction: 'download',
        name: 'nope.bin',
        total: 100,
      });
    });
    expect(container.firstChild).toBeNull();
  });

  it('updates the percentage display on a progress event', () => {
    render(<TransferQueue connID={CONN} />);
    startTransfer('t1', 'report.pdf');
    act(() => {
      handlerFor('sftp:transfer:progress')({ id: 't1', written: 500, total: 1000 });
    });
    expand();
    expect(screen.getByText('50%')).toBeTruthy();
  });

  it('marks the item done and calls onTransferComplete on a done event', () => {
    const onComplete = vi.fn();
    render(<TransferQueue connID={CONN} onTransferComplete={onComplete} />);
    startTransfer('t1', 'report.pdf');
    act(() => {
      handlerFor('sftp:transfer:done')({ id: 't1', connID: CONN });
    });
    expand();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('removes an item when its dismiss button is clicked', () => {
    render(<TransferQueue connID={CONN} />);
    startTransfer('t1', 'report.pdf');
    expand();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('report.pdf')).toBeNull();
  });

  it('shows Clear completed when all transfers are done and removes them on click', () => {
    render(<TransferQueue connID={CONN} />);
    startTransfer('t1', 'a.txt');
    startTransfer('t2', 'b.txt');
    act(() => {
      handlerFor('sftp:transfer:done')({ id: 't1', connID: CONN });
      handlerFor('sftp:transfer:done')({ id: 't2', connID: CONN });
    });
    const clearButton = screen.getByRole('button', { name: /clear completed/i });
    fireEvent.click(clearButton);
    expect(screen.queryByText(/transfers/i)).toBeNull();
  });
});
