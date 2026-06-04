import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { SyncStatusIndicator } from './SyncStatusIndicator';

vi.mock('../../../wailsjs/go/main/SyncManager', () => ({
  SyncStatus: vi.fn(),
  Push: vi.fn(),
  Pull: vi.fn(),
}));

import { SyncStatus, Push } from '../../../wailsjs/go/main/SyncManager';

const mockStatus = SyncStatus as ReturnType<typeof vi.fn>;
const mockPush = Push as ReturnType<typeof vi.fn>;

const HOUR_AGO = Math.floor(Date.now() / 1000) - 3600;

beforeEach(() => {
  vi.clearAllMocks();
  mockStatus.mockResolvedValue({
    connected: true,
    email: 'a@b.com',
    server_url: 'https://sync.example',
    last_sync_at: HOUR_AGO,
  });
  mockPush.mockResolvedValue(undefined);
});

describe('SyncStatusIndicator', () => {
  it('returns null when not connected', async () => {
    mockStatus.mockResolvedValue({
      connected: false,
      email: '',
      server_url: '',
      last_sync_at: 0,
    });
    const { container } = render(<SyncStatusIndicator />);
    await waitFor(() => expect(mockStatus).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it('shows the status dot and Synced label when connected with a past sync', async () => {
    render(<SyncStatusIndicator />);
    await waitFor(() => expect(screen.getByText('Synced')).toBeTruthy());
    expect(screen.getByLabelText('Push to server')).toBeTruthy();
    expect(screen.getByLabelText('Pull from server')).toBeTruthy();
  });

  it('calls Push() when the push button is clicked', async () => {
    render(<SyncStatusIndicator />);
    await waitFor(() => expect(screen.getByLabelText('Push to server')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Push to server'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  });

  it('shows an alert on Push error and auto-clears after 4s', async () => {
    mockPush.mockRejectedValue(new Error('network down'));
    render(<SyncStatusIndicator />);
    await waitFor(() => expect(screen.getByLabelText('Push to server')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('Push to server'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('alert').textContent).toContain('network down');

    // Alert auto-clears after ERROR_CLEAR_MS (4s).
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull(), { timeout: 5000 });
  }, 8000);
});
