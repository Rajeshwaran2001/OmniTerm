import type { Meta, StoryObj } from '@storybook/react';
import { ToastProvider, useToast, type ToastVariant } from './Toast';
import { Button } from '../Button';

const VARIANTS: ToastVariant[] = ['success', 'error', 'warning', 'info'];

function ToastTriggers(): JSX.Element {
  const { addToast } = useToast();
  return (
    <div style={{ display: 'flex', gap: 'var(--space-12)', flexWrap: 'wrap' }}>
      {VARIANTS.map((variant) => (
        <Button
          key={variant}
          variant="secondary"
          onClick={() => addToast(`This is a ${variant} toast`, variant)}
        >
          {variant}
        </Button>
      ))}
    </div>
  );
}

const meta: Meta<typeof ToastProvider> = {
  title: 'UI/Toast',
};
export default meta;

type Story = StoryObj<typeof ToastProvider>;

export const AllVariants: Story = {
  render: () => (
    <ToastProvider>
      <ToastTriggers />
    </ToastProvider>
  ),
};

export const AutoDismiss: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Toasts auto-dismiss after 4 s, or immediately when the close button is pressed.',
      },
    },
  },
  render: () => (
    <ToastProvider>
      <ToastTriggers />
    </ToastProvider>
  ),
};
