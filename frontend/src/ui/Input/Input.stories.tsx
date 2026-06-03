import type { Meta, StoryObj } from '@storybook/react';
import { Input } from './Input';

const meta: Meta<typeof Input> = {
  title: 'UI/Input',
  component: Input,
  args: {
    label: 'Hostname',
    placeholder: 'example.local',
  },
  argTypes: {
    label: { control: 'text' },
    error: { control: 'text' },
    hint: { control: 'text' },
    disabled: { control: 'boolean' },
    required: { control: 'boolean' },
  },
};
export default meta;

type Story = StoryObj<typeof Input>;

export const Default: Story = {
  args: { label: 'Hostname', placeholder: 'example.local' },
};

export const WithError: Story = {
  args: { label: 'Hostname', placeholder: 'example.local', error: 'Hostname is required' },
};

export const WithHint: Story = {
  args: { label: 'Hostname', placeholder: 'example.local', hint: 'Use the LAN address or FQDN.' },
};

export const Disabled: Story = {
  args: { label: 'Hostname', placeholder: 'example.local', disabled: true },
};

export const Required: Story = {
  args: { label: 'Hostname', placeholder: 'example.local', required: true },
};

export const AllStates: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--space-16)', maxWidth: 360 }}>
      <Input label="Default" placeholder="example.local" />
      <Input label="Error" placeholder="example.local" error="Hostname is required" />
      <Input label="Hint" placeholder="example.local" hint="Use the LAN address or FQDN." />
      <Input label="Disabled" placeholder="example.local" disabled />
    </div>
  ),
};
