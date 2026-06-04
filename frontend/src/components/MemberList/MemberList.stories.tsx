import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { MemberList } from './MemberList';
import { ToastProvider } from '../../ui/Toast';

const NOW = Math.floor(Date.now() / 1000);

interface RawMember {
  account_id: string;
  role: string;
  public_key: string;
  joined_at: number;
}

let currentMembers: RawMember[] = [];
let shouldHang = false;

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  GetTeamMembers: () =>
    shouldHang ? new Promise(() => undefined) : Promise.resolve(currentMembers),
  RemoveMember: () => Promise.resolve(),
  UpdateMemberRole: () => Promise.resolve(),
}));

const POPULATED: RawMember[] = [
  { account_id: 'acct-9f3c-owner', role: 'owner', public_key: 'k1', joined_at: NOW - 86400 * 30 },
  { account_id: 'acct-2a71-admin', role: 'admin', public_key: 'k2', joined_at: NOW - 86400 * 12 },
  { account_id: 'acct-8b04-member', role: 'member', public_key: 'k3', joined_at: NOW - 86400 * 3 },
  { account_id: 'acct-c55e-readonly', role: 'read-only', public_key: 'k4', joined_at: NOW },
];

function setup(members: RawMember[], hang = false): Meta<typeof MemberList>['decorators'] {
  return [
    (Story): JSX.Element => {
      currentMembers = members;
      shouldHang = hang;
      return (
        <ToastProvider>
          <div style={{ maxWidth: 720, padding: 'var(--space-16)', background: 'var(--surface-base)' }}>
            <Story />
          </div>
        </ToastProvider>
      );
    },
  ];
}

const meta: Meta<typeof MemberList> = {
  title: 'Components/MemberList',
  component: MemberList,
  args: { teamID: 'team-1' },
};

export default meta;
type Story = StoryObj<typeof MemberList>;

export const ReadOnly: Story = {
  args: { actorRole: 'member' },
  decorators: setup(POPULATED),
};

export const WithControls: Story = {
  args: { actorRole: 'admin' },
  decorators: setup(POPULATED),
};

export const Empty: Story = {
  args: { actorRole: 'owner' },
  decorators: setup([]),
};

export const Loading: Story = {
  args: { actorRole: 'owner' },
  decorators: setup([], true),
};
