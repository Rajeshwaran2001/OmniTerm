import { useState, useEffect, useCallback, useRef } from 'react';
import { UploadCloud, DownloadCloud } from 'lucide-react';
import { SyncStatus, Push, Pull } from '../../../wailsjs/go/main/SyncManager';
import styles from './SyncStatusIndicator.module.css';

const POLL_INTERVAL_MS = 30_000;
const ERROR_CLEAR_MS = 4_000;
const ERROR_MAX_CHARS = 40;

interface Status {
  connected: boolean;
  email: string;
  serverURL: string;
  lastSyncAt: number;
}

const EMPTY_STATUS: Status = {
  connected: false,
  email: '',
  serverURL: '',
  lastSyncAt: 0,
};

function truncate(message: string): string {
  return message.length > ERROR_MAX_CHARS
    ? `${message.slice(0, ERROR_MAX_CHARS - 1)}…`
    : message;
}

export function SyncStatusIndicator(): JSX.Element | null {
  const [status, setStatus] = useState<Status>(EMPTY_STATUS);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await SyncStatus();
      setStatus({
        connected: next.connected,
        email: next.email,
        serverURL: next.server_url,
        lastSyncAt: next.last_sync_at,
      });
    } catch {
      setStatus(EMPTY_STATUS);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(
    () => () => {
      if (errorTimer.current) clearTimeout(errorTimer.current);
    },
    [],
  );

  const showError = useCallback((err: unknown): void => {
    setError(truncate(String(err)));
    if (errorTimer.current) clearTimeout(errorTimer.current);
    errorTimer.current = setTimeout(() => setError(null), ERROR_CLEAR_MS);
  }, []);

  const runTransfer = useCallback(
    async (transfer: () => Promise<void>): Promise<void> => {
      if (isBusy) return;
      setIsBusy(true);
      setError(null);
      try {
        await transfer();
        await refresh();
      } catch (err: unknown) {
        showError(err);
      } finally {
        setIsBusy(false);
      }
    },
    [isBusy, refresh, showError],
  );

  const handlePush = useCallback(() => void runTransfer(Push), [runTransfer]);
  const handlePull = useCallback(() => void runTransfer(Pull), [runTransfer]);

  if (!status.connected) return null;

  const label = status.lastSyncAt > 0 ? 'Synced' : 'Not synced';

  return (
    <div className={styles.indicator}>
      <span className={styles.dot} data-connected="true" aria-hidden="true" />
      <span className={styles.label}>{label}</span>

      {isBusy ? (
        <span className={styles.spinner} role="status" aria-label="Syncing" />
      ) : (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={handlePush}
            aria-label="Push to server"
          >
            <UploadCloud size={14} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={handlePull}
            aria-label="Pull from server"
          >
            <DownloadCloud size={14} />
          </button>
        </div>
      )}

      {error && (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
