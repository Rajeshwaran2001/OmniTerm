import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { SyncStatusIndicator } from './SyncStatusIndicator';

interface RawStatus {
  connected: boolean;
  email: string;
  server_url: string;
  last_sync_at: number;
}

// Mutable status the mock returns; each story sets it via a decorator before mount.
let currentStatus: RawStatus = {
  connected: true,
  email: 'ops@omniterm.dev',
  server_url: 'https://sync.omniterm.dev',
  last_sync_at: Math.floor(Date.now() / 1000) - 3600,
};

vi.mock('../../../wailsjs/go/main/SyncManager', () => ({
  SyncStatus: () => Promise.resolve(currentStatus),
  Push: () => Promise.resolve(),
  Pull: () => Promise.resolve(),
}));

function withStatus(status: RawStatus): Meta<typeof SyncStatusIndicator>['decorators'] {
  return [
    (Story): JSX.Element => {
      currentStatus = status;
      return (
        <div
          style={{
            display: 'flex',
            background: 'var(--surface-panel)',
            padding: 'var(--space-12)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <Story />
        </div>
      );
    },
  ];
}

const meta: Meta<typeof SyncStatusIndicator> = {
  title: 'Components/SyncStatusIndicator',
  component: SyncStatusIndicator,
};

export default meta;
type Story = StoryObj<typeof SyncStatusIndicator>;

export const Connected: Story = {
  decorators: withStatus({
    connected: true,
    email: 'ops@omniterm.dev',
    server_url: 'https://sync.omniterm.dev',
    last_sync_at: Math.floor(Date.now() / 1000) - 3600,
  }),
};

export const NeverSynced: Story = {
  decorators: withStatus({
    connected: true,
    email: 'ops@omniterm.dev',
    server_url: 'https://sync.omniterm.dev',
    last_sync_at: 0,
  }),
};

export const Disconnected: Story = {
  decorators: withStatus({
    connected: false,
    email: '',
    server_url: '',
    last_sync_at: 0,
  }),
};
