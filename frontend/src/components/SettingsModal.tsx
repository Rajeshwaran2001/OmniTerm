import { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { applyAccent, DEFAULT_ACCENT } from '../lib/accent';
import { KeychainAvailable, KeychainClear } from '../../wailsjs/go/main/Vault';
import styles from './SettingsModal.module.css';

interface SettingsModalProps {
  onClose: () => void;
  theme: 'light' | 'dark';
}

export default function SettingsModal({ onClose, theme }: SettingsModalProps): JSX.Element {
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [keychainAvailable, setKeychainAvailable] = useState(false);
  const [keychainClearing, setKeychainClearing] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    KeychainAvailable()
      .then(setKeychainAvailable)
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
    </Modal>
  );
}
