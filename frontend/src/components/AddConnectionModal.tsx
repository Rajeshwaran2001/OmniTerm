import { useState } from 'react';
import { SaveProfile } from '../../wailsjs/go/main/Database';
import { main } from '../../wailsjs/go/models';
import { Save, X } from 'lucide-react';

interface AddConnectionModalProps {
  onClose: () => void;
  onSaved: () => void;
}

export default function AddConnectionModal({ onClose, onSaved }: AddConnectionModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState('SSH');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [username, setUsername] = useState('root');
  const [password, setPassword] = useState('');
  const [folder, setFolder] = useState('Root');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const profile = new main.SessionProfile();
      profile.id = Date.now().toString();
      profile.name = name;
      profile.type = type;
      profile.host = host;
      profile.port = parseInt(port);
      profile.username = username;
      profile.password = password;
      profile.folder = folder;
      profile.tags = [];
      profile.macros = [];

      await SaveProfile(profile);
      onSaved();
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="vault-overlay">
      <div className="vault-modal" style={{ width: '450px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '20px' }}>
          <h2 style={{ margin: 0 }}>Add Connection</h2>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', gap: '15px' }}>
            <div style={{ flex: 2, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Name</label>
              <input className="vault-input" style={{ margin: '5px 0 0 0' }} value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Type</label>
              <select className="vault-input" style={{ margin: '5px 0 0 0', appearance: 'none' }} value={type} onChange={(e) => {
                setType(e.target.value);
                if (e.target.value === 'RDP') setPort('3389');
                else setPort('22');
              }}>
                <option value="SSH">SSH</option>
                <option value="RDP">RDP</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '15px' }}>
            <div style={{ flex: 2, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Host / IP</label>
              <input className="vault-input" style={{ margin: '5px 0 0 0' }} value={host} onChange={(e) => setHost(e.target.value)} required />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Port</label>
              <input type="number" className="vault-input" style={{ margin: '5px 0 0 0' }} value={port} onChange={(e) => setPort(e.target.value)} required />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '15px' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Username</label>
              <input className="vault-input" style={{ margin: '5px 0 0 0' }} value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Password</label>
              <input type="password" className="vault-input" style={{ margin: '5px 0 0 0' }} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </div>

           <div style={{ display: 'flex', flexDirection: 'column' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Folder (Optional)</label>
              <input className="vault-input" style={{ margin: '5px 0 0 0' }} value={folder} onChange={(e) => setFolder(e.target.value)} />
           </div>

          <button type="submit" className="vault-btn" disabled={saving} style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            {saving ? 'Saving...' : <><Save size={18} /> Save Connection</>}
          </button>
        </form>
      </div>
    </div>
  );
}
