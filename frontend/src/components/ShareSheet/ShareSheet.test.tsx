import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ShareSheet } from './ShareSheet';
import { ToastProvider } from '../../ui/Toast';

vi.mock('../../../wailsjs/go/main/TeamManager', () => ({
  InviteMember: vi.fn(() => Promise.resolve()),
}));

import { InviteMember } from '../../../wailsjs/go/main/TeamManager';

const mockInvite = InviteMember as ReturnType<typeof vi.fn>;

function renderSheet(props: Partial<React.ComponentProps<typeof ShareSheet>> = {}): {
  onClose: ReturnType<typeof vi.fn>;
  onInvited: ReturnType<typeof vi.fn>;
} {
  const onClose = vi.fn();
  const onInvited = vi.fn();
  render(
    <ToastProvider>
      <ShareSheet
        teamID="team-1"
        actorRole="owner"
        isOpen
        onClose={onClose}
        onInvited={onInvited}
        {...props}
      />
    </ToastProvider>,
  );
  return { onClose, onInvited };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockInvite.mockResolvedValue(undefined);
});

describe('ShareSheet', () => {
  it('renders the form when isOpen is true', () => {
    renderSheet();
    expect(screen.getByText('Invite a member')).toBeTruthy();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });

  it('does not render content when isOpen is false', () => {
    renderSheet({ isOpen: false });
    expect(screen.queryByText('Invite a member')).toBeNull();
  });

  it('calls InviteMember with the entered email and role', async () => {
    renderSheet();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.click(screen.getByText('Send invite'));
    await waitFor(() =>
      expect(mockInvite).toHaveBeenCalledWith('team-1', 'new@example.com', 'member'),
    );
  });

  it('shows the friendly unknown-user message on a "user not found" error', async () => {
    mockInvite.mockRejectedValue(new Error('user not found'));
    renderSheet();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'ghost@example.com' },
    });
    fireEvent.click(screen.getByText('Send invite'));
    await waitFor(() =>
      expect(
        screen.getByText("This user hasn't connected to this server yet."),
      ).toBeTruthy(),
    );
  });

  it('calls onInvited and onClose on a successful invite', async () => {
    const { onClose, onInvited } = renderSheet();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'ok@example.com' },
    });
    fireEvent.click(screen.getByText('Send invite'));
    await waitFor(() => expect(onInvited).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
