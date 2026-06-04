import type { Meta, StoryObj } from '@storybook/react';
import { RoleBadge } from './RoleBadge';

const meta: Meta<typeof RoleBadge> = {
  title: 'UI/RoleBadge',
  component: RoleBadge,
  argTypes: {
    role: {
      control: 'select',
      options: ['owner', 'admin', 'member', 'read-only'],
    },
    size: { control: 'inline-radio', options: ['sm', 'md'] },
  },
};

export default meta;
type Story = StoryObj<typeof RoleBadge>;

export const Owner: Story = { args: { role: 'owner' } };
export const Admin: Story = { args: { role: 'admin' } };
export const Member: Story = { args: { role: 'member' } };
export const ReadOnly: Story = { args: { role: 'read-only' } };

export const Medium: Story = { args: { role: 'admin', size: 'md' } };
