import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { ToastProvider } from '../ui/Toast';
import { TunnelsPanel } from './TunnelsPanel';

vi.mock('../../wailsjs/go/main/TunnelManager', () => ({
  ListTunnels: vi.fn().mockResolvedValue([]),
  StartLocalTunnel: vi.fn().mockResolvedValue('tunnel-123'),
  StartSOCKSTunnel: vi.fn().mockResolvedValue('tunnel-456'),
  StopTunnel: vi.fn().mockResolvedValue(undefined),
}));

import * as TunnelBindings from '../../wailsjs/go/main/TunnelManager';

const CONN_ID = 'ssh-conn-1';

const MOCK_TUNNELS = [
  { id: 'tun-1', conn_id: CONN_ID, type: 'local', local_port: 5432, remote_host: 'db.internal', remote_port: 5432 },
  { id: 'tun-2', conn_id: CONN_ID, type: 'socks5', local_port: 1080 },
];

function renderWithToast(connID: string = CONN_ID): ReturnType<typeof render> {
  return render(
    <ToastProvider>
      <TunnelsPanel connID={connID} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (TunnelBindings.ListTunnels as ReturnType<typeof vi.fn>).mockResolvedValue([]);
});

describe('TunnelsPanel', () => {
  it('shows active tunnels when ListTunnels returns data for this connection', async () => {
    (TunnelBindings.ListTunnels as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_TUNNELS);
    renderWithToast();
    await waitFor(() => expect(screen.getByText(/5432/)).toBeTruthy());
    expect(screen.getByText(/SOCKS5/i)).toBeTruthy();
  });

  it('shows empty state when no tunnels exist', async () => {
    (TunnelBindings.ListTunnels as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    renderWithToast();
    await waitFor(() =>
      expect(screen.getByText(/No active tunnels/i)).toBeTruthy(),
    );
  });

  it('calls StopTunnel with the correct tunnel ID when stop button is clicked', async () => {
    (TunnelBindings.ListTunnels as ReturnType<typeof vi.fn>).mockResolvedValue(MOCK_TUNNELS);
    renderWithToast();
    await waitFor(() => expect(screen.getByText(/5432/)).toBeTruthy());

    const stopButtons = screen.getAllByRole('button', { name: /stop tunnel/i });
    fireEvent.click(stopButtons[0]);

    await waitFor(() =>
      expect(TunnelBindings.StopTunnel as ReturnType<typeof vi.fn>).toHaveBeenCalledWith('tun-1'),
    );
  });
});
