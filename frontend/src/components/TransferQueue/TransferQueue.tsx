import { useEffect, useState } from 'react';
import { ArrowUp, ArrowDown, ChevronDown, X } from 'lucide-react';
import { EventsOn } from '../../../wailsjs/runtime/runtime';
import styles from './TransferQueue.module.css';

export interface TransferItem {
  id: string;
  name: string;
  direction: 'upload' | 'download';
  written: number;
  total: number;
  status: 'active' | 'done' | 'error';
}

interface TransferQueueProps {
  connID: string;
  onTransferComplete?: () => void;
}

interface StartPayload {
  id: string;
  connID: string;
  direction: 'upload' | 'download';
  name: string;
  total: number;
}

interface ProgressPayload {
  id: string;
  written: number;
  total: number;
}

interface DonePayload {
  id: string;
  connID: string;
}

const PERCENT_MAX = 100;

function percentOf(item: TransferItem): number {
  return item.total > 0 ? Math.round((item.written / item.total) * PERCENT_MAX) : 0;
}

function statusLabel(item: TransferItem): string {
  if (item.status === 'done') return 'Done';
  if (item.status === 'error') return 'Error';
  return `${percentOf(item)}%`;
}

function fillClass(item: TransferItem): string {
  if (item.status === 'done') return styles.fillDone;
  if (item.status === 'error') return styles.fillError;
  return styles.fillActive;
}

export function TransferQueue({ connID, onTransferComplete }: TransferQueueProps): JSX.Element | null {
  const [items, setItems] = useState<TransferItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const offStart = EventsOn('sftp:transfer:start', (d: StartPayload) => {
      if (d.connID !== connID) return;
      setItems((prev) => [
        ...prev,
        { id: d.id, name: d.name, direction: d.direction, written: 0, total: d.total, status: 'active' },
      ]);
    });
    const offProgress = EventsOn('sftp:transfer:progress', (d: ProgressPayload) => {
      setItems((prev) =>
        prev.map((t) => (t.id === d.id ? { ...t, written: d.written, total: d.total } : t)),
      );
    });
    const offDone = EventsOn('sftp:transfer:done', (d: DonePayload) => {
      if (d.connID !== connID) return;
      setItems((prev) => prev.map((t) => (t.id === d.id ? { ...t, status: 'done' } : t)));
      onTransferComplete?.();
    });
    return () => {
      offStart();
      offProgress();
      offDone();
    };
  }, [connID, onTransferComplete]);

  const handleDismiss = (id: string): void => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  };

  const handleClearCompleted = (): void => {
    setItems((prev) => prev.filter((t) => t.status === 'active'));
  };

  const handleToggle = (): void => {
    setIsOpen((prev) => !prev);
  };

  if (items.length === 0) return null;

  const activeCount = items.filter((t) => t.status === 'active').length;
  const allDone = activeCount === 0;
  const badgeCount = allDone ? items.length : activeCount;
  const panelId = `transfer-queue-panel-${connID}`;

  return (
    <div className={styles.queue}>
      <div className={styles.header}>
        <button
          type="button"
          className={styles.toggle}
          onClick={handleToggle}
          aria-expanded={isOpen}
          aria-controls={panelId}
        >
          <ChevronDown
            size={14}
            className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
            aria-hidden="true"
          />
          <span className={styles.title}>Transfers</span>
          <span className={styles.badge}>{badgeCount}</span>
        </button>
        {allDone && (
          <button type="button" className={styles.clearButton} onClick={handleClearCompleted}>
            Clear completed
          </button>
        )}
      </div>

      {isOpen && (
        <ul className={styles.list} id={panelId}>
          {items.map((item) => {
            const Icon = item.direction === 'upload' ? ArrowUp : ArrowDown;
            return (
              <li key={item.id} className={styles.row}>
                <Icon size={14} className={styles.dirIcon} aria-hidden="true" />
                <span className={styles.name} title={item.name}>
                  {item.name}
                </span>
                <div
                  className={styles.track}
                  role="progressbar"
                  aria-valuenow={percentOf(item)}
                  aria-valuemin={0}
                  aria-valuemax={PERCENT_MAX}
                  aria-label={`${item.name} ${statusLabel(item)}`}
                >
                  <div
                    className={`${styles.fill} ${fillClass(item)}`}
                    style={{ width: `${item.status === 'done' ? PERCENT_MAX : percentOf(item)}%` }}
                  />
                </div>
                <span className={styles.pct}>{statusLabel(item)}</span>
                <button
                  type="button"
                  className={styles.dismiss}
                  aria-label="Dismiss"
                  onClick={() => handleDismiss(item.id)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
