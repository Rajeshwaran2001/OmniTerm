import { useState, useEffect, useCallback } from 'react';
import { Trash2, RefreshCw } from 'lucide-react';
import {
  GetTeamMembers,
  RemoveMember,
  UpdateMemberRole,
} from '../../../wailsjs/go/main/TeamManager';
import { Button } from '../../ui/Button';
import { Select } from '../../ui/Select';
import { RoleBadge } from '../../ui/RoleBadge';
import { ConfirmModal } from '../../ui/ConfirmModal';
import { useToast } from '../../ui/Toast';
import { canManage, ASSIGNABLE_ROLES, ROLE_LABELS } from '../../lib/teamRoles';
import type { TeamRole } from '../../lib/teamRoles';
import styles from './MemberList.module.css';

const SKELETON_ROW_COUNT = 3;

interface Member {
  accountID: string;
  role: TeamRole;
  publicKey: string;
  joinedAt: number;
}

export interface MemberListProps {
  teamID: string;
  actorRole: TeamRole;
}

/** Roles the actor may assign — strictly below their own rank. */
function actorRoleOptions(actorRole: TeamRole): Array<{ value: string; label: string }> {
  return ASSIGNABLE_ROLES.filter((r) => canManage(actorRole, r)).map((role) => ({
    value: role,
    label: ROLE_LABELS[role],
  }));
}

/** Formats a unix-seconds timestamp as YYYY-MM-DD. */
function formatDate(unixSeconds: number): string {
  if (!unixSeconds) return '—';
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

/** A table of team members with management controls gated by the actor's role. */
export function MemberList({ teamID, actorRole }: MemberListProps): JSX.Element {
  const { addToast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setError(null);
    try {
      const raw = await GetTeamMembers(teamID);
      setMembers(
        (raw ?? []).map((m) => ({
          accountID: m.account_id,
          role: m.role as TeamRole,
          publicKey: m.public_key,
          joinedAt: m.joined_at,
        })),
      );
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setIsLoading(false);
    }
  }, [teamID]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRoleChange = useCallback(
    async (memberID: string, role: TeamRole): Promise<void> => {
      try {
        await UpdateMemberRole(teamID, memberID, role);
        await load();
      } catch (err: unknown) {
        addToast(`Failed to update role: ${String(err)}`, 'error');
      }
    },
    [teamID, load, addToast],
  );

  const handleRemove = useCallback(
    async (memberID: string): Promise<void> => {
      setPendingRemove(null);
      try {
        await RemoveMember(teamID, memberID);
        await load();
      } catch (err: unknown) {
        addToast(`Failed to remove member: ${String(err)}`, 'error');
      }
    },
    [teamID, load, addToast],
  );

  if (isLoading) {
    return (
      <div className={styles.table} aria-busy="true" aria-label="Loading members">
        {Array.from({ length: SKELETON_ROW_COUNT }).map((_, i) => (
          <div key={i} className={styles.skeletonRow}>
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
            <span className={styles.skeletonCell} />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.stateBox} role="alert">
        <p className={styles.errorText}>{error}</p>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw size={14} />}
          onClick={() => void load()}
        >
          Retry
        </Button>
      </div>
    );
  }

  if (members.length === 0) {
    return (
      <div className={styles.stateBox}>
        <p className={styles.emptyText}>No members yet.</p>
      </div>
    );
  }

  return (
    <div className={styles.table} role="table" aria-label="Team members">
      <div className={styles.headerRow} role="row">
        <span role="columnheader">Member</span>
        <span role="columnheader">Role</span>
        <span role="columnheader">Joined</span>
        <span role="columnheader" className={styles.srOnly}>
          Actions
        </span>
      </div>

      {members.map((member) => {
        const isManageable = canManage(actorRole, member.role);
        return (
          <div key={member.accountID} className={styles.row} role="row">
            <span className={styles.account} role="cell" title={member.accountID}>
              {member.accountID}
            </span>

            <span role="cell">
              {isManageable ? (
                <Select
                  options={actorRoleOptions(actorRole)}
                  value={member.role}
                  aria-label={`Role for ${member.accountID}`}
                  onChange={(e) =>
                    void handleRoleChange(member.accountID, e.target.value as TeamRole)
                  }
                />
              ) : (
                <RoleBadge role={member.role} />
              )}
            </span>

            <span className={styles.joined} role="cell">
              {formatDate(member.joinedAt)}
            </span>

            <span className={styles.actions} role="cell">
              {isManageable && (
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 size={14} />}
                  onClick={() => setPendingRemove(member.accountID)}
                >
                  Remove
                </Button>
              )}
            </span>
          </div>
        );
      })}

      <ConfirmModal
        isOpen={pendingRemove !== null}
        title="Remove member"
        message={`Remove ${pendingRemove} from this team?`}
        confirmLabel="Remove"
        danger
        onConfirm={() => pendingRemove && void handleRemove(pendingRemove)}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
}
