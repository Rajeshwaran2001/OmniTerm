import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import KeychainView from './KeychainView';

const MOCK_KEYS = [
  { id: 'key-1', name: 'homelab', type: 'ed25519', pub_key: 'ssh-ed25519 AAAA...', priv_key: '', created_at: '2024-06-01T12:00:00Z' },
  { id: 'key-2', name: 'work-laptop', type: 'ecdsa-p256', pub_key: 'ecdsa-sha2-nistp256 AAAA...', priv_key: '', created_at: '2024-05-15T09:00:00Z' },
  { id: 'key-3', name: 'legacy-server', type: 'rsa-4096', pub_key: 'ssh-rsa AAAA...', priv_key: '', created_at: '2023-11-20T08:30:00Z' },
];

vi.mock('../../wailsjs/go/main/Database', () => ({
  ListKeys: vi.fn(() => Promise.resolve([])),
  GenerateKey: vi.fn(() => Promise.resolve({ id: 'new', name: 'new', type: 'ed25519', pub_key: '', priv_key: '', created_at: '2024-01-01T00:00:00Z' })),
  ImportKey: vi.fn(() => Promise.resolve({ id: 'imp', name: 'imp', type: 'rsa-4096', pub_key: '', priv_key: '', created_at: '2024-01-01T00:00:00Z' })),
  DeleteKey: vi.fn(() => Promise.resolve()),
  GetPublicKey: vi.fn(() => Promise.resolve('ssh-ed25519 AAAA...')),
}));

const meta: Meta<typeof KeychainView> = {
  title: 'Components/KeychainView',
  component: KeychainView,
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof KeychainView>;

export const Empty: Story = {
  name: 'Empty keychain',
};

export const WithKeys: Story = {
  name: 'With keys',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/Database': {
        ListKeys: () => Promise.resolve(MOCK_KEYS),
        GenerateKey: () => Promise.resolve(MOCK_KEYS[0]),
        ImportKey: () => Promise.resolve(MOCK_KEYS[0]),
        DeleteKey: () => Promise.resolve(),
        GetPublicKey: () => Promise.resolve('ssh-ed25519 AAAA...'),
      },
    },
  },
};
