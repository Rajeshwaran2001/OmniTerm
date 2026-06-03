import { useState } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { applyAccent, DEFAULT_ACCENT } from '../lib/accent';

interface SettingsModalProps {
  onClose: () => void;
  theme: 'light' | 'dark';
}

export default function SettingsModal({ onClose, theme }: SettingsModalProps): JSX.Element {
  const [accent, setAccent] = useState(DEFAULT_ACCENT);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    applyAccent(accent, theme);
    onClose();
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
    </Modal>
  );
}
