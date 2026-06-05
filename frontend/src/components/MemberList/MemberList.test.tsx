import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemberList } from './MemberList';
import { ToastProvider } from '../../ui/Toast';

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  GetTeamMembers: vi.fn(),
  RemoveMember: vi.fn(() => Promise.resolve()),
  UpdateMemberRole: vi.fn(() => Promise.resolve()),
}));

import {
  GetTeamMembers,
  RemoveMember,
} from '../../../wailsjs/go/main/TeamManager';

const mockGet = GetTeamMembers as ReturnType<typeof vi.fn>;
const mockRemove = RemoveMember as ReturnType<typeof vi.fn>;

const NOW = Math.floor(Date.now() / 1000);

const MEMBERS = [
  { account_id: 'acct-owner-1', role: 'owner', public_key: 'k1', joined_at: NOW },
  { account_id: 'acct-member-2', role: 'member', public_key: 'k2', joined_at: NOW },
];

function renderList(actorRole: 'owner' | 'admin' | 'member' | 'read-only'): void {
  render(
    <ToastProvider>
      <MemberList teamID="team-1" actorRole={actorRole} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  mockGet.mockResolvedValue(MEMBERS);
});

describe('MemberList', () => {
  it('renders member rows when the binding returns data', async () => {
    renderList('owner');
    await waitFor(() => expect(screen.getByText('acct-owner-1')).toBeTruthy());
    expect(screen.getByText('acct-member-2')).toBeTruthy();
  });

  it('shows a loading skeleton on mount', () => {
    mockGet.mockReturnValue(new Promise(() => undefined));
    renderList('owner');
    expect(screen.getByLabelText('Loading members')).toBeTruthy();
  });

  it('shows the empty state when there are no members', async () => {
    mockGet.mockResolvedValue([]);
    renderList('owner');
    await waitFor(() => expect(screen.getByText('No members yet.')).toBeTruthy());
  });

  it('hides the Remove button when the actor is a member', async () => {
    renderList('member');
    await waitFor(() => expect(screen.getByText('acct-member-2')).toBeTruthy());
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('calls RemoveMember when Remove is clicked', async () => {
    renderList('owner');
    await waitFor(() => expect(screen.getByText('acct-member-2')).toBeTruthy());
    // owner can manage the member row (rank owner > member).
    fireEvent.click(screen.getAllByText('Remove')[0]);
    // Confirm in the dialog (its confirm button is the last "Remove").
    await waitFor(() => expect(screen.getByText(/from this team/i)).toBeTruthy());
    const removeButtons = screen.getAllByRole('button', { name: /^remove$/i });
    fireEvent.click(removeButtons[removeButtons.length - 1]);
    await waitFor(() =>
      expect(mockRemove).toHaveBeenCalledWith('team-1', 'acct-member-2'),
    );
  });
});
