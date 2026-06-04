package rbac

import (
	"testing"

	"github.com/omniterm/server/internal/store"
)

func TestCanManageMembers(t *testing.T) {
	t.Parallel()
	cases := []struct {
		role store.Role
		want bool
	}{
		{store.RoleOwner, true},
		{store.RoleAdmin, true},
		{store.RoleMember, false},
		{store.RoleReadOnly, false},
		{store.Role("bogus"), false},
	}
	for _, c := range cases {
		if got := CanManageMembers(c.role); got != c.want {
			t.Errorf("CanManageMembers(%q) = %v, want %v", c.role, got, c.want)
		}
	}
}

func TestCanWrite(t *testing.T) {
	t.Parallel()
	cases := []struct {
		role store.Role
		want bool
	}{
		{store.RoleOwner, true},
		{store.RoleAdmin, true},
		{store.RoleMember, true},
		{store.RoleReadOnly, false},
		{store.Role(""), false},
	}
	for _, c := range cases {
		if got := CanWrite(c.role); got != c.want {
			t.Errorf("CanWrite(%q) = %v, want %v", c.role, got, c.want)
		}
	}
}

func TestCanRead(t *testing.T) {
	t.Parallel()
	cases := []struct {
		role store.Role
		want bool
	}{
		{store.RoleOwner, true},
		{store.RoleAdmin, true},
		{store.RoleMember, true},
		{store.RoleReadOnly, true},
		{store.Role("nope"), false},
	}
	for _, c := range cases {
		if got := CanRead(c.role); got != c.want {
			t.Errorf("CanRead(%q) = %v, want %v", c.role, got, c.want)
		}
	}
}

func TestCanDeleteTeam(t *testing.T) {
	t.Parallel()
	cases := []struct {
		role store.Role
		want bool
	}{
		{store.RoleOwner, true},
		{store.RoleAdmin, false},
		{store.RoleMember, false},
		{store.RoleReadOnly, false},
	}
	for _, c := range cases {
		if got := CanDeleteTeam(c.role); got != c.want {
			t.Errorf("CanDeleteTeam(%q) = %v, want %v", c.role, got, c.want)
		}
	}
}

func TestCanManageRole(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name          string
		actor, target store.Role
		want          bool
	}{
		{"owner sets admin", store.RoleOwner, store.RoleAdmin, true},
		// Same-rank actions are forbidden: an actor cannot manage a peer.
		{"owner sets owner (peer — forbidden)", store.RoleOwner, store.RoleOwner, false},
		{"admin sets member", store.RoleAdmin, store.RoleMember, true},
		{"admin sets admin (peer — forbidden)", store.RoleAdmin, store.RoleAdmin, false},
		{"admin escalates to owner", store.RoleAdmin, store.RoleOwner, false},
		{"owner sets read-only", store.RoleOwner, store.RoleReadOnly, true},
		{"member cannot manage", store.RoleMember, store.RoleReadOnly, false},
		{"read-only cannot manage", store.RoleReadOnly, store.RoleMember, false},
		{"invalid target", store.RoleOwner, store.Role("ghost"), false},
		{"invalid actor", store.Role("ghost"), store.RoleMember, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := CanManageRole(c.actor, c.target); got != c.want {
				t.Errorf("CanManageRole(%q,%q) = %v, want %v", c.actor, c.target, got, c.want)
			}
		})
	}
}
