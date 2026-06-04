import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import TerminalTab from './TerminalTab';

// Mock Wails runtime events (ssh:output, ssh:disconnect, telemetry).
vi.mock('../../wailsjs/runtime/runtime', () => ({
  EventsOn: vi.fn(() => vi.fn()),
}));

vi.mock('../../wailsjs/go/main/SshManager', () => ({
  WriteInput: vi.fn(() => Promise.resolve()),
  ResizePty: vi.fn(() => Promise.resolve()),
  GetActiveSessions: vi.fn(() => Promise.resolve([])),
  SetAlertThresholds: vi.fn(() => Promise.resolve()),
}));

const meta: Meta<typeof TerminalTab> = {
  title: 'Components/TerminalTab',
  component: TerminalTab,
  parameters: { layout: 'fullscreen' },
  args: {
    connID: 'story-conn',
    isActive: true,
    fontSize: 14,
    isBroadcasting: false,
    allConnectedIDs: [],
    onFontSizeChange: () => {},
    onBroadcastToggle: () => {},
    onThemeImport: () => {},
    onThemeError: () => {},
    onDisconnect: () => {},
  },
};

export default meta;
type Story = StoryObj<typeof TerminalTab>;

export const Default: Story = {
  name: 'Active terminal tab',
};

export const Broadcasting: Story = {
  name: 'Broadcast mode enabled',
  args: { isBroadcasting: true },
};
