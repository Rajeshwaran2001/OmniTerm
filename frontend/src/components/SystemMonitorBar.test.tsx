import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import SystemMonitorBar from './SystemMonitorBar';

vi.mock('../../wailsjs/runtime/runtime', () => ({
  EventsOn: vi.fn(() => vi.fn()),
}));

import { EventsOn } from '../../wailsjs/runtime/runtime';
const mockedEventsOn = EventsOn as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => vi.clearAllMocks());

describe('SystemMonitorBar', () => {
  it('renders the bar without crashing', () => {
    const { container } = render(<SystemMonitorBar connID="test-conn" />);
    expect(container.firstChild).toBeTruthy();
  });

  it('subscribes to the correct telemetry event on mount', () => {
    render(<SystemMonitorBar connID="conn-42" />);
    const eventNames = mockedEventsOn.mock.calls.map((c) => c[0]);
    expect(eventNames).toContain('ssh:telemetry:conn-42');
  });

  it('updates CPU display when a telemetry sample arrives', () => {
    render(<SystemMonitorBar connID="conn-1" />);
    const handler = mockedEventsOn.mock.calls.find((c) => c[0] === 'ssh:telemetry:conn-1')?.[1];
    expect(handler).toBeDefined();

    act(() => {
      handler!(
        JSON.stringify({
          cpu: 72.5,
          mem: { used: 2048, total: 8192 },
          disk: 55,
          uptime: 3600,
        }),
      );
    });

    expect(screen.getByText(/72\.5%/)).toBeTruthy();
  });

  it('calls the unsubscribe function returned by EventsOn on unmount', () => {
    const offSpy = vi.fn();
    mockedEventsOn.mockReturnValueOnce(offSpy);
    const { unmount } = render(<SystemMonitorBar connID="conn-x" />);
    unmount();
    expect(offSpy).toHaveBeenCalledOnce();
  });
});
