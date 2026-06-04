import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import SettingsModal from './SettingsModal';

vi.mock('../../wailsjs/go/main/Vault', () => ({
  KeychainAvailable: vi.fn(() => Promise.resolve(false)),
  KeychainClear: vi.fn(() => Promise.resolve()),
}));

vi.mock('../lib/accent', () => ({
  applyAccent: vi.fn(),
  DEFAULT_ACCENT: '#19b6b9',
}));

const meta: Meta<typeof SettingsModal> = {
  title: 'Components/SettingsModal',
  component: SettingsModal,
  parameters: { layout: 'centered' },
  args: {
    onClose: () => {},
    theme: 'dark',
  },
};

export default meta;
type Story = StoryObj<typeof SettingsModal>;

export const Open: Story = {
  name: 'Open (dark theme)',
  args: { theme: 'dark' },
};

export const LightTheme: Story = {
  name: 'Open (light theme)',
  args: { theme: 'light' },
};
