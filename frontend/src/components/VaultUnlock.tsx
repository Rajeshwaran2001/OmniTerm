import { useState, useEffect } from 'react';
import { Lock, Unlock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { DeriveKey } from '../../wailsjs/go/main/Vault'; // Wails generated bindings
import { LoadProfiles, VaultExists } from '../../wailsjs/go/main/Database';

interface VaultUnlockProps {
  onUnlock: () => void;
}

export default function VaultUnlock({ onUnlock }: VaultUnlockProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isSetupPhase, setIsSetupPhase] = useState(false);
  const [strength, setStrength] = useState(0); // 0-4

  useEffect(() => {
    VaultExists().then((exists: boolean) => {
      setIsSetupPhase(!exists);
    }).catch(console.error);
  }, []);

  // Calculate password strength live
  useEffect(() => {
    let score = 0;
    if (!password) {
      setStrength(0);
      return;
    }
    
    if (password.length > 8) score += 1;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
    if (/[0-9]/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;
    
    setStrength(score);
  }, [password]);

  const strengthData = [
    { label: 'Worst', color: '#ef4444' }, // 0-1
    { label: 'Worst', color: '#ef4444' }, // 1
    { label: 'Better', color: '#f59e0b' }, // 2
    { label: 'Good', color: '#10b981' }, // 3
    { label: 'Secure', color: '#3b82f6' } // 4
  ];

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      if (password.trim() === '') {
         setError("Password cannot be empty.");
         setLoading(false);
         return;
      }

      if (isSetupPhase) {
         if (password !== confirmPassword) {
            setError("Passwords do not match.");
            setLoading(false);
            return;
         }
         if (strength < 3) {
            setError("Please choose a stronger password.");
            setLoading(false);
            return;
         }
      }

      await DeriveKey(password);
      
      // Strict crypto validation: try to load the vault aggressively to see if the hash matches decryption
      try {
        await LoadProfiles();
        onUnlock(); // Success
      } catch (err: any) {
        if (err.toString().includes("message authentication failed")) {
           setError("Incorrect master password for existing vault.");
        } else {
           // File doesn't exist yet, so brand new vault!
           onUnlock();
        }
      }
    } catch (err: any) {
      setError(err.toString());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="vault-overlay">
      <div className="vault-modal">
        <div style={{ marginBottom: '1rem', color: isSetupPhase ? 'var(--accent-color)' : '#10b981' }}>
          {isSetupPhase ? <ShieldCheck size={48} strokeWidth={1.5} /> : <Lock size={48} strokeWidth={1.5} />}
        </div>
        <h2>{isSetupPhase ? 'Setup Master Password' : 'Secure Vault'}</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', textAlign: 'center', margin: 0 }}>
          {isSetupPhase 
            ? 'Create a strong master password to encrypt your connection profiles.'
            : 'Enter your master password to unlock the connection manager.'}
        </p>

        <form onSubmit={handleUnlock} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '5px' }}>
          <input
            type="password"
            className="vault-input"
            placeholder={isSetupPhase ? "Choose Master Password" : "Master Password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            autoFocus
          />

          {isSetupPhase && (
             <>
               {/* Strength Meter */}
               <div style={{ width: '100%', marginBottom: '8px' }}>
                 <div style={{ display: 'flex', gap: '4px', height: '4px', marginBottom: '4px' }}>
                   {[1, 2, 3, 4].map(level => (
                     <div key={level} style={{ flex: 1, backgroundColor: strength >= level ? strengthData[strength].color : '#3f3f46', borderRadius: '2px', transition: 'background-color 0.3s' }} />
                   ))}
                 </div>
                 <div style={{ textAlign: 'right', fontSize: '0.7rem', color: strength > 0 ? strengthData[strength].color : 'var(--text-muted)' }}>
                    {strength > 0 ? strengthData[strength].label : 'Enter password'}
                 </div>
               </div>

               <input
                 type="password"
                 className="vault-input"
                 placeholder="Confirm Master Password"
                 value={confirmPassword}
                 onChange={(e) => setConfirmPassword(e.target.value)}
                 disabled={loading}
               />
             </>
          )}

          {error && (
            <div style={{ color: '#ef4444', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', marginTop: '6px', fontSize: '0.875rem' }}>
              <ShieldAlert size={16} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="vault-btn" style={{ marginTop: '5px' }} disabled={loading}>
            {loading ? 'Processing...' : (isSetupPhase ? 'Create Vault' : 'Unlock OmniTerm')}
          </button>
        </form>
      </div>
    </div>
  );
}
