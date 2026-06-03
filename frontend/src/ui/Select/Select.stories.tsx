import type { Meta, StoryObj } from '@storybook/react';
import { Select, type SelectOption } from './Select';

const OPTIONS: SelectOption[] = [
  { value: 'ssh', label: 'SSH' },
  { value: 'sftp', label: 'SFTP' },
  { value: 'rdp', label: 'RDP' },
];

const meta: Meta<typeof Select> = {
  title: 'UI/Select',
  component: Select,
  args: {
    label: 'Protocol',
    options: OPTIONS,
  },
  argTypes: {
    label: { control: 'text' },
    error: { control: 'text' },
    hint: { control: 'text' },
    disabled: { control: 'boolean' },
  },
};
export default meta;

type Story = StoryObj<typeof Select>;

export const Default: Story = {
  args: { label: 'Protocol', options: OPTIONS },
};

export const WithError: Story = {
  args: { label: 'Protocol', options: OPTIONS, error: 'Select a protocol' },
};

export const WithHint: Story = {
  args: { label: 'Protocol', options: OPTIONS, hint: 'RDP requires a Windows host.' },
};

export const Disabled: Story = {
  args: { label: 'Protocol', options: OPTIONS, disabled: true },
};
