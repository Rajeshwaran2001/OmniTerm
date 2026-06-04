import type { Meta, StoryObj } from '@storybook/react';
import { SparkLine } from './SparkLine';

const meta: Meta<typeof SparkLine> = {
  title: 'UI/SparkLine',
  component: SparkLine,
  argTypes: {
    color: { control: 'color' },
    width: { control: 'number' },
    height: { control: 'number' },
  },
};
export default meta;

type Story = StoryObj<typeof SparkLine>;

const RAMP = Array.from({ length: 30 }, (_, i) => (i / 29) * 100);
const FLAT = Array.from({ length: 30 }, () => 0);

export const Flat: Story = {
  args: { data: FLAT },
};

export const Spike: Story = {
  args: { data: RAMP, color: 'var(--warning)' },
};
