import { useEffect, useRef, useState, useCallback } from 'react';
import { AlertTriangle } from 'lucide-react';
import { EventsOn } from '../../../wailsjs/runtime/runtime';
import { SparkLine } from '../../ui/SparkLine';
import styles from './TelemetryDashboard.module.css';

export interface TelemetrySession {
  connID: string;
  hostname: string;
}

interface TelemetryDashboardProps {
  sessions: TelemetrySession[];
}

interface AlertState {
  metric: string;
  value: number;
  threshold: number;
}

interface HostState {
  cpu: number[];
  mem: number[];
  disk: number[];
  lastSample: number;
  alert: AlertState | null;
}

interface AlertPayload {
  connectionID: string;
  hostname: string;
  metric: 'cpu' | 'mem' | 'disk';
  value: number;
  threshold: number;
}

const RING_SIZE = 60;
const STALE_MS = 6000;
const STALE_POLL_MS = 1000;
const DANGER_FACTOR = 1.25;
const PERCENT_MAX = 100;
const SPARK_W = 96;
const SPARK_H = 28;

function emptyHostState(): HostState {
  return { cpu: [], mem: [], disk: [], lastSample: 0, alert: null };
}

function pushSample(buffer: number[], value: number): number[] {
  return [...buffer, value].slice(-RING_SIZE);
}

function metricLabel(metric: string): string {
  if (metric === 'cpu') return 'CPU';
  if (metric === 'mem') return 'MEM';
  return 'DISK';
}

export function TelemetryDashboard({ sessions }: TelemetryDashboardProps): JSX.Element {
  const [hosts, setHosts] = useState<Record<string, HostState>>({});
  // Mirror of sessions for the (single) alert handler to resolve connID → session.
  const sessionsRef = useRef<TelemetrySession[]>(sessions);
  sessionsRef.current = sessions;

  const handleSample = useCallback((connID: string, raw: string): void => {
    let cpuVal = 0;
    let memPct = 0;
    let diskVal = 0;
    try {
      const stats = JSON.parse(raw) as {
        cpu?: number;
        mem?: { used?: number; total?: number };
        disk?: number | string;
      };
      cpuVal = Number(stats.cpu) || 0;
      const used = stats.mem?.used ?? 0;
      const total = stats.mem?.total ?? 0;
      memPct = total > 0 ? (used / total) * PERCENT_MAX : 0;
      diskVal = parseFloat(String(stats.disk ?? 0)) || 0;
    } catch {
      return;
    }

    setHosts((prev) => {
      const current = prev[connID] ?? emptyHostState();
      let alert = current.alert;
      if (alert) {
        const latest =
          alert.metric === 'cpu' ? cpuVal : alert.metric === 'mem' ? memPct : diskVal;
        if (latest <= alert.threshold) alert = null;
      }
      return {
        ...prev,
        [connID]: {
          cpu: pushSample(current.cpu, cpuVal),
          mem: pushSample(current.mem, memPct),
          disk: pushSample(current.disk, diskVal),
          lastSample: Date.now(),
          alert,
        },
      };
    });
  }, []);

  // Per-session telemetry subscriptions.
  useEffect(() => {
    const offs = sessions.map((session) =>
      EventsOn(`ssh:telemetry:${session.connID}`, (data: string) => {
        handleSample(session.connID, data);
      }),
    );
    return () => offs.forEach((off) => off());
  }, [sessions, handleSample]);

  // Single alert subscription.
  useEffect(() => {
    const off = EventsOn('telemetry:alert', (payload: AlertPayload) => {
      const match = sessionsRef.current.find((s) => s.connID === payload.connectionID);
      if (!match) return;
      setHosts((prev) => {
        const current = prev[match.connID] ?? emptyHostState();
        return {
          ...prev,
          [match.connID]: {
            ...current,
            alert: {
              metric: payload.metric,
              value: payload.value,
              threshold: payload.threshold,
            },
          },
        };
      });
    });
    return () => off();
  }, []);

  // Drive stale-status re-render on a timer.
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), STALE_POLL_MS);
    return () => window.clearInterval(id);
  }, []);

  if (sessions.length === 0) {
    return (
      <div className={styles.empty} role="status">
        No active sessions to monitor.
      </div>
    );
  }

  return (
    <div className={styles.dashboard}>
      {sessions.map((session) => {
        const host = hosts[session.connID] ?? emptyHostState();
        const isConnected = host.lastSample > 0 && now - host.lastSample <= STALE_MS;
        const { alert } = host;
        const isDanger = alert ? alert.value > alert.threshold * DANGER_FACTOR : false;

        const rowClass = [
          styles.row,
          alert ? (isDanger ? styles.alertDanger : styles.alertWarning) : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div key={session.connID} className={rowClass}>
            <span
              className={[styles.statusDot, isConnected ? styles.connected : styles.stale]
                .filter(Boolean)
                .join(' ')}
              aria-label={isConnected ? 'connected' : 'stale'}
            />
            <span className={styles.hostname} title={session.hostname}>
              {session.hostname}
            </span>

            <div className={styles.metrics}>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>CPU</span>
                <SparkLine data={host.cpu} color="var(--accent)" width={SPARK_W} height={SPARK_H} />
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>MEM</span>
                <SparkLine data={host.mem} color="var(--success)" width={SPARK_W} height={SPARK_H} />
              </div>
              <div className={styles.metric}>
                <span className={styles.metricLabel}>DISK</span>
                <SparkLine data={host.disk} color="var(--warning)" width={SPARK_W} height={SPARK_H} />
              </div>
            </div>

            {alert && (
              <span
                className={[styles.badge, isDanger ? styles.badgeDanger : styles.badgeWarning]
                  .filter(Boolean)
                  .join(' ')}
                role="alert"
              >
                <AlertTriangle size={12} aria-hidden="true" />
                {metricLabel(alert.metric)} {Math.round(alert.value)}%
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
