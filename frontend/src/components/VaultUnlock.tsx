import { useState, useEffect } from 'react';
import { Lock, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { PasswordInput } from '../ui/PasswordInput';
import { Button } from '../ui/Button';
import {
  DeriveKey,
  KeychainAvailable,
  KeychainLoad,
  KeychainStore,
} from '../../wailsjs/go/main/Vault';
import { LoadProfiles, VaultExists } from '../../wailsjs/go/main/Database';
import styles from './VaultUnlock.module.css';

interface VaultUnlockProps {
  onUnlock: () => void;
}

const STRENGTH_COLORS = [
  'var(--danger)', // 0
  'var(--danger)', // 1 – Worst
  'var(--warning)', // 2 – Fair
  'var(--success)', // 3 – Good
  'var(--accent)', // 4 – Secure
] as const;
const STRENGTH_LABELS = ['Worst', 'Worst', 'Fair', 'Good', 'Secure'];

function calcStrength(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length > 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

export default function VaultUnlock({ onUnlock }: VaultUnlockProps): JSX.Element | null {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isSetup, setIsSetup] = useState(false);
  const [keychainChecking, setKeychainChecking] = useState(true);
  const [keychainAvailable, setKeychainAvailable] = useState(false);
  const [saveToKeychain, setSaveToKeychain] = useState(false);
  const strength = calcStrength(password);

  useEffect(() => {
    let cancelled = false;

    const init = async (): Promise<void> => {
      let silentUnlock = false;
      try {
        const exists = await VaultExists();
        if (cancelled) return;
        setIsSetup(!exists);

        if (exists) {
          // Unlock mode: attempt a silent keychain unlock first.
          try {
            const loaded = await KeychainLoad();
            if (loaded) {
              try {
                await LoadProfiles();
                if (!cancelled) {
                  silentUnlock = true;
                  onUnlock();
                }
                return;
              } catch {
                // Keychain entry is stale — fall through to show the modal.
              }
            }
          } catch (err: unknown) {
            console.error(err);
          }

          try {
            const available = await KeychainAvailable();
            if (!cancelled) setKeychainAvailable(available);
          } catch (err: unknown) {
            console.error(err);
          }
        }
      } catch (err: unknown) {
        console.error(err);
      } finally {
        // Only show the modal if we did not already unlock silently.
        // (silentUnlock keeps the component in the null-render state so no modal flash.)
        if (!cancelled && !silentUnlock) setKeychainChecking(false);
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [onUnlock]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!password) {
      setError('Password cannot be empty.');
      return;
    }
    if (isSetup) {
      if (password !== confirm) {
        setError('Passwords do not match.');
        return;
      }
      if (strength < 3) {
        setError('Please choose a stronger password.');
        return;
      }
    }

    const persistKeychain = (): void => {
      if (saveToKeychain) KeychainStore().catch(console.error);
    };

    setLoading(true);
    try {
      await DeriveKey(password);
      try {
        await LoadProfiles();
        persistKeychain();
        onUnlock();
      } catch (err: unknown) {
        const msg = String(err);
        if (msg.includes('message authentication failed')) {
          setError('Incorrect master password.');
        } else if (msg.includes('vault file corrupt')) {
          setError('Vault format has changed — please delete ~/.omniterm-vault.json to create a new vault.');
        } else {
          // File absent (new vault) or other non-fatal error.
          persistKeychain();
          onUnlock();
        }
      }
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const accentColor = isSetup ? 'var(--accent)' : 'var(--success)';

  if (keychainChecking) {
    // Avoid a flash of the unlock modal while a silent keychain unlock resolves.
    return null;
  }

  return (
    <Modal
      isOpen
      onClose={() => {}}
      hideClose
      title={isSetup ? 'Setup Master Password' : 'Unlock Vault'}
      description={
        isSetup
          ? 'Create a strong master password to encrypt your connection profiles.'
          : 'Enter your master password to unlock the connection manager.'
      }
      size="sm"
    >
      <div className={styles.iconWrap} style={{ color: accentColor }}>
        {isSetup ? <ShieldCheck size={40} strokeWidth={1.5} /> : <Lock size={40} strokeWidth={1.5} />}
      </div>

      <form className={styles.form} onSubmit={handleSubmit}>
        <PasswordInput
          label="Master Password"
          placeholder={isSetup ? 'Choose a master password' : 'Enter master password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
          autoFocus
          required
        />

        {!isSetup && keychainAvailable && (
          <label className={styles.keychainRow}>
            <input
              type="checkbox"
              checked={saveToKeychain}
              onChange={(e) => setSaveToKeychain(e.target.checked)}
            />
            <span>Remember unlock (uses system keychain / biometric)</span>
          </label>
        )}

        {isSetup && password && (
          <div>
            <div className={styles.strengthRow}>
              {[1, 2, 3, 4].map((lvl) => (
                <div
                  key={lvl}
                  className={styles.strengthSegment}
                  style={{
                    backgroundColor: strength >= lvl ? STRENGTH_COLORS[strength] : 'var(--border-subtle)',
                  }}
                />
              ))}
            </div>
            <div
              className={styles.strengthLabel}
              style={{ color: strength > 0 ? STRENGTH_COLORS[strength] : 'var(--text-muted)' }}
            >
              {strength > 0 ? STRENGTH_LABELS[strength] : 'Enter password'}
            </div>
          </div>
        )}

        {isSetup && (
          <PasswordInput
            label="Confirm Password"
            placeholder="Confirm master password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={loading}
            required
          />
        )}

        {error && (
          <div className={styles.errorRow}>
            <ShieldAlert size={15} aria-hidden="true" />
            <span role="alert">{error}</span>
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" isLoading={loading} style={{ width: '100%' }}>
          {isSetup ? 'Create Vault' : 'Unlock OmniTerm'}
        </Button>
      </form>
    </Modal>
  );
}
