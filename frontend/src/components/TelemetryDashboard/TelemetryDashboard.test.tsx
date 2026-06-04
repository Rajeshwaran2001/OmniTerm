import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { TelemetryDashboard, type TelemetrySession } from './TelemetryDashboard';

vi.mock('../../../wailsjs/runtime/runtime', () => ({
  // EventsOn returns an unsubscribe () => void in the real runtime.
  EventsOn: vi.fn(() => vi.fn()),
}));

import { EventsOn } from '../../../wailsjs/runtime/runtime';

type Handler = (...data: unknown[]) => void;

const mockedEventsOn = EventsOn as unknown as ReturnType<typeof vi.fn>;

/** Resolve the registered callback for a given event name. */
function handlerFor(eventName: string): Handler {
  const call = mockedEventsOn.mock.calls.find((c) => c[0] === eventName);
  if (!call) throw new Error(`no handler registered for ${eventName}`);
  return call[1] as Handler;
}

function sample(cpu: number, memPct: number, disk: number | string): string {
  return JSON.stringify({
    cpu,
    mem: { used: Math.round((memPct / 100) * 1000), total: 1000 },
    disk,
    uptime: 1,
  });
}

const SESSIONS: TelemetrySession[] = [
  { connID: 'c1', hostname: 'web-01' },
  { connID: 'c2', hostname: 'db-02' },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TelemetryDashboard', () => {
  it('renders one row per session', () => {
    render(<TelemetryDashboard sessions={SESSIONS} />);
    expect(screen.getByText('web-01')).toBeTruthy();
    expect(screen.getByText('db-02')).toBeTruthy();
  });

  it('renders an empty state when there are no sessions', () => {
    render(<TelemetryDashboard sessions={[]} />);
    expect(screen.getByText(/no active sessions/i)).toBeTruthy();
  });

  it('subscribes to the correct per-session telemetry event names', () => {
    render(<TelemetryDashboard sessions={SESSIONS} />);
    const names = mockedEventsOn.mock.calls.map((c) => c[0]);
    expect(names).toContain('ssh:telemetry:c1');
    expect(names).toContain('ssh:telemetry:c2');
    expect(names).toContain('telemetry:alert');
  });

  it('updates the ring buffer and renders sparkline paths on a telemetry sample', () => {
    const { container } = render(<TelemetryDashboard sessions={[SESSIONS[0]]} />);
    // Two samples needed before a path renders (>= 2 points).
    act(() => {
      handlerFor('ssh:telemetry:c1')(sample(10, 20, '30'));
      handlerFor('ssh:telemetry:c1')(sample(40, 50, '60'));
    });
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
  });

  it('shows the alert badge when a cpu alert arrives', () => {
    render(<TelemetryDashboard sessions={[SESSIONS[0]]} />);
    act(() => {
      handlerFor('telemetry:alert')({
        connectionID: 'c1',
        hostname: 'web-01',
        metric: 'cpu',
        value: 87,
        threshold: 80,
      });
    });
    expect(screen.getByRole('alert').textContent).toContain('CPU');
    expect(screen.getByRole('alert').textContent).toContain('87');
  });

  it('clears the alert badge when the next sample drops below threshold', () => {
    render(<TelemetryDashboard sessions={[SESSIONS[0]]} />);
    act(() => {
      handlerFor('telemetry:alert')({
        connectionID: 'c1',
        hostname: 'web-01',
        metric: 'cpu',
        value: 87,
        threshold: 80,
      });
    });
    expect(screen.queryByRole('alert')).toBeTruthy();

    act(() => {
      handlerFor('ssh:telemetry:c1')(sample(50, 20, '30'));
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
