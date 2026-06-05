import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import KeychainView from './KeychainView';

vi.mock('../../wailsjs/go/main/Database', () => ({
  ListKeys: vi.fn().mockResolvedValue([]),
  GenerateKey: vi.fn().mockResolvedValue({ id: 'new-key', name: 'test', type: 'ed25519', pub_key: '', priv_key: '', created_at: '2024-01-01T00:00:00Z' }),
  ImportKey: vi.fn().mockResolvedValue({ id: 'imported', name: 'imported', type: 'rsa-4096', pub_key: '', priv_key: '', created_at: '2024-01-01T00:00:00Z' }),
  DeleteKey: vi.fn().mockResolvedValue(undefined),
  GetPublicKey: vi.fn().mockResolvedValue('ssh-ed25519 AAAA...'),
}));

import * as DatabaseBindings from '../../wailsjs/go/main/Database';

const MOCK_KEYS = [
  { id: 'key-1', name: 'homelab', type: 'ed25519', pub_key: 'ssh-ed25519 AAAA...', priv_key: '', created_at: '2024-06-01T12:00:00Z' },
  { id: 'key-2', name: 'work-laptop', type: 'ecdsa-p256', pub_key: 'ecdsa-sha2-nistp256 AAAA...', priv_key: '', created_at: '2024-05-15T09:00:00Z' },
];

function renderWithToast(): ReturnType<typeof render> {
  return render(
    <ToastProvider>
      <KeychainView />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (DatabaseBindings.ListKeys as ReturnType<typeof vi.fn>).mockResolvedValue([]);
});

describe('KeychainView', () => {
  it('renders the key list when ListKeys returns data', async () => {
    (DatabaseBindings.ListKeys as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_KEYS);
    renderWithToast();
    await waitFor(() => expect(screen.getByText('homelab')).toBeTruthy());
    expect(screen.getByText('work-laptop')).toBeTruthy();
  });

  it('shows empty state when no keys exist', async () => {
    (DatabaseBindings.ListKeys as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderWithToast();
    await waitFor(() =>
      expect(screen.getByText(/No keys yet/i)).toBeTruthy(),
    );
  });

  it('calls DeleteKey when the delete button is clicked and user confirms', async () => {
    (DatabaseBindings.ListKeys as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_KEYS);
    renderWithToast();
    await waitFor(() => expect(screen.getByText('homelab')).toBeTruthy());

    const deleteButtons = screen.getAllByRole('button', { name: /delete key/i });
    fireEvent.click(deleteButtons[0]);

    // Confirm in the dialog.
    await waitFor(() => expect(screen.getByText(/cannot be undone/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() =>
      expect(DatabaseBindings.DeleteKey as ReturnType<typeof vi.fn>).toHaveBeenCalledWith('key-1'),
    );
  });

  it('opens the generate modal when Generate button is clicked', async () => {
    (DatabaseBindings.ListKeys as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderWithToast();
    await waitFor(() => expect(screen.getByText(/No keys yet/i)).toBeTruthy());

    fireEvent.click(screen.getAllByRole('button', { name: /generate/i })[0]);
    await waitFor(() => expect(screen.getByText('Generate SSH Key')).toBeTruthy());
  });
});
