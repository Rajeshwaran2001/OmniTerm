import { useState, useCallback, useEffect } from 'react';
import { UserPlus } from 'lucide-react';
import { InviteMember } from '../../../wailsjs/go/main/TeamManager';
import { Modal } from '../../ui/Modal';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { Button } from '../../ui/Button';
import { RoleBadge } from '../../ui/RoleBadge';
import { useToast } from '../../ui/Toast';
import { canManage, ASSIGNABLE_ROLES, ROLE_LABELS } from '../../lib/teamRoles';
import type { TeamRole } from '../../lib/teamRoles';
import styles from './ShareSheet.module.css';

const DEFAULT_ROLE: TeamRole = 'member';

export interface ShareSheetProps {
  teamID: string;
  /** The inviter's role — restricts which roles may be assigned. */
  actorRole: TeamRole;
  isOpen: boolean;
  onClose: () => void;
  /** Called after a successful invite. */
  onInvited?: () => void;
}

/** Maps a raw backend error to a friendly, inline message. */
function friendlyError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('user not found')) {
    return "This user hasn't connected to this server yet.";
  }
  if (lower.includes('already a member')) {
    return 'Already a member.';
  }
  return raw;
}

/** A modal for inviting a member to a team vault. Glass overlay surface. */
export function ShareSheet({
  teamID,
  actorRole,
  isOpen,
  onClose,
  onInvited,
}: ShareSheetProps): JSX.Element {
  const roleOptions = ASSIGNABLE_ROLES.filter((r) => canManage(actorRole, r)).map((role) => ({
    value: role,
    label: ROLE_LABELS[role],
  }));
  const { addToast } = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>(DEFAULT_ROLE);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset transient state whenever the sheet opens.
  useEffect(() => {
    if (isOpen) {
      setEmail('');
      setRole(DEFAULT_ROLE);
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent): Promise<void> => {
      e.preventDefault();
      const trimmed = email.trim();
      if (!trimmed || isSubmitting) return;

      setIsSubmitting(true);
      setError(null);
      try {
        await InviteMember(teamID, trimmed, role);
        addToast(`Invited ${trimmed}`, 'success');
        onInvited?.();
        onClose();
      } catch (err: unknown) {
        setError(friendlyError(String(err)));
      } finally {
        setIsSubmitting(false);
      }
    },
    [email, role, teamID, isSubmitting, addToast, onInvited, onClose],
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Invite a member" size="sm">
      <form className={styles.form} onSubmit={handleSubmit}>
        <Input
          label="Email address"
          type="email"
          value={email}
          autoComplete="off"
          placeholder="teammate@example.com"
          onChange={(e) => setEmail(e.target.value)}
          error={error ?? undefined}
        />

        <div className={styles.roleRow}>
          <Select
            label="Role"
            options={roleOptions}
            value={role}
            onChange={(e) => setRole(e.target.value as TeamRole)}
          />
          <div className={styles.preview} aria-hidden="true">
            <RoleBadge role={role} size="md" />
          </div>
        </div>

        <div className={styles.actions}>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            leftIcon={<UserPlus size={14} />}
            isLoading={isSubmitting}
            disabled={!email.trim()}
          >
            Send invite
          </Button>
        </div>
      </form>
    </Modal>
  );
}
