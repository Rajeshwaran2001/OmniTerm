import { ShieldAlert, ShieldCheck, Clock } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

export interface HostKeyInfo {
  /** The tab ID that triggered this prompt so we can resume it on accept. */
  tabId: string;
  host: string;
  port: number;
  user: string;
  pass: string;
  /** Hostname as reported by the SSH handshake. */
  hostname: string;
  keyType: string;
  keyBase64: string;
  /** SHA-256 fingerprint, formatted as the Go ssh package would format it. */
  fingerprint: string;
}

interface HostKeyPromptProps {
  info: HostKeyInfo;
  /** Trust permanently (write to known-hosts) and connect. */
  onAccept: (info: HostKeyInfo) => void;
  /** Connect this once without saving the key (trusted for this session only). */
  onConnectOnce: (info: HostKeyInfo) => void;
  onReject: () => void;
}

export function HostKeyPrompt({ info, onAccept, onConnectOnce, onReject }: HostKeyPromptProps): JSX.Element {
  return (
    <Modal
      isOpen
      onClose={onReject}
      title="Unknown Host Key"
      description="This host is not in your known-hosts list. Verify the fingerprint before connecting."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onReject}>
            Cancel
          </Button>
          <Button
            variant="ghost"
            leftIcon={<Clock size={16} />}
            onClick={() => onConnectOnce(info)}
            title="Connect now without saving the key (this session only)"
          >
            Continue
          </Button>
          <Button
            variant="primary"
            leftIcon={<ShieldCheck size={16} />}
            onClick={() => onAccept(info)}
          >
            Trust &amp; Connect
          </Button>
        </>
      }
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-16)',
          color: 'var(--text-secondary)',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 'var(--space-8)',
            alignItems: 'flex-start',
            color: 'var(--warning)',
          }}
        >
          <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-snug)' }}>
            Always verify the fingerprint out-of-band before trusting a new host.
            If you did not expect a new key, the connection may be intercepted.
          </p>
        </div>

        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          <tbody>
            <HostKeyRow label="Host" value={`${info.hostname} (${info.host}:${info.port})`} />
            <HostKeyRow label="Key type" value={info.keyType} mono />
            <HostKeyRow label="Fingerprint" value={info.fingerprint} mono />
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function HostKeyRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}): JSX.Element {
  const cellStyle: React.CSSProperties = {
    padding: 'var(--space-6) 0',
    borderBottom: '1px solid var(--border-subtle)',
    verticalAlign: 'top',
  };
  return (
    <tr>
      <td style={{ ...cellStyle, color: 'var(--text-muted)', width: '30%', paddingRight: 'var(--space-12)' }}>
        {label}
      </td>
      <td
        style={{
          ...cellStyle,
          fontFamily: mono ? 'var(--font-mono)' : undefined,
          fontSize: mono ? 'var(--font-size-xs)' : undefined,
          wordBreak: 'break-all',
          color: 'var(--text-primary)',
        }}
      >
        {value}
      </td>
    </tr>
  );
}
