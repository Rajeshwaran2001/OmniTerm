import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import SessionSidebar from './SessionSidebar';

const MOCK_PROFILES = [
  { id: '1', name: 'Production Web', type: 'SSH', host: '10.0.0.1', port: 22, username: 'deploy', folder: 'Root', tags: [], macros: [] },
  { id: '2', name: 'Staging DB', type: 'SSH', host: '10.0.0.2', port: 22, username: 'admin', folder: 'Staging', tags: [], macros: [] },
  { id: '3', name: 'Office RDP', type: 'RDP', host: '192.168.1.10', port: 3389, username: 'user', folder: 'Root', tags: [], macros: [] },
  { id: '4', name: 'Homelab VNC', type: 'VNC', host: '192.168.1.20', port: 5900, username: '', folder: 'Root', tags: [], macros: [] },
];

vi.mock('../../wailsjs/go/main/Database', () => ({
  LoadProfiles: vi.fn(() => Promise.resolve([])),
}));

const meta: Meta<typeof SessionSidebar> = {
  title: 'Components/SessionSidebar',
  component: SessionSidebar,
  parameters: { layout: 'fullscreen' },
  args: {
    onSelectProfile: () => {},
    onEditProfile: () => {},
    onNewProfile: () => {},
    refreshTrigger: 0,
  },
  decorators: [
    (StoryFn) => (
      <div style={{ width: 240, height: '100vh', backgroundColor: 'var(--surface-panel, #1a1a2e)' }}>
        <StoryFn />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SessionSidebar>;

export const Empty: Story = {
  name: 'No saved connections',
};

export const WithProfiles: Story = {
  name: 'With saved connections',
  parameters: {
    moduleMock: {
      '../../wailsjs/go/main/Database': {
        LoadProfiles: () => Promise.resolve(MOCK_PROFILES),
      },
    },
  },
};
