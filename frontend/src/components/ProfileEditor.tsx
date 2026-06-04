import { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { PasswordInput } from '../ui/PasswordInput';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { SaveProfile, ListKeys } from '../../wailsjs/go/main/Database';
import { GetTeams } from '../../wailsjs/go/main/TeamManager';
import { main } from '../../wailsjs/go/models';

interface ProfileEditorProps {
  profile?: main.SessionProfile; // undefined = new profile
  onClose: () => void;
  onSaved: () => void;
}

const PROTOCOL_PORTS: Record<string, string> = { SSH: '22', RDP: '3389', VNC: '5900' };

const AUTH_OPTIONS = [
  { value: 'password', label: 'Password' },
  { value: 'key', label: 'SSH Key (from Keychain)' },
  { value: 'agent', label: 'SSH Agent' },
];

type KeyOption = { value: string; label: string };
type VaultOption = { value: string; label: string };

const PERSONAL_VAULT_VALUE = '__personal__';

export default function ProfileEditor({ profile, onClose, onSaved }: ProfileEditorProps): JSX.Element {
  const isNew = !profile;

  const [name, setName] = useState(profile?.name ?? '');
  const [type, setType] = useState(profile?.type ?? 'SSH');
  const [host, setHost] = useState(profile?.host ?? '');
  const [port, setPort] = useState(String(profile?.port ?? 22));
  const [username, setUsername] = useState(profile?.username ?? 'root');
  const [authType, setAuthType] = useState(profile?.auth_type || 'password');
  const [password, setPassword] = useState(profile?.password ?? '');
  const [keyId, setKeyId] = useState(profile?.key_id ?? '');
  const [jumpHost, setJumpHost] = useState(profile?.jump_host ?? '');
  const [folder, setFolder] = useState(profile?.folder ?? 'Root');
  const [teamVault, setTeamVault] = useState(PERSONAL_VAULT_VALUE);
  const [saving, setSaving] = useState(false);
  const [keyOptions, setKeyOptions] = useState<KeyOption[]>([]);
  const [vaultOptions, setVaultOptions] = useState<VaultOption[]>([
    { value: PERSONAL_VAULT_VALUE, label: 'Personal vault' },
  ]);

  useEffect(() => {
    ListKeys()
      .then((keys) =>
        setKeyOptions(
          keys.map((k) => ({ value: k.id, label: `${k.name} (${k.type})` })),
        ),
      )
      .catch(console.error);

    // Load team vaults for the VaultPicker. Fails silently when sync is not configured.
    GetTeams()
      .then((teams) => {
        if (!teams?.length) return;
        const teamEntries: VaultOption[] = teams.map((t) => ({
          value: `team:${t.id}`,
          label: `Team: ${t.name}`,
        }));
        setVaultOptions([{ value: PERSONAL_VAULT_VALUE, label: 'Personal vault' }, ...teamEntries]);
      })
      .catch(() => undefined);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const p = new main.SessionProfile();
      p.id = profile?.id ?? Date.now().toString();
      p.name = name;
      p.type = type;
      p.host = host;
      p.port = parseInt(port, 10);
      p.username = username;
      p.auth_type = authType;
      p.password = authType === 'password' ? password : '';
      p.key_id = authType === 'key' ? keyId : '';
      p.jump_host = jumpHost;
      p.folder = folder;
      p.tags = profile?.tags ?? [];
      p.macros = profile?.macros ?? [];
      await SaveProfile(p);
      onSaved();
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const rowStyle: React.CSSProperties = { display: 'flex', gap: 'var(--space-12)' };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={isNew ? 'Add Connection' : `Edit — ${profile.name}`}
      size="md"
      footer={
        <Button
          type="submit"
          form="profile-editor-form"
          variant="primary"
          isLoading={saving}
          leftIcon={<Save size={16} />}
        >
          {isNew ? 'Save Connection' : 'Update Connection'}
        </Button>
      }
    >
      <form
        id="profile-editor-form"
        onSubmit={handleSave}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}
      >
        {/* Name + Protocol */}
        <div style={rowStyle}>
          <Input
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            style={{ flex: 2 }}
          />
          <Select
            label="Protocol"
            options={[
              { value: 'SSH', label: 'SSH' },
              { value: 'RDP', label: 'RDP' },
              { value: 'VNC', label: 'VNC' },
            ]}
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPort(PROTOCOL_PORTS[e.target.value] ?? '22');
            }}
            style={{ flex: 1 }}
          />
        </div>

        {/* Host + Port */}
        <div style={rowStyle}>
          <Input
            label="Host / IP"
            value={host}
            onChange={(e) => setHost(e.target.value)}
            required
            style={{ flex: 2 }}
          />
          <Input
            label="Port"
            type="number"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            required
            style={{ flex: 1 }}
          />
        </div>

        {/* Username */}
        <Input
          label="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />

        {/* Auth type + credential */}
        {type === 'SSH' && (
          <>
            <Select
              label="Authentication"
              options={AUTH_OPTIONS}
              value={authType}
              onChange={(e) => setAuthType(e.target.value)}
            />

            {authType === 'password' && (
              <PasswordInput
                label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}

            {authType === 'key' && (
              <Select
                label="SSH Key"
                options={
                  keyOptions.length > 0
                    ? keyOptions
                    : [{ value: '', label: 'No keys in Keychain — add one first' }]
                }
                value={keyId}
                onChange={(e) => setKeyId(e.target.value)}
                hint="Manage keys in the Keychain view (sidebar)."
              />
            )}

            {authType === 'agent' && (
              <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)' }}>
                The OS SSH agent (SSH_AUTH_SOCK) will be used. No credential needed.
              </p>
            )}

            {/* Jump host */}
            <Input
              label="Jump Host (optional)"
              placeholder="user@bastion.example.com or host:port"
              value={jumpHost}
              onChange={(e) => setJumpHost(e.target.value)}
              hint="ProxyJump through this host using the same auth method."
            />
          </>
        )}

        {(type === 'RDP' || type === 'VNC') && (
          <PasswordInput
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={type === 'VNC' ? 'Leave blank to enter password in the VNC viewer.' : undefined}
          />
        )}

        {/* Folder */}
        <Input
          label="Folder (optional)"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
        />

        {/* Vault assignment (personal or team vault) */}
        {vaultOptions.length > 1 && (
          <Select
            label="Vault"
            value={teamVault}
            onChange={(e) => setTeamVault(e.target.value)}
            options={vaultOptions}
          />
        )}
      </form>
    </Modal>
  );
}
