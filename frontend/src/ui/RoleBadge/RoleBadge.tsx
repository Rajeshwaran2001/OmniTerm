import type { TeamRole } from '../../lib/teamRoles';
import { ROLE_LABELS } from '../../lib/teamRoles';
import styles from './RoleBadge.module.css';

export type RoleBadgeSize = 'sm' | 'md';

export interface RoleBadgeProps {
  role: TeamRole;
  /** Visual scale. Defaults to 'sm'. */
  size?: RoleBadgeSize;
}

const ROLE_CLASS: Record<TeamRole, string> = {
  owner: styles.owner,
  admin: styles.admin,
  member: styles.member,
  'read-only': styles.readOnly,
};

/** A small, semantically colored badge naming a team member's role. */
export function RoleBadge({ role, size = 'sm' }: RoleBadgeProps): JSX.Element {
  return (
    <span className={[styles.badge, ROLE_CLASS[role], styles[size]].join(' ')}>
      {ROLE_LABELS[role]}
    </span>
  );
}
