import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { TelemetryDashboard, type TelemetrySession } from './TelemetryDashboard';

/**
 * Storybook runs without the Wails bridge, so we install a minimal in-memory
 * event bus on window.runtime. The generated runtime delegates EventsOn/Off/Emit
 * to it, letting stories drive the dashboard with synthetic telemetry.
 */
type Listener = (...data: unknown[]) => void;

interface RuntimeShim {
  EventsOnMultiple: (eventName: string, callback: Listener) => () => void;
  EventsOff: (eventName: string, ...rest: string[]) => void;
  EventsEmit: (eventName: string, ...data: unknown[]) => void;
}

function installRuntime(): Map<string, Set<Listener>> {
  const registry = new Map<string, Set<Listener>>();
  const shim: RuntimeShim = {
    EventsOnMultiple(eventName, callback) {
      const set = registry.get(eventName) ?? new Set<Listener>();
      set.add(callback);
      registry.set(eventName, set);
      return () => set.delete(callback);
    },
    EventsOff(eventName, ...rest) {
      [eventName, ...rest].forEach((name) => registry.delete(name));
    },
    EventsEmit(eventName, ...data) {
      registry.get(eventName)?.forEach((cb) => cb(...data));
    },
  };
  (window as unknown as { runtime: RuntimeShim }).runtime = shim;
  return registry;
}

function emit(registry: Map<string, Set<Listener>>, eventName: string, ...data: unknown[]): void {
  registry.get(eventName)?.forEach((cb) => cb(...data));
}

const TWO_HOSTS: TelemetrySession[] = [
  { connID: 'c1', hostname: 'web-01.prod' },
  { connID: 'c2', hostname: 'db-02.prod' },
];

function sampleFor(cpu: number, memPct: number, disk: number): string {
  return JSON.stringify({
    cpu,
    mem: { used: Math.round((memPct / 100) * 16000), total: 16000 },
    disk,
    uptime: 123456,
  });
}

const meta: Meta<typeof TelemetryDashboard> = {
  title: 'Components/TelemetryDashboard',
  component: TelemetryDashboard,
};
export default meta;

type Story = StoryObj<typeof TelemetryDashboard>;

export const Empty: Story = {
  args: { sessions: [] },
};

export const TwoHosts: Story = {
  render: (args) => {
    const registry = installRuntime();
    function Driver(): JSX.Element {
      useEffect(() => {
        let tick = 0;
        const id = window.setInterval(() => {
          tick += 1;
          const wave = (offset: number): number =>
            50 + 40 * Math.sin((tick + offset) / 4);
          emit(registry, 'ssh:telemetry:c1', sampleFor(wave(0), wave(3), wave(6)));
          emit(registry, 'ssh:telemetry:c2', sampleFor(wave(2), wave(5), wave(1)));
        }, 300);
        return () => window.clearInterval(id);
      }, []);
      return <TelemetryDashboard {...args} />;
    }
    return <Driver />;
  },
  args: { sessions: TWO_HOSTS },
};

export const WithAlert: Story = {
  render: (args) => {
    const registry = installRuntime();
    function Driver(): JSX.Element {
      useEffect(() => {
        const id = window.setInterval(() => {
          emit(registry, 'ssh:telemetry:c1', sampleFor(91, 60, 30));
          emit(registry, 'ssh:telemetry:c2', sampleFor(20, 40, 25));
        }, 300);
        const alertTimer = window.setTimeout(() => {
          emit(registry, 'telemetry:alert', {
            connectionID: 'c1',
            hostname: 'web-01.prod',
            metric: 'cpu',
            value: 91,
            threshold: 85,
          });
        }, 400);
        return () => {
          window.clearInterval(id);
          window.clearTimeout(alertTimer);
        };
      }, []);
      return <TelemetryDashboard {...args} />;
    }
    return <Driver />;
  },
  args: { sessions: TWO_HOSTS },
};
