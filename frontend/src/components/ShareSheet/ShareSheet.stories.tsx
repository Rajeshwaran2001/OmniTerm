import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { useState } from 'react';
import { ShareSheet } from './ShareSheet';
import { ToastProvider } from '../../ui/Toast';

type InviteBehavior = 'success' | 'loading' | 'unknown-user' | 'already-member';

let behavior: InviteBehavior = 'success';

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  InviteMember: (): Promise<void> => {
    switch (behavior) {
      case 'loading':
        return new Promise(() => undefined);
      case 'unknown-user':
        return Promise.reject(new Error('user not found'));
      case 'already-member':
        return Promise.reject(new Error('already a member'));
      default:
        return Promise.resolve();
    }
  },
}));

function Harness(): JSX.Element {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <ToastProvider>
      <div style={{ minHeight: 420, background: 'var(--surface-base)', padding: 'var(--space-24)' }}>
        <button type="button" onClick={() => setIsOpen(true)}>
          Open invite
        </button>
        <ShareSheet teamID="team-1" actorRole="owner" isOpen={isOpen} onClose={() => setIsOpen(false)} />
      </div>
    </ToastProvider>
  );
}

function setBehavior(next: InviteBehavior): Meta<typeof ShareSheet>['decorators'] {
  return [
    (Story): JSX.Element => {
      behavior = next;
      return <Story />;
    },
  ];
}

const meta: Meta<typeof ShareSheet> = {
  title: 'Components/ShareSheet',
  component: ShareSheet,
  render: () => <Harness />,
};

export default meta;
type Story = StoryObj<typeof ShareSheet>;

export const Open: Story = { decorators: setBehavior('success') };
export const Loading: Story = { decorators: setBehavior('loading') };
export const ErrorUnknownUser: Story = { decorators: setBehavior('unknown-user') };
export const ErrorAlreadyMember: Story = { decorators: setBehavior('already-member') };
