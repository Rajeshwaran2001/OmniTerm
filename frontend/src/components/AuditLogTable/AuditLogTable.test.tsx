import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { AuditLogTable } from './AuditLogTable';

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  GetAuditLog: vi.fn(),
}));

import { GetAuditLog } from '../../../wailsjs/go/main/TeamManager';

const mockGet = GetAuditLog as ReturnType<typeof vi.fn>;

const NOW = Math.floor(Date.now() / 1000);

function makeEvents(count: number): Array<{
  id: string;
  team_id: string;
  account_id: string;
  action: string;
  resource_id: string;
  occurred_at: number;
}> {
  return Array.from({ length: count }).map((_, i) => ({
    id: `evt-${i}`,
    team_id: 'team-1',
    account_id: `acct-${i}`,
    action: 'member.invite',
    resource_id: `res-${i}`,
    occurred_at: NOW - i,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockResolvedValue(makeEvents(3));
});

describe('AuditLogTable', () => {
  it('renders rows from binding data', async () => {
    render(<AuditLogTable teamID="team-1" />);
    await waitFor(() => expect(screen.getByText('acct-0')).toBeTruthy());
    expect(screen.getAllByText('member.invite')).toHaveLength(3);
  });

  it('shows the empty state when there are no events', async () => {
    mockGet.mockResolvedValue([]);
    render(<AuditLogTable teamID="team-1" />);
    await waitFor(() => expect(screen.getByText('No audit events yet.')).toBeTruthy());
  });

  it('calls the binding with an incremented limit on Load more', async () => {
    // Return a full page so the Load more affordance appears.
    mockGet.mockResolvedValue(makeEvents(50));
    render(<AuditLogTable teamID="team-1" />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('team-1', 50));
    fireEvent.click(screen.getByText('Load more'));
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith('team-1', 100));
  });

  it('creates a download link with the expected filename on Export CSV', async () => {
    const clickSpy = vi.fn();
    const created: HTMLAnchorElement[] = [];
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = realCreate(tag) as HTMLAnchorElement;
      if (tag === 'a') {
        el.click = clickSpy;
        created.push(el);
      }
      return el;
    });

    render(<AuditLogTable teamID="team-1" />);
    await waitFor(() => expect(screen.getByText('acct-0')).toBeTruthy());
    fireEvent.click(screen.getByText('Export CSV'));

    expect(clickSpy).toHaveBeenCalledTimes(1);
    const link = created[0];
    expect(link.download).toMatch(/^audit-team-1-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(link.href.startsWith('data:text/csv')).toBe(true);
  });
});
