import { MonitorSmartphone, Server, Loader2 } from 'lucide-react';
import styles from './ConnectionProgress.module.css';

export interface ConnectionProgressProps {
  /** Display title, e.g. "user@host". */
  title: string;
  host: string;
  port: number;
  user: string;
  /** Protocol label shown in the subtitle (SSH today). */
  protocol?: string;
}

/**
 * Full-pane "connecting…" view shown while a session is being established:
 * a host identity card and an animated client → secure-channel → server track.
 * The animation is indeterminate (the handshake is a single backend call), so
 * it conveys progress without fabricating discrete stage timings.
 */
export function ConnectionProgress({
  title,
  host,
  port,
  user,
  protocol = 'SSH',
}: ConnectionProgressProps): JSX.Element {
  return (
    <div className={styles.wrap}>
      <div className={styles.card}>
        <div className={styles.identity}>
          <div className={styles.badge} aria-hidden="true">
            <Server size={22} />
          </div>
          <div className={styles.identityText}>
            <span className={styles.title}>{title}</span>
            <span className={styles.subtitle}>
              {protocol} {user}@{host}:{port}
            </span>
          </div>
        </div>

        <div className={styles.track} role="img" aria-label="Establishing connection">
          <div className={styles.node}>
            <MonitorSmartphone size={16} />
          </div>
          <div className={styles.line}>
            <span className={styles.pulse} />
          </div>
          <div className={`${styles.node} ${styles.nodeActive}`}>
            <Loader2 size={16} className={styles.spin} />
          </div>
          <div className={styles.line}>
            <span className={styles.pulse} />
          </div>
          <div className={styles.node}>
            <Server size={16} />
          </div>
        </div>

        <p className={styles.status} aria-live="polite">
          Establishing secure connection…
        </p>
      </div>
    </div>
  );
}
