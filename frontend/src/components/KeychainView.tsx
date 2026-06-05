import { useState, useEffect } from 'react';
import { Key, Plus, Trash2, Copy, Upload, RefreshCw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { PasswordInput } from '../ui/PasswordInput';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { useToast } from '../ui/Toast';
import { ListKeys, GenerateKey, ImportKey, DeleteKey, GetPublicKey } from '../../wailsjs/go/main/Database';
import { main } from '../../wailsjs/go/models';
import styles from './KeychainView.module.css';

export default function KeychainView(): JSX.Element {
  const [keys, setKeys] = useState<main.KeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showGenerate, setShowGenerate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const { addToast } = useToast();

  const reload = () => {
    setLoading(true);
    ListKeys()
      .then((k) => setKeys(k ?? []))
      .catch((e) => addToast(String(e), 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { reload(); }, []);

  const handleDelete = async () => {
    if (!pendingDelete) return;
    const { id, name } = pendingDelete;
    setPendingDelete(null);
    try {
      await DeleteKey(id);
      addToast(`Key "${name}" deleted.`, 'info');
      reload();
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  const handleCopyPubKey = async (id: string) => {
    try {
      const pub = await GetPublicKey(id);
      await navigator.clipboard.writeText(pub);
      addToast('Public key copied to clipboard.', 'success');
    } catch (e) {
      addToast(String(e), 'error');
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Key size={18} aria-hidden="true" /> Keychain
        </h2>
        <div style={{ display: 'flex', gap: 'var(--space-8)' }}>
          <Button variant="ghost" size="sm" onClick={reload} aria-label="Refresh">
            <RefreshCw size={14} />
          </Button>
          <Button variant="secondary" size="sm" leftIcon={<Upload size={14} />} onClick={() => setShowImport(true)}>
            Import
          </Button>
          <Button variant="primary" size="sm" leftIcon={<Plus size={14} />} onClick={() => setShowGenerate(true)}>
            Generate
          </Button>
        </div>
      </div>

      {loading ? (
        <p className={styles.empty}>Loading…</p>
      ) : keys.length === 0 ? (
        <div className={styles.empty}>
          <Key size={32} strokeWidth={1.2} />
          <p>No keys yet. Generate a new key or import an existing one.</p>
          <Button variant="primary" onClick={() => setShowGenerate(true)} leftIcon={<Plus size={16} />}>
            Generate Key
          </Button>
        </div>
      ) : (
        <ul className={styles.list}>
          {keys.map((k) => (
            <li key={k.id} className={styles.row}>
              <Key size={16} className={styles.keyIcon} aria-hidden="true" />
              <div className={styles.keyInfo}>
                <span className={styles.keyName}>{k.name}</span>
                <span className={styles.keyMeta}>{k.type} · {k.created_at.slice(0, 10)}</span>
              </div>
              <div className={styles.actions}>
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  aria-label="Copy public key"
                  onClick={() => handleCopyPubKey(k.id)}
                >
                  <Copy size={14} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  aria-label="Delete key"
                  onClick={() => setPendingDelete({ id: k.id, name: k.name })}
                  style={{ color: 'var(--danger)' }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showGenerate && (
        <GenerateKeyModal
          onClose={() => setShowGenerate(false)}
          onDone={() => { setShowGenerate(false); reload(); }}
        />
      )}
      {showImport && (
        <ImportKeyModal
          onClose={() => setShowImport(false)}
          onDone={() => { setShowImport(false); reload(); }}
        />
      )}
      <ConfirmModal
        isOpen={pendingDelete !== null}
        title="Delete key"
        message={`Delete key "${pendingDelete?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Generate modal
// ---------------------------------------------------------------------------

function GenerateKeyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }): JSX.Element {
  const [name, setName] = useState('');
  const [keyType, setKeyType] = useState('ed25519');
  const [busy, setBusy] = useState(false);
  const { addToast } = useToast();

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await GenerateKey(name, keyType);
      addToast(`Key "${name}" generated.`, 'success');
      onDone();
    } catch (err) {
      addToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Generate SSH Key" size="sm"
      footer={
        <Button type="submit" form="gen-key-form" variant="primary" isLoading={busy}>
          Generate
        </Button>
      }
    >
      <form id="gen-key-form" onSubmit={handleGenerate}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}>
        <Input label="Key name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus
          hint="A human-readable label, e.g. 'work-laptop' or 'homelab'." />
        <Select
          label="Key type"
          value={keyType}
          onChange={(e) => setKeyType(e.target.value)}
          options={[
            { value: 'ed25519', label: 'Ed25519 (recommended)' },
            { value: 'ecdsa-p256', label: 'ECDSA P-256' },
            { value: 'rsa-4096', label: 'RSA 4096 (legacy)' },
          ]}
        />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Import modal
// ---------------------------------------------------------------------------

function ImportKeyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }): JSX.Element {
  const [name, setName] = useState('');
  const [pem, setPem] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const { addToast } = useToast();

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await ImportKey(name, pem, passphrase);
      addToast(`Key "${name}" imported.`, 'success');
      onDone();
    } catch (err) {
      addToast(String(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Import SSH Key" size="md"
      footer={
        <Button type="submit" form="import-key-form" variant="primary" isLoading={busy}>
          Import
        </Button>
      }
    >
      <form id="import-key-form" onSubmit={handleImport}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}>
        <Input label="Key name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <label style={{ fontSize: 'var(--font-size-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--text-secondary)' }}>
            Private key (PEM) <span aria-hidden="true" style={{ color: 'var(--danger)' }}> *</span>
          </label>
          <textarea
            required
            value={pem}
            onChange={(e) => setPem(e.target.value)}
            rows={8}
            placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;..."
            style={{
              width: '100%',
              padding: 'var(--space-8) var(--space-12)',
              background: 'var(--surface-base)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--font-size-xs)',
              resize: 'vertical',
              outline: 'none',
            }}
          />
        </div>
        <PasswordInput
          label="Passphrase (if protected)"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          hint="Leave blank for unprotected keys."
        />
      </form>
    </Modal>
  );
}
