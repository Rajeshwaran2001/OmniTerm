import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { TunnelsPanel } from './TunnelsPanel';

const CONN_ID = 'story-conn-1';

const MOCK_TUNNELS = [
  { id: 'tun-1', conn_id: CONN_ID, type: 'local', local_port: 5432, remote_host: 'db.internal', remote_port: 5432 },
  { id: 'tun-2', conn_id: CONN_ID, type: 'socks5', local_port: 1080 },
];

vi.mock('../../wailsjs/go/main/TunnelManager', () => ({
  ListTunnels: vi.fn(() => Promise.resolve([])),
  StartLocalTunnel: vi.fn(() => Promise.resolve('tunnel-new')),
  StartSOCKSTunnel: vi.fn(() => Promise.resolve('tunnel-new')),
  StopTunnel: vi.fn(() => Promise.resolve()),
}));

const meta: Meta<typeof TunnelsPanel> = {
  title: 'Components/TunnelsPanel',
  component: TunnelsPanel,
  parameters: { layout: 'fullscreen' },
  args: { connID: CONN_ID },
};

export default meta;
type Story = StoryObj<typeof TunnelsPanel>;

export const Empty: Story = {
  name: 'No active tunnels',
};

export const WithTunnels: Story = {
  name: 'With active tunnels',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/TunnelManager': {
        ListTunnels: () => Promise.resolve(MOCK_TUNNELS),
        StartLocalTunnel: () => Promise.resolve('tunnel-new'),
        StartSOCKSTunnel: () => Promise.resolve('tunnel-new'),
        StopTunnel: () => Promise.resolve(),
      },
    },
  },
};
