import { useState } from 'react';
import { X, Save } from 'lucide-react';
import { applyAccent, DEFAULT_ACCENT } from '../lib/accent';

interface SettingsModalProps {
  onClose: () => void;
  theme: 'light' | 'dark';
}

export default function SettingsModal({ onClose, theme }: SettingsModalProps) {
  // Accent is held in React state only; persistence through the Go vault lands
  // in UI-1. applyAccent keeps --accent/-hover/-muted/--on-accent coherent (and
  // AA-legible) so we never write --accent-color directly.
  const [accent, setAccent] = useState(DEFAULT_ACCENT);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    applyAccent(accent, theme);
    onClose();
  };

  return (
    <div className="vault-overlay">
      <div className="vault-modal" style={{ width: '400px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '20px' }}>
          <h2 style={{ margin: 0 }}>Theme Settings</h2>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
             <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Accent Color (Hex)</label>
             <input className="vault-input" style={{ margin: '5px 0 0 0' }} value={accent} onChange={(e) => setAccent(e.target.value)} required />
          </div>
          <button type="submit" className="vault-btn" style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <Save size={18} /> Apply Theme
          </button>
        </form>
      </div>
    </div>
  );
}
