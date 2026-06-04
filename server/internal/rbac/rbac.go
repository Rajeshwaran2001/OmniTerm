// Package rbac holds pure, dependency-free role-check helpers for team
// permissions. It makes no store calls and performs no HTTP; callers combine
// these predicates with membership lookups to authorize actions.
package rbac

import "github.com/omniterm/server/internal/store"

// rank maps each role to a privilege level (higher is more privileged). Unknown
// roles map to the zero value, which is below every valid role, so they fail
// every privilege check by default.
var rank = map[store.Role]int{
	store.RoleReadOnly: 1,
	store.RoleMember:   2,
	store.RoleAdmin:    3,
	store.RoleOwner:    4,
}

// isValid reports whether r is a recognized role.
func isValid(r store.Role) bool {
	_, ok := rank[r]
	return ok
}

// CanManageMembers returns true when role can add or remove members (>= admin).
func CanManageMembers(r store.Role) bool {
	return rank[r] >= rank[store.RoleAdmin]
}

// CanWrite returns true when role can create/modify vault items (>= member).
func CanWrite(r store.Role) bool {
	return rank[r] >= rank[store.RoleMember]
}

// CanRead returns true for any valid role.
func CanRead(r store.Role) bool {
	return isValid(r)
}

// CanDeleteTeam returns true only for owner.
func CanDeleteTeam(r store.Role) bool {
	return r == store.RoleOwner
}

// CanManageRole returns true when an actor with role actor may assign the role
// target to someone, or act on a member currently holding target. Two rules:
//  1. The actor must be able to manage members (≥ admin).
//  2. The target role must be strictly below the actor's rank — an actor may
//     not act on peers or superiors, and may not grant a role equal to or
//     above their own.
//
// Exception: the owner may manage other owners (rank[owner] < rank[owner] is
// false, so owner-on-owner actions require the caller to handle separately,
// e.g. the last-owner guard in handleUpdateMemberRole).
func CanManageRole(actor, target store.Role) bool {
	if !CanManageMembers(actor) || !isValid(target) {
		return false
	}
	return rank[target] < rank[actor]
}
