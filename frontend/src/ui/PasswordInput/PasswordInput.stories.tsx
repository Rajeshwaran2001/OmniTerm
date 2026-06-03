import type { Meta, StoryObj } from '@storybook/react';
import { PasswordInput } from './PasswordInput';

const meta: Meta<typeof PasswordInput> = {
  title: 'UI/PasswordInput',
  component: PasswordInput,
  args: {
    label: 'Master Password',
    placeholder: '••••••••',
  },
  argTypes: {
    label: { control: 'text' },
    error: { control: 'text' },
    hint: { control: 'text' },
    disabled: { control: 'boolean' },
  },
};
export default meta;

type Story = StoryObj<typeof PasswordInput>;

export const Default: Story = {
  args: { label: 'Master Password' },
};

export const WithError: Story = {
  args: { label: 'Master Password', error: 'Incorrect password' },
};

export const WithHint: Story = {
  args: { label: 'Master Password', hint: 'At least 12 characters recommended.' },
};

export const Disabled: Story = {
  args: { label: 'Master Password', disabled: true },
};
