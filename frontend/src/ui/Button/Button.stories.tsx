import type { Meta, StoryObj } from '@storybook/react';
import { Plus, Trash2, ArrowRight } from 'lucide-react';
import { Button } from './Button';

const meta: Meta<typeof Button> = {
  title: 'UI/Button',
  component: Button,
  args: {
    children: 'Connect',
    variant: 'primary',
    size: 'md',
  },
  argTypes: {
    variant: { control: 'select', options: ['primary', 'secondary', 'ghost', 'danger'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    isLoading: { control: 'boolean' },
    disabled: { control: 'boolean' },
  },
};
export default meta;

type Story = StoryObj<typeof Button>;

export const Primary: Story = { args: { variant: 'primary' } };
export const Secondary: Story = { args: { variant: 'secondary', children: 'Cancel' } };
export const Ghost: Story = { args: { variant: 'ghost', children: 'Dismiss' } };
export const Danger: Story = { args: { variant: 'danger', children: 'Delete host' } };

export const WithIcons: Story = {
  args: { leftIcon: <Plus size={16} />, rightIcon: <ArrowRight size={16} />, children: 'Add host' },
};

export const Loading: Story = { args: { isLoading: true, children: 'Connecting' } };
export const Disabled: Story = { args: { disabled: true, children: 'Unavailable' } };

export const IconOnly: Story = {
  args: { iconOnly: true, 'aria-label': 'Delete', variant: 'danger', children: <Trash2 size={16} /> },
};

const VARIANTS: Array<'primary' | 'secondary' | 'ghost' | 'danger'> = [
  'primary',
  'secondary',
  'ghost',
  'danger',
];
const SIZES: Array<'sm' | 'md' | 'lg'> = ['sm', 'md', 'lg'];

export const AllStates: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--space-16)' }}>
      {VARIANTS.map((variant) => (
        <div key={variant} style={{ display: 'flex', gap: 'var(--space-12)', alignItems: 'center' }}>
          {SIZES.map((size) => (
            <Button key={size} variant={variant} size={size}>
              {variant}
            </Button>
          ))}
          <Button variant={variant}>Hover/Focus</Button>
          <Button variant={variant} isLoading>
            Loading
          </Button>
          <Button variant={variant} disabled>
            Disabled
          </Button>
        </div>
      ))}
    </div>
  ),
};
