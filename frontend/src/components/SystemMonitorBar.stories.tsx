import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import SystemMonitorBar from './SystemMonitorBar';

vi.mock('../../wailsjs/runtime/runtime', () => ({
  EventsOn: vi.fn(() => vi.fn()),
}));

const meta: Meta<typeof SystemMonitorBar> = {
  title: 'Components/SystemMonitorBar',
  component: SystemMonitorBar,
  parameters: { layout: 'fullscreen' },
};

export default meta;
type Story = StoryObj<typeof SystemMonitorBar>;

export const Default: Story = {
  args: { connID: 'story-conn' },
  name: 'Default (no data)',
};
