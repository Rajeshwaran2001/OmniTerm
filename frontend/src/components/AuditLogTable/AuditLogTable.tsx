import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Download, ChevronDown } from 'lucide-react';
import { GetAuditLog } from '../../../wailsjs/go/main/TeamManager';
import { Button } from '../../ui/Button';
import styles from './AuditLogTable.module.css';

const PAGE_SIZE = 50;
const MAX_LIMIT = 200;

interface AuditRow {
  id: string;
  accountID: string;
  action: string;
  resourceID: string;
  occurredAt: number;
}

export interface AuditLogTableProps {
  teamID: string;
}

/** Formats unix-seconds as an ISO-8601 timestamp. */
function formatTimestamp(unixSeconds: number): string {
  if (!unixSeconds) return '—';
  return new Date(unixSeconds * 1000).toISOString();
}

/** Escapes a value for inclusion in a CSV cell. */
function csvCell(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function buildCsv(rows: AuditRow[]): string {
  const header = ['occurred_at', 'account_id', 'action', 'resource_id'];
  const lines = rows.map((r) =>
    [formatTimestamp(r.occurredAt), r.accountID, r.action, r.resourceID]
      .map(csvCell)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n');
}

/** A paginated, exportable table of a team's audit events. */
export function AuditLogTable({ teamID }: AuditLogTableProps): JSX.Element {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (nextLimit: number): Promise<void> => {
      setIsLoading(true);
      setError(null);
      try {
        const raw = await GetAuditLog(teamID, nextLimit);
        setRows(
          (raw ?? []).map((e) => ({
            id: e.id,
            accountID: e.account_id,
            action: e.action,
            resourceID: e.resource_id,
            occurredAt: e.occurred_at,
          })),
        );
        setLimit(nextLimit);
      } catch (err: unknown) {
        setError(String(err));
      } finally {
        setIsLoading(false);
      }
    },
    [teamID],
  );

  useEffect(() => {
    void load(PAGE_SIZE);
  }, [load]);

  const handleLoadMore = useCallback(() => {
    void load(Math.min(limit + PAGE_SIZE, MAX_LIMIT));
  }, [load, limit]);

  const handleExport = useCallback(() => {
    const csv = buildCsv(rows);
    const date = new Date().toISOString().slice(0, 10);
    const href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    const link = document.createElement('a');
    link.href = href;
    link.download = `audit-${teamID}-${date}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [rows, teamID]);

  const canLoadMore = rows.length >= limit && limit < MAX_LIMIT;

  if (isLoading && rows.length === 0) {
    return (
      <div className={styles.stateBox} aria-busy="true" aria-label="Loading audit log">
        <span className={styles.spinner} aria-hidden="true" />
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.stateBox} role="alert">
        <p className={styles.errorText}>{error}</p>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void load(limit)}
        >
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Download size={14} />}
          onClick={handleExport}
          disabled={rows.length === 0}
        >
          Export CSV
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className={styles.stateBox}>
          <p className={styles.emptyText}>No audit events yet.</p>
        </div>
      ) : (
        <div className={styles.table} role="table" aria-label="Audit log">
          <div className={styles.headerRow} role="row">
            <span role="columnheader">Time</span>
            <span role="columnheader">Account</span>
            <span role="columnheader">Action</span>
            <span role="columnheader">Resource</span>
          </div>
          {rows.map((row) => (
            <div key={row.id} className={styles.row} role="row">
              <span className={styles.mono} role="cell">
                {formatTimestamp(row.occurredAt)}
              </span>
              <span className={styles.mono} role="cell" title={row.accountID}>
                {row.accountID}
              </span>
              <span className={styles.action} role="cell">
                {row.action}
              </span>
              <span className={styles.mono} role="cell" title={row.resourceID}>
                {row.resourceID || '—'}
              </span>
            </div>
          ))}
        </div>
      )}

      {canLoadMore && (
        <div className={styles.footer}>
          <Button
            variant="ghost"
            size="sm"
            rightIcon={<ChevronDown size={14} />}
            isLoading={isLoading}
            onClick={handleLoadMore}
          >
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
