import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import SettingsModal from './SettingsModal';

vi.mock('../../wailsjs/go/main/Vault', () => ({
  KeychainAvailable: vi.fn().mockResolvedValue(false),
  KeychainClear: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../lib/accent', () => ({
  applyAccent: vi.fn(),
  DEFAULT_ACCENT: '#19b6b9',
}));

vi.mock('../../wailsjs/go/main/SyncManager', () => ({
  Login: vi.fn().mockResolvedValue(undefined),
  Register: vi.fn().mockResolvedValue(undefined),
  Logout: vi.fn().mockResolvedValue(undefined),
  Push: vi.fn().mockResolvedValue(undefined),
  SyncStatus: vi
    .fn()
    .mockResolvedValue({ connected: false, email: '', server_url: '', last_sync_at: 0 }),
}));

import * as VaultBindings from '../../wailsjs/go/main/Vault';

function renderWithToast(onClose = vi.fn(), theme: 'dark' | 'light' = 'dark'): ReturnType<typeof render> {
  return render(
    <ToastProvider>
      <SettingsModal onClose={onClose} theme={theme} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (VaultBindings.KeychainAvailable as ReturnType<typeof vi.fn>).mockResolvedValue(false);
});

describe('SettingsModal', () => {
  it('renders the modal when mounted', async () => {
    renderWithToast();
    await waitFor(() => expect(screen.getByText('Theme Settings')).toBeTruthy());
  });

  it('calls onClose when the modal close button is clicked', async () => {
    const onClose = vi.fn();
    renderWithToast(onClose);
    await waitFor(() => expect(screen.getByText('Theme Settings')).toBeTruthy());

    const closeButton = screen.getByRole('button', { name: /close/i });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders the accent color input with the default value', async () => {
    renderWithToast();
    await waitFor(() => expect(screen.getByText('Theme Settings')).toBeTruthy());

    const input = screen.getByDisplayValue('#19b6b9');
    expect(input).toBeTruthy();
  });
});
