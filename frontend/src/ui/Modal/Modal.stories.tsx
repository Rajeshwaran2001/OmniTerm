import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { Modal } from './Modal';
import type { ModalSize } from './Modal';
import { Button } from '../Button';

const meta: Meta<typeof Modal> = {
  title: 'UI/Modal',
  component: Modal,
};
export default meta;

type Story = StoryObj<typeof Modal>;

function ModalDemo({ size }: { size: ModalSize }): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open modal</Button>
      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Trust this host?"
        description="OmniTerm has not seen this server before."
        size={size}
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setIsOpen(false)}>
              Trust once
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          The server fingerprint is shown below. Verify it matches what you expect before
          continuing.
        </p>
        <p style={{ fontFamily: 'var(--font-mono)', marginTop: 'var(--space-12)' }}>
          SHA256:7Hd9k2Qn0pXc4mZ8vR1tLwE6yU3jB5aF
        </p>
      </Modal>
    </>
  );
}

export const Default: Story = { render: () => <ModalDemo size="md" /> };
export const Small: Story = { render: () => <ModalDemo size="sm" /> };
export const Medium: Story = { render: () => <ModalDemo size="md" /> };
export const Large: Story = { render: () => <ModalDemo size="lg" /> };
