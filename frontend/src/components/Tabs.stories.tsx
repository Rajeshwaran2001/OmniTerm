import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import Tabs from './Tabs';

// Mock Wails runtime events used by TerminalTab and SystemMonitorBar.
vi.mock('../../wailsjs/runtime/runtime', () => ({
  EventsOn: vi.fn(() => vi.fn()),
}));

// Mock all Wails bindings that Tabs and its children import.
vi.mock('../../wailsjs/go/main/SshManager', () => ({
  ConnectWithAuth: vi.fn(() => Promise.resolve('conn-123')),
  Disconnect: vi.fn(() => Promise.resolve()),
  AddKnownHost: vi.fn(() => Promise.resolve()),
  ListDirectory: vi.fn(() => Promise.resolve([])),
  UploadFileDialog: vi.fn(() => Promise.resolve()),
  DownloadFileDialog: vi.fn(() => Promise.resolve()),
  DeleteRemoteFile: vi.fn(() => Promise.resolve()),
  RenameRemoteFile: vi.fn(() => Promise.resolve()),
  MakeRemoteDirectory: vi.fn(() => Promise.resolve()),
  WriteInput: vi.fn(() => Promise.resolve()),
  ResizePty: vi.fn(() => Promise.resolve()),
  GetActiveSessions: vi.fn(() => Promise.resolve([])),
  SetAlertThresholds: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../wailsjs/go/main/RdpManager', () => ({
  LaunchFull: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../wailsjs/go/main/VncManager', () => ({
  Launch: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../wailsjs/go/main/TunnelManager', () => ({
  ListTunnels: vi.fn(() => Promise.resolve([])),
  StartLocalTunnel: vi.fn(() => Promise.resolve('t-new')),
  StartSOCKSTunnel: vi.fn(() => Promise.resolve('t-new')),
  StopTunnel: vi.fn(() => Promise.resolve()),
}));

// Mock TransferQueue to avoid its EventsOn dependency.
vi.mock('./TransferQueue', () => ({
  TransferQueue: () => null,
}));

const meta: Meta<typeof Tabs> = {
  title: 'Components/Tabs',
  component: Tabs,
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof Tabs>;

/** Default: shows the Quick Connect form (no active sessions). */
export const Default: Story = {
  name: 'Quick Connect (no session)',
  args: {},
};
