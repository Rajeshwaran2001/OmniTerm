import type { Meta, StoryObj } from '@storybook/react';
import { vi } from 'vitest';
import { AuditLogTable } from './AuditLogTable';

const NOW = Math.floor(Date.now() / 1000);

interface RawEvent {
  id: string;
  team_id: string;
  account_id: string;
  action: string;
  resource_id: string;
  occurred_at: number;
}

let currentEvents: RawEvent[] = [];
let shouldHang = false;

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  GetAuditLog: () =>
    shouldHang ? new Promise(() => undefined) : Promise.resolve(currentEvents),
}));

const ACTIONS = ['member.invite', 'member.remove', 'role.update', 'vault.push', 'vault.pull'];

const POPULATED: RawEvent[] = Array.from({ length: 8 }).map((_, i) => ({
  id: `evt-${i}`,
  team_id: 'team-1',
  account_id: `acct-${(1000 + i).toString(16)}`,
  action: ACTIONS[i % ACTIONS.length],
  resource_id: i % 3 === 0 ? '' : `host-${i}`,
  occurred_at: NOW - i * 3600,
}));

function setup(events: RawEvent[], hang = false): Meta<typeof AuditLogTable>['decorators'] {
  return [
    (Story): JSX.Element => {
      currentEvents = events;
      shouldHang = hang;
      return (
        <div style={{ maxWidth: 820, padding: 'var(--space-16)', background: 'var(--surface-base)' }}>
          <Story />
        </div>
      );
    },
  ];
}

const meta: Meta<typeof AuditLogTable> = {
  title: 'Components/AuditLogTable',
  component: AuditLogTable,
  args: { teamID: 'team-1' },
};

export default meta;
type Story = StoryObj<typeof AuditLogTable>;

export const WithEvents: Story = { decorators: setup(POPULATED) };
export const Empty: Story = { decorators: setup([]) };
export const Loading: Story = { decorators: setup([], true) };
