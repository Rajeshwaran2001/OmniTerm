import { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { PasswordInput } from '../ui/PasswordInput';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { applyAccent, DEFAULT_ACCENT } from '../lib/accent';
import { KeychainAvailable, KeychainClear } from '../../wailsjs/go/main/Vault';
import {
  Login,
  Register,
  Logout,
  Push,
  SyncStatus,
} from '../../wailsjs/go/main/SyncManager';
import styles from './SettingsModal.module.css';

interface SyncState {
  connected: boolean;
  email: string;
  serverURL: string;
}

const EMPTY_SYNC: SyncState = { connected: false, email: '', serverURL: '' };

interface SettingsModalProps {
  onClose: () => void;
  theme: 'light' | 'dark';
}

export default function SettingsModal({ onClose, theme }: SettingsModalProps): JSX.Element {
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [keychainAvailable, setKeychainAvailable] = useState(false);
  const [keychainClearing, setKeychainClearing] = useState(false);
  const [sync, setSync] = useState<SyncState>(EMPTY_SYNC);
  const [serverURL, setServerURL] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const { addToast } = useToast();

  useEffect(() => {
    KeychainAvailable()
      .then(setKeychainAvailable)
      .catch(console.error);
    SyncStatus()
      .then((status) =>
        setSync({
          connected: status.connected,
          email: status.email,
          serverURL: status.server_url,
        }),
      )
      .catch(console.error);
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    applyAccent(accent, theme);
    onClose();
  };

  const handleClearKeychain = async (): Promise<void> => {
    setKeychainClearing(true);
    try {
      await KeychainClear();
      addToast('Keychain key cleared — password required on next launch.', 'success');
    } catch (err: unknown) {
      addToast(`Failed to clear keychain: ${String(err)}`, 'error');
    } finally {
      setKeychainClearing(false);
    }
  };

  const handleConnect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSyncBusy(true);
    setSyncError(null);
    try {
      try {
        await Login(serverURL, email, password);
      } catch (loginErr: unknown) {
        const msg = String(loginErr).toLowerCase();
        // Only attempt registration when the server specifically rejected the
        // credentials (auth failure / no account). Connectivity and config
        // errors propagate directly so they're not masked by a Register attempt.
        if (!msg.includes('invalid credentials') && !msg.includes('invalid email or password')) {
          throw loginErr;
        }
        await Register(serverURL, email, password);
      }
      await Push();
      setSync({ connected: true, email, serverURL });
      setPassword('');
      addToast('Connected to sync server and uploaded vault.', 'success');
    } catch (err: unknown) {
      setSyncError(String(err));
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    setSyncBusy(true);
    setSyncError(null);
    try {
      await Logout();
      setSync(EMPTY_SYNC);
      setServerURL('');
      setEmail('');
      setPassword('');
      addToast('Disconnected from sync server.', 'success');
    } catch (err: unknown) {
      setSyncError(String(err));
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Theme Settings"
      size="sm"
      footer={
        <Button
          type="submit"
          form="settings-form"
          variant="primary"
          leftIcon={<Save size={16} />}
        >
          Apply Theme
        </Button>
      }
    >
      <form
        id="settings-form"
        onSubmit={handleSave}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}
      >
        <Input
          label="Accent Color (hex)"
          value={accent}
          onChange={(e) => setAccent(e.target.value)}
          required
          hint="e.g. #19b6b9 — derived hover and muted shades are computed automatically."
        />
      </form>

      {keychainAvailable && (
        <div className={styles.keychainSection}>
          <span className={styles.keychainTitle}>Keychain</span>
          <span className={styles.keychainHint}>
            OmniTerm saves your vault key in the OS keychain to enable biometric unlock.
            Clearing it will require your master password on next launch.
          </span>
          <Button
            variant="danger"
            size="sm"
            isLoading={keychainClearing}
            onClick={handleClearKeychain}
          >
            Clear saved keychain key
          </Button>
        </div>
      )}

      <section className={styles.syncSection}>
        <span className={styles.syncTitle}>Sync Server</span>

        {sync.connected ? (
          <span className={styles.syncStatus}>
            Connected as <span className={styles.syncMono}>{sync.email}</span>
            {' · '}
            <span className={styles.syncMono}>{sync.serverURL}</span>
          </span>
        ) : (
          <span className={styles.syncStatus}>Not connected</span>
        )}

        {!sync.connected && (
          <form id="sync-form" className={styles.syncForm} onSubmit={handleConnect}>
            <Input
              label="Server URL"
              value={serverURL}
              onChange={(e) => setServerURL(e.target.value)}
              placeholder="https://sync.example.com"
              required
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <PasswordInput
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </form>
        )}

        {syncError && (
          <span className={styles.syncError} role="alert">
            {syncError}
          </span>
        )}

        <div className={styles.syncActions}>
          {sync.connected ? (
            <Button
              variant="danger"
              size="sm"
              isLoading={syncBusy}
              onClick={handleDisconnect}
            >
              Disconnect
            </Button>
          ) : (
            <Button
              type="submit"
              form="sync-form"
              variant="primary"
              size="sm"
              isLoading={syncBusy}
            >
              Connect
            </Button>
          )}
        </div>
      </section>
    </Modal>
  );
}
