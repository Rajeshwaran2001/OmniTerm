import { useState, useEffect, useCallback } from 'react';
import { GitBranch, Plus, StopCircle, RefreshCw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { ListTunnels, StartLocalTunnel, StartSOCKSTunnel, StopTunnel } from '../../wailsjs/go/main/TunnelManager';
import { main } from '../../wailsjs/go/models';
import styles from './TunnelsPanel.module.css';

interface TunnelsPanelProps {
  connID: string; // active SSH connection
}

export function TunnelsPanel({ connID }: TunnelsPanelProps): JSX.Element {
  const [tunnels, setTunnels] = useState<main.TunnelRecord[]>([]);
  const [showNew, setShowNew] = useState(false);
  const { addToast } = useToast();

  const reload = useCallback(() => {
    ListTunnels()
      .then((ts) => setTunnels((ts ?? []).filter((t) => t.conn_id === connID)))
      .catch(console.error);
  }, [connID]);

  useEffect(() => {
    reload();
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [reload]);

  const handleStop = async (id: string) => {
    try {
      await StopTunnel(id);
      addToast('Tunnel stopped.', 'info');
      reload();
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>
          <GitBranch size={14} aria-hidden="true" /> Tunnels
        </span>
        <div style={{ display: 'flex', gap: 'var(--space-4)' }}>
          <Button variant="ghost" size="sm" iconOnly aria-label="Refresh" onClick={reload}>
            <RefreshCw size={12} />
          </Button>
          <Button variant="ghost" size="sm" iconOnly aria-label="New tunnel" onClick={() => setShowNew(true)}>
            <Plus size={14} />
          </Button>
        </div>
      </div>

      {tunnels.length === 0 ? (
        <p className={styles.empty}>No active tunnels.</p>
      ) : (
        <ul className={styles.list}>
          {tunnels.map((t) => (
            <li key={t.id} className={styles.row}>
              <span className={styles.badge}>{t.type === 'socks5' ? 'SOCKS5' : 'LOCAL'}</span>
              <span className={styles.addr}>
                {t.type === 'socks5'
                  ? `127.0.0.1:${t.local_port}`
                  : `127.0.0.1:${t.local_port} → ${t.remote_host}:${t.remote_port}`}
              </span>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                aria-label="Stop tunnel"
                onClick={() => handleStop(t.id)}
                style={{ color: 'var(--danger)' }}
              >
                <StopCircle size={14} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {showNew && (
        <NewTunnelModal
          connID={connID}
          onClose={() => setShowNew(false)}
          onCreated={() => { setShowNew(false); reload(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// New tunnel modal
// ---------------------------------------------------------------------------

function NewTunnelModal({
  connID,
  onClose,
  onCreated,
}: {
  connID: string;
  onClose: () => void;
  onCreated: () => void;
}): JSX.Element {
  const [tunnelType, setTunnelType] = useState('local');
  const [localPort, setLocalPort] = useState('');
  const [remoteHost, setRemoteHost] = useState('');
  const [remotePort, setRemotePort] = useState('');
  const [busy, setBusy] = useState(false);
  const { addToast } = useToast();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (tunnelType === 'local') {
        await StartLocalTunnel(connID, parseInt(localPort, 10), remoteHost, parseInt(remotePort, 10));
      } else {
        await StartSOCKSTunnel(connID, parseInt(localPort, 10));
      }
      addToast('Tunnel started.', 'success');
      onCreated();
    } catch (err) {
      addToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="New Tunnel" size="sm"
      footer={
        <Button type="submit" form="new-tunnel-form" variant="primary" isLoading={busy}>
          Start Tunnel
        </Button>
      }
    >
      <form id="new-tunnel-form" onSubmit={handleCreate}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}>
        <Select
          label="Type"
          value={tunnelType}
          onChange={(e) => setTunnelType(e.target.value)}
          options={[
            { value: 'local', label: 'Local forward' },
            { value: 'socks5', label: 'SOCKS5 proxy' },
          ]}
        />
        <Input
          label="Local port"
          type="number"
          value={localPort}
          onChange={(e) => setLocalPort(e.target.value)}
          required
          placeholder="e.g. 5432"
          hint={tunnelType === 'socks5' ? 'Bind SOCKS5 proxy on 127.0.0.1:<port>.' : undefined}
        />
        {tunnelType === 'local' && (
          <div style={{ display: 'flex', gap: 'var(--space-8)' }}>
            <Input
              label="Remote host"
              value={remoteHost}
              onChange={(e) => setRemoteHost(e.target.value)}
              required
              placeholder="db.internal"
              style={{ flex: 2 }}
            />
            <Input
              label="Remote port"
              type="number"
              value={remotePort}
              onChange={(e) => setRemotePort(e.target.value)}
              required
              placeholder="5432"
              style={{ flex: 1 }}
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
