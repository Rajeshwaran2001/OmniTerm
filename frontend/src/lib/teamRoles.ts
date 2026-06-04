/**
 * Team role model shared across team-screen components (MemberList, ShareSheet,
 * RoleBadge). Single source of truth for role identity and the client-side
 * management check. The server is authoritative — this enforcement is visual
 * only and mirrors the server's CanManageRole.
 */

export type TeamRole = 'owner' | 'admin' | 'member' | 'read-only';

/** Display labels for each role. */
export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  'read-only': 'Read-only',
};

/** Rank ordering: owner > admin > member > read-only. */
const ROLE_RANK: Record<TeamRole, number> = {
  owner: 3,
  admin: 2,
  member: 1,
  'read-only': 0,
};

/** Roles that can be assigned via invite/role-change (owner is never assignable). */
export const ASSIGNABLE_ROLES: TeamRole[] = ['admin', 'member', 'read-only'];

/**
 * Whether an actor with `actorRole` may manage a target with `targetRole`.
 * True only when the actor strictly outranks the target — mirrors the server's
 * CanManageRole. This is a visual gate; the server is the real authority.
 */
export function canManage(actorRole: TeamRole, targetRole: TeamRole): boolean {
  return ROLE_RANK[actorRole] > ROLE_RANK[targetRole];
}
