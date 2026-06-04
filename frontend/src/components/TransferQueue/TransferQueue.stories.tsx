import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { TransferQueue } from './TransferQueue';

/**
 * Storybook runs without the Wails bridge, so we install a minimal in-memory
 * event bus on window.runtime. The generated runtime delegates EventsOn to it,
 * letting stories drive the queue with synthetic transfer events.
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

const CONN = 'c1';

const meta: Meta<typeof TransferQueue> = {
  title: 'Components/TransferQueue',
  component: TransferQueue,
};
export default meta;

type Story = StoryObj<typeof TransferQueue>;

export const Empty: Story = {
  render: () => {
    installRuntime();
    return <TransferQueue connID={CONN} />;
  },
};

export const Active: Story = {
  render: () => {
    const registry = installRuntime();
    function Driver(): JSX.Element {
      useEffect(() => {
        emit(registry, 'sftp:transfer:start', {
          id: 't1',
          connID: CONN,
          direction: 'upload',
          name: 'build-artifacts.tar.gz',
          total: 1000,
        });
        emit(registry, 'sftp:transfer:start', {
          id: 't2',
          connID: CONN,
          direction: 'download',
          name: 'access.log',
          total: 1000,
        });
        let written = 0;
        const id = window.setInterval(() => {
          written = Math.min(1000, written + 80);
          emit(registry, 'sftp:transfer:progress', { id: 't1', written, total: 1000 });
          emit(registry, 'sftp:transfer:progress', {
            id: 't2',
            written: Math.round(written * 0.6),
            total: 1000,
          });
        }, 400);
        return () => window.clearInterval(id);
      }, []);
      return <TransferQueue connID={CONN} />;
    }
    return <Driver />;
  },
};

export const Mixed: Story = {
  render: () => {
    const registry = installRuntime();
    function Driver(): JSX.Element {
      useEffect(() => {
        emit(registry, 'sftp:transfer:start', {
          id: 't1',
          connID: CONN,
          direction: 'upload',
          name: 'in-progress.iso',
          total: 1000,
        });
        emit(registry, 'sftp:transfer:progress', { id: 't1', written: 430, total: 1000 });
        emit(registry, 'sftp:transfer:start', {
          id: 't2',
          connID: CONN,
          direction: 'download',
          name: 'completed.zip',
          total: 1000,
        });
        emit(registry, 'sftp:transfer:done', { id: 't2', connID: CONN });
        // Error state is client-only; synthesize it via a start then leave it failed.
        emit(registry, 'sftp:transfer:start', {
          id: 't3',
          connID: CONN,
          direction: 'upload',
          name: 'failed-upload.bin',
          total: 1000,
        });
      }, []);
      return <TransferQueue connID={CONN} />;
    }
    return <Driver />;
  },
};

export const AllDone: Story = {
  render: () => {
    const registry = installRuntime();
    function Driver(): JSX.Element {
      useEffect(() => {
        ['t1', 't2', 't3'].forEach((id, i) => {
          emit(registry, 'sftp:transfer:start', {
            id,
            connID: CONN,
            direction: i % 2 === 0 ? 'upload' : 'download',
            name: `file-${i + 1}.dat`,
            total: 1000,
          });
          emit(registry, 'sftp:transfer:done', { id, connID: CONN });
        });
      }, []);
      return <TransferQueue connID={CONN} />;
    }
    return <Driver />;
  },
};
