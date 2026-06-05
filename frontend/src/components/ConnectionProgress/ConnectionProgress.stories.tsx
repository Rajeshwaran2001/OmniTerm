import type { Meta, StoryObj } from '@storybook/react';
import { ConnectionProgress } from './ConnectionProgress';

const meta: Meta<typeof ConnectionProgress> = {
  title: 'Components/ConnectionProgress',
  component: ConnectionProgress,
  parameters: { layout: 'fullscreen' },
  args: {
    title: 'admin@clementine.whatbox.ca',
    host: 'clementine.whatbox.ca',
    port: 22,
    user: 'admin',
  },
};
export default meta;

type Story = StoryObj<typeof ConnectionProgress>;

export const Default: Story = {};

export const NonStandardPort: Story = {
  args: { title: 'root@10.0.0.5', host: '10.0.0.5', port: 2222, user: 'root' },
};
