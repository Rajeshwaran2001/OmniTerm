import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import VaultUnlock from './VaultUnlock';

// Mock Wails bindings used by VaultUnlock.
vi.mock('../../wailsjs/go/main/Vault', () => ({
  DeriveKey: vi.fn(() => Promise.resolve()),
  KeychainAvailable: vi.fn(() => Promise.resolve(false)),
  KeychainLoad: vi.fn(() => Promise.resolve(false)),
  KeychainStore: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../wailsjs/go/main/Database', () => ({
  VaultExists: vi.fn(() => Promise.resolve(true)),
  LoadProfiles: vi.fn(() => Promise.resolve([])),
}));

const meta: Meta<typeof VaultUnlock> = {
  title: 'Components/VaultUnlock',
  component: VaultUnlock,
  parameters: { layout: 'fullscreen' },
  args: { onUnlock: () => {} },
};

export default meta;
type Story = StoryObj<typeof VaultUnlock>;

export const UnlockModal: Story = {
  name: 'Unlock (existing vault)',
  // Default mocks: VaultExists=true, KeychainLoad=false → shows unlock modal.
};

export const SetupVault: Story = {
  name: 'Setup (new vault)',
  parameters: {
    moduleMock: {
      // Override VaultExists to return false so the setup path runs.
      '../../wailsjs/go/main/Database': {
        VaultExists: () => Promise.resolve(false),
        LoadProfiles: () => Promise.resolve([]),
      },
    },
  },
};

export const SilentUnlock: Story = {
  name: 'Silent keychain unlock',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/Vault': {
        DeriveKey: () => Promise.resolve(),
        KeychainAvailable: () => Promise.resolve(true),
        KeychainLoad: () => Promise.resolve(true),
        KeychainStore: () => Promise.resolve(),
      },
      '../../wailsjs/go/main/Database': {
        VaultExists: () => Promise.resolve(true),
        LoadProfiles: () => Promise.resolve([]),
      },
    },
  },
};
