import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import VaultUnlock from './VaultUnlock';

// Mock Wails bindings — the runtime is not available in the test environment.
vi.mock('../../wailsjs/go/main/Vault', () => ({
  DeriveKey: vi.fn(),
  IsUnlocked: vi.fn(),
  KeychainAvailable: vi.fn().mockResolvedValue(false),
  KeychainLoad: vi.fn().mockResolvedValue(false),
  KeychainStore: vi.fn().mockResolvedValue(undefined),
  KeychainClear: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../wailsjs/go/main/Database', () => ({
  VaultExists: vi.fn().mockResolvedValue(true),
  LoadProfiles: vi.fn().mockResolvedValue([]),
}));

import * as VaultBindings from '../../wailsjs/go/main/Vault';
import * as DatabaseBindings from '../../wailsjs/go/main/Database';

beforeEach(() => {
  vi.clearAllMocks();
  (VaultBindings.KeychainAvailable as ReturnType<typeof vi.fn>).mockResolvedValue(false);
  (VaultBindings.KeychainLoad as ReturnType<typeof vi.fn>).mockResolvedValue(false);
  (DatabaseBindings.VaultExists as ReturnType<typeof vi.fn>).mockResolvedValue(true);
  (DatabaseBindings.LoadProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([]);
});

describe('VaultUnlock', () => {
  it('shows the unlock modal after keychain check returns false', async () => {
    render(<VaultUnlock onUnlock={vi.fn()} />);
    // Modal title appears after keychainChecking resolves
    await waitFor(() =>
      expect(screen.getByText('Unlock Vault')).toBeTruthy(),
    );
  });

  it('calls onUnlock immediately when KeychainLoad returns true and LoadProfiles succeeds', async () => {
    (VaultBindings.KeychainLoad as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    (DatabaseBindings.LoadProfiles as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const onUnlock = vi.fn();
    render(<VaultUnlock onUnlock={onUnlock} />);

    await waitFor(() => expect(onUnlock).toHaveBeenCalledTimes(1));
    // Modal should NOT be visible — vault was silently unlocked
    expect(screen.queryByText('Unlock Vault')).toBeNull();
  });

  it('falls through to the modal when KeychainLoad returns true but LoadProfiles throws (stale entry)', async () => {
    (VaultBindings.KeychainLoad as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    (DatabaseBindings.LoadProfiles as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('message authentication failed'),
    );

    const onUnlock = vi.fn();
    render(<VaultUnlock onUnlock={onUnlock} />);

    // Modal must appear — stale keychain entry, fallback to password
    await waitFor(() =>
      expect(screen.getByText('Unlock Vault')).toBeTruthy(),
    );
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it('shows setup modal when vault does not exist', async () => {
    (DatabaseBindings.VaultExists as ReturnType<typeof vi.fn>).mockResolvedValue(false);

    render(<VaultUnlock onUnlock={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByText('Setup Master Password')).toBeTruthy(),
    );
    // No keychain attempt in setup mode
    expect(VaultBindings.KeychainLoad).not.toHaveBeenCalled();
  });
});
